"use client";
// Who is signed in, for the staff screens. The server layout passes the mode in as `demo`:
//   demo -> no sign-in: the staff member is the role picked with the RoleSwitcher (saved in
//           localStorage). Roles there are for show only; BrowserStore enforces nothing.
//   real -> asks /api/auth/me after mount; signIn / signOut call the auth routes.
// This only decides which screen to show. The API checks every request on the server.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  fetchMe,
  signIn as apiSignIn,
  signOut as apiSignOut,
  type MeResult,
  type SignInResult,
  type StaffMember,
} from "@/auth/staff-client";
import { ROLES, can as roleCan, type Permission } from "@/domain/permissions";
import type { Role } from "@/domain/types";

export const DEMO_ROLE_KEY = "ambatueeat:demo-role";

/** The seed employee shown for each role in demo mode. */
export const DEMO_STAFF: Readonly<Record<Role, StaffMember>> = {
  Owner: { id: "emp-asyraf", name: "Asyraf", role: "Owner" },
  FullTime: { id: "emp-zahid", name: "Zahid", role: "FullTime" },
  PartTime: { id: "emp-aina", name: "Aina", role: "PartTime" },
};

export type StaffStatus = "loading" | "signedOut" | "notConfigured" | "signedIn";

export interface StaffContextValue {
  demo: boolean;
  status: StaffStatus;
  staff: StaffMember | null;
  can(p: Permission): boolean;
  signIn(employeeId: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** Re-asks /api/auth/me (real mode). Call after an UNAUTHENTICATED error. */
  refresh(): Promise<void>;
  /** Demo mode only; persisted to DEMO_ROLE_KEY. */
  setDemoRole(role: Role): void;
}

// ---------------------------------------------------------------------------
// Demo role: an external store over localStorage, shared by every component (like useLang).

const roleListeners = new Set<() => void>();
/** Used only when localStorage cannot be written. */
let memoryRole: Role | null = null;

function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

function readDemoRole(): Role {
  if (memoryRole) return memoryRole;
  try {
    const stored = localStorage.getItem(DEMO_ROLE_KEY);
    return isRole(stored) ? stored : "Owner";
  } catch {
    return "Owner";
  }
}

function subscribeDemoRole(onChange: () => void): () => void {
  roleListeners.add(onChange);
  // Other tabs switching role.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === DEMO_ROLE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    roleListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The server (and hydration) render the Owner; the stored role applies right after. */
const serverDemoRole = (): Role => "Owner";

function writeDemoRole(role: Role): void {
  try {
    localStorage.setItem(DEMO_ROLE_KEY, role);
    memoryRole = null;
  } catch {
    // Storage unavailable: the choice still applies until reload.
    memoryRole = role;
  }
  for (const fn of roleListeners) fn();
}

// ---------------------------------------------------------------------------

const StaffContext = createContext<StaffContextValue | null>(null);

const demoSignIn = async (): Promise<SignInResult> => ({ ok: false, reason: "error" });
const noop = async (): Promise<void> => {};

function useDemoStaff(): StaffContextValue {
  const role = useSyncExternalStore(subscribeDemoRole, readDemoRole, serverDemoRole);
  return useMemo(
    () => ({
      demo: true,
      status: "signedIn",
      staff: DEMO_STAFF[role],
      can: (p: Permission) => roleCan(role, p),
      signIn: demoSignIn,
      signOut: noop,
      refresh: noop,
      setDemoRole: writeDemoRole,
    }),
    [role],
  );
}

interface RealState {
  status: StaffStatus;
  staff: StaffMember | null;
}

function useRealStaff(enabled: boolean): StaffContextValue {
  const [state, setState] = useState<RealState>({ status: "loading", staff: null });
  // Only the latest call (me, sign-in or sign-out) may set the state.
  const seq = useRef(0);

  const applyMe = useCallback((me: MeResult) => {
    if (me.staff) setState({ status: "signedIn", staff: me.staff });
    else setState({ status: me.reason === "notConfigured" ? "notConfigured" : "signedOut", staff: null });
  }, []);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    const me = await fetchMe();
    if (mine === seq.current) applyMe(me);
  }, [applyMe]);

  useEffect(() => {
    if (!enabled) return;
    const counter = seq;
    const mine = ++counter.current;
    void fetchMe().then((me) => {
      if (mine === counter.current) applyMe(me);
    });
    return () => {
      // Drop an answer that arrives after unmount.
      counter.current++;
    };
  }, [enabled, applyMe]);

  const signIn = useCallback(async (employeeId: string, password: string) => {
    const mine = ++seq.current;
    const result = await apiSignIn(employeeId, password);
    if (mine === seq.current) {
      if (result.ok) setState({ status: "signedIn", staff: result.staff });
      else if (result.reason === "notConfigured") setState({ status: "notConfigured", staff: null });
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    const mine = ++seq.current;
    await apiSignOut();
    if (mine === seq.current) setState({ status: "signedOut", staff: null });
  }, []);

  return useMemo(
    () => ({
      demo: false,
      status: state.status,
      staff: state.staff,
      can: (p: Permission) => state.status === "signedIn" && roleCan(state.staff?.role, p),
      signIn,
      signOut,
      refresh,
      setDemoRole: () => {},
    }),
    [state, signIn, signOut, refresh],
  );
}

export function StaffProvider({ demo, children }: { demo: boolean; children: ReactNode }) {
  // Both hooks always run (hook order); `demo` never changes for the life of the page.
  const demoValue = useDemoStaff();
  const realValue = useRealStaff(!demo);
  return <StaffContextProvider value={demo ? demoValue : realValue}>{children}</StaffContextProvider>;
}

/** Hands a given value to useStaff. StaffProvider renders it; tests use it directly. */
export function StaffContextProvider({ value, children }: { value: StaffContextValue; children: ReactNode }) {
  return <StaffContext.Provider value={value}>{children}</StaffContext.Provider>;
}

export function useStaff(): StaffContextValue {
  const v = useContext(StaffContext);
  if (!v) throw new Error("useStaff must be used inside <StaffProvider>.");
  return v;
}
