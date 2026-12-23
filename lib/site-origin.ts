import { BASE_PATH } from "./base-path";

/**
 * Trusted public origin for absolute links in email (password reset,
 * notifications, broadcasts). The request Host header is attacker-
 * controlled when the app is reached directly or through a proxy
 * that forwards arbitrary hosts, so a forgot-password request with a
 * forged Host must not mint a reset link on the attacker's domain.
 * Preference: APP_URL / SITE_URL (operator-set), then
 * TOWNHALL_DOMAIN (installer-set), then the request origin — but
 * only when no configured domain contradicts it.
 */
export function configuredOrigin(): string | null {
  for (const raw of [process.env.APP_URL, process.env.SITE_URL]) {
    if (!raw?.trim()) continue;
    try {
      const u = new URL(raw.trim());
      if ((u.protocol === "https:" || u.protocol === "http:") &&
          !u.username && !u.password) return u.origin;
    } catch { /* fall through */ }
  }
  const domain = (process.env.TOWNHALL_DOMAIN || "").trim().toLowerCase();
  if (/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(domain) &&
      domain.includes(".")) {
    return `https://${domain}`;
  }
  return null;
}

export function siteOrigin(req?: Request | null): string | null {
  const configured = configuredOrigin();
  if (configured) return configured;
  // Fail closed in production: an unconfigured deployment must not
  // mint reset/verification links on an attacker-supplied Host.
  // The installer always writes APP_URL; dev/test keep the fallback.
  if (process.env.NODE_ENV === "production") return null;
  if (!req) return null;
  try { return new URL(req.url).origin; } catch { return null; }
}

/** Absolute URL for an app path ("/login.html"), base-path aware. */
export function siteUrl(req: Request | null, appPath: string): string | null {
  const origin = siteOrigin(req);
  if (!origin) return null;
  const p = appPath.startsWith("/") ? appPath : `/${appPath}`;
  const withBase = BASE_PATH && p !== BASE_PATH &&
    !p.startsWith(BASE_PATH + "/") ? BASE_PATH + p : p;
  return origin + withBase;
}
