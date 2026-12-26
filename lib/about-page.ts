import { withBasePath } from "@/lib/base-path";

/**
 * Admin CONTENT > About Us: full customization of the public About
 * page (templates/about-us.html) — page title/meta, hero, breadcrumb,
 * intro + video (YouTube URL or uploaded MP4/WebM/MOV), the press
 * logo marquee (5 replaceable logos, seamless CSS scroll), every content section (heading,
 * body, bullets/feature items, image + alt text), the closing panel
 * and its call-to-action, with a show/hide toggle per section.
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "about_page") — no schema change / migration needed. It is
 * written only through the validated /api/admin/about-page routes
 * (PATCH whole document, POST upload per image/video slot, DELETE
 * reset); the generic /api/admin/settings endpoint refuses the key.
 * Uploads live in public/uploads/about/ and are served by
 * app/uploads/about/[file]/route.ts (Range-capable for video).
 *
 * Application: app/[...slug]/route.ts calls applyAboutPageToHtml()
 * for about-us.html AFTER the civil vertical-theme server pass, so
 * admin-customized content wins in both themes. Fields left at their
 * shipped default are not rewritten at all: the civil overlay still
 * rewords/reimages them exactly as before. A field changed from the
 * default is marked data-vertical-keep (text) /
 * data-about-custom-image (uploads) so public/js/vertical-theme.js
 * leaves the admin's wording and imagery untouched, and custom
 * title/description/share-image set data-about-meta-* flags on
 * <html> that the overlay's applyMeta() respects. Section toggles
 * remove the section server-side in both themes. Reset (DELETE)
 * deletes the setting row and its uploaded files, restoring the
 * shipped page exactly.
 */

export const ABOUT_PAGE_SETTING_KEY = "about_page";
export const ABOUT_PAGE_FILE = "about-us.html";

export interface AboutBullet { label: string; text: string }
export interface AboutFeature { title: string; text: string }
export interface AboutLogo { image: string | null; alt: string }
export interface AboutSection {
  enabled: boolean;
  heading: string;
  headingBold: string;
  body: string;
  bullets: AboutBullet[];
  image: string | null;
  imageAlt: string;
}
export type AboutSectionKey =
  | "cooperative" | "voting" | "transparency" | "meetings" | "redundancy";
export const ABOUT_SECTION_KEYS: AboutSectionKey[] = [
  "cooperative", "voting", "transparency", "meetings", "redundancy",
];

export interface AboutContent {
  meta: { title: string; description: string; shareImage: string | null };
  hero: { enabled: boolean; heading: string; subheading: string };
  breadcrumb: { enabled: boolean };
  intro: {
    enabled: boolean;
    heading: string;
    subheading: string;
    videoType: "theme" | "youtube" | "upload" | "none";
    youtubeUrl: string;
    videoUpload: string | null;
    videoTitle: string;
  };
  logos: { enabled: boolean; items: AboutLogo[] };
  cooperative: AboutSection;
  features: {
    enabled: boolean;
    heading: string;
    headingBold: string;
    items: AboutFeature[];
    image: string | null;
    imageAlt: string;
  };
  voting: AboutSection;
  transparency: AboutSection;
  meetings: AboutSection;
  redundancy: AboutSection;
  closing: {
    enabled: boolean;
    heading: string;
    headingBold: string;
    body: string;
    ctaEnabled: boolean;
    ctaLabel: string;
    ctaUrl: string;
  };
}

