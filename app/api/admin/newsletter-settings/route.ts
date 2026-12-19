import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getNotificationFrom, sameDomainAsHost } from "@/lib/mail";
import {
  DEFAULT_NEWSLETTER_SETTINGS, NEWSLETTER_PERMISSION,
  getNewsletterSettings, sanitizeNewsletterSettings,
  saveNewsletterSettings,
} from "@/lib/newsletter";
import {
  effectiveAdminEmail, effectiveTicketFrom, getTicketSettings,
} from "@/lib/tickets";
import { MailchimpError } from "@/lib/mailchimp";
import {
  getMailchimpConfigPublic, saveMailchimpConfig,
} from "@/lib/mailchimp-db";

/**
 * Admin > Newsletter > Newsletter Settings: the reply email sent
 * when someone fills out the footer newsletter form. From / logo /
 * signature are NOT duplicated here — the reply is delivered from
 * the Ticket System Settings From when one is defined, otherwise
 * the system email (Admin > Notifications), shown read-only with
 * links to change them.
 */

async function payload(req?: Request) {
  const [settings, ticketSettings] = await Promise.all([
    getNewsletterSettings(), getTicketSettings(),
  ]);
  const [admin, from, ticketFrom] = await Promise.all([
    effectiveAdminEmail(ticketSettings),
    getNotificationFrom().catch(() => null),
    effectiveTicketFrom(ticketSettings),
  ]);
  const host = req?.headers.get("host") || "";
  return {
    settings,
    defaults: DEFAULT_NEWSLETTER_SETTINGS,
    // Where the admin notification for each signup goes (Ticket
    // System Settings), and the effective From/logo/signature the
    // reply will use.
    adminNotificationEmail: admin.email,
    adminEmailIsFallback: admin.isFallback &&
      !ticketSettings.adminNotificationEmail,
    // The system email (Admin > Notifications) ticket/newsletter
    // mail falls back to when no ticket From override is saved.
    notificationFrom: from
      ? { email: from.email, name: from.name, configured: true,
          source: from.source || null }
      : { email: "", name: "", configured: false, source: null },
    systemFrom: from
      ? { email: from.email, name: from.name, configured: true,
          source: from.source || null }
      : { email: "", name: "", configured: false, source: null },
    ticketFrom: ticketFrom.from
      ? { email: ticketFrom.from.email, name: ticketFrom.from.name,
          configured: true, isOverride: ticketFrom.isOverride,
          source: ticketFrom.from.source || null,
          sameDomainAsHost: sameDomainAsHost(ticketFrom.from.email, host) }
      : { email: "", name: "", configured: false,
          isOverride: false, sameDomainAsHost: false },
    // Mailchimp config, masked (key set/mask only — never the key).
    mailchimp: await getMailchimpConfigPublic(),
    emailLogoMode: ticketSettings.emailLogoMode,
    emailLogoUrl: ticketSettings.emailLogoUrl,
    signature: ticketSettings.signature,
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, NEWSLETTER_PERMISSION);
  return json(await payload(req));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-newsletter-settings", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const input = (body.settings && typeof body.settings === "object"
    ? body.settings : body) as Record<string, unknown>;
  if (typeof input.replySubject === "string" &&
      input.replySubject.trim().length > 200) {
    throw new ApiError(400, "Reply subject must be 200 characters or fewer");
  }
  if (typeof input.replyBody === "string" && input.replyBody.length > 20000) {
    throw new ApiError(400, "Reply email body is too long");
  }
  const current = await getNewsletterSettings();
  const next = sanitizeNewsletterSettings({ ...current, ...input }, current);
  // Mailchimp sub-object: validate/save first so a bad key/audience
  // fails the whole save with a clear message and nothing is stored
  // half-way. An empty apiKey keeps the stored key.
  if (input.mailchimp && typeof input.mailchimp === "object" &&
      !Array.isArray(input.mailchimp)) {
    const mc = input.mailchimp as Record<string, unknown>;
    try {
      await saveMailchimpConfig({
        enabled: typeof mc.enabled === "boolean" ? mc.enabled : undefined,
        apiKey: typeof mc.apiKey === "string" ? mc.apiKey : undefined,
        clearApiKey: mc.clearApiKey === true,
        audienceId: typeof mc.audienceId === "string"
          ? mc.audienceId : undefined,
        serverPrefix: typeof mc.serverPrefix === "string"
          ? mc.serverPrefix : undefined,
        doubleOptIn: typeof mc.doubleOptIn === "boolean"
          ? mc.doubleOptIn : undefined,
        tags: typeof mc.tags === "string" || Array.isArray(mc.tags)
          ? mc.tags as string : undefined,
      });
    } catch (e) {
      if (e instanceof MailchimpError) throw new ApiError(400, e.message);
      throw e;
    }
    await audit(me.id, "admin.newsletter.mailchimp_update",
      "newsletter-settings",
      { fields: Object.keys(mc).filter((k) => k !== "apiKey"),
        apiKeyReplaced: Boolean(
          typeof mc.apiKey === "string" && mc.apiKey.trim()),
        apiKeyCleared: mc.clearApiKey === true }, req);
  }
  await saveNewsletterSettings(next);
  await audit(me.id, "admin.newsletter_settings.update",
    "newsletter-settings", { fields: Object.keys(input) }, req);
  return json(await payload(req));
});

/** Reset reply settings to the shipped defaults. Mailchimp
 *  config (including the stored API key) is deliberately kept. */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-newsletter-settings", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  if (str(body.action) !== "reset") {
    throw new ApiError(400,
      'Send {"action":"reset"} to reset newsletter settings');
  }
  await saveNewsletterSettings({ ...DEFAULT_NEWSLETTER_SETTINGS });
  await audit(me.id, "admin.newsletter_settings.reset",
    "newsletter-settings", undefined, req);
  return json(await payload(req));
});
