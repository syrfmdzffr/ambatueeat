// The client IP for per-IP limits (the AI fallback's daily cap, the staff login limiter).
//
// Which header to trust depends on the proxy in front of the app:
// - x-real-ip first. Vercel sets it to the connecting client's address and overwrites any value
//   the client sent, as do nginx (`proxy_set_header X-Real-IP $remote_addr`) and most PaaS edges.
// - Otherwise the LAST X-Forwarded-For entry: each proxy appends the address it saw, so the last
//   one was written by the proxy nearest the app. The first entry is whatever the client typed and
//   would let one client rotate through any number of "IPs".
// - "unknown" when neither is present (no proxy, as in local dev): those requests share one bucket.
// A spoofed header can at worst move a client to another per-IP bucket; global caps still hold.
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  return hops.at(-1) ?? "unknown";
}