/** Shipped defaults — the authored about-us.html content, verbatim. */
export const DEFAULT_ABOUT_CONTENT: AboutContent = {
  meta: {
    title: "About TownHall — Member-Owned Hosting",
    description:
      "Meet TownHall, the member-owned internet cooperative behind TownHall, and the principles that guide it.",
    shareImage: null,
  },
  hero: {
    enabled: true,
    heading: "About Us",
    subheading: "Your Voice Drives Change. Your Community Inspires Innovation",
  },
  breadcrumb: { enabled: true },
  intro: {
    enabled: true,
    heading: "Cooperative Web Hosting",
    subheading: "Web Hosting Built by Members, Powered by Community",
    videoType: "theme",
    youtubeUrl: "",
    videoUpload: null,
    videoTitle: "TownHall — About Us video",
  },
  logos: {
    enabled: true,
    items: [
      { image: null, alt: "CNN" },
      { image: null, alt: "WIRED" },
      { image: null, alt: "cnet" },
      { image: null, alt: "Microsoft" },
      { image: null, alt: "reddit" },
    ],
  },
  cooperative: {
    enabled: true,
    heading: "Cooperative",
    headingBold: "Web Hosting",
    body: "TownHall is a community-driven hosting cooperative built on collaboration, innovation, and member participation. Members can submit petitions, vote on ideas, and attend monthly conferences to shape the organization’s future. Our mission is to create a more innovative, accessible, community-focused internet.",
    bullets: [
      { label: "Member Innovation", text: "Submit ideas and shape web hosting." },
      { label: "Community Collaboration", text: "Join monthly online conferences." },
      { label: "Industry News", text: "Explore the latest hosting trends." },
    ],
    image: null,
    imageAlt: "Server racks with the TownHall globe",
  },
  features: {
    enabled: true,
    heading: "New",
    headingBold: "Innovative Cooperative Features",
    items: [
      { title: "Cooperative Web Hosting", text: "TownHall is a community-driven hosting cooperative built on innovation and member collaboration." },
      { title: "Redundant Web Hosting", text: "TownHall delivers redundant hosting for improved uptime and reliability." },
      { title: "Complete Transparency", text: "TownHall encourages openness, honesty, and transparent decision-making." },
      { title: "Member Voting", text: "TownHall empowers members to vote on new features and future improvements." },
      { title: "Online Director Meetings", text: "TownHall hosts monthly online board conferences to discuss ideas, progress, and future initiatives." },
      { title: "Web Hosting Blog and News", text: "Stay informed with the latest web hosting news, industry trends, and updates on our blog." },
    ],
    image: null,
    imageAlt: "Online meeting on a laptop with music, video and photo icons",
  },
  voting: {
    enabled: true,
    heading: "Member",
    headingBold: "Voting",
    body: "TownHall empowers members to shape the company’s future by voting on new features, policies, services, and ideas. Members can submit petitions and invite others to vote. Results are reviewed by the Board of Directors during monthly online conferences, giving members a voice in the company’s direction.",
    bullets: [
      { label: "Member Voting", text: "Vote on new features, policies, and services." },
      { label: "Submit Petitions", text: "Share ideas and invite members to vote." },
      { label: "Monthly Conferences", text: "Present results to the Board of Directors." },
    ],
    image: null,
    imageAlt: "A globe balanced on scales with a server and a member, beside a ballot box",
  },
  transparency: {
    enabled: true,
    heading: "Complete",
    headingBold: "Transparency",
    body: "TownHall values transparency and open communication. From server reports and hosting data to financial information and company decisions, we keep members informed. Our commitment builds trust and accountability.",
    bullets: [
      { label: "Server Transparency", text: "Access hosting performance and infrastructure reports." },
      { label: "Financial Transparency", text: "Review company financial information and resources." },
      { label: "Open Governance", text: "Stay informed about company decisions and operations." },
    ],
    image: null,
    imageAlt: "Servers and a performance chart behind glass panels",
  },
  meetings: {
    enabled: true,
    heading: "Monthly Member",
    headingBold: "Meetings",
    body: "TownHall holds monthly online board meetings to review member votes and petitions. Directors discuss the benefits and challenges of each proposal before deciding to approve or veto requests. Discussions keep members informed and ensure their ideas help shape the cooperative’s future.",
    bullets: [
      { label: "Monthly Board Meetings", text: "Attend online conferences with directors." },
      { label: "Petition Reviews", text: "Discuss member votes and proposal benefits." },
      { label: "Member Influence", text: "Help shape decisions and the cooperative’s future." },
    ],
    image: null,
    imageAlt: "Online board meeting on a laptop",
  },
  redundancy: {
    enabled: true,
    heading: "100% Server",
    headingBold: "Redundancy",
    body: "TownHall uses server redundancy to keep websites online. Our infrastructure includes a production server, backup NAS, and mirrored round-robin server to take over if production becomes unreachable. This setup minimizes downtime and protects website availability.",
    bullets: [
      { label: "Production Server", text: "Powers your website and daily operations." },
      { label: "Backup NAS", text: "Provides additional data protection and recovery." },
      { label: "Mirrored Server", text: "Maintains availability if production becomes unreachable." },
    ],
    image: null,
    imageAlt: "Backup, production and mirror servers in a redundancy diagram",
  },
  closing: {
    enabled: true,
    heading: "The New",
    headingBold: "TownHall",
    body: "TownHall is a community-driven hosting cooperative built on collaboration, transparency, and member participation. Members can vote on new features, submit petitions, and attend monthly online Board of Directors conferences to discuss ideas and future initiatives. Our blog keeps members informed about the latest hosting news and industry trends. Together, we’re building a more innovative and collaborative future for web hosting.",
    ctaEnabled: true,
    ctaLabel: "Sign Up Now",
    ctaUrl: "register.html",
  },
};

