// PUT    /api/staff/:id EmployeeInput -> Employee; 409 LAST_OWNER when demoting the only Owner.
// DELETE /api/staff/:id -> { ok: true }; 409 LAST_OWNER for the only Owner (yourself included);
//        otherwise 400 for your own account, so a signed-in Owner cannot lock themselves out mid-session.
// Staff with `staff` (Owner).
import { handleStaffApi, readBody, readEmployeeInput } from "@/data/api-route";
import { StoreError } from "@/data/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "staff", async (store) =>
    store.updateEmployee((await ctx.params).id, readEmployeeInput(await readBody(request))),
  );
}

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "staff", async (store, staff) => {
    const { id } = await ctx.params;
    if (id === staff.id) {
      // The same answer the store gives when you are the only Owner; otherwise the self guard.
      const owners = (await store.listEmployees()).filter((e) => e.role === "Owner");
      if (owners.length <= 1) throw new StoreError("LAST_OWNER", "the only Owner cannot be deleted");
      throw new StoreError("BAD_REQUEST", "you cannot delete your own account");
    }
    await store.deleteEmployee(id);
  });
}
