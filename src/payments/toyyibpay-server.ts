// SERVER-ONLY. Import only from route handlers: reads TOYYIBPAY_SECRET_KEY from the environment.
// Never prefix these variables with NEXT_PUBLIC_, and never log their values.
import { ToyyibPayApi, ToyyibPayError, type ToyyibPayConfig } from "./toyyibpay";

const SANDBOX_URL = "https://dev.toyyibpay.com";

function required(env: Record<string, string | undefined>, name: string): string {
  const v = env[name]?.trim();
  if (!v) throw new ToyyibPayError(`${name} is not set`);
  return v;
}

/** An origin-style URL without a trailing slash; the error names the variable, never its value. */
function baseUrl(raw: string, name: string, protocols: string[]): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ToyyibPayError(`${name} is not a valid URL`);
  }
  if (!protocols.includes(url.protocol) || url.search || url.hash || url.username || url.password)
    throw new ToyyibPayError(`${name} must be a plain ${protocols.join(" or ")} URL`);
  return url.href.replace(/\/+$/, "");
}

/** The ToyyibPay config from env. Throws ToyyibPayError naming a missing or bad variable. */
export function toyyibPayConfigFromEnv(env: Record<string, string | undefined>): ToyyibPayConfig {
  const secretKey = required(env, "TOYYIBPAY_SECRET_KEY");
  const categoryCode = required(env, "TOYYIBPAY_CATEGORY_CODE");
  const publicBaseUrl = baseUrl(required(env, "PUBLIC_BASE_URL"), "PUBLIC_BASE_URL", ["https:", "http:"]);
  const rawBase = env.TOYYIBPAY_BASE_URL?.trim() || SANDBOX_URL;
  return {
    baseUrl: baseUrl(rawBase, "TOYYIBPAY_BASE_URL", ["https:"]),
    secretKey,
    categoryCode,
    publicBaseUrl,
  };
}

/** A ToyyibPayApi on this process's env. Throws ToyyibPayError when the config is incomplete. */
export function getToyyibPayApi(): ToyyibPayApi {
  return new ToyyibPayApi(toyyibPayConfigFromEnv(process.env));
}
