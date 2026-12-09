import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_ROLE_KEY, StaffProvider } from "./staff-context";
import { StaffGate } from "./staff-gate";

const ALL_ROLES = ["Owner", "FullTime", "PartTime"] as const;
const AINA = { id: "emp-aina", name: "Aina", role: "PartTime" };

type Answer = { status: number; body?: unknown };

/** Stubs fetch for /api/auth/*: `me` and `login` answer from the given queues (last answer repeats). */
function stubAuth(answers: { me: Answer[]; login?: Answer[] }) {
  const queues = { me: [...answers.me], login: [...(answers.login ?? [])] };
  const take = (q: Answer[]) => (q.length > 1 ? q.shift()! : q[0]);
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const url = String(input);
    const answer = url.endsWith("/api/auth/me")
      ? take(queues.me)
      : url.endsWith("/api/auth/login")
        ? take(queues.login)
        : { status: 404, body: { error: "NOT_FOUND" } };
    return Response.json(answer.body ?? {}, { status: answer.status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderGate(demo: boolean, gate: { roles?: readonly ("Owner" | "FullTime" | "PartTime")[]; permission?: "staff" | "kitchen" }, children: ReactNode = <p>Secret page</p>) {
  return render(
    <StaffProvider demo={demo}>
      <StaffGate {...gate}>{children}</StaffGate>
    </StaffProvider>,
  );
}

async function submitSignIn(id: string, password: string) {
  fireEvent.change(await screen.findByLabelText("Staff ID"), { target: { value: id } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("StaffGate", () => {
  it("demo mode never shows a sign-in form", () => {
    const fetchMock = stubAuth({ me: [{ status: 401 }] });
    renderGate(true, { roles: ALL_ROLES, permission: "staff" });
    expect(screen.getByText("Secret page")).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("demo PartTime sees the not-allowed notice with the switch hint", () => {
    localStorage.setItem(DEMO_ROLE_KEY, "PartTime");
    renderGate(true, { permission: "staff" });
    expect(screen.getByText("Your role (Part-time) can't open this page.")).toBeInTheDocument();
    expect(screen.getByText("Switch role in the top bar to see it.")).toBeInTheDocument();
    expect(screen.queryByText("Secret page")).not.toBeInTheDocument();
  });

  it("real mode: signed out shows the sign-in form; signing in shows the page", async () => {
    const fetchMock = stubAuth({ me: [{ status: 401, body: { error: "UNAUTHENTICATED" } }], login: [{ status: 200, body: { staff: AINA } }] });
    renderGate(false, { roles: ALL_ROLES });
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(await screen.findByLabelText("Staff ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.queryByText("Secret page")).not.toBeInTheDocument();

    await submitSignIn("emp-aina", "a-new-pass-123");
    expect(await screen.findByText("Secret page")).toBeInTheDocument();

    const login = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/api/auth/login"))!;
    const init = login[1]!;
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ employeeId: "emp-aina", password: "a-new-pass-123" });
    expect(init.credentials).toBe("same-origin");
  });

  it("wrong password shows one generic message and clears the password", async () => {
    stubAuth({ me: [{ status: 401 }], login: [{ status: 401, body: { error: "INVALID_LOGIN" } }] });
    renderGate(false, { roles: ALL_ROLES });
    await submitSignIn("emp-aina", "wrong-password");
    expect(await screen.findByRole("alert")).toHaveTextContent("Staff ID or password is wrong.");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByLabelText("Staff ID")).toHaveValue("emp-aina");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.queryByText("Secret page")).not.toBeInTheDocument();
  });

  it("rate limited shows try-again-later", async () => {
    stubAuth({ me: [{ status: 401 }], login: [{ status: 429, body: { error: "RATE_LIMITED" } }] });
    renderGate(false, { roles: ALL_ROLES });
    await submitSignIn("emp-aina", "a-new-pass-123");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries. Wait a few minutes and try again.");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("missing SESSION_SECRET shows the setup notice", async () => {
    stubAuth({ me: [{ status: 503, body: { error: "AUTH_NOT_CONFIGURED" } }] });
    renderGate(false, { roles: ALL_ROLES });
    expect(await screen.findByText(/Staff sign-in is off: set SESSION_SECRET/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryByText("Secret page")).not.toBeInTheDocument();
  });

  it("signed-in PartTime opening a staff-only page sees the not-allowed notice", async () => {
    stubAuth({ me: [{ status: 200, body: { staff: AINA } }] });
    renderGate(false, { permission: "staff" });
    expect(await screen.findByText("Your role (Part-time) can't open this page.")).toBeInTheDocument();
    expect(screen.queryByText("Switch role in the top bar to see it.")).not.toBeInTheDocument();
    expect(screen.queryByText("Secret page")).not.toBeInTheDocument();
  });

  it("kitchen roles prop still works", async () => {
    stubAuth({ me: [{ status: 200, body: { staff: AINA } }] });
    const { unmount } = renderGate(false, { roles: ALL_ROLES, permission: "kitchen" });
    expect(await screen.findByText("Secret page")).toBeInTheDocument();
    unmount();

    renderGate(false, { roles: ["Owner"] });
    expect(await screen.findByText("Your role (Part-time) can't open this page.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Secret page")).not.toBeInTheDocument());
  });
});
