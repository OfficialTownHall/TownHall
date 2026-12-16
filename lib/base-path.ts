// Optional subpath deployment (e.g. cPanel Application URL
// yourdomain.com/townhall/demo). Set TOWNHALL_BASE_PATH=/townhall/demo
// in .env (the graphical installer writes it from its Application path
// field) and restart. server.js strips the prefix before Next.js / the
// installer see the request; generated absolute URLs and the session
// cookie are scoped under it. Leave unset for a domain-root install.
export function normalizeBasePath(raw: string | undefined | null): string {
  const v = String(raw ?? "").trim();
  if (!v || v === "/") return "";
  if (!/^\/[A-Za-z0-9._~\/-]+$/.test(v) || v.includes("..") || v.includes("//")) return "";
  return v.replace(/\/+$/, "");
}
export const BASE_PATH = normalizeBasePath(process.env.TOWNHALL_BASE_PATH);
export function withBasePath(p: string): string {
  if (!BASE_PATH || !p.startsWith("/") || p === BASE_PATH || p.startsWith(BASE_PATH + "/")) return p;
  return BASE_PATH + p;
}
