import { NextResponse } from "next/server";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  // API payloads include account/admin data; never let a browser or
  // shared proxy cache them. Callers may still override explicitly.
  const h = new Headers(headers);
  if (!h.has("cache-control")) h.set("cache-control", "no-store");
  return NextResponse.json(data as never, { status, headers: h });
}

export function errorJson(status: number, message: string, code?: string) {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { "cache-control": "no-store" } },
  );
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF backstop for cookie-authenticated mutations. SameSite=Lax is
 * the first line; this additionally rejects a browser mutation whose
 * Origin (or Referer, when Origin is absent) is for a different host.
 * Non-browser clients that send neither header are unaffected — they
 * also do not carry the victim's cookie automatically.
 */
export function assertSameOrigin(req: Request): void {
  if (!MUTATING.has(req.method.toUpperCase())) return;
  const source = req.headers.get("origin") || req.headers.get("referer");
  if (!source) return;
  let sourceHost = "";
  try { sourceHost = new URL(source).host.toLowerCase(); } catch { throw new ApiError(403, "Cross-origin request rejected"); }
  const hosts = new Set<string>();
  try { hosts.add(new URL(req.url).host.toLowerCase()); } catch { /* ignore */ }
  for (const h of [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0]]) {
    if (h?.trim()) hosts.add(h.trim().toLowerCase());
  }
  if (sourceHost && hosts.size && !hosts.has(sourceHost)) {
    throw new ApiError(403, "Cross-origin request rejected");
  }
}

/** Wrap a route handler so ApiErrors / unexpected errors become {error} JSON. */
export function handle<T extends unknown[]>(
  fn: (...args: T) => Promise<Response>,
): (...args: T) => Promise<Response> {
  return async (...args: T) => {
    try {
      const req = args.find((a) => a instanceof Request) as Request | undefined;
      if (req) assertSameOrigin(req);
      return await fn(...args);
    } catch (e) {
      if (e instanceof ApiError) return errorJson(e.status, e.message, e.code);
      console.error(e);
      return errorJson(500, "Internal server error");
    }
  };
}

const MAX_JSON_BYTES = 2 * 1024 * 1024;

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_JSON_BYTES) {
    throw new ApiError(413, "Request body is too large");
  }
  // Stream with a hard cap: Content-Length can be absent (chunked)
  // or wrong, and req.text() would buffer an unbounded body first.
  let text: string;
  try {
    if (!req.body) {
      text = "";
    } else {
      const reader = req.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_JSON_BYTES) {
          try { reader.releaseLock(); } catch { /* stream already closed */ }
          throw new ApiError(413, "Request body is too large");
        }
        chunks.push(value);
      }
      const buf = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
      text = new TextDecoder().decode(buf);
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    return {};
  }
  try {
    const data = JSON.parse(text || "{}");
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
/** Passwords are never trimmed: leading/trailing spaces are significant. */
export function rawStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}
export function optStr(v: unknown): string | undefined {
  const s = str(v);
  return s ? s : undefined;
}
export function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}
export function bool(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}
export function date(v: unknown): Date | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}
export function idParam(v: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(400, "Invalid id");
  return n;
}
export function requireFields(body: Record<string, unknown>, fields: string[]) {
  for (const f of fields) {
    if (!str(body[f]) && typeof body[f] !== "number") throw new ApiError(400, `${f} is required`);
  }
}
export function slugify(s: string): string {
  return s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "item";
}
export function pick<T extends Record<string, unknown>>(body: Record<string, unknown>, keys: string[]): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (body[k] !== undefined) out[k] = body[k];
  return out as Partial<T>;
}

/** Validate an enum field: returns the value (or fallback) or throws 400
 *  instead of letting Prisma throw a 500 on an unknown enum value. */
export function enumVal(v: unknown, allowed: readonly string[], fallback: string, label = "status"): string {
  const s = str(v).toUpperCase();
  if (!s) return fallback;
  if (!allowed.includes(s)) throw new ApiError(400, `Invalid ${label}: ${s} (expected one of ${allowed.join(", ")})`);
  return s;
}

/** Reject oversized multipart uploads before formData() buffers them. */
export function assertUploadSize(req: Request, maxBytes: number): void {
  const declared = Number(req.headers.get("content-length") || 0);
  // Multipart framing adds a little overhead over the file itself.
  if (declared > maxBytes + 1024 * 1024) {
    throw new ApiError(413, "That upload is too large.");
  }
}

/**
 * Parse a multipart upload with a hard streaming cap (file limit +
 * framing overhead). req.formData() alone buffers whatever arrives,
 * including chunked bodies with no Content-Length to pre-check.
 * Returns null for a malformed multipart body (callers 400).
 */
export async function readFormDataCapped(
  req: Request, maxFileBytes: number,
): Promise<FormData | null> {
  assertUploadSize(req, maxFileBytes);
  const cap = maxFileBytes + 1024 * 1024;
  if (!req.body) return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      try { reader.releaseLock(); } catch { /* stream already closed */ }
      throw new ApiError(413, "That upload is too large.");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
  const contentType = req.headers.get("content-type") || "";
  return new Response(buf, { headers: { "content-type": contentType } })
    .formData().catch(() => null);
}

/** Search text for Prisma `contains`: length-capped, LIKE wildcards
 *  escaped so "%"/"_" search literally instead of matching all rows. */
export function searchTerm(v: string | null | undefined): string {
  return (v ?? "").trim().slice(0, 100).replace(/[\\%_]/g, "\\$&");
}
