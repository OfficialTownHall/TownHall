/* TownHall Admin Dashboard — front-end behaviour.
   Vanilla JS, no dependencies (Chart.js is optional and guarded).
   All actions update the page in place. */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  function toastContainer(position) {
    var top = position === "top-center";
    var id = top ? "admin-toasts-top" : "admin-toasts";
    var box = document.getElementById(id);
    if (!box) {
      box = document.createElement("div");
      box.id = id;
      box.className = top
        ? "pointer-events-none fixed z-50 flex flex-col gap-2"
        : "pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2";
      if (top) {
        /* Inline: the compiled admin stylesheet may not carry the
           centring utilities. */
        box.style.cssText =
          "left:50%;top:16px;transform:translateX(-50%);" +
          "width:min(calc(100vw - 2rem),24rem)";
      }
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    return box;
  }

  /* Admin update notifications auto-close after exactly 1 minute
     (Brian, 2026-12-18). Exposed for verification. */
  var ADMIN_TOAST_AUTO_CLOSE_MS = 60000;
  var ADMIN_TOAST_LEAVE_MS = 260;
  window.adminToastAutoCloseMs = ADMIN_TOAST_AUTO_CLOSE_MS;

  /* options.position "top-center" centres the notification at the
     top of the screen instead of the usual bottom-right stack
     (used for the two-factor requirement turned-off confirmation). */
  window.adminToast = function (message, options) {
    var toast = document.createElement("div");
    toast.className =
      "admin-toast pointer-events-auto flex items-start gap-2.5 rounded-xl bg-navy px-4 py-3 text-sm font-medium text-white shadow-lg";
    toast.setAttribute("role", "status");

    var dot = document.createElement("span");
    dot.className = "mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent";
    dot.setAttribute("aria-hidden", "true");

    var text = document.createElement("span");
    text.style.cssText = "min-width:0;flex:1";
    text.textContent = message;

    /* Manual close: a 1-minute toast must be dismissible right away. */
    var close = document.createElement("button");
    close.type = "button";
    close.className = "admin-toast-close";
    close.setAttribute("aria-label", "Dismiss notification");
    close.style.cssText =
      "flex-shrink:0;margin:-0.25rem -0.5rem -0.25rem 0;padding:0.25rem 0.5rem;" +
      "border:0;border-radius:0.375rem;background:transparent;" +
      "color:rgba(255,255,255,0.75);font-size:1rem;line-height:1;cursor:pointer";
    close.textContent = "\u00d7";

    toast.appendChild(dot);
    toast.appendChild(text);
    toast.appendChild(close);
    toastContainer(options && options.position).appendChild(toast);

    /* Each stacked toast owns its timers, so a newer notification never
       inherits (or is cut short by) an older toast's timer: every toast
       auto-closes exactly ADMIN_TOAST_AUTO_CLOSE_MS after it appears.
       The fade-out starts ADMIN_TOAST_LEAVE_MS before the minute is up
       so removal lands at exactly 60 seconds. */
    var leaveTimer = null;
    var removeTimer = null;
    var closed = false;
    function dismiss(immediate) {
      if (closed) return;
      closed = true;
      window.clearTimeout(leaveTimer);
      window.clearTimeout(removeTimer);
      if (immediate) { toast.remove(); return; }
      toast.classList.add("is-leaving");
      removeTimer = window.setTimeout(function () {
        toast.remove();
      }, ADMIN_TOAST_LEAVE_MS);
    }
    close.addEventListener("click", function () { dismiss(true); });
    leaveTimer = window.setTimeout(function () {
      dismiss(false);
    }, ADMIN_TOAST_AUTO_CLOSE_MS - ADMIN_TOAST_LEAVE_MS);
  };

  /* ------------------------------------------------------------------ */
  /* Mobile sidebar                                                      */
  /* ------------------------------------------------------------------ */

  var sidebar = document.getElementById("admin-sidebar");
  var overlay = document.getElementById("admin-overlay");

  function setSidebar(open) {
    if (!sidebar) return;
    sidebar.classList.toggle("-translate-x-full", !open);
    sidebar.classList.toggle("translate-x-0", open);
    if (overlay) overlay.classList.toggle("hidden", !open);
    document.querySelectorAll("[data-admin-menu-btn]").forEach(function (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function sidebarIsOpen() {
    return !!sidebar && !sidebar.classList.contains("-translate-x-full");
  }

  document.querySelectorAll("[data-admin-menu-btn]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setSidebar(!sidebarIsOpen());
    });
  });

  if (overlay) {
    overlay.addEventListener("click", function () {
      setSidebar(false);
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && sidebarIsOpen() &&
        !document.querySelector(".tox-dialog-wrap, .tox-menu, .tox-pop")) setSidebar(false);
  });


  /* ------------------------------------------------------------------ */
  /* Sidebar collapse to icons (hamburger right of the logo)            */
  /* Desktop (lg+) only — CSS scopes the icon rail to min-width:1024px, */
  /* so the mobile drawer always shows full labels. The choice         */
  /* persists in localStorage; an inline head script applies it to     */
  /* <html> before first paint. In the rail, hovering or focusing a    */
  /* nav icon shows a tooltip with its label.                           */
  /* ------------------------------------------------------------------ */

  var COLLAPSE_KEY = "townhall.adminSidebarCollapsed.v1";
  var collapseBtn = document.querySelector("[data-admin-collapse-btn]");
  var sidebarTooltip = null;

  function sidebarCollapsed() {
    return document.documentElement.classList.contains("admin-sidebar-collapsed");
  }
  function hideSidebarTooltip() {
    if (sidebarTooltip) sidebarTooltip.hidden = true;
  }
  function showSidebarTooltip(el, text) {
    if (!sidebarCollapsed() || window.innerWidth < 1024 || !text) return;
    if (!sidebarTooltip) {
      sidebarTooltip = document.createElement("div");
      sidebarTooltip.className = "admin-sidebar-tooltip";
      sidebarTooltip.setAttribute("role", "tooltip");
      document.body.appendChild(sidebarTooltip);
    }
    var rect = el.getBoundingClientRect();
    sidebarTooltip.textContent = text;
    sidebarTooltip.style.left = (rect.right + 12) + "px";
    sidebarTooltip.style.top = (rect.top + rect.height / 2) + "px";
    sidebarTooltip.hidden = false;
  }
  function paintCollapseBtn() {
    if (!collapseBtn) return;
    var collapsed = sidebarCollapsed();
    var label = collapsed ? "Expand sidebar" : "Collapse sidebar";
    collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    collapseBtn.setAttribute("aria-label", label);
    collapseBtn.title = label;
  }
  if (collapseBtn) {
    paintCollapseBtn();
    collapseBtn.addEventListener("click", function () {
      var collapsed = !sidebarCollapsed();
      document.documentElement.classList.toggle("admin-sidebar-collapsed", collapsed);
      try {
        if (collapsed) localStorage.setItem(COLLAPSE_KEY, "1");
        else localStorage.removeItem(COLLAPSE_KEY);
      } catch (e) { /* storage unavailable: collapse simply will not persist */ }
      hideSidebarTooltip();
      paintCollapseBtn();
    });
    collapseBtn.addEventListener("mouseenter", function () {
      showSidebarTooltip(collapseBtn, "Expand sidebar");
    });
    collapseBtn.addEventListener("mouseleave", hideSidebarTooltip);
    collapseBtn.addEventListener("focus", function () {
      showSidebarTooltip(collapseBtn, "Expand sidebar");
    });
    collapseBtn.addEventListener("blur", hideSidebarTooltip);
  }
  document.querySelectorAll("#admin-sidebar .admin-nav-link").forEach(function (link) {
    var span = link.querySelector("span");
    var label = span ? span.textContent.trim() : "";
    /* The label span is display:none in the icon rail, so give the
       link an accessible name that survives collapsing. */
    if (label && !link.getAttribute("aria-label")) link.setAttribute("aria-label", label);
    link.addEventListener("mouseenter", function () { showSidebarTooltip(link, label); });
    link.addEventListener("mouseleave", hideSidebarTooltip);
    link.addEventListener("focus", function () { showSidebarTooltip(link, label); });
    link.addEventListener("blur", hideSidebarTooltip);
    link.addEventListener("click", hideSidebarTooltip);
  });
  var sidebarNav = sidebar ? sidebar.querySelector("nav") : null;
  if (sidebarNav) sidebarNav.addEventListener("scroll", hideSidebarTooltip);
  window.addEventListener("resize", hideSidebarTooltip);

  /* ------------------------------------------------------------------ */
  /* Table search + status filter (they compose)                         */
  /*                                                                     */
  /*   <input  data-table-search="#members-table">                       */
  /*   <select data-status-filter="#members-table">                      */
  /*     <option value="all">All statuses</option> ...                   */
  /*   Rows carry data-status="active" etc.                              */
  /* ------------------------------------------------------------------ */

  function slugify(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function applyTableFilters(table) {
    if (!table) return;
    var selector = "#" + table.id;
    var search = document.querySelector(
      '[data-table-search="' + selector + '"]'
    );
    var filter = document.querySelector(
      '[data-status-filter="' + selector + '"]'
    );
    var query = search ? search.value.trim().toLowerCase() : "";
    var status = filter ? slugify(filter.value) : "all";

    table.querySelectorAll("tbody tr").forEach(function (row) {
      var matchesSearch =
        !query || row.textContent.toLowerCase().indexOf(query) !== -1;
      var matchesStatus =
        status === "all" || slugify(row.getAttribute("data-status")) === status;
      row.hidden = !(matchesSearch && matchesStatus);
    });
  }

  document.querySelectorAll("[data-table-search]").forEach(function (input) {
    var table = document.querySelector(input.getAttribute("data-table-search"));
    input.addEventListener("input", function () {
      applyTableFilters(table);
    });
  });

  document.querySelectorAll("[data-status-filter]").forEach(function (select) {
    var table = document.querySelector(
      select.getAttribute("data-status-filter")
    );
    select.addEventListener("change", function () {
      applyTableFilters(table);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Row actions                                                         */
  /*                                                                     */
  /*   <button data-action="approve" data-target-status="Approved">      */
  /* Updates the row's .status-pill + data-status, then toasts.          */
  /* Works in table rows and in list items carrying data-status.         */
  /* ------------------------------------------------------------------ */

  var STATUS_STYLES = {
    approved: "bg-emerald-100 text-emerald-700",
    active: "bg-emerald-100 text-emerald-700",
    published: "bg-emerald-100 text-emerald-700",
    resolved: "bg-emerald-100 text-emerald-700",
    completed: "bg-emerald-100 text-emerald-700",
    passed: "bg-brand/10 text-brand-dark",
    live: "bg-emerald-100 text-emerald-700",
    open: "bg-emerald-100 text-emerald-700",
    pending: "bg-amber-100 text-amber-700",
    "pending-review": "bg-amber-100 text-amber-700",
    "in-review": "bg-amber-100 text-amber-700",
    review: "bg-amber-100 text-amber-700",
    flagged: "bg-amber-100 text-amber-700",
    "in-progress": "bg-sky-100 text-sky-700",
    scheduled: "bg-sky-100 text-sky-700",
    draft: "bg-slate-200 text-slate-600",
    closed: "bg-slate-200 text-slate-600",
    inactive: "bg-slate-200 text-slate-600",
    archived: "bg-slate-200 text-slate-600",
    rejected: "bg-red-100 text-red-700",
    removed: "bg-red-100 text-red-700",
    suspended: "bg-red-100 text-red-700",
    spam: "bg-red-100 text-red-700"
  };

  var ALL_STATUS_CLASSES = Object.keys(STATUS_STYLES)
    .map(function (key) {
      return STATUS_STYLES[key];
    })
    .join(" ")
    .split(" ")
    .filter(function (cls, index, arr) {
      return arr.indexOf(cls) === index;
    });

  function titleCase(value) {
    return String(value || "")
      .replace(/[-_]+/g, " ")
      .replace(/\w\S*/g, function (word) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      });
  }


  /* Reports & Analytics: Print button beside Export CSV/PDF.
     Opens a print window with the stat cards, chart images and top
     petitions only (not the sidebar/topbar). */
  function printReport() {
    var esc = function (v) {
      return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    };
    var stats = Array.prototype.map.call(
      document.querySelectorAll("main section .text-3xl"),
      function (valueEl) {
        var card = valueEl.closest("div");
        while (card && !/rounded-xl/.test(card.className || "")) card = card.parentElement;
        var ps = card ? card.querySelectorAll("p") : [];
        return {
          label: ps[0] ? ps[0].textContent.trim() : "",
          value: valueEl.textContent.trim(),
          sub: ps.length > 2 ? ps[ps.length - 1].textContent.trim() : ""
        };
      });
    var chartImg = function (id, title) {
      var canvas = document.getElementById(id);
      if (!canvas) return "";
      var src = "";
      try { src = canvas.toDataURL("image/png"); } catch (e) { src = ""; }
      return "<h2>" + esc(title) + "</h2>" +
        (src ? '<img alt="' + esc(title) + ' chart" src="' + src + '">' : "<p>Chart unavailable.</p>");
    };
    var top = Array.prototype.map.call(
      document.querySelectorAll("main ol li"),
      function (li) { return "<li>" + esc(li.textContent.replace(/\s+/g, " ").trim()) + "</li>"; }
    ).join("");
    var win = window.open("", "_blank");
    if (!win) { window.adminToast("Print window was blocked — allow pop-ups to print the report"); return; }
    win.document.write(
      "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Reports &amp; Analytics — TownHall</title>" +
      "<style>body{font-family:system-ui,sans-serif;color:#0d1b2e;margin:32px}h1{font-size:22px}" +
      "h2{font-size:16px;margin:24px 0 8px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}" +
      ".stat{border:1px solid #e2e8f0;border-radius:10px;padding:12px}.stat p{margin:2px 0}" +
      ".label{font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b}" +
      ".value{font-size:24px;font-weight:700}.sub{font-size:12px;color:#64748b}" +
      "img{max-width:100%}li{margin:6px 0}</style></head><body>" +
      "<h1>Reports &amp; Analytics</h1><p class=\"sub\">Printed " +
      esc(new Date().toLocaleString()) + "</p>" +
      '<div class="stats">' + stats.map(function (s) {
        return '<div class="stat"><p class="label">' + esc(s.label) +
          '</p><p class="value">' + esc(s.value) + '</p><p class="sub">' +
          esc(s.sub) + "</p></div>";
      }).join("") + "</div>" +
      chartImg("chart-reports-activity", "Petition Activity") +
      chartImg("chart-reports-doughnut", "Projects by Status") +
      "<h2>Top Petitions</h2><ol>" + top + "</ol>" +
      "</body></html>");
    win.document.close();
    win.focus();
    window.setTimeout(function () { win.print(); }, 250);
  }
  document.querySelectorAll('[data-action="print-report"]').forEach(function (button) {
    button.addEventListener("click", printReport);
  });

  /* Live in-place update: recount stat cards from row statuses and
     refresh row action buttons after any status change, so the new
     status/counts show immediately without refreshing the screen. */
  var STAT_LABEL_STATUS = {
    active: "active", "pending-review": "pending-review", pending: "pending",
    passed: "passed", flagged: "flagged", published: "published",
    draft: "draft", drafts: "draft", scheduled: "scheduled",
    suspended: "suspended", approved: "approved", removed: "removed",
    completed: "completed", "in-progress": "in-progress",
    archived: "archived", closed: "closed", rejected: "rejected",
    "in-review": "in-review", resolved: "resolved", open: "open"
  };
  window.adminRecountStats = function () {
    var rows = document.querySelectorAll("main tbody tr[data-status], main li[data-status]");
    if (!rows.length) return;
    var counts = {};
    rows.forEach(function (r) {
      var st = slugify(r.getAttribute("data-status"));
      counts[st] = (counts[st] || 0) + 1;
    });
    document.querySelectorAll("main p.text-3xl").forEach(function (valueEl) {
      var card = valueEl.closest("div");
      while (card && !/rounded-xl/.test(card.className || "")) card = card.parentElement;
      var labelEl = card && card.querySelector("p.uppercase");
      if (!labelEl) return;
      var clone = labelEl.cloneNode(true);
      clone.querySelectorAll(".tip-wrap").forEach(function (el) { el.remove(); });
      var key = STAT_LABEL_STATUS[slugify(clone.textContent)];
      if (key) valueEl.textContent = String(counts[key] || 0);
    });
  };
  window.adminLiveStatus = function (row, status) {
    if (!row) return;
    row.querySelectorAll("[data-action][data-target-status]").forEach(function (b) {
      var match = slugify(b.getAttribute("data-target-status")) === slugify(status);
      if (match) { b.setAttribute("data-live-hidden", "1"); b.classList.add("hidden"); }
      else if (b.hasAttribute("data-live-hidden")) { b.removeAttribute("data-live-hidden"); b.classList.remove("hidden"); }
    });
    window.adminRecountStats();
    var table = row.closest("table");
    if (table && table.id) applyTableFilters(table);
  };

  document.querySelectorAll("[data-action]").forEach(function (button) {
    button.addEventListener("click", function () {
      if (button.getAttribute("data-action") === "print-report") return;
      var target = button.getAttribute("data-target-status");
      var row = button.closest("tr, li, [data-status]");
      var label =
        button.getAttribute("data-action-label") ||
        (row && row.getAttribute("data-label")) ||
        "";

      if (target && row) {
        row.setAttribute("data-status", slugify(target));
        var pill = row.querySelector(".status-pill");
        if (pill) {
          pill.textContent = titleCase(target);
          ALL_STATUS_CLASSES.forEach(function (cls) {
            pill.classList.remove(cls);
          });
          (STATUS_STYLES[slugify(target)] || "bg-slate-200 text-slate-600")
            .split(" ")
            .forEach(function (cls) {
              pill.classList.add(cls);
            });
        }
        window.adminLiveStatus(row, slugify(target));
      }

      var message = button.getAttribute("data-toast");
      if (!message) {
        message =
          (label ? label + " — " : "") +
          (target
            ? "status set to " + titleCase(target) + ""
            : "done");
      }
      window.adminToast(message);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Toggle switches                                                     */
  /*   <button role="switch" aria-checked="false" data-toggle ...>       */
  /* ------------------------------------------------------------------ */

  document.querySelectorAll("[data-toggle]").forEach(function (toggle) {
    toggle.addEventListener("click", function () {
      var on = toggle.getAttribute("aria-checked") !== "true";
      toggle.setAttribute("aria-checked", on ? "true" : "false");
      toggle.classList.toggle("bg-brand", on);
      toggle.classList.toggle("bg-slate-300", !on);

      /* Knob position is driven by aria-checked in admin.css only.
         Do NOT add translate-x-* here: Tailwind v4 implements it via the
         CSS `translate` property, which stacks with the stylesheet's
         transform and pushes the knob outside the track. */

      var name =
        toggle.getAttribute("data-toggle-label") ||
        toggle.getAttribute("aria-label") ||
        "Setting";
      window.adminToast(name + " turned " + (on ? "on" : "off") + "");
    });
  });

  /* ------------------------------------------------------------------ */
  /* Blue "?" help tooltips                                              */
  /*                                                                     */
  /*   <span class="tip-wrap">                                           */
  /*     <button type="button" class="tip-btn" aria-expanded="false"     */
  /*             aria-describedby="tip-…" aria-label="About …">?</button>*/
  /*     <span class="tip-bubble" id="tip-…" role="tooltip" hidden>…     */
  /*   </span>                                                           */
  /* Hover or keyboard focus opens; click/tap pins it open (click again, */
  /* Escape, blur, or a click outside dismisses). One open at a time.    */
  /* The bubble is position:fixed and clamped inside the viewport, so   */
  /* it is never clipped by table scrollers and sits above modals.       */
  /* ------------------------------------------------------------------ */

  var tipCounter = 0;
  var openTipBtn = null;
  var openTipPinned = false;

  function tipBubble(btn) {
    var wrap = btn.closest(".tip-wrap");
    return wrap ? wrap.querySelector(".tip-bubble") : null;
  }

  function positionTip(btn) {
    var bubble = tipBubble(btn);
    if (!bubble || bubble.hidden) return;
    var rect = btn.getBoundingClientRect();
    var margin = 12;
    var width = bubble.offsetWidth;
    var height = bubble.offsetHeight;
    var left = Math.min(
      Math.max(rect.left + rect.width / 2 - width / 2, margin),
      Math.max(margin, window.innerWidth - width - margin)
    );
    var top = rect.bottom + 8;
    if (top + height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - height - 8);
    }
    bubble.style.left = left + "px";
    bubble.style.top = top + "px";
  }

  function closeTip() {
    if (!openTipBtn) return;
    var bubble = tipBubble(openTipBtn);
    if (bubble) bubble.hidden = true;
    openTipBtn.setAttribute("aria-expanded", "false");
    openTipBtn = null;
    openTipPinned = false;
  }

  function openTip(btn, pinned) {
    if (openTipBtn && openTipBtn !== btn) closeTip();
    var bubble = tipBubble(btn);
    if (!bubble) return;
    if (!bubble.id) {
      tipCounter += 1;
      bubble.id = "tip-auto-" + tipCounter;
    }
    bubble.setAttribute("role", "tooltip");
    btn.setAttribute("aria-describedby", bubble.id);
    bubble.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    openTipBtn = btn;
    openTipPinned = !!pinned;
    positionTip(btn);
  }

  function tipBtnOf(target) {
    return target && target.closest ? target.closest(".tip-btn") : null;
  }

  document.addEventListener("mouseover", function (event) {
    var btn = tipBtnOf(event.target);
    if (btn && openTipBtn !== btn) openTip(btn, false);
  });

  document.addEventListener("mouseout", function (event) {
    var btn = tipBtnOf(event.target);
    if (!btn || openTipBtn !== btn || openTipPinned) return;
    var wrap = btn.closest(".tip-wrap");
    if (wrap && !wrap.contains(event.relatedTarget)) closeTip();
  });

  document.addEventListener("focusin", function (event) {
    var btn = tipBtnOf(event.target);
    if (btn && openTipBtn !== btn) openTip(btn, false);
  });

  document.addEventListener("focusout", function (event) {
    var btn = tipBtnOf(event.target);
    if (!btn || openTipBtn !== btn) return;
    var wrap = btn.closest(".tip-wrap");
    if (wrap && !wrap.contains(event.relatedTarget)) closeTip();
  });

  document.addEventListener("click", function (event) {
    var btn = tipBtnOf(event.target);
    if (btn) {
      /* Inside a <label> a click would also focus the labelled field. */
      event.preventDefault();
      event.stopPropagation();
      if (openTipBtn === btn && openTipPinned) closeTip();
      else openTip(btn, true);
      return;
    }
    if (openTipBtn && !event.target.closest(".tip-wrap")) closeTip();
  });

  /* Capture, so Escape dismisses the tooltip before any modal/drawer. */
  document.addEventListener(
    "keydown",
    function (event) {
      if (event.key === "Escape" && openTipBtn) {
        event.stopPropagation();
        closeTip();
      }
    },
    true
  );

  window.addEventListener("resize", function () {
    if (openTipBtn) positionTip(openTipBtn);
  });
  document.addEventListener(
    "scroll",
    function () {
      if (openTipBtn) positionTip(openTipBtn);
    },
    true
  );

  /* The Next.js app injects the blog featured-image upload into the post
     form at runtime; give that field its tooltip when it appears. */
  function enhanceFeaturedImageTip() {
    var input = document.getElementById("post-image-input");
    if (!input || document.getElementById("tip-blog-featured-image")) return;
    var label = document.querySelector('label[for="post-image-input"]');
    if (!label) return;
    var wrap = document.createElement("span");
    wrap.className = "tip-wrap";
    wrap.innerHTML =
      '<button type="button" class="tip-btn" aria-expanded="false" ' +
      'aria-describedby="tip-blog-featured-image" ' +
      'aria-label="About the featured image upload">?</button>' +
      '<span class="tip-bubble" id="tip-blog-featured-image" role="tooltip" hidden>' +
      "Optional. JPG, PNG, GIF, WebP or AVIF, up to 5 MB (checked by file " +
      "content, not just the name). The image becomes the blog listing " +
      "thumbnail, the homepage hero slider image and thumbnail, and the " +
      "post page hero. Leave it empty when editing to keep the current image." +
      "</span>";
    label.appendChild(wrap);
  }
  enhanceFeaturedImageTip();
  if (window.MutationObserver) {
    new MutationObserver(enhanceFeaturedImageTip).observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  /* ------------------------------------------------------------------ */
  /* Charts (Chart.js, vendored — only where the canvas exists)          */
  /* ------------------------------------------------------------------ */

  if (!window.Chart) return;

  var BRAND = "#2e7cc0";
  var BRAND_DARK = "#155282";
  var BRAND_DARKER = "#0e3a5c";
  var BRAND_LIGHT = "#6798c5";
  var NAVY = "#0d1b2e";
  var ACCENT = "#f59e0b";
  var PALETTE = [BRAND, ACCENT, BRAND_DARK, BRAND_LIGHT, NAVY, "#38bdf8", "#94a3b8", BRAND_DARKER];

  Chart.defaults.font.family =
    "'Poppins', ui-sans-serif, system-ui, sans-serif";
  Chart.defaults.color = "#64748b";

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function legendBottom() {
    return {
      position: "bottom",
      labels: { boxWidth: 10, boxHeight: 10, padding: 14, usePointStyle: true }
    };
  }
  /* Doughnut legend labels carry the count and share, so the legend
     always sums to the centre/subtitle total (Brian 2026-12-18). */
  function doughnutLegend() {
    return {
      position: "bottom",
      labels: {
        /* Compact so 6+ groups fit the fixed-height card without
           the last legend row clipping (Brian 2026-12-18). */
        boxWidth: 8, boxHeight: 8, padding: 6, usePointStyle: true,
        font: { size: 11 },
        generateLabels: function (chart) {
          var data = chart.data.datasets[0].data || [];
          var total = data.reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
          return chart.data.labels.map(function (label, i) {
            var v = Number(data[i]) || 0;
            if (chart.$empty) { v = 0; }
            var pct = total && !chart.$empty ? Math.round(v / total * 100) : 0;
            var ds = chart.data.datasets[0];
            var color = Array.isArray(ds.backgroundColor)
              ? ds.backgroundColor[i % ds.backgroundColor.length] : ds.backgroundColor;
            return { text: label + " — " + v + " (" + pct + "%)",
              fillStyle: color, strokeStyle: color, pointStyle: "circle",
              hidden: !chart.getDataVisibility(i), index: i };
          });
        }
      }
    };
  }
  var centerTotalPlugin = {
    id: "thCenterTotal",
    afterDraw: function (chart) {
      if (chart.config.type !== "doughnut") return;
      var data = chart.data.datasets[0].data || [];
      var total = chart.$empty ? 0 : data.reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
      var area = chart.chartArea;
      if (!area) return;
      var ctx = chart.ctx;
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = NAVY;
      ctx.font = "700 26px Poppins, sans-serif";
      ctx.fillText(String(total), (area.left + area.right) / 2,
        (area.top + area.bottom) / 2 + 2);
      ctx.fillStyle = "#64748b";
      ctx.font = "600 11px Poppins, sans-serif";
      ctx.fillText(chart.$totalLabel || "total", (area.left + area.right) / 2,
        (area.top + area.bottom) / 2 + 20);
      ctx.restore();
    }
  };

  /* Overview graph type (Brian 2026-12-19): the Graph Type
     dropdown in the graph section switches the main Overview
     graph between Line Graph (the default), Bar Graph, Area
     Graph, Pie Graph and Doughnut Graph. Every type plots the
     SAME selected statistic + timeframe per-period counts, so
     the values always sum to the in-window total reconciled in
     the subtitle. Pie/Doughnut slices are the periods that
     actually have records (zero periods have no slice to draw
     and are named as omitted in the canvas label); their
     slices still sum to that same in-window total, and the
     breakdown doughnut beside the graph is unchanged. The
     choice is remembered in this browser
     (townhall.overviewGraphType.v1, like the sidebar-collapse
     preference) and applied at first paint. */
  var OVERVIEW_GRAPH_TYPES = ["line", "bar", "area", "pie", "doughnut"];
  var OVERVIEW_GRAPH_TYPE_KEY = "townhall.overviewGraphType.v1";
  var OVERVIEW_PALETTE = PALETTE.concat(
    ["#10b981", "#f43f5e", "#8b5cf6", "#14b8a6"]);
  function normalizeGraphType(value) {
    return OVERVIEW_GRAPH_TYPES.indexOf(value) >= 0 ? value : "line";
  }
  function storedGraphType() {
    try {
      return normalizeGraphType(
        window.localStorage.getItem(OVERVIEW_GRAPH_TYPE_KEY));
    } catch (e) { return "line"; }
  }
  function circularPeriodData(labels, values) {
    var out = { labels: [], values: [] };
    (values || []).forEach(function (v, i) {
      if (Number(v) > 0) {
        out.labels.push((labels || [])[i] || ("Period " + (i + 1)));
        out.values.push(Number(v));
      }
    });
    return out;
  }
  function overviewScales() {
    return {
      x: { grid: { display: false },
           ticks: { autoSkip: true, maxRotation: 45,
             font: { size: 11 },
             /* Fewer period labels on a phone-width graph so
                they stay readable instead of crowding. */
             maxTicksLimit: function (ctx) {
               return ctx.chart.width < 420 ? 5 : 10;
             } } },
      /* Counts are whole records: no fractional ticks. */
      y: { beginAtZero: true, suggestedMax: 2,
        ticks: { precision: 0, maxTicksLimit: 6 },
        grid: { color: "rgba(148, 163, 184, 0.2)" } }
    };
  }
  function overviewGraphConfig(graphType, labels, values, datasetLabel) {
    graphType = normalizeGraphType(graphType);
    labels = labels || [];
    values = values || [];
    datasetLabel = datasetLabel || "Votes Cast";
    if (graphType === "pie" || graphType === "doughnut") {
      var circ = circularPeriodData(labels, values);
      var circTotal = circ.values.reduce(function (a, b) {
        return a + b; }, 0);
      return {
        type: graphType,
        data: {
          labels: circTotal ? circ.labels : ["No data yet"],
          datasets: [{
            label: datasetLabel,
            data: circTotal ? circ.values : [1],
            backgroundColor: circTotal ? OVERVIEW_PALETTE : ["#e2e8f0"],
            borderColor: "#ffffff",
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: graphType === "doughnut" ? "62%" : undefined,
          plugins: {
            /* Compact legend with count + share per period, so
               the legend sums to the in-window total even with
               many periods (Month/Day/Hour). */
            legend: { position: "bottom",
              labels: { boxWidth: 8, boxHeight: 8, padding: 6,
                usePointStyle: true, font: { size: 11 },
                generateLabels: doughnutLegend().labels.generateLabels } },
            tooltip: { padding: 10,
              callbacks: { label: function (item) {
                if (item.chart.$empty)
                  return "No records in this timeframe";
                var data = item.dataset.data || [];
                var t = data.reduce(function (a, b) {
                  return a + (Number(b) || 0); }, 0);
                var v = Number(item.parsed) || 0;
                return item.label + ": " + v + " (" +
                  (t ? Math.round(v / t * 100) : 0) +
                  "% of the in-timeframe total)";
              } } }
          }
        },
        plugins: [centerTotalPlugin]
      };
    }
    if (graphType === "bar") {
      return {
        type: "bar",
        data: {
          labels: labels,
          datasets: [{
            label: datasetLabel,
            data: values,
            backgroundColor: BRAND,
            hoverBackgroundColor: BRAND_DARK,
            borderRadius: 6,
            maxBarThickness: 28
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: legendBottom(),
            tooltip: {
              mode: "index", intersect: false, padding: 10,
              displayColors: false,
              callbacks: {
                label: function (item) {
                  return (item.dataset.label || "Count") + ": " +
                    item.parsed.y;
                }
              }
            }
          },
          scales: overviewScales()
        }
      };
    }
    /* Line Graph (default, unchanged) and Area Graph: the same
       marked points per period joined by the line; Area fills
       under the line more strongly. Monotone interpolation:
       sparse counts (a single 1 among 0s) must not overshoot
       below zero or invent bumps between buckets. */
    return {
      type: "line",
      data: {
        labels: labels,
        datasets: [{
          label: datasetLabel,
          data: values,
          borderColor: BRAND,
          backgroundColor: graphType === "area"
            ? "rgba(46, 124, 192, 0.35)"
            : "rgba(46, 124, 192, 0.12)",
          borderWidth: 3,
          pointStyle: "circle",
          pointBackgroundColor: BRAND,
          pointBorderColor: "#ffffff",
          pointBorderWidth: 1.5,
          pointRadius: labels.length > 14 ? 2.5 : 3.5,
          pointHoverRadius: 6,
          pointHitRadius: 10,
          cubicInterpolationMode: "monotone",
          tension: 0.3,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: legendBottom(),
          tooltip: {
            mode: "index", intersect: false, padding: 10,
            displayColors: false,
            callbacks: {
              label: function (item) {
                return (item.dataset.label || "Count") + ": " +
                  item.parsed.y;
              }
            }
          }
        },
        scales: overviewScales()
      }
    };
  }
  /* Counts are whole records: never a fractional axis. Small
     series get headroom so a single record is not pinned to
     the top of the graph. */
  function overviewAdjustY(chart, series) {
    if (!chart.options.scales || !chart.options.scales.y) return;
    var maxValue = 0;
    (series || []).forEach(function (data) {
      (data || []).forEach(function (v) {
        maxValue = Math.max(maxValue, Number(v) || 0);
      });
    });
    var y = chart.options.scales.y;
    y.beginAtZero = true;
    y.suggestedMax = maxValue <= 1 ? 2 : undefined;
    y.ticks = Object.assign({}, y.ticks,
      { precision: 0, maxTicksLimit: 6 });
    delete y.ticks.stepSize;
  }

  /* Shared setter used by the data wirings (static live store /
     Next admin wiring): replaces labels+series, keeps a zero state
     honest (single grey "No data yet" slice), redraws. */
  window.TownHallAdminCharts = {
    graphTypes: OVERVIEW_GRAPH_TYPES,
    normalizeGraphType: normalizeGraphType,
    storedGraphType: storedGraphType,
    set: function (id, labels, series, opts) {
      opts = opts || {};
      var canvas = document.getElementById(id);
      if (!canvas || !window.Chart || !Chart.getChart) return false;
      var chart = Chart.getChart(canvas);
      if (!chart) return false;
      var values = (series && series[0]) || [];
      var total = values.reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
      if (id === "chart-votes") {
        /* Switching graph type recreates the chart in the new
           type with the exact same labels + per-period values
           (Chart.js cannot morph line<->pie in place); staying
           on the same type updates in place below. */
        var graphType = normalizeGraphType(
          opts.graphType || storedGraphType());
        var datasetLabel = (opts.datasetLabels && opts.datasetLabels[0]) ||
          (chart.data.datasets[0] && chart.data.datasets[0].label) ||
          "Votes Cast";
        if (chart.$graphType !== graphType) {
          chart.destroy();
          var fresh = new Chart(canvas, overviewGraphConfig(
            graphType, labels, values, datasetLabel));
          fresh.$graphType = graphType;
          fresh.$totalLabel = opts.totalLabel || "total";
          fresh.$empty = !total &&
            (graphType === "pie" || graphType === "doughnut");
          overviewAdjustY(fresh, series);
          fresh.update();
          return true;
        }
      }
      var isCircular = chart.config.type === "doughnut" ||
        chart.config.type === "pie";
      if (isCircular && !total) {
        chart.data.labels = ["No data yet"];
        chart.data.datasets = [{ data: [1], backgroundColor: ["#e2e8f0"],
          borderColor: "#ffffff", borderWidth: 2 }];
        chart.$empty = true;
      } else if (id === "chart-votes" && isCircular) {
        /* Pie/Doughnut main graph: one slice per period with
           records; zero periods are omitted, slices sum to the
           in-window total. */
        var circ = circularPeriodData(labels, values);
        var prevCirc = chart.data.datasets[0] || {};
        chart.data.labels = circ.labels;
        chart.data.datasets = [Object.assign({}, prevCirc, {
          data: circ.values,
          backgroundColor: OVERVIEW_PALETTE,
          borderColor: "#ffffff", borderWidth: 2
        })];
        if (opts.datasetLabels && opts.datasetLabels[0])
          chart.data.datasets[0].label = opts.datasetLabels[0];
        chart.$empty = false;
      } else {
        chart.data.labels = labels || [];
        chart.data.datasets = (series || []).map(function (data, i) {
          var prev = chart.data.datasets[i] || {};
          var ds = Object.assign({}, prev, { data: data || [] });
          if (opts.datasetLabels && opts.datasetLabels[i])
            ds.label = opts.datasetLabels[i];
          if (isCircular) {
            ds.backgroundColor = PALETTE;
            ds.borderColor = "#ffffff"; ds.borderWidth = 2;
          }
          return ds;
        });
        chart.$empty = false;
      }
      chart.$totalLabel = opts.totalLabel || "total";
      if (!isCircular) {
        overviewAdjustY(chart, series);
        if (chart.config.type === "line") {
          /* Markers stay visible on dense timeframes (Month/Day)
             without swamping the line. */
          chart.data.datasets.forEach(function (ds) {
            ds.pointRadius = (labels || []).length > 14 ? 2.5 : 3.5;
            ds.pointHoverRadius = 6;
            ds.pointHitRadius = 10;
          });
        }
      }
      chart.update();
      return true;
    }
  };

  var votesCanvas = document.getElementById("chart-votes");
  if (votesCanvas) {
    /* Overview graph: the selected statistic (Statistic dropdown
       above the title, default Votes Cast) over the selected
       timeframe, in the Graph Type the admin picked (Line Graph
       by default; remembered in this browser and shown in the
       dropdown at first paint, no line-then-switch flash). Real
       data is wired in by the data wiring; per-period counts, so
       the values sum to the in-window total (not a running
       total) in every graph type. */
    var initialGraphType = storedGraphType();
    var graphTypeSel = document.getElementById("chart-graph-type");
    if (graphTypeSel) graphTypeSel.value = initialGraphType;
    var votesChart = new Chart(votesCanvas, overviewGraphConfig(
      initialGraphType, MONTHS,
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "Votes Cast"));
    votesChart.$graphType = initialGraphType;
    votesChart.$totalLabel = "total";
    votesChart.$empty = initialGraphType === "pie" ||
      initialGraphType === "doughnut";
  }

  var petitionsCanvas = document.getElementById("chart-petitions");
  if (petitionsCanvas) {
    new Chart(petitionsCanvas, {
      type: "doughnut",
      data: {
        labels: ["Yes", "No"],
        datasets: [
          {
            data: [0, 0],
            backgroundColor: PALETTE,
            borderColor: "#ffffff",
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: { legend: doughnutLegend() }
      },
      plugins: [centerTotalPlugin]
    });
  }

  var membersCanvas = document.getElementById("chart-members");
  if (membersCanvas) {
    new Chart(membersCanvas, {
      type: "bar",
      data: {
        labels: MONTHS,
        datasets: [
          {
            label: "New members",
            data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            backgroundColor: BRAND,
            hoverBackgroundColor: BRAND_DARK,
            borderRadius: 6,
            maxBarThickness: 28
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, suggestedMax: 2, ticks: { precision: 0, maxTicksLimit: 6 }, grid: { color: "rgba(148, 163, 184, 0.2)" } }
        }
      }
    });
  }

  var reportsActivityCanvas = document.getElementById("chart-reports-activity");
  if (reportsActivityCanvas) {
    new Chart(reportsActivityCanvas, {
      type: "bar",
      data: {
        labels: MONTHS,
        datasets: [
          {
            label: "Created",
            data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            backgroundColor: BRAND,
            borderRadius: 6,
            maxBarThickness: 22
          },
          {
            label: "Resolved",
            data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            backgroundColor: ACCENT,
            borderRadius: 6,
            maxBarThickness: 22
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: legendBottom() },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, suggestedMax: 2, ticks: { precision: 0, maxTicksLimit: 6 }, grid: { color: "rgba(148, 163, 184, 0.2)" } }
        }
      }
    });
  }

  var reportsDoughnutCanvas = document.getElementById("chart-reports-doughnut");
  if (reportsDoughnutCanvas) {
    new Chart(reportsDoughnutCanvas, {
      type: "doughnut",
      data: {
        labels: ["In Progress", "Completed", "Pending Review", "On Hold"],
        datasets: [
          {
            data: [0, 0, 0, 0],
            backgroundColor: [BRAND, "#10b981", ACCENT, "#94a3b8"],
            borderColor: "#ffffff",
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: { legend: doughnutLegend() }
      },
      plugins: [centerTotalPlugin]
    });
  }
})();

/* Fit-viewport: label stacked table cells from their column headers. */
(function () {
  function labelTables(root) {
    (root || document).querySelectorAll("table").forEach(function (table) {
      var heads = Array.prototype.map.call(table.querySelectorAll("thead th"), function (th) { var c = th.cloneNode(true); c.querySelectorAll(".tip-wrap, .tip-bubble, button").forEach(function (n) { n.remove(); }); return c.textContent.trim(); });
      if (!heads.length) return;
      table.querySelectorAll("tbody tr").forEach(function (tr) {
        Array.prototype.forEach.call(tr.children, function (td, i) {
          if (td.tagName === "TD" && heads[i]) td.setAttribute("data-label", heads[i]);
        });
      });
    });
  }
  labelTables(document);
  new MutationObserver(function () { labelTables(document); }).observe(document.body, { childList: true, subtree: true });
})();
