// GET  /api/staff -> Employee[] (Owner first, then by name; never password hashes)
// POST /api/staff EmployeeInput -> Employee (no password until the Owner sets one)
// Staff with `staff` (Owner).
import { handleStaffApi, readBody, readEmployeeInput } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleStaffApi(request, "staff", async (store) => store.listEmployees());
}

export async function POST(request: Request): Promise<Response> {
  return handleStaffApi(request, "staff", async (store) =>
    store.createEmployee(readEmployeeInput(await readBody(request))),
  );
}