/** Authored default image per upload slot (admin previews). */
export const DEFAULT_ABOUT_IMAGES: Record<string, string> = {
  share: "images/hero-nextjs.jpg",
  cooperative: "images/uploaded/About%20Us/servers.svg",
  features: "images/uploaded/About%20Us/features.svg",
  voting: "images/uploaded/How%20TownHall%20Works/scale.svg",
  transparency: "images/uploaded/About%20Us/transparency.svg",
  meetings: "images/uploaded/About%20Us/meetings.svg",
  redundancy: "images/uploaded/About%20Us/server-redundancy.svg",
  "logo-0": "images/uploaded/About%20Us/logo-slider/1.png",
  "logo-1": "images/uploaded/About%20Us/logo-slider/2.png",
  "logo-2": "images/uploaded/About%20Us/logo-slider/3.png",
  "logo-3": "images/uploaded/About%20Us/logo-slider/4.png",
  "logo-4": "images/uploaded/About%20Us/logo-slider/5.png",
};

export const ABOUT_IMAGE_SLOTS = Object.keys(DEFAULT_ABOUT_IMAGES);
export const ABOUT_UPLOAD_SLOTS = [...ABOUT_IMAGE_SLOTS, "video"];

/** Uploaded About image/video URLs only — never arbitrary/external. */
export function isAboutUploadUrl(v: unknown): v is string {
  return typeof v === "string" &&
    /^\/uploads\/about\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..");
}

/**
 * Parse a YouTube URL (watch / youtu.be / embed / shorts / live /
 * nocookie, with or without scheme) to its video id, or null.
 */
export function parseYouTubeId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s || s.length > 500 || /[\s<>"']/.test(s)) return null;
  if (/^[A-Za-z0-9_-]{6,20}$/.test(s)) return s; // bare id
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const idOk = (id: string | null) =>
    id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
  if (host === "youtu.be") return idOk(u.pathname.split("/")[1] ?? null);
  if (host === "youtube.com" || host === "m.youtube.com" ||
      host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") return idOk(u.searchParams.get("v"));
    const m = /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,20})/.exec(u.pathname);
    return m ? m[1] : null;
  }
  return null;
}

