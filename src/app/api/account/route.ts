import { ensureCustomer, getAuthUser, loadAccount, saveProfile } from "@/lib/account";
import { validateProfile } from "@/lib/checkout";
import { json, readJsonBody } from "@/lib/http";

export const dynamic = "force-dynamic";

const unauthorized = () => json({ ok: false, error: { code: "unauthorized", message: "Please sign in." } }, 401);
const failed = () => json({ ok: false, error: { code: "server_error", message: "Something went wrong. Please try again in a moment." } }, 500);

export async function GET(request: Request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    const customer = await ensureCustomer(user);
    if (!customer) return failed();
    return json({ ok: true, account: await loadAccount(user, customer) });
  } catch (error) {
    console.error("[account] load failed:", error instanceof Error ? error.message : error);
    return failed();
  }
}

export async function PUT(request: Request) {
  const body = await readJsonBody(request, 4_000);
  if (!body.ok) return json({ ok: false, error: { code: "invalid_request", message: "Invalid request." } }, body.status);
  const values = validateProfile(body.value);
  if (!values.ok) return json({ ok: false, error: { code: "invalid_profile", message: "Please correct the highlighted fields." }, fieldErrors: values.errors }, 422);

  try {
    const user = await getAuthUser(request);
    if (!user) return unauthorized();
    const customer = await ensureCustomer(user);
    if (!customer) return failed();
    const problem = await saveProfile(customer, values.value);
    if (problem) {
      console.error("[account] save failed:", problem);
      return failed();
    }
    const fresh = (await ensureCustomer(user)) ?? customer;
    return json({ ok: true, account: await loadAccount(user, fresh) });
  } catch (error) {
    console.error("[account] save failed:", error instanceof Error ? error.message : error);
    return failed();
  }
}
