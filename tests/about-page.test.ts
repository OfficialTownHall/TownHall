import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  AboutPageValidationError,
  DEFAULT_ABOUT_CONTENT,
  applyAboutPageToHtml,
  collectAboutUploads,
  isAboutUploadUrl,
  isDefaultAboutContent,
  isValidCtaUrl,
  parseYouTubeId,
  sanitizeAboutContent,
  setAboutSlot,
  validateAboutContent,
  type AboutContent,
} from "../lib/about-page";

const TEMPLATE = readFileSync(
  path.join(process.cwd(), "templates/about-us.html"), "utf8");
const clone = (c: AboutContent): AboutContent =>
  JSON.parse(JSON.stringify(c)) as AboutContent;

test("shipped defaults validate and apply as a no-op", () => {
  const c = validateAboutContent(clone(DEFAULT_ABOUT_CONTENT));
  assert.equal(isDefaultAboutContent(c), true);
  assert.equal(applyAboutPageToHtml(TEMPLATE, c), TEMPLATE);
  // Sign Up CTA points at the real registration page, not "#".
  assert.equal(DEFAULT_ABOUT_CONTENT.closing.ctaUrl, "register.html");
  assert.match(TEMPLATE, /href="register\.html" data-about-cta="button"/);
  const legacy = clone(DEFAULT_ABOUT_CONTENT);
  legacy.closing.ctaUrl = "#";
  assert.equal(validateAboutContent(legacy).closing.ctaUrl, "register.html");
  assert.equal(sanitizeAboutContent(null).hero.heading, "About Us");
  assert.equal(sanitizeAboutContent({ bogus: 1 }).hero.heading, "About Us");
  assert.equal(
    sanitizeAboutContent({ hero: { heading: "Our Story" } }).hero.heading,
    "Our Story");
});

test("template carries every About marker and the press logo marquee", () => {
  for (const marker of [
    'data-about-section="hero"', 'data-about-section="breadcrumb"',
    'data-about-section="intro"', 'data-about-section="logos"',
    'data-about-section="cooperative"', 'data-about-section="features"',
    'data-about-section="voting"', 'data-about-section="transparency"',
    'data-about-section="meetings"', 'data-about-section="redundancy"',
    'data-about-section="closing"', 'data-about-video="player"',
    'data-about-cta="button"',
  ]) assert.ok(TEMPLATE.includes(marker), marker);
  // Press logo marquee (like the promo index): two identical groups,
  // each the 5-logo set repeated twice, one uniform box class on all
  // 20 copies, alt text only on the first set, no arrows/dots/JS.
  const marquee = TEMPLATE.slice(
    TEMPLATE.indexOf('data-about-section="logos"'),
    TEMPLATE.indexOf("</section>", TEMPLATE.indexOf('data-about-section="logos"')));
  assert.equal((marquee.match(/class="press-logo-group">/g) ?? []).length, 1);
  assert.equal(
    (marquee.match(/class="press-logo-group" aria-hidden="true"/g) ?? []).length, 1);
  assert.equal((marquee.match(/class="press-logo-img"/g) ?? []).length, 20);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (marquee.match(new RegExp(`data-about-logo="${i}"`, "g")) ?? []).length,
      4, `logo ${i} every copy`);
  assert.deepEqual(
    [...marquee.matchAll(/<img[^>]*\balt="([^"]*)"/g)].map((m) => m[1]),
    ["CNN", "WIRED", "cnet", "Microsoft", "reddit",
      ...Array(15).fill("")]);
  assert.doesNotMatch(marquee, /data-slider-prev|data-slider-next|slider-dot|class=\"logo-slide/);
  assert.doesNotMatch(TEMPLATE, /js\/about-us\.js/);
});