export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}`;
}

/** Closing CTA target: anchor, site-relative page, or http(s)/mailto. */
export function isValidCtaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s || s.length > 500 || /[\s<>"'\\]/.test(s)) return false;
  if (/^#[A-Za-z0-9._-]*$/.test(s)) return true;
  if (/^\/(?!\/)/.test(s)) return true;
  if (/^[A-Za-z0-9][A-Za-z0-9._/-]*\.html(?:[?#].*)?$/.test(s) && !s.includes(".."))
    return true;
  if (/^mailto:[^@\s]+@[^@\s]+$/.test(s)) return true;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch { return false; }
}

export class AboutPageValidationError extends Error {}

const LIMITS = {
  title: 200, description: 500, heading: 200, subheading: 300,
  body: 4000, label: 120, text: 600, alt: 300, ctaLabel: 80,
  videoTitle: 200,
};

function fail(msg: string): never {
  throw new AboutPageValidationError(msg);
}
function obj(v: unknown, path: string): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    fail(`${path} must be an object`);
  return v as Record<string, unknown>;
}
function noUnknown(o: Record<string, unknown>, allowed: string[], path: string) {
  for (const k of Object.keys(o))
    if (!allowed.includes(k)) fail(`Unknown field: ${path}.${k}`);
}
function bool(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") fail(`${path} must be true or false`);
  return v;
}
function line(v: unknown, path: string, max: number, required = false): string {
  if (typeof v !== "string") fail(`${path} must be text`);
  const s = v.replace(/\s+/g, " ").trim();
  if (required && !s) fail(`${path} must not be empty`);
  if (s.length > max) fail(`${path} must be ${max} characters or fewer`);
  return s;
}
function bodyText(v: unknown, path: string): string {
  if (typeof v !== "string") fail(`${path} must be text`);
  const s = v.replace(/\r\n?/g, "\n").trim();
  if (s.length > LIMITS.body)
    fail(`${path} must be ${LIMITS.body} characters or fewer`);
  return s;
}
function uploadOrNull(v: unknown, path: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (!isAboutUploadUrl(v))
    fail(`${path} must be an uploaded About image/video or empty`);
  return v;
}
function bullets(v: unknown, path: string): AboutBullet[] {
  if (!Array.isArray(v) || v.length !== 3)
    fail(`${path} must have exactly 3 bullets`);
  return v.map((b, i) => {
    const o = obj(b, `${path}.${i}`);
    noUnknown(o, ["label", "text"], `${path}.${i}`);
    return {
      label: line(o.label, `${path}.${i}.label`, LIMITS.label)
        .replace(/:+$/, "").trim(),
      text: line(o.text, `${path}.${i}.text`, LIMITS.text),
    };
  });
}
function section(v: unknown, path: string): AboutSection {
  const o = obj(v, path);
  noUnknown(o, ["enabled", "heading", "headingBold", "body", "bullets",
    "image", "imageAlt"], path);
  const heading = line(o.heading, `${path}.heading`, LIMITS.heading);
  const headingBold = line(o.headingBold, `${path}.headingBold`, LIMITS.heading);
  if (!heading && !headingBold) fail(`${path} heading must not be empty`);
  return {
    enabled: bool(o.enabled, `${path}.enabled`),
    heading, headingBold,
    body: bodyText(o.body, `${path}.body`),
    bullets: bullets(o.bullets, `${path}.bullets`),
    image: uploadOrNull(o.image, `${path}.image`),
    imageAlt: line(o.imageAlt, `${path}.imageAlt`, LIMITS.alt),
  };
}

/**
 * Strict validation of a complete About document (admin PATCH).
 * Text is stored as plain text and escaped on render — markup in a
 * field shows as literal characters, never as HTML.
 */
export function validateAboutContent(raw: unknown): AboutContent {
  const o = obj(raw, "content");
  noUnknown(o, ["meta", "hero", "breadcrumb", "intro", "logos",
    ...ABOUT_SECTION_KEYS, "features", "closing"], "content");

  const meta = obj(o.meta, "meta");
  noUnknown(meta, ["title", "description", "shareImage"], "meta");
  const hero = obj(o.hero, "hero");
  noUnknown(hero, ["enabled", "heading", "subheading"], "hero");
  const breadcrumb = obj(o.breadcrumb, "breadcrumb");
  noUnknown(breadcrumb, ["enabled"], "breadcrumb");
  const intro = obj(o.intro, "intro");
  noUnknown(intro, ["enabled", "heading", "subheading", "videoType",
    "youtubeUrl", "videoUpload", "videoTitle"], "intro");
  if (!["theme", "youtube", "upload", "none"].includes(String(intro.videoType)))
    fail('intro.videoType must be "theme", "youtube", "upload" or "none"');
  const videoType = intro.videoType as AboutContent["intro"]["videoType"];
  const youtubeRaw = typeof intro.youtubeUrl === "string"
    ? intro.youtubeUrl.trim() : "";
  let youtubeUrl = "";
  if (youtubeRaw) {
    const id = parseYouTubeId(youtubeRaw);
    if (!id) fail("intro.youtubeUrl must be a valid YouTube video URL");
    youtubeUrl = `https://youtu.be/${id}`;
  }
  if (videoType === "youtube" && !youtubeUrl)
    fail("Enter a YouTube URL, or choose an uploaded video / no video");
  const videoUpload = uploadOrNull(intro.videoUpload, "intro.videoUpload");
  if (videoType === "upload" && !videoUpload)
    fail("Upload a video file, or choose YouTube / no video");

  const logos = obj(o.logos, "logos");
  noUnknown(logos, ["enabled", "items"], "logos");
  if (!Array.isArray(logos.items) || logos.items.length !== 5)
    fail("logos.items must have exactly 5 logos");
  const logoItems = logos.items.map((it, i) => {
    const lo = obj(it, `logos.items.${i}`);
    noUnknown(lo, ["image", "alt"], `logos.items.${i}`);
    return {
      image: uploadOrNull(lo.image, `logos.items.${i}.image`),
      alt: line(lo.alt, `logos.items.${i}.alt`, LIMITS.alt),
    };
  });

  const features = obj(o.features, "features");
  noUnknown(features, ["enabled", "heading", "headingBold", "items",
    "image", "imageAlt"], "features");
  if (!Array.isArray(features.items) || features.items.length !== 6)
    fail("features.items must have exactly 6 items");
  const fHeading = line(features.heading, "features.heading", LIMITS.heading);
  const fBold = line(features.headingBold, "features.headingBold", LIMITS.heading);
  if (!fHeading && !fBold) fail("features heading must not be empty");

  const closing = obj(o.closing, "closing");
  noUnknown(closing, ["enabled", "heading", "headingBold", "body",
    "ctaEnabled", "ctaLabel", "ctaUrl"], "closing");
  const cHeading = line(closing.heading, "closing.heading", LIMITS.heading);
  const cBold = line(closing.headingBold, "closing.headingBold", LIMITS.heading);
  if (!cHeading && !cBold) fail("closing heading must not be empty");
  const ctaEnabled = bool(closing.ctaEnabled, "closing.ctaEnabled");
  const ctaLabel = line(closing.ctaLabel, "closing.ctaLabel", LIMITS.ctaLabel);
  // Legacy placeholder: the shipped default was "#" (dead link) from
  // before register.html existed; treat it as the sign-up page.
  const rawCtaUrl = typeof closing.ctaUrl === "string" ? closing.ctaUrl.trim() : "";
  const ctaUrl = rawCtaUrl === "#" ? "register.html" : rawCtaUrl;
  if (ctaEnabled && !ctaLabel) fail("closing.ctaLabel must not be empty");
  if (!isValidCtaUrl(ctaUrl))
    fail("closing.ctaUrl must be a page on this site, an http(s) URL, a mailto: address or an anchor like #signup");

  return {
    meta: {
      title: line(meta.title, "meta.title", LIMITS.title, true),
      description: line(meta.description, "meta.description",
        LIMITS.description, true),
      shareImage: uploadOrNull(meta.shareImage, "meta.shareImage"),
    },
    hero: {
      enabled: bool(hero.enabled, "hero.enabled"),
      heading: line(hero.heading, "hero.heading", LIMITS.heading, true),
      subheading: line(hero.subheading, "hero.subheading", LIMITS.subheading),
    },
    breadcrumb: { enabled: bool(breadcrumb.enabled, "breadcrumb.enabled") },
    intro: {
      enabled: bool(intro.enabled, "intro.enabled"),
      heading: line(intro.heading, "intro.heading", LIMITS.heading, true),
      subheading: line(intro.subheading, "intro.subheading", LIMITS.subheading),
      videoType, youtubeUrl, videoUpload,
      videoTitle: line(intro.videoTitle, "intro.videoTitle",
        LIMITS.videoTitle) || DEFAULT_ABOUT_CONTENT.intro.videoTitle,
    },
    logos: { enabled: bool(logos.enabled, "logos.enabled"), items: logoItems },
    cooperative: section(o.cooperative, "cooperative"),
    features: {
      enabled: bool(features.enabled, "features.enabled"),
      heading: fHeading, headingBold: fBold,
      items: features.items.map((it, i) => {
        const fo = obj(it, `features.items.${i}`);
        noUnknown(fo, ["title", "text"], `features.items.${i}`);
        return {
          title: line(fo.title, `features.items.${i}.title`, LIMITS.label),
          text: line(fo.text, `features.items.${i}.text`, LIMITS.text),
        };
      }),
      image: uploadOrNull(features.image, "features.image"),
      imageAlt: line(features.imageAlt, "features.imageAlt", LIMITS.alt),
    },
    voting: section(o.voting, "voting"),
    transparency: section(o.transparency, "transparency"),
    meetings: section(o.meetings, "meetings"),
    redundancy: section(o.redundancy, "redundancy"),
    closing: {
      enabled: bool(closing.enabled, "closing.enabled"),
      heading: cHeading, headingBold: cBold,
      body: bodyText(closing.body, "closing.body"),
      ctaEnabled, ctaLabel, ctaUrl,
    },
  };
}

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }

