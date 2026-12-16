/* TownHall Admin Dashboard — front-end behaviour.
   Vanilla JS, no dependencies (Chart.js is optional and guarded).
   All actions update the page in place. */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  function toastContainer() {
    var box = document.getElementById("admin-toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "admin-toasts";
      box.className =
        "pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2";
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    return box;
  }

  window.adminToast = function (message) {
    var toast = document.createElement("div");
    toast.className =
      "admin-toast pointer-events-auto flex items-start gap-2.5 rounded-xl bg-navy px-4 py-3 text-sm font-medium text-white shadow-lg";
    toast.setAttribute("role", "status");

    var dot = document.createElement("span");
    dot.className = "mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent";
    dot.setAttribute("aria-hidden", "true");

    var text = document.createElement("span");
    text.textContent = message;

    toast.appendChild(dot);
    toast.appendChild(text);
    toastContainer().appendChild(toast);

    window.setTimeout(function () {
      toast.classList.add("is-leaving");
      window.setTimeout(function () {
        toast.remove();
      }, 260);
    }, 3400);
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
    if (event.key === "Escape" && sidebarIsOpen()) setSidebar(false);
  });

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

  var votesCanvas = document.getElementById("chart-votes");
  if (votesCanvas) {
    new Chart(votesCanvas, {
      type: "line",
      data: {
        labels: MONTHS,
        datasets: [
          {
            label: "Votes cast",
            data: [412, 468, 521, 497, 563, 612, 588, 645, 701, 664, 728, 794],
            borderColor: BRAND,
            backgroundColor: "rgba(46, 124, 192, 0.12)",
            borderWidth: 2.5,
            pointBackgroundColor: BRAND,
            pointRadius: 3,
            tension: 0.35,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grid: { color: "rgba(148, 163, 184, 0.2)" } }
        }
      }
    });
  }

  var petitionsCanvas = document.getElementById("chart-petitions");
  if (petitionsCanvas) {
    new Chart(petitionsCanvas, {
      type: "doughnut",
      data: {
        labels: [
          "Featured",
          "Web Hosting",
          "Cyber Security",
          "Development",
          "AI",
          "Networking",
          "Coop",
          "Innovation"
        ],
        datasets: [
          {
            data: [9, 14, 7, 11, 6, 5, 8, 4],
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
        plugins: { legend: legendBottom() }
      }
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
            data: [38, 44, 51, 47, 59, 66, 61, 72, 78, 69, 84, 91],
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
          y: { beginAtZero: true, grid: { color: "rgba(148, 163, 184, 0.2)" } }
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
            data: [18, 22, 19, 25, 21, 27, 24, 29, 26, 31, 28, 33],
            backgroundColor: BRAND,
            borderRadius: 6,
            maxBarThickness: 22
          },
          {
            label: "Resolved",
            data: [15, 19, 20, 22, 20, 24, 23, 26, 25, 28, 27, 30],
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
          y: { beginAtZero: true, grid: { color: "rgba(148, 163, 184, 0.2)" } }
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
            data: [14, 11, 5, 3],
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
        plugins: { legend: legendBottom() }
      }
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
