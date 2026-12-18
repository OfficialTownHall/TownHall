import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  DEFAULT_PROFILE_PHOTO,
  DEFAULT_PROFILE_PHOTO_ADMIN,
  applyProfileMainPhotoToHtml,
  applyViewerProfilePhotoToHtml,
  savedProfilePhoto,
} from "../lib/profile-photo";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const PROFILE_PAGES = [
  "member-profile.html",
  "member-profile-voting-history.html",
  "member-profile-experience.html",
];
const UPLOADED = "/uploads/avatar/avatar-1-abc.jpg";

test("saved photo values: uploads, seeded site image and https only", () => {
  assert.equal(savedProfilePhoto(UPLOADED), UPLOADED);
  assert.equal(savedProfilePhoto("/images/avatar-brian.jpg"),
    "/images/avatar-brian.jpg");
  assert.equal(savedProfilePhoto("/images/avatars/emily.chen.png"),
    "/images/avatars/emily.chen.png");
  assert.equal(savedProfilePhoto("https://example.com/me.jpg"),
    "https://example.com/me.jpg");
  // No photo saved / the faded default / unsafe values paint default.
  for (const v of [null, undefined, "", "  ", "images/avatar-default.svg",
    "/images/avatar-default.svg", "javascript:alert(1)",
    "/uploads/avatar/../secret.jpg", 'x" onerror="alert(1)',
    "http://example.com/me.jpg", "data:image/png;base64,AAAA", 42]) {
    assert.equal(savedProfilePhoto(v), null, String(v));
  }
  // The default really is drawn faded.
  assert.match(read("public/images/avatar-default.svg"), /opacity="0\.45"/);
});

test("first paint: uploaded photo is the profile main photo, default never referenced", () => {
  for (const page of PROFILE_PAGES) {
    const html = applyProfileMainPhotoToHtml(read(`templates/${page}`), UPLOADED);
    assert.match(html,
      /<img id="profile-main-photo"[^>]*src="\/uploads\/avatar\/avatar-1-abc\.jpg"[^>]*fetchpriority="high"[^>]*data-profile-photo-owner="saved" \/>/,
      page);
    assert.match(html,
      /<link rel="preload" as="image" href="\/uploads\/avatar\/avatar-1-abc\.jpg"[^>]*data-profile-photo-preload \/>/,
      page);
    // The faded default is neither painted as the main photo nor
    // preloaded, so there is nothing to switch/flash from.
    assert.doesNotMatch(html, /id="profile-main-photo"[^>]*avatar-default/, page);
    assert.equal(html.match(/id="profile-main-photo"/g)?.length, 1, page);
    assert.equal(html.match(/data-profile-photo-preload/g)?.length, 1, page);
  }
});

test("first paint: no uploaded photo paints the faded default", () => {
  for (const page of PROFILE_PAGES) {
    const html = applyProfileMainPhotoToHtml(read(`templates/${page}`), null);
    assert.match(html,
      new RegExp(`<img id="profile-main-photo"[^>]*src="${DEFAULT_PROFILE_PHOTO.replace(/\//g, "\\/")}"[^>]*data-profile-photo-owner="default" \\/>`),
      page);
    assert.match(html,
      /<link rel="preload" as="image" href="images\/avatar-default\.svg"[^>]*data-profile-photo-preload \/>/,
      page);
  }
  const other = "<html><head></head><body>hi</body></html>";
  assert.equal(applyProfileMainPhotoToHtml(other, UPLOADED), other);
});