export function isDefaultAboutContent(c: AboutContent): boolean {
  return JSON.stringify(c) === JSON.stringify(DEFAULT_ABOUT_CONTENT);
}

/** Lenient read path: stored JSON merged over defaults, validated. */
export function sanitizeAboutContent(raw: unknown): AboutContent {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return clone(DEFAULT_ABOUT_CONTENT);
  try {
    const merged = clone(DEFAULT_ABOUT_CONTENT) as unknown as
      Record<string, unknown>;
    /* Migration: a stored config still on the old shipped YouTube
       default moves to the per-theme example explainer video; a
       custom YouTube URL / upload / none is kept exactly. */
    const rawIntro = (raw as Record<string, unknown>).intro;
    if (rawIntro && typeof rawIntro === "object" && !Array.isArray(rawIntro)) {
      const ri = rawIntro as Record<string, unknown>;
      if (ri.videoType === "youtube" &&
          parseYouTubeId(typeof ri.youtubeUrl === "string" ? ri.youtubeUrl : "") === "YUddTrEyuXk")
        ri.videoType = "theme";
    }
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v && typeof v === "object" && !Array.isArray(v) &&
          merged[k] && typeof merged[k] === "object") {
        merged[k] = { ...(merged[k] as object), ...(v as object) };
      } else if (k in merged) merged[k] = v;
    }
    return validateAboutContent(merged);
  } catch {
    return clone(DEFAULT_ABOUT_CONTENT);
  }
}

export async function getAboutContent(): Promise<AboutContent> {
  const { prisma } = await import("./prisma");
  const row = await prisma.siteSetting
    .findUnique({ where: { key: ABOUT_PAGE_SETTING_KEY } })
    .catch(() => null);
  if (!row) return clone(DEFAULT_ABOUT_CONTENT);
  try { return sanitizeAboutContent(JSON.parse(row.value)); }
  catch { return clone(DEFAULT_ABOUT_CONTENT); }
}

export async function saveAboutContent(
  content: AboutContent,
): Promise<AboutContent> {
  const clean = validateAboutContent(content);
  const { prisma } = await import("./prisma");
  if (isDefaultAboutContent(clean)) {
    await prisma.siteSetting
      .delete({ where: { key: ABOUT_PAGE_SETTING_KEY } }).catch(() => {});
  } else {
    await prisma.siteSetting.upsert({
      where: { key: ABOUT_PAGE_SETTING_KEY },
      create: { key: ABOUT_PAGE_SETTING_KEY, value: JSON.stringify(clean) },
      update: { value: JSON.stringify(clean) },
    });
  }
  return clean;
}

