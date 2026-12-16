/**
 * TownHall — "Complete Profile" 10-step checklist (member-profile.html).
 *
 * Steps (10% each): Create Username, Select Profile URL, Upload
 * Profile Photo, Upload Cover Photo, Write About Description,
 * Upload About Video, Write Experience Paragraph, Add Subject Matter
 * Expert Tags, Add Current Occupation, Add Photos For Photo Gallery.
 *
 * Each step is a link that opens a modal with the relevant fields.
 * Saving a step checks its checkbox, repaints the ring/percentage
 * (js/member-profile.js listens for checkbox changes) and reflects
 * the saved data on the profile (avatar, cover, URL line, About
 * text, About video, Experience paragraph + skill list, Occupation,
 * Photo Gallery). When all 10 steps are complete the whole
 * "Complete Profile" section is removed from the page.
 *
 * Two modes, same UI:
 *  - Next.js app (window.__TH__ present): state comes from
 *    GET /api/me/profile, text steps save via PATCH /api/me/profile,
 *    photo via POST /api/me/avatar, cover/gallery/video via
 *    POST /api/me/profile-media. Viewing another member (?id=)
 *    hides the checklist and only reflects their saved fields.
 *  - Static site: browser-local only. State persists in
 *    localStorage "townhall.completeProfile.v1" (images downscaled
 *    to data URLs so they fit), and username/about/tags/photo also
 *    sync into the account-settings store. Nothing is uploaded.
 */