test("first paint: viewer photo in public header, admin topbar, account slot", () => {
  // Every public template with the account button: icon -> photo.
  const publicPages = readdirSync(path.join(process.cwd(), "templates"))
    .filter((f) => f.endsWith(".html"))
    .filter((f) => read(`templates/${f}`).includes('id="brian-menu-btn"'));
  assert.ok(publicPages.length >= 30, "header templates found");
  for (const page of publicPages) {
    const html = applyViewerProfilePhotoToHtml(read(`templates/${page}`), UPLOADED, "saved");
    assert.match(html,
      /id="brian-menu-btn"[\s\S]*?<img src="\/uploads\/avatar\/avatar-1-abc\.jpg"[^>]*data-profile-photo-viewer="saved" \/>/,
      page);
    const none = applyViewerProfilePhotoToHtml(
      read(`templates/${page}`), DEFAULT_PROFILE_PHOTO, "default");
    assert.match(none,
      /id="brian-menu-btn"[\s\S]*?<img src="images\/avatar-default\.svg"[^>]*data-profile-photo-viewer="default" \/>/,
      page);
  }
  // Every admin template topbar: faded default -> uploaded photo.
  const adminPages = readdirSync(path.join(process.cwd(), "templates/admin"))
    .filter((f) => f.endsWith(".html"))
    .filter((f) => read(`templates/admin/${f}`).includes("../images/avatar-default.svg"));
  assert.ok(adminPages.length >= 20, "admin templates found");
  for (const page of adminPages) {
    const html = applyViewerProfilePhotoToHtml(read(`templates/admin/${page}`), UPLOADED, "saved");
    assert.match(html,
      /<img src="\/uploads\/avatar\/avatar-1-abc\.jpg" alt="Brian"[^>]*data-profile-photo-viewer="saved" \/>/,
      page);
    const none = applyViewerProfilePhotoToHtml(
      read(`templates/admin/${page}`), DEFAULT_PROFILE_PHOTO_ADMIN, "default");
    assert.match(none,
      /<img src="\.\.\/images\/avatar-default\.svg" alt="Brian"[^>]*data-profile-photo-viewer="default" \/>/,
      page);
  }
  // Account Settings picture slot: black silhouette -> photo/default.
  const acct = applyViewerProfilePhotoToHtml(
    read("templates/account-settings.html"), UPLOADED, "saved");
  assert.match(acct,
    /id="profile-picture-slot"[^>]*><img src="\/uploads\/avatar\/avatar-1-abc\.jpg"[^>]*data-profile-photo-viewer="saved" \/><\/span>/);
  const acctNone = applyViewerProfilePhotoToHtml(
    read("templates/account-settings.html"), DEFAULT_PROFILE_PHOTO, "default");
  assert.match(acctNone,
    /id="profile-picture-slot"[^>]*><img src="images\/avatar-default\.svg"[^>]*data-profile-photo-viewer="default" \/><\/span>/);
});

test("route resolves owner + viewer photos server-side before sending HTML", () => {
  const route = read("app/[...slug]/route.ts");
  assert.match(route, /ownerPhoto = savedProfilePhoto\(user\.avatar\)/);
  assert.match(route, /ownerPhoto = savedProfilePhoto\(owner\.avatar\)/);
  assert.match(route, /applyProfileMainPhotoToHtml\(\s*html, ownerPhoto \? withBasePath\(ownerPhoto\) : null\)/);
  assert.match(route, /const viewerPhoto = savedProfilePhoto\(user\.avatar\)/);
  assert.match(route, /applyViewerProfilePhotoToHtml\(/);
});

test("client wiring never re-assigns or downgrades the painted photo", () => {
  const cp = read("public/js/complete-profile.js");
  // Same-URL guard + failed-fetch guard (photoKnown), and the
  // viewer's header/broadcast only follow their own profile.
  assert.match(cp, /img\.src !== new URL\(url, document\.baseURI\)\.href/);
  assert.match(cp, /\} else if \(photoKnown\) \{/);
  assert.match(cp, /photoKnown = true;/);
  assert.match(cp, /if \(ownProfile\) \{\s*window\.__thProfilePhoto = state\.photo;/);
  const aw = read("public/js/app-wiring.js");
  assert.match(aw, /function setPhotoSrc\(img, url\)/);
  assert.match(aw, /function profilePhotoUrl\(avatar\)/);
  // Forum replies/thread, comments, author card, profile, account
  // slot and project assignees all resolve uploaded-else-default.
  assert.match(aw, /avImg\.src = profilePhotoUrl\(reply\.authorAvatar\)/);
  assert.match(aw, /profilePhotoUrl\(t\.authorAvatar\)/);
  assert.match(aw, /profilePhotoUrl\(task\.assignee && task\.assignee\.avatar\)/);
  assert.doesNotMatch(aw, /avatarSvg/);
  const admin = read("public/js/admin-wiring.js");
  assert.match(admin, /img\[data-profile-photo-viewer\]/);
  const expert = read("public/js/expert-search.js");
  assert.match(expert, /m\.avatar && !\/avatar-default\\\.svg\/\.test\(m\.avatar\)/);
  // Civil overlay never themes the painted viewer/owner photos.
  const overlay = read("public/js/vertical-theme.js");
  assert.match(overlay, /data-profile-photo-viewer/);
  assert.match(overlay, /data-profile-photo-owner/);
});
