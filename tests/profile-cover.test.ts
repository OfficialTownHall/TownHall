import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  GENERIC_PROFILE_COVER,
  PROFILE_COVER_PAGES,
  applyProfileCoverToHtml,
  savedProfileCover,
} from "../lib/profile-cover";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const PAGES = [
  "member-profile.html",
  "member-profile-voting-history.html",
  "member-profile-experience.html",
];

test("saved cover values: uploads, seeded site image and https only", () => {
  assert.equal(savedProfileCover("/uploads/profile/cover-1-abc.jpg"),
    "/uploads/profile/cover-1-abc.jpg");
  assert.equal(savedProfileCover("/images/member-profile-cover.jpg"),
    "/images/member-profile-cover.jpg");
  assert.equal(savedProfileCover("https://example.com/cover.jpg"),
    "https://example.com/cover.jpg");
  // No cover saved / the generic default / unsafe values paint generic.
  for (const v of [null, undefined, "", "  ", "images/cover-default.svg",
    "/images/cover-default.svg", "javascript:alert(1)",
    "/uploads/profile/../secret.jpg", 'x" onerror="alert(1)',
    "http://example.com/cover.jpg", 42]) {
    assert.equal(savedProfileCover(v), null, String(v));
  }
});

test("first paint: saved cover is in the served HTML, generic never referenced", () => {
  for (const page of PAGES) {
    assert.ok(PROFILE_COVER_PAGES.has(page), page);
    const html = applyProfileCoverToHtml(
      read(`templates/${page}`), "/uploads/profile/cover-1-abc.jpg");
    assert.match(html,
      /<img id="profile-cover-img" src="\/uploads\/profile\/cover-1-abc\.jpg"[^>]*fetchpriority="high"[^>]*data-profile-cover="saved" \/>/,
      page);
    assert.match(html,
      /<link rel="preload" as="image" href="\/uploads\/profile\/cover-1-abc\.jpg"[^>]*data-profile-cover-preload \/>/,
      page);
    // The generic cover is neither painted nor preloaded, so there
    // is nothing to switch/flash from on load, reload or navigation.
    assert.doesNotMatch(html, /cover-default\.svg/, page);
    // Exactly one cover img and one cover preload.
    assert.equal(html.match(/id="profile-cover-img"/g)?.length, 1, page);
    assert.equal(html.match(/data-profile-cover-preload/g)?.length, 1, page);
  }
});

test("first paint: no saved cover paints the generic TownHall cover", () => {
  for (const page of PAGES) {
    const html = applyProfileCoverToHtml(read(`templates/${page}`), null);
    assert.match(html,
      new RegExp(`<img id="profile-cover-img" src="${GENERIC_PROFILE_COVER.replace(/\//g, "\\/")}"[^>]*data-profile-cover="generic" \\/>`),
      page);
    assert.match(html,
      /<link rel="preload" as="image" href="images\/cover-default\.svg"[^>]*data-profile-cover-preload \/>/,
      page);
  }
  // HTML without a profile cover is untouched.
  const other = "<html><head></head><body>hi</body></html>";
  assert.equal(applyProfileCoverToHtml(other, "/uploads/profile/x.jpg"), other);
});

test("route resolves the owner's cover server-side before sending HTML", () => {
  const route = read("app/[...slug]/route.ts");
  assert.match(route, /PROFILE_COVER_PAGES\.has\(fileName\)/);
  assert.match(route, /applyProfileCoverToHtml\(html, cover \? withBasePath\(cover\) : null\)/);
  // Own profile from the session record; another member (?id= or a
  // profile-address slug owner) via one lookup gated by the same
  // profile-visibility rule as the API.
  assert.match(route, /coverPhoto\?: string \| null/);
  assert.match(route, /profileOwner\s*\n?\s*\? profileOwner\.id/);
  assert.match(route, /const canSeeProfile = privileged \|\| visibility === "public" \|\|\s*\n?\s*visibility === "members-only";/);
  assert.match(route, /else if \(owner && canSeeProfile\) \{\s*\n?\s*cover = savedProfileCover\(owner\.coverPhoto\);/);
});

test("client wiring never re-assigns or downgrades the painted cover", () => {
  const cp = read("public/js/complete-profile.js");
  // Same-URL guard + failed-fetch guard (coverKnown).
  assert.match(cp, /coverImg\.src !== new URL\(coverSrc, document\.baseURI\)\.href/);
  assert.match(cp, /if \(coverImg && \(coverKnown \|\| state\.cover\)\)/);
  assert.match(cp, /coverKnown = true;/);
  const mp = read("public/js/member-profile.js");
  assert.match(mp, /coverImg\.src !== dataUrl/);
});