(function () {
  "use strict";
  var section = document.getElementById("complete-profile-section");
  if (!section) return;
  var APP = !!window.__TH__;

  /* Subpath installs (e.g. /townhall/demo): prefix root-absolute URLs. */
  var BASE = ((window.__TH__ || {}).basePath || "").replace(/\/+$/, "");
  function bp(p) {
    p = String(p == null ? "" : p);
    if (!BASE || p.charAt(0) !== "/" || p === BASE || p.indexOf(BASE + "/") === 0) return p;
    return BASE + p;
  }
  function bpData(v) {
    if (!BASE || v == null) return v;
    if (typeof v === "string") return /^\/(uploads|images)\//.test(v) ? bp(v) : v;
    if (Array.isArray(v)) return v.map(bpData);
    if (typeof v === "object") { var o = {}; for (var k in v) o[k] = bpData(v[k]); return o; }
    return v;
  }
  var params = new URLSearchParams(window.location.search);
  var viewId = params.get("id");
  var ownProfile = !APP || !viewId ||
    (window.__TH__.user && String(window.__TH__.user.id) === String(viewId));

  var STEPS = [
    { key: "username", label: "Create Username" },
    { key: "profileUrl", label: "Select Profile URL" },
    { key: "photo", label: "Upload Profile Photo" },
    { key: "cover", label: "Upload Cover Photo" },
    { key: "about", label: "Write About Description" },
    { key: "aboutVideo", label: "Upload About Video" },
    { key: "experience", label: "Write Experience Paragraph" },
    { key: "tags", label: "Add Subject Matter Expert Tags" },
    { key: "occupation", label: "Add Current Occupation" },
    { key: "gallery", label: "Add Photos For Photo Gallery" },
    { key: "portfolio", label: "Add Portfolio Link" }
  ];
  var USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/;
  var SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/;
  var RESERVED = ["admin", "login", "register", "blog", "townhall", "forum", "forums", "meetings", "projects", "api", "member-profile", "account-settings", "privacy", "terms-of-service", "cookie-policy", "support", "help", "www", "webhosting", "coop"];

  var state = {
    username: "", profileUrl: "", photo: "", cover: "", about: "",
    aboutVideo: "", experience: "", tags: [], occupation: "", companyLogo: "", gallery: [], portfolio: "", github: ""
  };

  function done(key) {
    var v = state[key];
    if (Array.isArray(v)) return v.length > 0;
    return !!(v && String(v).trim());
  }
  function doneCount() {
    return STEPS.filter(function (s) { return done(s.key); }).length;
  }


  /* ---------------- Photo Gallery lightbox (Brian, 2026-12-13) ----
   * Clicking a photo in the right-rail Photo Gallery opens it
   * full screen (whole viewport, image contained) with a large X
   * close button top-right. Escape, backdrop click and the X all
   * close it; arrow keys / on-screen arrows move between photos. */
  var galleryLightbox = null;
  var galleryIndex = 0;
  var galleryReturnFocus = null;
  function closeGalleryLightbox() {
    if (!galleryLightbox) return;
    galleryLightbox.remove();
    galleryLightbox = null;
    document.removeEventListener("keydown", galleryLightboxKeys, true);
    document.body.style.overflow = "";
    if (galleryReturnFocus && galleryReturnFocus.focus) galleryReturnFocus.focus();
    galleryReturnFocus = null;
  }
  function paintGalleryLightbox() {
    if (!galleryLightbox) return;
    var photos = state.gallery || [];
    if (!photos.length) { closeGalleryLightbox(); return; }
    galleryIndex = ((galleryIndex % photos.length) + photos.length) % photos.length;
    var img = galleryLightbox.querySelector("[data-gallery-lightbox-img]");
    img.src = photos[galleryIndex];
    img.alt = "Profile gallery photo " + (galleryIndex + 1) + " of " + photos.length;
    var counter = galleryLightbox.querySelector("[data-gallery-counter]");
    if (counter) counter.textContent = (galleryIndex + 1) + " / " + photos.length;
    galleryLightbox.querySelectorAll("[data-gallery-nav]").forEach(function (b) {
      b.style.display = photos.length > 1 ? "flex" : "none";
    });
  }
  function galleryLightboxKeys(e) {
    if (!galleryLightbox) return;
    if (e.key === "Escape") { e.preventDefault(); closeGalleryLightbox(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); galleryIndex += 1; paintGalleryLightbox(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); galleryIndex -= 1; paintGalleryLightbox(); }
  }
  function openGalleryLightbox(index, trigger) {
    closeGalleryLightbox();
    galleryIndex = index || 0;
    galleryReturnFocus = trigger || document.activeElement;
    var overlay = document.createElement("div");
    overlay.id = "photo-gallery-lightbox";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Photo Gallery full screen view");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:300;background:rgba(0,0,0,0.96);" +
      "display:flex;align-items:center;justify-content:center;";
    var navBtn =
      "position:absolute;top:50%;transform:translateY(-50%);z-index:2;" +
      "width:56px;height:56px;border-radius:9999px;border:2px solid rgba(255,255,255,0.7);" +
      "background:rgba(0,0,0,0.55);color:#fff;font-size:34px;line-height:1;cursor:pointer;" +
      "display:flex;align-items:center;justify-content:center;";
    overlay.innerHTML =
      '<img data-gallery-lightbox-img alt="" style="max-width:100vw;max-height:100dvh;' +
      'width:auto;height:auto;object-fit:contain;display:block;" />' +
      '<button type="button" data-gallery-close aria-label="Close full screen photo" ' +
      'title="Close" style="position:absolute;top:16px;right:16px;z-index:3;width:56px;height:56px;' +
      'border-radius:9999px;border:2px solid rgba(255,255,255,0.85);background:rgba(0,0,0,0.65);' +
      'color:#fff;font-size:36px;line-height:1;cursor:pointer;display:flex;align-items:center;' +
      'justify-content:center;">&times;</button>' +
      '<button type="button" data-gallery-nav="prev" aria-label="Previous photo" style="' +
      navBtn + 'left:16px;">&#8249;</button>' +
      '<button type="button" data-gallery-nav="next" aria-label="Next photo" style="' +
      navBtn + 'right:16px;">&#8250;</button>' +
      '<div data-gallery-counter style="position:absolute;bottom:16px;left:50%;' +
      'transform:translateX(-50%);z-index:2;color:#fff;font-size:16px;font-weight:600;' +
      'background:rgba(0,0,0,0.55);border-radius:9999px;padding:4px 14px;"></div>';
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeGalleryLightbox();
    });
    overlay.querySelector("[data-gallery-close]").addEventListener("click", closeGalleryLightbox);
    overlay.querySelector('[data-gallery-nav="prev"]').addEventListener("click", function () {
      galleryIndex -= 1; paintGalleryLightbox();
    });
    overlay.querySelector('[data-gallery-nav="next"]').addEventListener("click", function () {
      galleryIndex += 1; paintGalleryLightbox();
    });
    document.body.appendChild(overlay);
    galleryLightbox = overlay;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", galleryLightboxKeys, true);
    paintGalleryLightbox();
    overlay.querySelector("[data-gallery-close]").focus();
  }

  /* ---------------- reflection on the profile page ---------------- */
  function reflect() {
    if (state.photo) {
      /* Main profile photo + every authored avatar of this member
         on the page, plus the header account avatar. Broadcast so
         comment renderers (site.js / app-wiring.js) repaint their
         own avatars immediately, not just on reload. */
      window.__thProfilePhoto = state.photo;
      document.querySelectorAll(
        '#profile-main-photo, [data-profile-photo], img[alt="Brian Modansky"]'
      ).forEach(function (img) { img.src = state.photo; });
      var btn = document.getElementById("brian-menu-btn");
      var slot = btn && btn.querySelector("span");
      if (slot) {
        var hImg = slot.querySelector("img");
        if (!hImg) {
          slot.textContent = "";
          hImg = document.createElement("img");
          hImg.alt = "";
          hImg.className = "h-9 w-9 rounded-full object-cover";
          slot.appendChild(hImg);
        }
        hImg.src = state.photo;
      }
      document.dispatchEvent(new CustomEvent("townhall:profile-photo", {
        detail: { photo: state.photo }
      }));
    }
    var coverImg = document.getElementById("profile-cover-img");
    if (coverImg && state.cover) coverImg.src = state.cover;
    var urlLink = document.getElementById("profile-url-link");
    var slug = state.profileUrl || state.username;
    if (urlLink && slug) {
      urlLink.href = "https://townhall.webhosting.coop/" + slug;
      urlLink.textContent = "https://townhall.webhosting.coop/" + slug;
    }
    // Text underneath the person's name: username and occupation
    // update immediately on every Complete Profile save
    // (reflect() runs after each save) and on load from saved data,
    // alongside the profile URL line above. Parts with no saved
    // value stay empty; the whole headline stays hidden until at
    // least one of them is set. The About description is NOT shown
    // here under the username/name (removed 2026-12-13) — it only
    // appears in the main About section below. The "Expert in: ..."
    // tags line is NOT shown here either (removed 2026-12-13) —
    // Subject Matter Expert Tags still fill the Experience
    // section's skill list below.
    var headline = document.getElementById("profile-headline");
    if (headline) {
      var hUser = document.getElementById("profile-headline-username");
      var hOcc = document.getElementById("profile-headline-occupation");
      var username = (state.username || "").trim();
      var occupation = (state.occupation || "").trim();
      if (hUser) hUser.textContent = username ? "@" + username : "";
      if (hOcc) hOcc.textContent = occupation
        ? (username ? " \u00b7 " : "") + occupation : "";
      headline.classList.toggle("hidden", !(username || occupation));
    }
    // About section stays hidden (authored empty + hidden) until
    // the Write About Description step is completed; then it shows
    // with the saved text. The static Display Biography privacy
    // toggle still wins when it is off.
    var aboutText = document.getElementById("about-brian-text");
    var aboutSection = document.getElementById("about-brian-section") ||
      document.querySelector('section[aria-labelledby="about-brian-heading"]');
    if (aboutText) aboutText.textContent = done("about") ? state.about : "";
    if (aboutSection) {
      var biographyOff = !APP && window.TownhallSettings &&
        window.TownhallSettings.section("privacy")["Display Biography"] === false;
      aboutSection.classList.toggle("hidden", !done("about") || !!biographyOff);
    }
    var occ = document.getElementById("occupation-current");
    if (occ) {
      occ.textContent = state.occupation || "No occupation added yet.";
      occ.className = state.occupation ? "text-brand" : "text-gray-500";
    }
    var logoImg = document.getElementById("company-logo");
    var logoPh = document.getElementById("company-logo-placeholder");
    if (logoImg) {
      if (state.companyLogo) { logoImg.src = state.companyLogo; logoImg.classList.remove("hidden"); }
      else logoImg.classList.add("hidden");
    }
    if (logoPh) logoPh.classList.toggle("hidden", !!state.companyLogo);
    /* Portfolio link stays hidden until entered in Complete
       Profile (step 11); then it shows with the saved URL. */
    var portfolioWrap = document.getElementById("portfolio-link-wrap");
    var portfolioLink = document.getElementById("portfolio-link");
    if (portfolioWrap && portfolioLink) {
      var portfolio = (state.portfolio || "").trim();
      portfolioWrap.classList.toggle("hidden", !portfolio);
      if (portfolio) {
        portfolioLink.href = portfolio;
        portfolioLink.textContent = portfolio;
      }
    }
    /* GitHub URL (entered in the Experience modal or Account
       Settings) shows as a GitHub icon in the profile social row;
       hidden until entered, removed when cleared. */
    var socialRow = document.getElementById("profile-social-links");
    if (socialRow) {
      var github = (state.github || "").trim();
      var gh = socialRow.querySelector('[data-social="github"]');
      if (github && /^https?:\/\//i.test(github)) {
        if (!gh) {
          gh = document.createElement("a");
          gh.setAttribute("data-social", "github");
          gh.target = "_blank";
          gh.rel = "noreferrer";
          gh.setAttribute("aria-label", "GitHub profile");
          gh.innerHTML =
            '<svg viewBox="0 0 16 16" fill="currentColor" class="h-11 w-11 text-brand-dark" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
          socialRow.appendChild(gh);
        }
        gh.href = github;
        gh.classList.remove("hidden");
      } else if (gh) {
        gh.remove();
      }
      var anySocial = Array.prototype.some.call(
        socialRow.querySelectorAll("[data-social]"),
        function (a) { return !a.classList.contains("hidden"); });
      socialRow.classList.toggle("hidden", !anySocial);
      socialRow.classList.toggle("flex", anySocial);
    }
    /* Saved experience paragraph (any length, incl. short text)
       shows in the right-rail Experience card AND as the
       Professional Summary in the Experience tab panel. */
    if (state.experience && String(state.experience).trim()) {
      document.querySelectorAll(
        "#experience-paragraph, [data-experience-paragraph]"
      ).forEach(function (el) {
        el.textContent = state.experience;
        el.classList.remove("hidden");
      });
    }
    if (state.tags && state.tags.length) {
      var list = document.getElementById("experience-skill-list");
      if (list) {
        list.innerHTML = "";
        state.tags.forEach(function (t) {
          var li = document.createElement("li");
          /* Subject Matter Expert tag words link to the profile /
             expert search page, filtered to that tag. */
          var a = document.createElement("a");
          a.href = "expert-search.html?tag=" + encodeURIComponent(t);
          a.className = "dashed-link";
          a.textContent = t;
          li.appendChild(a);
          list.appendChild(li);
        });
      }
    }
    var gallerySection = document.getElementById("photo-gallery-section");
    var galleryGrid = document.getElementById("photo-gallery-grid");
    if (gallerySection && galleryGrid && state.gallery && state.gallery.length) {
      galleryGrid.innerHTML = "";
      state.gallery.forEach(function (src, i) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "block cursor-zoom-in rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-dark";
        btn.setAttribute("aria-label", "View gallery photo " + (i + 1) + " full screen");
        btn.title = "View full screen";
        var img = document.createElement("img");
        img.src = src;
        img.alt = "Profile gallery photo " + (i + 1);
        img.className = "aspect-square w-full rounded-lg object-cover";
        btn.appendChild(img);
        btn.addEventListener("click", function () { openGalleryLightbox(i, btn); });
        galleryGrid.appendChild(btn);
      });
      gallerySection.classList.remove("hidden");
    }
    var videoWrap = document.getElementById("about-video-wrap");
    if (videoWrap && !state.aboutVideo &&
        !document.getElementById("about-video-placeholder")) {
      /* Placeholder until an About video is uploaded (authored in
         the template; rebuilt here if a previous video was cleared). */
      videoWrap.innerHTML =
        '<div id="about-video-placeholder" class="mt-5 flex aspect-[4/3] w-full ' +
        'flex-col items-center justify-center gap-3 rounded-lg border-2 ' +
        'border-dashed border-gray-300 bg-gray-100 px-6 text-center" role="img" ' +
        'aria-label="About video placeholder \u2014 no About video has been uploaded yet">' +
        '<span class="flex h-20 w-20 items-center justify-center rounded-full bg-gray-300">' +
        '<svg viewBox="0 0 24 24" class="ml-1 h-10 w-10 text-gray-500" aria-hidden="true">' +
        '<path fill="currentColor" d="M8 5v14l11-7z" /></svg></span>' +
        '<p class="text-xl font-bold text-gray-600">About video coming soon</p>' +
        '<p class="text-base text-gray-500">No About video has been uploaded yet.</p></div>';
    }
    if (videoWrap && state.aboutVideo) {
      var yt = state.aboutVideo.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
      var vimeo = state.aboutVideo.match(/vimeo\.com\/(\d+)/);
      videoWrap.innerHTML = "";
      if (yt || vimeo) {
        var iframe = document.createElement("iframe");
        iframe.src = yt
          ? "https://www.youtube-nocookie.com/embed/" + yt[1]
          : "https://player.vimeo.com/video/" + vimeo[1];
        iframe.className = "aspect-[4/3] w-full rounded-lg";
        iframe.setAttribute("allowfullscreen", "");
        iframe.setAttribute("title", "About video");
        iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
        videoWrap.appendChild(iframe);
      } else {
        var video = document.createElement("video");
        video.src = state.aboutVideo;
        video.controls = true;
        video.className = "aspect-[4/3] w-full rounded-lg bg-black object-cover";
        videoWrap.appendChild(video);
      }
    }
  }

  /* ---------------- checklist + ring + section removal ---------------- */
  var removeTimer = null;
  function paint() {
    STEPS.forEach(function (s) {
      var box = section.querySelector('.profile-check[data-complete-item="' + s.key + '"]');
      if (box && box.checked !== done(s.key)) {
        box.checked = done(s.key);
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    // member-profile.js repaints ring/%/status from checkbox changes;
    // dispatch once more so a no-change paint still syncs the ring.
    var anyBox = section.querySelector(".profile-check");
    if (anyBox) anyBox.dispatchEvent(new Event("change", { bubbles: true }));
    if (doneCount() === STEPS.length) {
      // All complete: remove the section (brief pause so the member
      // sees 100% first when the last step was just saved).
      if (!removeTimer) {
        removeTimer = setTimeout(function () {
          section.remove();
        }, 900);
      }
    }
  }

  /* ---------------- persistence: static ---------------- */
  var STORE_KEY = "townhall.completeProfile.v1";
  function staticLoad() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (saved && typeof saved === "object") Object.assign(state, saved);
    } catch (e) { /* ignore */ }
    // Sync anything already saved in Account Settings.
    if (window.TownhallSettings) {
      var p = window.TownhallSettings.section("profile");
      if (!state.username && p.username) state.username = p.username;
      if (!state.about && p.about) state.about = p.about;
      if (!state.photo && p.photo) state.photo = p.photo;
      if ((!state.tags || !state.tags.length) && Array.isArray(p.tags) && p.tags.length)
        state.tags = p.tags;
      if (!state.github && p["github-url"]) state.github = p["github-url"];
    }
  }
  function staticSave() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      throw new Error("This browser's storage is full — try smaller images.");
    }
    if (window.TownhallSettings) {
      window.TownhallSettings.update("profile", {
        username: state.username || undefined,
        about: state.about || undefined,
        photo: state.photo || undefined,
        tags: state.tags && state.tags.length ? state.tags : undefined,
        "github-url": state.github || ""
      });
    }
  }

  /* ---------------- persistence: app API ---------------- */
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", headers: {} };
    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    if (opts.form) init.body = opts.form;
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || "Request failed (" + res.status + ")");
        return bpData(data);
      });
    });
  }
  function stateFromUser(u) {
    if (!u) return;
    state.username = u.username || "";
    state.profileUrl = u.profileUrl || "";
    state.photo = u.avatar || "";
    state.cover = u.coverPhoto || "";
    state.about = u.bio || "";
    state.aboutVideo = u.aboutVideo || "";
    state.experience = u.experienceParagraph || "";
    state.tags = Array.isArray(u.expertTags)
      ? u.expertTags
      : (typeof u.expertTags === "string" && u.expertTags
          ? u.expertTags.split(",").map(function (t) { return t.trim(); }).filter(Boolean)
          : []);
    state.occupation = u.title || "";
    state.companyLogo = u.companyLogo || "";
    state.gallery = Array.isArray(u.galleryPhotos) ? u.galleryPhotos : [];
    state.portfolio = u.portfolioUrl || "";
    state.github = u.githubUrl || "";
  }
  function appLoad() {
    var path = ownProfile ? bp("/api/me/profile") : bp("/api/members/") + encodeURIComponent(viewId);
    return api(path).then(function (r) {
      stateFromUser(r.user || r.member);
    }).catch(function () { /* checklist stays as authored */ });
  }

  /* ---------------- image helpers (static downscale) ---------------- */
  function downscale(file, maxDim) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file could not be read as an image.")); };
      img.src = url;
    });
  }
  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error("That file could not be read.")); };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- modal ---------------- */
  var INPUT = "width:100%;border:1px solid #9ca3af;border-radius:0.5rem;padding:0.625rem 1rem;font-size:1.125rem;margin-top:0.25rem";
  var LABEL = "display:block;font-size:1.125rem;font-weight:600";
  var HINT = "margin-top:0.25rem;font-size:0.875rem;color:#6b7280";

  function fieldHtml(step) {
    switch (step.key) {
      case "username":
        return '<label style="' + LABEL + '" for="cp-input">Username</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. DavinciEffect" autocomplete="username" />' +
          '<p style="' + HINT + '">3–30 letters, numbers, dots, dashes or underscores. This is also a sign-in name.</p>';
      case "profileUrl":
        return '<label style="' + LABEL + '" for="cp-input">Profile URL</label>' +
          '<div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.25rem"><span style="font-size:1.125rem;color:#374151">townhall.webhosting.coop/</span>' +
          '<input id="cp-input" type="text" style="' + INPUT + ';margin-top:0" placeholder="your-name" /></div>' +
          '<p id="cp-url-preview" style="' + HINT + '"></p>' +
          '<p style="' + HINT + '">3–40 letters, numbers or dashes. Must be unique.</p>';
      case "photo":
        return '<label style="' + LABEL + '" for="cp-file">Profile photo</label>' +
          '<input id="cp-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" style="' + INPUT + '" />' +
          '<img id="cp-preview" alt="Profile photo preview" style="display:none;margin-top:1rem;height:10rem;width:10rem;border-radius:9999px;object-fit:cover" />' +
          '<p style="' + HINT + '">' + (APP ? "JPG, PNG, GIF, WebP or AVIF, up to 5 MB." : "Saved in this browser only (static demo).") + '</p>';
      case "cover":
        return '<label style="' + LABEL + '" for="cp-file">Cover photo</label>' +
          '<input id="cp-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" style="' + INPUT + '" />' +
          '<img id="cp-preview" alt="Cover photo preview" style="display:none;margin-top:1rem;height:10rem;width:100%;border-radius:0.5rem;object-fit:cover" />' +
          '<p style="' + HINT + '">' + (APP ? "JPG, PNG, GIF, WebP or AVIF, up to 5 MB. A wide image works best." : "Saved in this browser only (static demo). A wide image works best.") + '</p>';
      case "about":
        return '<label style="' + LABEL + '" for="cp-input">About description</label>' +
          '<textarea id="cp-input" rows="6" style="' + INPUT + '" placeholder="Write a short description of your background and experience."></textarea>';
      case "aboutVideo":
        return '<label style="' + LABEL + '" for="cp-file">Upload about video</label>' +
          '<input id="cp-file" type="file" accept="video/mp4,video/webm,video/quicktime" style="' + INPUT + '" />' +
          '<p style="' + HINT + '">' + (APP ? "MP4, WebM or MOV, up to 50 MB." : "Static demo: videos up to about 2 MB can be kept in this browser; for larger videos paste a link below.") + '</p>' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input">…or paste a video link</label>' +
          '<input id="cp-input" type="url" style="' + INPUT + '" placeholder="https://www.youtube.com/watch?v=… or an MP4 link" />';
      case "experience":
        // Empty by default (Brian, 2026-12-13): the textarea never
        // opens pre-filled; a saved paragraph stays on the profile
        // until a new one is written and saved here.
        return '<label style="' + LABEL + '" for="cp-input">Experience paragraph</label>' +
          '<textarea id="cp-input" rows="6" style="' + INPUT + '" placeholder="Describe your experience — roles, skills and accomplishments."></textarea>' +
          (state.experience ? '<p style="' + HINT + '">You already have a saved experience paragraph — write a new one here to replace it, or leave this empty to keep it.</p>' : '') +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-2">GitHub URL (optional)</label>' +
          '<input id="cp-input-2" type="url" style="' + INPUT + '" placeholder="https://github.com/your-username" />' +
          '<p style="' + HINT + '">Shown as a GitHub icon with your social links on your profile. It stays hidden until you save it here.</p>';
      case "tags":
        return '<label style="' + LABEL + '" for="cp-input">Subject matter expert tags</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. UX Design, Figma, HTML &amp; CSS" />' +
          '<p style="' + HINT + '">Separate tags with commas.</p>';
      case "occupation":
        return '<label style="' + LABEL + '" for="cp-input">Current occupation</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. Co-Founder and Chairman" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-2">Company / organisation (optional)</label>' +
          '<input id="cp-input-2" type="text" style="' + INPUT + '" placeholder="e.g. WebHosting.coop" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-3">Portfolio URL (optional)</label>' +
          '<input id="cp-input-3" type="url" style="' + INPUT + '" placeholder="https://your-portfolio.example" />' +
          '<p style="' + HINT + '">Shown as the Portfolio link on your profile. It stays hidden until you save it here (or in step 11, Add Portfolio Link).</p>' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-file">Company logo (optional)</label>' +
          '<input id="cp-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" style="' + INPUT + '" />' +
          '<img id="cp-preview" alt="Company logo preview" style="display:none;margin-top:1rem;max-height:8rem;max-width:100%;border-radius:0.5rem" />' +
          '<p style="' + HINT + '">' + (state.companyLogo ? "A company logo is saved — choose a new image to replace it, or leave this empty to keep it." : "Upload your company logo and it will show in the Occupation section on your profile.") + '</p>';
      case "portfolio":
        return '<label style="' + LABEL + '" for="cp-input">Portfolio link</label>' +
          '<input id="cp-input" type="url" style="' + INPUT + '" placeholder="https://your-portfolio.example" />' +
          '<p style="' + HINT + '">Shown as the Portfolio link on your profile. It stays hidden until you save it here.</p>';
      case "gallery":
        return '<label style="' + LABEL + '" for="cp-file">Gallery photos</label>' +
          '<input id="cp-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" multiple style="' + INPUT + '" />' +
          '<div id="cp-gallery-preview" style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1rem"></div>' +
          '<p id="cp-gallery-count" style="' + HINT + '"></p>' +
          '<p style="' + HINT + '">' + (APP ? "Choose one or more photos at once (5 MB each, up to 24 in your gallery). They are added to your gallery." : "Choose one or more photos at once. Saved in this browser only (static demo).") + '</p>';
    }
    return "";
  }

  var modalRoot = null;
  function closeModal() {
    if (modalRoot) modalRoot.innerHTML = "";
    document.body.classList.remove("modal-open");
  }
  function openModal(step) {
    modalRoot = document.getElementById("modal-root");
    if (!modalRoot) {
      modalRoot = document.createElement("div");
      modalRoot.id = "modal-root";
      document.body.appendChild(modalRoot);
    }
    modalRoot.innerHTML =
      '<div style="position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:1rem" role="dialog" aria-modal="true" aria-label="' + step.label + '">' +
      '<div data-cp-backdrop style="position:absolute;inset:0;background:rgba(0,0,0,0.6)"></div>' +
      '<div style="position:relative;width:100%;max-width:42rem;max-height:90vh;overflow-y:auto;border-radius:0.75rem;background:#fff;padding:2rem;box-shadow:0 25px 50px rgba(0,0,0,0.35)">' +
      '<button type="button" data-cp-close aria-label="Close" style="position:absolute;right:0;top:0;height:3.5rem;width:3.5rem;background:#a11d21;color:#fff;font-size:1.875rem;font-weight:700;cursor:pointer;border:0">&times;</button>' +
      '<h2 style="text-align:center;font-size:1.875rem;font-weight:700;color:#155282;margin:0">' + step.label + '</h2>' +
      '<div style="margin-top:1.25rem">' + fieldHtml(step) + '</div>' +
      '<p id="cp-error" role="alert" style="display:none;margin-top:1rem;color:#b91c1c;font-weight:600"></p>' +
      '<div style="margin-top:1.5rem;display:flex;justify-content:flex-end;gap:0.75rem">' +
      '<button type="button" data-cp-close style="border:1px solid #d1d5db;background:#fff;border-radius:0.5rem;padding:0.625rem 1.25rem;font-size:1.125rem;font-weight:600;cursor:pointer">Cancel</button>' +
      '<button type="button" id="cp-save" style="border:0;background:#123f5f;color:#fff;border-radius:0.5rem;padding:0.625rem 1.25rem;font-size:1.125rem;font-weight:600;cursor:pointer">Save</button>' +
      '</div></div></div>';
    document.body.classList.add("modal-open");

    var input = document.getElementById("cp-input");
    var input2 = document.getElementById("cp-input-2");
    var file = document.getElementById("cp-file");
    // Prefill current values.
    if (input) {
      if (step.key === "tags") input.value = (state.tags || []).join(", ");
      else if (step.key === "occupation") {
        var parts = String(state.occupation || "").split(" at ");
        input.value = parts[0] || "";
        if (input2) input2.value = parts.slice(1).join(" at ") || "";
        var input3 = document.getElementById("cp-input-3");
        if (input3) input3.value = state.portfolio || "";
      } else if (step.key === "experience") {
        input.value = ""; // empty by default, never pre-filled
        if (input2) input2.value = state.github || "";
      } else if (step.key === "aboutVideo") {
        input.value = /^https?:\/\//.test(state.aboutVideo || "") ? state.aboutVideo : "";
      } else input.value = state[step.key] || "";
    }
    if (step.key === "profileUrl" && input) {
      var preview = document.getElementById("cp-url-preview");
      var paintPreview = function () {
        preview.textContent = input.value.trim()
          ? "Your profile will be at https://townhall.webhosting.coop/" + input.value.trim()
          : "";
      };
      input.addEventListener("input", paintPreview);
      paintPreview();
    }
    if (file && (step.key === "photo" || step.key === "cover" || step.key === "occupation")) {
      file.addEventListener("change", function () {
        var preview = document.getElementById("cp-preview");
        if (file.files && file.files[0] && preview) {
          preview.src = URL.createObjectURL(file.files[0]);
          preview.style.display = "block";
        }
      });
    }
    if (file && step.key === "gallery") {
      file.addEventListener("change", function () {
        var wrap = document.getElementById("cp-gallery-preview");
        wrap.innerHTML = "";
        var count = document.getElementById("cp-gallery-count");
        var n = (file.files || []).length;
        if (count) count.textContent = n ? n + (n === 1 ? " photo" : " photos") + " selected — click Save to add " + (n === 1 ? "it" : "them all") + " to your gallery." : "";
        Array.prototype.forEach.call(file.files || [], function (f) {
          var img = document.createElement("img");
          img.src = URL.createObjectURL(f);
          img.alt = "Gallery photo preview";
          img.style.cssText = "height:6rem;width:6rem;border-radius:0.5rem;object-fit:cover";
          wrap.appendChild(img);
        });
      });
    }
    modalRoot.querySelectorAll("[data-cp-close]").forEach(function (b) {
      b.addEventListener("click", closeModal);
    });
    var backdrop = modalRoot.querySelector("[data-cp-backdrop]");
    if (backdrop) backdrop.addEventListener("click", closeModal);
    document.getElementById("cp-save").addEventListener("click", function () {
      Promise.resolve().then(function () { return saveStep(step); }).catch(function (err) {
        var btn = document.getElementById("cp-save");
        if (btn) { btn.disabled = false; btn.textContent = "Save"; }
        var errorEl = document.getElementById("cp-error");
        if (errorEl) {
          errorEl.textContent = err.message || "Could not save. Please try again.";
          errorEl.style.display = "block";
        }
      });
    });
    var first = input || file;
    if (first) first.focus();
  }

  function requireValue(v, message) {
    if (!v) throw new Error(message);
    return v;
  }

  var IMG_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"];
  var IMG_EXTS = ["jpg", "jpeg", "png", "gif", "webp", "avif"];
  function validateImageFile(f, label) {
    var ext = (f.name.split(".").pop() || "").toLowerCase();
    if (IMG_TYPES.indexOf(f.type) === -1 && IMG_EXTS.indexOf(ext) === -1)
      throw new Error(label + " must be a JPG, PNG, GIF, WebP or AVIF image — that file type is not supported.");
    if (APP && f.size > 5 * 1024 * 1024)
      throw new Error(label + " must be 5 MB or smaller.");
  }

  function saveStep(step) {
    var input = document.getElementById("cp-input");
    var input2 = document.getElementById("cp-input-2");
    var file = document.getElementById("cp-file");
    var value = input ? input.value.trim() : "";
    var saveBtn = document.getElementById("cp-save");
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Saving…"; }
    var restore = function () {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "Save"; }
    };

    var work;
    if (step.key === "username") {
      if (!USERNAME_RE.test(value))
        return Promise.reject(new Error("Use 3–30 letters, numbers, dots, dashes or underscores.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { username: value } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.username = value; staticSave(); });
    } else if (step.key === "profileUrl") {
      if (!SLUG_RE.test(value) || RESERVED.indexOf(value.toLowerCase()) !== -1)
        return Promise.reject(new Error("Use 3–40 letters, numbers or dashes, and not a reserved word.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { profileUrl: value } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.profileUrl = value; staticSave(); });
    } else if (step.key === "about") {
      requireValue(value, "Write your about description first.");
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { bio: value } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.about = value; staticSave(); });
    } else if (step.key === "experience") {
      // Textarea opens empty; leaving it empty keeps the saved
      // paragraph (e.g. when only updating the GitHub URL).
      var paragraph = value || state.experience || "";
      requireValue(paragraph, "Write your experience paragraph first.");
      var githubUrl = input2 ? input2.value.trim() : (state.github || "");
      if (githubUrl && !/^https?:\/\//i.test(githubUrl))
        githubUrl = "https://" + githubUrl;
      if (githubUrl && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(githubUrl))
        return Promise.reject(new Error("Enter a valid GitHub URL, e.g. https://github.com/your-username.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { experienceParagraph: paragraph, githubUrl: githubUrl } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () {
            state.experience = paragraph;
            state.github = githubUrl;
            staticSave();
          });
    } else if (step.key === "tags") {
      var tags = value.split(",").map(function (t) { return t.trim(); }).filter(Boolean);
      if (!tags.length) return Promise.reject(new Error("Add at least one tag.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { expertTags: tags } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.tags = tags; staticSave(); });
    } else if (step.key === "occupation") {
      requireValue(value, "Enter your current occupation first.");
      var occupation = value + (input2 && input2.value.trim() ? " at " + input2.value.trim() : "");
      var input3 = document.getElementById("cp-input-3");
      var occPortfolio = input3 ? input3.value.trim() : (state.portfolio || "");
      if (occPortfolio && !/^https?:\/\//i.test(occPortfolio))
        occPortfolio = "https://" + occPortfolio;
      if (occPortfolio && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(occPortfolio))
        return Promise.reject(new Error("Enter a valid portfolio URL, e.g. https://modansky.net.")).catch(restoreAndThrow);
      var logoFile = file && file.files && file.files[0] ? file.files[0] : null;
      if (logoFile) {
        try { validateImageFile(logoFile, "Company logo"); }
        catch (err) { return Promise.reject(err).catch(restoreAndThrow); }
      }
      if (APP) {
        work = api(bp("/api/me/profile"), { method: "PATCH", body: { title: occupation, portfolioUrl: occPortfolio } })
          .then(function (r) { stateFromUser(r.user); })
          .then(function () {
            if (!logoFile) return null;
            var form = new FormData(); form.append("file", logoFile); form.append("kind", "companyLogo");
            return api(bp("/api/me/profile-media"), { method: "POST", form: form })
              .then(function (r) { stateFromUser(r.user); });
          });
      } else {
        work = (logoFile ? downscale(logoFile, 600) : Promise.resolve(null)).then(function (logoUrl) {
          state.occupation = occupation;
          state.portfolio = occPortfolio;
          if (logoUrl) state.companyLogo = logoUrl;
          staticSave();
        });
      }
    } else if (step.key === "photo" || step.key === "cover") {
      if (!file || !file.files || !file.files[0])
        return Promise.reject(new Error("Choose an image file first.")).catch(restoreAndThrow);
      var chosen = file.files[0];
      try { validateImageFile(chosen, step.key === "photo" ? "Profile photo" : "Cover photo"); }
      catch (err) { return Promise.reject(err).catch(restoreAndThrow); }
      if (APP && step.key === "photo") {
        var form1 = new FormData(); form1.append("file", chosen);
        work = api(bp("/api/me/avatar"), { method: "POST", form: form1 })
          .then(function (r) { stateFromUser(r.user); });
      } else if (APP) {
        var form2 = new FormData(); form2.append("file", chosen); form2.append("kind", "cover");
        work = api(bp("/api/me/profile-media"), { method: "POST", form: form2 })
          .then(function (r) { stateFromUser(r.user); });
      } else {
        work = downscale(chosen, step.key === "photo" ? 800 : 1600).then(function (dataUrl) {
          state[step.key] = dataUrl;
          staticSave();
        });
      }
    } else if (step.key === "aboutVideo") {
      var videoFile = file && file.files && file.files[0];
      if (!videoFile && !value)
        return Promise.reject(new Error("Upload a video file or paste a video link first.")).catch(restoreAndThrow);
      if (value && !/^https?:\/\/\S+$/.test(value))
        return Promise.reject(new Error("Enter a valid video URL, starting with http:// or https://.")).catch(restoreAndThrow);
      if (APP && videoFile) {
        var form3 = new FormData(); form3.append("file", videoFile); form3.append("kind", "video");
        work = api(bp("/api/me/profile-media"), { method: "POST", form: form3 })
          .then(function (r) { stateFromUser(r.user); });
      } else if (APP) {
        work = api(bp("/api/me/profile"), { method: "PATCH", body: { aboutVideo: value } })
          .then(function (r) { stateFromUser(r.user); });
      } else if (videoFile) {
        if (videoFile.size > 2 * 1024 * 1024)
          return Promise.reject(new Error("That video is too large to keep in this browser (static demo) — paste a video link instead.")).catch(restoreAndThrow);
        work = readAsDataUrl(videoFile).then(function (dataUrl) {
          state.aboutVideo = dataUrl;
          staticSave();
        });
      } else {
        work = Promise.resolve().then(function () { state.aboutVideo = value; staticSave(); });
      }
    } else if (step.key === "portfolio") {
      var portfolioUrl = value;
      if (portfolioUrl && !/^https?:\/\//i.test(portfolioUrl))
        portfolioUrl = "https://" + portfolioUrl;
      if (!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(portfolioUrl))
        return Promise.reject(new Error("Enter a valid portfolio URL, e.g. https://modansky.net.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { portfolioUrl: portfolioUrl } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.portfolio = portfolioUrl; staticSave(); });
    } else if (step.key === "gallery") {
      if (!file || !file.files || !file.files.length)
        return Promise.reject(new Error("Choose at least one photo first.")).catch(restoreAndThrow);
      var files = Array.prototype.slice.call(file.files);
      if ((state.gallery || []).length + files.length > 24)
        return Promise.reject(new Error("Your photo gallery can hold 24 photos — you selected " + files.length + " and already have " + (state.gallery || []).length + ". Choose fewer photos.")).catch(restoreAndThrow);
      try { files.forEach(function (f) { validateImageFile(f, '"' + f.name + '"'); }); }
      catch (err) { return Promise.reject(err).catch(restoreAndThrow); }
      if (APP) {
        work = files.reduce(function (chain, f) {
          return chain.then(function () {
            var form = new FormData(); form.append("file", f); form.append("kind", "gallery");
            return api(bp("/api/me/profile-media"), { method: "POST", form: form });
          });
        }, Promise.resolve()).then(function () { return appLoad(); });
      } else {
        work = Promise.all(files.map(function (f) { return downscale(f, 900); }))
          .then(function (dataUrls) {
            var before = state.gallery || [];
            state.gallery = before.concat(dataUrls);
            try { staticSave(); }
            catch (e) {
              state.gallery = before;
              throw new Error("Those photos are too large to keep in this browser (static demo) — add fewer or smaller photos at a time.");
            }
          });
      }
    }

    function restoreAndThrow(err) { restore(); throw err; }
    return work.then(function () {
      closeModal();
      reflect();
      paint();
    }).catch(function (err) {
      restore();
      throw err;
    });
  }

  /* ---------------- wiring ---------------- */
  if (!ownProfile) {
    section.remove();
    appLoad().then(reflect);
    return;
  }
  STEPS.forEach(function (step) {
    var link = section.querySelector('[data-complete-step="' + step.key + '"]');
    if (link) {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        openModal(step);
      });
    }
    var box = section.querySelector('.profile-check[data-complete-item="' + step.key + '"]');
    if (box) {
      // The checkbox reflects completion; clicking it opens the
      // step's modal instead of toggling by hand.
      box.addEventListener("click", function (e) {
        e.preventDefault();
        openModal(step);
      });
    }
  });
  // "Update Cover Image" button on the cover itself completes the
  // cover step too.
  document.querySelectorAll('[data-link-form="update-cover"]').forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openModal(STEPS[3]);
    }, true);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeModal();
  });

  // Init after DOMContentLoaded: member-profile.js reflects saved
  // account-settings fields (incl. the URL line from username) on
  // DOMContentLoaded, and the Complete Profile values must win.
  function init() {
    if (APP) {
      appLoad().then(function () { reflect(); paint(); });
    } else {
      staticLoad();
      reflect();
      paint();
    }
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
