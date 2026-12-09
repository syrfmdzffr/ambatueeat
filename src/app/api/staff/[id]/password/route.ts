// PUT /api/staff/:id/password { password } -> { ok: true }. Staff with `staff` (Owner).
// 400 unless the password is 8-72 UTF-8 bytes; 404 for an unknown employee. Saving the hash bumps
// the employee's session epoch, which signs out every session they have. Setting your own password
// answers with a fresh session cookie, so the caller stays signed in.
import { hashPassword } from "@/auth/password";
import { SESSION_TTL_SEC, signSession } from "@/auth/session-token";
import { sessionCookie } from "@/auth/staff-session";
import { handleStaffApi, readBody, requireString } from "@/data/api-route";
import { StoreError } from "@/data/store";
import { checkPassword as passwordIssue } from "@/domain/admin-input";
import { sessionSecret } from "@/lib/env";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleStaffApi(request, "staff", async (store, staff) => {
    const { id } = await ctx.params;
    const password = requireString(await readBody(request), "password");
    const issue = passwordIssue(password);
    if (issue) throw new StoreError("BAD_REQUEST", `password (${issue})`);
    if (!(await store.getStaffCredentials(id))) throw new StoreError("NOT_FOUND", `employee ${id}`);
    await store.setStaffPasswordHash(id, await hashPassword(password));
    if (id !== staff.id) return undefined;

    const creds = await store.getStaffCredentials(id);
    const secret = sessionSecret();
    // handleStaffApi only runs with a secret; a vanished account just ends signed out.
    if (!creds || secret === null) return undefined;
    const iat = Math.floor(Date.now() / 1000);
    const token = signSession({ sub: id, epoch: creds.sessionEpoch, iat, exp: iat + SESSION_TTL_SEC }, secret);
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store", "Set-Cookie": sessionCookie(token) } },
    );
  });
}