test("marquee CSS: seamless loop, uniform box, hover pause, reduced motion", () => {
  for (const file of ["public/css/input.css", "public/css/tailwind.css"]) {
    const css = readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(css, /\.press-logo-marquee \{ overflow: hidden; \}/, file);
    assert.match(css, /\.press-logo-track \{[^}]*width: max-content;[^}]*animation: press-logo-scroll 80s linear infinite;/, file);
    assert.match(css, /@keyframes press-logo-scroll \{\s*to \{ transform: translateX\(-50%\); \}/, file);
    // Uniform promo box + grayscale, colour on hover.
    assert.match(css, /\.press-logo-img \{[^}]*width: 180px;[^}]*height: 56px;[^}]*flex: 0 0 180px;[^}]*object-fit: contain;[^}]*filter: grayscale\(1\);[^}]*opacity: 0\.72;/, file);
    assert.match(css, /\.press-logo-img:hover \{ filter: none; opacity: 1; \}/, file);
    assert.match(css, /\.press-logo-group \{[^}]*gap: 72px;[^}]*padding-right: 72px;/, file);
    // Pause on hover/focus; stop for reduced motion; smaller box small screens.
    assert.match(css, /\.press-logo-marquee:hover \.press-logo-track,[^}]*animation-play-state: paused;/, file);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.press-logo-track \{ animation: none; \}/, file);
    assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.press-logo-img \{ width: 150px; height: 48px; flex-basis: 150px; \}/, file);
  }
});

test("custom text is escaped, marked keep, defaults untouched", () => {
  const c = clone(DEFAULT_ABOUT_CONTENT);
  c.hero.heading = "Our <Story> & Co";
  c.cooperative.body = "First para.\n\nSecond <b>para</b>.";
  c.cooperative.bullets[0] = { label: "New Label", text: "New text." };
  c.features.items[3] = { title: "Voting!", text: "Every member counts." };
  const out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(c));
  assert.match(out, /data-about-field="hero\.heading" data-vertical-keep>Our &lt;Story&gt; &amp; Co</);
  assert.match(out, /data-about-breadcrumb="current" data-vertical-keep>Our &lt;Story&gt; &amp; Co</);
  assert.match(out, /First para\.<\/p>\s*<p[^>]*>Second &lt;b&gt;para&lt;\/b&gt;\.<\/p>/);
  assert.match(out, /<strong class="text-brand">New Label:<\/strong> <span class="text-gray-600">New text\.<\/span>/);
  assert.match(out, /<h3 class="text-xl font-bold text-brand">Voting!<\/h3>/);
  // Untouched default heading keeps no keep-marker (civil rewords it).
  assert.match(out, /data-about-field="intro\.heading">Cooperative Web Hosting</);
  assert.doesNotMatch(out, /data-about-field="intro\.heading" data-vertical-keep/);
});

test("section toggles remove sections; CTA toggle removes button", () => {
  const c = clone(DEFAULT_ABOUT_CONTENT);
  c.hero.enabled = false;
  c.breadcrumb.enabled = false;
  c.logos.enabled = false;
  c.voting.enabled = false;
  c.closing.ctaEnabled = false;
  const out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(c));
  for (const gone of ["hero", "breadcrumb", "logos", "voting"])
    assert.doesNotMatch(out, new RegExp(`data-about-section="${gone}"`), gone);
  assert.doesNotMatch(out, /data-about-cta="button"/);
  assert.match(out, /data-about-section="cooperative"/);
  assert.match(out, /data-about-section="closing"/);
});

