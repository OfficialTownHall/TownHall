/*
 * TownHall rebuild5 — public app wiring.
 * Original templates are served unchanged; this script (loaded defer after
 * the original scripts, with window.__TH__ = {user, page} injected) hydrates
 * the dynamic regions from the JSON APIs and connects votes / forms /
 * comments / toggles to them. It preserves the template markup: existing
 * card/row elements are cloned as patterns and text/counts/links updated in
 * place, using the template's own classes.
 *
 * Init runs on DOMContentLoaded. The original scripts register their
 * DOMContentLoaded handlers first (they load before this deferred script),
 * so site.js/modals.js bind to the original placeholder rows first; we then
 * replace those rows with clones (which carry no original handlers) and
 * handle interactions ourselves, mostly via capture-phase delegation so the
 * original local-only handlers never double-fire on wired elements.
 */
(function () {
  "use strict";

  var TH = window.__TH__ || {};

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
  var user = TH.user || null;
  var page =
    TH.page ||
    (window.location.pathname.split("/").pop() || "index.html") ||
    "index.html";
  var params = new URLSearchParams(window.location.search);

  /* A member's profile address is a real route: /<profileUrl>,
     else /<username> (lib/profile-url.ts). Members with neither
     saved keep the ?id= profile page. */
  function profileHrefFor(member) {
    var slug = member && (member.profileUrl || member.username);
    if (slug && /^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(slug))
      return bp("/" + encodeURIComponent(slug));
    return bp("/member-profile.html") +
      (member && member.id != null
        ? "?id=" + encodeURIComponent(member.id) : "");
  }

  /* ---------------- helpers ---------------- */
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  /* Profile photo everywhere: uploaded photo, else the faded
     default (images/avatar-default.svg). The server already
     paints the final photo at first paint (lib/profile-photo.ts),
     so assigning the same URL again is a no-op — re-assigning
     src, even to the same image, can flash/reload it. */
  function setPhotoSrc(img, url) {
    if (!img || !url) return;
    var next = url;
    try { next = new URL(url, document.baseURI).href; } catch (e) { /* keep */ }
    if (img.src !== next) img.src = url;
  }
  function profilePhotoUrl(avatar) {
    return avatar && !/avatar-default\.svg/.test(avatar)
      ? bp(avatar) : bp("/images/avatar-default.svg");
  }
  function api(path, opts) {
    opts = opts || {};
    var init = {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    };
    if (opts.formData !== undefined) {
      init.body = opts.formData; // browser sets the multipart boundary
    } else if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok) {
            var err = new Error(data.error || "Request failed (" + res.status + ")");
            err.status = res.status;
            err.data = data;
            throw err;
          }
          return bpData(data);
        });
    });
  }
  function safeNext(next, fallback) {
    try {
      var url = new URL(String(next || ""), window.location.origin);
      return url.origin === window.location.origin
        ? url.pathname + url.search + url.hash : fallback;
    } catch (e) { return fallback; }
  }
  function loginRedirect() {
    var next = window.location.pathname + window.location.search;
    window.location.href = bp("/login.html?next=") + encodeURIComponent(next);
  }
  function requireAuth() {
    if (user) return true;
    loginRedirect();
    return false;
  }
  /* Sessioned users can vote (Brian, 2026-12-13): non-sessioned
     visitors get a login prompt and no vote is counted or painted. */
  function promptLoginToVote() {
    var el = document.getElementById("th-vote-login-prompt");
    if (!el) {
      el = document.createElement("div");
      el.id = "th-vote-login-prompt";
      el.setAttribute("role", "alertdialog");
      el.setAttribute("aria-label", "Log in to vote");
      el.style.cssText =
        "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);" +
        "z-index:200;max-width:min(92vw,560px);background:#155282;color:#fff;" +
        "border-radius:12px;padding:16px 20px;box-shadow:0 18px 40px rgba(0,0,0,.28);" +
        "display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:center;text-align:center";
      var next = window.location.pathname + window.location.search;
      el.innerHTML =
        '<span style="font-weight:600">Please log in to vote.</span>' +
        '<a href="' + bp("/login.html?reason=vote&next=") + encodeURIComponent(next) +
        '" style="background:#fff;color:#155282;font-weight:700;' +
        'border-radius:8px;padding:8px 18px;text-decoration:none">Log In</a>' +
        '<button type="button" data-vote-prompt-dismiss ' +
        'style="background:transparent;color:#fff;font-weight:600;' +
        'border:1px solid rgba(255,255,255,.7);border-radius:8px;' +
        'padding:8px 14px;cursor:pointer">Not Now</button>';
      document.body.appendChild(el);
      el.querySelector("[data-vote-prompt-dismiss]").addEventListener(
        "click", function () { el.style.display = "none"; });
    }
    el.style.display = "flex";
    var link = el.querySelector("a");
    if (link) link.focus();
  }
  function requireAuthToVote() {
    if (user) return true;
    promptLoginToVote();
    return false;
  }

  /* Author card (blog post / petition): the template card is authored
     with Brian's photo, about text and socials, so it starts hidden
     (data-author-card) and is only revealed once it carries THIS
     author’s actual data. Missing avatar/about/socials/expert status
     are cleared or hidden — never left as Brian's — and a post with
     no author hides the card instead of showing the placeholder. */
  /* Same word matching as the demo: a profile skill matches when
     one of its words (4+ letters, lightly stemmed) appears in the
     post/petition title or content. The level/years suffix an
     Add Skill entry may carry ("Figma — Advanced · 5 years") is
     not matched, and the plain skill name is what is named. */
  function matchingExpertTag(tags, matchText) {
    function words(text) {
      var set = {};
      String(text || "").toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
        if (w.length >= 4) set[w.replace(/(ing|ers|er|es|s)$/, "")] = true;
      });
      return set;
    }
    var pageWords = words(matchText);
    for (var i = 0; i < tags.length; i++) {
      var skill = String(tags[i] || "").split(/\s+—\s+/)[0].trim();
      var tagWords = words(skill);
      for (var w in tagWords) if (pageWords[w]) return skill;
    }
    return null;
  }
  function hydrateAuthorCard(section, author, matchText) {
    if (!section) return;
    if (!author || !author.id) {
      section.style.display = "none";
      return;
    }
    var name = author.name || "TownHall Member";
    var img = $("img.h-44", section) || $$("img", section)[0];
    function setAvatar(src, alt) {
      if (!img) return;
      img.onerror = function () {
        img.onerror = null;
        setPhotoSrc(img, bp("/images/avatar-default.svg"));
      };
      setPhotoSrc(img, profilePhotoUrl(src));
      img.alt = alt || name;
    }
    setAvatar(author.avatar, name);
    $$("a", section).forEach(function (a) {
      if (/member-profile\.html/.test(a.getAttribute("href") || ""))
        a.href = profileHrefFor(author);
    });
    var nameLink = $("h3 a", section);
    if (nameLink) nameLink.textContent = name;
    var about = $$("p", section).filter(function (x) {
      return x.className.indexOf("leading-relaxed") !== -1;
    })[0];
    if (about)
      about.textContent =
        name + " is a member of the TownHall cooperative.";
    var socialLinks = {};
    $$("a", section).forEach(function (a) {
      var m = / on (LinkedIn|Facebook|X|Reddit)$/.exec(
        a.getAttribute("aria-label") || ""
      );
      if (m) {
        socialLinks[m[1]] = a;
        a.style.display = "none";
        a.removeAttribute("href");
      }
    });
    var shield = $$("img", section).filter(function (x) {
      return x.alt === "Verified subject expert";
    })[0];
    var expertLink = $$("a", section).filter(function (a) {
      return a.textContent.indexOf("Subject Expert") !== -1;
    })[0];
    if (shield) shield.style.display = "none";
    if (expertLink) expertLink.style.display = "none";
    var revealed = false;
    function reveal() {
      if (revealed) return;
      revealed = true;
      section.style.visibility = "visible";
    }
    /* Bounded wait for the member record: reveal with the actual
       name/avatar and cleared about/socials rather than staying
       hidden (or showing the template author) if it never answers. */
    setTimeout(reveal, 6000);
    api(bp("/api/members/") + encodeURIComponent(author.id))
      .then(function (mr) {
        var m = (mr && mr.member) || {};
        var displayName = m.name || name;
        if (nameLink) nameLink.textContent = displayName;
        setAvatar(m.avatar || author.avatar, displayName);
        if (about)
          about.textContent =
            m.experienceParagraph || m.bio || m.experience ||
            displayName + " is a member of the TownHall cooperative.";
        [["LinkedIn", m.linkedinUrl], ["Facebook", m.facebookUrl],
         ["X", m.xUrl], ["Reddit", m.redditUrl]].forEach(function (pair) {
          var link = socialLinks[pair[0]];
          if (!link) return;
          if (pair[1] && /^https?:\/\//i.test(pair[1])) {
            link.href = pair[1];
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.setAttribute("aria-label", displayName + " on " + pair[0]);
            link.style.display = "";
          } else {
            link.style.display = "none";
            link.removeAttribute("href");
          }
        });
        var tags = Array.isArray(m.expertTags)
          ? m.expertTags
          : typeof m.expertTags === "string" && m.expertTags.trim()
            ? m.expertTags.split(",").filter(function (t) { return t.trim(); })
            : [];
        /* No matching profile skill word in the title/content: the
           shield and Subject Expert link are removed entirely
           (same rule as the demo). A match names the tag. */
        var matchingTag = matchingExpertTag(tags, matchText);
        if (!matchingTag) {
          if (shield) shield.remove();
          if (expertLink) expertLink.remove();
        } else {
          if (shield) shield.style.display = "";
          if (expertLink) {
            expertLink.style.display = "";
            expertLink.textContent = "(Subject Expert: " + matchingTag + ")";
            expertLink.href = profileHrefFor(author);
            expertLink.setAttribute("aria-label",
              displayName + ", subject expert in " + matchingTag + " \u2014 view profile");
            expertLink.title =
              "Subject expert in " + matchingTag + " \u2014 view " + displayName + "'s profile";
          }
        }
      })
      .catch(function () {
        /* Member record unavailable: no verified tag match, so the
           shield/link go; keep actual name/avatar, cleared rest. */
        if (shield) shield.remove();
        if (expertLink) expertLink.remove();
      })
      .then(reveal);
  }
  function revealAuthorCardFallback(section) {
    /* The post/petition itself failed to load, so the authored
       placeholder content is what is on the page; reveal its card. */
    if (section) section.style.visibility = "visible";
  }

  var toastTimer = null;
  /* position "top" centres the notification at the top of the
     screen instead of the usual bottom-centre (used for the
     two-factor turned-off confirmation). */
  function toast(msg, isError, position) {
    var el = document.getElementById("th-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "th-toast";
      el.setAttribute("role", "status");
      el.className =
        "rounded-lg px-6 py-3 text-lg font-semibold text-white shadow-xl";
      el.style.cssText =
        "position:fixed;left:50%;transform:translateX(-50%);" +
        "z-index:200;max-width:min(92vw,560px);text-align:center";
      document.body.appendChild(el);
    }
    el.style.top = position === "top" ? "24px" : "auto";
    el.style.bottom = position === "top" ? "auto" : "24px";
    el.style.backgroundColor = isError ? "#a11d21" : "#155282";
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.style.display = "none";
    }, 4500);
  }
  function fail(err, fallback) {
    if (err && err.status === 401) return loginRedirect();
    toast((err && err.message) || fallback || "Something went wrong.", true);
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("en-US", {
      month: "numeric",
      day: "numeric",
      year: "numeric",
    });
  }
  function fmtDateTime(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var time = d
      .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      .toLowerCase()
      .replace(/\s/g, "");
    return fmtDate(iso) + " - " + time;
  }
  function timeAgo(iso) {
    if (!iso) return "";
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " hours ago";
    if (s < 86400 * 30) return Math.round(s / 86400) + " days ago";
    return fmtDate(iso);
  }
  function prettyStatus(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, function (c) {
        return c.toUpperCase();
      });
  }
  function slugify(s) {
    return String(s || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }
  function paragraphs(text) {
    return String(text || "")
      .split(/\n\s*\n/)
      .map(function (p) {
        return p.trim();
      })
      .filter(Boolean);
  }
  // Render plain-text body into a container, cloning paragraph classes.
  function renderParagraphs(container, text, pClass) {
    if (!container) return;
    var parts = paragraphs(text);
    container.innerHTML = "";
    (parts.length ? parts : [""]).forEach(function (part, i) {
      var p = document.createElement("p");
      if (pClass) p.className = pClass;
      else if (i > 0) p.className = "mt-4";
      // Escape first, then allow **bold** only.
      p.innerHTML = esc(part).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      container.appendChild(p);
    });
  }
  // Blog post body: WYSIWYG-authored HTML is re-sanitized client-side
  // (public/js/blog-html.js; the server sanitized on save) and rendered
  // as markup; legacy plain-text bodies keep the escaped-paragraph
  // rendering seeded posts have always had.
  function renderBlogBody(container, body) {
    var BH = window.TownHallBlogHtml;
    if (BH && BH.isHtml(body)) {
      container.innerHTML = BH.sanitize(body);
      return;
    }
    renderParagraphs(container, body, "");
  }
  function stripIds(root) {
    if (root.removeAttribute) root.removeAttribute("id");
    $$("[id]", root).forEach(function (el) {
      el.removeAttribute("id");
    });
  }
  function emptyNote(container, text, tag, className) {
    var el = document.createElement(tag || "p");
    el.className = className || "py-6 text-lg text-gray-600";
    el.textContent = text;
    container.appendChild(el);
    return el;
  }

  /* Pager over the template's .pagination nav. Captures clicks before
   * site.js's placeholder re-render handler (bound on the original
   * buttons). The templates only draw page buttons 1-4 and a "next"
   * chevron, so buttons are generated/removed here in the template's own
   * button style to match the real page count, and a matching "previous"
   * chevron is added. Long page lists are windowed (1 ... n-2 n-1 n n+1
   * n+2 ... last) so the nav never overflows. Prev/next stop at the ends
   * instead of wrapping. Callers either slice a full array with .slice()
   * or fetch one server page in onPage and report the DB total through
   * setTotal(total, true). */
  function makePager(nav, pageSize, onPage) {
    var dummy = {
      page: 1,
      totalPages: 1,
      setTotal: function () {},
      setPageSize: function () {},
      reset: function () {},
      setPage: function () {},
      slice: function (items) {
        return items.slice(0, pageSize || items.length);
      },
    };
    if (!nav || !pageSize) return dummy;
    // First paint keeps the template's numbered buttons (e.g. blog
    // pages 1-5) until the API total replaces them via setTotal().
    var state = {
      page: 1,
      total: Math.max(1, $$(".page-btn[data-page]", nav).length),
      count: 0,
    };
    // Button patterns from the template itself (inactive page button and
    // the next chevron), so generated controls keep the original classes.
    var pageBtns = $$(".page-btn[data-page]", nav);
    var btnPattern = (pageBtns[1] || pageBtns[0] || document.createElement("button")).cloneNode(true);
    btnPattern.removeAttribute("aria-current");
    var nextBtn = $("[data-page-next]", nav);
    if (nextBtn) {
      nextBtn.classList.remove("page-btn"); // login-history modal marks it so
      nextBtn.removeAttribute("data-page");
    }
    var prevBtn = $("[data-page-prev]", nav);
    if (!prevBtn && nextBtn) {
      prevBtn = nextBtn.cloneNode(true);
      prevBtn.removeAttribute("data-page-next");
      prevBtn.setAttribute("data-page-prev", "");
      prevBtn.setAttribute("aria-label", "Previous page");
      var path = $("path", prevBtn);
      if (path) path.setAttribute("d", "m15 5-7 7 7 7");
      else prevBtn.innerHTML = "&lsaquo;";
      nav.insertBefore(prevBtn, nav.firstChild);
    }
    function pageNumbers() {
      var total = state.total;
      var cur = state.page;
      if (total <= 9) {
        var all = [];
        for (var i = 1; i <= total; i++) all.push(i);
        return all;
      }
      var keep = { 1: true };
      keep[total] = true;
      for (var n = cur - 2; n <= cur + 2; n++) {
        if (n >= 1 && n <= total) keep[n] = true;
      }
      var out = [];
      var last = 0;
      Object.keys(keep)
        .map(Number)
        .sort(function (a, b) { return a - b; })
        .forEach(function (n) {
          if (last && n > last + 1) out.push("…");
          out.push(n);
          last = n;
        });
      return out;
    }
    function paint() {
      // Rebuild the numbered buttons between prev and next.
      $$(".page-btn[data-page], [data-page-ellipsis]", nav).forEach(function (b) {
        b.remove();
      });
      pageNumbers().forEach(function (n) {
        var btn;
        if (n === "…") {
          btn = document.createElement("span");
          btn.className = btnPattern.className;
          btn.setAttribute("data-page-ellipsis", "");
          btn.setAttribute("aria-hidden", "true");
          btn.textContent = "…";
        } else {
          btn = btnPattern.cloneNode(true);
          btn.type = "button";
          btn.classList.add("page-btn");
          btn.dataset.page = String(n);
          btn.textContent = String(n);
          var active = n === state.page;
          btn.classList.toggle("border-[#155282]", active);
          btn.classList.toggle("bg-[#155282]", active);
          btn.classList.toggle("font-semibold", active);
          btn.classList.toggle("text-white", active);
          btn.classList.toggle("border-gray-400", !active);
          btn.classList.toggle("bg-white", !active);
          btn.classList.toggle("text-black", !active);
          if (active) btn.setAttribute("aria-current", "page");
          else btn.removeAttribute("aria-current");
          btn.setAttribute("aria-label", "Page " + n);
        }
        if (nextBtn) nav.insertBefore(btn, nextBtn);
        else nav.appendChild(btn);
      });
      [[prevBtn, state.page <= 1], [nextBtn, state.page >= state.total]].forEach(
        function (pair) {
          var btn = pair[0];
          if (!btn) return;
          btn.disabled = pair[1];
          btn.setAttribute("aria-disabled", pair[1] ? "true" : "false");
          btn.style.opacity = pair[1] ? "0.4" : "";
          btn.style.cursor = pair[1] ? "default" : "";
        }
      );
      nav.style.display = state.total > 1 ? "" : "none";
    }
    function go(page) {
      var target = Math.min(Math.max(1, page), state.total);
      if (target === state.page) {
        paint();
        return;
      }
      state.page = target;
      paint();
      onPage(state.page);
    }
    nav.addEventListener(
      "click",
      function (e) {
        var prev = e.target.closest("[data-page-prev]");
        var next = e.target.closest("[data-page-next]");
        var btn = e.target.closest(".page-btn[data-page]");
        if (!prev && !next && !btn) return;
        e.preventDefault();
        e.stopPropagation();
        if (prev) go(state.page - 1);
        else if (next) go(state.page + 1);
        else go(Number(btn.dataset.page) || 1);
      },
      true
    );
    paint();
    return {
      get page() {
        return state.page;
      },
      get totalPages() {
        return state.total;
      },
      // count = total items (DB total for server-paged lists). Without
      // keepPage the pager returns to page 1 (filter/search changed).
      setTotal: function (count, keepPage) {
        state.count = count || 0;
        state.total = Math.max(1, Math.ceil(state.count / pageSize));
        if (!keepPage) state.page = 1;
        else if (state.page > state.total) state.page = state.total;
        paint();
      },
      reset: function () {
        state.page = 1;
        paint();
      },
      // Entries-per-page dropdown: resize and re-derive the page count
      // from the last known item total.
      setPageSize: function (size) {
        if (!size || size < 1) return;
        pageSize = size;
        state.total = Math.max(1, Math.ceil(state.count / pageSize));
        if (state.page > state.total) state.page = state.total;
        paint();
      },
      setPage: function (page, fire) {
        state.page = Math.min(Math.max(1, page || 1), state.total);
        paint();
        if (fire) onPage(state.page);
      },
      slice: function (items) {
        return items.slice(
          (state.page - 1) * pageSize,
          state.page * pageSize
        );
      },
    };
  }
  /* Pagination nav for lists whose template has none (comments,
   * notifications, releases, sessions): same classes/markup as the
   * template navs (blog style), inserted right after `afterEl`. */
  function ensurePagerNav(afterEl, label) {
    if (!afterEl || !afterEl.parentNode) return null;
    var nav = document.createElement("nav");
    nav.className = "pagination mt-8 flex justify-end gap-2";
    nav.setAttribute("aria-label", label || "Pages");
    nav.innerHTML =
      '<button type="button" class="page-btn h-10 w-10 rounded border border-[#155282] bg-[#155282] font-semibold text-white" data-page="1" aria-current="page">1</button>' +
      '<button type="button" class="page-btn h-10 w-10 rounded border border-gray-400 bg-white text-black" data-page="2">2</button>' +
      '<button type="button" class="h-10 w-10 rounded border border-gray-400 bg-white text-xl text-brand" data-page-next aria-label="Next page">&rsaquo;</button>';
    afterEl.parentNode.insertBefore(nav, afterEl.nextSibling);
    return nav;
  }

  /* ---------------- vote painting (template classes, as site.js) ------- */
  var VOTE_ACTIVE = ["border-brand-dark", "bg-brand-dark", "text-white"];
  var VOTE_INACTIVE = ["border-gray-400", "bg-white", "text-black"];
  function paintVoteButtons(row, myVote) {
    $$(".vote-btn", row).forEach(function (btn) {
      var dir = btn.dataset.vote;
      var active =
        (dir === "up" && myVote === "YES") ||
        (dir === "down" && myVote === "NO");
      btn.classList.remove.apply(
        btn.classList,
        active ? VOTE_INACTIVE : VOTE_ACTIVE
      );
      btn.classList.add.apply(btn.classList, active ? VOTE_ACTIVE : VOTE_INACTIVE);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      var svg = btn.querySelector("svg");
      if (svg) {
        svg.setAttribute(
          "fill",
          active || svg.hasAttribute("data-solid-thumb")
            ? "currentColor"
            : "none"
        );
      }
    });
    row.dataset.userVote = myVote === "YES" ? "up" : myVote === "NO" ? "down" : "";
  }
  function paintVoteStatus(row, text, completed) {
    var el = $(".vote-status", row);
    if (!el) return;
    el.textContent = text;
    el.classList.remove(
      "bg-gray-200",
      "bg-gray-300",
      "text-gray-600",
      "text-gray-700",
      "bg-brand-dark",
      "text-white"
    );
    if (completed) el.classList.add("bg-brand-dark", "text-white");
    else el.classList.add("bg-gray-200", "text-gray-600");
  }
  /* Per-member countdown (Brian, 2026-12-13): petitions start at
     0 / INCOMPLETE and stay open to vote. The hour countdown starts
     per user once they vote (API votingClosesAt = their first vote
     + window, null until they vote); after it their status is
     "CLOSED" and their buttons disable, while members who have not
     voted can still vote. API enforces server-side (409). */
  function votingClosed(p) {
    if (p.status === "CLOSED") return true;
    if (p.status !== "ACTIVE" && p.status !== "APPROVED") return false;
    if (p.votingOpen === false) return true;
    var closes = p.votingClosesAt ? Date.parse(p.votingClosesAt) : NaN;
    return !isNaN(closes) && Date.now() >= closes;
  }
  function paintPetitionVote(row, p) {
    var total = p.total != null ? p.total : (p.yes || 0) + (p.no || 0);
    row.dataset.votes = String(total);
    if (p.status) row.dataset.petitionStatus = p.status;
    if (p.votingClosesAt) row.dataset.votingClosesAt = p.votingClosesAt;
    var count = $(".vote-count", row);
    if (count) count.textContent = String(total);
    paintVoteButtons(row, p.myVote || null);
    var closed = votingClosed(p);
    row.dataset.votingClosed = closed ? "1" : "";
    $$(".vote-btn", row).forEach(function (b) {
      b.disabled = closed;
      b.setAttribute("aria-disabled", closed ? "true" : "false");
      if (closed) b.title = "Voting is CLOSED";
      else b.removeAttribute("title");
    });
    /* INCOMPLETE (grey) until this user votes, then COMPLETE on the
       blue strip; CLOSED (grey) once their personal countdown ends. */
    if (closed) paintVoteStatus(row, "CLOSED", false);
    else if (p.myVote) paintVoteStatus(row, "COMPLETE", true);
    else paintVoteStatus(row, "INCOMPLETE", false);
    // Flip to CLOSED live when this member's countdown runs out.
    if (row.__thCloseTimer) { clearTimeout(row.__thCloseTimer); row.__thCloseTimer = null; }
    if (!closed && p.votingClosesAt) {
      var ms = Date.parse(p.votingClosesAt) - Date.now();
      if (ms > 0 && ms < 2147483647) {
        row.__thCloseTimer = setTimeout(function () {
          paintPetitionVote(row, {
            total: Number(row.dataset.votes) || 0,
            myVote: row.dataset.userVote === "up" ? "YES" : row.dataset.userVote === "down" ? "NO" : null,
            status: row.dataset.petitionStatus,
            votingClosesAt: row.dataset.votingClosesAt,
            votingOpen: false,
          });
        }, ms + 50);
      }
    }
  }

  function castVote(row, btn) {
    var id = row.dataset.petitionId;
    if (!id) return;
    if (row.dataset.votingClosed === "1" ||
        (row.dataset.votingClosesAt && Date.now() >= Date.parse(row.dataset.votingClosesAt))) {
      paintPetitionVote(row, {
        total: Number(row.dataset.votes) || 0,
        myVote: row.dataset.userVote === "up" ? "YES" : row.dataset.userVote === "down" ? "NO" : null,
        status: row.dataset.petitionStatus,
        votingClosesAt: row.dataset.votingClosesAt,
        votingOpen: false,
      });
      toast("Voting is CLOSED for you: your countdown ended, so your vote can no longer be changed.");
      return;
    }
    if (!requireAuthToVote()) return;
    var choice = btn.dataset.vote === "down" ? "NO" : "YES";
    $$(".vote-btn", row).forEach(function (b) {
      b.disabled = true;
    });
    api(bp("/api/petitions/") + encodeURIComponent(id) + "/vote", {
      method: "POST",
      body: { choice: choice },
    })
      .then(function (r) {
        paintPetitionVote(row, {
          total: r.total,
          yes: r.yes,
          no: r.no,
          myVote: r.myVote,
          status: row.dataset.petitionStatus,
          votingClosesAt: r.votingClosesAt || row.dataset.votingClosesAt,
          votingOpen: r.votingOpen,
        });
        toast(
          "Vote counted: " + r.yes + " yes, " + r.no + " no (" + r.total + " total)."
        );
      })
      .catch(function (err) {
        // Window ended between paint and click: server says 409.
        if (err && (err.status === 409 || /CLOSED/.test(err.message || ""))) {
          paintPetitionVote(row, {
            total: Number(row.dataset.votes) || 0,
            myVote: row.dataset.userVote === "up" ? "YES" : row.dataset.userVote === "down" ? "NO" : null,
            status: row.dataset.petitionStatus,
            votingClosesAt: row.dataset.votingClosesAt,
            votingOpen: false,
          });
        }
        fail(err, "Could not record your vote.");
      })
      .then(function () {
        if (row.dataset.votingClosed !== "1") {
          $$(".vote-btn", row).forEach(function (b) {
            b.disabled = false;
          });
        }
      });
  }

  /* ---------------- header / account state ---------------- */
  /* Header account button avatar: the server paints the member's
   * saved profile photo (else the faded default) at first paint;
   * this only repaints on an actual change (fresh upload). */
  function paintHeaderAvatar(url) {
    var btn = document.getElementById("brian-menu-btn");
    if (!btn || !url) return;
    var holder = $("span", btn);
    if (!holder) return;
    var img = $("img", holder);
    if (!img) {
      holder.innerHTML = "";
      img = document.createElement("img");
      img.alt = "";
      img.className = "h-9 w-9 rounded-full object-cover";
      img.setAttribute("data-profile-photo-viewer", "saved");
      holder.appendChild(img);
    }
    setPhotoSrc(img, bp(url));
  }
  document.addEventListener("townhall:profile-photo", function (e) {
    var photo = e.detail && e.detail.photo;
    if (!photo) return;
    if (user) user.avatar = photo;
    paintHeaderAvatar(photo);
    document.querySelectorAll(
      '#profile-main-photo, [data-profile-photo], img[alt="Brian Modansky"]'
    ).forEach(function (img) { setPhotoSrc(img, bp(photo)); });
    if (user) document.querySelectorAll(
      'img[data-author-id="' + user.id + '"]'
    ).forEach(function (img) { setPhotoSrc(img, bp(photo)); });
  });
  function wireHeader() {
    var btn = document.getElementById("brian-menu-btn");
    if (user) paintHeaderAvatar(profilePhotoUrl(user.avatar));
    var menu = document.getElementById("brian-menu");
    // "My Profile" utility link
    $$('a[href="member-profile.html"]').forEach(function (a) {
      if (a.textContent.trim() === "My Profile" && user) {
        a.href = profileHrefFor(user);
      } else if (a.textContent.trim() === "My Profile" && !user) {
        a.href = bp("/login.html?next=") + encodeURIComponent("/member-profile.html");
      }
    });
    if (btn && user) {
      // "User Brian" dropdown (Brian 2026-12-27): replace the
      // hard-coded name with the signed-in user's first name.
      Array.prototype.slice.call(btn.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && n.textContent.trim()) {
          n.textContent = " User " +
            String(user.name || "Member").split(" ")[0] + " ";
        }
      });
      btn.setAttribute("aria-label",
        "User " + (user.name || "member") + " account menu");
    }
    if (menu) {
      var links = $$("a", menu);
      var logout = links.filter(function (a) {
        return /log\s*out/i.test(a.textContent);
      })[0];
      var linkClass = links.length ? links[0].className : "";
      function addMenuLink(text, href, before) {
        var a = document.createElement("a");
        a.href = href;
        a.className = linkClass;
        a.textContent = text;
        if (before) menu.insertBefore(a, before);
        else menu.appendChild(a);
        return a;
      }
      if (user) {
        /* Dropdown options are authored in every template (Brian
           2026-12-27): My Profile, My Tickets, Notifications,
           Vote History, Account Settings, Log Out. Reuse the
           authored link (refreshing its href for the base path /
           profile URL); add it only for a page whose template
           predates it, never twice. */
        function ensureMenuLink(text, href) {
          var existing = links.filter(function (a) {
            return a.textContent.trim() === text;
          })[0];
          if (existing) { existing.href = href; return existing; }
          return addMenuLink(text, href, logout);
        }
        ensureMenuLink("My Profile", profileHrefFor(user));
        ensureMenuLink("My Tickets", bp("/my-tickets.html"));
        var notif = ensureMenuLink(
          "Notifications", bp("/notifications.html"));
        ensureMenuLink("Vote History", bp("/vote-history.html"));
        ensureMenuLink(
          "Account Settings", bp("/account-settings.html"));
        if (["ADMIN", "BOARD", "MODERATOR"].indexOf(user.role) !== -1) {
          addMenuLink("Admin Dashboard", bp("/admin/index.html"), logout);
        }
        // Unread badge (no badge element exists in the template header).
        api(bp("/api/notifications"))
          .then(function (r) {
            var unread =
              r.unread != null
                ? r.unread
                : (r.notifications || []).filter(function (n) {
                    return !n.readAt;
                  }).length;
            if (unread > 0) {
              var badge = document.createElement("span");
              badge.className =
                "ml-2 rounded-full bg-[#a11d21] px-2 py-0.5 text-sm font-bold text-white";
              badge.textContent = String(unread);
              badge.setAttribute("aria-label", unread + " unread");
              notif.appendChild(badge);
            }
          })
          .catch(function () {});
      } else if (btn) {
        // Logged out: the account menu becomes a plain Log In affordance.
        Array.prototype.slice.call(btn.childNodes).forEach(function (n) {
          if (n.nodeType === 3 && n.textContent.trim()) n.textContent = " Log In ";
        });
        btn.addEventListener(
          "click",
          function (e) {
            e.preventDefault();
            e.stopPropagation();
            window.location.href =
              bp("/login.html?next=") +
              encodeURIComponent(window.location.pathname + window.location.search);
          },
          true
        );
      }
      if (logout) {
        logout.addEventListener("click", function (e) {
          e.preventDefault();
          api(bp("/api/auth/logout"), { method: "POST", body: {} })
            .catch(function () {})
            .then(function () {
              window.location.href = bp("/login.html");
            });
        });
      }
    }
    // Mobile menu: add account links in the menu's own link style.
    var mobile = document.getElementById("mobile-nav-menu");
    if (mobile) {
      var sample = $("a", mobile);
      var submit = $('[data-modal-open="new-petition"]', mobile);
      // The submit button may be nested; insert before its top-level
      // ancestor inside the menu.
      var anchor = submit;
      while (anchor && anchor.parentNode !== mobile) anchor = anchor.parentNode;
      function addMobile(text, href) {
        var a = document.createElement("a");
        a.href = href;
        a.className = sample ? sample.className : "";
        a.textContent = text;
        if (anchor) mobile.insertBefore(a, anchor);
        else mobile.appendChild(a);
        return a;
      }
      if (user) {
        addMobile("My Profile", profileHrefFor(user));
        addMobile("My Tickets", bp("/my-tickets.html"));
        addMobile("Notifications", "/notifications.html");
        var out = addMobile("Log Out", bp("/login.html"));
        out.addEventListener("click", function (e) {
          e.preventDefault();
          api(bp("/api/auth/logout"), { method: "POST", body: {} })
            .catch(function () {})
            .then(function () {
              window.location.href = bp("/login.html");
            });
        });
      } else {
        addMobile(
          "Log In",
          bp("/login.html?next=") +
            encodeURIComponent(window.location.pathname + window.location.search)
        );
      }
    }
  }

  /* ---------------- submit-petition modal ---------------- */
  var categoriesCache = null;
  function loadCategories() {
    if (categoriesCache) return Promise.resolve(categoriesCache);
    return api(bp("/api/categories"))
      .then(function (r) {
        categoriesCache = r.categories || [];
        return categoriesCache;
      })
      .catch(function () {
        categoriesCache = [];
        return categoriesCache;
      });
  }
  function wireSubmitPetitionModal(root) {
    var title = $("#petition-title", root);
    if (!title || title.dataset.thWired) return;
    title.dataset.thWired = "1";
    var select = $("#petition-category", root);
    if (select) {
      loadCategories().then(function (cats) {
        if (!cats.length || !document.body.contains(select)) return;
        var current = select.value;
        select.innerHTML = "";
        cats
          .filter(function (c) {
            return c.enabled !== false;
          })
          .forEach(function (c) {
            var o = document.createElement("option");
            o.value = c.slug;
            o.textContent = c.name;
            select.appendChild(o);
          });
        var match = cats.filter(function (c) {
          return c.name === current;
        })[0];
        if (match) select.value = match.slug;
      });
    }
  }
  function submitPetitionFromModal(panel) {
    if (!requireAuth()) return;
    var title = $("#petition-title", panel);
    var body = $("#petition-body", panel);
    var select = $("#petition-category", panel);
    var t = title ? title.value.trim() : "";
    var d = body ? body.value.trim() : "";
    if (!t || !d) {
      toast("Please enter a petition title and description.", true);
      (t ? body : title).focus();
      return;
    }
    var slug = select
      ? select.value && select.value.indexOf(" ") === -1
        ? select.value
        : slugify(select.value)
      : undefined;
    api(bp("/api/petitions"), {
      method: "POST",
      body: { title: t, description: d, categorySlug: slug },
    })
      .then(function (r) {
        // Close the Submit Petition modal, reset the form, then redirect
        // to the new petition's individual page, populated with the
        // submitted content. It is also live at the top of the index and
        // TownHall listings (newest first).
        if (title) title.value = "";
        if (body) body.value = "";
        if (select) select.selectedIndex = 0;
        if (window.TownhallModals) window.TownhallModals.close();
        toast("Petition submitted — opening your petition page.");
        var pid = r && r.petition && r.petition.id;
        if (pid) {
          window.location.href =
            "/individual-petition-page.html?id=" + encodeURIComponent(pid);
        } else if (typeof window.__thReloadPetitions === "function") {
          window.__thReloadPetitions();
        }
      })
      .catch(function (err) {
        fail(err, "Could not submit your petition.");
      });
  }


  /* ---------------- forums page (forum.html) ---------------- */
  var forumCategoriesCache = null;
  var forumRowPattern = null;
  function loadForumCategories(force) {
    if (forumCategoriesCache && !force) return Promise.resolve(forumCategoriesCache);
    return api(bp("/api/forum")).then(function (r) {
      forumCategoriesCache = r.categories || [];
      return forumCategoriesCache;
    });
  }
  function forumDateLabel(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var startOfDay = function (x) {
      return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    };
    var days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    return fmtDate(iso);
  }
  function forumTimeLabel(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d
      .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      .toLowerCase()
      .replace(/\s/g, "");
  }
  function fillForumRow(row, c) {
    row.setAttribute("data-forum-category-row", c.slug);
    var name = $("[data-forum-category-name]", row);
    if (name) {
      name.textContent = c.name || "";
      name.href = c.latestThreadId
        ? "/forum-thread.html?id=" + encodeURIComponent(c.latestThreadId)
        : "/forum-thread.html?category=" + encodeURIComponent(c.slug);
    }
    var desc = $("[data-forum-category-description]", row);
    if (desc) desc.textContent = c.description || "No description yet.";
    var threads = $("[data-forum-thread-count]", row);
    if (threads) threads.textContent = String(c.threadCount != null ? c.threadCount : 0);
    var posts = $("[data-forum-post-count]", row);
    if (posts) posts.textContent = String(c.postCount != null ? c.postCount : 0);
    var author = $("[data-forum-last-author]", row);
    if (author) author.textContent = c.lastPostAuthorName || "";
    var date = $("[data-forum-last-date]", row);
    if (date) date.textContent = forumDateLabel(c.lastPostAt);
    var time = $("[data-forum-last-time]", row);
    if (time) time.textContent = forumTimeLabel(c.lastPostAt);
    return row;
  }
  function renderForumCategories(cats) {
    if (!forumRowPattern) return;
    ["announcements", "services"].forEach(function (section) {
      var body = $(
        '[data-forum-section="' + section + '"] [data-forum-section-body]'
      );
      if (!body) return;
      var inSection = cats.filter(function (c) {
        return c.section === section;
      });
      var existing = {};
      $$("[data-forum-category-row]", body).forEach(function (row) {
        existing[row.getAttribute("data-forum-category-row")] = row;
      });
      var keep = {};
      inSection.forEach(function (c) {
        keep[c.slug] = true;
        var row = existing[c.slug] || forumRowPattern.cloneNode(true);
        body.appendChild(fillForumRow(row, c));
      });
      // Drop template rows the database does not have.
      $$("[data-forum-category-row]", body).forEach(function (row) {
        if (!keep[row.getAttribute("data-forum-category-row")]) row.remove();
      });
      var rows = $$("[data-forum-category-row]", body);
      rows.forEach(function (row, i) {
        row.classList.toggle("border-b", i < rows.length - 1);
        row.classList.toggle("border-gray-300", i < rows.length - 1);
      });
    });
  }

  /* Brian 2026-12-19: forums show only categories; threads hidden
     until a category is clicked, then plain regular links in normal
     paragraph-sized text below it. No Latest Threads section. */
  function renderLatestThreads(cats) {
    var section = document.querySelector('[data-forum-section="latest-threads"]');
    if (section) section.remove();
    cats.forEach(function (c) {
      var row = document.querySelector('[data-forum-category-row="' + c.slug + '"]');
      if (!row) return;
      var panel = row.nextElementSibling;
      if (!panel || !panel.hasAttribute("data-forum-thread-links")) {
        panel = document.createElement("div");
        panel.setAttribute("data-forum-thread-links", c.slug);
        panel.hidden = true;
        row.parentNode.insertBefore(panel, row.nextSibling);
      }
      var list = c.threads || (c.latestThread ? [c.latestThread] : []);
      panel.innerHTML = list.length ? list.map(function (t) {
        return '<p style="margin:0.35rem 0;font-size:1rem;line-height:1.5;background:#fff"><a style="background:#fff" href="/forum-thread.html?id=' +
          encodeURIComponent(t.id) + '">' + esc(t.title || "") + "</a></p>";
      }).join("") : '<p style="margin:0.35rem 0;font-size:1rem">No threads yet in this category.</p>';
      panel.style.cssText = "padding:0.75rem 1.5rem 1rem;background:#fff";
      var name = $("[data-forum-category-name]", row);
      if (name && !name.dataset.thToggleWired) {
        name.dataset.thToggleWired = "1";
        name.setAttribute("aria-expanded", "false");
        name.addEventListener("click", function (e) {
          e.preventDefault();
          panel.hidden = !panel.hidden;
          name.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
        });
      }
    });
  }
  function refreshForum() {
    return loadForumCategories(true)
      .then(function (cats) { renderForumCategories(cats); renderLatestThreads(cats); })
      .catch(function () {
        /* keep current rows if the API is unavailable */
      });
  }
  function showForumStatus(message) {
    var el = document.getElementById("forum-status");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function forumModalError(panel, message) {
    var el = panel && $("[data-forum-modal-error]", panel);
    if (!el) return toast(message, true);
    el.textContent = message;
    el.classList.remove("hidden");
  }
  function wireForumModal(root) {
    if (page !== "forum.html") return;
    var select = $("#forum-thread-category", root);
    if (!select || select.dataset.thWired) return;
    select.dataset.thWired = "1";
    loadForumCategories()
      .then(function (cats) {
        if (!cats.length || !document.body.contains(select)) {
          delete select.dataset.thWired;
          return;
        }
        var current = select.value;
        select.innerHTML = "";
        cats.forEach(function (c) {
          var o = document.createElement("option");
          o.value = c.slug;
          o.textContent = c.name;
          select.appendChild(o);
        });
        if (cats.some(function (c) { return c.slug === current; })) {
          select.value = current;
        }
      })
      .catch(function () {
        /* keep the template options if the API is unavailable;
           clear the guard so the next open retries */
        delete select.dataset.thWired;
      });
  }
  /* Write a New Thread editor -- persistent modal, one editor
     instance (Brian 2026-12-18: thread text "disappears after
     seconds" entering text on the app side; admin Add Thread
     works). Admin works because its textarea is persistent page
     DOM and its editor is created once, never destroyed. The app
     modal instead injected fresh DOM on every open, started
     TinyMCE init at that moment (so typing raced the iframe swap
     on a slow host), and destroyed the editor on every close.
     Different approach, mirroring admin: build the modal ONCE at
     page load from the modals.js template, adopt its node into a
     holder that stays in the document, init TinyMCE once while
     hidden, and from then on only show/hide it. Nothing is
     re-created, re-initialised or destroyed while the user types,
     closing keeps the draft (title/category/body) for the next
     open, and the draft is cleared only after a successful
     submit. If the template/editor scripts are missing the old
     injected-modal path still runs with a plain textarea. */
  var forumThreadEditor = null;
  var threadModal = null;      /* persistent holder element */
  var threadModalOpen = false;
  var threadReturnFocus = null;
  function visibleToxLayer() {
    var layers = document.querySelectorAll(
      ".tox-dialog-wrap, .tox-menu, .tox-tinymce.tox-fullscreen");
    for (var i = 0; i < layers.length; i++) {
      var cs = window.getComputedStyle(layers[i]);
      var r = layers[i].getBoundingClientRect();
      if (cs.display !== "none" && cs.visibility !== "hidden" &&
          r.width > 0 && r.height > 0) return true;
    }
    return false;
  }
  function buildThreadModal() {
    if (threadModal) return true;
    if (page !== "forum.html" ||
        !document.querySelector('[data-modal-open="forum-new-thread"]') ||
        !window.TownhallModals || !window.TownHallTinyMceBlogEditor)
      return false;
    var root = document.getElementById("modal-root");
    if (!root) return false;
    /* Inject the template and adopt its node in the same task, so
       nothing paints and #modal-root is left free for other
       modals. The holder is transformed off-screen (not
       display/visibility hidden) so TinyMCE inits at real modal
       size exactly as in admin; inert + aria-hidden keep the
       hidden modal out of tab order and assistive tech. */
    window.TownhallModals.open("forum-new-thread");
    var node = root.firstElementChild;
    if (!node) { window.TownhallModals.close(); return false; }
    threadModal = document.createElement("div");
    threadModal.id = "forum-thread-modal-root";
    threadModal.style.cssText = "position:fixed;inset:0;z-index:100;" +
      "transform:translateX(-200vw);pointer-events:none;";
    threadModal.appendChild(node);
    document.body.appendChild(threadModal);
    window.TownhallModals.close();
    if (document.activeElement && threadModal.contains(document.activeElement))
      document.activeElement.blur();
    threadModal.setAttribute("aria-hidden", "true");
    if ("inert" in threadModal) threadModal.inert = true;
    var target = $("#forum-thread-body", threadModal);
    var field = $("#forum-thread-body-html", threadModal);
    if (!target || !field) return false;
    var BH = window.TownHallBlogHtml;
    forumThreadEditor = window.TownHallTinyMceBlogEditor.create({
      target: target,
      field: field,
      baseUrl: bp("/js/vendor/tinymce"),
      height: 560,
      /* Shared Reply Email Body TinyMCE options (helper-owned). */
      placeholder: "Write your thread \u2014 share your idea, ask your question, or start the discussion...",
      sanitize: BH ? BH.sanitize : undefined,
      toHtml: BH ? BH.toHtml : undefined,
      textOf: BH ? BH.textOf : undefined,
      onEscape: function () { hideThreadModal(); }
    });
    forumThreadEditor.ensure();
    wireForumModal(threadModal);
    return true;
  }
  function showThreadModal(trigger) {
    if (!buildThreadModal()) return false;
    threadReturnFocus = trigger || document.activeElement;
    threadModalOpen = true;
    threadModal.removeAttribute("aria-hidden");
    if ("inert" in threadModal) threadModal.inert = false;
    threadModal.style.transform = "";
    threadModal.style.pointerEvents = "auto";
    document.body.classList.add("modal-open");
    var panel = $(".modal-panel", threadModal);
    if (panel) {
      panel.classList.remove("modal-in");
      void panel.offsetWidth; /* restart the entrance animation */
      panel.classList.add("modal-in");
      if (!panel.hasAttribute("tabindex")) panel.setAttribute("tabindex", "-1");
      panel.focus({ preventScroll: true });
    }
    return true;
  }
  function hideThreadModal() {
    if (!threadModal || !threadModalOpen) return;
    /* Draft (title/category/body) stays in the persistent DOM for
       the next open; sync so the hidden field matches the editor. */
    if (forumThreadEditor) forumThreadEditor.sync();
    threadModalOpen = false;
    if (document.activeElement && threadModal.contains(document.activeElement))
      document.activeElement.blur();
    threadModal.setAttribute("aria-hidden", "true");
    if ("inert" in threadModal) threadModal.inert = true;
    threadModal.style.transform = "translateX(-200vw)";
    threadModal.style.pointerEvents = "none";
    var root = document.getElementById("modal-root");
    if (!root || !root.querySelector(".modal-panel"))
      document.body.classList.remove("modal-open");
    if (threadReturnFocus && threadReturnFocus.isConnected &&
        typeof threadReturnFocus.focus === "function")
      threadReturnFocus.focus({ preventScroll: true });
    threadReturnFocus = null;
  }
  function clearThreadDraft() {
    if (!threadModal) return;
    var title = $("#forum-thread-title", threadModal);
    if (title) title.value = "";
    var category = $("#forum-thread-category", threadModal);
    if (category) category.selectedIndex = 0;
    var error = $("[data-forum-modal-error]", threadModal);
    if (error) { error.textContent = ""; error.classList.add("hidden"); }
    if (forumThreadEditor) forumThreadEditor.setHtml("");
  }
  /* Capture phase: claim the trigger and every close path (X,
     Cancel, backdrop, Escape) before site.js/modals.js can inject
     or wipe modal DOM. Escape with a TinyMCE menu/dialog/fullscreen
     open closes that layer only, never the modal/draft. */
  document.addEventListener("click", function (e) {
    var trigger = e.target.closest &&
      e.target.closest('[data-modal-open="forum-new-thread"]');
    if (trigger) {
      if (showThreadModal(trigger)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (!threadModalOpen || !threadModal.contains(e.target)) return;
    var closer = e.target.closest && e.target.closest("[data-modal-close]");
    if (closer || e.target.classList.contains("modal-backdrop")) {
      e.preventDefault();
      e.stopPropagation();
      hideThreadModal();
    }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !threadModalOpen) return;
    if (visibleToxLayer()) return;
    e.preventDefault();
    e.stopPropagation();
    hideThreadModal();
  }, true);
  buildThreadModal();
  function submitForumThread(panel) {
    if (!requireAuth()) return;
    var title = $("#forum-thread-title", panel);
    var select = $("#forum-thread-category", panel);
    var body = $("#forum-thread-body", panel);
    var t = title ? title.value.trim() : "";
    var b = forumThreadEditor ? forumThreadEditor.sync()
      : body ? body.value.trim() : "";
    var bText = window.TownHallBlogHtml
      ? window.TownHallBlogHtml.textOf(b) : b;
    if (!t || !bText) {
      forumModalError(panel, "Please enter a thread title and write your thread.");
      if (!t && title) title.focus();
      return;
    }
    api(bp("/api/forum/threads"), {
      method: "POST",
      body: { title: t, body: b, categorySlug: select ? select.value : "" },
    })
      .then(function (r) {
        clearThreadDraft();
        hideThreadModal();
        var catName =
          (r && r.category && r.category.name) ||
          (select && select.options[select.selectedIndex]
            ? select.options[select.selectedIndex].text
            : "the forum");
        showForumStatus('Your thread "' + t + '" was created in ' + catName + ".");
        refreshForum();
      })
      .catch(function (err) {
        if (err && err.status === 401) return loginRedirect();
        forumModalError(
          panel,
          (err && err.message) || "Could not create your thread."
        );
      });
  }
  /* Add a New Category: only the moderate permission
     (moderate_comments) and admins. The server injects
     user.canAddForumCategory from the role matrix; role fallback
     covers older payloads. The API enforces the same rule (403). */
  function canAddForumCategory() {
    if (!user) return false;
    if (typeof user.canAddForumCategory === "boolean")
      return user.canAddForumCategory;
    return ["ADMIN", "BOARD", "MODERATOR"].indexOf(user.role) !== -1;
  }
  function submitForumCategory(panel) {
    if (!requireAuth()) return;
    if (!canAddForumCategory()) {
      forumModalError(panel,
        "Only members with the moderate permission (and admins) can add a forum category.");
      return;
    }
    var title = $("#forum-category-title", panel);
    var desc = $("#forum-category-description", panel);
    var t = title ? title.value.trim() : "";
    if (!t) {
      forumModalError(panel, "Please enter a title for the category.");
      title.focus();
      return;
    }
    api(bp("/api/forum/categories"), {
      method: "POST",
      body: { name: t, description: desc ? desc.value.trim() : "" },
    })
      .then(function () {
        if (window.TownhallModals) window.TownhallModals.close();
        showForumStatus('The category "' + t + '" was created.');
        refreshForum();
      })
      .catch(function (err) {
        if (err && err.status === 401) return loginRedirect();
        forumModalError(
          panel,
          (err && err.message) || "Could not create the category."
        );
      });
  }
  function wireForumPage() {
    /* Link is hidden in the template; only moderate-permission
       users and admins ever see it. */
    $$("[data-forum-add-category]").forEach(function (link) {
      if (canAddForumCategory()) link.classList.remove("hidden");
      else link.remove();
    });
    var pattern = $("[data-forum-category-row]");
    if (!pattern) return;
    forumRowPattern = pattern.cloneNode(true);
    refreshForum();
  }

  /* ---------------- forum thread page (forum-thread.html) ----------------
   * Database-backed version of js/forum-thread.js (which returns early
   * when __TH__ is present): hydrate the thread + comments from
   * /api/forum/threads/:id (or .../latest?category=<slug>), star rating
   * and Helpful persisted per member, replies (nested) and Report Abuse
   * saved through the API. Markup/classes mirror the static page. */
  var forumThreadId = null;
  var forumThreadState = null;
  var forumReportReplyId = null;

  function threadStatus(message) {
    var el = document.getElementById("thread-status");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function paintThreadStars(upTo) {
    var my = forumThreadState && forumThreadState.rating
      ? forumThreadState.rating.myRating || 0 : 0;
    $$("#star-rating [data-star]").forEach(function (star) {
      var value = parseInt(star.getAttribute("data-star"), 10);
      star.classList.toggle("is-on", value <= upTo);
      star.setAttribute("aria-checked", value === my ? "true" : "false");
    });
  }
  function paintRatingStatus() {
    var el = document.getElementById("rating-status");
    if (!el || !forumThreadState) return;
    var r = forumThreadState.rating || {};
    var parts = [];
    if (r.myRating) {
      parts.push("You rated this post " + r.myRating + " out of 5 star" +
        (r.myRating === 1 ? "" : "s") + ".");
    }
    if (r.count) {
      parts.push("Average rating " + r.average + " from " + r.count +
        " rating" + (r.count === 1 ? "" : "s") + ".");
    }
    el.textContent = parts.join(" ");
    el.classList.toggle("hidden", !parts.length);
  }
  function paintHelpful() {
    if (!forumThreadState) return;
    var count = document.getElementById("helpful-count");
    if (count) count.textContent = String(forumThreadState.helpfulCount);
    var btn = document.getElementById("helpful-btn");
    if (btn) btn.setAttribute("aria-pressed", forumThreadState.myHelpful ? "true" : "false");
  }
  function paintThreadCounts() {
    if (!forumThreadState) return;
    var n = forumThreadState.commentCount;
    var label = document.getElementById("comments-count-label");
    if (label) label.textContent = n + " comment" + (n === 1 ? "" : "s");
    var showing = document.getElementById("showing-count");
    if (showing) {
      showing.textContent = "Showing " + n + " Comment" + (n === 1 ? "" : "s");
    }
  }
  function setCommentsOpen(open) {
    var section = document.getElementById("comments-section");
    var toggle = document.getElementById("comments-toggle");
    var arrow = document.getElementById("comments-arrow");
    if (!section || !toggle) return;
    section.classList.toggle("hidden", !open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (arrow) arrow.style.transform = open ? "" : "rotate(180deg)";
  }
  function relativeLabel(iso) {
    var then = new Date(iso).getTime();
    if (isNaN(then)) return "";
    var s = Math.max(0, (Date.now() - then) / 1000);
    if (s < 90) return "Just now";
    var units = [
      [60, "minute"], [3600, "hour"], [86400, "day"],
      [86400 * 30.44, "month"], [86400 * 365.25, "year"],
    ];
    var value = s / 60, unit = "minute";
    for (var i = 0; i < units.length; i++) {
      if (s >= units[i][0]) { value = s / units[i][0]; unit = units[i][1]; }
    }
    value = Math.floor(value);
    return value + " " + unit + (value === 1 ? "" : "s") + " ago";
  }
  function buildThreadReplyForm(reply) {
    var id = "comment-" + reply.id + "-reply-form";
    var wrap = document.createElement("div");
    wrap.id = id;
    wrap.setAttribute("data-reply-form", "");
    wrap.setAttribute("data-reply-kind", "comment");
    wrap.setAttribute("data-parent-id", String(reply.id));
    wrap.className = "mt-4 hidden";
    var label = document.createElement("label");
    label.htmlFor = id + "-text";
    label.className = "sr-only";
    label.textContent = "Leave a reply to " + reply.authorName;
    var textarea = document.createElement("textarea");
    textarea.id = id + "-text";
    textarea.rows = 4;
    textarea.placeholder = "Leave a reply...";
    textarea.className =
      "w-full rounded-lg border border-gray-400 px-4 py-3 text-lg leading-relaxed " +
      "focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/40";
    var error = document.createElement("p");
    error.setAttribute("data-reply-error", "");
    error.setAttribute("role", "alert");
    error.className = "mt-2 hidden font-semibold text-[#a11d21]";
    var row = document.createElement("div");
    row.className = "mt-3 flex justify-end";
    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-reply-submit", "");
    button.className =
      "rounded-md bg-[#1f639e] px-10 py-3 text-lg font-semibold text-white " +
      "transition hover:bg-brand-darker";
    button.textContent = "Reply";
    row.appendChild(button);
    wrap.appendChild(label);
    wrap.appendChild(textarea);
    wrap.appendChild(error);
    wrap.appendChild(row);
    return wrap;
  }
  function buildForumComment(reply, nested, first) {
    var article = document.createElement("article");
    article.setAttribute("data-comment", "");
    article.setAttribute("data-comment-id", String(reply.id));
    // Distinct comment card style (see .forum-comment in the CSS):
    // pale-blue top-level comments, warmer indented nested replies —
    // visually separate from the plain opening post.
    article.className = nested
      ? "forum-comment forum-comment--nested"
      : "forum-comment";
    var head = document.createElement("div");
    head.className = "flex flex-wrap items-center gap-x-4 gap-y-2";
    var avImg = document.createElement("img");
    avImg.src = profilePhotoUrl(reply.authorAvatar);
    avImg.alt = reply.authorName || "";
    avImg.className = "h-14 w-14 shrink-0 rounded-full object-cover";
    head.appendChild(avImg);
    var name = document.createElement("p");
    name.className = "text-xl font-bold text-[#35648c] md:text-2xl";
    name.textContent = reply.authorName;
    var when = document.createElement("p");
    when.className = "text-lg text-gray-600";
    when.textContent = relativeLabel(reply.createdAt);
    when.title = new Date(reply.createdAt).toLocaleDateString("en-US", {
      month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
    });
    var report = document.createElement("a");
    report.href = "#";
    report.setAttribute("data-modal-open", "report-abuse");
    report.setAttribute("data-report-abuse", "");
    report.setAttribute("data-report-reply-id", String(reply.id));
    report.className = "ml-auto font-bold text-[#35648c] hover:underline";
    report.textContent = "Report Abuse";
    var chip = document.createElement("span");
    chip.className = "forum-comment-chip";
    chip.textContent = nested ? "Reply" : "Comment";
    head.appendChild(name);
    head.appendChild(chip);
    head.appendChild(when);
    head.appendChild(report);
    var body = document.createElement("div");
    body.className = "mt-4 space-y-6 text-lg leading-relaxed";
    String(reply.body || "").split(/\n\s*\n/).forEach(function (para) {
      var p = document.createElement("p");
      p.textContent = para.trim();
      body.appendChild(p);
    });
    var form = buildThreadReplyForm(reply);
    var linkRow = document.createElement("p");
    linkRow.className = "mt-3";
    var link = document.createElement("a");
    link.href = "#";
    link.setAttribute("data-reply-toggle", form.id);
    link.setAttribute("aria-expanded", "false");
    link.setAttribute("aria-controls", form.id);
    link.className = "dashed-link font-bold";
    link.textContent = "Leave a Reply";
    var arrow = document.createElement("span");
    arrow.className = "ml-1 inline-block align-middle text-[#35648c]";
    arrow.setAttribute("aria-hidden", "true");
    arrow.innerHTML =
      '<svg viewBox="0 0 12 8" fill="currentColor" class="h-2 w-3"><path d="M0 0h12L6 8Z"/></svg>';
    linkRow.appendChild(link);
    linkRow.appendChild(arrow);
    var replies = document.createElement("div");
    replies.setAttribute("data-replies", "");
    replies.className = "mt-2";
    article.appendChild(head);
    article.appendChild(body);
    article.appendChild(linkRow);
    article.appendChild(form);
    article.appendChild(replies);
    return article;
  }
  function renderForumComments(replies) {
    var list = document.getElementById("comments-list");
    if (!list) return;
    list.innerHTML = "";
    var byId = {};
    replies.forEach(function (r) { byId[r.id] = r; });
    var articles = {};
    var firstTop = true;
    replies.forEach(function (r) {
      var nested = !!(r.parentId && byId[r.parentId]);
      var article = buildForumComment(r, nested, !nested && firstTop);
      if (!nested) firstTop = false;
      articles[r.id] = article;
    });
    replies.forEach(function (r) {
      var parent = r.parentId ? articles[r.parentId] : null;
      var container = parent ? $("[data-replies]", parent) : list;
      (container || list).appendChild(articles[r.id]);
    });
  }
  function hydrateForumThread(detail) {
    var t = detail.thread;
    forumThreadId = t.id;
    forumThreadState = t;
    document.title = t.title + " — TownHall Forums";
    var crumbCat = $("[data-breadcrumb-category]");
    if (crumbCat) {
      crumbCat.textContent = t.categoryName;
      crumbCat.href = "/forum.html";
    }
    var crumbTitle = $("[data-breadcrumb-title]");
    if (crumbTitle) crumbTitle.textContent = t.title;
    var author = $("[data-thread-author]");
    if (author) {
      author.textContent = t.authorName;
      if (author.parentNode) {
        var existing = author.parentNode.querySelector("img[data-thread-avatar]");
        if (existing) setPhotoSrc(existing, profilePhotoUrl(t.authorAvatar));
        else {
          var av = document.createElement("img");
          av.src = profilePhotoUrl(t.authorAvatar); av.alt = t.authorName || "";
          av.setAttribute("data-thread-avatar", "");
          av.className = "h-14 w-14 shrink-0 rounded-full object-cover";
          var svg = author.parentNode.querySelector("svg");
          if (svg) svg.replaceWith(av); else author.parentNode.insertBefore(av, author);
        }
      }
    }
    var title = $("[data-thread-title]");
    if (title) title.textContent = t.title;
    var date = $("[data-thread-date]");
    if (date) {
      var exact = new Date(t.createdAt).toLocaleDateString("en-US", {
        month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
      });
      date.textContent = relativeLabel(t.createdAt) + " \u00B7 " + exact;
      date.title = exact;
      date.setAttribute("data-posted-at", t.createdAt);
    }
    var body = $("[data-thread-body]");
    if (body) {
      if (window.TownHallBlogHtml) {
        /* Rich TinyMCE body: allowlist-sanitized HTML; legacy plain
           text is escaped into paragraphs by toHtml(). */
        body.innerHTML = window.TownHallBlogHtml.toHtml(t.body || "");
      } else {
        body.innerHTML = "";
        String(t.body || "").split(/\n\s*\n/).forEach(function (para) {
          var p = document.createElement("p");
          p.textContent = para.trim();
          body.appendChild(p);
        });
      }
    }
    renderForumComments(detail.replies || []);
    if (t.locked) {
      threadStatus("This thread is locked by a moderator and takes no new replies.");
      $$("[data-reply-toggle], [data-reply-submit], #bottom-reply-submit").forEach(function (el) {
        el.setAttribute("aria-disabled", "true");
        el.classList.add("pointer-events-none", "opacity-50");
        if ("disabled" in el) el.disabled = true;
      });
      var bottomText = document.getElementById("bottom-reply-text");
      if (bottomText) bottomText.disabled = true;
    } else if (t.pinned) {
      threadStatus("Pinned by a moderator.");
    }
    paintThreadStars(t.rating && t.rating.myRating ? t.rating.myRating : 0);
    paintRatingStatus();
    paintHelpful();
    paintThreadCounts();
  }
  function loadForumThread() {
    var id = params.get("id");
    var category = params.get("category");
    var url = id
      ? bp("/api/forum/threads/") + encodeURIComponent(id)
      : bp("/api/forum/threads/latest") +
        (category ? "?category=" + encodeURIComponent(category) : "");
    return api(url)
      .then(hydrateForumThread)
      .catch(function (err) {
        threadStatus((err && err.message) || "This thread could not be loaded.");
      });
  }
  function rateForumThread(value) {
    if (!forumThreadId) return;
    api(bp("/api/forum/threads/") + forumThreadId + "/rating", {
      method: "POST", body: { value: value },
    }).then(function (r) {
      if (forumThreadState) forumThreadState.rating = r.rating;
      paintThreadStars(value);
      paintRatingStatus();
    }).catch(function (err) { fail(err, "Could not save your rating."); });
  }
  function toggleForumHelpful() {
    if (!forumThreadId || !forumThreadState) return;
    api(bp("/api/forum/threads/") + forumThreadId + "/helpful", {
      method: "POST", body: { helpful: !forumThreadState.myHelpful },
    }).then(function (r) {
      forumThreadState.helpfulCount = r.helpfulCount;
      forumThreadState.myHelpful = r.myHelpful;
      paintHelpful();
    }).catch(function (err) { fail(err, "Could not save your vote."); });
  }
  function appendForumComment(reply, parentId) {
    var list = document.getElementById("comments-list");
    if (!list) return;
    if (parentId) {
      var parent = $('[data-comment-id="' + parentId + '"]');
      var container = parent ? $("[data-replies]", parent) : null;
      if (container) {
        container.appendChild(buildForumComment(reply, true, false));
        return;
      }
    }
    var first = !list.querySelector("[data-comment]");
    list.appendChild(buildForumComment(reply, false, first));
  }
  function postForumReply(text, parentId, done) {
    api(bp("/api/forum/threads/") + forumThreadId + "/replies", {
      method: "POST",
      body: parentId ? { body: text, parentId: parentId } : { body: text },
    }).then(function (r) {
      appendForumComment(r.reply, parentId);
      if (forumThreadState) forumThreadState.commentCount = r.commentCount;
      paintThreadCounts();
      setCommentsOpen(true);
      threadStatus(parentId ? "Your reply was posted." : "Your reply was posted to the thread.");
      if (done) done(true);
    }).catch(function (err) {
      fail(err, "Could not post your reply.");
      if (done) done(false);
    });
  }
  function submitThreadReplyForm(form) {
    if (!requireAuth() || !forumThreadId) return;
    var field = form.querySelector("textarea");
    var error = form.querySelector("[data-reply-error]");
    var value = field ? field.value.trim() : "";
    if (!value) {
      if (error) {
        error.textContent = "Please write a reply before posting.";
        error.classList.remove("hidden");
      }
      if (field) field.focus();
      return;
    }
    if (error) error.classList.add("hidden");
    var parentId = form.getAttribute("data-parent-id");
    postForumReply(value, parentId ? Number(parentId) : null, function (ok) {
      if (!ok) return;
      field.value = "";
      form.classList.add("hidden");
      var owner = document.querySelector('[data-reply-toggle="' + form.id + '"]');
      if (owner) owner.setAttribute("aria-expanded", "false");
    });
  }
  function submitBottomReply() {
    if (!requireAuth() || !forumThreadId) return;
    var field = document.getElementById("bottom-reply-text");
    var error = document.getElementById("bottom-reply-error");
    var value = field ? field.value.trim() : "";
    if (!value) {
      if (error) {
        error.textContent = "Please write a reply before posting.";
        error.classList.remove("hidden");
      }
      if (field) field.focus();
      return;
    }
    if (error) error.classList.add("hidden");
    postForumReply(value, null, function (ok) {
      if (ok) field.value = "";
    });
  }
  function submitForumReport(panel) {
    if (!requireAuth() || !forumThreadId) return;
    var field = panel ? panel.querySelector("#report-abuse-text") : null;
    var error = panel ? panel.querySelector("[data-report-error]") : null;
    var value = field ? field.value.trim() : "";
    if (!value) {
      if (error) {
        error.textContent = "Please describe the abuse before submitting.";
        error.classList.remove("hidden");
      }
      if (field) field.focus();
      return;
    }
    if (error) error.classList.add("hidden");
    var body = { reason: value };
    if (forumReportReplyId) body.replyId = forumReportReplyId;
    api(bp("/api/forum/threads/") + forumThreadId + "/report", {
      method: "POST", body: body,
    }).then(function (data) {
      if (window.TownhallModals) window.TownhallModals.close();
      threadStatus("Thank you — your report was submitted for review." +
        (data && data.ticketReference
          ? " Your support ticket reference is " + data.ticketReference +
            " and a confirmation has been emailed to you."
          : ""));
    }).catch(function (err) {
      if (err && err.status === 401) return loginRedirect();
      if (error) {
        error.textContent = (err && err.message) || "Could not submit your report.";
        error.classList.remove("hidden");
      }
    });
  }
  function wireForumThreadPage() {
    /* Comments are shown by default (Brian, 2026-12-18): open the
       section on load — matching the template's first paint — so the
       hydrated comments are visible with no click. The toggle still
       collapses/expands from there. */
    setCommentsOpen(true);
    loadForumThread();
    var ratingGroup = document.getElementById("star-rating");
    if (ratingGroup) {
      $$("[data-star]", ratingGroup).forEach(function (star) {
        var value = parseInt(star.getAttribute("data-star"), 10);
        star.addEventListener("mouseenter", function () { paintThreadStars(value); });
        star.addEventListener("focus", function () { paintThreadStars(value); });
        star.addEventListener("keydown", function (e) {
          var next = null;
          if (e.key === "ArrowRight" || e.key === "ArrowDown") next = Math.min(5, value + 1);
          else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = Math.max(1, value - 1);
          else if (e.key === "Home") next = 1;
          else if (e.key === "End") next = 5;
          if (next !== null) {
            e.preventDefault();
            var stars = $$("[data-star]", ratingGroup);
            if (stars[next - 1]) stars[next - 1].focus();
          }
        });
      });
      ratingGroup.addEventListener("mouseleave", function () {
        paintThreadStars(
          forumThreadState && forumThreadState.rating
            ? forumThreadState.rating.myRating || 0 : 0);
      });
      ratingGroup.addEventListener("focusout", function (e) {
        if (!ratingGroup.contains(e.relatedTarget)) {
          paintThreadStars(
            forumThreadState && forumThreadState.rating
              ? forumThreadState.rating.myRating || 0 : 0);
        }
      });
    }
    document.addEventListener("click", function (e) {
      var toggle = e.target.closest("[data-reply-toggle]");
      if (toggle) {
        e.preventDefault();
        var form = document.getElementById(toggle.getAttribute("data-reply-toggle"));
        if (form) {
          var opening = form.classList.contains("hidden");
          form.classList.toggle("hidden", !opening);
          toggle.setAttribute("aria-expanded", opening ? "true" : "false");
          if (opening) {
            var textarea = form.querySelector("textarea");
            if (textarea) textarea.focus();
          }
        }
        return;
      }
      var commentsToggle = e.target.closest("#comments-toggle");
      if (commentsToggle) {
        setCommentsOpen(commentsToggle.getAttribute("aria-expanded") !== "true");
      }
    });
  }

  /* ---------------- petition rows / lists ---------------- */
  function fillPetitionRow(row, p) {
    row.dataset.petitionId = String(p.id);
    row.dataset.petitionStatus = p.status || "";
    if (p.createdAt) row.setAttribute("data-submitted", String(p.createdAt).slice(0, 10));
    var titleLink =
      $(".title a", row) || $("h3 a", row) || $("a.dashed-link", row);
    if (titleLink) titleLink.textContent = p.title || "";
    var href = "/individual-petition-page.html?id=" + encodeURIComponent(p.id);
    $$("a", row).forEach(function (a) {
      // Title link and the "Read Vote" / "Read Full Vote" link both open
      // this petition's individual page.
      if (
        /individual-petition-page/.test(a.getAttribute("href") || "") ||
        a === titleLink ||
        /^\s*read\s+(full\s+)?vote\s*$/i.test(a.textContent || "")
      ) {
        a.href = href;
      }
    });
    // Description: first paragraph that is not the "Read Full Vote" line.
    var desc = $$("p", row).filter(function (el) {
      return !el.querySelector("a");
    })[0];
    if (desc) desc.textContent = p.description || "";
    paintPetitionVote(row, p);
    return row;
  }

  function wirePetitionList() {
    var list = document.getElementById("voting-list");
    if (!list) return;
    var pattern = $(".petition", list);
    if (!pattern) return;
    // Pagination numbers only after the vote list reaches the page
    // size: 10 petitions per page by default, or the activated
    // Marketplace template's petitionsPerPage content setting.
    // makePager hides the nav entirely while the list fits on one
    // page.
    var templatePerPage = TH.template && TH.template.settings
      ? Number(TH.template.settings.petitionsPerPage) : NaN;
    var pageSize = Number.isFinite(templatePerPage) && templatePerPage >= 1
      ? Math.min(50, Math.round(templatePerPage)) : 10;
    var patternClone = pattern.cloneNode(true);
    var state = { category: "all", featured: false, q: "", items: [], seq: 0 };
    var pager = makePager(
      $('.pagination[data-target="#voting-list"]'),
      pageSize,
      function () {
        load(true);
      }
    );
    function render() {
      list.innerHTML = "";
      if (!state.items.length) {
        emptyNote(
          list,
          "No petitions found" +
            (state.q ? ' for "' + state.q + '"' : "") +
            ".",
          "li"
        );
        return;
      }
      state.items.forEach(function (p) {
        list.appendChild(fillPetitionRow(patternClone.cloneNode(true), p));
      });
    }
    // Ordering: index lists petitions by vote count descending (highest
    // first); TownHall lists newest first. Pagination starts on page 1.
    // One server page at a time: category tab / Featured tab / search all
    // go through the API, and the pager total is the DB count for the
    // active filter. keepPage is set only for pager clicks.
    function load(keepPage) {
      if (!keepPage) pager.reset();
      var seq = ++state.seq;
      var qs =
        "?category=" +
        encodeURIComponent(state.category) +
        (state.featured ? "&featured=1" : "") +
        "&q=" +
        encodeURIComponent(state.q) +
        "&sort=" +
        (page === "index.html" ? "top" : "new") +
        "&limit=" +
        pageSize +
        "&offset=" +
        (pager.page - 1) * pageSize;
      return api(bp("/api/petitions") + qs)
        .then(function (r) {
          if (seq !== state.seq) return; // a newer filter/page won
          state.items = r.petitions || [];
          pager.setTotal(
            r.total != null ? r.total : state.items.length,
            true
          );
          // The last item of the last page may have been removed
          // (flagged/closed): step back a page instead of showing empty.
          if (!state.items.length && pager.page > 1) {
            pager.setPage(pager.page - 1);
            return load(true);
          }
          render();
        })
        .catch(function () {
          /* keep template rows if the API is unavailable */
        });
    }
    // Category tabs (site.js still paints the tab + heading; we filter).
    $$(".subnav-link").forEach(function (link) {
      link.addEventListener("click", function () {
        var label = link.textContent.trim();
        if (label === "Featured") {
          state.category = "all";
          state.featured = true;
          load();
          return;
        }
        state.featured = false;
        loadCategories().then(function (cats) {
          var match = cats.filter(function (c) {
            return c.name.toLowerCase() === label.toLowerCase();
          })[0];
          state.category = match ? match.slug : slugify(label);
          load();
        });
      });
    });
    // Search: capture so List.js (bound to the placeholder rows) stays out.
    var search = $("#voting-section input.search");
    if (search) {
      var timer = null;
      ["input", "keyup"].forEach(function (type) {
        search.addEventListener(
          type,
          function (e) {
            e.stopPropagation();
            clearTimeout(timer);
            timer = setTimeout(function () {
              state.q = search.value.trim();
              load();
            }, 300);
          },
          true
        );
      });
    }
    // After a successful Submit Petition, reset filters and reload so the
    // new petition is visible at the top of this listing right away.
    window.__thReloadPetitions = function () {
      state.category = "all";
      state.featured = false;
      state.q = "";
      if (search) search.value = "";
      load().then(function () {
        var section = document.getElementById("voting-section") || list;
        if (section && section.scrollIntoView) {
          section.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    };
    load();
  }

  function wireHowItWorksPetitions() {
    var list = document.getElementById("how-voting-list");
    if (!list) return;
    var pattern = $(".petition", list);
    if (!pattern) return;
    var clone = pattern.cloneNode(true);
    api(bp("/api/petitions?sort=top"))
      .then(function (r) {
        var items = (r.petitions || []).slice(0, 3);
        if (!items.length) return;
        list.innerHTML = "";
        var isPublicWhatIs =
          page === "what-is-townhall.html" ||
          /what-is-townhall/.test(window.location.pathname);
        items.forEach(function (p) {
          var row = fillPetitionRow(clone.cloneNode(true), p);
          // Public (non-sessioned) What is TownHall page: all three
          // petition row headings read "What is TownHall?" there,
          // including the IPv6 and green-energy petitions
          // (Brian 2026-12-19).
          // On How TownHall Works (Brian 2026-12-19): the IPv6
          // petition heading reads "What is TownHall" (no question
          // mark), while the green-energy and free-SSL petition
          // headings read "What is TownHall?"; other rows keep
          // their real petition titles. Civil-theme title variants
          // are matched too.
          var headingOverride = null;
          if (isPublicWhatIs) {
            headingOverride = "What is TownHall?";
          } else if (
            /enable IPv6 for all member sites|extend fiber broadband to every city neighborhood/i.test(
              p.title || ""
            )
          ) {
            headingOverride = "What is TownHall";
          } else if (
            /fund a green-energy upgrade|fund solar panels for City Hall|free SSL/i.test(
              p.title || ""
            )
          ) {
            headingOverride = "What is TownHall?";
          }
          if (headingOverride) {
            var titleLink = $("h3 a", row) || $("a.dashed-link", row);
            if (titleLink) titleLink.textContent = headingOverride;
          }
          list.appendChild(row);
        });
      })
      .catch(function () {});
  }

  /* ---------------- comments (shared by petition / blog / project) ------ */
  var commentTarget = null; // {petitionId} | {blogPostId} | {projectId}
  var commentRenderer = null; // function(comment) appends a rendered unit

  function commentSection() {
    return (
      $('section[aria-labelledby="comments-heading"]') ||
      $('section[aria-label="Comments"]')
    );
  }
  function commentUnits(section) {
    var selectors = [
      ":scope > div.relative.space-y-8 > div",
      ":scope > div.relative > article.petition",
      ":scope > div.mt-8.flex",
    ];
    for (var i = 0; i < selectors.length; i++) {
      var units = $$(selectors[i], section);
      if (units.length) return units;
    }
    return [];
  }
  function wireCommentEmoji(unit) {
    $$(".emoji-btn", unit).forEach(function (btn) {
      delete btn.dataset.emojiWired;
      btn.dataset.emojiWired = "1";
      var menu = btn.parentElement.querySelector(".emoji-menu");
      if (!menu) return;
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        menu.classList.toggle("hidden");
      });
      $$("[data-emoji]", menu).forEach(function (opt) {
        opt.addEventListener("click", function () {
          var face = btn.querySelector(".emoji-face");
          if (face) face.textContent = opt.dataset.emoji;
          var box = btn.closest(".comment-box");
          var target = box ? $("[data-emoji-target]", box) : null;
          if (target) target.value = (target.value || "") + opt.dataset.emoji + " ";
          menu.classList.add("hidden");
        });
      });
    });
  }
  function fillCommentUnit(unit, c) {
    stripIds(unit);
    unit.dataset.commentId = String(c.id);
    unit.dataset.commentStatus = c.status || "APPROVED";
    /* Replies indent under their parent comment. */
    unit.classList.toggle("pl-4", !!c.parentId);
    unit.classList.toggle("md:pl-20", !!c.parentId);
    var author = (c.author && c.author.name) || "Member";
    // Avatar: first round image in the unit.
    var avatar = $("img.rounded-full", unit);
    if (avatar) {
      avatar.alt = author;
      if (c.author && c.author.id) avatar.dataset.authorId = String(c.author.id);
      /* Own comments always show the current profile photo, even
         if this payload was fetched before an upload. */
      var fresh = user && c.author && String(c.author.id) === String(user.id)
        ? (window.__thProfilePhoto || user.avatar) : null;
      setPhotoSrc(avatar,
        profilePhotoUrl(fresh || (c.author && c.author.avatar)));
    }
    // Author name: heading link, author-line link (blog/petition
    // comments draw the name in a <p>, not an <h3>), or heading's
    // first text node (project page).
    var heading = $("h3", unit) ||
      $$("p", unit).filter(function (p) {
        return $("a.dashed-link", p) && !p.closest(".comment-box");
      })[0];
    if (heading) {
      var link = $("a.font-bold, a.dashed-link", heading);
      var nameLink = $$("a", heading).filter(function (a) {
        return a.textContent.indexOf("Subject Expert") === -1;
      })[0];
      /* Subject-expert shield/label are Brian's authored markers;
         do not claim them for other commenters. */
      if (author !== "Brian Modansky") {
        $$("img, a", heading).forEach(function (el) {
          if (el !== nameLink) el.remove();
        });
      }
      if (nameLink) {
        nameLink.textContent = author;
        if (c.author && c.author.id)
          nameLink.href = profileHrefFor(c.author);
      } else {
        var textNode = Array.prototype.slice
          .call(heading.childNodes)
          .filter(function (n) {
            return n.nodeType === 3 && n.textContent.trim();
          })[0];
        if (textNode) textNode.textContent = author + " ";
      }
      void link;
    }
    // Time: <time> or the italic grey span.
    var time =
      $("time", unit) ||
      $$("span", unit).filter(function (s) {
        return /ago|AM|PM|\d{1,2}\/\d{1,2}\//.test(s.textContent) &&
          s.className.indexOf("italic") !== -1;
      })[0];
    if (time) time.textContent = timeAgo(c.createdAt);
    // Body: the leading-relaxed paragraph outside the reply composer.
    var body = $$("p", unit).filter(function (p) {
      return (
        p.className.indexOf("leading-relaxed") !== -1 &&
        !p.closest(".comment-box")
      );
    })[0];
    if (body) body.textContent = c.body || "";
    // Comment votes have no API; start at 0, local toggle only.
    var row = unit.classList.contains("petition")
      ? unit
      : $(".petition", unit);
    if (row) {
      row.dataset.votes = "0";
      row.dataset.userVote = "";
      var count = $(".vote-count", row);
      if (count) count.textContent = "0";
      paintVoteButtons(row, null);
      paintVoteStatus(row, "INCOMPLETE", false);
    }
    /* Own comment held by comment moderation: still shown to its
       author below the composer (Brian, 2026-12-13) with a clear
       pending badge; other members do not see it until approved
       (the API only returns it to its author). */
    var oldBadge = $("[data-comment-pending]", unit);
    if (oldBadge) oldBadge.remove();
    if (c.status && c.status !== "APPROVED") {
      var badge = document.createElement("p");
      badge.dataset.commentPending = "1";
      badge.className =
        "mt-3 inline-block rounded-md bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900";
      badge.textContent =
        "Pending moderation — only you can see this comment until a moderator approves it.";
      var bodyEl = $$("p", unit).filter(function (p) {
        return p.className.indexOf("leading-relaxed") !== -1 &&
          !p.closest(".comment-box");
      })[0];
      if (bodyEl && bodyEl.parentNode) bodyEl.after(badge);
      else unit.appendChild(badge);
    }
    wireCommentEmoji(unit);
    // Reply composer inside the unit posts a reply (parentId).
    var replyBox = $(".comment-box", unit);
    if (replyBox) {
      var ta = $("textarea", replyBox);
      if (ta) ta.dataset.thReplyText = String(c.id);
      $$("a, button", replyBox).forEach(function (el) {
        if (/reply/i.test(el.textContent)) el.dataset.thReply = String(c.id);
      });
    }
    return unit;
  }
  function wireComments(comments, target) {
    commentTarget = target;
    var section = commentSection();
    if (!section) return;
    var units = commentUnits(section);
    if (!units.length) return;
    var pattern = units[0].cloneNode(true);
    var container = units[0].parentNode;
    var pageSize = Math.max(1, units.length);
    // Blog post page: "Comments per page" dropdown (5/10/20/50),
    // persisted in localStorage; changing it re-paginates immediately
    // from page 1 with the new server page size.
    var perPageSelect = null;
    if (target && target.blogPostId) {
      perPageSelect = $("[data-blog-comments-per-page]", section);
      var savedPerPage = 0;
      try {
        savedPerPage = Number(
          window.localStorage.getItem("townhall.blogCommentsPerPage")
        );
      } catch (e) {}
      pageSize = [5, 10, 20, 50].indexOf(savedPerPage) !== -1 ? savedPerPage : 5;
      if (perPageSelect) perPageSelect.value = String(pageSize);
    }
    units.forEach(function (u) {
      u.remove();
    });
    // Pager nav (templates draw none for comments) in the template's
    // pagination style, after the comment list. On blog-post the units
    // live directly in the section, so the nav goes at the section end.
    var nav = ensurePagerNav(
      container === section ? section.lastElementChild || container : container,
      "Comment pages"
    );
    var state = { items: [], seq: 0, loaded: false };
    var pager = makePager(nav, pageSize, function () {
      load(true);
    });
    if (perPageSelect) {
      perPageSelect.addEventListener("change", function () {
        var chosen = Number(perPageSelect.value);
        if ([5, 10, 20, 50].indexOf(chosen) === -1) return;
        pageSize = chosen;
        try {
          window.localStorage.setItem(
            "townhall.blogCommentsPerPage",
            String(chosen)
          );
        } catch (e) {}
        pager.setPageSize(chosen);
        load(false);
      });
    }
    function render() {
      $$("[data-comment-id], [data-th-empty-comments]", container).forEach(
        function (el) {
          el.remove();
        }
      );
      // Units go before the pager nav when it shares their container
      // (blog-post), otherwise appended to the list container.
      function place(el) {
        if (nav && nav.parentNode === container) container.insertBefore(el, nav);
        else container.appendChild(el);
      }
      if (!state.items.length) {
        var note = document.createElement(
          container.tagName === "UL" ? "li" : "p"
        );
        note.className = "mt-8 text-lg text-gray-600";
        note.textContent = "No comments yet. Be the first to share your thoughts.";
        note.dataset.thEmptyComments = "1";
        place(note);
        return;
      }
      state.items.forEach(function (c) {
        place(fillCommentUnit(pattern.cloneNode(true), c));
      });
    }
    function targetQs() {
      return Object.keys(target)
        .map(function (k) {
          return encodeURIComponent(k) + "=" + encodeURIComponent(target[k]);
        })
        .join("&");
    }
    // Server-paged from /api/comments (pinned first, then oldest first);
    // the detail payload's comments are only a fallback if that fails.
    function load(keepPage) {
      if (!keepPage) pager.reset();
      var seq = ++state.seq;
      return api(
        bp("/api/comments?") +
          targetQs() +
          "&limit=" +
          pageSize +
          "&offset=" +
          (pager.page - 1) * pageSize
      )
        .then(function (r) {
          if (seq !== state.seq) return;
          state.loaded = true;
          state.items = r.comments || [];
          pager.setTotal(r.total != null ? r.total : state.items.length, true);
          if (!state.items.length && pager.page > 1) {
            pager.setPage(pager.page - 1);
            return load(true);
          }
          render();
        })
        .catch(function () {
          if (state.loaded) return;
          state.items = (comments || []).slice(0, pageSize);
          pager.setTotal((comments || []).length, true);
          render();
        });
    }
    // After posting, jump to the last page so the new comment is visible.
    commentRenderer = function () {
      return api(bp("/api/comments?") + targetQs() + "&limit=1&offset=0")
        .then(function (r) {
          var total = r.total || 0;
          pager.setTotal(total, true);
          pager.setPage(pager.totalPages);
          return load(true).then(function () {
            var unitsNow = $$("[data-comment-id]", container);
            return unitsNow[unitsNow.length - 1] || null;
          });
        })
        .catch(function () {
          return null;
        });
    };
    load();
    // Composer submit button ("Comment" / "✎ Comment").
    var composerBox = $$(".comment-box", section).filter(function (box) {
      return !box.closest("[data-comment-id]");
    })[0];
    if (composerBox) {
      $$("button, a", composerBox).forEach(function (el) {
        if (/comment/i.test(el.textContent)) el.dataset.thComment = "1";
      });
    }
  }
  function postComment(body, parentId, textarea) {
    if (!requireAuth()) return;
    if (!body) {
      toast("Please write a comment first.", true);
      if (textarea) textarea.focus();
      return;
    }
    if (!commentTarget) return;
    var payload = { body: body };
    Object.keys(commentTarget).forEach(function (k) {
      payload[k] = commentTarget[k];
    });
    if (parentId) payload.parentId = Number(parentId);
    api(bp("/api/comments"), { method: "POST", body: payload })
      .then(function (r) {
        if (textarea) textarea.value = "";
        /* Moderation may hold the comment as PENDING: it is still
           shown to its author below the composer with its content
           and voting options (badge in fillCommentUnit), and the
           comments API returns it to its author on reload. */
        if (r.comment && r.comment.status && r.comment.status !== "APPROVED") {
          toast("Comment posted — pending moderation, only you can see it for now.");
        } else {
          toast("Comment posted.");
        }
        if (commentRenderer && r.comment) {
          var rendered = commentRenderer(r.comment);
          if (rendered && rendered.then) {
            rendered.then(function (unit) {
              if (unit) unit.scrollIntoView({ behavior: "smooth", block: "center" });
            });
          } else if (rendered) {
            rendered.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }
      })
      .catch(function (err) {
        fail(err, "Could not post your comment.");
      });
  }

  /* ---------------- individual petition ---------------- */
  function wirePetitionDetail() {
    var id = params.get("id");
    var load = id
      ? Promise.resolve(id)
      : api(bp("/api/petitions?sort=top")).then(function (r) {
          return r.petitions && r.petitions[0] && r.petitions[0].id;
        });
    load
      .then(function (pid) {
        if (!pid) return null;
        return api(bp("/api/petitions/") + encodeURIComponent(pid));
      })
      .then(function (r) {
        if (!r || !r.petition) {
          revealAuthorCardFallback(
            $('section[aria-labelledby="petition-author-heading"]')
          );
          return;
        }
        var p = r.petition;
        document.title = p.title + " — TownHall";
        var row = $("main .petition");
        if (row) {
          row.dataset.petitionId = String(p.id);
          row.dataset.petitionStatus = p.status || "";
          var titleLink = $("h2 a", row);
          if (titleLink) {
            titleLink.textContent = p.title;
            titleLink.href = "/individual-petition-page.html?id=" + p.id;
          }
          var meta = $$("p", row).filter(function (el) {
            return el.textContent.indexOf("Author:") !== -1;
          })[0];
          if (meta) {
            meta.innerHTML =
              '<span class="font-bold text-brand">Author:</span> ' +
              '<a href="' +
              esc(p.author ? profileHrefFor(p.author) : "#") +
              '" class="text-brand hover:underline">' +
              esc(p.author ? p.author.name : "Member") +
              '</a> <span class="mx-2 text-gray-400">|</span> ' +
              '<span class="font-bold text-brand">Published:</span> ' +
              esc(fmtDateTime(p.createdAt)) +
              (p.category
                ? ' <span class="mx-2 text-gray-400">|</span> ' +
                  '<span class="font-bold text-brand">Category:</span> ' +
                  esc(p.category.name)
                : "") +
              (p.deadline
                ? ' <span class="mx-2 text-gray-400">|</span> ' +
                  '<span class="font-bold text-brand">Voting closes:</span> ' +
                  esc(fmtDate(p.deadline))
                : "");
          }
          paintPetitionVote(row, p);
        }
        // Petition body: the text column after the header row.
        var bodyCol = $$("main div").filter(function (d) {
          return (
            d.className.indexOf("md:pl-[200px]") !== -1 &&
            d.className.indexOf("leading-relaxed") !== -1
          );
        })[0];
        if (bodyCol) renderParagraphs(bodyCol, p.description, "mt-8 first:mt-0");
        // Author card: this petition author's actual image, about
        // text and socials (hidden until hydrated; see helper).
        hydrateAuthorCard(
          $('section[aria-labelledby="petition-author-heading"]'),
          p.author,
          [p.title, p.description, p.category && p.category.name]
            .filter(Boolean).join(" ")
        );
        wireComments(r.comments || [], { petitionId: p.id });
        hydrateBlogSidebars();
      })
      .catch(function () {
        revealAuthorCardFallback(
          $('section[aria-labelledby="petition-author-heading"]')
        );
      });
  }

  /* ---------------- blog ---------------- */
  var blogCache = null;
  function loadBlog() {
    if (blogCache) return Promise.resolve(blogCache);
    return api(bp("/api/blog"))
      .then(function (r) {
        blogCache = r.posts || [];
        return blogCache;
      })
      .catch(function () {
        blogCache = [];
        return blogCache;
      });
  }
  function postHref(post) {
    return "/blog-post.html?slug=" + encodeURIComponent(post.slug);
  }
  function fillBlogCard(card, post) {
    $$("a", card).forEach(function (a) {
      a.href = postHref(post);
    });
    var img = $("img", card);
    if (img && post.image) {
      img.src = post.image;
      img.alt = post.title;
    }
    var title = $(".title a", card) || $("h3 a", card);
    if (title) title.textContent = post.title;
    var meta = $$("p", card).filter(function (p) {
      return p.textContent.indexOf("Published:") !== -1;
    })[0];
    if (meta) {
      meta.innerHTML =
        "Published: " +
        esc(fmtDateTime(post.publishedAt || post.createdAt)) +
        ' <span class="mx-2 font-normal text-gray-400">|</span> Views: ' +
        esc(post.views != null ? post.views : 0) +
        (post.author
          ? '<span class="block">Author: ' + esc(post.author.name) + "</span>"
          : "");
    }
    var excerpt = $$("p", card).filter(function (p) {
      return (
        p.className.indexOf("leading-relaxed") !== -1 && !p.querySelector("a")
      );
    })[0];
    if (excerpt) excerpt.textContent = post.excerpt || "";
    return card;
  }
  function hydrateBlogSidebars(excludeSlug) {
    var sidebar = document.getElementById("sidebar-articles");
    var related = $('section[aria-labelledby="related-posts-heading"]');
    if (!sidebar && !related) return;
    loadBlog().then(function (posts) {
      var usable = posts.filter(function (p) {
        return p.slug !== excludeSlug;
      });
      if (!usable.length) return;
      if (sidebar) {
        var items = $$("li, article", sidebar);
        if (items.length) {
          // Featured and Recent render through the exact same item
          // markup (layout, h-16 w-24 featured image, links) — only
          // the post set differs (Brian, 2026-12-13).
          var byNewest = usable.slice().sort(function (a, b) {
            return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt);
          });
          var state = sidebar._blogTabState || (sidebar._blogTabState = { tab: "Featured" });
          state.pattern = state.pattern || items[0].cloneNode(true);
          state.count = state.count || items.length;
          state.featured = byNewest.filter(function (x) { return x.featured; });
          state.recent = byNewest;
          state.render = function (tab) {
            state.tab = tab;
            var posts = (tab === "Recent" ? state.recent : state.featured).slice(0, state.count);
            if (!posts.length) posts = state.recent.slice(0, state.count);
            sidebar.innerHTML = "";
            posts.forEach(function (post, i) {
              var li = state.pattern.cloneNode(true);
              if (i === posts.length - 1) {
                li.className = li.className.replace(/border-b border-dashed border-brand-light\s*/, "");
                if (li.tagName === "ARTICLE" && li.className.indexOf("last:pb-0") === -1)
                  li.className += " last:pb-0";
              }
              $$("a", li).forEach(function (a) { a.href = postHref(post); });
              var img = $("img", li);
              if (img && post.image) {
                img.src = post.image; img.alt = post.title;
                img.className = img.className.replace(/\bh-\d+\b/, "h-16").replace(/\bw-\d+\b/, "w-24");
                if (img.className.indexOf("object-cover") === -1) img.className += " object-cover";
              }
              var t = $("h3 a", li) || $("a.dashed-link", li) || $$("a", li)[1];
              if (t) t.textContent = post.title;
              sidebar.appendChild(li);
            });
            sidebar.dataset.activeTab = tab;
          };
          if (!state.bound) {
            state.bound = true;
            sidebar.addEventListener("blog-posts-tab", function (e) {
              state.render(e.detail && e.detail.tab === "Recent" ? "Recent" : "Featured");
            });
          }
          state.render(state.tab);
        }
      }
      if (related) {
        var cards = $$("article", related);
        if (cards.length) {
          var cardPattern = cards[0].cloneNode(true);
          var grid = cards[0].parentNode;
          grid.innerHTML = "";
          usable.slice(0, cards.length).forEach(function (post) {
            var card = cardPattern.cloneNode(true);
            $$("a", card).forEach(function (a) {
              a.href = postHref(post);
            });
            var img = $("img", card);
            if (img && post.image) {
              img.src = post.image;
              img.alt = post.title;
            }
            var t = $("h3 a", card);
            if (t) t.textContent = post.title;
            var ex = $$("p", card)[0];
            if (ex) ex.textContent = post.excerpt || "";
            grid.appendChild(card);
          });
        }
      }
    });
  }
  /* Featured blog slider (index + blog hero): exactly the featured +
   * published posts from the API — unfeatured/draft posts never appear,
   * and posts are never repeated to fill the template's slide count.
   * Slides/dots/thumbs are rebuilt from the template's own patterns at
   * whatever count the DB returns, so this script owns the controls
   * (site.js bound its handlers to the original placeholder slides at
   * DOMContentLoaded; cloned controls carry none of those handlers).
   * Auto-rotate/pause behaviour mirrors site.js. */
  var featuredCache = null;
  var featuredPromise = null;
  function loadFeatured() {
    if (featuredCache) return Promise.resolve(featuredCache);
    if (featuredPromise) return featuredPromise;
    featuredPromise = api(bp("/api/blog?featured=1&limit=50&offset=0"))
      .then(function (r) {
        featuredCache = (r.posts || [])
          .filter(function (p) {
            // Brian (2026-12-13): the "test" slide/thumbnail must not show.
            return p.featured && !/^\s*test\b/i.test(p.title || "");
          })
          // Most recent first (Brian, 2026-12-13).
          .sort(function (a, b) {
            return (
              new Date(b.publishedAt || b.createdAt) -
              new Date(a.publishedAt || a.createdAt)
            );
          });
        // Remove duplicated thumbnail images (Brian, 2026-12-13):
        // one slide/thumbnail per post and per image. Dedupe runs
        // before the caps so duplicates never eat a slide slot.
        var seenSlug = {}, seenImage = {}, seenTitle = {};
        featuredCache = featuredCache.filter(function (p) {
          var titleKey = (p.title || "").trim().toLowerCase();
          if (p.slug && seenSlug[p.slug]) return false;
          if (p.image && seenImage[p.image]) return false;
          if (titleKey && seenTitle[titleKey]) return false;
          if (p.slug) seenSlug[p.slug] = 1;
          if (p.image) seenImage[p.image] = 1;
          if (titleKey) seenTitle[titleKey] = 1;
          return true;
        });
        // Featured cap 14 (home + blog page sliders); only actual
        // featured posts become slides — no empty slides.
        featuredCache = featuredCache.slice(0, 14);
        return featuredCache;
      })
      .catch(function () {
        featuredCache = [];
        return featuredCache;
      });
    return featuredPromise;
  }
  function fillSlide(slide, post) {
    $$("a", slide).forEach(function (a) {
      a.href = postHref(post);
      if (a.getAttribute("aria-label"))
        a.setAttribute("aria-label", "Read blog post: " + post.title);
    });
    var heading = $("h1 a, h2, h3 a", slide);
    if (heading) heading.textContent = post.title;
    var sub = $("h3 a", slide);
    if (sub && sub !== heading) sub.textContent = post.title;
    var img = $("img", slide);
    if (img && post.image) {
      img.src = post.image;
      img.alt = post.title;
    }
    var excerpt = $$("p", slide).filter(function (p) {
      return p.className.indexOf("leading-relaxed") !== -1;
    })[0];
    if (excerpt && post.excerpt) excerpt.textContent = post.excerpt;
    var posted = $$("p", slide).filter(function (p) {
      return p.textContent.indexOf("Posted:") !== -1;
    })[0];
    if (posted)
      posted.innerHTML =
        '<span class="font-semibold">Posted:</span> ' +
        esc(fmtDate(post.publishedAt || post.createdAt));
    // Blog featured slider meta: date/author must be this post's,
    // not the cloned template slide's. No text overlays the featured
    // image (Brian, 2026-12-18); author + publish date sit under the
    // slide title below the image.
    var meta = $$("p", slide).filter(function (p) {
      return p.textContent.indexOf("Published:") !== -1;
    })[0];
    if (meta && meta.hasAttribute("data-blog-slide-meta")) {
      meta.innerHTML =
        '<span class="text-brand">Author:</span> ' +
        esc(post.author ? post.author.name : "") +
        ' <span class="mx-2 font-normal text-gray-400">|</span> ' +
        '<span class="text-brand">Published:</span> ' +
        esc(fmtDateTime(post.publishedAt || post.createdAt));
    } else if (meta) {
      meta.innerHTML =
        '<span class="font-semibold">Published:</span> ' +
        esc(fmtDateTime(post.publishedAt || post.createdAt)) +
        ' <span class="mx-2 font-normal text-gray-300">|</span> ' +
        '<span class="font-semibold">Comments:</span> ' +
        esc(post.comments != null ? post.comments : 0) +
        (post.author
          ? '<span class="block"><span class="font-semibold">Author:</span> ' +
            esc(post.author.name) +
            "</span>"
          : "");
    }
    return slide;
  }
  function rebuildSlider(slider, posts) {
    // No duplicate slides/thumbnails in the DOM (Brian, 2026-12-13):
    // one slide + one thumbnail per post/image/title, rebuilt in
    // place (existing slides/dots/thumbs are removed, never appended
    // alongside), so re-running this cannot stack clones.
    var seenKey = {};
    posts = (posts || []).filter(function (post) {
      var keys = [post.slug, post.image, (post.title || "").trim().toLowerCase()]
        .filter(Boolean);
      if (keys.some(function (k) { return seenKey[k]; })) return false;
      keys.forEach(function (k) { seenKey[k] = 1; });
      return true;
    });
    // Slider maximum 14 slides/thumbnails (Brian, 2026-12-13),
    // most-recent-first. Only actual featured posts become slides:
    // with 7 featured there are exactly 7 slides/thumbnails and no
    // empty slides past 7. Home thumbnail strip shows max 7 at once
    // and slides to reveal extras (below).
    posts = posts.slice(0, 14);
    var track = $(".slider-track", slider);
    var slides = $$(".slider-slide", slider);
    if (!track || !slides.length) return;
    if (!posts.length) {
      // No featured posts: show nothing rather than the template's
      // placeholder (unfeatured) slides.
      slider.style.display = "none";
      return;
    }
    slider.style.display = "";
    var slidePattern = slides[0].cloneNode(true);
    track.innerHTML = "";
    track.style.transform = "";
    posts.forEach(function (post) {
      track.appendChild(fillSlide(slidePattern.cloneNode(true), post));
    });
    // Dots + thumbnails, regenerated at the featured count. Blog
    // slider (no thumbnail strip of its own) keeps small circle
    // indicators only (Brian, 2026-12-18) — no thumbnail conversion.
    var isBlogSlider = !$$(".hero-thumb", slider).length;
    var targets = [];
    [[".slider-dot", "Slide "], [".hero-thumb", "Show slide "]].forEach(
      function (spec) {
        var existing = $$(spec[0], slider);
        if (!existing.length) return;
        var pattern = existing[0].cloneNode(true);
        var parent = existing[0].parentNode;
        existing.forEach(function (el) {
          el.remove();
        });
        posts.forEach(function (post, i) {
          var t = pattern.cloneNode(true);
          t.dataset.slideTo = String(i);
          t.setAttribute(
            "aria-label",
            spec[0] === ".hero-thumb"
              ? "Show slide " + (i + 1) + ": " + post.title
              : "Slide " + (i + 1) + (isBlogSlider ? ": " + post.title : "")
          );
          var title = $(".thumb-title", t);
          if (title) title.textContent = post.title;
          var img = $("img", t);
          if (img && post.image) img.src = post.image;
          parent.appendChild(t);
          targets.push(t);
        });
      }
    );
    /* Thumbnail strip (Brian, 2026-12-13): at most 7 thumbnails show
     * at once (4 below lg). Extra thumbnails live off-canvas in a
     * sliding track that follows the active slide; strip chevrons
     * shift the window manually. */
    const thumbStrip = (() => {
      const thumbs = Array.from(slider.querySelectorAll(".hero-thumb"));
      if (!thumbs.length) return null;
      let trackEl = thumbs[0].parentElement;
      let viewport;
      if (trackEl.classList.contains("thumb-track")) {
        viewport = trackEl.parentElement;
      } else {
        const parent = trackEl;
        viewport = document.createElement("div");
        viewport.className = "thumb-viewport relative overflow-hidden";
        trackEl = document.createElement("div");
        trackEl.className =
          "thumb-track flex items-start gap-4 transition-transform duration-500 ease-in-out";
        parent.className = parent.className
          .replace(/\bgrid\b/g, "")
          .replace(/\bgrid-cols-\d+\b/g, "")
          .replace(/\bsm:grid-cols-\d+\b/g, "")
          .replace(/\blg:grid-cols-\d+\b/g, "");
        parent.style.display = "block";
        thumbs.forEach((t) => trackEl.appendChild(t));
        viewport.appendChild(trackEl);
        parent.appendChild(viewport);
        ["prev", "next"].forEach((dir) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className =
            "thumb-strip-" + dir +
            " absolute top-8 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-2xl leading-none text-white hover:bg-black/80";
          b.style[dir === "prev" ? "left" : "right"] = "2px";
          b.setAttribute(
            "aria-label",
            dir === "prev" ? "Previous thumbnails" : "Next thumbnails"
          );
          b.innerHTML = dir === "prev" ? "&lsaquo;" : "&rsaquo;";
          b.addEventListener("click", () => shift(dir === "prev" ? -1 : 1));
          viewport.appendChild(b);
        });
      }
      let windowStart = 0;
      let currentActive = 0;
      const visibleCount = () => (window.innerWidth >= 1024 ? 7 : 4);
      function layout() {
        const v = visibleCount();
        const list = Array.from(trackEl.querySelectorAll(".hero-thumb"));
        list.forEach((t) => {
          t.style.flex = "0 0 calc((100% - " + (v - 1) * 16 + "px) / " + v + ")";
          t.style.minWidth = "0";
        });
        const showArrows = list.length > v;
        viewport
          .querySelectorAll(".thumb-strip-prev,.thumb-strip-next")
          .forEach((b) => (b.style.display = showArrows ? "" : "none"));
        position(currentActive, true);
      }
      function apply() {
        const list = Array.from(trackEl.querySelectorAll(".hero-thumb"));
        const v = visibleCount();
        windowStart = Math.max(
          0,
          Math.min(windowStart, Math.max(0, list.length - v))
        );
        const step = list.length ? list[0].getBoundingClientRect().width + 16 : 0;
        trackEl.style.transform =
          "translateX(-" + windowStart * step + "px)";
        trackEl.dataset.windowStart = String(windowStart);
        trackEl.dataset.visibleThumbs = String(Math.min(v, list.length));
      }
      function position(activeIndex, keepWindow) {
        currentActive = activeIndex;
        const v = visibleCount();
        if (!keepWindow) {
          if (activeIndex < windowStart) windowStart = activeIndex;
          if (activeIndex >= windowStart + v)
            windowStart = activeIndex - v + 1;
        }
        apply();
      }
      function shift(delta) {
        windowStart += delta;
        apply();
      }
      window.addEventListener("resize", layout);
      layout();
      return { position, layout };
    })();
    // Arrows: clones strip site.js's handlers (bound to the old slides).
    ["prev", "next"].forEach(function (dir) {
      var btn = $("[data-slider-" + dir + "]", slider);
      if (!btn) return;
      var clone = btn.cloneNode(true);
      btn.parentNode.replaceChild(clone, btn);
      clone.style.display = posts.length > 1 ? "" : "none";
      clone.addEventListener("click", function () {
        goTo(active + (dir === "next" ? 1 : -1));
        resetAuto();
      });
    });
    var slideEls = $$(".slider-slide", slider);
    var active = 0;
    var autoTimer = null;
    function goTo(index) {
      var total = posts.length;
      var next = ((index % total) + total) % total;
      if (next !== active) {
        slideEls.forEach(function (sl) {
          sl.classList.remove("slide-exit");
        });
        if (slideEls[active]) slideEls[active].classList.add("slide-exit");
      }
      active = next;
      track.style.transform = "translateX(-" + active * 100 + "%)";
      if (thumbStrip) thumbStrip.position(active);
      targets.forEach(function (t) {
        var isActive = Number(t.dataset.slideTo) === active;
        t.setAttribute("aria-current", isActive ? "true" : "false");
        var frame = $(".thumb-frame", t);
        if (frame) {
          frame.classList.toggle("border-brand", isActive);
          frame.classList.toggle("border-white", !isActive && !$(".thumb-title[data-dark-title]", t));
          frame.classList.toggle("border-gray-300", !isActive && !!$(".thumb-title[data-dark-title]", t));
          frame.classList.toggle("group-hover:border-brand", !isActive);
        }
        var title = $(".thumb-title", t);
        if (title) {
          title.classList.toggle("font-semibold", isActive);
          if (title.dataset.darkTitle) {
            title.classList.toggle("text-gray-900", isActive);
            title.classList.toggle("text-gray-600", !isActive);
          } else {
            title.classList.toggle("text-white", isActive);
            title.classList.toggle("text-white/90", !isActive);
          }
        }
        if (t.classList.contains("slider-dot")) {
          t.classList.toggle("bg-brand", isActive);
          t.classList.toggle("bg-gray-300", !isActive);
          // Blog page: small circle indicators — active dot stays a
          // circle (colour change only), never stretches to a pill.
          t.classList.toggle("w-8", isActive && !isBlogSlider);
          t.classList.toggle("w-3", !isActive || isBlogSlider);
          t.classList.toggle("h-3", true);
          t.classList.toggle("rounded-full", true);
        }
      });
    }
    targets.forEach(function (t) {
      t.addEventListener("click", function () {
        goTo(Number(t.dataset.slideTo));
        resetAuto();
      });
    });
    function startAuto() {
      if (posts.length < 2 || autoTimer !== null) return;
      autoTimer = window.setInterval(function () {
        goTo(active + 1);
      }, 5000);
    }
    function stopAuto() {
      if (autoTimer !== null) {
        window.clearInterval(autoTimer);
        autoTimer = null;
      }
    }
    function resetAuto() {
      stopAuto();
      startAuto();
    }
    slider.addEventListener("touchstart", stopAuto, { passive: true });
    slider.addEventListener("touchend", function () {
      window.setTimeout(startAuto, 3000);
    }, { passive: true });
    slider.addEventListener("mouseenter", stopAuto);
    slider.addEventListener("mouseleave", startAuto);
    slider.addEventListener("focusin", stopAuto);
    slider.addEventListener("focusout", function (e) {
      if (!slider.contains(e.relatedTarget)) startAuto();
    });
    goTo(0);
    startAuto();
  }
  function updateBlogSlides() {
    var sliders = $$("[data-slider][data-autorotate]");
    if (!sliders.length) return;
    loadFeatured().then(function (posts) {
      sliders.forEach(function (slider) {
        rebuildSlider(slider, posts);
      });
    });
  }
  function wireBlogList() {
    updateBlogSlides();
    hydrateBlogSidebars();
    var list = document.getElementById("blog-posts");
    if (!list) return;
    var cards = $$("article", list);
    if (!cards.length) return;
    var pattern = cards[0].cloneNode(true);
    // Default 5 per page; the admin setting (blog_posts_per_page) is
    // adopted from the first API response (limit=setting).
    var pageSize = 5;
    var pageSizeKnown = false;
    var state = { q: "", items: [], seq: 0 };
    var pager = makePager(
      $('.pagination[data-target="#blog-posts"]') ||
        $$(".pagination").filter(function (n) {
          return n.getAttribute("aria-label") === "Blog pages";
        })[0],
      pageSize,
      function () {
        load(true);
      }
    );
    function render() {
      list.innerHTML = "";
      if (!state.items.length) {
        emptyNote(
          list,
          "No blog posts found" +
            (state.q ? ' for "' + state.q + '"' : "") +
            ".",
          "p"
        );
        return;
      }
      state.items.forEach(function (post) {
        list.appendChild(fillBlogCard(pattern.cloneNode(true), post));
      });
    }
    // Server-paged listing; search goes through the API too, and the
    // pager total is the DB count for the active search.
    function load(keepPage) {
      if (!keepPage) pager.reset();
      var seq = ++state.seq;
      return api(
        bp("/api/blog?q=") +
          encodeURIComponent(state.q) +
          "&limit=" +
          (pageSizeKnown ? pageSize : "setting") +
          "&offset=" +
          (pager.page - 1) * pageSize
      )
        .then(function (r) {
          if (seq !== state.seq) return;
          if (r.perPage && r.perPage !== pageSize) {
            pageSize = r.perPage;
            pager.setPageSize(pageSize);
          }
          pageSizeKnown = true;
          state.items = r.posts || [];
          pager.setTotal(r.total != null ? r.total : state.items.length, true);
          if (!state.items.length && pager.page > 1) {
            pager.setPage(pager.page - 1);
            return load(true);
          }
          render();
        })
        .catch(function () {
          /* keep template cards if the API is unavailable */
        });
    }
    load();
    var search = $("#blog-list input.search");
    if (search) {
      var timer = null;
      ["input", "keyup"].forEach(function (type) {
        search.addEventListener(
          type,
          function (e) {
            e.stopPropagation();
            clearTimeout(timer);
            timer = setTimeout(function () {
              state.q = search.value.trim();
              load();
            }, 300);
          },
          true
        );
      });
    }
  }
  function wireBlogPost() {
    // Featured image/title/breadcrumb are authored hidden
    // (data-hydrate-hide, visibility:hidden so layout is preserved)
    // until this post's own image/title are set — otherwise the
    // template placeholder (slide 1) flashes for ~1-2s while the
    // API loads. Reveal once hydrated; safety fallback reveals the
    // authored content if the API never answers.
    var revealed = false;
    function revealPostHeader() {
      if (revealed) return;
      revealed = true;
      $$("[data-hydrate-hide]").forEach(function (el) {
        el.style.visibility = "visible";
      });
    }
    setTimeout(revealPostHeader, 6000);
    var slug = params.get("slug");
    var load = slug
      ? Promise.resolve(slug)
      : loadBlog().then(function (posts) {
          return posts[0] && posts[0].slug;
        });
    load
      .then(function (s) {
        if (!s) return null;
        // Retry once: a transient fetch failure must not leave the
        // template's placeholder featured image on the post page.
        return api(bp("/api/blog/") + encodeURIComponent(s)).catch(function () {
          return api(bp("/api/blog/") + encodeURIComponent(s));
        });
      })
      .then(function (r) {
        if (!r || !r.post) {
          revealPostHeader();
          revealAuthorCardFallback(
            $('section[aria-labelledby="blog-author-heading"]')
          );
          return;
        }
        var post = r.post;
        document.title = post.title + " — TownHall Blog";
        var crumb = $('nav[aria-label="Breadcrumb"] [aria-current="page"]');
        if (crumb) {
          crumb.textContent = post.title;
          crumb.href = "/blog-post.html?slug=" + encodeURIComponent(post.slug);
        }
        var article = $("main article");
        if (article) {
          var h1 = $("h1", article);
          if (h1) h1.textContent = post.title;
          var meta = $$("p", article).filter(function (p) {
            return p.textContent.indexOf("Published:") !== -1;
          })[0];
          if (meta) {
            meta.innerHTML =
              '<span class="text-brand">Published:</span> ' +
              esc(fmtDateTime(post.publishedAt || post.createdAt)) +
              ' <span class="mx-2 font-normal text-gray-400">|</span> ' +
              '<span class="text-brand">Comments:</span> ' +
              esc((r.comments || []).length) +
              (post.author
                ? '<span class="block"><span class="text-brand">Author:</span> ' +
                  esc(post.author.name) +
                  "</span>"
                : "");
          }
          var body = $$("div", article).filter(function (d) {
            return d.className.indexOf("space-y-5") !== -1;
          })[0];
          if (body && post.body) renderBlogBody(body, post.body);
        }
        // Blog post page (Brian, 2026-12-13): no slider thumbnails —
        // only this post's own featured image, the same image as its
        // home hero slide/thumbnail.
        var featuredImg = $("[data-featured-image]");
        if (featuredImg && post.image) {
          featuredImg.src = post.image;
          featuredImg.alt = post.title;
        }
        // Reveal only once the correct image can paint (bounded, so
        // a slow image never leaves the header blank).
        if (featuredImg && featuredImg.decode) {
          Promise.race([
            featuredImg.decode().catch(function () {}),
            new Promise(function (res) { setTimeout(res, 1200); }),
          ]).then(revealPostHeader);
        } else {
          revealPostHeader();
        }
        // Defensive: strip any leftover slider slides/thumbnails.
        $$(
          '[aria-label="Post photos"] .slider-slide:not(:first-child), ' +
            '[aria-label="Post photos"] [data-slide-to], ' +
            '[aria-label="Post photos"] [data-slider-prev], ' +
            '[aria-label="Post photos"] [data-slider-next]'
        ).forEach(function (el) { el.remove(); });
        wireComments(r.comments || [], { blogPostId: post.id });
        hydrateBlogSidebars(post.slug);
        // Blog Post Author card: this post's actual author (image,
        // about text, socials, profile link) — not the template's
        // Brian card. Missing author hides the card (helper).
        hydrateAuthorCard(
          $('section[aria-labelledby="blog-author-heading"]'),
          post.author,
          [post.title, post.category, post.excerpt, post.body]
            .filter(Boolean).join(" ")
        );
      })
      .catch(function () {
        revealPostHeader();
        revealAuthorCardFallback(
          $('section[aria-labelledby="blog-author-heading"]')
        );
      });
  }

  /* ---------------- board meetings ---------------- */
  var meetingsCache = [];
  function wireMeetings() {
    var list = document.getElementById("meetings-list-items");
    if (!list) return;
    var rows = $$(":scope > li", list);
    if (!rows.length) return;
    var completedPattern = rows.filter(function (r) {
      return r.textContent.indexOf("Completed") !== -1;
    })[0];
    var upcomingPattern = rows.filter(function (r) {
      return r.textContent.indexOf("Join Meeting") !== -1;
    })[0];
    var pageSize = rows.length;
    var state = { items: [], dateFilter: null, seq: 0 };
    var pager = makePager(
      $('.pagination[data-target="#meetings-list-items"]') ||
        $$(".pagination").filter(function (n) {
          return /meeting/i.test(n.getAttribute("aria-label") || "");
        })[0],
      pageSize,
      function () {
        load(true);
      }
    );
    function fillRow(row, m) {
      stripIds(row);
      row.dataset.meetingId = String(m.id);
      var d = new Date(m.startsAt);
      row.dataset.meetingDate =
        String(d.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(d.getDate()).padStart(2, "0");
      var dateBox = row.firstElementChild;
      if (dateBox) {
        var spans = $$("span", dateBox);
        if (spans[0])
          spans[0].textContent = d.toLocaleDateString("en-US", {
            month: "short",
          });
        if (spans[1]) spans[1].textContent = String(d.getDate());
        if (spans[2])
          spans[2].textContent = d
            .toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })
            .toLowerCase()
            .replace(/\s/g, "");
      }
      var title = $(".title a", row) || $("h3 a", row);
      if (title) {
        title.textContent = m.title;
        title.removeAttribute("href");
      }
      var desc = $$("p", row)[0];
      if (desc) {
        var bits = [];
        if (m.agenda) bits.push(m.agenda);
        if (m.location) bits.push(m.location);
        bits.push(
          (m.rsvpCount || 0) + " member" + (m.rsvpCount === 1 ? "" : "s") + " going"
        );
        desc.innerHTML =
          '<span class="font-semibold">Discussion:</span><br />' +
          esc(bits.join(" · ")) +
          "<br />Online (Video Call)";
      }
      $$("a", row).forEach(function (a) {
        if (/join meeting|going/i.test(a.textContent)) {
          a.dataset.thRsvp = String(m.id);
          var going = m.myRsvp === "GOING";
          a.textContent = going ? "Going ✓" : "Join Meeting";
          a.setAttribute("aria-pressed", going ? "true" : "false");
        }
        if (/meeting notes|minutes published/i.test(a.textContent)) {
          a.dataset.thMeetingNotes = String(m.id);
          a.textContent = "Minutes Published";
          // Only claim minutes are published when the DB has minutes.
          a.style.display = m.minutes ? "" : "none";
        }
      });
      // Zoom: Launch button beside Join/RSVP when the meeting has a join
      // link (API-created or manual). Opens Zoom in a new tab.
      $$("[data-th-zoom-launch]", row).forEach(function (el) { el.remove(); });
      var joinUrl = m.joinUrl || m.zoomJoinUrl || m.manualZoomJoinUrl;
      if (joinUrl) {
        var launch = document.createElement("a");
        if (/^https:\/\//i.test(joinUrl)) launch.href = joinUrl;
        launch.target = "_blank";
        launch.rel = "noopener noreferrer";
        launch.textContent = "Launch Zoom Meeting";
        launch.dataset.thZoomLaunch = String(m.id);
        var joinBtn = $$("a", row).filter(function (a) {
          return a.dataset.thRsvp;
        })[0];
        launch.className = joinBtn
          ? joinBtn.className
          : "rounded-md bg-[#155282] px-8 py-3 text-xl font-semibold text-white transition hover:bg-brand-darker";
        if (joinBtn && joinBtn.parentNode)
          joinBtn.parentNode.insertBefore(launch, joinBtn.nextSibling);
        else row.appendChild(launch);
      }
      return row;
    }
    function render() {
      list.innerHTML = "";
      var empty = document.getElementById("no-meetings");
      if (empty) empty.classList.toggle("hidden", state.items.length !== 0);
      if (!state.items.length) {
        if (!empty) emptyNote(list, "No meetings found.", "li");
        return;
      }
      state.items.forEach(function (m) {
        var done =
          m.status === "COMPLETED" || new Date(m.startsAt) < new Date();
        var pattern =
          (done ? completedPattern : upcomingPattern) ||
          upcomingPattern ||
          completedPattern;
        list.appendChild(fillRow(pattern.cloneNode(true), m));
      });
    }
    // Server-paged; the date-picker filter goes through the API as
    // ?date=MM-DD so totals/page counts match the filtered set.
    function load(keepPage) {
      if (!keepPage) pager.reset();
      var seq = ++state.seq;
      return api(
        bp("/api/meetings?limit=") +
          pageSize +
          "&offset=" +
          (pager.page - 1) * pageSize +
          (state.dateFilter
            ? "&date=" + encodeURIComponent(state.dateFilter)
            : "")
      )
        .then(function (r) {
          if (seq !== state.seq) return;
          state.items = r.meetings || [];
          // Keep every loaded meeting reachable for the notes modal.
          state.items.forEach(function (m) {
            if (
              !meetingsCache.some(function (x) {
                return x.id === m.id;
              })
            )
              meetingsCache.push(m);
          });
          pager.setTotal(r.total != null ? r.total : state.items.length, true);
          if (!state.items.length && pager.page > 1) {
            pager.setPage(pager.page - 1);
            return load(true);
          }
          render();
        })
        .catch(function () {
          /* keep template rows if the API is unavailable */
        });
    }
    load();
    // Rewire the date picker to the API filter (board-meetings.js
    // captured the placeholder rows). flatpickr may attach after init,
    // so poll briefly for it.
    var input = document.getElementById("meeting-date");
    if (input) {
      var tries = 0;
      var attach = function () {
        if (input._flatpickr) {
          input._flatpickr.set("onChange", function (dates) {
            if (dates && dates[0]) {
              var d = dates[0];
              state.dateFilter =
                String(d.getMonth() + 1).padStart(2, "0") +
                "-" +
                String(d.getDate()).padStart(2, "0");
            } else state.dateFilter = null;
            load();
          });
          input.addEventListener("input", function () {
            if (input.value.trim() === "" && state.dateFilter) {
              state.dateFilter = null;
              load();
            }
          });
        } else if (++tries < 20) {
          setTimeout(attach, 250);
        }
      };
      attach();
    }
    hydrateBlogSidebars();
  }
  function fillMeetingNotesModal(id) {
    var m = meetingsCache.filter(function (x) {
      return String(x.id) === String(id);
    })[0];
    var panel = $("#modal-root .modal-panel");
    if (!m || !panel) return;
    var sub = $$("p", panel)[0];
    if (sub)
      sub.textContent = m.title + " — " + fmtDateTime(m.startsAt);
    var body = $("div.space-y-3", panel);
    if (body) {
      var heading = $("h2", panel);
      if (heading) heading.textContent = "Meeting Minutes";
      renderParagraphs(body, m.minutes || "Minutes have not been published for this meeting yet.", "");
    }
  }

  /* ---------------- roadmap ---------------- */
  function wireRoadmap() {
    var list = document.getElementById("roadmap-list");
    if (!list) return;
    var pattern = $(".petition", list);
    if (!pattern) return;
    var clone = pattern.cloneNode(true);
    var pageSize = $$(".petition", list).length;
    var state = { items: [], seq: 0 };
    var pager = makePager(
      $('.pagination[data-target="#roadmap-list"]'),
      pageSize,
      function () {
        load(true);
      }
    );
    function render() {
      list.innerHTML = "";
      if (!state.items.length) {
        emptyNote(list, "No roadmap items yet.", "li");
        return;
      }
      state.items.forEach(function (item, i) {
        var row = clone.cloneNode(true);
        var rank = row.firstElementChild;
        if (rank) rank.textContent = (item.rank || i + 1) + ".";
        var href = item.projectId
          ? "/project-management-individual-page.html?id=" + item.projectId
          : item.petitionId
            ? "/individual-petition-page.html?id=" + item.petitionId
            : "#";
        var title = $("h3 a", row);
        if (title) {
          title.textContent = item.title;
          title.href = href;
        }
        $$("a", row).forEach(function (a) {
          if (/read full project/i.test(a.textContent)) a.href = href;
        });
        var ps = $$("p", row);
        if (ps[0])
          ps[0].innerHTML =
            '<strong class="text-brand">Objective:</strong> ' +
            esc(item.description || "");
        if (ps[1]) {
          ps[1].innerHTML =
            '<strong class="text-brand">Project Status:</strong> <strong>' +
            esc(prettyStatus(item.status)) +
            "</strong>" +
            (item.timeframe
              ? '<br /><strong class="text-brand">Timeframe:</strong> <strong>' +
                esc(item.timeframe) +
                "</strong>"
              : "");
        }
        var count = $(".vote-count", row);
        if (count)
          count.textContent = String(
            item.petitionTotal != null ? item.petitionTotal : item.votes || 0
          );
        row.dataset.votes = count ? count.textContent : "0";
        var strip = count && count.parentNode.nextElementSibling;
        if (strip) {
          strip.textContent = String(item.status || "").replace(/_/g, " ");
          var active =
            item.status === "IN_PROGRESS" || item.status === "COMPLETED";
          strip.classList.remove(
            "bg-brand-dark",
            "text-white",
            "bg-gray-200",
            "text-gray-600"
          );
          if (active) strip.classList.add("bg-brand-dark", "text-white");
          else strip.classList.add("bg-gray-200", "text-gray-600");
        }
        list.appendChild(row);
      });
    }
    // Server-paged in rank order; petition vote totals come with each
    // item (petitionTotal) from the API.
    function load(keepPage) {
      if (!keepPage) pager.reset();
      var seq = ++state.seq;
      return api(
        bp("/api/roadmap?limit=") +
          pageSize +
          "&offset=" +
          (pager.page - 1) * pageSize
      )
        .then(function (r) {
          if (seq !== state.seq) return;
          state.items = r.items || [];
          pager.setTotal(r.total != null ? r.total : state.items.length, true);
          if (!state.items.length && pager.page > 1) {
            pager.setPage(pager.page - 1);
            return load(true);
          }
          render();
        })
        .catch(function () {
          /* keep template rows if the API is unavailable */
        });
    }
    load();
    // Current Production sidebar = first in-progress item overall (not
    // just on the current page).
    api(bp("/api/roadmap?status=IN_PROGRESS&limit=1&offset=0"))
      .then(function (r) {
        var current = (r.items || [])[0];
        var sidebar = $('section[aria-label="Current Production"]');
        if (sidebar && current) {
          var t = $("h3 a", sidebar);
          if (t) {
            t.textContent = current.title;
            t.href = current.projectId
              ? "/project-management-individual-page.html?id=" + current.projectId
              : "#";
          }
          var p = $$("p", sidebar).filter(function (el) {
            return !el.querySelector("a");
          })[0];
          if (p && current.description) p.textContent = current.description;
          $$("a", sidebar).forEach(function (a) {
            if (/read full project/i.test(a.textContent) && current.projectId)
              a.href =
                "/project-management-individual-page.html?id=" + current.projectId;
          });
        }
        $$("a").forEach(function (a) {
          if (a.textContent.trim() === "Vote on Priority")
            a.href = "/townhall.html";
        });
      })
      .catch(function () {});
  }

  /* ---------------- voting-history rows (profile + vote-history) -------- */
  function fillHistoryRow(row, entry, petitionMap) {
    var p = (petitionMap && petitionMap[entry.petitionId]) || entry.petition || {};
    var merged = {
      id: entry.petitionId,
      title: p.title || (entry.petition && entry.petition.title) || "Petition",
      description: p.description || "",
      status: p.status || (entry.petition && entry.petition.status),
      total: p.total,
      yes: p.yes,
      no: p.no,
      myVote: entry.choice,
      myVoteAt: entry.createdAt || p.myVoteAt || null,
      approvedAt: p.approvedAt || (entry.petition && entry.petition.approvedAt),
      votingClosesAt: p.votingClosesAt || (entry.petition && entry.petition.votingClosesAt),
      votingOpen: p.votingOpen != null ? p.votingOpen : entry.petition && entry.petition.votingOpen,
    };
    fillPetitionRow(row, merged);
    // Direction label in the title row's empty flex slot when present.
    var titleLink = $(".title", row) || $("h3 a", row);
    if (titleLink && titleLink.parentNode) {
      var label = document.createElement("span");
      label.className = "shrink-0 text-lg font-semibold text-gray-500";
      label.textContent = entry.choice === "NO" ? "No" : "Yes";
      titleLink.parentNode.appendChild(label);
    }
    // vote-history footer links
    $$("a", row).forEach(function (a) {
      var t = a.textContent.trim();
      if (t === "Petition")
        a.href = "/individual-petition-page.html?id=" + entry.petitionId;
      else if (t === "Meeting Notes") a.href = "/board-meetings.html";
      else if (t === "Project") a.href = "/roadmap-and-priorities.html";
    });
    return row;
  }
  function renderHistoryList(container, history, petitionMap, limit) {
    if (!container) return;
    // Cache the row pattern: after an empty/search render the container
    // holds no .petition rows to clone from any more.
    if (!container.__thHistoryPattern) {
      var rows = $$(".petition", container);
      if (!rows.length) return;
      container.__thHistoryPattern = rows[0].cloneNode(true);
    }
    var pattern = container.__thHistoryPattern;
    container.innerHTML = "";
    var items = limit ? history.slice(0, limit) : history;
    if (!items.length) {
      emptyNote(container, "No votes recorded yet.", "p", "py-6 text-xl text-gray-600");
      return;
    }
    items.forEach(function (entry) {
      container.appendChild(
        fillHistoryRow(pattern.cloneNode(true), entry, petitionMap)
      );
    });
  }
  function petitionMap() {
    return api(bp("/api/petitions?sort=top"))
      .then(function (r) {
        var map = {};
        (r.petitions || []).forEach(function (p) {
          map[p.id] = p;
        });
        return map;
      })
      .catch(function () {
        return {};
      });
  }
  function wireVoteSearch(input, container, history, map, limit) {
    if (!input || !container) return;
    ["input", "keyup"].forEach(function (type) {
      input.addEventListener(
        type,
        function (e) {
          e.stopPropagation();
          var q = input.value.trim().toLowerCase();
          var filtered = history.filter(function (entry) {
            var p = map[entry.petitionId] || entry.petition || {};
            return !q || (p.title || "").toLowerCase().indexOf(q) !== -1;
          });
          renderHistoryList(container, filtered, map, limit);
        },
        true
      );
    });
  }

  function wireVoteHistoryPage() {
    var list = document.getElementById("vote-history-items");
    if (!list) return;
    Promise.all([api(bp("/api/me/profile")), petitionMap()])
      .then(function (res) {
        var history = res[0].votingHistory || [];
        var map = res[1];
        var pageSize = 10; // numbers only after the list reaches 10
        var state = { items: history };
        var pager = makePager(
          $('.pagination[data-target="#vote-history-items"]'),
          pageSize,
          function () {
            renderHistoryList(list, pager.slice(state.items), map);
          }
        );
        pager.setTotal(state.items.length);
        renderHistoryList(list, pager.slice(state.items), map);
        var search = document.getElementById("vote-search");
        if (search) {
          ["input", "keyup"].forEach(function (type) {
            search.addEventListener(
              type,
              function (e) {
                e.stopPropagation();
                var q = search.value.trim().toLowerCase();
                state.items = history.filter(function (entry) {
                  var p = map[entry.petitionId] || entry.petition || {};
                  return !q || (p.title || "").toLowerCase().indexOf(q) !== -1;
                });
                pager.setTotal(state.items.length);
                renderHistoryList(list, pager.slice(state.items), map);
              },
              true
            );
          });
        }
        // Stat cards
        var stats = {
          "Completed Votes": history.filter(function (h) {
            var s = (map[h.petitionId] || h.petition || {}).status;
            return s === "CLOSED" || s === "APPROVED";
          }).length,
          "Total Yes Votes": history.filter(function (h) {
            return h.choice === "YES";
          }).length,
          "Total Down Votes": history.filter(function (h) {
            return h.choice === "NO";
          }).length,
          "Total No Votes": history.filter(function (h) {
            return h.choice === "NO";
          }).length,
          "Board Approved": history.filter(function (h) {
            return (map[h.petitionId] || h.petition || {}).status === "APPROVED";
          }).length,
        };
        $$("p").forEach(function (p) {
          var label = Object.keys(stats).filter(function (k) {
            return p.textContent.indexOf(k) !== -1;
          })[0];
          if (!label) return;
          var card = p.closest("div.border") || p.parentNode;
          var num = $$("p", card).filter(function (el) {
            return /text-5xl/.test(el.className);
          })[0];
          if (num) num.textContent = String(stats[label]);
        });
      })
      .catch(function () {});
  }

  /* ---------------- member profile ---------------- */
  function wireMemberProfile() {
    var isProfile = /^member-profile/.test(page);
    if (!isProfile) return;
    /* ?id=, or the profile-address route's resolved owner
       (/<profileUrl> / /<username> injects profileUserId). */
    var id = params.get("id") ||
      (TH.profileUserId != null ? String(TH.profileUserId) : null);
    var isOwn = !id || (user && String(user.id) === String(id));
    var dataPromise = !isOwn
      ? api(bp("/api/members/") + encodeURIComponent(id)).then(function (r) {
          return {
            member: r.member,
            votingHistory: r.votingHistory || [],
            petitions: r.petitions || [],
          };
        })
      : api(bp("/api/me/profile")).then(function (r) {
          return {
            member: r.user,
            votingHistory: r.votingHistory || [],
            petitions: r.petitions || [],
            settings: r.settings,
          };
        });
    Promise.all([dataPromise, petitionMap()])
      .then(function (res) {
        var member = res[0].member || {};
        var history = res[0].votingHistory;
        var map = res[1];
        var first = String(member.name || "Member").split(" ")[0];
        var h1 = $("h1");
        if (h1 && member.name) h1.textContent = member.name;
        document.title = (member.name || "Member") + " — TownHall";
        // Avatar (cover overlay) + cover alt
        var avatarImg = $$("img.rounded-full").filter(function (img) {
          return /h-28|h-\[200px\]/.test(img.className);
        })[0];
        if (avatarImg) {
          avatarImg.alt = member.name || "";
          avatarImg.id = "profile-main-photo";
          avatarImg.setAttribute("data-profile-photo", "");
          /* A photo uploaded while this fetch was in flight wins
             over the (older) avatar in the payload. */
          var freshPhoto = user && String(member.id) === String(user.id)
            ? (window.__thProfilePhoto || user.avatar) : null;
          setPhotoSrc(avatarImg,
            profilePhotoUrl(freshPhoto || member.avatar));
        }
        /* Text under the name is owned by js/complete-profile.js
           (#profile-headline: @username, occupation,
           plus the profile URL line). Do not overwrite it here with
           title/location, and never show the About description
           under the username/name (removed 2026-12-13). */
        // Social links from account settings
        var socialRow = document.getElementById("profile-social-links");
        if (socialRow) {
          var socialMap = { facebook: member.facebookUrl, x: member.xUrl, linkedin: member.linkedinUrl, reddit: member.redditUrl };
          var anySocial = false;
          $$("[data-social]", socialRow).forEach(function (a) {
            var url = socialMap[a.getAttribute("data-social")];
            if (url && /^https?:\/\//i.test(url)) { a.href = url; a.classList.remove("hidden"); anySocial = true; }
          });
          // GitHub (account-settings.html) has no template icon in the
          // row; add it with the header's GitHub mark when saved.
          if (member.githubUrl && /^https?:\/\//i.test(member.githubUrl) &&
              !$('[data-social="github"]', socialRow)) {
            var gh = document.createElement("a");
            gh.setAttribute("data-social", "github");
            gh.href = member.githubUrl;
            gh.target = "_blank";
            gh.rel = "noreferrer";
            gh.setAttribute("aria-label", "GitHub profile");
            gh.innerHTML =
              '<svg viewBox="0 0 16 16" fill="currentColor" class="h-11 w-11 text-brand-dark" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
            socialRow.appendChild(gh);
            anySocial = true;
          }
          if (anySocial) { socialRow.classList.remove("hidden"); socialRow.classList.add("flex"); }
        }
        // About: hidden with no text until the member completes
        // the Write About Description step (saved bio); then the
        // section shows with that text. No fallback sentence.
        var aboutText = document.getElementById("about-brian-text");
        var aboutSection = document.getElementById("about-brian-section");
        if (aboutText) aboutText.textContent = member.bio || "";
        if (aboutSection)
          aboutSection.classList.toggle("hidden", !(member.bio && String(member.bio).trim()));
        window.__thAboutFirstName = first;
        $$("[data-about-firstname]").forEach(function (el) { el.textContent = first; });
        $$("h2").forEach(function (h) {
          Array.prototype.slice.call(h.childNodes).forEach(function (n) {
            if (n.nodeType === 3 && n.textContent.indexOf("About Brian") !== -1)
              n.textContent = n.textContent.replace("About Brian", "About " + first);
          });
        });
        // Recent votes + full history
        var recentSection = document.getElementById("recent-votes-section");
        if (recentSection) {
          renderHistoryList($(".list", recentSection), history, map, 5);
          wireVoteSearch(
            document.getElementById("search-recent-votes"),
            $(".list", recentSection),
            history,
            map,
            5
          );
        }
        var historyList = document.getElementById("voting-list");
        if (historyList) {
          var histPageSize = Math.max(1, $$(".petition", historyList).length);
          var histState = { items: history };
          var histPager = makePager(
            $('.pagination[data-target="#voting-list"]'),
            histPageSize,
            function () {
              renderHistoryList(historyList, histPager.slice(histState.items), map);
            }
          );
          histPager.setTotal(histState.items.length);
          renderHistoryList(historyList, histPager.slice(histState.items), map);
          var histSearch = document.getElementById("search-votes");
          if (histSearch) {
            ["input", "keyup"].forEach(function (type) {
              histSearch.addEventListener(
                type,
                function (e) {
                  e.stopPropagation();
                  var q = histSearch.value.trim().toLowerCase();
                  histState.items = history.filter(function (entry) {
                    var p = map[entry.petitionId] || entry.petition || {};
                    return !q || (p.title || "").toLowerCase().indexOf(q) !== -1;
                  });
                  histPager.setTotal(histState.items.length);
                  renderHistoryList(historyList, histPager.slice(histState.items), map);
                },
                true
              );
            });
          }
        }
        // Experience: summary + skill list. The Complete Profile
        // experience paragraph wins at any length (short text
        // included); the older seeded `experience` field only
        // fills in when no paragraph was saved.
        var paragraph = (member.experienceParagraph || "").trim();
        var exp = member.experience || "";
        var summarySection = $$("section").filter(function (s) {
          var h = $("h2", s);
          return h && h.textContent.indexOf("Professional Summary") !== -1;
        })[0];
        if (summarySection) {
          var sp = $$("p", summarySection).filter(function (p) {
            return p.className.indexOf("leading-relaxed") !== -1;
          })[0];
          if (sp) {
            sp.textContent = paragraph
              ? paragraph
              : exp && exp.length > 60
                ? exp
                : member.bio ||
                  (member.name || "This member") +
                    " has not added a professional summary yet.";
            sp.classList.remove("hidden");
          }
          var railPara = document.getElementById("experience-paragraph");
          if (railPara && paragraph) {
            railPara.textContent = paragraph;
            railPara.classList.remove("hidden");
          }
        }
        // Skills stay empty until the member adds a skill (Add
        // Skill / Account Settings); never derive them from the
        // experience paragraph. complete-profile.js may already
        // hold a fresher list (a skill just added) — prefer it.
        var skillList = document.getElementById("experience-skill-list");
        if (skillList) {
          skillList.innerHTML = "";
          var tags = Array.isArray(window.__thSkills)
            ? window.__thSkills
            : Array.isArray(member.skills)
              ? member.skills
              : Array.isArray(member.expertTags) ? member.expertTags : [];
          if (!tags.length) {
            var ph = document.createElement("li");
            ph.setAttribute("data-skill-placeholder", "");
            ph.className = "text-gray-500";
            ph.textContent = "No skills added yet.";
            skillList.appendChild(ph);
          }
          tags.forEach(function (t) {
            var li = document.createElement("li");
            var a = document.createElement("a");
            a.href = "expert-search.html?tag=" +
              encodeURIComponent(String(t).split(/\s+—\s+/)[0].trim());
            a.className = "dashed-link";
            a.textContent = t;
            li.appendChild(a);
            skillList.appendChild(li);
          });
        }
        // Brian-specific résumé sections only belong on Brian's profile.
        if (member.name !== "Brian Modansky") {
          ["Employment History", "Education", "Achievements"].forEach(
            function (label) {
              $$("section").forEach(function (s) {
                var h = $("h2", s);
                if (h && h.textContent.indexOf(label) !== -1)
                  s.style.display = "none";
              });
            }
          );
          /* Portfolio link visibility is owned by
             js/complete-profile.js: hidden until the member enters
             it in Complete Profile (step 11), then shown. */
        }
        // Occupation card (placeholder until entered, company logo)
        // is owned by js/complete-profile.js reflect().
        // Complete Profile 10-step checklist is owned by
        // js/complete-profile.js (fetches /api/me/profile itself,
        // opens a modal per step, removes the section at 10/10).
      })
      .catch(function (err) {
        if (err && err.status === 401) loginRedirect();
      });
  }

  /* ---------------- notifications page + preference toggles ------------- */
  var NOTIF_TOGGLE_FIELDS = {
    "New Petitions notifications": "notifyNewPetitions",
    "Petition Comments notifications": "notifyPetitionComments",
    "Replies to My Comments notifications": "notifyCommentReplies",
    "New Votes notifications": "notifyNewVotes",
    "Voting Deadlines notifications": "notifyVotingDeadlines",
    "Board Decisions notifications": "notifyBoardDecisions",
    "Meeting Announcements notifications": "notifyMeetingAnnouncements",
    "Roadmap Changes notifications": "notifyRoadmapChanges",
    "Project Updates notifications": "notifyProjectUpdates",
    "Member Mentions notifications": "notifyMemberMentions",
  };
  function paintPrefToggle(btn, on) {
    btn.setAttribute("aria-checked", String(!!on));
    btn.style.backgroundColor = on ? "#155282" : "#d1d5db";
    var knob = $(".toggle-knob", btn);
    if (knob) knob.style.left = on ? "1.75rem" : "0";
  }
  /* settings-toggles re-audit: click handlers attach immediately (not
   * after the profile fetch resolves), so a flip made while settings are
   * still loading still persists; the returned painter then reflects the
   * saved state without overwriting a toggle the member already flipped. */
  function wirePrefToggles(fieldFor) {
    var painters = [];
    $$(".pref-toggle").forEach(function (btn) {
      var field = fieldFor(btn);
      if (!field) return;
      var seq = 0;
      painters.push(function (settings) {
        if (btn.dataset.thDirty) return;
        if (settings && settings[field] !== undefined)
          paintPrefToggle(btn, settings[field]);
      });
      btn.addEventListener("click", function () {
        // preference-toggles.js flips aria-checked in its own handler;
        // read the new state after it runs.
        setTimeout(function () {
          var on = btn.getAttribute("aria-checked") === "true";
          btn.dataset.thDirty = "1";
          var mySeq = ++seq;
          var body = {};
          body[field] = on;
          api(bp("/api/me/settings"), { method: "PATCH", body: body }).catch(
            function (err) {
              if (mySeq !== seq) return; // a newer flip superseded this one
              paintPrefToggle(btn, !on);
              fail(err, "Could not save that preference.");
            }
          );
        }, 0);
      });
    });
    return function (settings) {
      painters.forEach(function (paint) {
        paint(settings || {});
      });
    };
  }
  function wireNotificationsPage() {
    var main = $("main");
    var emailSection = $('section[aria-label="Email notifications"]');
    if (!main || !emailSection) return;
    // The template has preference toggles but no notification list; build
    // the list from the page's own section/row classes above the toggles.
    var section = document.createElement("section");
    section.className = "mt-8";
    section.setAttribute("aria-label", "Your notifications");
    section.innerHTML =
      '<h3 class="flex items-center gap-3 text-2xl font-bold text-gray-600">Your Notifications</h3>' +
      '<div class="mt-4 border-t border-dashed border-gray-400 pt-4">' +
      '<p class="text-lg leading-relaxed text-gray-600">Updates about your petitions, comments, votes, and meetings.</p></div>' +
      '<ul class="mt-8 space-y-8" data-th-notification-list></ul>' +
      '<nav class="pagination mt-8 flex justify-end gap-2" aria-label="Notification pages" data-th-notification-pager>' +
      '<button type="button" class="page-btn h-10 w-10 rounded border border-[#155282] bg-[#155282] font-semibold text-white" data-page="1" aria-current="page">1</button>' +
      '<button type="button" class="page-btn h-10 w-10 rounded border border-gray-400 bg-white text-black" data-page="2">2</button>' +
      '<button type="button" class="h-10 w-10 rounded border border-gray-400 bg-white text-xl text-brand" data-page-next aria-label="Next page">&rsaquo;</button></nav>' +
      '<div class="mt-8"><button type="button" data-th-mark-all-read class="rounded-md border border-gray-600 px-6 py-2 text-lg font-semibold text-[#1e40af] hover:border-brand hover:bg-brand hover:text-white">Mark all as read</button></div>';
    main.insertBefore(section, emailSection);
    var listEl = $("[data-th-notification-list]", section);
    function render(notifications) {
      listEl.innerHTML = "";
      if (!notifications.length) {
        emptyNote(listEl, "You have no notifications yet.", "li", "text-lg text-gray-600");
        return;
      }
      notifications.forEach(function (n) {
        var li = document.createElement("li");
        li.className = "flex items-start gap-5";
        var unread = !n.readAt;
        li.innerHTML =
          '<span class="mt-2.5 h-3 w-3 shrink-0 rounded-full ' +
          (unread ? "bg-[#a11d21]" : "bg-gray-300") +
          '" aria-hidden="true"></span>' +
          '<div class="min-w-0 flex-1">' +
          '<p class="text-xl ' +
          (unread ? "font-bold" : "font-semibold") +
          ' text-gray-600"></p>' +
          '<p class="mt-1 text-lg leading-snug text-gray-600"></p>' +
          '<p class="mt-1 text-base text-gray-500"></p></div>' +
          (unread
            ? '<button type="button" data-th-mark-read="' +
              esc(n.id) +
              '" class="shrink-0 rounded-md border border-gray-600 px-6 py-2 text-lg font-semibold text-[#1e40af] hover:border-brand hover:bg-brand hover:text-white">Mark read</button>'
            : "");
        var ps = $$("p", li);
        if (n.link && /^\/(?!\/)/.test(n.link)) {
          var a = document.createElement("a");
          a.href = bp(n.link);
          a.className = "dashed-link";
          a.textContent = n.title || "Notification";
          ps[0].appendChild(a);
        } else ps[0].textContent = n.title || "Notification";
        ps[1].textContent = n.body || "";
        ps[2].textContent = timeAgo(n.createdAt);
        listEl.appendChild(li);
      });
    }
    var notifPageSize = 10;
    var notifSeq = 0;
    var notifPager = makePager(
      $("[data-th-notification-pager]", section),
      notifPageSize,
      function () {
        load(true);
      }
    );
    function load(keepPage) {
      if (!keepPage) notifPager.reset();
      var seq = ++notifSeq;
      return api(
        bp("/api/notifications?limit=") + notifPageSize +
          "&offset=" + (notifPager.page - 1) * notifPageSize
      )
        .then(function (r) {
          if (seq !== notifSeq) return;
          var items = r.notifications || [];
          notifPager.setTotal(r.total != null ? r.total : items.length, true);
          if (!items.length && notifPager.page > 1) {
            notifPager.setPage(notifPager.page - 1);
            return load(true);
          }
          render(items);
        })
        .catch(function () {});
    }
    section.addEventListener("click", function (e) {
      var one = e.target.closest("[data-th-mark-read]");
      var all = e.target.closest("[data-th-mark-all-read]");
      if (!one && !all) return;
      api(bp("/api/notifications/read"), {
        method: "POST",
        body: all ? { all: true } : { ids: [Number(one.dataset.thMarkRead)] },
      })
        .then(function () {
          return load(true);
        })
        .catch(function (err) {
          fail(err, "Could not mark notifications as read.");
        });
    });
    var paintPref = wirePrefToggles(function (btn) {
      return NOTIF_TOGGLE_FIELDS[btn.getAttribute("aria-label")];
    });
    load();
    api(bp("/api/me/profile"))
      .then(function (r) {
        paintPref(r.settings || {});
      })
      .catch(function () {});
  }

  /* ---------------- account settings ----------------
   * Every field on account-settings.html loads from and saves to
   * /api/me/profile: photo (via the Change Photo modal upload),
   * first/last name, username, about, website/GitHub/social URLs,
   * skills, email, phone, country and language. Cancel reverts
   * to the last saved values. Validation mirrors the API (which
   * enforces it and returns 409 for a taken username/email); errors
   * show inline under the field and as a toast. The template's own
   * account-settings.js only validates/previews locally — the save
   * below is the single write (capture + stopPropagation, and its
   * change-photo handler is superseded by the upload handler in
   * wireGlobalActions). */
  function wireAccountSettings() {
    var save = document.getElementById("account-save");
    if (!save) return;
    /* The username prefix is this site's actual profile-address
       base (/<username> is a real route), not the authored
       example domain. */
    var usernamePrefix = document.getElementById("username-prefix");
    if (usernamePrefix)
      usernamePrefix.textContent =
        window.location.protocol + "//" + window.location.host + BASE + "/";
    var profile = null;
    var slot = document.getElementById("profile-picture-slot");
    function el(id) {
      return document.getElementById(id);
    }
    function setVal(id, v) {
      var input = el(id);
      if (!input) return;
      if (input.tagName === "SELECT" && v) {
        // Keep a saved value selectable even if it is not one of the
        // template's options (e.g. set before options existed).
        var has = $$("option", input).some(function (o) {
          return o.value === v || o.textContent === v;
        });
        if (!has) {
          var opt = document.createElement("option");
          opt.textContent = v;
          input.appendChild(opt);
        }
      }
      input.value = v == null ? "" : v;
    }
    function getVal(id) {
      var input = el(id);
      return input ? input.value.trim() : "";
    }
    function setFieldError(id, message) {
      var input = el(id);
      var errorEl = el(id + "-error");
      if (errorEl) {
        errorEl.textContent = message || "";
        errorEl.classList.toggle("hidden", !message);
      }
      if (input) {
        input.classList.toggle("border-red-600", !!message);
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      }
      return !message;
    }
    function renderTags(skills) {
      var box = el("expert-tags");
      var input = el("expert-tag-input");
      if (!box) return;
      /* The same skills list as profile Add Skill / the Experience
         list (expertTags field; the API already folds in the
         legacy Account Settings comma list from `experience`). */
      var tags = (Array.isArray(skills) ? skills : [])
        .map(function (t) { return String(t).trim(); })
        .filter(Boolean);
      var pillPattern = $(".expert-tag", box);
      if (!pillPattern && !tags.length) return;
      var clone = pillPattern
        ? pillPattern.cloneNode(true)
        : null;
      $$(".expert-tag", box).forEach(function (pill) {
        pill.remove();
      });
      if (input) input.value = "";
      tags.forEach(function (tag) {
        var pill;
        if (clone) {
          pill = clone.cloneNode(true);
          Array.prototype.slice.call(pill.childNodes).forEach(function (n) {
            if (n.nodeType === 3) n.textContent = tag;
          });
          var remove = $(".expert-tag-remove", pill);
          if (remove) remove.setAttribute("aria-label", "Remove skill " + tag);
        } else {
          pill = document.createElement("span");
          pill.className =
            "expert-tag inline-flex items-center gap-2 rounded-md bg-[#f0f0f0] px-5 py-2.5 text-lg text-gray-600";
          pill.textContent = tag;
        }
        box.insertBefore(pill, input);
      });
    }
    function renderPhoto() {
      if (!slot) return;
      /* Server painted the uploaded photo (else faded default) at
         first paint; keep that <img> and only swap on a real
         change, so the fetch answering cannot flash the slot. */
      var img = $("img", slot);
      if (!img) {
        slot.innerHTML = "";
        img = document.createElement("img");
        img.alt = (profile && profile.name) || "Profile picture";
        img.className = "h-full w-full object-cover";
        img.setAttribute("data-profile-photo-viewer", "saved");
        slot.appendChild(img);
      }
      setPhotoSrc(img, profilePhotoUrl(profile && profile.avatar));
    }
    function paint() {
      if (!profile) return;
      var parts = String(profile.name || "").split(" ");
      setVal("first-name", parts[0] || "");
      setVal("last-name", parts.slice(1).join(" "));
      setVal("username", profile.username || "");
      setVal("about", profile.bio || "");
      setVal("website-url", profile.website || "");
      setVal("github-url", profile.githubUrl || "");
      setVal("facebook-url", profile.facebookUrl || "");
      setVal("x-url", profile.xUrl || "");
      setVal("linkedin-url", profile.linkedinUrl || "");
      setVal("reddit-url", profile.redditUrl || "");
      setVal("email-address", profile.email || "");
      setVal("phone-number", profile.phone || "");
      setVal("country", profile.country || "United States of America");
      setVal("language", profile.language || "English");
      renderTags(profile.skills || profile.expertTags || []);
      renderPhoto();
      [
        "first-name", "last-name", "username", "website-url", "github-url",
        "facebook-url", "x-url", "linkedin-url", "reddit-url",
        "email-address", "phone-number",
      ].forEach(function (id) {
        setFieldError(id, "");
      });
    }
    function load() {
      return api(bp("/api/me/profile"))
        .then(function (r) {
          profile = r.user || {};
          paint();
        })
        .catch(function () {});
    }
    load();
    // Client-side mirror of the API rules (lib/account-settings.ts).
    var RULES = [
      { id: "first-name", required: "First name is required." },
      { id: "last-name", required: "Last name is required." },
      {
        id: "username", required: "Username is required.",
        pattern: /^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/,
        invalid: "Username must be 3-30 characters: letters, numbers, dots, underscores or dashes, starting with a letter or number.",
      },
      {
        id: "email-address", required: "Email address is required.",
        pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        invalid: "Enter a valid email address.",
      },
      {
        id: "phone-number",
        pattern: /^\+?[\d\s().-]{7,20}$/,
        invalid: "Enter a valid phone number.",
        extra: function (v) {
          return v.replace(/\D/g, "").length >= 7;
        },
      },
      { id: "website-url", url: true },
      { id: "github-url", url: true },
      { id: "facebook-url", url: true },
      { id: "x-url", url: true },
      { id: "linkedin-url", url: true },
      { id: "reddit-url", url: true },
    ];
    function validate() {
      var firstBad = null;
      RULES.forEach(function (rule) {
        var value = getVal(rule.id);
        var message = "";
        if (rule.required && !value) message = rule.required;
        else if (value && rule.url && !/^https?:\/\/\S+$/i.test(value))
          message = "Enter a valid URL, starting with http:// or https://.";
        else if (
          value && rule.pattern &&
          (!rule.pattern.test(value) || (rule.extra && !rule.extra(value)))
        )
          message = rule.invalid;
        if (!setFieldError(rule.id, message) && !firstBad)
          firstBad = rule.id;
      });
      if (firstBad && el(firstBad)) el(firstBad).focus();
      return !firstBad;
    }
    save.addEventListener(
      "click",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!validate()) {
          toast("Please fix the highlighted fields.", true);
          return;
        }
        var name = (getVal("first-name") + " " + getVal("last-name")).trim();
        var skills = $$("#expert-tags .expert-tag").map(function (pill) {
          return pill.textContent.replace(/×/g, "").trim();
        }).filter(Boolean);
        var body = {
          name: name,
          username: getVal("username"),
          email: getVal("email-address"),
          phone: getVal("phone-number"),
          country: getVal("country"),
          language: getVal("language"),
          website: getVal("website-url"),
          githubUrl: getVal("github-url"),
          facebookUrl: getVal("facebook-url"),
          xUrl: getVal("x-url"),
          linkedinUrl: getVal("linkedin-url"),
          redditUrl: getVal("reddit-url"),
          bio: (el("about") || {}).value || "",
          skills: skills,
          expertTags: skills,
        };
        var identityChanged = profile &&
          (body.email.toLowerCase() !== String(profile.email || "").toLowerCase() ||
            body.username !== (profile.username || ""));
        if (identityChanged) {
          body.currentPassword = window.prompt(
            "Enter your current password to change your email or username:"
          ) || "";
          if (!body.currentPassword) {
            toast("Email/username change cancelled — current password required.", true);
            return;
          }
        }
        api(bp("/api/me/profile"), { method: "PATCH", body: body })
          .then(function (r) {
            profile = r.user || profile;
            if (user) {
              user.name = profile.name;
              user.email = profile.email;
              user.username = profile.username;
            }
            var btn = document.getElementById("brian-menu-btn");
            if (btn && profile.name) {
              Array.prototype.slice.call(btn.childNodes).forEach(function (n) {
                if (n.nodeType === 3 && n.textContent.trim())
                  n.textContent = " " + String(profile.name).split(" ")[0] + " ";
              });
            }
            paint();
            toast(
              identityChanged
                ? "Account settings saved. Use your new email or username next time you sign in."
                : "Account settings saved."
            );
          })
          .catch(function (err) {
            // Surface server validation (incl. 409 taken username /
            // email) inline under the matching field as well as toast.
            var msg = (err && err.message) || "Could not save your settings.";
            var field = /username/i.test(msg)
              ? "username"
              : /email/i.test(msg)
                ? "email-address"
                : /phone/i.test(msg)
                  ? "phone-number"
                  : /url/i.test(msg)
                    ? "website-url"
                    : null;
            if (field) {
              setFieldError(field, msg);
              if (el(field)) el(field).focus();
            }
            fail(err, "Could not save your settings.");
          });
      },
      true
    );
    $$("main a").forEach(function (a) {
      if (a.textContent.trim() === "Cancel") {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          // Revert every field (incl. tags, selects and photo) to the
          // last saved values; refetch so another tab's save wins too.
          if (profile) paint();
          load();
          toast("Changes discarded.");
        });
      }
    });
  }

  /* ---------------- privacy settings ---------------- */
  function wirePrivacySettings() {
    if (page !== "privacy-settings.html") return;
    var PRIVACY_FIELDS = {
      "Display Real Name": "showRealName",
      "Display Email Address": "showEmail",
      "Display Location": "showLocation",
      "Display Website": "showWebsite",
      "Display Biography": "showBiography",
      "Display Online Status": "showOnlineStatus",
      "Allow Profile Comments": "allowProfileComments",
    };
    var paintPref = wirePrefToggles(function (btn) {
      return PRIVACY_FIELDS[btn.getAttribute("aria-label") || ""] || null;
    });
    function setRadio(name, value) {
      var el = $(
        'input[type="radio"][name="' + name + '"][value="' + value + '"]'
      );
      if (el) el.checked = true;
    }
    // Radios: attach now, remember the last saved value per group so a
    // failed save reverts, and never let the async hydration overwrite a
    // choice the member already made.
    var radioField = {
      "public-visibility": "profileVisibility",
      "vote-history-visibility": "voteHistoryVisibility",
      "member-messages": "memberMessages",
    };
    var radioSaved = {};
    var radioDirty = {};
    $$('input[type="radio"]').forEach(function (radio) {
      if (!radioField[radio.name]) return;
      if (radio.checked) radioSaved[radio.name] = radio.value;
      radio.addEventListener("change", function () {
        radioDirty[radio.name] = true;
        var body = {};
        body[radioField[radio.name]] = radio.value;
        api(bp("/api/me/settings"), { method: "PATCH", body: body })
          .then(function () {
            radioSaved[radio.name] = radio.value;
          })
          .catch(function (err) {
            if (radioSaved[radio.name])
              setRadio(radio.name, radioSaved[radio.name]);
            fail(err, "Could not save that preference.");
          });
      });
    });
    api(bp("/api/me/profile"))
      .then(function (r) {
        var settings = r.settings || {};
        paintPref(settings);
        var values = {
          "public-visibility": settings.profileVisibility ||
            (settings.profilePublic === false ? "private" : "public"),
          "vote-history-visibility": settings.voteHistoryVisibility ||
            (settings.showVotingHistory === false ? "private" : "public"),
          "member-messages": settings.memberMessages || "public",
        };
        Object.keys(values).forEach(function (name) {
          if (radioDirty[name]) return;
          radioSaved[name] = values[name];
          setRadio(name, values[name]);
        });
      })
      .catch(function () {});
  }

  /* ---------------- security ---------------- */
  var securityData = null;
  function loadSecurityData() {
    if (securityData) return Promise.resolve(securityData);
    return api(bp("/api/me/profile")).then(function (r) {
      securityData = r;
      return r;
    });
  }
  function sessionLabel(ua) {
    ua = String(ua || "");
    var browser = /Edg\//.test(ua)
      ? "Edge"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
    var os = /Windows/.test(ua)
      ? "Windows"
      : /Mac OS X|Macintosh/.test(ua)
        ? "macOS"
        : /Android/.test(ua)
          ? "Android"
          : /iPhone|iPad/.test(ua)
            ? "iOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "";
    return { browser: browser, os: os };
  }
  /* Paged modal list (sessions / trusted devices / login history):
   * pageSize = the template's row count, pager nav generated after the
   * list when the template has none, or the template's own nav when
   * given. fill(row, item, indexOnPage) paints one cloned row. */
  function pagedModalList(listEl, items, rowSel, nav, label, fill, emptyText) {
    if (!listEl.__thRowPattern) {
      var rows = $$(rowSel, listEl);
      if (!rows.length) return null;
      listEl.__thRowPattern = rows[0].cloneNode(true);
      listEl.__thPageSize = Math.max(1, rows.length);
    }
    var pattern = listEl.__thRowPattern;
    var pageSize = listEl.__thPageSize;
    var state = { items: items };
    if (!listEl.__thPager) {
      listEl.__thPager = makePager(
        nav || ensurePagerNav(listEl, label),
        pageSize,
        function () {
          render();
        }
      );
    }
    var pager = listEl.__thPager;
    function render() {
      listEl.innerHTML = "";
      var slice = pager.slice(state.items);
      if (!slice.length) {
        emptyNote(listEl, emptyText, "p", "px-4 py-8 text-center text-lg text-gray-500");
        return;
      }
      slice.forEach(function (item, i) {
        listEl.appendChild(fill(pattern.cloneNode(true), item, i));
      });
    }
    listEl.__thSetItems = function (next, keepPage) {
      state.items = next;
      pager.setTotal(next.length, keepPage);
      if (!pager.slice(state.items).length && pager.page > 1)
        pager.setPage(pager.page - 1);
      render();
    };
    listEl.__thSetItems(items);
    return listEl.__thSetItems;
  }
  function hydrateSessionList(listEl, sessions) {
    pagedModalList(
      listEl,
      sessions,
      ".session-row",
      null,
      "Session pages",
      function (row, s, i) {
        row.classList.toggle("bg-gray-50", i % 2 === 1);
        var label = sessionLabel(s.userAgent);
        var ps = $$("p", row);
        if (ps[0])
          ps[0].textContent = label.browser + (s.current ? " (this device)" : "");
        if (ps[1]) ps[1].textContent = s.ipAddress || "";
        if (ps[2]) ps[2].textContent = label.os;
        if (ps[3]) ps[3].textContent = label.os;
        if (ps[4])
          ps[4].textContent = "Last Access: " + fmtDateTime(s.lastSeenAt || s.createdAt);
        var remove = $(".session-remove", row);
        if (remove) remove.dataset.thSessionId = String(s.id);
        var img = $("img", row);
        if (img) img.alt = label.browser;
        return row;
      },
      "No active sessions."
    );
    listEl.__thSessions = sessions;
  }
  /* settings-toggles re-audit: the template's 2FA status badge is static
   * ("Enabled"); reflect the saved twoFactorEnabled state instead. */
  function paintTwoFactorBadge(on) {
    $$("main span").forEach(function (s) {
      if (!/^(Enabled|Disabled)$/.test(s.textContent.trim())) return;
      Array.prototype.slice.call(s.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && /Enabled|Disabled/.test(n.textContent))
          n.textContent = on ? "Enabled" : "Disabled";
      });
      s.classList.toggle("text-green-700", !!on);
      s.classList.toggle("text-gray-500", !on);
    });
  }
  function hydrateSecurityModal(root) {
    var sessionsList = $("#active-sessions-list", root);
    var trustedList = $("#trusted-devices-list", root);
    var historyList = $("#lh-list", root);
    var twoFactor = document.getElementById("2fa-activate");
    var recoveryEmail = document.getElementById("recovery-email");
    if (!sessionsList && !trustedList && !historyList && !twoFactor && !recoveryEmail)
      return;
    loadSecurityData()
      .then(function (r) {
        var sessions = r.sessions || [];
        if (sessionsList) hydrateSessionList(sessionsList, sessions);
        if (trustedList) hydrateSessionList(trustedList, sessions);
        if (historyList) {
          var historyNav =
            historyList.parentNode && $(".pagination", historyList.parentNode);
          var setHistory = pagedModalList(
            historyList,
            sessions,
            ".lh-row",
            historyNav,
            "Login history pages",
            function (row, s, i) {
              row.classList.toggle("bg-gray-50", i % 2 === 1);
              var label = sessionLabel(s.userAgent);
              var nameLink = $("a", row);
              if (nameLink) {
                nameLink.textContent = (r.user && r.user.name) || "Member";
                nameLink.href = profileHrefFor(r.user || user);
              }
              var ps = $$("p", row);
              if (ps[0]) ps[0].textContent = (r.user && r.user.email) || "";
              if (ps[1])
                ps[1].textContent = s.current ? "Current session" : "Active Member";
              if (ps[2]) ps[2].textContent = label.browser;
              if (ps[3]) ps[3].textContent = label.os;
              if (ps[4]) ps[4].textContent = s.ipAddress || "";
              if (ps[5])
                ps[5].textContent =
                  "Last Access: " + fmtDateTime(s.lastSeenAt || s.createdAt);
              return row;
            },
            "No login history yet."
          );
          var lhSearch = document.getElementById("lh-search");
          if (lhSearch && setHistory && !lhSearch.dataset.thWired) {
            lhSearch.dataset.thWired = "1";
            lhSearch.addEventListener(
              "input",
              function (e) {
                e.stopPropagation();
                var q = lhSearch.value.trim().toLowerCase();
                setHistory(
                  sessions.filter(function (s) {
                    if (!q) return true;
                    var label = sessionLabel(s.userAgent);
                    var hay = [
                      (r.user && r.user.name) || "",
                      (r.user && r.user.email) || "",
                      label.browser,
                      label.os,
                      s.ipAddress || "",
                      s.current ? "current session" : "active member",
                    ]
                      .join(" ")
                      .toLowerCase();
                    return hay.indexOf(q) !== -1;
                  })
                );
              },
              true
            );
          }
        }
        if (twoFactor && r.settings && !twoFactor.dataset.thDirty)
          twoFactor.checked = !!r.settings.twoFactorEnabled;
        // Account Recovery modal: restore the saved recovery type /
        // email / phone (falling back to the account email/phone the
        // first time), never overwriting edits already made, and show
        // how many unused backup codes remain.
        var settings = r.settings || {};
        var recoveryType = document.getElementById("recovery-type");
        if (recoveryType && !recoveryType.dataset.thDirty)
          recoveryType.value = settings.recoveryType || "sms";
        if (recoveryEmail && !recoveryEmail.dataset.thDirty)
          recoveryEmail.value =
            settings.recoveryEmail || (r.user && r.user.email) || "";
        var recoveryPhone = document.getElementById("recovery-phone");
        if (recoveryPhone && !recoveryPhone.dataset.thDirty)
          recoveryPhone.value =
            settings.recoveryPhone || (r.user && r.user.phone) || "";
        var codesStatus = document.getElementById("recovery-codes-status");
        if (codesStatus && !codesStatus.dataset.thGenerated) {
          var remaining = r.recoveryCodesRemaining;
          codesStatus.textContent =
            remaining > 0
              ? remaining + " unused backup code" +
                (remaining === 1 ? "" : "s") +
                ". Generating new codes invalidates these."
              : "No backup codes generated yet.";
        }
        var recoveryNotify = document.getElementById("recovery-email-notify");
        if (recoveryNotify && r.settings && !recoveryNotify.dataset.thDirty) {
          recoveryNotify.checked =
            r.settings.recoveryEmailNotifications !== false;
          var rnLabel = document.getElementById("recovery-email-notify-label");
          if (rnLabel)
            rnLabel.textContent = recoveryNotify.checked ? "ON" : "OFF";
        }
      })
      .catch(function () {});
  }
  function wireSecurityPage() {
    if (page !== "security.html") return;
    var toggle = $('input[type="checkbox"][aria-label="Login Notifications"]');
    if (toggle) {
      toggle.addEventListener("change", function () {
        toggle.dataset.thDirty = "1";
        var on = toggle.checked;
        api(bp("/api/me/settings"), {
          method: "PATCH",
          body: { loginAlerts: on },
        })
          .then(function () {
            securityData = null; // modal hydration must not reuse stale state
          })
          .catch(function (err) {
            toggle.checked = !on;
            fail(err, "Could not save that preference.");
          });
      });
    }
    loadSecurityData()
      .then(function (r) {
        if (toggle && r.settings && !toggle.dataset.thDirty)
          toggle.checked = r.settings.loginAlerts !== false;
        if (r.settings) paintTwoFactorBadge(!!r.settings.twoFactorEnabled);
      })
      .catch(function () {});
    // Sign Out All Devices (placeholder link in the template).
    $$("main a").forEach(function (a) {
      if (a.textContent.trim() !== "Sign Out") return;
      a.addEventListener("click", function (e) {
        e.preventDefault();
        loadSecurityData()
          .then(function (r) {
            var others = (r.sessions || []).filter(function (s) {
              return !s.current;
            });
            if (!others.length) {
              toast("No other active sessions to sign out.");
              return null;
            }
            return Promise.all(
              others.map(function (s) {
                return api(bp("/api/me/sessions/") + encodeURIComponent(s.id), {
                  method: "DELETE",
                });
              })
            ).then(function () {
              securityData = null;
              toast("Signed out " + others.length + " other session(s).");
            });
          })
          .catch(function (err) {
            fail(err, "Could not sign out other devices.");
          });
      });
    });
  }

  /* ---------------- account deactivation ---------------- */
  function wireDeactivationPage() {
    if (page !== "account-deactivation.html") return;
    function bindToggle(id, onChange) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        el.dataset.thDirty = "1";
        onChange(el.checked, el);
      });
    }
    // Visibility to restore when Hide Public Profile is switched back off
    // (so a "members-only" profile is not silently widened to "public").
    var visibleProfileVisibility = "public";
    bindToggle("opt-deactivate", function (on, el) {
      if (!on) {
        api(bp("/api/deactivation"), { method: "DELETE" })
          .then(function () {
            var notice = document.getElementById("deactivation-notice");
            if (notice) notice.classList.add("hidden");
            toast("Deactivation request cancelled.");
          })
          .catch(function (err) {
            el.checked = true;
            fail(err, "Could not cancel the deactivation request.");
          });
        return;
      }
      api(bp("/api/deactivation"), {
        method: "POST",
        body: { reason: "Temporary deactivation requested from account settings" },
      })
        .then(function (data) {
          var notice = document.getElementById("deactivation-notice");
          if (notice) {
            notice.textContent =
              "Deactivation requested. The board will review it and your account will be deactivated." +
              (data && data.ticketReference
                ? " Your support ticket reference is " + data.ticketReference +
                  " and a confirmation has been emailed to you."
                : "");
            notice.classList.remove("hidden");
          }
          toast("Deactivation requested.");
        })
        .catch(function (err) {
          el.checked = false;
          fail(err, "Could not request deactivation.");
        });
    });
    bindToggle("opt-hide-profile", function (on, el) {
      api(bp("/api/me/settings"), {
        method: "PATCH",
        body: {
          profileVisibility: on ? "private" : visibleProfileVisibility,
        },
      }).catch(function (err) {
        el.checked = !on;
        fail(err, "Could not save that preference.");
      });
    });
    bindToggle("opt-disable-notifications", function (on, el) {
      api(bp("/api/me/settings"), {
        method: "PATCH",
        body: { emailNotifications: !on },
      }).catch(function (err) {
        el.checked = !on;
        fail(err, "Could not save that preference.");
      });
    });
    bindToggle("opt-retain-contributions", function (on, el) {
      api(bp("/api/me/settings"), {
        method: "PATCH",
        body: { retainContributions: on },
      }).catch(function (err) {
        el.checked = !on;
        fail(err, "Could not save that preference.");
      });
    });
    // Reflect current settings (without overwriting a toggle the member
    // already flipped while this fetch was in flight).
    api(bp("/api/me/profile"))
      .then(function (r) {
        var s = r.settings || {};
        var visibility = s.profileVisibility ||
          (s.profilePublic === false ? "private" : "public");
        if (visibility !== "private") visibleProfileVisibility = visibility;
        var hide = document.getElementById("opt-hide-profile");
        if (hide && !hide.dataset.thDirty)
          hide.checked = visibility === "private";
        var disable = document.getElementById("opt-disable-notifications");
        if (disable && !disable.dataset.thDirty &&
            s.emailNotifications !== undefined)
          disable.checked = !s.emailNotifications;
        var retain = document.getElementById("opt-retain-contributions");
        if (retain && !retain.dataset.thDirty &&
            s.retainContributions !== undefined)
          retain.checked = !!s.retainContributions;
        var deact = document.getElementById("opt-deactivate");
        if (deact && !deact.dataset.thDirty)
          deact.checked = !!r.deactivation;
      })
      .catch(function () {});
  }


  /* ---------------- support ticket form (support.html) ----------------
     The Contact Support form opens a real support ticket
     (POST /api/tickets): the submitter and the admin email in
     Ticket System Settings are both emailed the form data with the
     reference number. Departments/defaults come from the settings. */
  function wireSupportTicketForm() {
    var form = document.getElementById("support-ticket-form");
    if (!form || form._ticketBound) return;
    form._ticketBound = true;
    var nameEl = document.getElementById("support-ticket-name");
    var emailEl = document.getElementById("support-ticket-email");
    if (user) {
      if (nameEl && !nameEl.value) nameEl.value = user.name || "";
      if (emailEl && !emailEl.value) emailEl.value = user.email || "";
    }
    api(bp("/api/tickets")).then(function (cfg) {
      var dept = document.getElementById("support-ticket-department");
      if (dept && cfg.departments && cfg.departments.length) {
        dept.innerHTML = cfg.departments.map(function (d) {
          return '<option value="' + esc(d) + '">' + esc(d) + "</option>";
        }).join("");
        dept.value = cfg.defaultDepartment || cfg.departments[0];
      }
      var pri = document.getElementById("support-ticket-priority");
      if (pri && cfg.defaultPriority) pri.value = cfg.defaultPriority;
      if (cfg.enabled === false) {
        showTicketFormError("The support ticket system is currently switched off. Please try again later.");
      } else if (cfg.clientFormIntegration === false) {
        showTicketFormError("Support tickets from website forms are currently switched off. Please try again later.");
      } else if (!user && cfg.allowPublicSubmissions === false) {
        showTicketFormError("Please sign in to submit a support ticket.");
      }
    }).catch(function () { /* form still submits with shipped defaults */ });
    function showTicketFormError(msg) {
      var el = document.getElementById("support-ticket-error");
      if (!el) return;
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      showTicketFormError("");
      var success = document.getElementById("support-ticket-success");
      if (success) success.classList.add("hidden");
      var val = function (id) {
        var el = document.getElementById(id);
        return el ? el.value.trim() : "";
      };
      var btn = document.getElementById("support-ticket-submit");
      if (btn) btn.disabled = true;
      api(bp("/api/tickets"), {
        method: "POST",
        body: {
          requesterName: val("support-ticket-name"),
          requesterEmail: val("support-ticket-email"),
          requesterPhone: val("support-ticket-phone"),
          department: val("support-ticket-department"),
          category: val("support-ticket-category"),
          priority: val("support-ticket-priority"),
          subject: val("support-ticket-subject"),
          description: val("support-ticket-message"),
          source: "support-page",
          pageUrl: window.location.pathname,
          website: val("support-ticket-website")
        }
      }).then(function (data) {
        if (success) {
          success.textContent = "Thank you — your message has been received" +
            (data.reference ? " as support ticket " + data.reference : "") + "." +
            (data.email && data.email.requesterSent
              ? " A confirmation with your form details has been emailed to you."
              : " Please keep your reference number for your records.");
          success.classList.remove("hidden");
          success.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        toast("Support ticket submitted" + (data.reference ? " (" + data.reference + ")" : ""));
        form.reset();
        if (user) {
          if (nameEl) nameEl.value = user.name || "";
          if (emailEl) emailEl.value = user.email || "";
        }
      }).catch(function (err) {
        showTicketFormError((err && err.message) ||
          "Your message could not be sent. Please check the form and try again.");
      }).then(function () { if (btn) btn.disabled = false; });
    });
  }

  function wireSupportTicketReplyForm() {
    var form = document.getElementById("support-ticket-reply-form");
    if (!form || form._ticketBound) return;
    form._ticketBound = true;
    var emailEl = document.getElementById("support-reply-email");
    // Private reply link: #ticket-reply&reference=TH-0001&token=…
    try {
      var hashParams = new URLSearchParams(
        String(window.location.hash || "").replace(/^#ticket-reply&?/, ""));
      var refEl = document.getElementById("support-reply-reference");
      var tokenEl = document.getElementById("support-reply-token");
      if (refEl && hashParams.get("reference")) refEl.value = hashParams.get("reference");
      if (tokenEl && hashParams.get("token")) tokenEl.value = hashParams.get("token");
    } catch (e) { /* manual entry still works */ }
    if (user && emailEl && !emailEl.value) emailEl.value = user.email || "";
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var error = document.getElementById("support-reply-error");
      var success = document.getElementById("support-reply-success");
      if (error) error.classList.add("hidden");
      if (success) success.classList.add("hidden");
      var val = function (id) {
        var el = document.getElementById(id);
        return el ? el.value.trim() : "";
      };
      var btn = document.getElementById("support-reply-submit");
      if (btn) btn.disabled = true;
      api(bp("/api/tickets/reply"), {
        method: "POST",
        body: {
          reference: val("support-reply-reference"),
          email: val("support-reply-email"),
          token: val("support-reply-token"),
          message: val("support-reply-message"),
          website: val("support-reply-website")
        }
      }).then(function (data) {
        if (success) {
          success.textContent = "Thank you — your reply was added to ticket " +
            (data.reference || "") + " and our team has been notified by email.";
          success.classList.remove("hidden");
        }
        toast("Reply added to your ticket");
        var msg = document.getElementById("support-reply-message");
        if (msg) msg.value = "";
      }).catch(function (err) {
        if (error) {
          error.textContent = (err && err.message) ||
            "Your reply could not be sent. Please check your reference and email.";
          error.classList.remove("hidden");
        }
      }).then(function () { if (btn) btn.disabled = false; });
    });
  }

  /* ---------------- My Tickets (client side, Brian 2026-12-19) ----------------
     Top-bar user dropdown "My Tickets" -> my-tickets.html (own tickets
     only, title links to the ticket) -> my-ticket.html?id= (details,
     conversation, reply, close/reopen). API: /api/me/tickets — the
     server scopes every query to the signed-in member and never
     returns internal notes. Staff replies carry the "Employee" label
     under the name, profile picture left of the name. */
  function myTicketStatusPill(t) {
    var cls = {
      OPEN: "th-ticket-pill-open",
      IN_PROGRESS: "th-ticket-pill-progress",
      WAITING_ON_REQUESTER: "th-ticket-pill-waiting",
      RESOLVED: "th-ticket-pill-resolved",
      CLOSED: "th-ticket-pill-closed"
    }[t.status] || "th-ticket-pill-open";
    return '<span class="th-ticket-pill ' + cls + '">' +
      esc(t.statusLabel || t.status || "") + "</span>";
  }
  function myTicketDate(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(undefined, {
      year: "numeric", month: "short", day: "numeric"
    }) + ", " + d.toLocaleTimeString(undefined, {
      hour: "numeric", minute: "2-digit"
    });
  }
  function myTicketHref(t) {
    return bp("/my-ticket.html") + "?id=" + encodeURIComponent(t.id);
  }

  function wireMyTicketsPage() {
    var list = document.getElementById("my-tickets-list");
    if (!list || list._myTicketsBound) return;
    list._myTicketsBound = true;
    var statusLine = document.getElementById("my-tickets-status-line");
    var statsBox = document.getElementById("my-tickets-stats");
    var pageInfo = document.getElementById("my-tickets-page-info");
    var numbers = document.getElementById("my-tickets-page-numbers");
    var prevBtn = document.getElementById("my-tickets-page-prev");
    var nextBtn = document.getElementById("my-tickets-page-next");
    var searchEl = document.getElementById("my-tickets-search");
    var statusEl = document.getElementById("my-tickets-status");
    var sortEl = document.getElementById("my-tickets-sort");
    var sizeEl = document.getElementById("my-tickets-page-size");
    var state = { page: 1, pages: 1, total: 0 };
    try {
      var savedSize = localStorage.getItem("townhall.myTicketsPageSize");
      if (savedSize && sizeEl &&
          ["5", "10", "20", "50"].indexOf(savedSize) !== -1) {
        sizeEl.value = savedSize;
      }
    } catch (e) { /* private mode */ }

    function renderStats(stats) {
      if (!statsBox || !stats) return;
      var rows = [
        ["Total", stats.total], ["Active", stats.active],
        ["Open", stats.open], ["In Progress", stats.inProgress],
        ["Waiting on Member", stats.waiting],
        ["Resolved / Closed", (stats.resolved || 0) + (stats.closed || 0)]
      ];
      statsBox.innerHTML = rows.map(function (r) {
        return '<div class="th-ticket-stat"><b>' + esc(r[1] || 0) +
          "</b><span>" + esc(r[0]) + "</span></div>";
      }).join("");
    }
    function renderPagination(p) {
      state.page = p.page; state.pages = p.pages; state.total = p.total;
      if (pageInfo) {
        pageInfo.textContent = p.total === 0
          ? "Showing 0 of 0 tickets"
          : "Showing " + p.from + "–" + p.to + " of " + p.total + " tickets";
      }
      if (prevBtn) prevBtn.disabled = p.page <= 1;
      if (nextBtn) nextBtn.disabled = p.page >= p.pages;
      if (numbers) {
        var html = "";
        for (var i = 1; i <= p.pages; i++) {
          if (p.pages > 7 && i > 2 && i < p.pages - 1 &&
              Math.abs(i - p.page) > 1) {
            if (html.slice(-1) !== "…") html += '<span aria-hidden="true">…</span>';
            continue;
          }
          html += '<button type="button" class="th-ticket-page-btn" ' +
            'data-my-ticket-page="' + i + '"' +
            (i === p.page ? ' aria-current="page"' : "") + ">" + i + "</button>";
        }
        numbers.innerHTML = html;
      }
    }
    function renderTickets(tickets, totalTickets) {
      if (!tickets.length) {
        if (totalTickets === 0) {
          list.innerHTML = '<p class="py-8 text-center text-lg text-gray-600">' +
            'You do not have any active tickets. ' +
            '<a href="#create" data-create-ticket class="font-semibold text-brand underline">Create a new ticket</a>.</p>';
        } else {
          list.innerHTML = '<div class="th-ticket-card"><h3 class="text-xl font-bold text-brand">No tickets found</h3>' +
            '<p class="mt-2 text-gray-600">You have no tickets matching this view. ' +
            'Use <strong>Create New Ticket</strong> above if you need help, or clear the search and filters.</p></div>';
        }
        return;
      }
      list.innerHTML = tickets.map(function (t) {
        return '<article class="th-ticket-card">' +
          '<div class="flex flex-wrap items-start justify-between gap-3">' +
            '<h3 class="min-w-0 text-xl"><a class="th-ticket-title" href="' +
              esc(myTicketHref(t)) + '">' + esc(t.subject) + "</a></h3>" +
            '<span class="flex flex-wrap gap-2">' + myTicketStatusPill(t) +
              '<span class="th-ticket-pill th-ticket-pill-priority">' +
              esc(t.priorityLabel || t.priority || "") + " priority</span></span>" +
          "</div>" +
          '<p class="th-ticket-meta mt-2">Ticket ' + esc(t.reference) +
            " · " + esc(t.department || "") +
            (t.category ? " · " + esc(t.category) : "") +
            " · " + esc(t.messageCount == null ? "" :
              t.messageCount + (t.messageCount === 1 ? " message" : " messages")) +
          "</p>" +
          '<p class="mt-3 text-gray-700" style="overflow-wrap:anywhere">' +
            esc(String(t.description || "").slice(0, 240)) +
            (String(t.description || "").length > 240 ? "…" : "") + "</p>" +
          '<p class="th-ticket-meta mt-3">Created ' + esc(myTicketDate(t.createdAt)) +
            " · Last activity " + esc(myTicketDate(t.lastReplyAt || t.updatedAt)) +
            (t.assigneeName ? " · Assigned to " + esc(t.assigneeName) : "") +
          "</p>" +
          '<p class="mt-3"><a class="font-semibold text-brand hover:underline" href="' +
            esc(myTicketHref(t)) + '">Open ticket &rarr;</a></p>' +
        "</article>";
      }).join("");
    }
    var loadSeq = 0;
    function load() {
      var seq = ++loadSeq;
      var q = new URLSearchParams();
      if (searchEl && searchEl.value.trim()) q.set("q", searchEl.value.trim());
      if (statusEl && statusEl.value) q.set("status", statusEl.value);
      if (sortEl && sortEl.value) q.set("sort", sortEl.value);
      q.set("page", String(state.page));
      q.set("pageSize", sizeEl ? sizeEl.value : "10");
      if (statusLine) statusLine.textContent = "Loading your tickets…";
      api(bp("/api/me/tickets") + "?" + q.toString()).then(function (data) {
        if (seq !== loadSeq) return;
        renderStats(data.stats);
        renderTickets(data.tickets || [], data.stats ? data.stats.total : null);
        renderPagination(data.pagination || { page: 1, pages: 1, total: 0, from: 0, to: 0 });
        fillNewTicketOptions(data);
        if (statusLine) {
          statusLine.textContent = data.pagination && data.pagination.total
            ? "Showing only your tickets. Click a ticket title to open it."
            : "";
        }
      }).catch(function (err) {
        if (seq !== loadSeq) return;
        if (statusLine) {
          statusLine.textContent = (err && err.message) ||
            "Your tickets could not be loaded. Please try again.";
        }
        list.innerHTML = "";
      });
    }
    var searchTimer = null;
    if (searchEl) searchEl.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.page = 1; load(); }, 300);
    });
    [statusEl, sortEl].forEach(function (el) {
      if (el) el.addEventListener("change", function () {
        state.page = 1; load();
      });
    });
    if (sizeEl) sizeEl.addEventListener("change", function () {
      try { localStorage.setItem("townhall.myTicketsPageSize", sizeEl.value); }
      catch (e) { /* private mode */ }
      state.page = 1; load();
    });
    var clearBtn = document.getElementById("my-tickets-clear");
    if (clearBtn) clearBtn.addEventListener("click", function () {
      if (searchEl) searchEl.value = "";
      if (statusEl) statusEl.value = "";
      if (sortEl) sortEl.value = "updated";
      state.page = 1; load();
    });
    if (prevBtn) prevBtn.addEventListener("click", function () {
      if (state.page > 1) { state.page--; load(); }
    });
    if (nextBtn) nextBtn.addEventListener("click", function () {
      if (state.page < state.pages) { state.page++; load(); }
    });
    if (numbers) numbers.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-my-ticket-page]");
      if (!btn) return;
      state.page = Number(btn.getAttribute("data-my-ticket-page")) || 1;
      load();
    });

    /* Create New Ticket form */
    var toggle = document.getElementById("my-ticket-new-toggle");
    var form = document.getElementById("my-ticket-new-form");
    var optionsFilled = false;
    function fillNewTicketOptions(data) {
      if (optionsFilled || !data) return;
      var dept = document.getElementById("my-ticket-new-department");
      var cat = document.getElementById("my-ticket-new-category");
      if (dept && data.departments) {
        dept.innerHTML = data.departments.map(function (d) {
          return '<option value="' + esc(d) + '"' +
            (data.settings && d === data.settings.defaultDepartment
              ? " selected" : "") + ">" + esc(d) + "</option>";
        }).join("");
      }
      if (cat && data.categories) {
        cat.innerHTML = data.categories.map(function (c) {
          return '<option value="' + esc(c) + '">' + esc(c) + "</option>";
        }).join("");
      }
      var pri = document.getElementById("my-ticket-new-priority");
      if (pri && data.settings && data.settings.defaultPriority) {
        pri.value = data.settings.defaultPriority;
      }
      optionsFilled = true;
    }
    function setFormOpen(open) {
      if (!form || !toggle) return;
      form.classList.toggle("hidden", !open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        var subject = document.getElementById("my-ticket-new-subject");
        if (subject) subject.focus();
      }
    }
    list.addEventListener("click", function (e) {
      var link = e.target.closest && e.target.closest("[data-create-ticket]");
      if (!link) return;
      e.preventDefault();
      setFormOpen(true);
    });
    if (toggle) toggle.addEventListener("click", function () {
      setFormOpen(form && form.classList.contains("hidden"));
    });
    var cancel = document.getElementById("my-ticket-new-cancel");
    if (cancel) cancel.addEventListener("click", function () {
      setFormOpen(false);
      if (toggle) toggle.focus();
    });
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var error = document.getElementById("my-ticket-new-error");
      var success = document.getElementById("my-ticket-new-success");
      if (error) error.classList.add("hidden");
      if (success) success.classList.add("hidden");
      var val = function (id) {
        var el = document.getElementById(id);
        return el ? el.value.trim() : "";
      };
      if (!val("my-ticket-new-subject") || !val("my-ticket-new-message")) {
        if (error) {
          error.textContent = "Please add a subject and describe your request.";
          error.classList.remove("hidden");
        }
        return;
      }
      var btn = document.getElementById("my-ticket-new-submit");
      if (btn) btn.disabled = true;
      api(bp("/api/me/tickets"), {
        method: "POST",
        body: {
          subject: val("my-ticket-new-subject"),
          department: val("my-ticket-new-department"),
          category: val("my-ticket-new-category"),
          priority: val("my-ticket-new-priority"),
          description: val("my-ticket-new-message"),
          website: val("my-ticket-new-website")
        }
      }).then(function (data) {
        if (success) {
          success.innerHTML = "Thank you — your ticket " +
            esc(data.reference || "") + " has been created. " +
            '<a class="font-semibold underline" href="' +
            esc(myTicketHref(data.ticket || {})) + '">Open your ticket</a>';
          success.classList.remove("hidden");
        }
        toast("Ticket created" + (data.reference ? " (" + data.reference + ")" : ""));
        form.reset();
        state.page = 1;
        load();
      }).catch(function (err) {
        if (error) {
          error.textContent = (err && err.message) ||
            "Your ticket could not be created. Please try again.";
          error.classList.remove("hidden");
        }
      }).then(function () { if (btn) btn.disabled = false; });
    });
    load();
  }

  function wireMyTicketPage() {
    var detail = document.getElementById("my-ticket-detail");
    if (!detail || detail._myTicketBound) return;
    detail._myTicketBound = true;
    var statusLine = document.getElementById("my-ticket-status-line");
    var id = params.get("id") || "";
    if (!/^\d+$/.test(id)) {
      if (statusLine) {
        statusLine.innerHTML = 'We could not find that ticket. ' +
          '<a class="font-semibold text-brand hover:underline" href="' +
          esc(bp("/my-tickets.html")) + '">Back to My Tickets</a>';
      }
      return;
    }
    var current = null;
    function detailRow(label, valueHtml) {
      return "<div><dt class=\"th-ticket-meta font-semibold uppercase\" " +
        'style="letter-spacing:.04em">' + esc(label) + '</dt><dd class="mt-1 text-lg text-gray-800">' +
        valueHtml + "</dd></div>";
    }
    function render(t) {
      current = t;
      document.title = t.subject + " (" + t.reference + ") — My Tickets — TownHall";
      var title = document.getElementById("my-ticket-title");
      if (title) title.textContent = t.subject;
      var ref = document.getElementById("my-ticket-reference");
      if (ref) {
        ref.innerHTML = "Ticket " + esc(t.reference) + " · " +
          myTicketStatusPill(t) +
          ' <span class="th-ticket-pill th-ticket-pill-priority">' +
          esc(t.priorityLabel || t.priority || "") + " priority</span>";
      }
      var details = document.getElementById("my-ticket-details");
      if (details) {
        details.innerHTML =
          detailRow("Status", esc(t.statusLabel || t.status || "")) +
          detailRow("Priority", esc(t.priorityLabel || t.priority || "")) +
          detailRow("Department", esc(t.department || "—")) +
          detailRow("Category", esc(t.category || "—")) +
          detailRow("Member", esc(t.memberName || "") +
            (t.memberEmail ? '<br><span class="th-ticket-meta">' +
              esc(t.memberEmail) + "</span>" : "")) +
          detailRow("Assigned to", t.assigneeName
            ? esc(t.assigneeName) + ' <span class="th-ticket-employee-label">Employee</span>'
            : "Not assigned yet") +
          detailRow("Created", esc(myTicketDate(t.createdAt))) +
          detailRow("Last activity", esc(myTicketDate(t.lastReplyAt || t.updatedAt))) +
          (t.resolvedAt ? detailRow("Resolved", esc(myTicketDate(t.resolvedAt))) : "") +
          (t.closedAt ? detailRow("Closed", esc(myTicketDate(t.closedAt))) : "");
      }
      var messages = document.getElementById("my-ticket-messages");
      if (messages) {
        var rows = (t.messages || []).filter(function (m) {
          return m.kind !== "INTERNAL_NOTE";
        });
        messages.innerHTML = rows.length ? rows.map(function (m) {
          var employee = m.isEmployee || m.kind === "PUBLIC_REPLY";
          var kindLabel = m.kind === "REQUESTER_MESSAGE" ? "Member"
            : m.kind === "SYSTEM" ? "Update" : "Reply";
          return '<article class="th-ticket-reply' +
            (employee ? " th-ticket-reply-employee" : "") + '">' +
            '<img class="th-ticket-reply-avatar" src="' +
              esc(profilePhotoUrl(m.authorAvatar)) + '" alt="" ' +
              'onerror="this.onerror=null;this.src=\'' +
              esc(bp("/images/avatar-default.svg")) + '\'" />' +
            '<div class="min-w-0 flex-1">' +
              '<p class="font-bold text-gray-900">' + esc(m.authorName || "") + "</p>" +
              (employee
                ? '<p><span class="th-ticket-employee-label">Employee</span></p>'
                : "") +
              '<p class="th-ticket-meta mt-1">' + esc(kindLabel) + " · " +
                esc(myTicketDate(m.createdAt)) + "</p>" +
              '<div class="th-ticket-body mt-3">' + esc(m.body || "") + "</div>" +
            "</div></article>";
        }).join("") : '<p class="text-gray-600">No messages yet.</p>';
      }
      var closeBtn = document.getElementById("my-ticket-close");
      var reopenBtn = document.getElementById("my-ticket-reopen");
      var finished = t.status === "CLOSED" || t.status === "RESOLVED";
      if (closeBtn) closeBtn.classList.toggle("hidden", t.status === "CLOSED");
      if (reopenBtn) reopenBtn.classList.toggle("hidden", !finished);
      var note = document.getElementById("my-ticket-reply-note");
      if (note) {
        note.textContent = finished
          ? "This ticket is " + (t.statusLabel || t.status).toLowerCase() +
            ". Replying reopens it, or use Reopen Ticket above."
          : "Your reply is added to this ticket and the team is emailed.";
      }
      detail.classList.remove("hidden");
      if (statusLine) statusLine.textContent = "";
    }
    function load() {
      api(bp("/api/me/tickets/") + encodeURIComponent(id))
        .then(function (data) { render(data.ticket); })
        .catch(function (err) {
          if (statusLine) {
            statusLine.innerHTML = esc((err && err.message) ||
              "This ticket could not be loaded.") +
              ' <a class="font-semibold text-brand hover:underline" href="' +
              esc(bp("/my-tickets.html")) + '">Back to My Tickets</a>';
          }
        });
    }
    var form = document.getElementById("my-ticket-reply-form");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var bodyEl = document.getElementById("my-ticket-reply-body");
      var error = document.getElementById("my-ticket-reply-error");
      var success = document.getElementById("my-ticket-reply-success");
      if (error) error.classList.add("hidden");
      if (success) success.classList.add("hidden");
      var text = bodyEl ? bodyEl.value.trim() : "";
      if (!text) {
        if (error) {
          error.textContent = "Please write your reply first.";
          error.classList.remove("hidden");
        }
        return;
      }
      var btn = document.getElementById("my-ticket-reply-submit");
      if (btn) btn.disabled = true;
      api(bp("/api/me/tickets/") + encodeURIComponent(id) + "/messages", {
        method: "POST", body: { body: text }
      }).then(function (data) {
        if (bodyEl) bodyEl.value = "";
        render(data.ticket);
        if (success) {
          success.textContent = "Thank you — your reply was added and our team has been notified by email.";
          success.classList.remove("hidden");
        }
        toast("Reply added to your ticket");
      }).catch(function (err) {
        if (error) {
          error.textContent = (err && err.message) ||
            "Your reply could not be sent. Please try again.";
          error.classList.remove("hidden");
        }
      }).then(function () { if (btn) btn.disabled = false; });
    });
    function ticketAction(action, btn) {
      if (btn) btn.disabled = true;
      api(bp("/api/me/tickets/") + encodeURIComponent(id), {
        method: "PATCH", body: { action: action }
      }).then(function (data) {
        render(data.ticket);
        toast(action === "close" ? "Ticket closed" : "Ticket reopened");
      }).catch(function (err) {
        fail(err, action === "close"
          ? "The ticket could not be closed."
          : "The ticket could not be reopened.");
      }).then(function () { if (btn) btn.disabled = false; });
    }
    var closeBtn = document.getElementById("my-ticket-close");
    if (closeBtn) closeBtn.addEventListener("click", function () {
      ticketAction("close", closeBtn);
    });
    var reopenBtn = document.getElementById("my-ticket-reopen");
    if (reopenBtn) reopenBtn.addEventListener("click", function () {
      ticketAction("reopen", reopenBtn);
    });
    load();
  }

  /* ---------------- newsletter footer form ----------------
     Stores the email for Admin > Newsletter > View Email List,
     opens a support ticket and emails the Newsletter Settings
     reply (POST /api/newsletter). Present in the footer of the
     client pages; wired on every page that has it. */
  function wireNewsletterForm() {
    var form = document.getElementById("newsletter-form");
    if (!form || form._newsletterBound) return;
    form._newsletterBound = true;
    var emailEl = document.getElementById("newsletter-email");
    if (user && emailEl && !emailEl.value) emailEl.value = user.email || "";
    function showError(msg) {
      var el = document.getElementById("newsletter-error");
      if (!el) return;
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    function showSuccess(msg) {
      var el = document.getElementById("newsletter-success");
      if (!el) return;
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    api(bp("/api/newsletter")).then(function (cfg) {
      if (cfg && cfg.enabled === false) {
        var block = form.closest("[data-newsletter-block]");
        if (block) block.classList.add("hidden");
      }
    }).catch(function () { /* form still submits; server validates */ });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      showError("");
      showSuccess("");
      var email = emailEl ? emailEl.value.trim() : "";
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showError("Please enter a valid email address.");
        if (emailEl) emailEl.focus();
        return;
      }
      var honeypot = document.getElementById("newsletter-website");
      var btn = document.getElementById("newsletter-submit");
      if (btn) btn.disabled = true;
      api(bp("/api/newsletter"), {
        method: "POST",
        body: {
          email: email,
          pageUrl: window.location.pathname,
          website: honeypot ? honeypot.value.trim() : ""
        }
      }).then(function (data) {
        if (data.alreadySubscribed) {
          showSuccess("You're already subscribed with " + email +
            " — no need to sign up again." +
            (data.mail && data.mail.replySent
              ? " A confirmation email was sent immediately."
              : ""));
        } else {
          showSuccess("Thank you — " + email + " has been added to our " +
            "newsletter list." +
            (data.mail && data.mail.replySent
              ? " A confirmation email was sent immediately."
              : "") +
            (data.mailchimp && data.mailchimp.status === "pending"
              ? " Please also click the confirmation link Mailchimp emails you to finish subscribing there."
              : ""));
          toast("Subscribed to the newsletter");
        }
        if (emailEl && !user) emailEl.value = "";
      }).catch(function (err) {
        showError((err && err.message) ||
          "Your signup could not be saved. Please check your email address and try again.");
      }).then(function () { if (btn) btn.disabled = false; });
    });
  }

  /* ---------------- newsletter unsubscribe page ----------------
     The reply email links here with ?token=…; nothing happens
     until the button is clicked, so mail scanners prefetching the
     link cannot unsubscribe anyone. */
  function wireNewsletterUnsubscribe() {
    var btn = document.getElementById("newsletter-unsubscribe-btn");
    if (!btn || btn._newsletterBound) return;
    btn._newsletterBound = true;
    function show(id, msg) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    btn.addEventListener("click", function () {
      show("newsletter-unsubscribe-error", "");
      show("newsletter-unsubscribe-success", "");
      btn.disabled = true;
      api(bp("/api/newsletter/unsubscribe"), {
        method: "POST",
        body: { token: params.get("token") || "" }
      }).then(function (data) {
        show("newsletter-unsubscribe-success",
          (data.alreadyUnsubscribed
            ? data.email + " was already unsubscribed from our newsletter."
            : data.email + " has been unsubscribed from our newsletter.") +
          " You can subscribe again at any time using the form at the bottom of the website.");
        btn.classList.add("hidden");
      }).catch(function (err) {
        show("newsletter-unsubscribe-error", (err && err.message) ||
          "This unsubscribe link could not be used. Please use the link from your newsletter email.");
        btn.disabled = false;
      });
    });
  }

  /* ---------------- member login ---------------- */
  function wireLoginPage() {
    var form = document.getElementById("login-form");
    if (!form) return;
    var identity = document.getElementById("login-identity");
    var password = document.getElementById("login-password");
    var submitBtn = $('button[type="submit"]', form);
    var errorEl = document.createElement("p");
    errorEl.className =
      "hidden rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-lg font-semibold text-red-700";
    errorEl.setAttribute("role", "alert");
    form.insertBefore(errorEl, form.firstChild);
    function showError(msg) {
      errorEl.textContent = msg || "";
      errorEl.classList.toggle("hidden", !msg);
    }
    // Arriving from a vote button while non-sessioned.
    if (params.get("reason") === "vote") {
      var voteNoticeEl = document.createElement("p");
      voteNoticeEl.className =
        "rounded-xl border border-[#7fa8cf] bg-[#dbe9f3] px-5 py-4 text-lg font-semibold text-brand-dark";
      voteNoticeEl.setAttribute("role", "status");
      voteNoticeEl.textContent =
        "Please log in to vote. After signing in you will return to the page you were on.";
      form.insertBefore(voteNoticeEl, form.firstChild);
    }
    // Arriving from a completed password reset (reset-password.html).
    if (params.get("reset") === "1") {
      var noticeEl = document.createElement("p");
      noticeEl.className =
        "rounded-xl border border-[#7fa8cf] bg-[#dbe9f3] px-5 py-4 text-lg font-semibold text-brand-dark";
      noticeEl.setAttribute("role", "status");
      noticeEl.textContent =
        "Your password has been reset. Please log in with your new password.";
      form.insertBefore(noticeEl, form.firstChild);
    }
    // "Join Now" links to register.html and "Forgot Password?" to
    // forgot-password.html — plain navigation, no in-page toggle.
    form.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        showError("");
        var idVal = identity ? identity.value.trim() : "";
        var pw = password ? password.value : "";
        if (!idVal || !pw) {
          showError("Please enter your email/username and password.");
          return;
        }
        if (submitBtn) submitBtn.disabled = true;
        var next = params.get("next");
        var dest = safeNext(next, "/member-profile.html");
        var rememberBox = form.querySelector('input[type="checkbox"]');
        var attempt = function (totpCode) {
          return api(bp("/api/auth/login"), {
            method: "POST",
            body: { identity: idVal, password: pw, totpCode: totpCode || "",
              remember: rememberBox ? rememberBox.checked : true },
          });
        };
        attempt("")
          .catch(function (err) {
            if (err && err.data && err.data.code === "TOTP_REQUIRED") {
              var code = window.prompt(
                "Enter the 6-digit code from your authenticator app (or a backup recovery code):"
              );
              if (code) return attempt(code.trim());
            }
            throw err;
          })
          .then(function () {
            window.location.href = dest;
          })
          .catch(function (err) {
            showError(err.message || "Could not sign you in.");
            if (submitBtn) submitBtn.disabled = false;
          });
      },
      true
    );
    if (user) {
      toast("You are already signed in as " + (user.name || user.email) + ".");
    }
  }

  /* ---------------- registration (register.html) ---------------- */
  function wireRegisterPage() {
    var form = document.getElementById("register-form");
    if (!form) return;
    var name = document.getElementById("register-name");
    var email = document.getElementById("register-email");
    var password = document.getElementById("register-password");
    var confirm = document.getElementById("register-confirm-password");
    var submitBtn = document.getElementById("register-submit");
    var errorEl = document.getElementById("register-error");
    var noticeEl = document.getElementById("register-notice");
    function showError(msg, field) {
      if (errorEl) {
        errorEl.textContent = msg || "";
        errorEl.classList.toggle("hidden", !msg);
      }
      [name, email, password, confirm].forEach(function (input) {
        if (input) input.removeAttribute("aria-invalid");
      });
      if (msg && field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    }
    if (user && noticeEl) {
      noticeEl.textContent =
        "You are already signed in as " + (user.name || user.email) +
        ". Creating a new account below will sign you in as that member instead.";
      noticeEl.classList.remove("hidden");
    }
    form.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        showError("");
        var nameVal = name ? name.value.trim() : "";
        var emailVal = email ? email.value.trim() : "";
        var pw = password ? password.value : "";
        var pw2 = confirm ? confirm.value : "";
        if (!nameVal) {
          showError("Please enter your full name.", name);
          return;
        }
        if (!emailVal) {
          showError("Please enter your e-mail address.", email);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          showError("Please enter a valid e-mail address.", email);
          return;
        }
        if (!pw) {
          showError("Please choose a password.", password);
          return;
        }
        if (pw.length < 8) {
          showError("Password must be at least 8 characters.", password);
          return;
        }
        if (pw2 !== pw) {
          showError("Passwords do not match.", confirm);
          return;
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Creating account…";
        }
        // The API creates a MEMBER account and signs the new member in.
        api(bp("/api/auth/register"), {
          method: "POST",
          body: { name: nameVal, email: emailVal, password: pw,
            confirmPassword: pw2 },
        })
          .then(function () {
            var next = params.get("next");
            window.location.href = safeNext(next, "/member-profile.html");
          })
          .catch(function (err) {
            // 409 = duplicate e-mail; the API message points at login /
            // forgot-password. Keep the typed name/e-mail, clear passwords.
            showError(
              (err && err.message) ||
                "Could not create your account. Please try again.",
              err && err.status === 409 ? email : null
            );
            if (password) password.value = "";
            if (confirm) confirm.value = "";
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Join Now";
            }
          });
      },
      true
    );
  }

  /* ---------------- forgot password (forgot-password.html) ---------------- */
  function wireForgotPasswordPage() {
    var form = document.getElementById("forgot-password-form");
    if (!form) return;
    var email = document.getElementById("forgot-email");
    var submitBtn = document.getElementById("forgot-submit");
    var errorEl = document.getElementById("forgot-error");
    var noticeEl = document.getElementById("forgot-notice");
    function showError(msg, field) {
      if (errorEl) {
        errorEl.textContent = msg || "";
        errorEl.classList.toggle("hidden", !msg);
      }
      if (email) email.removeAttribute("aria-invalid");
      if (msg && field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    }
    function showNotice(msg) {
      if (!noticeEl) return;
      noticeEl.textContent = msg || "";
      noticeEl.classList.toggle("hidden", !msg);
    }
    form.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        showError("");
        showNotice("");
        var emailVal = email ? email.value.trim() : "";
        if (!emailVal) {
          showError("Please enter your e-mail address.", email);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          showError("Please enter a valid e-mail address.", email);
          return;
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Sending…";
        }
        api(bp("/api/auth/forgot-password"), {
          method: "POST",
          body: { email: emailVal },
        })
          .then(function (r) {
            // Same generic message whether or not the account exists
            // (no enumeration). devResetUrl only ever appears behind
            // the server's non-production PASSWORD_RESET_DEV_TOKEN gate.
            var msg =
              (r && r.message) ||
              "If an account exists for that e-mail address, a password " +
                "reset link has been sent.";
            if (r && r.devResetUrl) {
              msg +=
                " Dev only (email not wired): " + r.devResetUrl;
            }
            showNotice(msg);
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Send Reset Link";
            }
          })
          .catch(function (err) {
            showError(
              (err && err.message) ||
                "Could not send a reset link. Please try again."
            );
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Send Reset Link";
            }
          });
      },
      true
    );
  }

  /* ---------------- reset password (reset-password.html) ---------------- */
  function wireResetPasswordPage() {
    var form = document.getElementById("reset-password-form");
    if (!form) return;
    var password = document.getElementById("reset-password");
    var confirm = document.getElementById("reset-confirm-password");
    var submitBtn = document.getElementById("reset-submit");
    var errorEl = document.getElementById("reset-error");
    var token = params.get("token") || "";
    function showError(msg, field) {
      if (errorEl) {
        errorEl.textContent = msg || "";
        errorEl.classList.toggle("hidden", !msg);
      }
      [password, confirm].forEach(function (input) {
        if (input) input.removeAttribute("aria-invalid");
      });
      if (msg && field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    }
    if (!token) {
      showError(
        "This page needs the reset link from your e-mail. " +
          "Please request a new link from the Forgot Password page."
      );
      if (submitBtn) submitBtn.disabled = true;
      return;
    }
    form.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        showError("");
        var pw = password ? password.value : "";
        var pw2 = confirm ? confirm.value : "";
        if (!pw) {
          showError("Please enter a new password.", password);
          return;
        }
        if (pw.length < 8) {
          showError("Password must be at least 8 characters.", password);
          return;
        }
        if (pw2 !== pw) {
          showError("Passwords do not match.", confirm);
          return;
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Resetting…";
        }
        api(bp("/api/auth/reset-password"), {
          method: "POST",
          body: { token: token, password: pw, confirmPassword: pw2 },
        })
          .then(function (r) {
            window.location.href =
              (r && r.redirect) || bp("/login.html?reset=1");
          })
          .catch(function (err) {
            showError(
              (err && err.message) ||
                "Could not reset your password. Please try again."
            );
            if (password) password.value = "";
            if (confirm) confirm.value = "";
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Set New Password";
            }
          });
      },
      true
    );
  }

  /* ---------------- admin login ---------------- */
  function wireAdminLoginPage() {
    var form = document.getElementById("admin-login-form");
    if (!form) return;
    var email = document.getElementById("admin-login-email");
    var password = document.getElementById("admin-login-password");
    var remember = document.getElementById("admin-login-remember");
    var submitBtn = document.getElementById("admin-login-submit");
    var errorEl = document.getElementById("admin-login-error");
    var noticeEl = document.getElementById("admin-login-notice");
    var ADMIN_ROLES = ["ADMIN", "BOARD", "MODERATOR"];
    function showError(msg, field) {
      if (errorEl) {
        errorEl.textContent = msg || "";
        errorEl.classList.toggle("hidden", !msg);
      }
      [email, password].forEach(function (input) {
        if (input) input.removeAttribute("aria-invalid");
      });
      if (msg && field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    }
    function showNotice(msg) {
      if (!noticeEl) return;
      noticeEl.textContent = msg || "";
      noticeEl.classList.toggle("hidden", !msg);
    }
    // Only ever return to an admin page after admin sign-in.
    function dest() {
      var next = params.get("next") || "";
      return /^\/admin\/[a-z0-9._/-]+$/i.test(next) && next.indexOf("..") === -1
        ? next
        : bp("/admin/index.html");
    }
    if (user && ADMIN_ROLES.indexOf(user.role) !== -1) {
      // Server normally redirects this case; keep the client in step.
      window.location.replace(dest());
      return;
    }
    if (user) {
      showNotice(
        "You are signed in as " + (user.name || user.email) + " (" +
          String(user.role || "MEMBER").toLowerCase() +
          "), which does not have administrator access. Sign in below with " +
          "an Admin, Board, or Moderator account, or use the member login."
      );
    } else if (params.get("next")) {
      showNotice("Please sign in with an administrator account to continue to the admin dashboard.");
    }
    form.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        showError("");
        var emailVal = email ? email.value.trim() : "";
        var pw = password ? password.value : "";
        if (!emailVal) {
          showError("Please enter your admin e-mail address.", email);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          showError("Please enter a valid e-mail address.", email);
          return;
        }
        if (!pw) {
          showError("Please enter your password.", password);
          return;
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Signing in…";
        }
        var attemptAdmin = function (totpCode) {
          return api(bp("/api/auth/admin-login"), {
            method: "POST",
            body: {
              email: emailVal,
              password: pw,
              totpCode: totpCode || "",
              remember: remember ? remember.checked : true,
            },
          });
        };
        attemptAdmin("")
          .catch(function (err) {
            if (err && err.data && err.data.code === "TOTP_REQUIRED") {
              var code = window.prompt(
                "Enter the 6-digit code from your authenticator app (or a backup recovery code):"
              );
              if (code) return attemptAdmin(code.trim());
            }
            throw err;
          })
          .then(function (r) {
            var role = r && r.user && r.user.role;
            if (ADMIN_ROLES.indexOf(role) === -1) {
              // Defence in depth: the API already refuses non-admins
              // before issuing a session.
              showError(
                "This account does not have administrator access. Admin " +
                  "sign-in is limited to Admin, Board, and Moderator " +
                  "accounts — please use the member login instead."
              );
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = "Sign in to Admin";
              }
              return;
            }
            window.location.href = dest();
          })
          .catch(function (err) {
            showError(
              (err && err.message) || "Could not sign you in. Please try again.",
              err && err.status === 401 ? password : null
            );
            if (password) password.value = "";
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Sign in to Admin";
            }
          });
      },
      true
    );
  }

  /* ---------------- policy pages ---------------- */
  function wirePolicyPage() {
    var slugs = {
      "privacy.html": "privacy",
      "terms-of-service.html": "terms-of-service",
      "cookie-policy.html": "cookie-policy",
      "privacy-public.html": "privacy",
      "terms-of-service-public.html": "terms-of-service",
      "cookie-policy-public.html": "cookie-policy",
    };
    var slug = slugs[page];
    if (!slug) return;
    var main = $("main");
    if (!main) return;
    api(bp("/api/policies/") + encodeURIComponent(slug))
      .then(function (r) {
        var policy = r.policy;
        if (!policy || !policy.body) return;
        var h1 = $("h1");
        var headingInMain = !!(h1 && main.contains(h1));
        var isPublicPolicy = /-public\.html$/.test(page);
        var rewritePublicLegalLinks = function () {
          if (!isPublicPolicy) return;
          $$("a[href]", main).forEach(function (a) {
            var href = a.getAttribute("href") || "";
            var map = {
              "privacy.html": "privacy-public.html",
              "/privacy.html": "/privacy-public.html",
              "terms-of-service.html": "terms-of-service-public.html",
              "/terms-of-service.html": "/terms-of-service-public.html",
              "cookie-policy.html": "cookie-policy-public.html",
              "/cookie-policy.html": "/cookie-policy-public.html",
            };
            if (map[href]) a.setAttribute("href", map[href]);
          });
        };
        if (h1 && policy.title) h1.textContent = policy.title;
        document.title = (policy.title || document.title) + " — TownHall";
        var updated = $$("p", main).filter(function (p) {
          return p.textContent.indexOf("Last updated:") === 0;
        })[0];
        // Capture the template's own classes before swapping the body.
        var h2Class =
          ($("h2", main) || {}).className ||
          "text-2xl font-bold text-brand md:text-3xl";
        var pClass =
          ($$("p", main).filter(function (p) {
            return p !== updated;
          })[0] || {}).className ||
          "mt-4 text-lg leading-relaxed text-gray-600";
        var sectionClass = ($("section", main) || {}).className || "mt-10";
        main.innerHTML = "";
        if (headingInMain) main.appendChild(h1);
        if (updated) {
          updated.textContent =
            "Last updated: " + fmtDate(policy.updatedAt);
          main.appendChild(updated);
        }
        var body = String(policy.body);
        if (/<(p|h2|h3|ul|ol|li)[\s>]/i.test(body)) {
          var renderPolicy = function () {
            var clean = window.TownHallBlogHtml
              ? window.TownHallBlogHtml.sanitize(body) : "";
            var doc = new DOMParser().parseFromString(clean, "text/html");
            $$("*", doc.body).forEach(function (el) {
              if (el.tagName === "H2" || el.tagName === "H3") el.className = h2Class;
              else if (el.tagName === "P") el.className = pClass;
              else if (el.tagName === "UL" || el.tagName === "OL")
                el.className = "mt-4 list-disc space-y-2 pl-6 text-lg leading-relaxed text-gray-600";
              else if (el.tagName === "SECTION") el.className = sectionClass;
            });
            while (doc.body.firstChild) main.appendChild(doc.body.firstChild);
            rewritePublicLegalLinks();
          };
          if (window.TownHallBlogHtml) renderPolicy();
          else {
            var script = document.createElement("script");
            script.src = bp("/js/blog-html.js");
            script.onload = renderPolicy;
            script.onerror = renderPolicy;
            document.head.appendChild(script);
          }
          return;
        }
        // Plain text / light markdown: "## Heading" or "1. Heading" lines
        // become template sections; other blocks become paragraphs.
        var blocks = body.split(/\n\s*\n/);
        var currentSection = null;
        blocks.forEach(function (block) {
          var text = block.trim();
          if (!text) return;
          var lines = text.split("\n").map(function (l) {
            return l.trim();
          });
          var headingMatch = lines[0].match(/^(?:#{1,3}\s+|\d+\.\s+)(.+)$/);
          if (headingMatch && lines[0].length < 90) {
            currentSection = document.createElement("section");
            currentSection.className = sectionClass;
            var h2 = document.createElement("h2");
            h2.className = h2Class;
            h2.textContent = lines[0].replace(/^#{1,3}\s+/, "");
            currentSection.appendChild(h2);
            main.appendChild(currentSection);
            lines = lines.slice(1);
            if (!lines.join(" ").trim()) return;
            text = lines.join(" ");
          }
          var parent = currentSection || main;
          if (lines.every(function (l) { return /^[-*]\s+/.test(l); }) && lines.length > 1) {
            var ul = document.createElement("ul");
            ul.className =
              "mt-4 list-disc space-y-2 pl-6 text-lg leading-relaxed text-gray-600";
            lines.forEach(function (l) {
              var li = document.createElement("li");
              li.textContent = l.replace(/^[-*]\s+/, "");
              ul.appendChild(li);
            });
            parent.appendChild(ul);
          } else {
            var p = document.createElement("p");
            p.className = pClass;
            p.innerHTML = esc(text.replace(/\n/g, " ")).replace(
              /\*\*([^*]+)\*\*/g,
              "<strong>$1</strong>"
            );
            parent.appendChild(p);
          }
        });
        rewritePublicLegalLinks();
      })
      .catch(function () {});
  }

  /* ---------------- project management (PMS) ---------------- */
  function issueKey(prefix, id) {
    return prefix + "-" + id;
  }
  /* Ticket link target: the ticket's individual project page. Backlog
   * tickets carry ?ticket=BKL-<id> so that page can show the ticket;
   * with a projectId it opens that project, without one the page
   * resolves the ticket itself (and its project, if it has since been
   * linked) instead of the old dead "#" href. Project rows (PRO-<id>)
   * link straight to their own project page. */
  function ticketHref(item, key) {
    var base = "/project-management-individual-page.html";
    if (/^PRO-/.test(key))
      return base + "?id=" + encodeURIComponent(item.projectId || item.id);
    var ticket = "?ticket=" + encodeURIComponent(key);
    return item.projectId
      ? base + "?id=" + encodeURIComponent(item.projectId) + "&" + ticket.slice(1)
      : base + ticket;
  }
  function fillIssueRow(row, item, keyPrefix) {
    var key = item.key || issueKey(keyPrefix, item.id);
    var checkbox = $('input[type="checkbox"]', row);
    if (checkbox) checkbox.setAttribute("aria-label", "Select " + key);
    var link = $("a", row);
    if (link) {
      link.textContent = key;
      link.href = ticketHref(item, key);
      link.setAttribute(
        "aria-label",
        "Open " + key + (item.title || item.name ? ": " + (item.title || item.name) : "")
      );
      link.classList.toggle(
        "line-through",
        item.status === "DONE" || item.status === "COMPLETED"
      );
    }
    var title = $$("span", row).filter(function (s) {
      return s.className.indexOf("basis-full") !== -1;
    })[0];
    if (title) {
      title.textContent = item.title || item.name || "";
      // Backlog rows name their project, so the list reads as work
      // grouped by sprint and belonging to a project page.
      var projectName = item.projectName || (item.project && item.project.name);
      if (projectName && keyPrefix === "BKL") {
        var sub = document.createElement("span");
        sub.className = "block text-base font-normal text-gray-600";
        sub.textContent = "Project: " + projectName;
        title.appendChild(sub);
      }
    }
    var badge = $$("span", row).filter(function (s) {
      return s.className.indexOf("ml-auto") !== -1;
    })[0];
    if (badge) {
      badge.textContent = String(item.status || "").replace(/_/g, " ");
      var done = item.status === "DONE" || item.status === "COMPLETED";
      badge.classList.remove("bg-[#dbeafe]", "bg-[#d1fae5]");
      badge.classList.add(done ? "bg-[#d1fae5]" : "bg-[#dbeafe]");
    }
    return row;
  }
  function renderIssueSections(container, groups) {
    // groups: [{title, dateLabel, items, keyPrefix}]
    var sections = $$(":scope > section", container);
    if (!sections.length) return;
    var pattern = sections[0].cloneNode(true);
    container.innerHTML = "";
    groups.forEach(function (group) {
      var section = pattern.cloneNode(true);
      section.setAttribute("aria-label", group.title);
      var h3 = $("h3", section);
      if (h3)
        h3.innerHTML =
          esc(group.title) +
          ' <span class="font-normal">(' +
          (group.totalCount != null ? group.totalCount : group.items.length) +
          " Issues)</span>";
      var dateP = $$("p", section).filter(function (p) {
        return p.textContent.indexOf("DATE:") !== -1;
      })[0];
      if (dateP) {
        if (group.dateLabel || group.metaLabel)
          dateP.innerHTML =
            (group.dateLabel
              ? '<span class="font-bold">DATE:</span> ' + esc(group.dateLabel)
              : "") +
            (group.metaLabel
              ? (group.dateLabel ? " · " : "") + esc(group.metaLabel)
              : "");
        else dateP.style.display = "none";
      }
      var listBox = $$("div", section).filter(function (d) {
        return d.className.indexOf("rounded-lg bg-white") !== -1;
      })[0];
      if (listBox) {
        var rows = $$(":scope > div", listBox);
        var rowPattern = rows.length ? rows[0].cloneNode(true) : null;
        listBox.innerHTML = "";
        if (!group.items.length) {
          emptyNote(listBox, "No issues.", "p", "py-4 text-lg text-gray-600");
        } else if (rowPattern) {
          group.items.forEach(function (item) {
            listBox.appendChild(
              fillIssueRow(rowPattern.cloneNode(true), item, group.keyPrefix)
            );
          });
        }
      }
      container.appendChild(section);
    });
  }
  /* Page through grouped issue sections (backlogs/releases): the flat
   * item list is sliced by page, group headings keep their full totals,
   * and groups with no items on this page are omitted. */
  function pageIssueGroups(groups, page, pageSize) {
    var start = (page - 1) * pageSize;
    var end = start + pageSize;
    var seen = 0;
    var out = [];
    var total = groups.reduce(function (n, g) {
      return n + g.items.length;
    }, 0);
    groups.forEach(function (group) {
      var items = group.items.slice(
        Math.max(0, start - seen),
        Math.max(0, end - seen)
      );
      var position = seen;
      seen += group.items.length;
      /* A group with no items (e.g. a just-created release) still gets
       * its section, on the page its position falls on — or the last
       * page when it trails the final item. */
      var emptyHere =
        !group.items.length &&
        ((position >= start && position < end) ||
          (position === total && end >= total));
      if (items.length || emptyHere)
        out.push({
          title: group.title,
          dateLabel: group.dateLabel,
          metaLabel: group.metaLabel,
          items: items,
          keyPrefix: group.keyPrefix,
          totalCount: group.items.length,
        });
    });
    return out;
  }
  function issueRowCapacity(container) {
    // Template issue rows each carry a checkbox.
    return Math.max(
      1,
      $$('input[type="checkbox"]', container).length || 10
    );
  }
  function wirePmsBoard() {
    var board = document.getElementById("board-list");
    if (!board) return;
    Promise.all([api(bp("/api/projects")), api(bp("/api/pms"))])
      .then(function (res) {
        var projects = res[0].projects || [];
        var pms = res[1] || {};
        // Status count boxes (To Do / in Progress / Code Review / Done)
        var byStatus = (pms.reports && pms.reports.tasksByStatus) || {};
        var counts = {
          "To Do": byStatus.TODO || 0,
          "in Progress": byStatus.IN_PROGRESS || 0,
          "Code Review": byStatus.REVIEW || byStatus.CODE_REVIEW || 0,
          Done: byStatus.DONE || 0,
        };
        $$("p").forEach(function (p) {
          var label = Object.keys(counts).filter(function (k) {
            return p.textContent.trim().endsWith(k);
          })[0];
          if (!label) return;
          var num = $("span.font-bold", p);
          if (num) num.textContent = String(counts[label]);
        });
        // Active sprint label + switcher options
        var sprints = pms.sprints || [];
        var active =
          sprints
            .filter(function (s) {
              return s.status === "ACTIVE";
            })
            .sort(function (a, b) {
              return String(b.startsAt || "").localeCompare(
                String(a.startsAt || "")
              );
            })[0] || sprints[0];
        $$("span").forEach(function (s) {
          if (s.textContent.indexOf("Active Sprint:") === 0 && active) {
            s.textContent =
              "Active Sprint: " +
              active.name +
              (active.startsAt ? " · " + fmtDate(active.startsAt) : "");
          }
        });
        var menu = $$("[data-dropdown-menu]").filter(function (m) {
          return m.textContent.indexOf("Release 1.1") !== -1;
        })[0];
        if (menu && sprints.length) {
          var optionPattern = $$("button", menu).filter(function (b) {
            return b.id !== "new-sprint-btn";
          })[0];
          if (optionPattern) {
            $$("button", menu)
              .filter(function (b) {
                return b.id !== "new-sprint-btn";
              })
              .forEach(function (b) {
                b.remove();
              });
            var hr = $("hr", menu);
            sprints.forEach(function (sprint) {
              var b = optionPattern.cloneNode(true);
              b.textContent = sprint.name;
              b.addEventListener("click", function () {
                $$("span").forEach(function (s) {
                  if (s.textContent.indexOf("Active Sprint:") === 0)
                    s.textContent =
                      "Active Sprint: " +
                      sprint.name +
                      (sprint.startsAt
                        ? " · " + fmtDate(sprint.startsAt)
                        : "");
                });
                renderBoard(
                  projects.filter(function (p) {
                    return !p.sprintId || p.sprintId === sprint.id;
                  })
                );
              });
              if (hr) menu.insertBefore(b, hr);
              else menu.appendChild(b);
            });
          }
        }
        var headings = $$("h3", board);
        var grids = $$(":scope > div.grid, :scope > div.mt-4.grid", board);
        function fillCard(card, item, isProject) {
          var h4 = $("h4", card);
          if (h4) {
            h4.innerHTML =
              esc(issueKey(isProject ? "PRO" : "BKL", item.id)) +
              ' <span class="font-semibold">(' +
              esc(prettyStatus(item.status)) +
              ")</span>";
          }
          var title = $$("p", card).filter(function (p) {
            return !p.querySelector("a");
          })[0];
          if (title) title.textContent = item.name || item.title || "";
          $$("a", card).forEach(function (a) {
            if (/read details/i.test(a.textContent)) {
              var pid = isProject ? item.id : item.projectId;
              a.href = pid
                ? "/project-management-individual-page.html?id=" + pid
                : "/inverted-project-management-system-backlogs.html";
            } else if (/github/i.test(a.textContent)) {
              a.href = "https://github.com/webhostingcoopteam/townhall";
              a.target = "_blank";
              a.rel = "noreferrer";
            }
          });
          return card;
        }
        function renderGrid(grid, items, isProject) {
          if (!grid) return;
          if (!grid.__thCardPattern) {
            var cards = $$("article", grid);
            if (!cards.length) return;
            grid.__thCardPattern = cards[0].cloneNode(true);
          }
          var pattern = grid.__thCardPattern;
          grid.innerHTML = "";
          if (!items.length) {
            emptyNote(grid, "Nothing here yet.", "p", "text-lg text-gray-600");
            return;
          }
          items.forEach(function (item) {
            grid.appendChild(fillCard(pattern.cloneNode(true), item, isProject));
          });
        }
        /* Board pagination (nav targets #board-list): each page shows
         * one template-grid-full of Current Projects plus one
         * template-full of Backlog cards across the remaining grids.
         * Page count covers whichever list is longer; sprint switching
         * re-filters projects and returns to page 1. */
        var backlog = pms.backlog || [];
        var rest = grids.slice(1);
        var projectCap = Math.max(
          1,
          grids[0] ? $$("article", grids[0]).length || 4 : 4
        );
        var backlogCaps = rest.map(function (grid) {
          return Math.max(1, $$("article", grid).length || 4);
        });
        var backlogCap = backlogCaps.reduce(function (a, b) {
          return a + b;
        }, 0) || 8;
        var boardState = { projects: projects };
        var boardPager = makePager(
          $('.pagination[data-target="#board-list"]'),
          1, // setTotal below is given a page count directly
          function () {
            renderPage();
          }
        );
        function renderPage() {
          var page = boardPager.page;
          renderGrid(
            grids[0],
            boardState.projects.slice(
              (page - 1) * projectCap,
              page * projectCap
            ),
            true
          );
          var slice = backlog.slice(
            (page - 1) * backlogCap,
            page * backlogCap
          );
          var at = 0;
          rest.forEach(function (grid, i) {
            renderGrid(grid, slice.slice(at, at + backlogCaps[i]), false);
            at += backlogCaps[i];
          });
        }
        function renderBoard(projectItems) {
          boardState.projects = projectItems;
          if (headings[0])
            headings[0].innerHTML =
              'Current Projects <span class="font-normal text-[#1d8bd1]">(' +
              projectItems.length +
              " Issues)</span>";
          if (headings[1])
            headings[1].innerHTML =
              'Backlog <span class="font-normal text-[#1d8bd1]">(' +
              (pms.backlogTotal != null ? pms.backlogTotal : backlog.length) +
              " Issues)</span>";
          boardPager.setTotal(
            Math.max(
              1,
              Math.ceil(projectItems.length / projectCap),
              Math.ceil(backlog.length / backlogCap)
            )
          );
          renderPage();
        }
        renderBoard(projects);
        var updated = $$("p", board).filter(function (p) {
          return p.textContent.indexOf("Last updated:") === 0;
        })[0];
        if (updated) {
          var latest = projects
            .map(function (p) {
              return p.updatedAt;
            })
            .filter(Boolean)
            .sort()
            .pop();
          if (latest)
            updated.textContent =
              "Last updated: " +
              new Date(latest).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              });
        }
      })
      .catch(function () {});
  }
  function wirePmsBacklogs() {
    var container = document.getElementById("backlog-list");
    if (!container) return;
    api(bp("/api/pms"))
      .then(function (pms) {
        var sprints = pms.sprints || [];
        var backlog = pms.backlog || [];
        var groups = sprints.map(function (sprint) {
          var items = backlog.filter(function (b) {
            return b.sprintId === sprint.id;
          });
          var projectIds = {};
          items.forEach(function (b) { if (b.projectId) projectIds[b.projectId] = true; });
          var meta = [
            sprint.startsAt && sprint.endsAt
              ? fmtDate(sprint.startsAt) + " – " + fmtDate(sprint.endsAt)
              : "",
            prettyStatus(sprint.status),
            Object.keys(projectIds).length
              ? Object.keys(projectIds).length +
                (Object.keys(projectIds).length === 1 ? " project" : " projects")
              : "",
          ].filter(Boolean).join(" · ");
          return {
            title: sprint.name + " Sprint",
            metaLabel: meta,
            items: items,
            keyPrefix: "BKL",
          };
        });
        var unassigned = backlog.filter(function (b) {
          return !b.sprintId;
        });
        if (unassigned.length || !groups.length)
          groups.push({
            title: "Backlog",
            items: unassigned.length ? unassigned : backlog,
            keyPrefix: "BKL",
          });
        groups = groups.filter(function (g) {
          return g.items.length;
        });
        var totalItems = groups.reduce(function (n, g) {
          return n + g.items.length;
        }, 0);
        var pageSize = issueRowCapacity(container);
        var pager = makePager(
          $('.pagination[data-target="#backlog-list"]'),
          pageSize,
          function () {
            renderIssueSections(
              container,
              pageIssueGroups(groups, pager.page, pageSize)
            );
          }
        );
        pager.setTotal(
          pms.backlogTotal != null ? pms.backlogTotal : totalItems
        );
        renderIssueSections(
          container,
          pageIssueGroups(groups, pager.page, pageSize)
        );
      })
      .catch(function () {});
  }
  function wirePmsReleases() {
    if (page !== "inverted-project-management-system-releases.html") return;
    var mainSection = $$("section").filter(function (s) {
      return s.getAttribute("aria-label") && /^Release /.test(s.getAttribute("aria-label"));
    })[0];
    if (!mainSection) return;
    var container = mainSection.parentNode;
    Promise.all([api(bp("/api/pms")), api(bp("/api/projects"))])
      .then(function (res) {
        var releases = res[0].releases || [];
        var backlog = res[0].backlog || [];
        var projects = res[1].projects || [];
        // renderIssueSections expects sections as direct children; the
        // release sections share a parent with other content, so wrap.
        var wrapper = document.createElement("div");
        container.insertBefore(wrapper, mainSection);
        $$("section", container)
          .filter(function (s) {
            return /^Release /.test(s.getAttribute("aria-label") || "");
          })
          .forEach(function (s) {
            wrapper.appendChild(s);
          });
        if (!releases.length) {
          /* Zero releases (e.g. all deleted in Admin > PMS): replace the
           * authored sections with an honest empty state in the same
           * section styling instead of leaving stale mockup releases. */
          var pattern = $$(":scope > section", wrapper)[0];
          wrapper.innerHTML = "";
          if (pattern) {
            var empty = pattern.cloneNode(true);
            empty.setAttribute("aria-label", "Releases");
            var h3 = $("h3", empty);
            if (h3) h3.textContent = "No releases yet";
            $$("p", empty).forEach(function (p) {
              if (p.textContent.indexOf("DATE:") !== -1)
                p.style.display = "none";
            });
            var listBox = $$("div", empty).filter(function (d) {
              return d.className.indexOf("rounded-lg bg-white") !== -1;
            })[0];
            if (listBox) {
              listBox.innerHTML = "";
              emptyNote(
                listBox,
                "No releases have been published yet. Releases created in the admin panel will appear here.",
                "p",
                "py-4 text-lg text-gray-600"
              );
            }
            wrapper.appendChild(empty);
          }
          return;
        }
        var groups = releases.map(function (release, i) {
          // Issues for a release: backlog slice per release (no release FK
          // in the schema). Tickets keep their backlog key (BKL-<id>, as
          // on the backlog page); only when there is no backlog at all do
          // projects stand in, keyed PRO-<id>. A release whose slice is
          // empty shows "No issues." rather than a repeated project list.
          var per = Math.max(1, Math.ceil(backlog.length / releases.length));
          var items = backlog.slice(i * per, (i + 1) * per);
          if (!backlog.length)
            items = projects.map(function (p) {
              return {
                id: p.id,
                key: issueKey("PRO", p.id),
                title: p.name,
                status: p.status,
                projectId: p.id,
              };
            });
          var statusLabel =
            release.status === "RELEASED"
              ? "Completed"
              : release.status === "PLANNED"
                ? "Scheduled"
                : prettyStatus(release.status || "");
          return {
            title: release.name,
            dateLabel: release.releasedAt ? fmtDate(release.releasedAt) : "",
            metaLabel: [statusLabel, release.notes]
              .filter(Boolean)
              .join(" — "),
            items: items,
            keyPrefix: "BKL",
          };
        });
        // No pager in the releases template: generate one in the
        // template pagination style after the release sections.
        var totalItems = groups.reduce(function (n, g) {
          return n + g.items.length;
        }, 0);
        var pageSize = issueRowCapacity(wrapper);
        var nav = ensurePagerNav(wrapper, "Release pages");
        var pager = makePager(nav, pageSize, function () {
          renderIssueSections(
            wrapper,
            pageIssueGroups(groups, pager.page, pageSize)
          );
        });
        pager.setTotal(totalItems);
        renderIssueSections(
          wrapper,
          pageIssueGroups(groups, pager.page, pageSize)
        );
      })
      .catch(function () {});
  }
  function wirePmsReports() {
    if (page !== "inverted-project-management-system-reports.html") return;
    Promise.all([api(bp("/api/pms")), api(bp("/api/projects"))])
      .then(function (res) {
        var pms = res[0] || {};
        var projects = res[1].projects || [];
        var byProject = (pms.reports && pms.reports.projectsByStatus) || {};
        var byTask = (pms.reports && pms.reports.tasksByStatus) || {};
        var total = projects.length;
        var legend = {
          OPEN: (byProject.PLANNING || 0) + (byProject.OPEN || 0),
          "IN PROGRESS": byProject.IN_PROGRESS || 0,
          "QA TESTING": byProject.QA || byProject.REVIEW || 0,
          COMPLETED: byProject.COMPLETED || 0,
        };
        $$("li").forEach(function (li) {
          var label = Object.keys(legend).filter(function (k) {
            return li.textContent.indexOf(k) !== -1;
          })[0];
          if (!label) return;
          var nums = $$("span", li).filter(function (s) {
            return /^\d+%?$/.test(s.textContent.trim());
          });
          if (nums[0]) nums[0].textContent = String(legend[label]);
          if (nums[1])
            nums[1].textContent =
              (total ? Math.round((legend[label] / total) * 100) : 0) + "%";
        });
        $$("p, span").forEach(function (el) {
          if (/^\d+ Projects$/.test(el.textContent.trim()))
            el.textContent = total + " Projects";
          if (el.textContent.indexOf("Total:") !== -1 && /Projects/.test(el.textContent) && el.tagName === "P")
            el.innerHTML =
              '<span class="font-bold">Total:</span> ' + total + " Projects";
        });
        // Statistics numbers from task aggregates.
        var created = Object.keys(byTask).reduce(function (sum, k) {
          return sum + byTask[k];
        }, 0);
        var resolved = byTask.DONE || 0;
        var statValues = {
          today: created,
          week: created,
          month: created,
          "year-created": created,
          "year-resolved": resolved,
          total: created,
        };
        $$("[data-stat]").forEach(function (el) {
          var key = el.getAttribute("data-stat");
          if (statValues[key] !== undefined)
            el.textContent = String(statValues[key]);
        });
        // Update the existing Chart.js instances with real counts.
        if (window.Chart && window.Chart.getChart) {
          var statusCanvas = document.getElementById("statusChart");
          var statusChart = statusCanvas && window.Chart.getChart(statusCanvas);
          if (statusChart) {
            statusChart.data.datasets[0].data = [
              legend.OPEN,
              legend["IN PROGRESS"],
              legend["QA TESTING"],
              legend.COMPLETED,
            ];
            statusChart.update();
          }
          var statsCanvas = document.getElementById("statsChart");
          var statsChart = statsCanvas && window.Chart.getChart(statsCanvas);
          if (statsChart) {
            var months = statsChart.data.labels.length || 6;
            statsChart.data.datasets[0].data = Array(months).fill(
              Math.round(created / months)
            );
            if (statsChart.data.datasets[1])
              statsChart.data.datasets[1].data = Array(months).fill(
                Math.round(resolved / months)
              );
            statsChart.update();
          }
        }
        // Activity stream from projects.
        var activity = $('section[aria-label="Activity Stream"]');
        if (activity && projects.length) {
          var rows = $$("div.flex.items-start", activity);
          if (rows.length) {
            var pattern = rows[0].cloneNode(true);
            var extra = document.getElementById("activity-extra");
            var parent = rows[0].parentNode;
            rows.forEach(function (r) {
              r.remove();
            });
            projects.forEach(function (p, i) {
              var row = pattern.cloneNode(true);
              var links = $$("a", row);
              var owner =
                (p.owner && p.owner.name) || p.ownerLabel || "A member";
              if (links[0]) {
                links[0].textContent = owner.split(" ")[0];
                links[0].href = p.owner ? profileHrefFor(p.owner) : "#";
              }
              var verb =
                p.status === "COMPLETED"
                  ? "completed project on "
                  : "started progress on ";
              var textNode = Array.prototype.slice
                .call($("p", row).childNodes)
                .filter(function (n) {
                  return n.nodeType === 3 && n.textContent.trim();
                })[0];
              if (textNode) textNode.textContent = " " + verb;
              if (links[1]) {
                links[1].textContent =
                  issueKey("PRO", p.id) + " - " + p.name;
                links[1].href =
                  "/project-management-individual-page.html?id=" + p.id;
              }
              if (i < 4 || !extra) {
                if (extra) parent.insertBefore(row, extra);
                else parent.appendChild(row);
              } else extra.appendChild(row);
            });
          }
        }
      })
      .catch(function () {});
  }

  /* ---------------- individual project ---------------- */
  function wireProjectDetail() {
    if (page !== "project-management-individual-page.html") return;
    var id = params.get("id");
    /* Ticket links (releases/backlog) arrive as ?id=<projectId>&ticket=
     * BKL-<id>, or ?ticket=BKL-<id> alone when the backlog item has no
     * project yet. Resolve the ticket from /api/pms either way: it names
     * the project to open when ?id= is absent, and is shown in the
     * detail box so the click lands on that ticket, not just its
     * project. A ticket with no project renders as the detail itself. */
    var ticketParam = params.get("ticket") || "";
    var ticketId = Number(String(ticketParam).replace(/^[A-Za-z]+-/, ""));
    var ticketItem = null;
    var loadTicket = ticketId
      ? api(bp("/api/pms"))
          .then(function (pms) {
            ticketItem =
              (pms.backlog || []).filter(function (b) {
                return b.id === ticketId;
              })[0] || null;
            return ticketItem;
          })
          .catch(function () {
            return null;
          })
      : Promise.resolve(null);
    var load = loadTicket.then(function () {
      if (id) return id;
      if (ticketItem && ticketItem.projectId) return ticketItem.projectId;
      if (ticketItem) return null; /* unlinked ticket: render it below */
      return api(bp("/api/projects")).then(function (r) {
        return r.projects && r.projects[0] && r.projects[0].id;
      });
    });
    load
      .then(function (pid) {
        if (!pid) return null;
        return api(bp("/api/projects/") + encodeURIComponent(pid));
      })
      .then(function (r) {
        if ((!r || !r.project) && ticketItem && !ticketItem.projectId) {
          /* No project to open: the ticket is the individual page —
           * same detail box, honest "not linked to a project" values. */
          document.title =
            issueKey("BKL", ticketItem.id) +
            " — " +
            ticketItem.title +
            " — TownHall Projects";
          var box = $$("div").filter(function (d) {
            return d.className.indexOf("bg-[#eef4fa]") !== -1;
          })[0];
          if (box) {
            var th3 = $("h3", box);
            if (th3)
              th3.textContent =
                issueKey("BKL", ticketItem.id) + " — " + ticketItem.title;
            var tdds = $$("dd", box);
            var tvalues = [
              prettyStatus(ticketItem.status),
              ticketItem.priority >= 8
                ? "High"
                : ticketItem.priority >= 4
                  ? "Medium"
                  : "Normal",
              "Unassigned",
              "Not linked to a project yet",
            ];
            tdds.forEach(function (dd, i) {
              if (tvalues[i]) dd.textContent = tvalues[i];
            });
          }
          var goalsSection = $('section[aria-label="Goals"]');
          if (goalsSection) {
            var gIntro = $$("p", goalsSection).filter(function (p) {
              return p.className.indexOf("leading-relaxed") !== -1;
            })[0];
            if (gIntro)
              gIntro.textContent =
                ticketItem.description ||
                "This backlog ticket is not linked to a project yet. " +
                  "Link it to a project in the admin panel and this page " +
                  "will open that project.";
            var gUl = $("ul", goalsSection);
            if (gUl) gUl.innerHTML = "";
          }
          return;
        }
        if (!r || !r.project) return;
        var project = r.project;
        document.title = project.name + " — TownHall Projects";
        var detailBox = $$("div").filter(function (d) {
          return d.className.indexOf("bg-[#eef4fa]") !== -1;
        })[0];
        if (detailBox) {
          var h3 = $("h3", detailBox);
          if (h3)
            h3.textContent =
              issueKey("PRO", project.id) + " — " + project.name;
          var dds = $$("dd", detailBox);
          var values = [
            prettyStatus(project.status) +
              (project.progress != null ? " (" + project.progress + "%)" : ""),
            project.progress >= 75 ? "High" : project.progress >= 40 ? "Medium" : "Normal",
            (project.owner && project.owner.name) || project.ownerLabel || "Unassigned",
            project.milestones && project.milestones.length
              ? project.milestones[project.milestones.length - 1].title
              : "To be scheduled",
          ];
          dds.forEach(function (dd, i) {
            if (values[i]) dd.textContent = values[i];
          });
          if (ticketItem && !detailBox.querySelector("[data-ticket-line]")) {
            var ticketLine = document.createElement("p");
            ticketLine.setAttribute("data-ticket-line", "");
            ticketLine.className = "mt-3 text-xl";
            ticketLine.innerHTML =
              '<span class="font-bold text-[#1d8bd1]">Ticket:</span> ' +
              esc(issueKey("BKL", ticketItem.id)) +
              " — " +
              esc(ticketItem.title || "") +
              " (" +
              esc(prettyStatus(ticketItem.status)) +
              ")";
            detailBox.appendChild(ticketLine);
          }
        }
        // Goals = milestones (fallback: tasks), checklist pattern.
        var goals = $('section[aria-label="Goals"]');
        if (goals) {
          var intro = $$("p", goals).filter(function (p) {
            return p.className.indexOf("leading-relaxed") !== -1;
          })[0];
          if (intro && project.description)
            intro.textContent = project.description;
          var ul = $("ul", goals);
          var items =
            project.milestones && project.milestones.length
              ? project.milestones.map(function (m) {
                  return { title: m.title, done: !!m.completedAt };
                })
              : (project.tasks || []).map(function (t) {
                  return { title: t.title, done: t.status === "DONE" };
                });
          if (ul && items.length) {
            var liPattern = $("li", ul).cloneNode(true);
            ul.innerHTML = "";
            items.forEach(function (item) {
              var li = liPattern.cloneNode(true);
              var box = $('input[type="checkbox"]', li);
              if (box) box.checked = item.done;
              var span = $$("span", li).pop();
              if (span) span.textContent = item.title;
              ul.appendChild(li);
            });
          }
        }
        // Commits table = tasks.
        var tbody = $("#commits-list tbody");
        if (tbody && project.tasks && project.tasks.length) {
          var rowPattern = $("tr", tbody).cloneNode(true);
          tbody.innerHTML = "";
          project.tasks.forEach(function (task) {
            var tr = rowPattern.cloneNode(true);
            var authorCell = $(".author", tr);
            if (authorCell) {
              var name =
                (task.assignee && task.assignee.name) || "Unassigned";
              authorCell.innerHTML =
                '<span class="flex items-center gap-3"><img src="' +
                esc(profilePhotoUrl(task.assignee && task.assignee.avatar)) +
                '" alt="" class="h-10 w-10 shrink-0 rounded-full object-cover" />' +
                esc(name) +
                "</span>";
            }
            var commitCell = $(".commit a", tr);
            if (commitCell) {
              commitCell.textContent = issueKey("TSK", task.id);
              commitCell.removeAttribute("href");
            }
            var msgCell = $(".message", tr);
            if (msgCell) {
              msgCell.innerHTML =
                '<span class="mr-2 rounded bg-gray-200 px-2 py-0.5 text-gray-600">' +
                esc(prettyStatus(task.status)) +
                "</span>" +
                esc(task.title);
            }
            tbody.appendChild(tr);
          });
          var search = $("#commits-list input.search");
          if (search) {
            ["input", "keyup"].forEach(function (type) {
              search.addEventListener(
                type,
                function (e) {
                  e.stopPropagation();
                  var q = search.value.trim().toLowerCase();
                  $$("tr", tbody).forEach(function (tr) {
                    tr.style.display =
                      !q || tr.textContent.toLowerCase().indexOf(q) !== -1
                        ? ""
                        : "none";
                  });
                },
                true
              );
            });
          }
        }
        // Linked petition via roadmap.
        api(bp("/api/roadmap"))
          .then(function (rr) {
            var item = (rr.items || []).filter(function (i) {
              return i.projectId === project.id && i.petitionId;
            })[0];
            var petitionSection = $('section[aria-label="Petition"]');
            if (!petitionSection) return;
            if (!item) {
              var h = $("h3", petitionSection);
              if (h) h.textContent = project.name;
              var desc = $$("p", petitionSection).pop();
              if (desc && project.description)
                desc.textContent = project.description;
              return;
            }
            return api(
              bp("/api/petitions/") + encodeURIComponent(item.petitionId)
            ).then(function (pr) {
              var p = pr.petition;
              if (!p) return;
              var title = $("h3", petitionSection);
              if (title) {
                title.innerHTML =
                  '<a href="/individual-petition-page.html?id=' +
                  esc(p.id) +
                  '" class="dashed-link">' +
                  esc(p.title) +
                  "</a>";
              }
              var count = $$("div", petitionSection).filter(function (d) {
                return d.className.indexOf("text-4xl") !== -1;
              })[0];
              if (count) count.textContent = String(p.total);
              var strip = $$("div", petitionSection).filter(function (d) {
                return d.className.indexOf("bg-navy") !== -1;
              })[0];
              if (strip) strip.textContent = String(p.status).replace(/_/g, " ");
              var meta = $$("p", petitionSection).filter(function (el) {
                return el.textContent.indexOf("Comments:") !== -1;
              })[0];
              if (meta)
                meta.innerHTML =
                  '<span class="font-bold text-[#155282]">Published:</span> ' +
                  esc(fmtDateTime(p.createdAt)) +
                  ' <span class="mx-2 text-gray-400" aria-hidden="true">|</span> ' +
                  '<span class="font-bold text-[#155282]">Comments:</span> ' +
                  esc(p.commentCount != null ? p.commentCount : 0);
              var desc = $$("p", petitionSection).pop();
              if (desc) desc.textContent = p.description || "";
              // Petition author card: same hydration as the blog
              // author card (actual author data; shield/Subject
              // Expert link only on a tag-word match with the
              // petition title/description/category, else removed).
              hydrateAuthorCard(
                $('section[aria-labelledby="petition-author-heading"]'),
                p.author,
                [p.title, p.description, p.category && p.category.name]
                  .filter(Boolean).join(" ")
              );
            });
          })
          .catch(function () {
            revealAuthorCardFallback(
              $('section[aria-labelledby="petition-author-heading"]')
            );
          });
        wireComments(r.comments || [], { projectId: project.id });
      })
      .catch(function () {});
  }

  /* ---------------- global delegation ---------------- */
  function wireGlobalActions() {
    /* Vote buttons, capture phase: runs before the template site.js
       button handlers, so authored (not yet hydrated) rows cannot
       paint a local vote for non-sessioned visitors or double-count
       a sessioned vote that the API then paints from the database. */
    document.addEventListener(
      "click",
      function (e) {
        var target = e.target;
        if (!target.closest) return;
        /* Forum rating / Helpful are votes too: capture before the
           template forum-thread.js paints a local-only result. */
        if (page === "forum-thread.html") {
          var starBtn = target.closest("#star-rating [data-star]");
          if (starBtn) {
            e.preventDefault();
            e.stopPropagation();
            if (requireAuthToVote()) {
              rateForumThread(parseInt(starBtn.getAttribute("data-star"), 10));
            }
            return;
          }
          if (target.closest("#helpful-btn")) {
            e.preventDefault();
            e.stopPropagation();
            if (requireAuthToVote()) toggleForumHelpful();
            return;
          }
        }
        var voteBtn = target.closest(".vote-btn");
        if (!voteBtn || voteBtn.disabled) return;
        var row = voteBtn.closest("[data-petition-id]");
        if (row && !row.classList.contains("petition-readonly")) {
          e.preventDefault();
          e.stopPropagation();
          castVote(row, voteBtn);
          return;
        }
        var commentRow = voteBtn.closest(".petition");
        var inComments = commentRow &&
          (commentRow.closest("[data-comment-id]") ||
            commentRow.closest(
              'section[aria-labelledby="comments-heading"], ' +
              'section[aria-label="Comments"]'));
        if (commentRow && inComments &&
            !commentRow.classList.contains("petition-readonly")) {
          e.preventDefault();
          e.stopPropagation();
          if (!requireAuthToVote()) return;
          var dir = voteBtn.dataset.vote;
          var current = commentRow.dataset.userVote || "";
          var votes = Number(commentRow.dataset.votes) || 0;
          if (current === dir) {
            votes += dir === "up" ? -1 : 1;
            commentRow.dataset.userVote = "";
          } else {
            var delta = current === "" ? 1 : 2;
            votes += dir === "up" ? delta : -delta;
            commentRow.dataset.userVote = dir;
          }
          commentRow.dataset.votes = String(votes);
          var count = $(".vote-count", commentRow);
          if (count) count.textContent = String(votes);
          paintVoteButtons(
            commentRow,
            commentRow.dataset.userVote === "up"
              ? "YES"
              : commentRow.dataset.userVote === "down"
                ? "NO"
                : null
          );
          paintVoteStatus(
            commentRow,
            commentRow.dataset.userVote ? "COMPLETE" : "INCOMPLETE",
            !!commentRow.dataset.userVote
          );
          return;
        }
        if (commentRow &&
            !commentRow.classList.contains("petition-readonly")) {
          /* Petition row not hydrated from the API yet: never paint a
             local-only vote. Prompt login, or ask to retry once the
             petition list has loaded. */
          e.preventDefault();
          e.stopPropagation();
          if (requireAuthToVote()) {
            toast("Petitions are still loading — please try voting again in a moment.", true);
          }
        }
      },
      true
    );
    document.addEventListener(
      "click",
      function (e) {
        var target = e.target;
        if (!target.closest) return;
        // Submit-petition triggers require auth before the modal opens.
        var petitionTrigger = target.closest('[data-modal-open="new-petition"]');
        if (petitionTrigger && !user) {
          e.preventDefault();
          e.stopPropagation();
          loginRedirect();
          return;
        }
        // Forum thread page actions (forum-thread.html): stars, Helpful,
        // replies and Report Abuse are database-backed here.
        if (page === "forum-thread.html") {
          var threadReplyBtn = target.closest("[data-reply-submit]");
          if (threadReplyBtn) {
            e.preventDefault();
            e.stopPropagation();
            var threadReplyForm = threadReplyBtn.closest("[data-reply-form]");
            if (threadReplyForm) submitThreadReplyForm(threadReplyForm);
            return;
          }
          if (target.closest("#bottom-reply-submit")) {
            e.preventDefault();
            e.stopPropagation();
            submitBottomReply();
            return;
          }
          var reportLink = target.closest("[data-report-abuse]");
          if (reportLink) {
            var rid = reportLink.getAttribute("data-report-reply-id");
            forumReportReplyId = rid ? Number(rid) : null;
            if (!user) {
              e.preventDefault();
              e.stopPropagation();
              loginRedirect();
              return;
            }
            window.setTimeout(function () {
              var field = document.getElementById("report-abuse-text");
              if (field) field.focus();
            }, 50);
            return; // let site.js open the modal
          }
          var reportSubmitBtn = target.closest("[data-report-submit]");
          if (reportSubmitBtn) {
            e.preventDefault();
            e.stopPropagation();
            submitForumReport(reportSubmitBtn.closest(".modal-panel"));
            return;
          }
        }
        if (target.closest('[data-modal-open="forum-new-thread"]')) {
          return; // persistent thread modal: capture handler owns it
        }
        // Forum modal submits (forum.html; forum.js only collapses
        // sections when __TH__ is present, the database write is ours).
        var forumThreadBtn = target.closest("[data-forum-thread-submit]");
        var forumCategoryBtn = target.closest("[data-forum-category-submit]");
        if (forumThreadBtn || forumCategoryBtn) {
          e.preventDefault();
          e.stopPropagation();
          var forumPanel = target.closest(".modal-panel");
          if (forumPanel) {
            if (forumThreadBtn) submitForumThread(forumPanel);
            else submitForumCategory(forumPanel);
          }
          return;
        }
        // Create Petition (inside the new-petition modal)
        var panel = target.closest(".modal-panel");
        if (
          panel &&
          $("#petition-title", panel) &&
          /create petition/i.test(target.closest("a, button") ? target.closest("a, button").textContent : "")
        ) {
          e.preventDefault();
          e.stopPropagation();
          submitPetitionFromModal(panel);
          return;
        }
        // Comment composer submit
        var commentBtn = target.closest("[data-th-comment]");
        if (commentBtn) {
          e.preventDefault();
          e.stopPropagation();
          var box = commentBtn.closest(".comment-box");
          var ta = box ? $("textarea", box) : null;
          postComment(ta ? ta.value.trim() : "", null, ta);
          return;
        }
        var replyBtn = target.closest("[data-th-reply]");
        if (replyBtn) {
          e.preventDefault();
          e.stopPropagation();
          var rbox = replyBtn.closest(".comment-box");
          var rta = rbox ? $("textarea", rbox) : null;
          postComment(
            rta ? rta.value.trim() : "",
            replyBtn.dataset.thReply,
            rta
          );
          return;
        }
        // Meeting RSVP
        var rsvp = target.closest("[data-th-rsvp]");
        if (rsvp) {
          e.preventDefault();
          e.stopPropagation();
          if (!requireAuth()) return;
          var going = rsvp.getAttribute("aria-pressed") === "true";
          api(
            bp("/api/meetings/") + encodeURIComponent(rsvp.dataset.thRsvp) + "/rsvp",
            {
              method: "POST",
              body: { status: going ? "NOT_GOING" : "GOING" },
            }
          )
            .then(function (r) {
              var nowGoing = r.myRsvp === "GOING";
              rsvp.textContent = nowGoing ? "Going ✓" : "Join Meeting";
              rsvp.setAttribute("aria-pressed", nowGoing ? "true" : "false");
              toast(
                nowGoing
                  ? "RSVP confirmed. See you at the meeting!"
                  : "RSVP removed."
              );
            })
            .catch(function (err) {
              fail(err, "Could not save your RSVP.");
            });
          return;
        }
        // Change Profile Picture save (account-settings.html modal):
        // upload to the account instead of the template script's
        // front-end-only preview swap (capture phase stops that
        // handler from also firing).
        if (target.closest("#change-photo-save")) {
          e.preventDefault();
          e.stopPropagation();
          var photoInput = document.getElementById("change-photo-file");
          var photoError = document.getElementById("change-photo-error");
          function showPhotoError(msg) {
            if (photoError) {
              photoError.textContent = msg;
              photoError.classList.remove("hidden");
            }
            if (photoInput) {
              photoInput.classList.add("border-red-600");
              photoInput.focus();
            }
          }
          var photoFile =
            photoInput && photoInput.files ? photoInput.files[0] : null;
          if (!photoFile) {
            showPhotoError("Choose an image file first.");
            return;
          }
          if (
            photoFile.type &&
            ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]
              .indexOf(photoFile.type) === -1
          ) {
            showPhotoError(
              "Profile photo must be a JPG, PNG, GIF, WebP or AVIF image."
            );
            return;
          }
          if (photoFile.size > 5 * 1024 * 1024) {
            showPhotoError("Profile photo must be 5 MB or smaller.");
            return;
          }
          var formData = new FormData();
          formData.append("file", photoFile);
          api(bp("/api/me/avatar"), { method: "POST", formData: formData })
            .then(function (r) {
              var url = r.avatar || (r.user && r.user.avatar);
              if (user && url) user.avatar = url;
              var slot = document.getElementById("profile-picture-slot");
              if (slot && url) {
                var img = $("img", slot);
                if (!img) {
                  slot.innerHTML = "";
                  img = document.createElement("img");
                  img.alt = (user && user.name) || "Profile picture";
                  img.className = "h-full w-full object-cover";
                  slot.appendChild(img);
                }
                setPhotoSrc(img, bp(url));
              }
              paintHeaderAvatar(url);
              if (window.TownhallModals) window.TownhallModals.close();
              toast("Profile photo saved.");
            })
            .catch(function (err) {
              showPhotoError(
                (err && err.message) || "Could not upload that photo."
              );
              fail(err, "Could not upload that photo.");
            });
          return;
        }
        // Account Recovery modal Save (security.html): persist the
        // recovery type/email/phone. Email/SMS recovery delivery is
        // not active until mail/messaging are connected — the toast
        // and modal copy say so rather than claiming otherwise.
        if (target.closest("#recovery-save")) {
          e.preventDefault();
          e.stopPropagation();
          var rType = document.getElementById("recovery-type");
          var rEmail = document.getElementById("recovery-email");
          var rPhone = document.getElementById("recovery-phone");
          var rNotify = document.getElementById("recovery-email-notify");
          var rError = document.getElementById("recovery-error");
          function showRecoveryError(msg, field) {
            if (rError) {
              rError.textContent = msg;
              rError.classList.remove("hidden");
            }
            if (field) {
              field.classList.add("border-red-600");
              field.setAttribute("aria-invalid", "true");
              field.focus();
            }
            toast(msg, true);
          }
          var emailVal = rEmail ? rEmail.value.trim() : "";
          var phoneVal = rPhone ? rPhone.value.trim() : "";
          if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
            showRecoveryError("Enter a valid recovery email address.", rEmail);
            return;
          }
          if (
            phoneVal &&
            (!/^\+?[\d\s().-]{7,20}$/.test(phoneVal) ||
              phoneVal.replace(/\D/g, "").length < 7)
          ) {
            showRecoveryError("Enter a valid recovery phone number.", rPhone);
            return;
          }
          if (rError) rError.classList.add("hidden");
          [rEmail, rPhone].forEach(function (field) {
            if (field) {
              field.classList.remove("border-red-600");
              field.removeAttribute("aria-invalid");
            }
          });
          api(bp("/api/me/settings"), {
            method: "PATCH",
            body: {
              recoveryType: rType ? rType.value : "sms",
              recoveryEmail: emailVal,
              recoveryPhone: phoneVal,
              recoveryEmailNotifications: rNotify ? rNotify.checked : true,
            },
          })
            .then(function () {
              securityData = null;
              if (window.TownhallModals) window.TownhallModals.close();
              toast(
                "Recovery options saved. Email/SMS recovery activates " +
                  "once mail and messaging are connected."
              );
            })
            .catch(function (err) {
              showRecoveryError(
                (err && err.message) || "Could not save recovery options.",
                /phone/i.test((err && err.message) || "") ? rPhone : rEmail
              );
            });
          return;
        }
        // Generate Recovery Codes (security.html Account Recovery
        // modal): a fresh set of 10, shown once in the modal; only
        // hashes are stored and the previous set is invalidated.
        if (target.closest("#recovery-generate")) {
          e.preventDefault();
          e.stopPropagation();
          var status = document.getElementById("recovery-codes-status");
          var hadCodes =
            status && /unused backup code/.test(status.textContent) &&
            !/^No backup/.test(status.textContent.trim());
          if (
            hadCodes &&
            !window.confirm(
              "Generate new recovery codes? Your existing codes will stop working."
            )
          )
            return;
          api(bp("/api/me/recovery-codes"), { method: "POST", body: { currentPassword: window.prompt("Enter your current password to generate recovery codes:") || "" } })
            .then(function (r) {
              securityData = null;
              var output = document.getElementById("recovery-codes-output");
              if (output) {
                output.innerHTML = "";
                output.classList.remove("hidden");
                var note = document.createElement("p");
                note.className = "text-base font-semibold text-gray-600";
                note.textContent =
                  "Save these codes somewhere safe — they are shown " +
                  "only once. Generating new codes invalidates these.";
                output.appendChild(note);
                var list = document.createElement("ul");
                list.className =
                  "mt-2 grid grid-cols-2 gap-2 font-mono text-lg text-gray-800";
                (r.codes || []).forEach(function (code) {
                  var li = document.createElement("li");
                  li.className = "rounded bg-gray-50 px-3 py-2 text-center";
                  li.textContent = code;
                  list.appendChild(li);
                });
                output.appendChild(list);
              }
              if (status) {
                status.dataset.thGenerated = "1";
                status.textContent =
                  (r.remaining || (r.codes || []).length) +
                  " unused backup codes. Generating new codes invalidates these.";
              }
              toast("New recovery codes generated — save them now.");
            })
            .catch(function (err) {
              fail(err, "Could not generate recovery codes.");
            });
          return;
        }
        // Change password submit (security modal)
        if (target.closest("#cp-submit")) {
          e.preventDefault();
          e.stopPropagation();
          var current = document.getElementById("cp-current");
          var next = document.getElementById("cp-new");
          var confirm = document.getElementById("cp-confirm");
          var error = document.getElementById("cp-match-error");
          function showPwError(msg) {
            if (error) {
              error.textContent = msg;
              error.classList.remove("hidden");
            } else toast(msg, true);
          }
          if (!current.value || !next.value) {
            showPwError("Please enter your current and new password.");
            return;
          }
          if (next.value !== confirm.value) {
            showPwError("Passwords do not match.");
            return;
          }
          api(bp("/api/auth/password"), {
            method: "POST",
            body: {
              currentPassword: current.value,
              newPassword: next.value,
            },
          })
            .then(function (r) {
              securityData = null; // other sessions were revoked
              if (window.TownhallModals) window.TownhallModals.close();
              toast(
                r && r.revokedSessions
                  ? "Password changed. Other devices have been signed out."
                  : "Password changed."
              );
            })
            .catch(function (err) {
              showPwError(err.message || "Could not change your password.");
            });
          return;
        }
        // Session / trusted-device removal (security modals)
        var remove = target.closest(".session-remove[data-th-session-id]");
        if (remove) {
          e.preventDefault();
          e.stopPropagation();
          api(
            bp("/api/me/sessions/") +
              encodeURIComponent(remove.dataset.thSessionId),
            { method: "DELETE" }
          )
            .then(function () {
              securityData = null;
              var rowEl = remove.closest(".session-row");
              var listEl = rowEl && rowEl.parentNode;
              if (listEl && listEl.__thSetItems && listEl.__thSessions) {
                // Re-page without the removed session (same page if it
                // still has rows, otherwise step back).
                listEl.__thSessions = listEl.__thSessions.filter(
                  function (s) {
                    return String(s.id) !== remove.dataset.thSessionId;
                  }
                );
                listEl.__thSetItems(listEl.__thSessions, true);
              } else if (rowEl) rowEl.remove();
              toast("Session removed. That device has been signed out.");
            })
            .catch(function (err) {
              fail(err, "Could not remove that session.");
            });
          return;
        }
        // Enable 2FA link (security modal)
        var enable2fa = target.closest("a, button");
        if (
          enable2fa &&
          enable2fa.textContent.trim() === "Enable 2FA" &&
          document.getElementById("2fa-code")
        ) {
          e.preventDefault();
          e.stopPropagation();
          var codeInput = document.getElementById("2fa-code");
          var enteredCode = codeInput ? codeInput.value.trim() : "";
          var secretEl = document.getElementById("2fa-secret");
          if (!enteredCode) {
            var pw2fa = window.prompt("Enter your current password to start two-factor enrollment:");
            if (!pw2fa) return;
            api(bp("/api/me/totp"), { method: "POST", body: { action: "start", currentPassword: pw2fa } })
              .then(function (r) {
                if (secretEl) {
                  secretEl.textContent = r.secret;
                  secretEl.dataset.otpauth = r.otpauthUrl;
                }
                toast("Add the secret key shown to your authenticator app, then enter its 6-digit code and choose Enable 2FA.");
                if (codeInput) codeInput.focus();
              })
              .catch(function (err) { fail(err, "Could not start two-factor enrollment."); });
            return;
          }
          api(bp("/api/me/totp"), { method: "POST", body: { action: "verify", code: enteredCode } })
            .then(function () {
              var toggle = document.getElementById("2fa-activate");
              if (toggle) toggle.checked = true;
              if (codeInput) codeInput.value = "";
              securityData = null;
              paintTwoFactorBadge(true);
              toast("Two-factor authentication enabled. You will enter a code from your authenticator app when you sign in.");
            })
            .catch(function (err) { fail(err, "That two-factor code was not accepted."); });
          return;
        }
        // Deactivation delete confirms -> real deactivation request
        var confirmBtn = target.closest(
          "#delete-personal-info-confirm, #delete-account-confirm"
        );
        if (confirmBtn && !confirmBtn.disabled) {
          e.preventDefault();
          e.stopPropagation();
          var permanent = confirmBtn.id === "delete-account-confirm";
          api(bp("/api/deactivation"), {
            method: "POST",
            body: {
              reason: permanent
                ? "Permanent account deletion requested"
                : "Delete personal information requested",
            },
          })
            .then(function (data) {
              if (window.TownhallModals) window.TownhallModals.close();
              var notice = document.getElementById("deactivation-notice");
              if (notice) {
                notice.textContent = (permanent
                  ? "Permanent deletion requested. The board will review your request."
                  : "Personal information deletion requested. The board will review your request.") +
                  (data && data.ticketReference
                    ? " Your support ticket reference is " + data.ticketReference +
                      " and a confirmation has been emailed to you."
                    : "");
                notice.classList.remove("hidden");
              }
              var deactToggle = document.getElementById("opt-deactivate");
              if (deactToggle) deactToggle.checked = true;
              toast("Request submitted for board review.");
            })
            .catch(function (err) {
              fail(err, "Could not submit your request.");
            });
          return;
        }
      },
      true
    );
    // Meeting notes: let site.js open the modal, then fill it.
    document.addEventListener("click", function (e) {
      var notes = e.target.closest && e.target.closest("[data-th-meeting-notes]");
      if (notes) {
        setTimeout(function () {
          fillMeetingNotesModal(notes.dataset.thMeetingNotes);
        }, 0);
      }
    });
    // Recovery fields: mark edits so async modal hydration does not
    // overwrite them with the saved values.
    document.addEventListener("input", function (e) {
      if (
        e.target &&
        ["recovery-type", "recovery-email", "recovery-phone"].indexOf(
          e.target.id
        ) !== -1
      )
        e.target.dataset.thDirty = "1";
    });
    // 2FA / recovery toggles inside their security modals.
    document.addEventListener("change", function (e) {
      if (e.target && e.target.id === "2fa-activate") {
        e.target.dataset.thDirty = "1";
        var twoFactorOn = e.target.checked;
        if (twoFactorOn) {
          e.target.checked = false;
          toast("Choose Enable 2FA below, add the secret key to your authenticator app, and enter its code to finish enrolling.");
          return;
        }
        var pwDisable = window.prompt("Enter your current password to disable two-factor authentication:");
        var codeDisable = pwDisable ? window.prompt("Enter a current 6-digit two-factor code:") : "";
        if (!pwDisable || !codeDisable) { e.target.checked = true; return; }
        api(bp("/api/me/totp"), {
          method: "POST",
          body: { action: "disable", currentPassword: pwDisable, code: codeDisable.trim() },
        })
          .then(function () {
            securityData = null;
            paintTwoFactorBadge(false);
            toast("Two-factor authentication turned off.", false, "top");
          })
          .catch(function (err) {
            e.target.checked = true;
            fail(err, "Could not disable two-factor authentication.");
          });
      }
      if (e.target && e.target.id === "recovery-email-notify") {
        e.target.dataset.thDirty = "1";
        var recoveryOn = e.target.checked;
        api(bp("/api/me/settings"), {
          method: "PATCH",
          body: { recoveryEmailNotifications: recoveryOn },
        })
          .then(function () {
            securityData = null;
          })
          .catch(function (err) {
            e.target.checked = !recoveryOn;
            var rnLabel = document.getElementById(
              "recovery-email-notify-label"
            );
            if (rnLabel) rnLabel.textContent = recoveryOn ? "OFF" : "ON";
            fail(err, "Could not save that preference.");
          });
      }
    });
    // Hydrate modal content whenever modals.js injects it.
    var modalRoot = document.getElementById("modal-root");
    if (modalRoot && window.MutationObserver) {
      new MutationObserver(function () {
        wireSubmitPetitionModal(modalRoot);
        wireForumModal(modalRoot);
        hydrateSecurityModal(modalRoot);
        // Remove stale "front-end demo only" copy from delete modals.
        $$("p", modalRoot).forEach(function (p) {
          if (/front-end demo only/i.test(p.textContent)) p.remove();
        });
      }).observe(modalRoot, { childList: true });
    }
  }

  /* ---------------- init ---------------- */
  function init() {
    // Each block is isolated: a failure in one must not stop the rest.
    function safe(fn) {
      try {
        fn();
      } catch (err) {
        if (window.console) console.error("app-wiring:", err);
      }
    }
    safe(wireHeader);
    safe(wireGlobalActions);
    safe(wireNewsletterForm);
    safe(wireNewsletterUnsubscribe);
    try {
      if (page === "index.html" || page === "townhall.html") {
        wirePetitionList();
        loadBlog().then(function (posts) {
          updateBlogSlides(posts);
          hydrateBlogSidebars();
        });
      } else if (page === "how-townhall-works.html" || page === "what-is-townhall.html") {
        wireHowItWorksPetitions();
      } else if (page === "individual-petition-page.html") {
        wirePetitionDetail();
      } else if (page === "forum.html") {
        wireForumPage();
      } else if (page === "forum-thread.html") {
        wireForumThreadPage();
      } else if (page === "blog.html") {
        wireBlogList();
      } else if (page === "blog-post.html") {
        wireBlogPost();
      } else if (page === "board-meetings.html") {
        wireMeetings();
      } else if (page === "roadmap-and-priorities.html") {
        wireRoadmap();
      } else if (page === "vote-history.html") {
        wireVoteHistoryPage();
      } else if (/^member-profile/.test(page)) {
        wireMemberProfile();
      } else if (page === "my-tickets.html") {
        wireMyTicketsPage();
      } else if (page === "my-ticket.html") {
        wireMyTicketPage();
      } else if (page === "notifications.html") {
        wireNotificationsPage();
      } else if (page === "account-settings.html") {
        wireAccountSettings();
      } else if (page === "privacy-settings.html") {
        wirePrivacySettings();
      } else if (page === "security.html") {
        wireSecurityPage();
      } else if (page === "account-deactivation.html") {
        wireDeactivationPage();
      } else if (page === "support.html" || page === "documentation.html") {
        wireSupportTicketForm();
        wireSupportTicketReplyForm();
        hydrateBlogSidebars();
      } else if (page === "login.html") {
        wireLoginPage();
      } else if (page === "register.html") {
        wireRegisterPage();
      } else if (page === "forgot-password.html") {
        wireForgotPasswordPage();
      } else if (page === "reset-password.html") {
        wireResetPasswordPage();
      } else if (page === "admin-login.html") {
        wireAdminLoginPage();
      } else if (
        page === "privacy.html" ||
        page === "terms-of-service.html" ||
        page === "cookie-policy.html" ||
        page === "privacy-public.html" ||
        page === "terms-of-service-public.html" ||
        page === "cookie-policy-public.html"
      ) {
        wirePolicyPage();
      } else if (page === "inverted-project-management-system.html") {
        wirePmsBoard();
      } else if (page === "inverted-project-management-system-backlogs.html") {
        wirePmsBacklogs();
      } else if (page === "inverted-project-management-system-releases.html") {
        wirePmsReleases();
      } else if (page === "inverted-project-management-system-reports.html") {
        wirePmsReports();
      } else if (page === "project-management-individual-page.html") {
        wireProjectDetail();
      } else {
        // Static pages (about, cooperative webhosting, Roberts Rules…):
        // sidebar blog hydration where present; stats have no identifiable
        // numbers in these templates.
        hydrateBlogSidebars();
      }
    } catch (err) {
      if (window.console) console.error("app-wiring:", err);
    }
  }
  if (document.readyState === "complete") init();
  else document.addEventListener("DOMContentLoaded", init);
})();