export async function resetAboutContent(): Promise<void> {
  const { prisma } = await import("./prisma");
  await prisma.siteSetting
    .delete({ where: { key: ABOUT_PAGE_SETTING_KEY } }).catch(() => {});
}

/** Every uploaded file the document references (for cleanup). */
export function collectAboutUploads(c: AboutContent): string[] {
  const urls = [
    c.meta.shareImage, c.intro.videoUpload, c.features.image,
    ...ABOUT_SECTION_KEYS.map((k) => c[k].image),
    ...c.logos.items.map((l) => l.image),
  ].filter((u): u is string => isAboutUploadUrl(u));
  return [...new Set(urls)];
}

/** Set one upload slot; returns the previously referenced URL. */
export function setAboutSlot(
  c: AboutContent, slot: string, url: string | null,
): string | null {
  if (slot === "share") {
    const prev = c.meta.shareImage; c.meta.shareImage = url; return prev;
  }
  if (slot === "video") {
    const prev = c.intro.videoUpload;
    c.intro.videoUpload = url;
    if (url) c.intro.videoType = "upload";
    else if (c.intro.videoType === "upload")
      c.intro.videoType = c.intro.youtubeUrl ? "youtube" : "theme";
    return prev;
  }
  if (slot === "features") {
    const prev = c.features.image; c.features.image = url; return prev;
  }
  if ((ABOUT_SECTION_KEYS as string[]).includes(slot)) {
    const s = c[slot as AboutSectionKey];
    const prev = s.image; s.image = url; return prev;
  }
  const m = /^logo-([0-4])$/.exec(slot);
  if (m) {
    const item = c.logos.items[Number(m[1])];
    const prev = item.image; item.image = url; return prev;
  }
  throw new AboutPageValidationError(`Unknown About upload slot: ${slot}`);
}

/* ---------------- HTML application ---------------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function addKeep(attrs: string): string {
  return /\bdata-vertical-keep\b/.test(attrs)
    ? attrs : `${attrs} data-vertical-keep`;
}

/** Replace inner HTML of the element carrying marker attr="value". */
function replaceMarked(
  html: string, attr: string, value: string,
  inner: string, keep: boolean,
): string {
  const re = new RegExp(
    `<(h1|h2|h3|p|li|div|a|span)\\b([^>]*\\b${attr}="${value}"[^>]*)>[\\s\\S]*?</\\1>`,
    "i");
  return html.replace(re, (_m, tag: string, attrs: string) =>
    `<${tag}${keep ? addKeep(attrs) : attrs}>${inner}</${tag}>`);
}

function removeSection(html: string, name: string): string {
  const re = new RegExp(
    `<(section|nav)\\b[^>]*\\bdata-about-section="${name}"[^>]*>[\\s\\S]*?</\\1>\\s*`,
    "i");
  return html.replace(re, "");
}

function headingInner(heading: string, bold: string): string {
  const parts: string[] = [];
  if (heading) parts.push(esc(heading));
  if (bold) parts.push(`<span class="font-bold">${esc(bold)}</span>`);
  return parts.join(" ");
}

function replaceBody(
  html: string, key: string, body: string, custom: boolean,
): string {
  const re = new RegExp(
    `<p\\b([^>]*\\bdata-about-body="${key}"[^>]*)>[\\s\\S]*?</p>`, "i");
  return html.replace(re, (_m, attrs: string) => {
    const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) return "";
    return paras.map((p, i) => {
      const a = i === 0 ? attrs
        : attrs.replace(/\sdata-about-body="[^"]*"/, "");
      return `<p${custom ? addKeep(a) : a}>${esc(p).replace(/\n/g, "<br />")}</p>`;
    }).join("\n    ");
  });
}

function replaceImage(
  html: string, marker: string, value: string,
  image: string | null, alt: string, altCustom: boolean,
): string {
  const re = new RegExp(
    `<img\\b[^>]*\\b${marker}="${value}"[^>]*>`, "gi");
  let first = true;
  return html.replace(re, (tag) => {
    const isFirst = first; first = false;
    let out = tag;
    if (image) {
      out = out.replace(/\bsrc="[^"]*"/i, () => `src="${withBasePath(image)}"`);
      if (!/\bdata-about-custom-image\b/.test(out))
        out = out.replace(/\s*\/?>$/, ` data-about-custom-image />`);
    }
    // The marquee's repeat copies are decorative (aria-hidden, alt="").
    if (isFirst && altCustom)
      out = /\balt="[^"]*"/i.test(out)
        ? out.replace(/\balt="[^"]*"/i, () => `alt="${esc(alt)}"`)
        : out.replace(/\s*\/?>$/, () => ` alt="${esc(alt)}" />`);
    if ((image || altCustom) && isFirst && !/\bdata-vertical-keep\b/.test(out))
      out = out.replace(/\s*\/?>$/, ` data-vertical-keep />`);
    return out;
  });
}