test("video: YouTube forms, uploaded file, and none", () => {
  for (const [url, id] of [
    ["https://www.youtube.com/watch?v=YUddTrEyuXk&t=4", "YUddTrEyuXk"],
    ["https://youtu.be/YUddTrEyuXk?si=x", "YUddTrEyuXk"],
    ["youtube.com/shorts/abcDEF123_-", "abcDEF123_-"],
    ["https://www.youtube-nocookie.com/embed/abcDEF123_-", "abcDEF123_-"],
    ["abcDEF123_-", "abcDEF123_-"],
  ] as const) assert.equal(parseYouTubeId(url), id, url);
  for (const bad of ["https://evil.example/watch?v=YUddTrEyuXk",
    "https://youtube.com/watch?v=", "javascript:alert(1)", "", 42])
    assert.equal(parseYouTubeId(bad), null, String(bad));

  const yt = clone(DEFAULT_ABOUT_CONTENT);
  yt.intro.videoType = "youtube";
  yt.intro.youtubeUrl = "https://www.youtube.com/watch?v=abcDEF123_-";
  let out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(yt));
  assert.match(out, /youtube-nocookie\.com\/embed\/abcDEF123_-/);
  assert.doesNotMatch(out, /embed\/YUddTrEyuXk/);

  const up = clone(DEFAULT_ABOUT_CONTENT);
  up.intro.videoType = "upload";
  up.intro.videoUpload = "/uploads/about/about-video-x.mp4";
  out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(up));
  assert.match(out, /<video[^>]*controls[^>]*src="\/uploads\/about\/about-video-x\.mp4"/);
  assert.doesNotMatch(out, /<iframe/);

  const none = clone(DEFAULT_ABOUT_CONTENT);
  none.intro.videoType = "none";
  out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(none));
  assert.doesNotMatch(out, /data-about-video="player"/);
  assert.match(out, /data-about-section="intro"/);
});

test("theme explainer is default; old YouTube default migrates", () => {
  assert.equal(DEFAULT_ABOUT_CONTENT.intro.videoType, "theme");
  const out = applyAboutPageToHtml(TEMPLATE,
    validateAboutContent(clone(DEFAULT_ABOUT_CONTENT)));
  assert.match(out, /data-about-theme-video[^>]*about-cooperative\.mp4/);
  assert.match(out, /about-cooperative\.vtt/);
  assert.doesNotMatch(out, /YUddTrEyuXk/);
});

test("uploaded images and marquee logos replace every copy", () => {
  const c = clone(DEFAULT_ABOUT_CONTENT);
  c.cooperative.image = "/uploads/about/about-cooperative-x.png";
  c.cooperative.imageAlt = "Our new illustration";
  c.logos.items[1] = { image: "/uploads/about/about-logo-1-y.svg", alt: "Partner" };
  c.meta.shareImage = "/uploads/about/about-share-z.jpg";
  c.meta.title = "About Our Co-op";
  const out = applyAboutPageToHtml(TEMPLATE, validateAboutContent(c));
  assert.match(out, /src="\/uploads\/about\/about-cooperative-x\.png" alt="Our new illustration"[^>]*data-about-custom-image/);
  // All 4 marquee copies of logo 1 get the uploaded src; the custom
  // alt lands only on the first (accessible) copy.
  assert.equal(
    (out.match(/src="\/uploads\/about\/about-logo-1-y\.svg"/g) ?? []).length, 4);
  assert.match(out, /alt="Partner" class="press-logo-img" loading="lazy" decoding="async" data-about-logo="1" data-about-custom-image data-vertical-keep/);
  assert.equal((out.match(/alt="Partner"/g) ?? []).length, 1);
  assert.match(out, /<title>About Our Co-op<\/title>/);
  assert.match(out, /property="og:image" content="\/uploads\/about\/about-share-z\.jpg"/);
  assert.match(out, /<html[^>]*data-about-meta-title[^>]*data-about-meta-image/);
  assert.deepEqual(collectAboutUploads(validateAboutContent(c)).sort(), [
    "/uploads/about/about-cooperative-x.png",
    "/uploads/about/about-logo-1-y.svg",
    "/uploads/about/about-share-z.jpg",
  ]);
});

