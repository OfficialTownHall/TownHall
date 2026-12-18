/**
 * TownHall — "Complete Profile" 10-step checklist (member-profile.html).
 *
 * Steps: Create Username, Select Profile URL, Upload
 * Profile Photo, Upload Cover Photo, Write About Description,
 * Upload About Video, Write Experience Paragraph, Add Skill,
 * Add Current Occupation, Add Photos For Photo Gallery,
 * Add Portfolio Link, Add Employment History.
 *
 * Add Skill (step 8, and the Experience card's "+ Add Skill")
 * replaced the old Subject Matter Expert Tags step: skills are
 * listed in the Experience section and are what Find an Expert
 * search and the Subject Expert shield/link match against. They
 * are stored in the existing expertTags field/API (no migration);
 * an entry may carry its level/years ("Figma — Advanced · 5
 * years") and matching/search use the plain skill name.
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
  if (!section && !document.querySelector("[data-employment-history-list]") &&
      !document.getElementById("profile-cover-img")) return;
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
  /* Profile-address route (/<profileUrl> or /<username>): the
     server resolved the slug and injected whose profile this is. */
  var viewId = params.get("id") ||
    (APP && window.__TH__.profileUserId != null
      ? String(window.__TH__.profileUserId) : null);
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
    { key: "skills", label: "Add Skill" },
    { key: "occupation", label: "Add Current Occupation" },
    { key: "gallery", label: "Add Photos For Photo Gallery" },
    { key: "portfolio", label: "Add Portfolio Link" },
    { key: "employmentHistory", label: "Add Employment History" }
  ];
  var USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/;
  var SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/;
  /* Mirrors RESERVED_PROFILE_SLUGS in lib/profile-url.ts (the API
     enforces it; this is the inline check). */
  var RESERVED = ["admin", "admin-login", "api", "uploads", "images", "css", "js", "login", "register", "forgot-password", "reset-password", "favicon.ico", "robots.txt", "sitemap.xml", "blog", "townhall", "forum", "forums", "meetings", "projects", "member-profile", "account-settings", "privacy", "terms-of-service", "cookie-policy", "support", "help", "www", "webhosting", "coop", "about-us", "account-deactivation", "blog-post", "board-meetings", "board-meetings-roberts-rules-ai-assistant", "cookie-policy-public", "cooperative-webhosting", "documentation", "expert-search", "forum-thread", "how-townhall-works", "index", "individual-petition-page", "inverted-project-management-system", "inverted-project-management-system-backlogs", "inverted-project-management-system-releases", "inverted-project-management-system-reports", "member-profile-experience", "member-profile-voting-history", "notifications", "privacy-public", "privacy-settings", "project-management-individual-page", "roadmap-and-priorities", "security", "terms-of-service-public", "vote-history", "what-is-townhall"];

  var state = {
    username: "", profileUrl: "", photo: "", cover: "", about: "",
    aboutVideo: "", experience: "", skills: [], occupation: "", companyLogo: "", gallery: [], portfolio: "", github: "", employmentHistory: []
  };
  /* True once saved state has actually loaded (static store read, or
     a successful profile fetch). Until then reflect() must not touch
     the cover: the server painted the final cover at first paint,
     and an empty state here would downgrade it to the generic. */
  var coverKnown = false;
  /* Same guard for the profile photo: until saved state loads,
     reflect() must not downgrade the photo the server painted at
     first paint (uploaded photo, else faded default —
     lib/profile-photo.ts) to the default. */
  var photoKnown = false;

  function done(key) {
    var v = state[key];
    if (Array.isArray(v)) return v.length > 0;
    return !!(v && String(v).trim());
  }
  function doneCount() {
    return STEPS.filter(function (s) { return done(s.key); }).length;
  }
  /* Plain skill name of an entry that may carry " — Level · N years". */
  function skillName(entry) {
    return String(entry || "").split(/\s+—\s+/)[0].trim();
  }
  function cleanSkillList(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (entry) {
      var skill = String(entry || "").trim();
      if (!skill) return;
      var key = skillName(skill).toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(skill);
    });
    return out.slice(0, 30);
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
    /* Only assign on an actual change: the server painted the
       final photo at first paint, and re-assigning the same src
       can flash/reload it. */
    function setPhoto(img, url) {
      if (img.src !== new URL(url, document.baseURI).href) img.src = url;
    }
    if (state.photo) {
      /* Main profile photo + every authored avatar of this member
         on the page. The header account avatar, the broadcast and
         __thProfilePhoto are the VIEWER's own photo, so they only
         follow when this is the viewer's own profile — viewing
         another member must never repaint the viewer's header or
         own-comment avatars with that member's photo. Broadcast
         so comment renderers repaint immediately on upload. */
      document.querySelectorAll(
        '#profile-main-photo, [data-profile-photo], img[alt="Brian Modansky"]'
      ).forEach(function (img) { setPhoto(img, state.photo); });
      if (ownProfile) {
        window.__thProfilePhoto = state.photo;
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
          setPhoto(hImg, state.photo);
        }
        document.dispatchEvent(new CustomEvent("townhall:profile-photo", {
          detail: { photo: state.photo }
        }));
      }
    } else if (photoKnown) {
      /* No uploaded profile photo: the faded default profile photo
         (images/avatar-default.svg is drawn faded; an uploaded
         photo above replaces it at full strength). Only once the
         saved state is known — a failed fetch leaves the
         server-painted photo alone. */
      document.querySelectorAll(
        "#profile-main-photo, [data-profile-photo]"
      ).forEach(function (img) { setPhoto(img, "images/avatar-default.svg"); });
    }
    /* Cover: the server already painted the final cover at first
       paint (saved cover when set, generic TownHall cover otherwise
       — lib/profile-cover.ts), so only assign when the resolved URL
       actually changes (a cover just uploaded in this session).
       Re-assigning the same src, or downgrading to the generic
       cover because the profile fetch failed (coverKnown false),
       would flash/switch the cover after load. */
    var coverImg = document.getElementById("profile-cover-img");
    if (coverImg && (coverKnown || state.cover)) {
      var coverSrc = state.cover || "images/cover-default.svg";
      if (coverImg.src !== new URL(coverSrc, document.baseURI).href) {
        coverImg.src = coverSrc;
        coverImg.setAttribute("data-profile-cover",
          state.cover ? "saved" : "generic");
      }
    }
    var urlLink = document.getElementById("profile-url-link");
    var slug = state.profileUrl || state.username;
    if (urlLink && slug) {
      /* In the app the address is a real route on this site:
         link to it (same tab) and show this site's actual URL.
         The static site keeps the authored display address. */
      if (APP) {
        urlLink.href = bp("/" + encodeURIComponent(slug));
        urlLink.textContent =
          window.location.origin + bp("/" + encodeURIComponent(slug));
        urlLink.removeAttribute("target");
        urlLink.removeAttribute("rel");
      } else {
        urlLink.href = "https://townhall.webhosting.coop/" + slug;
        urlLink.textContent = "https://townhall.webhosting.coop/" + slug;
      }
      if (urlLink.parentElement)
        urlLink.parentElement.classList.remove("hidden");
    }
    // Text underneath the person's name: username and occupation
    // update immediately on every Complete Profile save
    // (reflect() runs after each save) and on load from saved data,
    // alongside the profile URL line above. Parts with no saved
    // value stay empty; the whole headline stays hidden until at
    // least one of them is set. The About description is NOT shown
    // here under the username/name (removed 2026-12-13) — it only
    // appears in the main About section below. Skills are NOT shown
    // here either — they fill the Experience section's skill list
    // below.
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
      portfolioWrap.classList.toggle("hidden", !portfolio || !/^https?:\/\//i.test(portfolio));
      if (portfolio && /^https?:\/\//i.test(portfolio)) {
        portfolioLink.href = portfolio;
        portfolioLink.textContent = portfolio;
        portfolioLink.title = portfolio;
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
    /* Experience skill list: repainted on every reflect (including
       back to the placeholder when the last skill is removed).
       Each skill links to Find an Expert filtered to its plain
       name. window.__thSkills lets app-wiring.js paint the same
       list instead of a stale fetch result. */
    window.__thSkills = (state.skills || []).slice();
    var skillList = document.getElementById("experience-skill-list");
    if (skillList) {
      skillList.innerHTML = "";
      if (!state.skills || !state.skills.length) {
        var ph = document.createElement("li");
        ph.setAttribute("data-skill-placeholder", "");
        ph.className = "text-gray-500";
        ph.textContent = "No skills added yet.";
        skillList.appendChild(ph);
      }
      (state.skills || []).forEach(function (skill) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = "expert-search.html?tag=" + encodeURIComponent(skillName(skill));
        a.className = "dashed-link";
        a.textContent = skill;
        li.appendChild(a);
        skillList.appendChild(li);
      });
    }
    /* "+ Add Skill" only on your own profile. */
    document.querySelectorAll('[data-link-form="add-skill"]').forEach(function (link) {
      link.style.display = ownProfile ? "" : "none";
    });
    /* Employment History: empty until the member adds entries in
       Complete Profile (step 12); Download Resume only shows when
       work history exists. */
    var empList = document.querySelector("[data-employment-history-list]");
    var empEntries = Array.isArray(state.employmentHistory) ? state.employmentHistory : [];
    if (empList) {
      empList.innerHTML = "";
      if (!empEntries.length) {
        var empEmpty = document.createElement("p");
        empEmpty.className = "mt-5 text-xl text-gray-500";
        empEmpty.setAttribute("data-employment-empty", "");
        empEmpty.textContent = "No employment history added yet.";
        empList.appendChild(empEmpty);
      } else {
        empEntries.forEach(function (job) {
          var art = document.createElement("article");
          art.className = "border-t border-dashed border-gray-400 py-8 first:border-t-0 first:pt-0";
          var h = document.createElement("h3"); h.className = "text-2xl font-bold"; h.textContent = job.company || "";
          art.appendChild(h);
          var role = [job.title, job.location].filter(Boolean).join(" - ");
          if (role) { var rp = document.createElement("p"); rp.className = "mt-1 text-xl font-semibold text-gray-500"; rp.textContent = role; art.appendChild(rp); }
          var dates = [job.startDate, job.current ? "Present" : job.endDate].filter(Boolean).join(" - ");
          if (dates) { var dp = document.createElement("p"); dp.className = "mt-1 text-xl text-gray-500"; dp.textContent = dates; art.appendChild(dp); }
          if (job.responsibilities) {
            var rh = document.createElement("h4"); rh.className = "mt-6 text-2xl font-bold"; rh.textContent = "Responsibilities:"; art.appendChild(rh);
            var ul = document.createElement("ul"); ul.className = "mt-3 space-y-3 text-xl leading-relaxed text-gray-600";
            String(job.responsibilities).split(/\n+/).map(function(x){return x.trim();}).filter(Boolean).forEach(function (line) {
              var li = document.createElement("li"); li.className = "flex gap-3";
              var dot = document.createElement("span"); dot.className = "mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-gray-500"; dot.setAttribute("aria-hidden","true");
              var tx = document.createElement("span"); tx.textContent = line;
              li.appendChild(dot); li.appendChild(tx); ul.appendChild(li);
            });
            art.appendChild(ul);
          }
          empList.appendChild(art);
        });
      }
    }
    document.querySelectorAll("[data-download-resume]").forEach(function (btn) {
      btn.hidden = !empEntries.length;
      btn.style.display = empEntries.length ? "" : "none";
    });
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
    if (!section || !section.isConnected) return;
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
      /* Legacy store: skills were saved as `tags`. */
      if ((!state.skills || !state.skills.length) && Array.isArray(state.tags))
        state.skills = state.tags;
      delete state.tags;
      state.skills = cleanSkillList(state.skills);
      if (/avatar-default\.svg/.test(state.photo || "")) state.photo = "";
      if (/cover-default\.svg/.test(state.cover || "")) state.cover = "";
    } catch (e) { /* ignore */ }
    // Sync anything already saved in Account Settings.
    if (window.TownhallSettings) {
      var p = window.TownhallSettings.section("profile");
      if (!state.username && p.username) state.username = p.username;
      if (!state.about && p.about) state.about = p.about;
      if (!state.photo && p.photo) state.photo = p.photo;
      if ((!state.skills || !state.skills.length) && Array.isArray(p.tags) && p.tags.length)
        state.skills = p.tags;
      if (!state.github && p["github-url"]) state.github = p["github-url"];
    }
    coverKnown = true;
    photoKnown = true;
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
        tags: state.skills || [],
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
    coverKnown = true;
    photoKnown = true;
    state.username = u.username || "";
    state.profileUrl = u.profileUrl || "";
    state.photo = u.avatar && !/avatar-default\.svg/.test(u.avatar) ? u.avatar : "";
    state.cover = u.coverPhoto && !/cover-default\.svg/.test(u.coverPhoto)
      ? u.coverPhoto : "";
    state.about = u.bio || "";
    state.aboutVideo = u.aboutVideo || "";
    state.experience = u.experienceParagraph || "";
    var rawSkills = u.skills !== undefined ? u.skills : u.expertTags;
    state.skills = cleanSkillList(Array.isArray(rawSkills)
      ? rawSkills
      : (typeof rawSkills === "string" && rawSkills
          ? rawSkills.split(",").map(function (t) { return t.trim(); }).filter(Boolean)
          : []));
    state.occupation = u.title || "";
    state.companyLogo = u.companyLogo || "";
    state.gallery = Array.isArray(u.galleryPhotos) ? u.galleryPhotos : [];
    state.portfolio = u.portfolioUrl || "";
    state.github = u.githubUrl || "";
    state.employmentHistory = Array.isArray(u.employmentHistory) ? u.employmentHistory : [];
  }
  var loadPromise = null;
  function appLoad() {
    if (loadPromise) return loadPromise;
    var path = ownProfile ? bp("/api/me/profile") : bp("/api/members/") + encodeURIComponent(viewId);
    loadPromise = api(path).then(function (r) {
      stateFromUser(r.user || r.member);
    }).catch(function () { /* checklist stays as authored */ });
    return loadPromise;
  }
  /* Resolves once saved state is in, so an Add Skill save made
     while the profile fetch is still in flight merges with the
     saved skills instead of overwriting them. */
  function loadReady() {
    if (!APP) { staticLoad(); return Promise.resolve(); }
    return appLoad();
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
          '<div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.25rem"><span style="font-size:1.125rem;color:#374151">' +
          (APP ? window.location.host + BASE + "/" : "townhall.webhosting.coop/") + '</span>' +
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
      case "skills":
        return '<div id="cp-current-skills"></div>' +
          '<label style="' + LABEL + '" for="cp-input">Skill</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. Figma" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-skill-level">Skill level</label>' +
          '<select id="cp-skill-level" style="' + INPUT + ';background:#fff;cursor:pointer">' +
          '<option>Beginner</option><option selected>Intermediate</option><option>Advanced</option></select>' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-skill-years">Years of experience (optional)</label>' +
          '<input id="cp-skill-years" type="number" min="0" max="60" style="' + INPUT + '" placeholder="e.g. 5" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-2">More skills (optional)</label>' +
          '<input id="cp-input-2" type="text" style="' + INPUT + '" placeholder="e.g. UX Design, HTML &amp; CSS" />' +
          '<p style="' + HINT + '">Separate more skills with commas. Skills appear in the Experience list on your profile, and are what Find an Expert and the Subject Expert link match against.</p>';
      case "occupation":
        return '<label style="' + LABEL + '" for="cp-input">Current occupation</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. Co-Founder and Chairman" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-2">Company / organisation (optional)</label>' +
          '<input id="cp-input-2" type="text" style="' + INPUT + '" placeholder="e.g. TownHall" />' +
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
      case "employmentHistory":
        return (state.employmentHistory && state.employmentHistory.length
          ? '<p style="' + HINT + ';margin-bottom:1rem">Saved: ' + state.employmentHistory.map(function(j){return (j.title||"") + (j.company ? " at " + j.company : "");}).join("; ") + '. Add another position below.</p>' : '') +
          '<label style="' + LABEL + '" for="cp-input">Company / organisation</label>' +
          '<input id="cp-input" type="text" style="' + INPUT + '" placeholder="e.g. City of Riverton" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-2">Job title</label>' +
          '<input id="cp-input-2" type="text" style="' + INPUT + '" placeholder="e.g. Lead Designer" />' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-input-3">Location</label>' +
          '<input id="cp-input-3" type="text" style="' + INPUT + '" placeholder="e.g. Austin, TX (Remote)" />' +
          '<div style="display:flex;gap:1rem;margin-top:1rem"><div style="flex:1"><label style="' + LABEL + '" for="cp-emp-start">Start date</label>' +
          '<input id="cp-emp-start" type="text" style="' + INPUT + '" placeholder="MM/YYYY" /></div>' +
          '<div style="flex:1"><label style="' + LABEL + '" for="cp-emp-end">End date</label>' +
          '<input id="cp-emp-end" type="text" style="' + INPUT + '" placeholder="MM/YYYY" /></div></div>' +
          '<label style="display:flex;align-items:center;gap:0.5rem;margin-top:1rem;font-size:1.125rem;font-weight:600"><input id="cp-emp-current" type="checkbox" style="height:1.25rem;width:1.25rem" /> I currently work here</label>' +
          '<label style="' + LABEL + ';margin-top:1rem" for="cp-emp-resp">Responsibilities</label>' +
          '<textarea id="cp-emp-resp" rows="5" style="' + INPUT + '" placeholder="One responsibility per line"></textarea>';
      case "gallery":
        return '<label style="' + LABEL + '" for="cp-file">Gallery photos</label>' +
          '<input id="cp-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" multiple style="' + INPUT + '" />' +
          '<div id="cp-gallery-preview" style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1rem"></div>' +
          '<p id="cp-gallery-count" style="' + HINT + '"></p>' +
          '<p style="' + HINT + '">' + (APP ? "Choose one or more photos at once (5 MB each, up to 24 in your gallery). They are added to your gallery." : "Choose one or more photos at once. Saved in this browser only (static demo).") + '</p>';
    }
    return "";
  }

  var stagedSkills = [];
  function paintStagedSkills() {
    var wrap = document.getElementById("cp-current-skills");
    if (!wrap) return;
    wrap.innerHTML = "";
    if (!stagedSkills.length) return;
    var heading = document.createElement("p");
    heading.style.cssText = LABEL + ";margin-bottom:0.5rem";
    heading.textContent = "Your skills";
    wrap.appendChild(heading);
    var row = document.createElement("div");
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:1.25rem";
    stagedSkills.forEach(function (skill) {
      var pill = document.createElement("span");
      pill.style.cssText = "display:inline-flex;align-items:center;gap:0.5rem;border-radius:0.375rem;background:#f0f0f0;padding:0.5rem 1rem;font-size:1.125rem;color:#4b5563";
      pill.textContent = skill;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "\u00d7";
      remove.setAttribute("aria-label", "Remove skill " + skillName(skill));
      remove.style.cssText = "border:0;background:none;cursor:pointer;font-size:1.25rem;font-weight:700;line-height:1;color:#6b7280;padding:0";
      remove.addEventListener("click", function () {
        stagedSkills = stagedSkills.filter(function (x) { return x !== skill; });
        paintStagedSkills();
      });
      pill.appendChild(remove);
      row.appendChild(pill);
    });
    wrap.appendChild(row);
  }

  /* Persist the full skills list (expertTags field/API in the app,
     browser-local on the static site), then repaint everywhere. */
  function persistSkills(next) {
    next = cleanSkillList(next);
    if (next.some(function (skill) { return skill.length > 60; }))
      return Promise.reject(new Error("Each skill must be 60 characters or fewer — shorten the skill name."));
    var work = APP
      ? api(bp("/api/me/profile"), { method: "PATCH", body: { skills: next, expertTags: next } })
          .then(function (r) { stateFromUser(r.user); })
      : Promise.resolve().then(function () { state.skills = next; staticSave(); });
    return work.then(function () { reflect(); paint(); });
  }
  /* Used by the Experience card's "+ Add Skill" modal
     (js/member-profile.js): appends, de-duplicated by skill name. */
  function addSkills(entries) {
    return loadReady().then(function () {
      var before = (state.skills || []).length;
      var next = cleanSkillList((state.skills || []).concat(entries || []));
      if (next.length === before)
        throw new Error("That skill is already in your Experience list.");
      return persistSkills(next);
    });
  }
  window.TownhallProfileSkills = {
    add: addSkills,
    get: function () { return (state.skills || []).slice(); },
    openAddSkill: function () { openModal(STEPS[7]); }
  };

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
      if (step.key === "skills") input.value = "";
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
    if (step.key === "skills") {
      /* Current skills, staged: × stages a removal, Save applies
         removals plus the new skill(s). */
      stagedSkills = (state.skills || []).slice();
      paintStagedSkills();
    }
    if (step.key === "profileUrl" && input) {
      var preview = document.getElementById("cp-url-preview");
      var paintPreview = function () {
        preview.textContent = input.value.trim()
          ? "Your profile will be at " + (APP
              ? window.location.origin + bp("/" + encodeURIComponent(input.value.trim()))
              : "https://townhall.webhosting.coop/" + input.value.trim())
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

  /* After changing the profile URL/username while viewing your own
     profile at its old address (/<old-slug>), move the address bar
     to the new canonical address so a reload does not 404 on the
     slug you just gave up. No-op anywhere else. */
  function syncProfileRouteUrl() {
    if (!APP || !window.__TH__.profileSlug) return;
    var slug = state.profileUrl || state.username;
    if (!slug) return;
    var current = bp("/" + encodeURIComponent(window.__TH__.profileSlug));
    if (window.location.pathname !== current) return;
    var next = bp("/" + encodeURIComponent(slug));
    if (next !== current) {
      window.history.replaceState(null, "", next);
      window.__TH__.profileSlug = slug;
    }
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
      if (RESERVED.indexOf(value.toLowerCase()) !== -1)
        return Promise.reject(new Error("That username is a reserved word. Choose another.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { username: value } })
            .then(function (r) { stateFromUser(r.user); syncProfileRouteUrl(); })
        : Promise.resolve().then(function () { state.username = value; staticSave(); });
    } else if (step.key === "profileUrl") {
      if (!SLUG_RE.test(value) || RESERVED.indexOf(value.toLowerCase()) !== -1)
        return Promise.reject(new Error("Use 3–40 letters, numbers or dashes, and not a reserved word.")).catch(restoreAndThrow);
      work = APP
        ? api(bp("/api/me/profile"), { method: "PATCH", body: { profileUrl: value } })
            .then(function (r) { stateFromUser(r.user); syncProfileRouteUrl(); })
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
    } else if (step.key === "skills") {
      var nextSkills = stagedSkills.slice();
      var removedAny = nextSkills.length !== (state.skills || []).length;
      var moreSkills = input2
        ? input2.value.split(",").map(function (t) { return t.trim(); }).filter(Boolean)
        : [];
      if (!value && !moreSkills.length && !removedAny)
        return Promise.reject(new Error("Enter a skill first.")).catch(restoreAndThrow);
      if (value) {
        var levelEl = document.getElementById("cp-skill-level");
        var yearsEl = document.getElementById("cp-skill-years");
        var years = yearsEl ? yearsEl.value.trim() : "";
        if (years && (!/^\d+$/.test(years) || Number(years) > 60))
          return Promise.reject(new Error("Years of experience must be a whole number from 0 to 60.")).catch(restoreAndThrow);
        var label = value + " \u2014 " + (levelEl ? levelEl.value : "Intermediate");
        if (years) label += " \u00b7 " + years + (years === "1" ? " year" : " years");
        nextSkills.push(label);
      }
      nextSkills = nextSkills.concat(moreSkills);
      var cleanedSkills = cleanSkillList(nextSkills);
      if ((value || moreSkills.length) && cleanedSkills.length === stagedSkills.length && !removedAny)
        return Promise.reject(new Error("That skill is already in your Experience list.")).catch(restoreAndThrow);
      work = loadReady().then(function () { return persistSkills(cleanedSkills); });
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
    } else if (step.key === "employmentHistory") {
      var empTitle = input2 ? input2.value.trim() : "";
      requireValue(value, "Enter the company or organisation first.");
      requireValue(empTitle, "Enter your job title first.");
      var empLocEl = document.getElementById("cp-input-3");
      var empStartEl = document.getElementById("cp-emp-start");
      var empEndEl = document.getElementById("cp-emp-end");
      var empCurEl = document.getElementById("cp-emp-current");
      var empRespEl = document.getElementById("cp-emp-resp");
      var job = {
        company: value, title: empTitle,
        location: empLocEl ? empLocEl.value.trim() : "",
        startDate: empStartEl ? empStartEl.value.trim() : "",
        endDate: empCurEl && empCurEl.checked ? "" : (empEndEl ? empEndEl.value.trim() : ""),
        current: !!(empCurEl && empCurEl.checked),
        responsibilities: empRespEl ? empRespEl.value.trim() : ""
      };
      var empNext = (Array.isArray(state.employmentHistory) ? state.employmentHistory : []).concat([job]);
      work = APP
        ? api((typeof bp === "function" ? bp("/api/me/profile") : "/api/me/profile"), { method: "PATCH", body: { employmentHistory: empNext } })
            .then(function (r) { stateFromUser(r.user); })
        : Promise.resolve().then(function () { state.employmentHistory = empNext; staticSave(); });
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
  if (!section) {
    if (APP) appLoad().then(reflect); else { staticLoad(); reflect(); }
    return;
  }
  if (!ownProfile) {
    section.remove();
    appLoad().then(reflect);
    return;
  }
  STEPS.forEach(function (step) {
    var link = section.querySelector('[data-complete-step="' + step.key + '"]');
    var openStep = function () {
      if (step.key === "skills") loadReady().then(function () { openModal(step); });
      else openModal(step);
    };
    if (link) {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        openStep();
      });
    }
    var box = section.querySelector('.profile-check[data-complete-item="' + step.key + '"]');
    if (box) {
      // The checkbox reflects completion; clicking it opens the
      // step's modal instead of toggling by hand.
      box.addEventListener("click", function (e) {
        e.preventDefault();
        openStep();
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