function setMetaTag(
  html: string, attr: string, name: string, value: string,
): string {
  const re = new RegExp(
    `<meta\\b[^>]*\\b${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`,
    "i");
  const tag = `<meta ${attr}="${name}" content="${esc(value)}" />`;
  return re.test(html) ? html.replace(re, () => tag) : html;
}

/**
 * Apply saved About content to the authored page. Default content
 * returns the HTML untouched; changed fields are marked so the
 * civil overlay cannot rewrite them (both themes show the admin's
 * content), while default fields keep their theme treatment.
 */
export function applyAboutPageToHtml(
  html: string, content: AboutContent,
): string {
  const d = DEFAULT_ABOUT_CONTENT;
  if (isDefaultAboutContent(content)) return html;
  let out = html;

  /* Meta / share tags (custom values win in both themes; the flags
     tell vertical-theme.js applyMeta() not to overwrite them). */
  const flags: string[] = [];
  if (content.meta.title !== d.meta.title) {
    flags.push("data-about-meta-title");
    out = out.replace(/<title>[^<]*<\/title>/i,
      () => `<title>${esc(content.meta.title)}</title>`);
    out = setMetaTag(out, "property", "og:title", content.meta.title);
    out = setMetaTag(out, "name", "twitter:title", content.meta.title);
  }
  if (content.meta.description !== d.meta.description) {
    flags.push("data-about-meta-description");
    out = setMetaTag(out, "name", "description", content.meta.description);
    out = setMetaTag(out, "property", "og:description", content.meta.description);
    out = setMetaTag(out, "name", "twitter:description", content.meta.description);
  }
  if (content.meta.shareImage) {
    flags.push("data-about-meta-image");
    const img = withBasePath(content.meta.shareImage);
    out = setMetaTag(out, "property", "og:image", img);
    out = setMetaTag(out, "name", "twitter:image", img);
  }
  if (flags.length)
    out = out.replace(/<html\b([^>]*)>/i,
      (_m, attrs: string) => `<html${attrs} ${flags.join(" ")}>`);

  /* Section toggles (removed server-side, both themes). */
  const toggles: [string, boolean][] = [
    ["hero", content.hero.enabled],
    ["breadcrumb", content.breadcrumb.enabled],
    ["intro", content.intro.enabled],
    ["logos", content.logos.enabled],
    ...ABOUT_SECTION_KEYS.map((k): [string, boolean] => [k, content[k].enabled]),
    ["features", content.features.enabled],
    ["closing", content.closing.enabled],
  ];
  for (const [name, enabled] of toggles)
    if (!enabled) out = removeSection(out, name);

  /* Hero + breadcrumb label follows a custom hero heading. */
  if (content.hero.enabled) {
    if (content.hero.heading !== d.hero.heading)
      out = replaceMarked(out, "data-about-field", "hero.heading",
        esc(content.hero.heading), true);
    if (content.hero.subheading !== d.hero.subheading)
      out = replaceMarked(out, "data-about-field", "hero.subheading",
        esc(content.hero.subheading), true);
  }
  if (content.breadcrumb.enabled && content.hero.heading !== d.hero.heading)
    out = replaceMarked(out, "data-about-breadcrumb", "current",
      esc(content.hero.heading), true);

  /* Intro + video. */
  if (content.intro.enabled) {
    if (content.intro.heading !== d.intro.heading)
      out = replaceMarked(out, "data-about-field", "intro.heading",
        esc(content.intro.heading), true);
    if (content.intro.subheading !== d.intro.subheading)
      out = replaceMarked(out, "data-about-field", "intro.subheading",
        esc(content.intro.subheading), true);
    const videoChanged =
      content.intro.videoType !== d.intro.videoType ||
      content.intro.youtubeUrl !== d.intro.youtubeUrl ||
      content.intro.videoUpload !== d.intro.videoUpload ||
      content.intro.videoTitle !== d.intro.videoTitle;
    if (videoChanged) {
      const title = esc(content.intro.videoTitle);
      let inner = "";
      if (content.intro.videoType === "theme") {
        /* Per-theme example explainer: Cooperative ships in the
           template; public/js/vertical-theme.js swaps the active
           theme's narrated/captioned video in. */
        inner =
          `<video data-about-theme-video controls playsinline preload="metadata" poster="${withBasePath("/videos/about-cooperative.jpg?v=intro-v7")}" class="h-full w-full" title="${title}" aria-label="${title}" src="${withBasePath("/videos/about-cooperative.mp4?v=intro-v7")}"><track kind="captions" src="${withBasePath("/videos/about-cooperative.vtt?v=intro-v7")}" srclang="en" label="English" default></video>`;
      } else if (content.intro.videoType === "youtube") {
        const id = parseYouTubeId(content.intro.youtubeUrl);
        if (id) inner =
          `<iframe src="${youtubeEmbedUrl(id)}" title="${title}" class="h-full w-full" frameborder="0" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" sandbox="allow-scripts allow-same-origin allow-presentation" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
      } else if (content.intro.videoType === "upload" &&
                 content.intro.videoUpload) {
        inner =
          `<video class="h-full w-full" controls preload="metadata" playsinline title="${title}" aria-label="${title}" src="${withBasePath(content.intro.videoUpload)}"></video>`;
      }
      if (!inner) {
        out = out.replace(
          /<div\b[^>]*\bdata-about-video="player"[^>]*>[\s\S]*?<\/div>\s*/i, "");
      } else {
        out = replaceMarked(out, "data-about-video", "player", inner, true);
      }
    }
  }

  /* Logo marquee replacements (uniform box is authored in the
     template/CSS; every copy gets the new src, alt on the first). */
  if (content.logos.enabled) {
    content.logos.items.forEach((item, i) => {
      if (item.image || item.alt !== d.logos.items[i].alt)
        out = replaceImage(out, "data-about-logo", String(i),
          item.image, item.alt, item.alt !== d.logos.items[i].alt);
    });
  }

  /* Content sections. */
  for (const key of ABOUT_SECTION_KEYS) {
    const s = content[key];
    const ds = d[key];
    if (!s.enabled) continue;
    if (s.heading !== ds.heading || s.headingBold !== ds.headingBold)
      out = replaceMarked(out, "data-about-heading", key,
        headingInner(s.heading, s.headingBold), true);
    if (s.body !== ds.body) out = replaceBody(out, key, s.body, true);
    s.bullets.forEach((b, i) => {
      const db = ds.bullets[i];
      if (b.label === db.label && b.text === db.text) return;
      const inner = [
        b.label
          ? `<strong class="text-brand">${esc(b.label)}:</strong>` : "",
        b.text ? `<span class="text-gray-600">${esc(b.text)}</span>` : "",
      ].filter(Boolean).join(" ");
      out = out.replace(
        new RegExp(`<li\\b([^>]*\\bdata-about-bullet="${key}:${i}"[^>]*)>[\\s\\S]*?</li>`, "i"),
        (_m, attrs: string) =>
          `<li${addKeep(attrs)}><span class="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-brand" aria-hidden="true"></span><span>${inner}</span></li>`);
    });
    if (s.image || s.imageAlt !== ds.imageAlt)
      out = replaceImage(out, "data-about-image", key,
        s.image, s.imageAlt, s.imageAlt !== ds.imageAlt);
  }

  /* Features. */
  if (content.features.enabled) {
    const f = content.features;
    if (f.heading !== d.features.heading ||
        f.headingBold !== d.features.headingBold)
      out = replaceMarked(out, "data-about-heading", "features",
        headingInner(f.heading, f.headingBold), true);
    f.items.forEach((item, i) => {
      const di = d.features.items[i];
      if (item.title === di.title && item.text === di.text) return;
      out = replaceMarked(out, "data-about-feature", String(i),
        `<h3 class="text-xl font-bold text-brand">${esc(item.title)}</h3>` +
        `<p class="mt-1 text-lg leading-relaxed text-gray-600">${esc(item.text)}</p>`,
        true);
    });
    if (f.image || f.imageAlt !== d.features.imageAlt)
      out = replaceImage(out, "data-about-image", "features",
        f.image, f.imageAlt, f.imageAlt !== d.features.imageAlt);
  }

  /* Closing panel + CTA. */
  if (content.closing.enabled) {
    const c = content.closing;
    if (c.heading !== d.closing.heading ||
        c.headingBold !== d.closing.headingBold)
      out = replaceMarked(out, "data-about-heading", "closing",
        headingInner(c.heading, c.headingBold), true);
    if (c.body !== d.closing.body)
      out = replaceBody(out, "closing", c.body, true);
    if (!c.ctaEnabled) {
      out = out.replace(
        /<a\b[^>]*\bdata-about-cta="button"[^>]*>[\s\S]*?<\/a>\s*/i, "");
    } else if (c.ctaLabel !== d.closing.ctaLabel ||
               c.ctaUrl !== d.closing.ctaUrl) {
      out = out.replace(
        /<a\b([^>]*\bdata-about-cta="button"[^>]*)>[\s\S]*?<\/a>/i,
        (_m, attrs: string) => {
          const next = /\bhref="[^"]*"/i.test(attrs)
            ? attrs.replace(/\bhref="[^"]*"/i, () => `href="${esc(c.ctaUrl)}"`)
            : `${attrs} href="${esc(c.ctaUrl)}"`;
          return `<a${addKeep(next)}>${esc(c.ctaLabel)}</a>`;
        });
    }
  }

  return out;
}
