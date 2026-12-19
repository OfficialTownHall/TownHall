import { ApiError } from "./api";

/**
 * Small in-process fixed-window rate limiter for abuse-prone endpoints
 * (sign-in, registration, password reset, posting). It is deliberately
 * dependency-free for cPanel/shared hosting. Behind multiple app
 * processes each process has its own counters, so this is a backstop,
 * not a substitute for a reverse-proxy/WAF limit in large deployments.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export function clientIp(req: Request): string {
  // The app normally sits behind the host's reverse proxy (cPanel /
  // nginx / Caddy snippets set these). A directly exposed process can
  // have these spoofed, which is why sensitive limits also key on the
  // account identity where one is available.
  // Rightmost X-Forwarded-For entry: the one appended by the nearest
  // proxy. The leftmost entries are client-supplied and spoofable
  // (rate-limit evasion / framing another IP in audit logs).
  const parts = (req.headers.get("x-forwarded-for") || "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const candidate = parts[parts.length - 1] ||
    req.headers.get("x-real-ip")?.trim() || "";
  // Only accept IP-shaped values (v4/v6, optional zone stripped);
  // anything else is header junk and keys as "unknown".
  const ip = candidate.replace(/%[A-Za-z0-9_-]+$/, "");
  return /^[0-9a-fA-F.:]{3,45}$/.test(ip) && /[0-9]/.test(ip) ? ip : "unknown";
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message = "Too many requests. Please wait a few minutes and try again.",
): void {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    // Never clear() everything: flooding unique keys must not reset
    // every live counter (e.g. sign-in throttles) at once. Evict
    // only the oldest tenth (Map order = insertion order).
    if (buckets.size > MAX_BUCKETS) {
      let evict = Math.ceil(buckets.size / 10);
      for (const k of buckets.keys()) {
        if (evict-- <= 0) break;
        buckets.delete(k);
      }
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) throw new ApiError(429, message);
}

/** Non-throwing variant for soft limits (e.g. view counting). */
export function checkRateLimit(
  key: string, limit: number, windowMs: number,
): { allowed: boolean } {
  try { rateLimit(key, limit, windowMs); return { allowed: true }; }
  catch { return { allowed: false }; }
}

export function rateLimitIp(
  req: Request,
  scope: string,
  limit: number,
  windowMs: number,
  identity = "",
): void {
  const ip = clientIp(req);
  rateLimit(`${scope}:ip:${ip}`, limit, windowMs);
  if (identity) {
    rateLimit(
      `${scope}:id:${identity.toLowerCase().slice(0, 254)}`,
      Math.max(3, Math.floor(limit / 2)),
      windowMs,
    );
  }
}