test("validation rejects bad documents", () => {
  const bad = (mutate: (c: AboutContent) => void, pattern: RegExp) => {
    const c = clone(DEFAULT_ABOUT_CONTENT);
    mutate(c);
    assert.throws(() => validateAboutContent(c),
      (e: unknown) => e instanceof AboutPageValidationError &&
        pattern.test((e as Error).message));
  };
  bad((c) => { (c as unknown as Record<string, unknown>).bogus = 1; },
    /Unknown field/);
  bad((c) => { c.hero.enabled = "yes" as never; }, /must be true or false/);
  bad((c) => { c.hero.heading = "  "; }, /must not be empty/);
  bad((c) => { c.meta.title = "x".repeat(201); }, /200 characters/);
  bad((c) => { c.intro.youtubeUrl = "https://example.com/v"; },
    /valid YouTube/);
  bad((c) => { c.intro.videoType = "upload"; }, /Upload a video/);
  bad((c) => { c.logos.items = c.logos.items.slice(0, 4); },
    /exactly 5 logos/);
  bad((c) => { c.cooperative.bullets = []; }, /exactly 3 bullets/);
  bad((c) => { c.features.items = c.features.items.slice(0, 5); },
    /exactly 6 items/);
  bad((c) => { c.cooperative.image = "https://evil.example/x.png"; },
    /uploaded About/);
  bad((c) => { c.closing.ctaUrl = "javascript:alert(1)"; }, /ctaUrl/);
  assert.equal(isAboutUploadUrl("/uploads/about/about-logo-0-a.png"), true);
  assert.equal(isAboutUploadUrl("/uploads/about/../secret"), false);
  for (const ok of ["#", "#signup", "register.html", "/register.html",
    "https://example.com/join", "mailto:hi@example.com"])
    assert.equal(isValidCtaUrl(ok), true, ok);
  for (const no of ["//evil.example", "data:text/html,x", "a b.html"])
    assert.equal(isValidCtaUrl(no), false, no);
});

test("setAboutSlot covers share, sections, logos and video", () => {
  const c = clone(DEFAULT_ABOUT_CONTENT);
  assert.equal(setAboutSlot(c, "logo-4", "/uploads/about/l.png"), null);
  assert.equal(c.logos.items[4].image, "/uploads/about/l.png");
  assert.equal(setAboutSlot(c, "logo-4", null), "/uploads/about/l.png");
  setAboutSlot(c, "video", "/uploads/about/v.mp4");
  assert.equal(c.intro.videoType, "upload");
  setAboutSlot(c, "video", null);
  assert.equal(c.intro.videoType, "theme");
  assert.throws(() => setAboutSlot(c, "nope", null), /Unknown About/);
});

test("admin sidebar About Us link under Content on every admin page", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  const files = readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.ok(files.includes("about-us.html"));
  for (const f of files) {
    const html = readFileSync(path.join(dir, f), "utf8");
    const blog = html.indexOf("<span>Blog Posts</span>");
    const about = html.indexOf('<a href="about-us.html"');
    const policies = html.indexOf("<span>Policy Pages</span>");
    assert.ok(blog !== -1 && about > blog && policies > about,
      `${f}: About Us between Blog Posts and Policy Pages`);
    assert.match(html, /href="about-us\.html"[^>]*><svg[^>]*><circle cx="12" cy="12" r="9"\/><path d="M12 16v-4M12 8h\.01"\/><\/svg><span>About Us<\/span>/, f);
  }
  const page = readFileSync(path.join(dir, "about-us.html"), "utf8");
  assert.match(page, /<title>About Us — TownHall Admin<\/title>/);
  assert.match(page, /href="about-us\.html" aria-current="page"/);
  assert.match(page, /id="about-fields"/);
  assert.match(page, /id="about-save-btn"/);
  assert.match(page, /id="about-reset-btn"/);
  const wiring = readFileSync(
    path.join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /"about-us\.html": loadAboutUs/);
  assert.match(wiring, /\/api\/admin\/about-page\/upload/);
});

test("civil overlay respects custom About content", () => {
  const vt = readFileSync(
    path.join(process.cwd(), "public/js/vertical-theme.js"), "utf8");
  assert.match(vt, /uploads\/about\//);
  assert.match(vt, /data-about-custom-image/);
  assert.match(vt, /data-about-meta-title/);
  assert.match(vt, /data-about-meta-description/);
  assert.match(vt, /data-about-meta-image/);
  const settings = readFileSync(
    path.join(process.cwd(), "app/api/admin/settings/route.ts"), "utf8");
  assert.match(settings, /isAboutPageKey/);
  assert.match(settings, /Admin > Content > About Us/);
});
