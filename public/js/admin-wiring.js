/* TownHall admin wiring — hydrates the original admin templates from
   /api/admin/* and persists every action. Loaded after the original
   admin.js and each page's inline script; demo handlers for handled
   actions are pre-empted in the capture phase, while sidebar, search,
   status filters and modal open/close keep their original behaviour.
   Rows/cards are cloned from the templates' own markup patterns. */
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
  /* __TH__.page is the template path ("admin/petitions.html"); loaders and
     handlers below key on the bare file name. */
  var page = (TH.page || location.pathname || "index.html").toLowerCase().split("/").pop() || "index.html";
  var user = TH.user || null;

  /* ---------------- helpers ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function toast(msg, options) {
    if (typeof window.adminToast === "function") window.adminToast(msg, options);
  }
  function slug(v) {
    return String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function titleCase(v) {
    return String(v || "").replace(/[-_]+/g, " ").replace(/\w\S*/g, function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function fmtNum(v) { return num(v).toLocaleString("en-US"); }
  function fmtDate(v, opts) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d)) return String(v);
    return d.toLocaleDateString("en-US", opts || { month: "short", day: "numeric", year: "numeric" });
  }
  function fmtDateTime(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d)) return String(v);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) +
      " · " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  function relTime(v) {
    if (!v) return "";
    var d = new Date(v); if (isNaN(d)) return String(v);
    var s = Math.floor((Date.now() - d.getTime()) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " hr ago";
    if (s < 86400 * 7) return Math.floor(s / 86400) + " d ago";
    return fmtDate(v);
  }
  function initials(name) {
    return String(name || "?").trim().split(/\s+/).slice(0, 2)
      .map(function (w) { return w.charAt(0).toUpperCase(); }).join("") || "?";
  }
  /* first defined value among keys; supports "a.b" paths */
  function pick(obj, keys, fallback) {
    if (!obj) return fallback;
    for (var i = 0; i < keys.length; i++) {
      var parts = keys[i].split("."), cur = obj, ok = true;
      for (var j = 0; j < parts.length; j++) {
        if (cur == null || typeof cur !== "object" || !(parts[j] in cur)) { ok = false; break; }
        cur = cur[parts[j]];
      }
      if (ok && cur !== undefined && cur !== null && cur !== "") return cur;
    }
    return fallback;
  }
  function listFrom(data, keys) {
    if (Array.isArray(data)) return bpData(data);
    if (!data || typeof data !== "object") return [];
    for (var i = 0; i < keys.length; i++) if (Array.isArray(data[keys[i]])) return data[keys[i]];
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.results)) return data.results;
    return [];
  }
  function entityFrom(data, keys) {
    if (!data || typeof data !== "object") return data;
    for (var i = 0; i < keys.length; i++)
      if (data[keys[i]] && typeof data[keys[i]] === "object" && !Array.isArray(data[keys[i]])) return data[keys[i]];
    return data;
  }
  function nameOf(v, fallback) {
    if (!v) return fallback || "—";
    if (typeof v === "string") return v;
    return v.name || v.title || fallback || "—";
  }
  function countOf(obj, keys) {
    var v = pick(obj, keys);
    if (v === undefined && obj && obj._count) {
      for (var i = 0; i < keys.length; i++) if (obj._count[keys[i]] !== undefined) return num(obj._count[keys[i]]);
    }
    return num(v);
  }

  /* ---------------- API ---------------- */
  function api(method, path, body) {
    var opts = { method: method, credentials: "same-origin", headers: { Accept: "application/json" } };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var err = new Error((data && data.error) || ("Request failed (" + res.status + ")"));
          err.status = res.status; err.data = data;
          throw err;
        }
        return data;
      });
    });
  }
  function apiTry(method, paths, body) {
    /* try alternate route shapes only when the first is not implemented */
    var i = 0;
    function attempt() {
      return api(method, paths[i], body).catch(function (err) {
        i++;
        if (i < paths.length && (err.status === 404 || err.status === 405)) return attempt();
        throw err;
      });
    }
    return attempt();
  }
  function fail(err, prefix) {
    toast((prefix ? prefix + ": " : "") + (err && err.message ? err.message : "Something went wrong"));
  }
  var busy = {};
  function once(key, fn) {
    if (busy[key]) return Promise.resolve();
    busy[key] = true;
    return Promise.resolve().then(fn).then(
      function (v) { delete busy[key]; return v; },
      function (e) { delete busy[key]; throw e; });
  }

  /* ---------------- status vocabularies ---------------- */
  /* template slug <-> API enum */
  function normStatus(v, map, fallback) {
    var s = slug(String(v || ""));
    if (map[s]) return map[s];
    return s || fallback || "";
  }
  var PETITION_STATUS = { pending: "pending-review", "pending-review": "pending-review", active: "active", open: "active", passed: "passed", approved: "passed", flagged: "flagged", closed: "closed", rejected: "rejected" };
  var PETITION_LABEL = { "pending-review": "Pending Review", active: "Active", passed: "Passed", flagged: "Flagged", closed: "Closed", rejected: "Rejected" };
  var PETITION_API = { "pending-review": "PENDING", active: "ACTIVE", passed: "APPROVED", flagged: "FLAGGED", closed: "CLOSED", rejected: "REJECTED" };
  var BLOG_STATUS = { published: "published", draft: "draft", scheduled: "scheduled" };
  var COMMENT_STATUS = { approved: "approved", pending: "pending", flagged: "flagged", removed: "removed", rejected: "removed", spam: "flagged" };
  var PROJECT_STATUS = { planning: "planning", "on-track": "on-track", "at-risk": "at-risk", completed: "completed", archived: "archived", "in-progress": "on-track", active: "on-track", open: "planning" };
  var PROJECT_API = { planning: "PLANNING", "on-track": "ON_TRACK", "at-risk": "AT_RISK", completed: "COMPLETED", archived: "ARCHIVED" };
  var PROJECT_LABEL = { planning: "Planning", "in-progress": "In Progress", "on-track": "On Track", "at-risk": "At Risk", backlog: "Backlog", "pending-review": "Pending Review", "on-hold": "On Hold", completed: "Completed", archived: "Archived" };
  var ROADMAP_STATUS = { backlog: "draft", draft: "draft", scheduled: "scheduled", planned: "scheduled", "in-progress": "in-progress", completed: "completed", done: "completed" };
  var ROADMAP_API = { draft: "BACKLOG", scheduled: "PLANNED", "in-progress": "IN_PROGRESS", completed: "COMPLETED" };
  var ROADMAP_LABEL = { draft: "Backlog", scheduled: "Scheduled", "in-progress": "In Progress", completed: "Completed" };
  var PMS_STATUS = { open: "open", todo: "open", "to-do": "open", queued: "open", scheduled: "scheduled", planned: "scheduled", active: "in-progress", "in-sprint": "in-progress", "in-progress": "in-progress", "in-review": "in-review", review: "in-review", completed: "completed", done: "completed", released: "completed" };
  var PMS_API = { open: "QUEUED", scheduled: "PLANNED", "in-progress": "IN_SPRINT", "in-review": "IN_SPRINT", completed: "DONE" };
  var SPRINT_API = { scheduled: "PLANNED", "in-progress": "ACTIVE", completed: "COMPLETED" };
  var RELEASE_API = { scheduled: "PLANNED", "in-progress": "PLANNED", completed: "RELEASED" };
  var PMS_LABEL = { open: "Open", scheduled: "Scheduled", "in-progress": "In Progress", "in-review": "In Review", completed: "Completed" };
  var ROLE_LABEL = { ADMIN: "Admin", BOARD: "Board Member", MODERATOR: "Moderator", MEMBER: "Member" };
  function roleEnum(v) {
    var s = String(v || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (s === "BOARD_MEMBER" || s === "BOARD") return "BOARD";
    if (ROLE_LABEL[s]) return s;
    return "MEMBER";
  }
  function roleLabel(v) { return ROLE_LABEL[roleEnum(v)]; }

  var PILL_CLASSES = {
    active: "bg-emerald-100 text-emerald-700", approved: "bg-emerald-100 text-emerald-700",
    published: "bg-emerald-100 text-emerald-700", completed: "bg-emerald-100 text-emerald-700",
    resolved: "bg-emerald-100 text-emerald-700", open: "bg-emerald-100 text-emerald-700",
    live: "bg-emerald-100 text-emerald-700", "on-track": "bg-emerald-100 text-emerald-700",
    passed: "bg-brand/10 text-brand-dark",
    pending: "bg-amber-100 text-amber-700", "pending-review": "bg-amber-100 text-amber-700",
    flagged: "bg-amber-100 text-amber-700", "at-risk": "bg-amber-100 text-amber-700",
    "in-progress": "bg-sky-100 text-sky-700", scheduled: "bg-sky-100 text-sky-700",
    "in-review": "bg-sky-100 text-sky-700",
    draft: "bg-slate-200 text-slate-600", closed: "bg-slate-200 text-slate-600",
    archived: "bg-slate-200 text-slate-600", planning: "bg-slate-100 text-slate-600",
    inactive: "bg-slate-200 text-slate-600", idle: "bg-slate-200 text-slate-600",
    rejected: "bg-red-100 text-red-700", removed: "bg-red-100 text-red-700",
    suspended: "bg-red-100 text-red-700", revoked: "bg-red-100 text-red-700"
  };
  function setPill(pill, status, label) {
    if (!pill) return;
    pill.className = "status-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold " +
      (PILL_CLASSES[status] || "bg-slate-200 text-slate-600");
    pill.textContent = label || titleCase(status);
  }

  /* ---------------- generic UI ---------------- */
  function setToggle(btn, on) {
    if (!btn) return;
    btn.setAttribute("aria-checked", on ? "true" : "false");
    btn.classList.toggle("bg-brand", !!on);
    btn.classList.toggle("bg-slate-300", !on);
    /* Knob offset comes from aria-checked in admin.css only — adding
       translate-x-* would stack Tailwind v4's `translate` property on
       top of the stylesheet transform and overflow the track. */
  }
  function toggleOn(btn) { return btn && btn.getAttribute("aria-checked") === "true"; }

  function setStat(label, value, sub) {
    var target = slug(label);
    $$("main p.text-3xl").forEach(function (valueEl) {
      /* Stat cards are normally <div>s; the Newsletter Subscribers
         card is a whole-card <a> link, so accept either. */
      var card = valueEl.closest("div, a");
      while (card && !/rounded-xl/.test(card.className || "")) card = card.parentElement;
      if (!card) return;
      var labelEl = card.querySelector("p.uppercase");
      if (!labelEl) return;
      var labelClone = labelEl.cloneNode(true);
      labelClone.querySelectorAll(".tip-wrap").forEach(function (el) { el.remove(); });
      var labelSlug = slug(labelClone.textContent);
      if (labelSlug !== target &&
          !(target === "total-members" && labelSlug === "total-residents")) return;
      valueEl.textContent = value == null ? "—" : String(value);
      if (sub !== undefined) {
        var ps = card.querySelectorAll("p");
        var subEl = ps[ps.length - 1];
        if (subEl && subEl !== valueEl && subEl !== labelEl) subEl.textContent = sub;
      }
    });
  }

  /* clone-pattern rendering */
  var patterns = {};
  function capturePattern(key, el) { if (el && !patterns[key]) patterns[key] = el.cloneNode(true); }
  function pattern(key) { return patterns[key] ? patterns[key].cloneNode(true) : null; }
  function renderInto(container, items, key, fill, emptyText) {
    if (!container) return;
    container.innerHTML = "";
    container._itemCount = items.length;
    if (!items.length) {
      var empty = pattern(key);
      if (empty) {
        empty.removeAttribute("data-status"); empty.removeAttribute("data-label");
        var cells = empty.querySelectorAll("td");
        if (cells.length) {
          cells[0].textContent = emptyText || "Nothing here yet.";
          cells[0].setAttribute("colspan", cells.length);
          for (var i = cells.length - 1; i > 0; i--) cells[i].remove();
        } else empty.textContent = emptyText || "Nothing here yet.";
        container.appendChild(empty);
      }
      paginate(container);
      return;
    }
    items.forEach(function (item, idx) {
      var node = pattern(key);
      if (!node) return;
      if (item && item.id !== undefined && item.id !== null) node.setAttribute("data-id", item.id);
      fill(node, item, idx);
      node._filterMatch = true;
      container.appendChild(node);
    });
    paginate(container);
  }
  function cells(row) { return row.querySelectorAll(":scope > td"); }
  function setText(el, v) { if (el) el.textContent = v == null ? "" : String(v); }
  function actionButton(templateBtn, text, action, targetStatus, extraClass) {
    var btn = templateBtn ? templateBtn.cloneNode(true) : document.createElement("button");
    btn.type = "button";
    btn.textContent = text;
    Array.prototype.slice.call(btn.attributes).forEach(function (attr) {
      if (attr.name.indexOf("data-") === 0) btn.removeAttribute(attr.name);
    });
    if (action) btn.setAttribute("data-action", action); else btn.removeAttribute("data-action");
    if (targetStatus) btn.setAttribute("data-target-status", targetStatus);
    else btn.removeAttribute("data-target-status");
    if (extraClass) btn.className = extraClass;
    btn.disabled = false;
    return btn;
  }
  var BTN_PLAIN = "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50";
  var BTN_BRAND = "rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark";
  var BTN_RED = "rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50";
  function setActions(row, buttons) {
    var idx = row.dataset.actionsColumn != null && row.dataset.actionsColumn !== "-1"
      ? Number(row.dataset.actionsColumn) : cells(row).length - 1;
    var td = cells(row)[idx] || cells(row)[cells(row).length - 1];
    if (!td) return;
    var wrap = td.querySelector("div") || td;
    wrap.innerHTML = "";
    buttons.forEach(function (b) { if (b) wrap.appendChild(b); });
  }
  function applyTableFilters(table) {
    if (!table || !table.id) return;
    var search = $('[data-table-search="#' + table.id + '"]');
    var filter = $('[data-status-filter="#' + table.id + '"]');
    var q = search ? search.value.trim().toLowerCase() : "";
    var status = filter ? slug(filter.value) : "all";
    $$("tbody tr", table).forEach(function (row) {
      var okQ = !q || row.textContent.toLowerCase().indexOf(q) !== -1;
      var okS = status === "all" || slug(row.getAttribute("data-status")) === status;
      row._filterMatch = okQ && okS;
    });
    var tbody = table.querySelector("tbody");
    if (tbody) paginate(tbody);
  }
  function refreshFilters() { $$("main table[id]").forEach(applyTableFilters); }

  /* ---- live in-place updates (no screen refresh) ----
     Admin actions paint the new status/counts immediately, roll back
     if the API rejects, and reconcile with the server in the
     background while preserving scroll position and filters. */
  var STAT_LABEL_STATUS = {
    active: "active", "pending-review": "pending-review", pending: "pending",
    passed: "passed", flagged: "flagged", published: "published",
    draft: "draft", drafts: "draft", scheduled: "scheduled",
    suspended: "suspended", approved: "approved", removed: "removed",
    completed: "completed", "in-progress": "in-progress",
    archived: "archived", closed: "closed", rejected: "rejected",
    "in-review": "in-review", resolved: "resolved", open: "open"
  };
  function recountStatusStats() {
    var rows = $$("main tbody tr[data-status], main li[data-status]");
    if (!rows.length) return;
    var counts = {};
    rows.forEach(function (r) {
      var st = slug(r.getAttribute("data-status"));
      counts[st] = (counts[st] || 0) + 1;
    });
    $$("main p.text-3xl").forEach(function (valueEl) {
      var card = valueEl.closest("div");
      while (card && !/rounded-xl/.test(card.className || "")) card = card.parentElement;
      var labelEl = card && card.querySelector("p.uppercase");
      if (!labelEl) return;
      var clone = labelEl.cloneNode(true);
      clone.querySelectorAll(".tip-wrap").forEach(function (el) { el.remove(); });
      var key = STAT_LABEL_STATUS[slug(clone.textContent)];
      if (key && counts[key] !== undefined) valueEl.textContent = String(counts[key]);
      else if (key && Object.keys(counts).length) valueEl.textContent = "0";
    });
  }
  function snapshotRow(row) {
    if (!row) return function () {};
    var parent = row.parentNode, next = row.nextSibling;
    var html = row.innerHTML, status = row.getAttribute("data-status"), hidden = row.hidden;
    return function () {
      if (!row.isConnected && parent) parent.insertBefore(row, next);
      row.innerHTML = html;
      if (status == null) row.removeAttribute("data-status"); else row.setAttribute("data-status", status);
      row.hidden = hidden;
      recountStatusStats(); refreshFilters();
    };
  }
  function paintRowStatus(row, status, label) {
    if (!row) return function () {};
    var rollback = snapshotRow(row);
    row.setAttribute("data-status", status);
    setPill(row.querySelector(".status-pill"), status, label || titleCase(status));
    $$("[data-action][data-target-status]", row).forEach(function (b) {
      var match = slug(b.getAttribute("data-target-status")) === slug(status);
      if (match) { b.setAttribute("data-live-hidden", "1"); b.classList.add("hidden"); }
      else if (b.hasAttribute("data-live-hidden")) { b.removeAttribute("data-live-hidden"); b.classList.remove("hidden"); }
    });
    recountStatusStats(); refreshFilters();
    return rollback;
  }
  function removeRowLive(row) {
    if (!row) return function () {};
    var rollback = snapshotRow(row);
    row.remove();
    recountStatusStats(); refreshFilters();
    return rollback;
  }
  function backgroundReload() {
    var y = window.scrollY;
    return loadPage().then(function () {
      if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
    }).catch(function () { /* optimistic paint already shown */ });
  }

  /* ---------------- pagination (all admin tables/lists) ----------------
     Every list rendered through renderInto() is paged PAGE_SIZE items at
     a time over the full DB result set the loader fetched, so stat cards
     and search/status filters still see every item; the controls show
     the filtered total. Overview summary lists and the reports top-5
     are fixed-size summaries, not paged. The admin list APIs also accept
     ?limit=&offset= (or ?page=) and return total/pagination. */
  var PAGE_SIZE = 5;
  function paginationAnchor(container) {
    if (container.tagName === "TBODY") {
      var table = container.closest("table");
      if (table) {
        var wrap = table.parentElement;
        return wrap && /overflow-x-auto/.test(wrap.className || "") ? wrap : table;
      }
    }
    return container;
  }
  function paginate(container) {
    if (!container || page === "index.html" || page === "reports.html") return;
    var children = Array.prototype.slice.call(container.children);
    var totalItems = typeof container._itemCount === "number" ? container._itemCount : children.length;
    var items = totalItems ? children : [];
    var matched = items.filter(function (el) { return el._filterMatch !== false; });
    var total = matched.length;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    var current = Math.min(Math.max(1, container._page || 1), pages);
    container._page = current;
    var start = (current - 1) * PAGE_SIZE, end = start + PAGE_SIZE;
    matched.forEach(function (el, i) { el._pageIndex = i; });
    items.forEach(function (el) {
      el.hidden = el._filterMatch === false || el._pageIndex < start || el._pageIndex >= end;
    });
    if (!totalItems && children.length) children[0].hidden = false; /* empty-state row */

    var nav = container._paginationEl;
    if (!nav || !document.contains(nav)) {
      nav = document.createElement("nav");
      nav.setAttribute("data-pagination", "");
      nav.className = "mt-4 flex flex-wrap items-center gap-2";
      var anchor = paginationAnchor(container);
      var labelSource = (anchor.id || container.id ||
        (container.closest("table") || {}).id || "list").replace(/-table$/, "");
      nav.setAttribute("aria-label", titleCase(labelSource) + " pagination");
      anchor.parentNode.insertBefore(nav, anchor.nextSibling);
      nav._container = container;
      container._paginationEl = nav;
    }
    var from = total ? start + 1 : 0;
    var to = Math.min(end, total);
    var html = '<p class="min-w-0 flex-1 text-sm text-slate-500">Showing ' +
      from + "\u2013" + to + " of " + total + "</p>";
    html += '<button type="button" data-pagination-page="prev" class="' + BTN_PLAIN +
      (current <= 1 ? " cursor-not-allowed opacity-50" : "") + '"' +
      (current <= 1 ? " disabled" : "") + ">Previous</button>";
    var nums = [];
    for (var n = 1; n <= pages; n++) {
      if (n === 1 || n === pages || Math.abs(n - current) <= 1) nums.push(n);
      else if (nums[nums.length - 1] !== "\u2026") nums.push("\u2026");
    }
    nums.forEach(function (n) {
      if (n === "\u2026") {
        html += '<span class="text-sm text-slate-500" aria-hidden="true">\u2026</span>';
      } else {
        html += '<button type="button" data-pagination-page="' + n + '" class="' +
          (n === current ? BTN_BRAND : BTN_PLAIN) + '"' +
          (n === current ? ' aria-current="page"' : "") +
          ' aria-label="Page ' + n + '">' + n + "</button>";
      }
    });
    html += '<button type="button" data-pagination-page="next" class="' + BTN_PLAIN +
      (current >= pages ? " cursor-not-allowed opacity-50" : "") + '"' +
      (current >= pages ? " disabled" : "") + ">Next</button>";
    nav.innerHTML = html;
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-pagination-page]") : null;
    if (!btn || btn.disabled) return;
    var nav = btn.closest("[data-pagination]");
    var container = nav && nav._container;
    if (!container) return;
    var v = btn.getAttribute("data-pagination-page");
    container._page = v === "prev" ? (container._page || 1) - 1
      : v === "next" ? (container._page || 1) + 1
      : parseInt(v, 10) || 1;
    paginate(container);
  });
  /* search/filter changes restart paging at page 1 (runs after admin.js,
     whose own handlers hide rows directly; applyTableFilters re-pages) */
  function resetPagingFor(selector) {
    var table = selector && $(selector);
    if (!table) return;
    var tbody = table.querySelector("tbody");
    if (tbody) tbody._page = 1;
    applyTableFilters(table);
  }
  document.addEventListener("input", function (e) {
    if (e.target && e.target.getAttribute)
      resetPagingFor(e.target.getAttribute("data-table-search"));
  });
  document.addEventListener("change", function (e) {
    if (e.target && e.target.getAttribute)
      resetPagingFor(e.target.getAttribute("data-status-filter"));
  });
  function closeModal(id) {
    var m = document.getElementById(id);
    if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
  }
  function showError(id, msg) {
    var el = document.getElementById(id);
    if (!el) { if (msg) toast(msg); return; }
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  }
  /* Overview Graph Type (Brian 2026-12-19): Line Graph is the
     default; Bar/Area/Pie/Doughnut Graph redraw the same
     per-period counts. Remembered in this browser. */
  var OVERVIEW_GRAPH_TYPES = ["line", "bar", "area", "pie", "doughnut"];
  var OVERVIEW_GRAPH_TYPE_LABELS = { line: "Line Graph", bar: "Bar Graph",
    area: "Area Graph", pie: "Pie Graph", doughnut: "Doughnut Graph" };
  function normalizeGraphType(v) {
    return OVERVIEW_GRAPH_TYPES.indexOf(v) >= 0 ? v : "line";
  }
  function storedGraphType() {
    try {
      return normalizeGraphType(
        window.localStorage.getItem("townhall.overviewGraphType.v1"));
    } catch (e) { return "line"; }
  }
  function currentGraphType() {
    var sel = document.getElementById("chart-graph-type");
    return normalizeGraphType(sel ? sel.value : storedGraphType());
  }
  function updateChart(id, labels, series, opts) {
    opts = opts || {};
    if (window.TownHallAdminCharts &&
        window.TownHallAdminCharts.set(id, labels, series, opts)) return;
    var canvas = document.getElementById(id);
    if (!canvas || !window.Chart || typeof Chart.getChart !== "function") return;
    var chart = Chart.getChart(canvas);
    var gt = id === "chart-votes"
      ? normalizeGraphType(opts.graphType || storedGraphType()) : null;
    if (chart && gt && chart.$graphType !== gt) {
      chart.destroy();
      chart = null;
    }
    if (!chart) {
      /* admin.js normally creates these charts (zero data until the
         real series arrive); if that init was missed (e.g. Chart.js
         arrived late), create the chart here so the real data still
         shows instead of leaving a blank canvas, in the selected
         Graph Type for the Overview graph (Line Graph default).
         Only the Reports activity/members charts stay plain bars. */
      var circularMain = gt === "pie" || gt === "doughnut";
      var doughnut = circularMain || /doughnut|chart-petitions/.test(id);
      var line = gt === "line" || gt === "area";
      var palette = ["#2e7cc0", "#f59e0b", "#155282", "#6798c5",
        "#0d1b2e", "#38bdf8", "#94a3b8", "#0e3a5c", "#10b981",
        "#f43f5e", "#8b5cf6", "#14b8a6"];
      var values = (series && series[0]) || [];
      var total = values.reduce(function (a, b) {
        return a + (Number(b) || 0); }, 0);
      var chartLabels = labels || [];
      var chartSeries = series || [];
      if (circularMain && total) {
        /* One slice per period with records; zero periods are
           omitted and the slices sum to the in-window total. */
        chartLabels = [];
        var circVals = [];
        values.forEach(function (v, i) {
          if (Number(v) > 0) {
            chartLabels.push((labels || [])[i] || ("Period " + (i + 1)));
            circVals.push(Number(v));
          }
        });
        chartSeries = [circVals];
      }
      chart = new Chart(canvas, {
        type: circularMain ? gt : doughnut ? "doughnut"
          : line ? "line" : "bar",
        data: {
          labels: doughnut && !total ? ["No data yet"] : chartLabels,
          datasets: doughnut && !total
            ? [{ data: [1], backgroundColor: ["#e2e8f0"],
                borderColor: "#ffffff", borderWidth: 2 }]
            : chartSeries.map(function (data, i) {
                if (doughnut)
                  return { label: (opts.datasetLabels &&
                            opts.datasetLabels[i]) || "Votes Cast",
                    data: data || [], backgroundColor: palette,
                    borderColor: "#ffffff", borderWidth: 2 };
                if (line)
                  return { label: (opts.datasetLabels &&
                            opts.datasetLabels[i]) || "Votes Cast",
                    data: data || [], borderColor: "#2e7cc0",
                    backgroundColor: gt === "area"
                      ? "rgba(46, 124, 192, 0.35)"
                      : "rgba(46, 124, 192, 0.12)",
                    borderWidth: 3, pointStyle: "circle",
                    pointBackgroundColor: "#2e7cc0",
                    pointBorderColor: "#ffffff", pointBorderWidth: 1.5,
                    pointRadius: (labels || []).length > 14 ? 2.5 : 3.5,
                    pointHoverRadius: 6, pointHitRadius: 10,
                    cubicInterpolationMode: "monotone", tension: 0.3,
                    fill: true };
                return { label: (opts.datasetLabels &&
                          opts.datasetLabels[i]) ||
                    (id === "chart-votes" ? "Votes Cast"
                      : i === 0 ? "Created" : "Resolved"),
                    data: data || [],
                    backgroundColor: i === 0 ? "#2e7cc0" : "#f59e0b",
                    hoverBackgroundColor: "#155282",
                    borderRadius: 6, maxBarThickness: 28 };
              })
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          cutout: gt === "doughnut" ? "62%" : undefined,
          interaction: line || gt === "bar"
            ? { mode: "index", intersect: false } : undefined,
          plugins: { legend: { position: "bottom",
            labels: { boxWidth: circularMain ? 8 : 10,
              boxHeight: circularMain ? 8 : 10,
              padding: circularMain ? 6 : 14, usePointStyle: true,
              font: circularMain ? { size: 11 } : undefined,
              generateLabels: doughnut ? function (c) {
                var data = c.data.datasets[0].data || [];
                var t = data.reduce(function (a, b) {
                  return a + (Number(b) || 0); }, 0);
                return c.data.labels.map(function (label, i) {
                  var v = c.$empty ? 0 : (Number(data[i]) || 0);
                  var pct = t && !c.$empty
                    ? Math.round(v / t * 100) : 0;
                  var ds = c.data.datasets[0];
                  var color = Array.isArray(ds.backgroundColor)
                    ? ds.backgroundColor[i % ds.backgroundColor.length]
                    : ds.backgroundColor;
                  return { text: label + " \u2014 " + v + " (" + pct + "%)",
                    fillStyle: color, strokeStyle: color,
                    pointStyle: "circle",
                    hidden: !c.getDataVisibility(i), index: i };
                });
              } : undefined } },
            tooltip: circularMain ? { padding: 10,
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
              : line || gt === "bar" ? { mode: "index",
                intersect: false, padding: 10, displayColors: false,
                callbacks: { label: function (item) {
                  return (item.dataset.label || "Count") + ": " +
                    item.parsed.y;
                } } } : undefined },
          scales: doughnut ? {} : {
            x: { grid: { display: false },
                 ticks: { autoSkip: true, maxRotation: 45,
                   font: { size: 11 },
                   maxTicksLimit: function (ctx) {
                     return ctx.chart.width < 420 ? 5 : 10;
                   } } },
            y: { beginAtZero: true, suggestedMax: 2,
                 ticks: { precision: 0, maxTicksLimit: 6 },
                 grid: { color: "rgba(148, 163, 184, 0.2)" } }
          }
        }
      });
      chart.$graphType = gt;
      chart.$totalLabel = opts.totalLabel || "total";
      chart.$empty = doughnut && !total;
      return;
    }
    var exValues = (series && series[0]) || [];
    var exTotal = exValues.reduce(function (a, b) {
      return a + (Number(b) || 0); }, 0);
    var exCircular = chart.config.type === "doughnut" ||
      chart.config.type === "pie";
    if (exCircular && !exTotal) {
      chart.data.labels = ["No data yet"];
      chart.data.datasets = [{ data: [1],
        backgroundColor: ["#e2e8f0"], borderColor: "#ffffff",
        borderWidth: 2 }];
      chart.$empty = true;
    } else if (id === "chart-votes" && exCircular) {
      var circLabels = [], circValues = [];
      exValues.forEach(function (v, i) {
        if (Number(v) > 0) {
          circLabels.push((labels || [])[i] || ("Period " + (i + 1)));
          circValues.push(Number(v));
        }
      });
      chart.data.labels = circLabels;
      chart.data.datasets = [{
        label: (opts.datasetLabels && opts.datasetLabels[0]) ||
          "Votes Cast",
        data: circValues,
        backgroundColor: ["#2e7cc0", "#f59e0b", "#155282", "#6798c5",
          "#0d1b2e", "#38bdf8", "#94a3b8", "#0e3a5c", "#10b981",
          "#f43f5e", "#8b5cf6", "#14b8a6"],
        borderColor: "#ffffff", borderWidth: 2 }];
      chart.$empty = false;
    } else {
      if (labels && labels.length) chart.data.labels = labels;
      (series || []).forEach(function (data, i) {
        if (!chart.data.datasets[i]) return;
        if (data) chart.data.datasets[i].data = data;
        if (opts.datasetLabels && opts.datasetLabels[i])
          chart.data.datasets[i].label = opts.datasetLabels[i];
        if (chart.config.type === "line") {
          chart.data.datasets[i].pointRadius =
            (labels || []).length > 14 ? 2.5 : 3.5;
          chart.data.datasets[i].pointHoverRadius = 6;
          chart.data.datasets[i].pointHitRadius = 10;
        }
        if (exCircular) {
          chart.data.datasets[i].backgroundColor =
            ["#2e7cc0", "#f59e0b", "#155282", "#6798c5", "#0d1b2e",
             "#38bdf8", "#94a3b8", "#0e3a5c"];
          chart.data.datasets[i].borderColor = "#ffffff";
          chart.data.datasets[i].borderWidth = 2;
        }
      });
      chart.$empty = false;
    }
    chart.$totalLabel = opts.totalLabel || "total";
    if (!exCircular && chart.options.scales && chart.options.scales.y) {
      var exMax = 0;
      (series || []).forEach(function (data) {
        (data || []).forEach(function (v) {
          exMax = Math.max(exMax, Number(v) || 0); });
      });
      chart.options.scales.y.suggestedMax = exMax <= 1 ? 2 : undefined;
    }
    chart.update();
  }
  function chartSeries(data) {
    /* [{label|name|category|month, value|count|votes|total, created, resolved}] or {label: n} */
    if (!data) return null;
    if (!Array.isArray(data) && typeof data === "object") {
      var keys = Object.keys(data);
      return { labels: keys.map(titleCase), values: keys.map(function (k) { return num(data[k]); }) };
    }
    if (!Array.isArray(data) || !data.length) return null;
    return {
      labels: data.map(function (d) {
        return typeof d === "object" ? String(pick(d, ["label", "name", "category.name", "category", "month", "status", "title"], "")) : "";
      }),
      values: data.map(function (d) {
        return typeof d === "object" ? num(pick(d, ["votes", "value", "count", "total", "petitions", "petitionCount"], 0)) : num(d);
      }),
      created: data.map(function (d) { return typeof d === "object" ? num(pick(d, ["created", "opened"], 0)) : 0; }),
      resolved: data.map(function (d) { return typeof d === "object" ? num(pick(d, ["resolved", "closed", "completed"], 0)) : 0; })
    };
  }

  /* ---------------- shared state ---------------- */
  var state = {
    editing: {},        /* form name -> entity id being edited (null = create) */
    items: {},          /* page collections by key */
    categories: [],
    currentPolicy: null,
    policies: {},
    lastMeeting: null,  /* meeting id last viewed (detail modal) */
    minutesMeeting: null,
    settings: {},
    overviewTimeframe: null /* latest Admin Overview chart data (XLS/Print) */
  };
  function findItem(key, id) {
    return (state.items[key] || []).filter(function (x) { return String(x.id) === String(id); })[0] || null;
  }
  function rowId(el) {
    var row = el && el.closest ? el.closest("[data-id]") : null;
    return row ? row.getAttribute("data-id") : null;
  }

  function petitionView(p) {
    var yes = countOf(p, ["yes", "yesVotes", "yesCount"]);
    var no = countOf(p, ["no", "noVotes", "noCount"]);
    return {
      id: p.id, title: p.title || "", description: p.description || p.desc || "",
      status: normStatus(p.status, PETITION_STATUS, "pending-review"),
      category: nameOf(p.category, p.categoryName || ""),
      categoryId: pick(p, ["categoryId", "category.id"]),
      author: nameOf(p.author, p.authorName || "—"),
      yes: yes, no: no, total: num(pick(p, ["total", "totalVotes"], yes + no)),
      comments: countOf(p, ["commentCount", "commentsCount", "comments"]),
      deadline: p.deadline || "", createdAt: pick(p, ["createdAt", "submittedAt", "date"]),
      approvedAt: p.approvedAt || null,
      votingWindowMinutes: p.votingWindowMinutes != null ? num(p.votingWindowMinutes) : 60,
      votingClosesAt: p.votingClosesAt || null,
      votingCloseOverride: p.votingCloseOverride || null,
      votingOpen: p.votingOpen, voteStatus: p.voteStatus || ""
    };
  }
  function votesCell(td, yes, no) {
    if (!td) return;
    if (!yes && !no) { td.innerHTML = '<span class="text-slate-400">No votes yet</span>'; return; }
    var pct = Math.round(yes / (yes + no) * 100);
    td.innerHTML = '<span class="font-semibold text-emerald-600">' + fmtNum(yes) + ' Yes</span> ' +
      '<span class="text-slate-400">·</span> <span class="font-semibold text-red-500">' + fmtNum(no) + ' No</span>' +
      '<span class="mt-1.5 block h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">' +
      '<span class="block h-full rounded-full bg-emerald-500" style="width:' + pct + '%"></span></span>';
  }


  var DOUGHNUT_TITLES = {
    "petitions-category": ["Petitions by Category", "petitions"],
    "petitions-status": ["Petitions by Status", "petitions"],
    "projects-status": ["Projects by Status", "projects"]
  };
  function wireDoughnut(selectId, canvasId, titleId, subtitleId, charts) {
    var sel = document.getElementById(selectId);
    if (!sel || !charts || !charts.doughnut) return;
    function apply() {
      var g = charts.doughnut[sel.value];
      if (!g) return;
      updateChart(canvasId, g.labels, [g.values],
        { totalLabel: DOUGHNUT_TITLES[sel.value][1] });
      var t = document.getElementById(titleId);
      if (t) t.textContent = DOUGHNUT_TITLES[sel.value][0];
      var sub = document.getElementById(subtitleId);
      if (sub) sub.textContent = fmtNum(g.total) + " " +
        DOUGHNUT_TITLES[sel.value][1] + " total";
    }
    if (!sel.getAttribute("data-wired")) {
      sel.setAttribute("data-wired", "1");
      sel.addEventListener("change", function () {
        if (sel._charts) { charts = sel._charts; }
        apply();
      });
    }
    sel._charts = charts;
    apply();
  }
  /* ---------------- overview (index) ---------------- */
  function loadOverview() {
    return Promise.all([
      api("GET", bp("/api/admin/overview")),
      api("GET", bp("/api/admin/notifications")).catch(function () { return null; }),
      api("GET", bp("/api/admin/security")).catch(function () { return null; }),
      api("GET", bp("/api/admin/petitions")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0];
      data = data || {};
      var stats = data.stats || data;
      var pending = listFrom(data, ["pendingPetitions", "pending", "petitions"]).map(petitionView);
      var audit = listFrom(data, ["recentAudit", "audit", "activity", "recentActivity"]);
      var meetings = listFrom(data, ["upcomingMeetings", "meetings"]);
      state.items.petitions = pending;

      var members = pick(stats, ["members", "totalMembers", "memberCount"]);
      var activePet = pick(stats, ["activePetitions", "petitions", "petitionCount"]);
      var votes = pick(stats, ["votes", "totalVotes", "votesCast", "voteCount"]);
      var projects = pick(stats, ["openProjects", "projects", "projectCount"]);
      var posts = pick(stats, ["posts", "blogPosts", "postCount"]);
      var upcoming = pick(stats, ["upcomingMeetings"]) !== undefined
        ? num(stats.upcomingMeetings) : meetings.length;
      var inReview = pick(stats, ["commentsInReview", "pendingComments", "flaggedComments", "comments"]);
      var notif = pick(stats, ["notificationsSent", "notifications", "notificationCount"]);
      if (notif === undefined && res[1]) notif = pick(res[1].stats || {}, ["total", "sent"]);
      var deact = pick(stats, ["deactivationRequests", "pendingDeactivations", "deactivations"]);
      if (deact === undefined && res[2])
        deact = listFrom(res[2], ["deactivations"]).filter(function (d) { return slug(d.status) === "pending"; }).length;
      if (res[3] && pick(stats, ["activePetitions"]) === undefined) {
        var allPetitions = listFrom(res[3], ["petitions"]);
        if (allPetitions.length)
          activePet = allPetitions.filter(function (p) { return slug(p.status) === "active"; }).length;
      }
      if (members !== undefined) setStat("Total Members", fmtNum(members), "");
      if (activePet !== undefined) setStat("Active Petitions", fmtNum(activePet),
        pending.length ? pending.length + " awaiting review" : "None awaiting review");
      if (votes !== undefined) setStat("Votes Cast", fmtNum(votes), "");
      if (projects !== undefined) setStat("Open Projects", fmtNum(projects), "");
      if (posts !== undefined) setStat("Blog Posts", fmtNum(posts),
        pick(stats, ["draftPosts", "drafts"]) !== undefined ? fmtNum(stats.draftPosts || stats.drafts) + " drafts" : "");
      setStat("Upcoming Meetings", fmtNum(upcoming),
        meetings.length ? "Next: " + fmtDate(pick(meetings[0], ["startsAt", "date", "startAt"])) : "None scheduled");
      if (inReview !== undefined) setStat("Comments in Review", fmtNum(inReview), "Open the moderation queue");
      setStat("Notifications Sent", notif !== undefined ? fmtNum(notif) : "—", "");
      setStat("Deactivation Requests", deact !== undefined ? fmtNum(deact) : "—", "Review in Security");
      /* Newsletter Subscribers (Brian 2026-12-19): card = currently
         subscribed (matches View Email List "Subscribed"); sub-line
         gives total list size + unsubscribed. Whole card links to
         newsletter.html. Live from /api/admin/overview stats. */
      var nlSubscribed = pick(stats, ["newsletterSubscribers"]);
      var nlTotal = pick(stats, ["newsletterTotal"]);
      var nlUnsubscribed = pick(stats, ["newsletterUnsubscribed"]);
      setStat("Newsletter Subscribers",
        nlSubscribed !== undefined ? fmtNum(nlSubscribed) : "—",
        (nlTotal !== undefined
          ? "currently subscribed · " + fmtNum(nlTotal) + " total on list · " +
            fmtNum(nlUnsubscribed || 0) + " unsubscribed · "
          : "currently subscribed · ") + "view email list");
      /* Open Tickets + Tickets Awaiting Response (Brian
         2026-12-19): live from /api/admin/overview stats. Open =
         status is not Resolved or Closed. Awaiting Response = open
         tickets where the last public reply is from the Member, or
         no staff public reply yet (new/waiting, needing staff);
         internal notes do not count. Whole cards link to List
         Tickets filtered the same way. */
      var openTickets = pick(stats, ["openTickets"]);
      var awaitingTickets = pick(stats, ["ticketsAwaitingResponse"]);
      setStat("Open Tickets",
        openTickets !== undefined ? fmtNum(openTickets) : "—",
        "status is not Resolved or Closed · view open tickets");
      setStat("Tickets Awaiting Response",
        awaitingTickets !== undefined ? fmtNum(awaitingTickets) : "—",
        "last public reply is from the Member, or no staff public " +
        "reply yet · internal notes don’t count · view tickets");

      /* Charts: the Statistic dropdown above the graph title lists
         every stat card at the top of this page (Brian 2026-12-18,
         current card total in brackets) and, with the Timeframe
         dropdown (default Month), drives both charts. Data comes
         from the server per statistic+timeframe (charts.timeframe),
         never sample numbers. Every statistic graphs per-period
         counts: records dated inside each period (for Total
         Members, who joined in that period), so the period values
         sum to the in-window count. Upcoming Meetings counts
         meetings scheduled in each future period. The subtitle,
         XLS export and Print reconcile that in-window sum with
         records before/after the timeframe and any with no date
         shown, up to the stat-card total; the doughnut breaks
         down the full card total. */
      var timeframeSel = document.getElementById("chart-timeframe");
      var statisticSel = document.getElementById("chart-statistic");
      var graphTypeSel = document.getElementById("chart-graph-type");
      /* Graph Type: remembered choice applied once on load;
         after that the dropdown as shown wins. */
      if (graphTypeSel &&
          !graphTypeSel.getAttribute("data-graph-type-init")) {
        graphTypeSel.setAttribute("data-graph-type-init", "1");
        graphTypeSel.value = storedGraphType();
      }
      if (statisticSel) {
        var cardTotals = {
          "members": members, "active-petitions": activePet,
          "votes": votes, "open-projects": projects,
          "blog-posts": posts, "upcoming-meetings": upcoming,
          "comments-in-review": inReview,
          "notifications-sent": notif,
          "deactivation-requests": deact,
          "newsletter-subscribers": nlSubscribed,
          "open-tickets": openTickets,
          "tickets-awaiting-response": awaitingTickets
        };
        Array.prototype.forEach.call(statisticSel.options, function (opt) {
          if (!opt.getAttribute("data-label"))
            opt.setAttribute("data-label", opt.textContent.trim());
          var total = cardTotals[opt.value];
          opt.textContent = opt.getAttribute("data-label") +
            (total !== undefined && total !== null
              ? " (" + fmtNum(total) + ")" : "");
        });
      }
      /* Per-period reconciliation shared by the subtitle (also
         the Print view) and the XLS export: in-window period sum
         + before + after + no date shown = stat-card total. */
      var overviewReconciliation = function (tf, series) {
        var rec = tf.reconciliation || {};
        var inWindow = rec.inWindow !== undefined
          ? num(rec.inWindow) : num(series.total);
        return {
          inWindow: inWindow,
          beforeWindow: num(rec.beforeWindow),
          afterWindow: num(rec.afterWindow),
          undated: rec.undated !== undefined ? num(rec.undated)
            : Math.max(0, num(tf.currentTotal) - inWindow),
          currentTotal: num(tf.currentTotal)
        };
      };
      var overviewDetail = function (tf, count) {
        return count === 1
          ? (tf.statisticDetailSingular || tf.statisticDetail || tf.unit || "record")
          : (tf.statisticDetail || tf.unit || "records");
      };
      var overviewSubtitle = function (tf, series) {
        var rec = overviewReconciliation(tf, series);
        var parts = [OVERVIEW_GRAPH_TYPE_LABELS[currentGraphType()],
          tf.subtitle || "",
          fmtNum(rec.inWindow) + " " + overviewDetail(tf, rec.inWindow) +
            " in the selected timeframe"];
        if (rec.beforeWindow > 0)
          parts.push(fmtNum(rec.beforeWindow) + " before this timeframe");
        if (rec.afterWindow > 0)
          parts.push(fmtNum(rec.afterWindow) + " after this timeframe");
        if (rec.undated > 0)
          parts.push(fmtNum(rec.undated) + " with no date shown");
        parts.push(fmtNum(rec.currentTotal) +
          (tf.statistic === "upcoming-meetings"
            ? " upcoming in total on the stat card"
            : " on the stat card"));
        /* Newsletter: subscribed vs total list size, in subtitle
           and therefore in Print too. */
        if (tf.extraNote) parts.push(tf.extraNote);
        return parts.filter(Boolean).join(" · ");
      };
      var applyTimeframeCharts = function (tf) {
        if (!tf) return;
        state.overviewTimeframe = tf;
        if (timeframeSel && tf.timeframe) timeframeSel.value = tf.timeframe;
        if (statisticSel && tf.statistic) statisticSel.value = tf.statistic;
        var series = tf.series || tf.votes ||
          { labels: [], values: [], total: 0 };
        var statLabel = tf.statisticLabel || "Votes Cast";
        var unit = tf.unit || "records";
        var windowLabel = tf.windowLabel || "in this timeframe";
        var detailLabel = tf.statisticDetail || statLabel;
        var graphType = currentGraphType();
        updateChart("chart-votes", series.labels, [series.values],
          { graphType: graphType, totalLabel: unit,
            datasetLabels: [detailLabel.charAt(0).toUpperCase() +
            detailLabel.slice(1)] });
        var vTitle = document.getElementById("chart-votes-title");
        if (vTitle) vTitle.textContent = statLabel;
        var vCanvas = document.getElementById("chart-votes");
        if (vCanvas) vCanvas.setAttribute("aria-label",
          OVERVIEW_GRAPH_TYPE_LABELS[graphType] + " of " +
          statLabel + " " + windowLabel +
          ", per-period counts: " +
          (tf.statisticDetail || unit) + " in each period" +
          (graphType === "pie" || graphType === "doughnut"
            ? "; slices are the periods with records, periods " +
              "with none are omitted" : ""));
        var vSub = document.getElementById("chart-votes-subtitle");
        if (vSub) vSub.textContent = overviewSubtitle(tf, series);
        /* Summary statistics for the main graph (Brian
           2026-12-26, synced from static): derived only from
           the same per-period values plotted above. */
        (function () {
          var vals = series.values || [], labels = series.labels || [];
          var total = vals.reduce(function (s, v) { return s + num(v); }, 0);
          var peakIndex = vals.reduce(function (best, v, i) {
            return num(v) > num(vals[best]) ? i : best;
          }, 0);
          var active = vals.filter(function (v) { return num(v) > 0; }).length;
          var average = vals.length ? total / vals.length : 0;
          var averageText = average % 1 === 0 ? String(average)
            : average.toFixed(1);
          var setStat = function (id, value, detailId, detail) {
            var el = document.getElementById(id);
            if (el) el.textContent = value;
            var d = document.getElementById(detailId);
            if (d) d.textContent = detail;
          };
          setStat("chart-stat-total", fmtNum(total),
            "chart-stat-total-detail", unit + " " + windowLabel);
          setStat("chart-stat-average", averageText,
            "chart-stat-average-detail", unit + " per graph period");
          setStat("chart-stat-peak", fmtNum(vals[peakIndex] || 0),
            "chart-stat-peak-detail",
            (labels[peakIndex] || "No period") + " \u00b7 " + unit);
          setStat("chart-stat-latest",
            fmtNum(vals[vals.length - 1] || 0),
            "chart-stat-latest-detail",
            (labels[labels.length - 1] || "No period") +
              " \u00b7 " + unit);
          setStat("chart-stat-active", active + " / " + vals.length,
            "chart-stat-active-detail", "periods with " + unit);
          var strip = document.getElementById("chart-votes-statistics");
          if (strip) strip.setAttribute("aria-label",
            "Main graph statistics for " + statLabel + ": " + total +
            " total " + windowLabel + ", average " + averageText +
            " per period, peak " + (vals[peakIndex] || 0) + " in " +
            (labels[peakIndex] || "no period") + ", latest " +
            (vals[vals.length - 1] || 0) + ", " + active + " of " +
            vals.length + " active periods");
        })();
        var vEmpty = document.getElementById("chart-votes-empty");
        if (vEmpty) {
          /* Empty in-window is honest per-period data, not a bug:
             say plainly when the card total sits outside the
             selected timeframe (or has no date shown). */
          vEmpty.textContent = num(tf.currentTotal) > 0
            ? "No " + (tf.statisticDetail || unit) +
              " in the selected timeframe. " +
              fmtNum(tf.currentTotal) + " " +
              (tf.currentTotal === 1 ? unit.replace(/s$/, "") : unit) +
              " on the stat card " +
              (tf.currentTotal === 1 ? "falls" : "fall") +
              " outside the selected timeframe or " +
              (tf.currentTotal === 1 ? "has" : "have") +
              " no date shown."
            : "No records yet — " + statLabel +
              " is 0 on the stat card.";
          vEmpty.classList.toggle("hidden", !!series.total);
          vEmpty.classList.toggle("flex", !series.total);
        }
        var cats = tf.breakdown || tf.petitionsByCategory ||
          { labels: [], values: [], total: 0 };
        updateChart("chart-petitions", cats.labels, [cats.values],
          { totalLabel: unit });
        var pTitle = document.getElementById("chart-petitions-title");
        if (pTitle) pTitle.textContent =
          cats.title || "Petitions by Category";
        var pCanvas = document.getElementById("chart-petitions");
        if (pCanvas) pCanvas.setAttribute("aria-label",
          "Doughnut chart: " + (cats.title || statLabel) +
          " — breakdown of the current stat-card total");
        var pSub = document.getElementById("chart-petitions-subtitle");
        if (pSub) pSub.textContent = "Current total · " +
          fmtNum(cats.total) + " " +
          (cats.total === 1 ? unit.replace(/s$/, "") : unit) +
          " on the stat card";
        var pEmpty = document.getElementById("chart-petitions-empty");
        if (pEmpty) {
          pEmpty.textContent = "No records yet — " + statLabel +
            " is 0 on the stat card.";
          pEmpty.classList.toggle("hidden", !!cats.total);
          pEmpty.classList.toggle("flex", !cats.total);
        }
      };
      state.applyOverviewCharts = applyTimeframeCharts;
      if (data.charts && data.charts.timeframe)
        applyTimeframeCharts(data.charts.timeframe);
      if (graphTypeSel && !graphTypeSel.getAttribute("data-wired")) {
        graphTypeSel.setAttribute("data-wired", "1");
        graphTypeSel.addEventListener("change", function () {
          try {
            window.localStorage.setItem(
              "townhall.overviewGraphType.v1",
              normalizeGraphType(graphTypeSel.value));
          } catch (e) { /* private mode: choice still applies now */ }
          /* Same statistic + timeframe data, new graph type:
             re-render from the payload already loaded. */
          if (state.overviewTimeframe && state.applyOverviewCharts)
            state.applyOverviewCharts(state.overviewTimeframe);
        });
      }
      var reloadOverviewCharts = function () {
        var key = timeframeSel ? timeframeSel.value : "month";
        var stat = statisticSel ? statisticSel.value : "votes";
        if (timeframeSel) timeframeSel.disabled = true;
        if (statisticSel) statisticSel.disabled = true;
        api("GET", bp("/api/admin/overview") +
            "?timeframe=" + encodeURIComponent(key) +
            "&statistic=" + encodeURIComponent(stat))
          .then(function (fresh) {
            if (fresh && fresh.charts)
              applyTimeframeCharts(fresh.charts.timeframe);
          })
          .catch(function (err) { fail(err, "Could not load chart data."); })
          .then(function () {
            if (timeframeSel) timeframeSel.disabled = false;
            if (statisticSel) statisticSel.disabled = false;
          });
      };
      [timeframeSel, statisticSel].forEach(function (sel) {
        if (sel && !sel.getAttribute("data-wired")) {
          sel.setAttribute("data-wired", "1");
          sel.addEventListener("change", reloadOverviewCharts);
        }
      });
      /* XLS download + Print for the chart area (Brian 2026-12-18).
         Both act on the currently selected statistic+timeframe —
         the same payload that drew the charts
         (state.overviewTimeframe, refreshed on every change). */
      var xlsBtn = document.getElementById("chart-xls-download");
      if (xlsBtn && !xlsBtn.getAttribute("data-wired")) {
        xlsBtn.setAttribute("data-wired", "1");
        xlsBtn.addEventListener("click", function () {
          var tf = state.overviewTimeframe;
          if (!tf) { toast("Chart data is still loading — try again in a moment."); return; }
          var series = tf.series || tf.votes ||
            { labels: [], values: [], total: 0 };
          var cats = tf.breakdown || tf.petitionsByCategory ||
            { labels: [], values: [], total: 0 };
          var statLabel = tf.statisticLabel || "Votes Cast";
          var cell = function (v, numeric) {
            return '<Cell><Data ss:Type="' + (numeric ? "Number" : "String") +
              '">' + esc(v) + "</Data></Cell>";
          };
          var row = function (cells) {
            return "<Row>" + cells.join("") + "</Row>";
          };
          var sheet = function (name, header, labels, values, total, totalLabel, extraRows) {
            var rows = [
              row([cell("TownHall Admin Overview — " + name)]),
              row([cell("Statistic"), cell(statLabel)]),
              row([cell("Timeframe"), cell(tf.label || tf.timeframe || "")]),
              row([cell("Graph Type"),
                cell(OVERVIEW_GRAPH_TYPE_LABELS[currentGraphType()])]),
              row([cell("Window"), cell((tf.subtitle || "") + " (" +
                (tf.windowLabel || "") + ")")]),
              row([cell("Stat card total"), cell(num(tf.currentTotal), true)]),
              row([cell("How to read"), cell(name !== statLabel
                ? "Breakdown of the current stat-card total; the groups sum to the card total."
                : "Each period counts " + (tf.statisticDetail || statLabel) +
                  " in that period; the period values sum to the in-timeframe total. " +
                  "In-timeframe + before + after + no date shown = stat card total.")]),
              row([cell("Exported"), cell(new Date().toLocaleString("en-US"))])
            ].concat(tf.extraNote
              ? [row([cell("Definition / note"), cell(tf.extraNote)])]
              : []).concat(extraRows || []);
            rows.push(row([]),
              row([cell(header[0]), cell(header[1])]));
            (labels || []).forEach(function (label, i) {
              rows.push(row([cell(label), cell(num((values || [])[i]), true)]));
            });
            rows.push(row([cell(totalLabel), cell(num(total), true)]));
            return '<Worksheet ss:Name="' + esc(name.slice(0, 31)) + '"><Table>' +
              '<Column ss:Width="220"/><Column ss:Width="120"/>' +
              rows.join("") + "</Table></Worksheet>";
          };
          /* SpreadsheetML 2003 workbook: a real .xls Excel/LibreOffice
             open natively, with numeric value cells (not text). */
          var xls = '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<?mso-application progid="Excel.Sheet"?>\n' +
            '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
            'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
            sheet(statLabel, ["Period", tf.statisticDetail || statLabel],
              series.labels, series.values,
              /* Per-period values sum to the in-timeframe total;
                 the reconciliation rows tie it to the card. */
              series.total,
              "Total in selected timeframe (sum of periods)",
              (function () {
                var rec = overviewReconciliation(tf, series);
                return [
                  row([cell("In selected timeframe (sum of periods)"),
                    cell(rec.inWindow, true)]),
                  row([cell("Before this timeframe"),
                    cell(rec.beforeWindow, true)]),
                  row([cell("After this timeframe"),
                    cell(rec.afterWindow, true)]),
                  row([cell("No date shown"), cell(rec.undated, true)]),
                  row([cell("Reconciled total (stat card total)"),
                    cell(rec.inWindow + rec.beforeWindow +
                      rec.afterWindow + rec.undated, true)]),
                  row([cell("Average per period"),
                    cell(series.values.length
                      ? Math.round((rec.inWindow /
                          series.values.length) * 10) / 10 : 0, true)]),
                  row([cell("Peak period"),
                    cell(series.labels[series.values.indexOf(
                      Math.max.apply(null, series.values.concat([0])))] ||
                      "No period")]),
                  row([cell("Peak period value"),
                    cell(Math.max.apply(null,
                      series.values.concat([0])), true)]),
                  row([cell("Latest period value"),
                    cell(series.values[series.values.length - 1] || 0,
                      true)]),
                  row([cell("Active periods"),
                    cell(series.values.filter(function (v) {
                      return v > 0; }).length, true)])
                ].concat(tf.newsletterTotals ? [
                  row([cell("Newsletter subscribed (stat card)"),
                    cell(num(tf.newsletterTotals.subscribed), true)]),
                  row([cell("Newsletter total on email list"),
                    cell(num(tf.newsletterTotals.total), true)]),
                  row([cell("Newsletter unsubscribed"),
                    cell(num(tf.newsletterTotals.unsubscribed), true)])
                ] : []);
              })()) +
            sheet(cats.title || "Breakdown",
              ["Group", tf.unit || "Records"],
              cats.labels, cats.values, cats.total,
              "Total (stat card total)") +
            "</Workbook>";
          var blob = new Blob(["\ufeff" + xls],
            { type: "application/vnd.ms-excel" });
          var url = URL.createObjectURL(blob);
          var a = document.createElement("a");
          a.href = url;
          a.download = "townhall-overview-" +
            slug(tf.statistic || statLabel) + "-" +
            slug(tf.timeframe || tf.label || "charts") + "-" +
            new Date().toISOString().slice(0, 10) + ".xls";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        });
      }
      var printBtn = document.getElementById("chart-print");
      if (printBtn && !printBtn.getAttribute("data-wired")) {
        printBtn.setAttribute("data-wired", "1");
        printBtn.addEventListener("click", function () {
          /* Print stylesheet (admin.css) shows only #overview-charts
             while this class is on <body> (statistic/timeframe
             controls hidden; the selected statistic is in the
             chart titles/subtitles). Resize the canvases to the
             print layout first so the graphs are not stretched, then
             restore after the print dialog closes. */
          var resizeCharts = function () {
            ["chart-votes", "chart-petitions"].forEach(function (id) {
              var canvas = document.getElementById(id);
              var chart = canvas && window.Chart &&
                typeof Chart.getChart === "function"
                ? Chart.getChart(canvas) : null;
              if (chart) chart.resize();
            });
          };
          var cleanup = function () {
            document.body.classList.remove("printing-overview-charts");
            window.removeEventListener("afterprint", cleanup);
            resizeCharts();
          };
          document.body.classList.add("printing-overview-charts");
          window.addEventListener("afterprint", cleanup);
          requestAnimationFrame(function () {
            resizeCharts();
            try { window.print(); } finally {
              /* Chrome/Firefox block in print() until the dialog
                 closes; afterprint covers the rest. Idempotent. */
              setTimeout(cleanup, 500);
            }
          });
        });
      }

      /* Live update (Brian 2026-12-19): refresh the ticket cards,
         the Statistic totals and the charts every 30 seconds with
         the statistic/timeframe/graph type currently shown, so new
         tickets and replies appear without a reload. Hidden tabs
         are skipped; a failed refresh keeps the last good numbers. */
      if (!state.overviewPollTimer) {
        state.overviewPollTimer = setInterval(function () {
          if (document.hidden) return;
          var key = timeframeSel ? timeframeSel.value : "month";
          var stat = statisticSel ? statisticSel.value : "votes";
          api("GET", bp("/api/admin/overview") +
              "?timeframe=" + encodeURIComponent(key) +
              "&statistic=" + encodeURIComponent(stat))
            .then(function (fresh) {
              if (!fresh) return;
              var freshStats = fresh.stats || {};
              var freshOpen = pick(freshStats, ["openTickets"]);
              var freshAwaiting = pick(freshStats,
                ["ticketsAwaitingResponse"]);
              setStat("Open Tickets",
                freshOpen !== undefined ? fmtNum(freshOpen) : "—",
                "status is not Resolved or Closed · view open tickets");
              setStat("Tickets Awaiting Response",
                freshAwaiting !== undefined ? fmtNum(freshAwaiting) : "—",
                "last public reply is from the Member, or no staff " +
                "public reply yet · internal notes don’t count · " +
                "view tickets");
              if (statisticSel) {
                var totals = {
                  "open-tickets": freshOpen,
                  "tickets-awaiting-response": freshAwaiting
                };
                Array.prototype.forEach.call(statisticSel.options,
                  function (opt) {
                    if (!(opt.value in totals)) return;
                    var total = totals[opt.value];
                    opt.textContent =
                      (opt.getAttribute("data-label") ||
                        opt.textContent.trim()) +
                      (total !== undefined && total !== null
                        ? " (" + fmtNum(total) + ")" : "");
                  });
              }
              if (fresh.charts && fresh.charts.timeframe &&
                  state.applyOverviewCharts)
                state.applyOverviewCharts(fresh.charts.timeframe);
            }).catch(function () { /* keep last good numbers */ });
        }, 30000);
      }

      /* pending approvals */
      var pendingList = $$("main ul").filter(function (ul) {
        return ul.querySelector('[data-action="approve"]');
      })[0];
      if (pendingList) {
        capturePattern("overview-pending", pendingList.querySelector("li"));
        renderInto(pendingList, pending, "overview-pending", function (li, p) {
          li.setAttribute("data-status", "pending");
          li.setAttribute("data-label", p.title);
          var ps = li.querySelectorAll("p");
          setText(ps[0], p.title);
          setText(ps[1], [p.category, "submitted " + relTime(p.createdAt)].filter(Boolean).join(" · "));
          setPill(li.querySelector(".status-pill"), "pending", "Pending");
        }, "No petitions awaiting approval.");
      }
      /* recent activity (audit) */
      var activityList = $$("main ul").filter(function (ul) {
        var h = ul.closest("div") && ul.closest("div").querySelector("h2");
        return h && /Recent Activity/.test(h.textContent);
      })[0];
      if (activityList && audit.length) {
        capturePattern("overview-activity", activityList.querySelector("li"));
        renderInto(activityList, audit.slice(0, 6), "overview-activity", function (li, a) {
          var ps = li.querySelectorAll("p");
          var action = String(pick(a, ["action", "title", "event"], "Activity")).replace(/\./g, " ");
          var target = pick(a, ["target", "details", "description"], "");
          if (ps[0]) ps[0].innerHTML = '<span class="font-semibold">' + esc(titleCase(action)) + "</span>" +
            (target ? " — " + esc(target) : "");
          setText(ps[1], [nameOf(a.actor, pick(a, ["actorName", "user.name"], "")), relTime(pick(a, ["createdAt", "time", "at"]))]
            .filter(function (x) { return x && x !== "—"; }).join(" · "));
        });
      }
      /* upcoming meetings */
      var meetList = $$("main ul").filter(function (ul) {
        var sec = ul.closest("section");
        var h = sec && sec.querySelector("h2");
        return h && /Upcoming Meetings/.test(h.textContent);
      })[0];
      if (meetList) {
        capturePattern("overview-meeting", meetList.querySelector("li"));
        renderInto(meetList, meetings.slice(0, 3), "overview-meeting", function (li, m) {
          var when = pick(m, ["startsAt", "date", "startAt"]);
          var d = when ? new Date(when) : null;
          var spans = li.querySelectorAll("span span");
          if (d && !isNaN(d)) {
            setText(spans[0], d.toLocaleDateString("en-US", { month: "short" }));
            setText(spans[1], d.getDate());
          }
          var ps = li.querySelectorAll("p");
          setText(ps[0], m.title || "Meeting");
          setText(ps[1], [fmtDateTime(when), m.location].filter(Boolean).join(" · "));
        }, "No upcoming meetings scheduled.");
      }
    });
  }

  /* ---------------- petitions ---------------- */
  function loadCategoriesInto(selectId) {
    return api("GET", bp("/api/admin/categories")).then(function (data) {
      state.categories = listFrom(data, ["categories"]);
      var sel = document.getElementById(selectId);
      if (sel && state.categories.length) {
        var current = sel.value;
        var existing = Array.prototype.map.call(sel.options, function (o) { return o.value; });
        state.categories.forEach(function (c) {
          if (existing.indexOf(c.name) !== -1) return;
          var opt = document.createElement("option");
          opt.value = c.name; opt.textContent = c.name;
          sel.appendChild(opt);
        });
        if (current) sel.value = current;
      }
      return state.categories;
    }).catch(function () { return state.categories; });
  }
  function categoryRef(name) {
    var cat = state.categories.filter(function (c) { return c.name === name; })[0];
    var body = { category: name };
    if (cat) { body.categoryId = cat.id; if (cat.slug) body.categorySlug = cat.slug; }
    return body;
  }
  /* Voting close time: admin default duration (default 1 hour). */
  function fmtWindow(minutes) {
    minutes = num(minutes) || 60;
    if (minutes % 1440 === 0) return (minutes / 1440) + (minutes === 1440 ? " day" : " days");
    if (minutes % 60 === 0) return (minutes / 60) + (minutes === 60 ? " hour" : " hours");
    return minutes + (minutes === 1 ? " minute" : " minutes");
  }
  function paintVotingWindow(minutes) {
    var value = document.getElementById("voting-window-value");
    var unit = document.getElementById("voting-window-unit");
    var current = document.getElementById("voting-window-current");
    if (!value || !unit) return;
    minutes = num(minutes) || 60;
    if (minutes % 1440 === 0) { value.value = minutes / 1440; unit.value = "1440"; }
    else if (minutes % 60 === 0) { value.value = minutes / 60; unit.value = "60"; }
    else { value.value = minutes; unit.value = "1"; }
    if (current) current.textContent = "Current default: " + fmtWindow(minutes) + " after each member votes";
  }
  function wireVotingWindowControl() {
    var save = document.getElementById("voting-window-save");
    if (!save) return;
    api("GET", bp("/api/admin/petitions/voting-window")).then(function (r) {
      paintVotingWindow(r && r.votingWindowMinutes);
    }).catch(function () {});
    if (save.dataset.wired) return;
    save.dataset.wired = "1";
    save.addEventListener("click", function () {
      var minutes = Math.floor(num(document.getElementById("voting-window-value").value)) *
        num(document.getElementById("voting-window-unit").value);
      api("PATCH", bp("/api/admin/petitions/voting-window"), { votingWindowMinutes: minutes })
        .then(function (r) {
          paintVotingWindow(r.votingWindowMinutes);
          toast("Voting close time saved: " + fmtWindow(r.votingWindowMinutes) + " after each member votes");
        })
        .catch(function (err) { fail(err, "Could not save the voting close time."); });
    });
  }

  function petitionActionButtons(tplBtn, status) {
    var view = actionButton(tplBtn, "View", null, null, BTN_PLAIN); view.setAttribute("data-view", "");
    var edit = actionButton(tplBtn, "Edit", null, null, BTN_PLAIN); edit.setAttribute("data-edit", "");
    var buttons = [view, edit];
    /* Approve is for petitions awaiting a decision; once Active
       the next step is Mark Passed, once Passed nothing remains. */
    if (status === "active")
      buttons.push(actionButton(tplBtn, "Mark Passed", "approve", "passed", BTN_BRAND));
    else if (status !== "passed" && status !== "rejected")
      buttons.push(actionButton(tplBtn, "Approve", "approve", "active", BTN_BRAND));
    if (status !== "flagged" && status !== "passed" && status !== "closed" && status !== "rejected")
      buttons.push(actionButton(tplBtn, "Flag", "flag", "flagged", BTN_PLAIN));
    if (status === "pending-review" || status === "flagged")
      buttons.push(actionButton(tplBtn, "Reject", "reject", "rejected", BTN_RED));
    buttons.push(actionButton(tplBtn, "Delete", "delete", null, BTN_RED));
    return buttons;
  }
  function paintPetitionStatus(row, status) {
    if (!row) return function () {};
    var rollback = snapshotRow(row);
    row.setAttribute("data-status", status);
    setPill(row.querySelector(".status-pill"), status, PETITION_LABEL[status]);
    var tplBtn = row.querySelector("[data-view]") || row.querySelector("button");
    if (row.tagName === "TR") setActions(row, petitionActionButtons(tplBtn, status));
    else $$("[data-action]", row).forEach(function (b) { b.classList.add("hidden"); });
    recountStatusStats(); refreshFilters();
    return rollback;
  }
  function loadPetitions() {
    var tbody = $("#petitions-table tbody");
    capturePattern("petition-row", tbody && tbody.querySelector("tr"));
    var tplBtn = tbody && tbody.querySelector("[data-view]");
    wireVotingWindowControl();
    return Promise.all([
      api("GET", bp("/api/admin/petitions")),
      loadCategoriesInto("petition-category-input")
    ]).then(function (res) {
      var petitions = listFrom(res[0], ["petitions"]).map(petitionView);
      state.items.petitions = petitions;
      var counts = { active: 0, "pending-review": 0, passed: 0, flagged: 0 };
      petitions.forEach(function (p) { if (counts[p.status] !== undefined) counts[p.status]++; });
      setStat("Active", counts.active); setStat("Pending Review", counts["pending-review"]);
      setStat("Passed", counts.passed); setStat("Flagged", counts.flagged);
      /* rejected is a real status too — offer it in the form + filter */
      ["petition-status-input"].forEach(function (id) {
        var sel = document.getElementById(id);
        if (sel && !sel.querySelector('option[value="rejected"]')) {
          var o = document.createElement("option"); o.value = "rejected"; o.textContent = "Rejected";
          sel.appendChild(o);
        }
      });
      renderInto(tbody, petitions, "petition-row", function (row, p) {
        row.setAttribute("data-status", p.status);
        row.setAttribute("data-label", p.title);
        row.hidden = false;
        var tds = cells(row);
        var ps = tds[0].querySelectorAll("p");
        setText(ps[0], p.title); setText(ps[1], p.category);
        setText(tds[1], p.author);
        votesCell(tds[2], p.yes, p.no);
        setPill(row.querySelector(".status-pill"), p.status, PETITION_LABEL[p.status]);
        setText(tds[4], fmtDate(p.createdAt));
        setActions(row, petitionActionButtons(tplBtn, p.status));
        row._petition = {
          title: p.title, category: p.category, author: p.author,
          submitted: fmtDate(p.createdAt), yes: p.yes, no: p.no,
          comments: p.comments,
          deadline: p.deadline ? String(p.deadline).slice(0, 10) : "",
          desc: p.description,
          votingWindowMinutes: p.votingWindowMinutes,
          votingClosesAt: p.votingCloseOverride || ""
        };
      }, "No petitions yet.");
      refreshFilters();
    });
  }
  function petitionStatus(id, statusSlug, verb, btn) {
    var item = findItem("petitions", id);
    var prevStatus = item && item.status;
    if (item) item.status = statusSlug;
    var row = btn && btn.closest ? btn.closest("tr, li") : null;
    if (!row && id != null)
      row = $$("#petitions-table tbody tr[data-id], main li[data-id]").filter(function (r) {
        return String(r.getAttribute("data-id")) === String(id);
      })[0] || null;
    var rollback = paintPetitionStatus(row, statusSlug);
    /* Detail modal (if open) updates in place too. */
    var modalPill = document.getElementById("petition-detail-pill");
    var modalOpen = modalPill && !document.getElementById("petition-detail-modal").classList.contains("hidden");
    if (modalOpen) {
      setPill(modalPill, statusSlug, PETITION_LABEL[statusSlug]);
      var approveBtn = document.getElementById("petition-detail-approve");
      if (approveBtn) {
        approveBtn.textContent = statusSlug === "active" ? "Mark Passed" : "Approve";
        approveBtn.classList.toggle("hidden", statusSlug === "passed" || statusSlug === "rejected");
      }
    }
    if (page === "index.html" && statusSlug === "active") {
      $$("main p.text-3xl").forEach(function (valueEl) {
        var card = valueEl.closest("div");
        while (card && !/rounded-xl/.test(card.className || "")) card = card.parentElement;
        var labelEl = card && card.querySelector("p.uppercase");
        if (labelEl && slug(labelEl.textContent) === "active-petitions")
          valueEl.textContent = String((parseInt(valueEl.textContent, 10) || 0) + 1);
      });
    }
    return api("PATCH", bp("/api/admin/petitions/") + encodeURIComponent(id),
      { status: PETITION_API[statusSlug] || statusSlug.toUpperCase() })
      .then(function () {
        toast("Petition " + (verb || ("status set to " + (PETITION_LABEL[statusSlug] || statusSlug))));
        backgroundReload();
      })
      .catch(function (err) {
        if (item) item.status = prevStatus;
        rollback();
        if (modalOpen && prevStatus) setPill(modalPill, prevStatus, PETITION_LABEL[prevStatus]);
        throw err;
      });
  }

  /* ---------------- categories ---------------- */
  function loadCategories() {
    var tbody = $("#categories-table tbody");
    capturePattern("category-row", tbody && tbody.querySelector("tr"));
    return Promise.all([
      api("GET", bp("/api/admin/categories")),
      api("GET", bp("/api/admin/overview")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0];
      var votesBySlug = {};
      if (res[1]) (res[1].votesByCategory || []).forEach(function (c) {
        votesBySlug[c.slug || slug(c.category)] = num(c.total);
      });
      var cats = listFrom(data, ["categories"]).slice().sort(function (a, b) {
        return num(a.sortOrder) - num(b.sortOrder);
      });
      state.categories = cats; state.items.categories = cats;
      var totalPet = cats.reduce(function (s, c) { return s + countOf(c, ["petitionCount", "petitions"]); }, 0);
      cats.forEach(function (c) {
        if (c.voteCount === undefined) c.voteCount = votesBySlug[c.slug || slug(c.name)] || 0;
      });
      var totalVotes = cats.reduce(function (s, c) { return s + countOf(c, ["voteCount", "votes"]); }, 0);
      var enabled = cats.filter(function (c) { return c.enabled !== false; }).length;
      setStat("Categories", cats.length);
      setStat("Petitions Categorised", fmtNum(totalPet));
      setStat("Votes in Categories", fmtNum(totalVotes));
      setStat("Enabled", enabled + " of " + cats.length);
      renderInto(tbody, cats, "category-row", function (row, c, idx) {
        var nameSpan = row.querySelector(".category-name");
        setText(nameSpan, c.name);
        var badge = nameSpan && nameSpan.parentNode.querySelector("span:not(.category-name)");
        if (badge && slug(c.name) !== "featured" && !c.curated) badge.remove();
        var desc = nameSpan && nameSpan.parentNode.nextElementSibling;
        setText(desc, c.description || "No description yet.");
        var tds = cells(row);
        setText(tds[2], fmtNum(countOf(c, ["petitionCount", "petitions"])));
        setText(tds[3], fmtNum(countOf(c, ["voteCount", "votes"])));
        var toggle = row.querySelector("[data-toggle]");
        if (toggle) {
          toggle.setAttribute("aria-label", c.name + " category");
          toggle.setAttribute("data-toggle-label", c.name + " category");
          toggle.removeAttribute("data-dynamic-toggle");
          setToggle(toggle, c.enabled !== false);
        }
        /* Delete under the entry (name/description cell). */
        var oldDelete = row.querySelector("[data-category-delete]");
        if (oldDelete) oldDelete.remove();
        var deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = BTN_RED + " mt-2";
        deleteBtn.textContent = "Delete";
        deleteBtn.setAttribute("data-category-delete", "");
        deleteBtn.setAttribute("aria-label", "Delete " + c.name + " category");
        if (nameSpan && nameSpan.parentNode && nameSpan.parentNode.parentNode)
          nameSpan.parentNode.parentNode.appendChild(deleteBtn);
        var up = row.querySelector(".move-up"), down = row.querySelector(".move-down");
        if (up) { up.disabled = idx === 0; up.classList.toggle("opacity-40", idx === 0); up.setAttribute("aria-label", "Move " + c.name + " up"); }
        if (down) { down.disabled = idx === cats.length - 1; down.classList.toggle("opacity-40", idx === cats.length - 1); down.setAttribute("aria-label", "Move " + c.name + " down"); }
      }, "No categories yet.");
    });
  }
  function persistOrder(collection, tbody) {
    var ids = $$("tr[data-id]", tbody).map(function (r) { return r.getAttribute("data-id"); });
    var numeric = ids.map(function (id) { return /^\d+$/.test(id) ? Number(id) : id; });
    return api("PATCH", bp("/api/admin/") + collection, { order: numeric }).catch(function (err) {
      if (err.status !== 404 && err.status !== 405 && err.status !== 400) throw err;
      return Promise.all(numeric.map(function (id, i) {
        var body = collection === "roadmap" ? { rank: i + 1, sortOrder: i } : { sortOrder: i };
        return api("PATCH", bp("/api/admin/") + collection + "/" + encodeURIComponent(id), body);
      }));
    });
  }

  /* ---------------- roadmap ---------------- */
  function loadRoadmap() {
    var tbody = $("#roadmap-table tbody");
    capturePattern("roadmap-row", tbody && tbody.querySelector("tr"));
    return Promise.all([
      api("GET", bp("/api/admin/roadmap")),
      api("GET", bp("/api/admin/petitions")).catch(function () { return null; }),
      api("GET", bp("/api/admin/projects")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0];
      var petitionTitles = {}, projectTitles = {};
      state.roadmapLinks = { petitions: {}, projects: {} };
      listFrom(res[1] || {}, ["petitions"]).forEach(function (p) {
        petitionTitles[p.id] = p.title; state.roadmapLinks.petitions[slug(p.title)] = p.id;
      });
      listFrom(res[2] || {}, ["projects"]).forEach(function (p) {
        projectTitles[p.id] = p.name; state.roadmapLinks.projects[slug(p.name)] = p.id;
      });
      var items = listFrom(data, ["items", "roadmap"]).slice().sort(function (a, b) {
        return num(pick(a, ["rank", "sortOrder"], 0)) - num(pick(b, ["rank", "sortOrder"], 0));
      });
      state.items.roadmap = items;
      var votes = items.reduce(function (s, i) { return s + countOf(i, ["votes", "voteCount"]); }, 0);
      setStat("Roadmap Items", items.length);
      setStat("In Progress", items.filter(function (i) { return normStatus(i.status, ROADMAP_STATUS) === "in-progress"; }).length);
      setStat("Scheduled", items.filter(function (i) { return normStatus(i.status, ROADMAP_STATUS) === "scheduled"; }).length);
      setStat("Total Priority Votes", fmtNum(votes));
      renderInto(tbody, items, "roadmap-row", function (row, item, idx) {
        var status = normStatus(item.status, ROADMAP_STATUS, "draft");
        row.setAttribute("data-status", status);
        setText(row.querySelector(".priority-num"), idx + 1);
        var titleEl = row.querySelector(".roadmap-title");
        setText(titleEl, item.title);
        if (titleEl && titleEl.nextElementSibling) setText(titleEl.nextElementSibling, item.description || "");
        setText(row.querySelector(".roadmap-when"),
          pick(item, ["timeframe", "when", "quarter", "eta"], "—"));
        var tds = cells(row);
        setText(tds[3], fmtNum(countOf(item, ["votes", "voteCount"])));
        var linked = pick(item, ["linked", "linkedLabel"]);
        if (!linked) {
          if (item.petition) linked = "Petition: " + nameOf(item.petition);
          else if (item.project) linked = "Project: " + nameOf(item.project);
          else if (item.petitionTitle) linked = "Petition: " + item.petitionTitle;
          else if (item.projectTitle) linked = "Project: " + item.projectTitle;
          else if (item.petitionId && petitionTitles[item.petitionId]) linked = "Petition: " + petitionTitles[item.petitionId];
          else if (item.projectId && projectTitles[item.projectId]) linked = "Project: " + projectTitles[item.projectId];
          else linked = "—";
        }
        setText(row.querySelector(".roadmap-linked"), linked);
        setPill(row.querySelector(".status-pill"), status, ROADMAP_LABEL[status]);
        var sel = row.querySelector(".roadmap-status");
        if (sel) sel.value = status;
        var up = row.querySelector(".move-up"), down = row.querySelector(".move-down");
        if (up) { up.disabled = idx === 0; up.classList.toggle("opacity-40", idx === 0); }
        if (down) { down.disabled = idx === items.length - 1; down.classList.toggle("opacity-40", idx === items.length - 1); }
      }, "No roadmap items yet.");
    });
  }

  /* ---------------- meetings ---------------- */
  function meetingView(m) {
    var starts = pick(m, ["startsAt", "startAt", "date", "scheduledAt"]);
    var d = starts ? new Date(starts) : null;
    var agenda = m.agenda;
    if (typeof agenda === "string") agenda = agenda.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    if (!Array.isArray(agenda)) agenda = [];
    var minutesPublished = m.minutesPublished === true ||
      slug(pick(m, ["minutesStatus"], "")) === "published" ||
      (!!m.minutes && slug(m.status) === "completed");
    return {
      id: m.id, title: m.title || "Meeting", startsAt: starts,
      date: d && !isNaN(d) ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
        "-" + String(d.getDate()).padStart(2, "0") : "",
      time: d && !isNaN(d) ? String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") : "",
      location: m.location || "Online — TownHall video room",
      agenda: agenda, minutes: m.minutes || "",
      minutesPublished: !!minutesPublished,
      status: slug(m.status || ""),
      zoomMeetingId: m.zoomMeetingId || "", zoomJoinUrl: m.zoomJoinUrl || "",
      manualZoomJoinUrl: m.manualZoomJoinUrl || "",
      joinUrl: m.joinUrl || m.zoomJoinUrl || m.manualZoomJoinUrl || "",
      zoomStartUrl: m.zoomStartUrl || "",
      attending: countOf(m, ["rsvpCount", "attending", "goingCount", "rsvps"]),
      maybe: countOf(m, ["maybeCount", "maybe"]),
      attendance: pick(m, ["attendance"], ""), motions: pick(m, ["motions"], "")
    };
  }
  function zoomLaunchLink(m, label) {
    if (!m.joinUrl) return null;
    var a = document.createElement("a");
    if (/^https:\/\//i.test(m.joinUrl || "")) a.href = m.joinUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label || "Launch Zoom Meeting";
    a.className = BTN_BRAND + " inline-block";
    a.setAttribute("data-zoom-launch", "");
    return a;
  }
  /* The one join action on an upcoming-meeting card: a "Join Meeting"
     link to the Zoom/manual join URL, shown only when the meeting
     actually has a join link (no separate Launch Zoom button
     alongside it, and no disabled placeholder when there is none). */
  function joinMeetingAction(m) {
    var link = zoomLaunchLink(m, "Join Meeting");
    if (!link) return null;
    link.setAttribute("data-join-meeting", "");
    return link;
  }
  function showZoomNotice(message, ok) {
    var grid = document.getElementById("upcoming-meetings");
    if (!grid || !message) return;
    var notice = document.getElementById("zoom-notice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "zoom-notice";
      notice.setAttribute("role", "status");
      grid.parentNode.insertBefore(notice, grid);
    }
    notice.className = "mb-4 rounded-lg border p-3 text-sm " + (ok
      ? "border-emerald-100 bg-emerald-100 text-emerald-700"
      : "border-amber-100 bg-amber-100 text-amber-700");
    notice.textContent = message;
  }
  function loadMeetings() {
    var grid = document.getElementById("upcoming-meetings");
    var tbody = $("#meetings-table tbody");
    capturePattern("meeting-card", grid && grid.querySelector("article"));
    capturePattern("meeting-row", tbody && tbody.querySelector("tr"));
    var publishBtn = tbody && tbody.querySelector('[data-action="publish-minutes"]');
    capturePattern("meeting-publish-btn", publishBtn);
    return api("GET", bp("/api/admin/meetings")).then(function (data) {
      var all = listFrom(data, ["meetings"]).map(meetingView);
      state.items.meetings = all;
      var now = Date.now();
      var upcoming = all.filter(function (m) {
        return m.startsAt && new Date(m.startsAt).getTime() >= now - 86400000 &&
          m.status !== "completed" && m.status !== "cancelled";
      }).sort(function (a, b) { return new Date(a.startsAt) - new Date(b.startsAt); });
      var past = all.filter(function (m) { return upcoming.indexOf(m) === -1; })
        .sort(function (a, b) { return new Date(b.startsAt) - new Date(a.startsAt); });
      var thisMonth = all.filter(function (m) {
        var d = new Date(m.startsAt), n = new Date();
        return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
      }).length;
      setStat("Upcoming", upcoming.length);
      setStat("This Month", thisMonth, "Meetings in " + new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }));
      var motions = all.reduce(function (s, m) { return s + num(String(m.motions).split(" ")[0]); }, 0);
      setStat("Motions Passed", motions || "—", motions ? undefined : "Not tracked yet");
      var att = all.filter(function (m) { return m.attendance !== ""; });
      setStat("Avg Attendance", att.length ?
        Math.round(att.reduce(function (s, m) { return s + num(String(m.attendance).replace("%", "")); }, 0) / att.length) + "%" : "—",
        att.length ? undefined : "Not tracked yet");

      renderInto(grid, upcoming, "meeting-card", function (card, m) {
        var ps = card.querySelectorAll("p");
        var d = new Date(m.startsAt);
        setText(ps[0], isNaN(d) ? "" :
          d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) +
          " · " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
        setText(card.querySelector("h3"), m.title);
        setText(ps[1], m.location);
        var ul = card.querySelector("ul");
        if (ul) {
          var liPattern = ul.querySelector("li");
          ul.innerHTML = "";
          (m.agenda.length ? m.agenda : ["No agenda items yet."]).forEach(function (item) {
            var li = liPattern ? liPattern.cloneNode(true) : document.createElement("li");
            var span = li.querySelector("span:last-child") || li;
            span.textContent = item;
            ul.appendChild(li);
          });
        }
        var footer = card.querySelector("div span");
        if (footer) {
          footer.setAttribute("data-rsvp", "");
          footer.innerHTML = '<span class="font-bold text-slate-900">' + fmtNum(m.attending) +
            '</span> attending · <span class="font-bold text-slate-900">' + fmtNum(m.maybe) + "</span> maybe";
        }
        card.querySelectorAll("[data-zoom-launch], [data-join-meeting]")
          .forEach(function (el) { el.remove(); });
        var footerRow = card.querySelector("div.mt-4") || card.lastElementChild;
        var joinAction = joinMeetingAction(m);
        if (footerRow && joinAction) footerRow.appendChild(joinAction);
        var editBtn = card.querySelector("[data-edit-meeting]");
        if (!editBtn) {
          editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.setAttribute("data-edit-meeting", "");
          editBtn.className = BTN_PLAIN;
          var cardFooter = card.querySelector("div.mt-4") || card.lastElementChild;
          if (cardFooter) cardFooter.appendChild(editBtn);
        }
        editBtn.textContent = "Edit";
        card._meeting = {
          title: m.title, location: m.location, agenda: m.agenda,
          date: m.date, time: m.time, attending: m.attending, maybe: m.maybe,
          joinUrl: m.joinUrl, manualZoomJoinUrl: m.manualZoomJoinUrl,
          zoomJoinUrl: m.zoomJoinUrl
        };
      }, "No upcoming meetings scheduled.");

      renderInto(tbody, past, "meeting-row", function (row, m) {
        var status = m.minutesPublished ? "published" : "draft";
        row.setAttribute("data-status", status);
        row.setAttribute("data-label", m.title + " — " + fmtDate(m.startsAt));
        row.hidden = false;
        var tds = cells(row);
        setText(tds[0], m.title);
        setText(tds[1], fmtDate(m.startsAt));
        setPill(row.querySelector(".status-pill"), status, status === "published" ? "Published" : "Draft");
        var tpl = row.querySelector("[data-view-meeting]");
        var view = actionButton(tpl, "View", null, null, BTN_PLAIN); view.setAttribute("data-view-meeting", "");
        var editMeeting = actionButton(tpl, "Edit", null, null, BTN_PLAIN); editMeeting.setAttribute("data-edit-meeting", "");
        var edit = actionButton(tpl, "Edit Minutes", null, null, BTN_PLAIN); edit.setAttribute("data-edit-minutes", "");
        var buttons = [view, editMeeting, edit];
        var rowLaunch = zoomLaunchLink(m);
        if (rowLaunch) buttons.push(rowLaunch);
        if (!m.minutesPublished && m.minutes)
          buttons.push(actionButton(pattern("meeting-publish-btn") || tpl, "Publish Minutes",
            "publish-minutes", "published", BTN_BRAND));
        setActions(row, buttons);
        row._past = {
          title: m.title, date: fmtDate(m.startsAt), dateISO: m.date, time: m.time,
          location: m.location, agenda: m.agenda, minutes: m.minutes
        };
      }, "No past meetings yet.");
      refreshFilters();
    });
  }

  /* ---------------- blog ---------------- */
  function blogView(p) {
    var status = normStatus(pick(p, ["status"], p.published ? "published" : "draft"), BLOG_STATUS, "draft");
    return {
      id: p.id, slug: p.slug || "", title: p.title || "", excerpt: p.excerpt || "",
      body: p.body || p.content || "", category: nameOf(p.category, p.categoryName || ""),
      author: nameOf(p.author, p.authorName || "—"), status: status,
      featured: !!p.featured, image: p.image || "", views: countOf(p, ["views", "viewCount"]),
      comments: countOf(p, ["commentCount", "commentsCount", "comments"]),
      date: pick(p, ["publishedAt", "createdAt", "date"])
    };
  }
  function loadBlog() {
    ensureFeaturedImageField();
    ensureBlogEditor();
    var tbody = $("#posts-table tbody");
    capturePattern("post-row", tbody && tbody.querySelector("tr"));
    var tplBtn = tbody && tbody.querySelector("[data-edit]");
    return Promise.all([api("GET", bp("/api/admin/blog")), loadCategoriesInto("post-category-input")])
      .then(function (res) {
        var posts = listFrom(res[0], ["posts", "blogPosts", "blog"]).map(blogView);
        state.items.posts = posts;
        setStat("Published", posts.filter(function (p) { return p.status === "published"; }).length);
        setStat("Drafts", posts.filter(function (p) { return p.status === "draft"; }).length);
        setStat("Scheduled", posts.filter(function (p) { return p.status === "scheduled"; }).length);
        setStat("Total Views", fmtNum(posts.reduce(function (s, p) { return s + p.views; }, 0)));
        renderInto(tbody, posts, "post-row", function (row, p) {
          row.setAttribute("data-status", p.status);
          row.setAttribute("data-label", p.title);
          row.hidden = false;
          var tds = cells(row);
          var ps = tds[0].querySelectorAll("p");
          if (ps[0]) ps[0].innerHTML = (p.status === "published" && p.slug
            ? '<a href="/blog-post.html?slug=' + encodeURIComponent(p.slug) + '" class="text-brand hover:underline">' + esc(p.title) + "</a>"
            : esc(p.title)) + (p.featured ?
            ' <span class="ml-1 inline-flex items-center rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Featured</span>' : "");
          setText(ps[1], p.category);
          setText(tds[1], p.author);
          setPill(row.querySelector(".status-pill"), p.status, titleCase(p.status));
          /* Columns by header name, so counts/date/actions always land
             under Views / Comments / Date / Actions respectively. */
          var heads = $$("#posts-table thead th").map(function (th) {
            var clone = th.cloneNode(true);
            clone.querySelectorAll(".tip-wrap").forEach(function (el) { el.remove(); });
            return clone.textContent.trim().toLowerCase();
          });
          var col = function (name, fallback) {
            var i = heads.indexOf(name);
            return tds[i === -1 ? fallback : i];
          };
          setText(col("views", 3), fmtNum(p.views));
          setText(col("comments", 4), fmtNum(p.comments));
          setText(col("date", 5), p.date ? fmtDate(p.date) : "—");
          row.dataset.actionsColumn = String(heads.indexOf("actions"));
          var edit = actionButton(tplBtn, "Edit", null, null, BTN_PLAIN); edit.setAttribute("data-edit", "");
          var buttons = [edit];
          if (p.status === "published" && p.slug) {
            // Every blog post links to its generated individual page.
            var view = document.createElement("a");
            view.href = "/blog-post.html?slug=" + encodeURIComponent(p.slug);
            view.textContent = "View";
            view.className = BTN_PLAIN + " inline-block";
            buttons.push(view);
          }
          if (p.status === "published") {
            buttons.push(actionButton(tplBtn, "Unpublish", "unpublish", "draft", BTN_PLAIN));
            buttons.push(actionButton(tplBtn, p.featured ? "Unfeature" : "Feature", "feature", null, BTN_PLAIN));
          } else {
            buttons.push(actionButton(tplBtn, "Publish", "publish", "published", BTN_BRAND));
            if (p.status === "scheduled")
              buttons.push(actionButton(tplBtn, "Unpublish", "unpublish", "draft", BTN_PLAIN));
          }
          buttons.push(actionButton(tplBtn, "Delete", "delete", null, BTN_RED));
          setActions(row, buttons);
          row._post = {
            title: p.title, category: p.category, author: p.author, status: p.status,
            featured: p.featured, excerpt: p.excerpt, body: p.body, image: p.image
          };
        }, "No blog posts yet.");
        refreshFilters();
      });
  }

  /* ---------------- policies ---------------- */
  var POLICY_HREF = {
    privacy: "../privacy.html", terms: "../terms-of-service.html",
    "terms-of-service": "../terms-of-service.html",
    cookie: "../cookie-policy.html", "cookie-policy": "../cookie-policy.html",
    "privacy-settings": "../privacy-settings.html"
  };
  function loadPolicies() {
    var tbody = null;
    $$("main table").forEach(function (t) { if (t.querySelector("[data-policy-row]")) tbody = t.querySelector("tbody"); });
    capturePattern("policy-row", tbody && tbody.querySelector("tr"));
    return api("GET", bp("/api/admin/policies")).then(function (data) {
      var policies = listFrom(data, ["policies"]);
      state.items.policies = policies;
      state.policies = {};
      policies.forEach(function (p) { state.policies[p.slug] = p; });
      var published = policies.filter(function (p) { return p.published; }).length;
      var latest = policies.slice().sort(function (a, b) {
        return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
      })[0];
      setStat("Policy Pages", policies.length);
      setStat("Published", published);
      setStat("Drafts", policies.length - published, "Not yet visible to members");
      if (latest) setStat("Last Updated", fmtDate(latest.updatedAt), latest.title);
      renderInto(tbody, policies, "policy-row", function (row, p) {
        row.setAttribute("data-status", p.published ? "published" : "draft");
        row.setAttribute("data-policy-row", p.slug);
        var nameEl = row.querySelector(".policy-name");
        setText(nameEl, p.title);
        var fileEl = nameEl && nameEl.nextElementSibling;
        setText(fileEl, (POLICY_HREF[p.slug] || ("../" + p.slug + ".html")).replace("../", ""));
        setText(row.querySelector(".policy-date"), fmtDate(p.updatedAt));
        setPill(row.querySelector(".status-pill"), p.published ? "published" : "draft",
          p.published ? "Published" : "Draft");
        var toggle = row.querySelector("[data-policy-toggle]");
        if (toggle) {
          toggle.setAttribute("data-policy-toggle", p.slug);
          toggle.setAttribute("data-policy-name", p.title);
          toggle.setAttribute("data-toggle-label", p.title + " published");
          toggle.setAttribute("aria-label", p.title + " published");
          setToggle(toggle, !!p.published);
        }
        var edit = row.querySelector("[data-edit-policy]");
        if (edit) edit.setAttribute("data-edit-policy", p.slug);
        var preview = row.querySelector("a");
        if (preview) preview.href = POLICY_HREF[p.slug] || ("../" + p.slug + ".html");
      }, "No policy pages yet.");
      var current = state.policies[state.currentPolicy] || policies[0];
      if (current) fillPolicyEditor(current, false);
    });
  }
  function fillPolicyEditor(p, scroll) {
    state.currentPolicy = p.slug;
    var title = document.getElementById("policy-title");
    var body = document.getElementById("policy-body");
    if (title) title.value = p.title || "";
    if (body) body.value = p.body || "";
    setText(document.getElementById("editor-policy-name"), p.title);
    setText(document.getElementById("editor-policy-date"), fmtDate(p.updatedAt));
    var preview = document.getElementById("policy-preview");
    if (preview) preview.href = POLICY_HREF[p.slug] || ("../" + p.slug + ".html");
    showError("policy-error", "");
    if (scroll) {
      var ed = document.getElementById("policy-editor");
      if (ed) ed.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  /* ---------------- notifications ---------------- */
  function notificationEmailStatus(message, isError) {
    var el = document.getElementById("notification-email-status");
    if (!el) return;
    el.textContent = message || "";
    el.className = "rounded-lg border px-3 py-2 text-sm " + (isError
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-emerald-200 bg-emerald-50 text-emerald-800") + (message ? "" : " hidden");
  }
  function loadNotificationEmail() {
    var email = document.getElementById("notification-from-email");
    if (!email) return;
    api("GET", bp("/api/admin/notifications/email")).then(function (data) {
      data = data || {};
      // Show only the saved system email in the field; a fallback
      // (MAIL_FROM / administrator) is reported, not prefilled, so
      // saving the form never silently adopts it as the setting.
      email.value = data.configuredEmail != null
        ? data.configuredEmail : (data.fromEmail || "");
      var name = document.getElementById("notification-from-name");
      if (name) name.value = data.fromName || "TownHall";
      if (data.fromEmail && data.source && data.source !== "system-setting") {
        notificationEmailStatus("No system email is saved here yet, so all " +
          "TownHall email is currently delivered from " + data.fromEmail +
          (data.source === "admin-fallback"
            ? " (the administrator email fallback). Set an address on " +
              "your site's own domain above and save."
            : " (the server MAIL_FROM setting)."), true);
      } else if (data.fromEmail && data.sameDomain === false) {
        notificationEmailStatus("Note: " + data.fromEmail +
          " is not on the same domain as this site (" + (data.siteHost || "") +
          "). Use an address on your site's own domain or receivers may reject the mail or mark it as spam.", true);
      }
    }).catch(function () { /* keep the empty form */ });
    var testBtn = document.getElementById("notification-email-test");
    if (testBtn && !testBtn.dataset.thBound) {
      testBtn.dataset.thBound = "1";
      testBtn.addEventListener("click", function () {
        testBtn.disabled = true;
        notificationEmailStatus("Sending test email…", false);
        api("POST", bp("/api/admin/notifications/email"), { test: true })
          .then(function (data) {
            notificationEmailStatus("Test email sent to " + (data.to || "you") +
              " from " + (data.fromEmail || "the From address") + ". Check your inbox (and spam folder).", false);
            toast("Test email sent");
          })
          .catch(function (err) {
            notificationEmailStatus((err && err.message) || "The test email could not be sent.", true);
          })
          .then(function () { testBtn.disabled = false; });
      });
    }
  }
  function loadNotifications() {
    loadNotificationEmail();
    var tbody = null;
    $$("main table").forEach(function (t) {
      if (/Notification|Type/.test(t.textContent) && t.querySelector("[data-toggle]")) tbody = t.querySelector("tbody");
    });
    capturePattern("template-row", tbody && tbody.querySelector("tr"));
    var list = document.getElementById("recent-broadcasts");
    capturePattern("broadcast-item", list && list.querySelector("li"));
    return api("GET", bp("/api/admin/notifications")).then(function (data) {
      data = data || {};
      var templates = listFrom(data, ["templates", "notificationTemplates"]);
      var broadcasts = listFrom(data, ["broadcasts", "recentBroadcasts"]);
      var stats = data.stats || {};
      state.items.templates = templates; state.items.broadcasts = broadcasts;
      var sent = pick(stats, ["sentThisMonth", "sent", "totalSent", "notificationsSent", "total"]);
      var rate = pick(stats, ["deliveryRate", "deliveredRate"]);
      var unread = pick(stats, ["unread", "unreadCount"]);
      if (sent !== undefined) setStat("Sent This Month", fmtNum(sent), "Notifications sent in total");
      if (rate === undefined) setStat("Delivery Rate", "—", "In-app delivery");
      if (rate !== undefined) setStat("Delivery Rate", (num(rate) <= 1 ? Math.round(num(rate) * 1000) / 10 : num(rate)) + "%");
      if (unread !== undefined) setStat("Unread", fmtNum(unread));
      setStat("Active Templates",
        templates.filter(function (t) { return t.enabled !== false; }).length + " of " + templates.length);
      /* delivery bars */
      var bars = [
        ["Email delivered", pick(stats, ["emailDeliveryRate", "emailDeliveredRate"])],
        ["In-app delivered", pick(stats, ["inAppDeliveryRate", "inappDeliveryRate"])],
        ["Email opened", pick(stats, ["emailOpenRate", "openRate"])],
        ["Broadcast click-through", pick(stats, ["broadcastClickRate", "clickRate"])]
      ];
      $$("main div").forEach(function (div) {
        bars.forEach(function (pair) {
          if (pair[1] === undefined) return;
          var spans = div.querySelectorAll(":scope > span");
          if (spans.length === 2 && spans[0].textContent.trim() === pair[0]) {
            var pct = num(pair[1]) <= 1 ? Math.round(num(pair[1]) * 1000) / 10 : num(pair[1]);
            spans[1].textContent = pct + "%";
            var bar = div.parentElement && div.parentElement.querySelector("div div");
            if (bar) bar.style.width = pct + "%";
          }
        });
      });
      renderInto(tbody, templates, "template-row", function (row, t) {
        var tds = cells(row);
        var ps = tds[0].querySelectorAll("p");
        setText(ps[0], t.name || t.title);
        setText(ps[1], t.description || "");
        setText(tds[1], Array.isArray(t.channels) ? t.channels.join(" + ") : (t.channel || "Email + In-app"));
        setText(tds[2], t.trigger || t.event || "—");
        var toggle = row.querySelector("[data-toggle]");
        if (toggle) {
          var label = (t.name || t.title) + " notifications";
          toggle.setAttribute("aria-label", label);
          toggle.setAttribute("data-toggle-label", label);
          setToggle(toggle, t.enabled !== false);
        }
        setText(tds[4], t.lastSentAt ? relTime(t.lastSentAt) : (t.lastSent || "—"));
      }, "No notification templates yet.");
      renderInto(list, broadcasts, "broadcast-item", function (li, b) {
        var ps = li.querySelectorAll("p");
        setText(ps[0], b.title || b.subject);
        setText(ps[1], [b.audience || "All members",
          Array.isArray(b.channels) ? b.channels.join(" + ") : b.channel,
          b.sentCount !== undefined ? fmtNum(b.sentCount) + " sent" : null,
          fmtDate(pick(b, ["createdAt", "sentAt", "date"]))]
          .filter(Boolean).join(" · "));
      }, "No broadcasts sent yet.");
    });
  }

  /* ---------------- members ---------------- */
  function memberView(m) {
    var suspended = m.suspended === true || slug(m.status) === "suspended";
    var history = pick(m, ["votingHistory", "history", "votes"], []);
    if (!Array.isArray(history)) history = [];
    return {
      id: m.id, name: m.name || "", email: m.email || "",
      role: roleEnum(m.role), status: suspended ? "suspended" : "active",
      votes: countOf(m, ["voteCount", "votesCast", "votes"]),
      petitions: countOf(m, ["petitionCount", "petitions"]),
      joined: pick(m, ["createdAt", "joinedAt", "joined"]),
      avatar: m.avatar || null,
      experience: pick(m, ["experience", "bio"], "Cooperative member."),
      badges: Array.isArray(m.badges) ? m.badges : [roleLabel(m.role)],
      history: history.map(function (h) {
        return {
          petition: String(pick(h, ["petition.title", "petitionTitle", "title", "petition"], ""))
            .replace(/^I petition to /i, ""),
          vote: /no/i.test(String(pick(h, ["choice", "vote"], "YES"))) ? "No" : "Yes"
        };
      })
    };
  }
  function openMemberPassword(id) {
    var m = findItem("members", id);
    state.passwordMember = id;
    var label = document.getElementById("member-password-member");
    if (label) label.textContent = m ? m.name + " (" + m.email + ")" : "";
    ["member-password-new", "member-password-confirm"].forEach(function (fid) {
      var el = document.getElementById(fid); if (el) el.value = "";
    });
    showError("member-password-error", "");
    closeModal("member-detail-modal");
    var modal = document.getElementById("member-password-modal");
    if (modal) {
      modal.classList.remove("hidden"); modal.classList.add("flex");
      var first = document.getElementById("member-password-new");
      if (first) first.focus();
    }
  }
  function loadMembers() {
    var tbody = $("#members-table tbody");
    capturePattern("member-row", tbody && tbody.querySelector("tr"));
    var tplBtn = tbody && tbody.querySelector("[data-view]");
    /* the form/filter predate the BOARD role — add it from existing options */
    var roleSel = document.getElementById("member-role-input");
    if (roleSel && !Array.prototype.some.call(roleSel.options, function (o) { return o.value === "Board Member"; })) {
      var o = document.createElement("option"); o.value = "Board Member"; o.textContent = "Board Member";
      roleSel.insertBefore(o, roleSel.options[1] || null);
    }
    var filter = $('[data-status-filter="#members-table"]');
    if (filter && !filter.querySelector('option[value="board"]')) {
      var fo = document.createElement("option"); fo.value = "board"; fo.textContent = "Board Members";
      filter.insertBefore(fo, filter.options[2] || null);
    }
    return api("GET", bp("/api/admin/members")).then(function (data) {
      var members = listFrom(data, ["members", "users"]).map(memberView);
      state.items.members = members;
      setStat("Total Members", members.length);
      setStat("Admins", members.filter(function (m) { return m.role === "ADMIN"; }).length);
      setStat("Moderators", members.filter(function (m) { return m.role === "MODERATOR"; }).length);
      setStat("Suspended", members.filter(function (m) { return m.status === "suspended"; }).length);
      renderInto(tbody, members, "member-row", function (row, m) {
        row.setAttribute("data-status", m.status === "suspended" ? "suspended" : slug(roleLabel(m.role)).replace("-member", ""));
        row.setAttribute("data-label", m.name);
        row.hidden = false;
        var tds = cells(row);
        var spans = tds[0].querySelectorAll("span");
        if (spans[0]) {
          var av = document.createElement("img");
          av.src = (m.avatar && !/avatar-default\.svg/.test(m.avatar))
            ? bp(m.avatar) : bp("/images/avatar-default.svg");
          av.alt = m.name;
          av.className = spans[0].className + " object-cover";
          spans[0].replaceWith(av);
        } else if (spans[0]) spans[0].textContent = initials(m.name);
        if (spans[2]) spans[2].textContent = m.name;
        if (spans[3]) spans[3].textContent = m.email;
        var rolePill = tds[1].querySelector("span") || tds[1];
        var roleClasses = { Admin: "bg-brand/10 text-brand-dark", "Board Member": "bg-sky-100 text-sky-700", Moderator: "bg-amber-100 text-amber-700", Member: "bg-slate-100 text-slate-600" };
        rolePill.className = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold " + roleClasses[roleLabel(m.role)];
        rolePill.textContent = roleLabel(m.role);
        setText(tds[2], fmtNum(m.votes));
        setText(tds[3], fmtNum(m.petitions));
        setText(tds[4], m.joined ? fmtDate(m.joined, { month: "short", year: "numeric" }) : "—");
        setPill(row.querySelector(".status-pill"), m.status, m.status === "suspended" ? "Suspended" : "Active");
        var view = actionButton(tplBtn, "View", null, null, BTN_PLAIN); view.setAttribute("data-view", "");
        var edit = actionButton(tplBtn, "Edit", null, null, BTN_PLAIN); edit.setAttribute("data-edit", "");
        var pw = actionButton(tplBtn, "Change Password", null, null, BTN_PLAIN);
        pw.setAttribute("data-change-password", "");
        var buttons = [view, edit, pw];
        var isSelf = user && String(m.id) === String(user.id);
        if (m.status === "suspended") {
          buttons.push(actionButton(tplBtn, "Reinstate", "reinstate", "active", BTN_BRAND));
        } else if (!isSelf) {
          if (m.role !== "ADMIN") buttons.push(actionButton(tplBtn, "Promote", "promote", null, BTN_PLAIN));
          buttons.push(actionButton(tplBtn, "Suspend", "suspend", "suspended", BTN_RED));
        }
        setActions(row, buttons);
        row._member = {
          name: m.name, email: m.email, role: roleLabel(m.role), status: m.status,
          votes: String(m.votes), petitions: String(m.petitions),
          joined: m.joined ? fmtDate(m.joined, { month: "short", year: "numeric" }) : "—",
          avatar: m.avatar || null,
          avatarClass: spans[0] ? spans[0].className : "",
          experience: m.experience, badges: m.badges, history: m.history
        };
      }, "No members yet.");
      refreshFilters();
    });
  }

  /* ---------------- roles ---------------- */
  var PERMISSION_LABELS = [
    "Approve petitions", "Moderate comments", "Manage members", "Publish blog posts",
    "Manage meetings", "Manage projects / PMS", "View reports", "Manage settings", "Manage roles"
  ];
  function permissionKey(label) {
    return slug(label).replace(/-/g, "_");
  }
  function loadRoles() {
    var tables = $$("main table");
    var matrixTable = tables.filter(function (t) { return /Permission/.test(t.textContent); })[0];
    var assignTable = tables.filter(function (t) { return t.querySelector("[data-role-select]"); })[0];
    if (assignTable) capturePattern("role-assign-row", assignTable.querySelector("tbody tr"));
    return Promise.all([
      api("GET", bp("/api/admin/roles")),
      api("GET", bp("/api/admin/members")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0] || {};
      /* normalise matrix to {ROLE: {permission_key: bool}} */
      var matrix = {};
      var entries = listFrom(data, ["permissions", "matrix", "roles"]);
      if (entries.length && entries[0] && entries[0].permission !== undefined) {
        entries.forEach(function (e) {
          var role = roleEnum(e.role);
          matrix[role] = matrix[role] || {};
          matrix[role][permissionKey(String(e.permission))] = !!(e.allowed !== undefined ? e.allowed : e.enabled);
          matrix[role][slug(String(e.permission))] = matrix[role][permissionKey(String(e.permission))];
        });
      } else if (data.matrix && typeof data.matrix === "object" && !Array.isArray(data.matrix)) {
        Object.keys(data.matrix).forEach(function (role) {
          matrix[roleEnum(role)] = {};
          var perms = data.matrix[role] || {};
          Object.keys(perms).forEach(function (k) {
            matrix[roleEnum(role)][permissionKey(k)] = !!perms[k];
            matrix[roleEnum(role)][slug(k)] = !!perms[k];
          });
        });
      } else if (entries.length) {
        entries.forEach(function (r) {
          var role = roleEnum(r.role || r.name);
          matrix[role] = {};
          var perms = r.permissions || {};
          if (Array.isArray(perms)) perms.forEach(function (p) {
            if (typeof p === "string") matrix[role][permissionKey(p)] = true;
            else matrix[role][permissionKey(String(p.permission || p.name))] = !!(p.allowed !== undefined ? p.allowed : p.enabled);
          });
          else Object.keys(perms).forEach(function (k) { matrix[role][permissionKey(k)] = !!perms[k]; });
        });
      }
      state.items.matrix = matrix;
      if (matrixTable) {
        var roleOrder = ["ADMIN", "BOARD", "MODERATOR", "MEMBER"];
        $$("tbody tr", matrixTable).forEach(function (row) {
          var label = cells(row)[0].textContent.trim();
          var key = permissionKey(label);
          $$("[data-toggle]", row).forEach(function (toggle, i) {
            var role = roleOrder[i];
            toggle.setAttribute("data-role", role);
            toggle.setAttribute("data-permission", key);
            toggle.setAttribute("data-permission-label", label);
            if (role === "ADMIN") { toggle.disabled = true; setToggle(toggle, true); return; }
            var allowed = matrix[role] && (matrix[role][key] !== undefined ? matrix[role][key] : matrix[role][slug(label)]);
            if (allowed !== undefined) setToggle(toggle, !!allowed);
          });
        });
      }
      var members = listFrom(res[1] || data, ["members", "users"]).map(memberView);
      if (!members.length) members = listFrom(data, ["members", "assignments"]).map(memberView);
      state.items.members = members;
      /* role cards counts */
      $$("main h3").forEach(function (h) {
        var label = h.textContent.trim();
        if (!ROLE_LABEL[roleEnum(label)] || slug(label) === "member" && label !== "Member") return;
        var countEl = h.parentElement && h.parentElement.querySelector("span");
        if (countEl && /members?/.test(countEl.textContent)) {
          var n = members.filter(function (m) { return roleLabel(m.role) === label; }).length;
          countEl.textContent = n + (n === 1 ? " member" : " members");
        }
      });
      if (assignTable) {
        renderInto(assignTable.querySelector("tbody"), members, "role-assign-row", function (row, m) {
          var tds = cells(row);
          var ps = tds[0].querySelectorAll("p");
          setText(ps[0], m.name); setText(ps[1], m.email);
          var pill = row.querySelector(".role-pill");
          var roleClasses = { Admin: "bg-brand/10 text-brand-dark", "Board Member": "bg-sky-100 text-sky-700", Moderator: "bg-amber-100 text-amber-700", Member: "bg-slate-200 text-slate-600" };
          if (pill) {
            pill.className = "role-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold " + roleClasses[roleLabel(m.role)];
            pill.textContent = roleLabel(m.role);
          }
          var sel = row.querySelector("[data-role-select]");
          if (sel) {
            sel.setAttribute("data-member", m.name);
            sel.setAttribute("aria-label", "Role for " + m.name);
            sel.value = roleLabel(m.role);
            if (user && String(m.id) === String(user.id)) {
              sel.disabled = true;
              sel.title = "You cannot change your own role";
            }
          }
        }, "No members yet.");
      }
    });
  }

  /* ---------------- comments / moderation ---------------- */
  function commentView(c) {
    var target = "";
    if (c.petition) target = "Petition: " + nameOf(c.petition);
    else if (c.blogPost) target = "Blog: " + nameOf(c.blogPost);
    else if (c.project) target = "Project: " + nameOf(c.project);
    else target = pick(c, ["target", "context", "on"], "");
    return {
      id: c.id, body: c.body || c.text || "",
      author: nameOf(c.author, c.authorName || "—"),
      status: normStatus(c.status, COMMENT_STATUS, "pending"),
      pinned: !!c.pinned,
      votes: countOf(c, ["likes", "likeCount", "votes", "score"]),
      reports: countOf(c, ["reportCount", "reports", "flags", "flagCount"]),
      target: target, createdAt: c.createdAt
    };
  }
  function renderComments(tableId, comments, mode) {
    var tbody = $("#" + tableId + " tbody");
    capturePattern(tableId + "-row", tbody && tbody.querySelector("tr"));
    var tplBtn = tbody && tbody.querySelector("[data-action]");
    renderInto(tbody, comments, tableId + "-row", function (row, c) {
      row.setAttribute("data-status", c.status);
      row.hidden = false;
      var tds = cells(row);
      var ps = tds[0].querySelectorAll("p");
      if (ps[0]) {
        ps[0].innerHTML = "&ldquo;" + esc(c.body) + "&rdquo;" +
          (mode === "comments" ?
            '<span class="pinned-badge ml-1 ' + (c.pinned ? "inline-flex" : "hidden") +
            ' items-center rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand-dark">Pinned</span>' : "");
      }
      setText(ps[1], c.target);
      setText(tds[1], c.author);
      /* Moderation has no Reports column (no report count in the
         API); Comments keeps its Votes column at index 2. */
      if (mode !== "moderation") setText(tds[2], fmtNum(c.votes));
      setPill(row.querySelector(".status-pill"), c.status, titleCase(c.status));
      var buttons = c.kind === "forum-report" ? [
        actionButton(tplBtn, "Reviewed", "approve", "approved", BTN_BRAND),
        actionButton(tplBtn, "Dismiss", "remove", "removed", BTN_RED)
      ] : [
        actionButton(tplBtn, "Approve", "approve", "approved", BTN_BRAND),
        actionButton(tplBtn, "Remove", "remove", "removed", BTN_RED)
      ];
      if (mode === "moderation" && c.kind !== "forum-report") {
        var warn = actionButton(tplBtn, "Warn", "warn", "pending", BTN_PLAIN);
        warn.setAttribute("data-toast", "Warning issued to author — status set to Pending");
        buttons.push(warn);
      } else if (mode !== "moderation") {
        var pin = actionButton(tplBtn, c.pinned ? "Unpin" : "Pin", null, null, BTN_PLAIN);
        pin.classList.add("pin-comment");
        buttons.push(pin);
      }
      if (mode === "moderation") {
        var wrap = cells(row)[cells(row).length - 1].querySelector("div");
        if (wrap) wrap.className = "moderation-actions";
      }
      setActions(row, buttons);
    }, mode === "moderation" ? "The moderation queue is clear." : "No comments yet.");
    refreshFilters();
  }
  function loadComments() {
    return api("GET", bp("/api/admin/comments")).then(function (data) {
      var comments = listFrom(data, ["comments"]).map(commentView);
      state.items.comments = comments;
      setStat("Total Comments", fmtNum(comments.length));
      setStat("Pending", comments.filter(function (c) { return c.status === "pending"; }).length);
      setStat("Flagged", comments.filter(function (c) { return c.status === "flagged"; }).length);
      setStat("Pinned", comments.filter(function (c) { return c.pinned; }).length);
      renderComments("comments-table", comments, "comments");
    });
  }
  function loadModeration() {
    return Promise.all([
      apiTry("GET", [bp("/api/admin/comments?status=FLAGGED,PENDING"), bp("/api/admin/comments")]),
      api("GET", bp("/api/admin/forum-reports")).catch(function () { return { reports: [] }; })
    ])
      .then(function (res) {
        var data = res[0];
        var comments = listFrom(data, ["comments", "queue", "items"]).map(commentView);
        /* Report Abuse submissions from forum-thread.html join the queue. */
        listFrom(res[1], ["reports"]).forEach(function (r) {
          comments.push({
            id: "forum-report-" + r.id, kind: "forum-report",
            body: r.reason || "",
            author: r.reporterName || "—",
            status: r.status === "REVIEWED" ? "approved"
              : r.status === "DISMISSED" ? "removed" : "pending",
            pinned: false, votes: 0, reports: 1,
            target: "Forum report: " + (r.replyId
              ? "comment by " + (r.replyAuthorName || "Member") + " on "
              : "thread ") + "\u201c" + (r.threadTitle || "") + "\u201d",
            createdAt: r.createdAt
          });
        });
        /* keep decided items visible for the filter, queue first */
        comments.sort(function (a, b) {
          var rank = { flagged: 0, pending: 1, approved: 2, removed: 3 };
          return (a.status in rank ? rank[a.status] : 9) - (b.status in rank ? rank[b.status] : 9);
        });
        state.items.comments = comments;
        setStat("Flagged Comments", comments.filter(function (c) { return c.status === "flagged"; }).length);
        setStat("Pending Review", comments.filter(function (c) { return c.status === "pending"; }).length);
        setStat("Removed Today", comments.filter(function (c) { return c.status === "removed"; }).length, "Removed comments");
        setStat("Active Warnings", comments.filter(function (c) { return c.status === "pending" && c.reports > 0; }).length, "Warned authors in queue");
        renderComments("moderation-table", comments, "moderation");
      });
  }

  /* ---------------- projects ---------------- */
  function projectView(p) {
    var tasks = Array.isArray(p.tasks) ? p.tasks : [];
    var milestones = Array.isArray(p.milestones) ? p.milestones : [];
    return {
      id: p.id, name: p.name || p.title || "", description: p.description || p.desc || "",
      owner: pick(p, ["ownerLabel", "ownerName", "team"]) || nameOf(p.owner, "—"),
      sprint: nameOf(p.sprint, pick(p, ["sprintName"], "")),
      sprintId: pick(p, ["sprintId", "sprint.id"]),
      progress: Math.max(0, Math.min(100, num(p.progress))),
      status: normStatus(p.status, PROJECT_STATUS, "planning"),
      updatedAt: pick(p, ["updatedAt", "createdAt"]),
      tasks: tasks, milestones: milestones
    };
  }
  function taskStatusSlug(v) {
    var s = slug(v);
    if (s === "done" || s === "completed") return "done";
    if (s === "in-progress" || s === "in-review") return "in-progress";
    return "todo";
  }
  function loadProjects() {
    var tbody = $("#projects-table tbody");
    capturePattern("project-row", tbody && tbody.querySelector("tr"));
    var tplBtn = tbody && tbody.querySelector("[data-view]");
    return Promise.all([
      api("GET", bp("/api/admin/projects")),
      api("GET", bp("/api/admin/pms")).catch(function () { return null; })
    ]).then(function (res) {
      var projects = listFrom(res[0], ["projects"]).map(projectView);
      state.items.projects = projects;
      var active = projects.filter(function (p) { return p.status !== "completed" && p.status !== "archived"; });
      setStat("Active Projects", active.length, "");
      var pms = res[1] || {};
      var sprints = listFrom(pms, ["sprints"]);
      var backlog = listFrom(pms, ["backlog", "backlogItems"]);
      var releases = listFrom(pms, ["releases"]);
      var sprintNames = {};
      sprints.forEach(function (s) { sprintNames[s.id] = s.name || s.title; });
      projects.forEach(function (p) { if (!p.sprint && p.sprintId) p.sprint = sprintNames[p.sprintId] || ""; });
      var currentSprint = sprints.filter(function (s) { return normStatus(s.status, PMS_STATUS) === "in-progress"; })
        .sort(function (a, b) { return String(b.startsAt || "").localeCompare(String(a.startsAt || "")); })[0] || sprints[0];
      if (currentSprint) setStat("Current Sprint", currentSprint.name || currentSprint.title,
        pick(currentSprint, ["endsAt", "endDate"]) ? "Ends " + fmtDate(pick(currentSprint, ["endsAt", "endDate"])) : "");
      if (backlog.length) setStat("Backlog Items", backlog.length);
      if (releases.length) setStat("Releases", releases.length,
        "Latest: " + (releases[0].version || releases[0].name || ""));
      renderInto(tbody, projects, "project-row", function (row, p) {
        row.setAttribute("data-status", p.status);
        row.setAttribute("data-label", p.name);
        row.hidden = false;
        var tds = cells(row);
        setText(tds[0], p.name);
        setText(tds[1], p.owner);
        setText(tds[2], p.sprint || "—");
        if (tds[3]) tds[3].innerHTML = '<div class="flex items-center gap-2"><div class="h-2 flex-1 rounded bg-slate-200">' +
          '<div class="h-2 rounded bg-brand" style="width:' + p.progress + '%"></div></div>' +
          '<span class="text-xs font-semibold text-slate-600">' + p.progress + "%</span></div>";
        setPill(row.querySelector(".status-pill"), p.status, PROJECT_LABEL[p.status]);
        setText(tds[5], fmtDate(p.updatedAt));
        var view = actionButton(tplBtn, "View", null, null, BTN_PLAIN); view.setAttribute("data-view", "");
        var edit = actionButton(tplBtn, "Edit", null, null, BTN_PLAIN); edit.setAttribute("data-edit", "");
        var buttons = [view, edit];
        if (p.status !== "archived") buttons.push(actionButton(tplBtn, "Archive", "archive", "archived", BTN_PLAIN));
        if (p.status !== "completed") buttons.push(actionButton(tplBtn, "Mark Complete", "mark-complete", "completed", BTN_BRAND));
        setActions(row, buttons);
        row._project = {
          name: p.name, owner: p.owner, sprint: p.sprint, progress: p.progress,
          status: p.status, updated: fmtDate(p.updatedAt), desc: p.description,
          tasks: p.tasks.map(function (t) { return [t.title || t.name || "", taskStatusSlug(t.status)]; })
            .concat(p.milestones.map(function (m) {
              return ["Milestone: " + (m.title || m.name || "") +
                (pick(m, ["dueAt", "date"]) ? " (" + fmtDate(pick(m, ["dueAt", "date"])) + ")" : ""),
                taskStatusSlug(m.status || (m.completedAt || m.completed ? "done" : "todo"))];
            }))
        };
      }, "No projects yet.");
      refreshFilters();
      ensureProjectTaskEditor();
    });
  }
  /* detail modal: cycle a task's status by clicking its pill; add tasks */
  function ensureProjectTaskEditor() {
    var list = document.getElementById("project-detail-tasks");
    if (!list || document.getElementById("project-task-add")) return;
    var wrap = document.createElement("div");
    wrap.className = "mt-3 flex gap-2";
    wrap.innerHTML = '<input id="project-task-add" type="text" placeholder="Add a task…" aria-label="New task" ' +
      'class="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30">' +
      '<button type="button" id="project-task-add-btn" class="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Add Task</button>';
    list.parentNode.insertBefore(wrap, list.nextSibling);
  }

  /* ---------------- PMS ---------------- */
  function pmsItemView(i) {
    return {
      id: i.id, code: i.code || ("#" + i.id), title: i.title || i.name || "",
      priorityNum: typeof i.priority === "number" ? i.priority : 0,
      priority: typeof i.priority === "number" ?
        (i.priority >= 8 ? "High" : i.priority >= 4 ? "Medium" : "Low") :
        titleCase(pick(i, ["priority"], "Medium")),
      status: normStatus(i.status, PMS_STATUS, "open"),
      points: num(pick(i, ["points", "estimate"], 0)),
      assignee: nameOf(i.assignee, pick(i, ["assigneeName"], "Unassigned")),
      sprintId: pick(i, ["sprintId", "sprint.id"])
    };
  }
  function priorityPill(pill, priority) {
    var classes = { High: "bg-red-100 text-red-700", Medium: "bg-amber-100 text-amber-700", Low: "bg-slate-200 text-slate-600" };
    if (!pill) return;
    pill.className = "priority-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold " +
      (classes[priority] || classes.Medium);
    pill.textContent = priority;
  }
  /* Releases: the template table has no actions column, so the wiring
   * adds one (same header/cell classes) before capturing the row
   * pattern; Edit/Delete then use the standard admin button styles and
   * the release form below doubles as the edit form. */
  function ensureReleaseActionsColumn(releaseRows) {
    if (!releaseRows) return;
    var table = releaseRows.closest("table");
    var headRow = table && table.querySelector("thead tr");
    if (headRow && !headRow.querySelector("[data-release-actions]")) {
      var th = document.createElement("th");
      th.className = "px-4 py-3";
      th.setAttribute("data-release-actions", "");
      th.textContent = "Actions";
      headRow.appendChild(th);
    }
    $$("tr", releaseRows).forEach(function (row) {
      if (cells(row).length < 5) {
        var td = document.createElement("td");
        td.className = "px-4 py-3";
        td.innerHTML = '<div class="flex flex-wrap gap-2"></div>';
        row.appendChild(td);
      }
    });
  }
  function releaseFormEls() {
    var form = document.getElementById("release-form");
    if (!form) return null;
    var section = form.closest("section");
    return {
      form: form,
      heading: section ? section.querySelector("h2") : null,
      submit: form.querySelector('button[type="submit"]')
    };
  }
  function setReleaseFormMode(release) {
    var els = releaseFormEls();
    state.editing.release = release ? release.id : null;
    if (!els) return;
    if (els.heading)
      els.heading.textContent = release ? "Edit Release" : "Create Release";
    if (els.submit)
      els.submit.textContent = release ? "Save Changes" : "Create Release";
    var cancel = document.getElementById("release-cancel-edit");
    if (release && !cancel && els.submit) {
      cancel = document.createElement("button");
      cancel.type = "button";
      cancel.id = "release-cancel-edit";
      cancel.className = BTN_PLAIN + " ml-2";
      cancel.textContent = "Cancel";
      cancel.addEventListener("click", function () { resetReleaseForm(); });
      els.submit.parentNode.appendChild(cancel);
    }
    if (cancel) cancel.hidden = !release;
  }
  function resetReleaseForm() {
    var els = releaseFormEls();
    if (els) els.form.reset();
    showError("release-error", "");
    setReleaseFormMode(null);
  }
  function fillReleaseForm(release) {
    if (!release) return;
    var set = function (id, v) {
      var el = document.getElementById(id);
      if (el) el.value = v == null ? "" : v;
    };
    set("release-version", release.version || release.name || release.title || "");
    var when = pick(release, ["releasedAt", "date", "releaseDate"]) || "";
    set("release-date", String(when).slice(0, 10));
    /* RELEASED <-> Completed; PLANNED covers Scheduled/In Progress in
     * the API, so a planned release edits back as Scheduled. */
    set("release-status",
      normStatus(release.status, PMS_STATUS, "scheduled") === "completed"
        ? "completed" : "scheduled");
    set("release-notes", release.notes || release.description || "");
    showError("release-error", "");
    setReleaseFormMode(release);
    var els = releaseFormEls();
    if (els) {
      els.form.scrollIntoView({ behavior: "smooth", block: "center" });
      var version = document.getElementById("release-version");
      if (version) version.focus({ preventScroll: true });
    }
  }
  function deleteRelease(btn) {
    var id = rowId(btn);
    var release = findItem("releases", id) || {};
    var name = release.version || release.name || release.title || "this release";
    if (!window.confirm('Delete "' + name +
      '"? This removes it from the admin list and the public releases page.'))
      return Promise.resolve();
    return reloadAfter(api("DELETE", bp("/api/admin/pms"),
      { type: "release", id: Number(id) || id }),
      name + " — deleted").then(function () {
        if (String(state.editing.release) === String(id)) resetReleaseForm();
      });
  }
  function loadPms() {
    var backlogTbody = $("#backlog-table tbody");
    capturePattern("backlog-row", backlogTbody && backlogTbody.querySelector("tr"));
    var sprintList = document.getElementById("sprint-list");
    capturePattern("sprint-item", sprintList && sprintList.querySelector("li"));
    var releaseRows = document.getElementById("release-rows");
    ensureReleaseActionsColumn(releaseRows);
    capturePattern("release-row", releaseRows && releaseRows.querySelector("tr"));
    /* sprint board columns */
    var boardCols = {};
    $$("main h3").forEach(function (h) {
      var label = h.textContent.trim();
      if (["To Do", "In Progress", "In Review", "Done"].indexOf(label) !== -1) {
        var col = h.closest("div.rounded-xl") || h.parentElement.parentElement;
        var cards = col.querySelector("div.mt-3") || col.querySelectorAll("div")[1];
        boardCols[label] = { col: col, cards: cards, count: h.parentElement.querySelector("span") };
        capturePattern("board-card", cards && cards.querySelector("div.rounded-lg"));
      }
    });
    return api("GET", bp("/api/admin/pms")).then(function (data) {
      data = data || {};
      var sprints = listFrom(data, ["sprints"]);
      var backlog = listFrom(data, ["backlog", "backlogItems", "items"]).map(pmsItemView);
      var releases = listFrom(data, ["releases"]);
      state.items.sprints = sprints; state.items.backlog = backlog; state.items.releases = releases;
      var current = sprints.filter(function (s) { return normStatus(s.status, PMS_STATUS) === "in-progress"; })
        .sort(function (a, b) { return String(b.startsAt || "").localeCompare(String(a.startsAt || "")); })[0] || sprints[0];
      if (current) setStat("Active Sprint", current.name || current.title,
        pick(current, ["startsAt", "startDate"]) ? "Started " + fmtDate(pick(current, ["startsAt", "startDate"])) : undefined);
      /* Sprint stats describe the active sprint's own backlog items,
         matching the board below; Backlog Issues is the full backlog. */
      var sprintBacklog = current
        ? backlog.filter(function (i) { return String(i.sprintId) === String(current.id); })
        : backlog;
      setStat("Backlog Issues", backlog.length);
      setStat("In Progress", sprintBacklog.filter(function (i) { return i.status === "in-progress"; }).length);
      setStat("Done This Sprint", sprintBacklog.filter(function (i) { return i.status === "completed"; }).length);

      var heading = $$("main h2").filter(function (h) { return /Current Sprint Board/.test(h.textContent); })[0];
      if (heading && current) heading.textContent = "Current Sprint Board — " + (current.name || current.title);
      var colStatus = { "To Do": ["open", "scheduled"], "In Progress": ["in-progress"], "In Review": ["in-review"], "Done": ["completed"] };
      Object.keys(boardCols).forEach(function (label) {
        var items = sprintBacklog.filter(function (i) { return colStatus[label].indexOf(i.status) !== -1; });
        var box = boardCols[label];
        if (box.count) box.count.textContent = items.length;
        if (!box.cards) return;
        box.cards.innerHTML = "";
        items.slice(0, 3).forEach(function (i) {
          var card = pattern("board-card");
          if (!card) return;
          var ps = card.querySelectorAll("p");
          setText(ps[0], i.code || "—"); setText(ps[1], i.title);
          setText(ps[2], i.points + " pts · " + i.assignee.split(" ")[0]);
          box.cards.appendChild(card);
        });
        if (items.length > 3) {
          var more = document.createElement("p");
          more.className = "px-1 text-xs font-medium text-slate-500";
          more.textContent = "+ " + (items.length - 3) + " more in the backlog";
          box.cards.appendChild(more);
        }
        if (!items.length) {
          var none = document.createElement("p");
          none.className = "px-1 text-xs font-medium text-slate-500";
          none.textContent = "Nothing here.";
          box.cards.appendChild(none);
        }
      });
      if (heading && heading.nextElementSibling) {
        heading.nextElementSibling.textContent =
          sprintBacklog.filter(function (i) { return i.status === "open"; }).length + " to do · " +
          sprintBacklog.filter(function (i) { return i.status === "in-progress"; }).length + " in progress · " +
          sprintBacklog.filter(function (i) { return i.status === "in-review"; }).length + " in code review · " +
          sprintBacklog.filter(function (i) { return i.status === "completed"; }).length + " done.";
      }

      renderInto(sprintList, sprints, "sprint-item", function (li, s) {
        var status = normStatus(s.status, PMS_STATUS, "scheduled");
        li.setAttribute("data-status", status);
        var ps = li.querySelectorAll("p");
        setText(ps[0], s.name || s.title);
        var start = pick(s, ["startsAt", "startDate"]), end = pick(s, ["endsAt", "endDate"]);
        setText(ps[1], [s.goal, start && end ? fmtDate(start) + " – " + fmtDate(end) : ""].filter(Boolean).join(" · "));
        var pill = li.querySelector(".status-pill");
        setPill(pill, status, PMS_LABEL[status] || titleCase(status));
        if (pill) { pill.title = "Click to change sprint status"; pill.style.cursor = "pointer"; pill.setAttribute("data-cycle-status", "sprint"); }
      }, "No sprints yet.");

      var tplBtn = backlogTbody && backlogTbody.querySelector("[data-priority]");
      renderInto(backlogTbody, backlog, "backlog-row", function (row, i) {
        row.setAttribute("data-status", i.status);
        row.setAttribute("data-label", i.code);
        row.hidden = false;
        var tds = cells(row);
        var ps = tds[0].querySelectorAll("p");
        setText(ps[0], i.title); setText(ps[1], i.code);
        priorityPill(row.querySelector(".priority-pill"), i.priority);
        setPill(row.querySelector(".status-pill"), i.status, PMS_LABEL[i.status]);
        setText(tds[3], i.points);
        setText(tds[4], i.assignee);
        var raise = actionButton(tplBtn, "Raise priority", null, null, BTN_PLAIN);
        raise.setAttribute("data-priority", ""); raise.setAttribute("data-code", i.code);
        var buttons = [raise];
        if (i.status === "open" || i.status === "scheduled")
          buttons.push(actionButton(tplBtn, "Start", "start", "in-progress", BTN_BRAND));
        if (i.status !== "completed")
          buttons.push(actionButton(tplBtn, "Done", "complete", "completed", BTN_PLAIN));
        setActions(row, buttons);
      }, "The backlog is empty.");

      renderInto(releaseRows, releases, "release-row", function (row, r) {
        var status = normStatus(r.status, PMS_STATUS, "scheduled");
        row.setAttribute("data-status", status);
        row.setAttribute("data-label", r.version || r.name || r.title || "");
        var tds = cells(row);
        setText(tds[0], r.version || r.name || r.title);
        setText(tds[1], fmtDate(pick(r, ["releasedAt", "date", "releaseDate"])));
        var pill = row.querySelector(".status-pill");
        setPill(pill, status, PMS_LABEL[status] || titleCase(status));
        if (pill) { pill.title = "Click to change release status"; pill.style.cursor = "pointer"; pill.setAttribute("data-cycle-status", "release"); }
        setText(tds[3], r.notes || r.description || "—");
        if (cells(row).length < 5) {
          var actionsTd = document.createElement("td");
          actionsTd.className = "px-4 py-3";
          actionsTd.innerHTML = '<div class="flex flex-wrap gap-2"></div>';
          row.appendChild(actionsTd);
        }
        var edit = actionButton(null, "Edit", null, null, BTN_PLAIN);
        edit.setAttribute("data-edit-release", "");
        var del = actionButton(null, "Delete", null, null, BTN_RED);
        del.setAttribute("data-delete-release", "");
        setActions(row, [edit, del]);
      }, "No releases yet.");
      refreshFilters();
    });
  }

  /* ---------------- reports ---------------- */
  function loadReports() {
    return Promise.all([
      api("GET", bp("/api/admin/reports")),
      api("GET", bp("/api/admin/petitions")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0] || {};
      var stats = data.stats || data.totals || data;
      if (data.petitionsByStatus && stats.petitionApprovalRate === undefined) {
        var byStatusCounts = data.petitionsByStatus;
        var totalP = Object.keys(byStatusCounts).reduce(function (s, k) { return s + num(byStatusCounts[k]); }, 0);
        if (totalP) {
          stats = Object.assign({}, stats, {
            petitionApprovalRate: num(byStatusCounts.APPROVED) / totalP,
            passedPetitions: num(byStatusCounts.APPROVED), totalPetitions: totalP
          });
        }
      }
      var votes = pick(stats, ["votesThisMonth", "votes", "totalVotes"]);
      var members = pick(stats, ["newMembers", "members", "totalMembers"]);
      if (stats === (data.totals || stats)) { /* totals are all-time, label honestly below */ }
      var approval = pick(stats, ["petitionApprovalRate", "approvalRate"]);
      var attendance = pick(stats, ["meetingAttendance", "attendanceRate", "attendance"]);
      if (votes !== undefined) setStat("Votes This Month", fmtNum(votes),
        data.stats ? "Votes cast this month" : data.totals ? "Votes cast in total" : "");
      if (members !== undefined) setStat("New Members", fmtNum(members),
        data.stats ? "Joined this month" : data.totals ? "Members in total" : "");
      if (approval !== undefined) setStat("Petition Approval Rate",
        (num(approval) <= 1 ? Math.round(num(approval) * 100) : Math.round(num(approval))) + "%",
        pick(stats, ["passedPetitions"]) !== undefined ?
          fmtNum(stats.passedPetitions) + " of " + fmtNum(pick(stats, ["totalPetitions", "petitions"], 0)) + " petitions passed" : "");
      if (attendance !== undefined && attendance !== null) setStat("Meeting Attendance",
        (num(attendance) <= 1 ? Math.round(num(attendance) * 100) : Math.round(num(attendance))) + "%",
        "Share of RSVPs going");
      else setStat("Meeting Attendance", "—", "Not tracked yet");
      var activity = chartSeries(pick(data, ["petitionActivity", "activity", "monthly", "byMonth"]) ||
        pick(stats, ["petitionActivity", "activity"]));
      if (activity) updateChart("chart-reports-activity", activity.labels,
        [activity.created.some(Boolean) ? activity.created : activity.values, activity.resolved]);
      else if (res[1]) {
        var petitions = listFrom(res[1], ["petitions"]);
        var months = [], created = [], resolved = [];
        for (var i = 5; i >= 0; i--) {
          var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
          months.push(d.toLocaleDateString("en-US", { month: "short" }));
          var inMonth = function (v) {
            var t = new Date(v);
            return t.getMonth() === d.getMonth() && t.getFullYear() === d.getFullYear();
          };
          created.push(petitions.filter(function (p) { return inMonth(p.createdAt); }).length);
          resolved.push(petitions.filter(function (p) {
            return ["APPROVED", "CLOSED", "REJECTED"].indexOf(p.status) !== -1 && inMonth(p.updatedAt || p.createdAt);
          }).length);
        }
        updateChart("chart-reports-activity", months, [created, resolved]);
      }
      if (data.charts && data.charts.doughnut) {
        wireDoughnut("chart-reports-doughnut-metric", "chart-reports-doughnut",
          "chart-reports-doughnut-title", "chart-reports-doughnut-subtitle", data.charts);
        var actSel = document.getElementById("chart-reports-activity-metric");
        var act = data.charts.activity6;
        var applyActivity = function () {
          var key = actSel ? actSel.value : "petitions";
          if (!act) return;
          if (key === "votes") updateChart("chart-reports-activity", act.labels,
            [act.votes, act.labels.map(function () { return 0; })],
            { datasetLabels: ["Votes", ""] });
          else if (key === "members") updateChart("chart-reports-activity", act.labels,
            [act.members, act.labels.map(function () { return 0; })],
            { datasetLabels: ["New members", ""] });
          else updateChart("chart-reports-activity", act.labels,
            [act.created, act.resolved], { datasetLabels: ["Created", "Resolved"] });
        };
        if (actSel && !actSel.getAttribute("data-wired")) {
          actSel.setAttribute("data-wired", "1");
          actSel.addEventListener("change", applyActivity);
        }
        applyActivity();
      } else {
        var byStatus = chartSeries(pick(data, ["projectsByStatus", "projectStatus", "byStatus"]) ||
          pick(stats, ["projectsByStatus"]));
        if (byStatus) updateChart("chart-reports-doughnut",
          byStatus.labels.map(function (l) { return PROJECT_LABEL[slug(l)] || titleCase(l); }),
          [byStatus.values], { totalLabel: "projects" });
      }
      var top = listFrom(data, ["topPetitions", "petitions"]);
      var list = $$("main ol")[0];
      if (list && top.length) {
        capturePattern("top-petition", list.querySelector("li"));
        renderInto(list, top.slice(0, 5).map(petitionView), "top-petition", function (li, p, idx) {
          var spans = li.querySelectorAll("span span");
          setText(spans[0], (idx + 1) + ". " + p.title);
          var pct = p.yes + p.no ? Math.round(p.yes / (p.yes + p.no) * 100) : 0;
          setText(spans[1], fmtNum(p.yes + p.no) + " votes · " + pct + "% yes");
          var link = li.querySelector("a");
          if (link) link.href = "../individual-petition-page.html?id=" + encodeURIComponent(p.id);
        });
      }
    }).catch(function () {
      /* Honest empty state when the reports API is unreachable —
         never leave authored sample figures looking like real data. */
      ["Votes This Month", "New Members", "Petition Approval Rate",
       "Meeting Attendance"].forEach(function (label) {
        setStat(label, "—", "Live data could not be loaded");
      });
      updateChart("chart-reports-doughnut", [], [[]], { totalLabel: "projects" });
      toast("Live report data could not be loaded");
    });
  }

  /* ---------------- security ---------------- */
  function renderAudit(audit) {
    var tbody = $("#audit-table tbody");
    capturePattern("audit-row", tbody && tbody.querySelector("tr"));
    renderInto(tbody, audit, "audit-row", function (row, a) {
      var category = slug(pick(a, ["category", "targetType"], "")) ||
        (function () {
          var action = slug(a.action || "");
          if (/petition/.test(action)) return "petitions";
          if (/comment|moderat|warn/.test(action)) return "moderation";
          if (/member|promot|suspend|role/.test(action)) return "members";
          if (/sign|login|session|two-factor|2fa/.test(action)) return "sign-in";
          if (/setting/.test(action)) return "settings";
          return "security";
        })();
      row.setAttribute("data-status", category);
      row.hidden = false;
      var tds = cells(row);
      setText(tds[0], fmtDateTime(pick(a, ["createdAt", "time", "at"])));
      setText(tds[1], nameOf(a.actor, pick(a, ["actorName", "user.name"], "System")));
      var details = a.details && !/^[{[]/.test(String(a.details).trim()) ? a.details : "";
      setText(tds[2], [titleCase(String(a.action || "Activity").replace(/\./g, " ")), details].filter(Boolean).join(" — ") +
        (a.target && typeof a.target === "string" ? " · " + a.target : ""));
      var targetEl = tds[3] && (tds[3].querySelector("span") || tds[3]);
      setText(targetEl, titleCase(category));
    }, "No audit entries match.");
    applyTableFilters(document.getElementById("audit-table"));
  }
  function loadSecurity() {
    var tables = $$("main table");
    var sessionTable = tables.filter(function (t) { return t.querySelector("[data-revoke]"); })[0];
    var deactTable = tables.filter(function (t) { return /Deactivation|Reason/.test(t.textContent) && t.querySelector("[data-action]"); })[0];
    if (sessionTable) capturePattern("session-row", sessionTable.querySelector("tbody tr"));
    if (deactTable) capturePattern("deact-row", deactTable.querySelector("tbody tr"));
    return Promise.all([
      api("GET", bp("/api/admin/security")),
      api("GET", bp("/api/admin/settings")).catch(function () { return null; })
    ]).then(function (res) {
      var data = res[0] || {};
      var sessions = listFrom(data, ["sessions", "activeSessions"]);
      var deacts = listFrom(data, ["deactivations", "deactivationRequests", "requests"]);
      var audit = listFrom(data, ["audit", "auditLog", "recentAudit"]);
      state.items.sessions = sessions; state.items.deactivations = deacts; state.items.audit = audit;
      var pendingDeact = deacts.filter(function (d) { return slug(d.status) === "pending"; }).length;
      setStat("Active Sessions", sessions.length);
      setStat("Deactivation Requests", pendingDeact);
      var stats = data.stats || {};
      var coverage = pick(stats, ["twoFactorCoverage", "twoFactorRate"]);
      if (coverage !== undefined) setStat("2FA Coverage",
        (num(coverage) <= 1 ? Math.round(num(coverage) * 100) : Math.round(num(coverage))) + "%");
      else setStat("2FA Coverage", "—", "Not tracked yet");
      var failed = pick(stats, ["failedSignIns", "failedLogins"]);
      setStat("Failed Sign-ins (7d)", failed !== undefined ? fmtNum(failed) : "—",
        failed !== undefined ? undefined : "Not tracked yet");

      if (sessionTable) renderInto(sessionTable.querySelector("tbody"), sessions, "session-row", function (row, s) {
        var active = slug(pick(s, ["status"], "active")) !== "revoked";
        row.setAttribute("data-status", active ? "active" : "revoked");
        row.classList.toggle("opacity-60", !active);
        var tds = cells(row);
        setText(tds[0], nameOf(s.user, pick(s, ["userName", "member", "name"], "—")));
        setText(tds[1], (function (ua) {
          if (!ua) return "Browser session";
          var browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" :
            /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
          var os = /Windows/.test(ua) ? "Windows" : /Mac OS|macOS/.test(ua) ? "macOS" :
            /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : "";
          return browser + (os ? " on " + os : "");
        })(pick(s, ["device", "userAgent", "browser"])));
        setText(tds[2], [s.location, s.ip || s.ipAddress].filter(Boolean).join(" · ") || "—");
        setText(tds[3], s.current ? "Active now" : relTime(pick(s, ["lastActiveAt", "lastSeenAt", "createdAt"])));
        setPill(row.querySelector(".status-pill"), active ? "active" : "revoked", active ? "Active" : "Revoked");
        var btn = row.querySelector("[data-revoke]");
        if (btn) {
          btn.setAttribute("data-member", nameOf(s.user, pick(s, ["userName", "name"], "")));
          btn.disabled = !active;
          btn.textContent = active ? "Revoke" : "Revoked";
          btn.classList.toggle("cursor-not-allowed", !active);
          btn.classList.toggle("opacity-50", !active);
        }
      }, "No active sessions.");
      if (deactTable) {
        var tplBtn = deactTable.querySelector("[data-action]");
        renderInto(deactTable.querySelector("tbody"), deacts, "deact-row", function (row, d) {
          var status = slug(d.status || "pending");
          if (status === "denied") status = "rejected";
          row.setAttribute("data-status", status);
          var memberName = nameOf(d.user, pick(d, ["userName", "member", "name"], "Member"));
          row.setAttribute("data-label", memberName);
          var tds = cells(row);
          setText(tds[0], memberName);
          setText(tds[1], fmtDate(pick(d, ["createdAt", "requestedAt"])));
          setText(tds[2], d.reason || "—");
          setPill(row.querySelector(".status-pill"), status, titleCase(status));
          if (status === "pending") {
            setActions(row, [
              actionButton(tplBtn, "Approve", "approve", "approved", BTN_BRAND),
              actionButton(tplBtn, "Deny", "deny", "rejected", BTN_RED)
            ]);
          } else setActions(row, []);
        }, "No deactivation requests.");
      }
      renderAudit(audit);
      if (res[1]) applySettings(normalizeSettings(res[1]), "security");
    });
  }

  /* ---------------- settings ---------------- */
  function normalizeSettings(data) {
    var out = {};
    if (!data || typeof data !== "object") return out;
    var src = data.settings !== undefined ? data.settings : data;
    if (Array.isArray(src)) {
      src.forEach(function (s) { if (s && s.key !== undefined) out[s.key] = s.value; });
    } else if (src && typeof src === "object") {
      Object.keys(src).forEach(function (k) { out[k] = src[k]; });
    }
    /* alias lookup: camelCase / snake_case / kebab / label slug */
    var bySlug = {};
    Object.keys(out).forEach(function (k) { bySlug[slug(k)] = out[k]; });
    out._get = function (keys) {
      for (var i = 0; i < keys.length; i++) {
        if (out[keys[i]] !== undefined) return out[keys[i]];
        if (bySlug[slug(keys[i])] !== undefined) return bySlug[slug(keys[i])];
      }
      return undefined;
    };
    return out;
  }
  var SETTING_TOGGLES = {
    "maintenance-mode": "maintenance_mode",
    "petition-review-required": "petition_review_required",
    "comment-moderation": "comment_moderation",
    "weekly-email-digest": "weekly_email_digest",
    "new-petition-alerts": "new_petition_alerts",
    "moderation-alerts": "moderation_alerts",
    "two-factor-required-for-admins": "two_factor_required_for_admins",
    "require-two-factor-authentication-for-admins": "two_factor_required_for_admins",
    "login-alerts": "login_alerts",
    "trusted-devices": "trusted_devices",
    "account-recovery": "account_recovery"
  };
  function timeoutMinutes(label) {
    var m = String(label || "").match(/(\d+)\s*(minute|hour)/i);
    if (!m) return num(label) || 30;
    return /hour/i.test(m[2]) ? num(m[1]) * 60 : num(m[1]);
  }
  function truthy(v) { return v === true || v === "true" || v === 1 || v === "1" || v === "on"; }
  function applySettings(settings, scope) {
    state.settings = settings;
    $$("main [data-toggle]").forEach(function (toggle) {
      var label = slug(toggle.getAttribute("aria-label") || toggle.getAttribute("data-toggle-label") || "");
      var key = SETTING_TOGGLES[label];
      if (!key) return;
      var v = settings._get([key, label]);
      if (v !== undefined) setToggle(toggle, truthy(v));
    });
    if (scope === "settings") {
      var fields = [
        ["site-name", ["site_name", "siteName", "name"]],
        ["site-tagline", ["tagline", "siteTagline"]],
        ["site-github-url", ["github_url", "githubUrl"]],
        ["votes-required", ["votes_required_to_pass", "votesRequired", "votes_required"]],
        ["petition-window", ["petition_voting_window_days", "petitionWindowDays", "petitionWindow"]],
        ["blog-posts-per-page", ["blog_posts_per_page", "blogPostsPerPage"]]
      ];
      fields.forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        var v = settings._get(pair[1]);
        if (el && v !== undefined) el.value = v;
      });
    }
    var timeout = document.getElementById("session-timeout") || $("[data-session-timeout]");
    var tv = settings._get(["session_timeout_minutes", "sessionTimeout", "session_timeout"]);
    if (timeout && tv !== undefined) {
      var minutes = /^\d+$/.test(String(tv).trim()) ? num(tv) : timeoutMinutes(tv);
      var match = Array.prototype.filter.call(timeout.options, function (o) {
        return timeoutMinutes(o.value || o.textContent) === minutes;
      })[0];
      if (match) timeout.value = match.value || match.textContent;
    }
  }
  function collectSettings() {
    var out = {};
    $$("main [data-toggle]").forEach(function (toggle) {
      var label = slug(toggle.getAttribute("aria-label") || toggle.getAttribute("data-toggle-label") || "");
      var key = SETTING_TOGGLES[label];
      if (key) out[key] = toggleOn(toggle);
    });
    var name = document.getElementById("site-name");
    if (name) out.site_name = name.value.trim();
    var tagline = document.getElementById("site-tagline");
    if (tagline) out.tagline = tagline.value.trim();
    // Blank hides the public top-bar GitHub link (both themes);
    // a saved URL is shown there exactly as entered.
    var githubUrl = document.getElementById("site-github-url");
    if (githubUrl) out.github_url = githubUrl.value.trim();
    var votes = document.getElementById("votes-required");
    if (votes) out.votes_required_to_pass = num(votes.value);
    var windowDays = document.getElementById("petition-window");
    if (windowDays) out.petition_voting_window_days = num(windowDays.value);
    var blogPerPage = document.getElementById("blog-posts-per-page");
    if (blogPerPage) out.blog_posts_per_page = Math.min(50, Math.max(1, num(blogPerPage.value) || 5));
    var timeout = document.getElementById("session-timeout") || $("[data-session-timeout]");
    if (timeout) out.session_timeout_minutes = timeoutMinutes(timeout.value);
    return out;
  }
  function saveSettings(extra, message) {
    var payload = Object.assign(collectSettings(), extra || {});
    return api("PATCH", bp("/api/admin/settings"), Object.assign({ settings: payload }, payload))
      .then(function () { if (message) toast(message); });
  }
  function loadSettings() {
    return Promise.all([
      api("GET", bp("/api/admin/settings")),
      api("GET", bp("/api/admin/zoom-settings")).catch(function () { return null; }),
      loadStyles(),
      api("GET", bp("/api/admin/policies")).catch(function () { return null; })
    ]).then(function (res) {
      applySettings(normalizeSettings(res[0]), "settings");
      if (res[1]) applyZoomSettings(res[1].zoom || res[1]);
      // Policy mini-list dates come from the database, not the template.
      var policies = res[3] ? listFrom(res[3], ["policies"]) : [];
      $$("[data-policy-updated]").forEach(function (el) {
        var policy = policies.filter(function (x) {
          return x.slug === el.getAttribute("data-policy-updated");
        })[0];
        if (policy) el.textContent = "Last updated " +
          fmtDate(policy.updatedAt || policy.createdAt) +
          (policy.published ? "" : " · Draft (hidden from members)");
      });
    });
  }
  function zoomStatusMsg(message, ok) {
    var el = document.getElementById("zoom-status-msg");
    if (!el) { if (message) toast(message); return; }
    el.textContent = message || "";
    el.classList.toggle("hidden", !message);
    el.className = "mt-4 rounded-lg p-3 text-sm " + (ok === false
      ? "bg-red-50 text-red-700" : ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-50 text-slate-700")
      + (message ? "" : " hidden");
  }
  function applyZoomSettings(z) {
    if (!z) return;
    setToggle(document.getElementById("zoom-enabled-toggle"), !!z.enabled);
    var fields = [["zoom-account-id", z.accountId], ["zoom-client-id", z.clientId],
      ["zoom-host", z.hostUserId], ["zoom-duration", z.defaultDuration],
      ["zoom-timezone", z.defaultTimezone]];
    fields.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el && pair[1] !== undefined && pair[1] !== null) el.value = pair[1];
    });
    var secret = document.getElementById("zoom-client-secret");
    if (secret) {
      secret.value = "";
      secret.placeholder = z.clientSecretSet
        ? "Saved (" + (z.clientSecretMasked || "••••••••") + ") — enter to replace"
        : "Enter to set or replace";
    }
    var status = document.getElementById("zoom-secret-status");
    if (status) status.textContent = z.clientSecretSet
      ? "A client secret is saved (encrypted on the server, never shown). Leave blank to keep it."
      : "No client secret saved yet.";
  }
  function saveZoomSettings() {
    var body = {
      enabled: toggleOn(document.getElementById("zoom-enabled-toggle")),
      accountId: val("zoom-account-id"),
      clientId: val("zoom-client-id"),
      hostUserId: val("zoom-host"),
      defaultDuration: num(val("zoom-duration")) || 60,
      defaultTimezone: val("zoom-timezone") || "America/New_York"
    };
    var secret = val("zoom-client-secret");
    if (secret) body.clientSecret = secret;
    return api("PATCH", bp("/api/admin/zoom-settings"), body).then(function (data) {
      applyZoomSettings(data.zoom || data);
      zoomStatusMsg("Zoom settings saved." +
        (body.enabled ? " Use Test Connection to verify the credentials." : " Zoom is disabled."), true);
      toast("Zoom settings saved");
    }).catch(function (err) {
      zoomStatusMsg(err.message || "Could not save Zoom settings", false);
      throw err;
    });
  }
  function testZoomSettings() {
    zoomStatusMsg("Testing Zoom connection…");
    return api("POST", bp("/api/admin/zoom-settings/test"), {}).then(function (data) {
      zoomStatusMsg(data.message || (data.ok ? "Zoom connection successful." : "Zoom connection failed."), !!data.ok);
      toast(data.ok ? "Zoom connection successful" : "Zoom connection failed — see Zoom settings");
    }).catch(function (err) {
      zoomStatusMsg(err.message || "Zoom connection test failed", false);
      throw err;
    });
  }

  /* ------------- Logo + Styles (logos, colour scheme, font) ------------- */
  function styleStatusMsg(message, ok) {
    var el = document.getElementById("style-status-msg");
    if (!el) { if (message) toast(message); return; }
    el.textContent = message || "";
    el.className = "mt-4 rounded-lg p-3 text-sm " + (ok === false
      ? "bg-red-50 text-red-700" : ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-50 text-slate-700")
      + (message ? "" : " hidden");
  }
  function applyStylesLive(data) {
    if (!data || !data.styles) return;
    var s = data.styles;
    // The admin panel is permanent: Styles colours/fonts/logos apply
    // to the public site only and must never restyle this page
    // (original blue sidebar, hover == active, promo logo).
    renderStyleFonts(data);
    // Primary logo preview only. The admin sidebar logo is
    // permanently the promotional townhall.software logo and is
    // never rewritten here; an upload changes the public header
    // (and footer, without a separate footer logo) server-side.
    var customLogo = /^\/uploads\/logo\//.test(s.logoUrl || "") ? s.logoUrl : null;
    var customFooter = /^\/uploads\/logo\//.test(s.footerLogoUrl || "") ? s.footerLogoUrl : null;
    var preview = document.getElementById("style-logo-preview");
    if (preview) preview.src = customLogo ? bp(customLogo) : "../images/app-logo.svg";
    var status = document.getElementById("style-logo-status");
    if (status) status.textContent = customLogo
      ? "Custom primary logo in use — shown in the site header" +
        (customFooter ? "." : ", and in the footer (no separate footer logo).") +
        " The admin panel logo stays the TownHall logo."
      : "Using the default TownHall logo (from townhall.software)" +
        (customFooter ? "." : " — the footer uses its matching default logo.");
    // Footer logo: preview falls back to a custom primary, then the
    // promo footer logo, exactly like the server-side rewrite.
    var footerPreview = document.getElementById("style-footer-logo-preview");
    if (footerPreview) footerPreview.src = customFooter ? bp(customFooter)
      : customLogo ? bp(customLogo) : "../images/app-logo-footer.svg";
    var footerStatus = document.getElementById("style-footer-logo-status");
    if (footerStatus) footerStatus.textContent = customFooter
      ? "Custom footer logo in use — shown in the site footer only."
      : "No separate footer logo — the footer uses the " +
        (customLogo ? "custom primary logo." : "default TownHall footer logo.");
    // Colour inputs + active preset highlight reflect the colours the
    // public template actually shows (the API's effective colours):
    // an explicitly saved scheme wins until the next theme switch,
    // which resets colours server-side to the new theme's default
    // scheme (TownHall Blue #2e7cc0/#f59e0b for Default, and each
    // vertical theme's own scheme — no two themes share one)
    // without touching logo or font.
    var eff = (data && data.effective) || s;
    [["style-primary", "style-primary-hex", eff.primary],
     ["style-accent", "style-accent-hex", eff.accent]].forEach(function (row) {
      var picker = document.getElementById(row[0]);
      var hex = document.getElementById(row[1]);
      if (picker) picker.value = row[2];
      if (hex) hex.value = row[2];
    });
    $$("[data-style-preset]").forEach(function (btn) {
      var active = btn.getAttribute("data-style-preset") === eff.preset;
      btn.classList.toggle("border-brand", active);
      btn.classList.toggle("border-slate-300", !active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    var themeNote = document.getElementById("style-theme-note");
    if (themeNote) {
      var themeSchemes = {
        "civil-government": "Civil & Local Government, Primary #1b5e43 · Accent #b9975b",
        "non-profit": "Non-Profit, Primary #665c99 · Accent #8fbc6b",
        "credit-unions": "Credit Unions, Primary #114a73 · Accent #b57e10",
        "homeowners-associations": "Home Owners Associations, Primary #5c7a3f · Accent #c96f3b",
        healthcare: "Healthcare, Primary #0f7a94 · Accent #e4572e",
        education: "Education, Primary #2f4da1 · Accent #f2b705",
        technology: "Technology, Primary #5b5bd6 · Accent #22b8cf",
        "trade-associations": "Trade Associations, Primary #8a3b2e · Accent #d6b25e"
      };
      var themeLabels = {
        "civil-government": "Civil & Local Government",
        "non-profit": "Non-Profit",
        "credit-unions": "Credit Unions",
        "homeowners-associations": "Home Owners Associations",
        healthcare: "Healthcare",
        education: "Education",
        technology: "Technology",
        "trade-associations": "Trade Associations"
      };
      var activeTheme = data && data.verticalTheme;
      themeNote.textContent = eff.explicit
        ? "Your saved colour scheme is shown above and applies in the current theme. Switching theme (Template > Theme) applies that theme's default colour scheme instead; your logo and site font are kept."
        : themeSchemes[activeTheme]
          ? themeLabels[activeTheme] + " theme is active, so the public site uses its default colour scheme highlighted above: " + themeSchemes[activeTheme] + ". Picking a scheme or applying custom colours here applies until the next theme switch."
          : "Current / Default theme is active, so the public site uses its default colour scheme highlighted above: TownHall Blue, Primary #2e7cc0 · Accent #f59e0b. Picking a scheme or applying custom colours here applies until the next theme switch.";
    }
  }
  function fontStackOf(f) {
    return '"' + f.family + '", ' + (f.generic === "serif"
      ? 'Georgia, "Times New Roman", serif'
      : '"Segoe UI", system-ui, -apple-system, Arial, sans-serif');
  }
  function renderStyleFonts(data) {
    var grid = document.getElementById("style-fonts");
    if (!grid || !data || !data.fonts || !data.styles) return;
    // Load every preview family on this admin page only.
    if (!document.getElementById("th-font-preview-css")) {
      var preview = document.createElement("link");
      preview.id = "th-font-preview-css"; preview.rel = "stylesheet";
      preview.href = "https://fonts.googleapis.com/css2?" + data.fonts.map(function (f) {
        return "family=" + f.family.replace(/ /g, "+") + ":wght@" + f.weights;
      }).join("&") + "&display=swap";
      document.head.appendChild(preview);
    }
    var current = data.styles.font || "poppins";
    grid.innerHTML = data.fonts.map(function (f) {
      var active = f.id === current;
      var stack = fontStackOf(f).replace(/"/g, "&quot;");
      return '<button type="button" data-style-font="' + esc(f.id) + '" aria-pressed="' + active + '" class="rounded-lg border ' +
        (active ? "border-brand" : "border-slate-300") + ' px-3 py-2 text-left hover:bg-slate-50">' +
        '<span class="block truncate text-sm font-medium text-slate-700">' + esc(f.name) + '</span>' +
        '<span class="mt-1 block text-base leading-snug text-slate-600" style="font-family:' + stack + '">The quick brown fox jumps over the lazy dog</span>' +
        '<span class="block text-xs text-slate-500" style="font-family:' + stack + '">TownHall 1234567890</span></button>';
    }).join("");
    var status = document.getElementById("style-font-status");
    if (status) {
      var cur = data.fonts.filter(function (f) { return f.id === current; })[0];
      status.textContent = "Current site font: " + (cur ? cur.name : current) + ".";
    }
  }
  function saveStyleFont(font) {
    return api("PATCH", bp("/api/admin/styles"), { font: font }).then(function (data) {
      applyStylesLive(data);
      var cur = (data.fonts || []).filter(function (f) { return f.id === data.styles.font; })[0];
      styleStatusMsg("Site font saved — " + (cur ? cur.name.replace(" (default)", "") : font) +
        " applied across the public site.", true);
      toast("Site font saved");
    }).catch(function (err) {
      styleStatusMsg(err.message || "Could not save site font", false);
      throw err;
    });
  }
  function loadStyles() {
    // Shared by Template > Logo (logo.html, logo previews/status only)
    // and Settings > Styles (colours/font); every element lookup in
    // applyStylesLive/renderStyleFonts is null-guarded, so each page
    // only paints the controls it actually has.
    if (!document.getElementById("styles-section") &&
        !document.getElementById("logo-section")) return Promise.resolve();
    // Keep colour picker and hex box in sync.
    [["style-primary", "style-primary-hex"], ["style-accent", "style-accent-hex"]]
      .forEach(function (pair) {
        var picker = document.getElementById(pair[0]);
        var hex = document.getElementById(pair[1]);
        if (!picker || !hex || picker._styleBound) return;
        picker._styleBound = true;
        picker.addEventListener("input", function () { hex.value = picker.value; });
        hex.addEventListener("input", function () {
          if (/^#[0-9a-fA-F]{6}$/.test(hex.value.trim())) picker.value = hex.value.trim();
        });
      });
    return api("GET", bp("/api/admin/styles")).then(applyStylesLive)
      .catch(function () { /* defaults already shown */ });
  }
  function saveStylePreset(preset) {
    return api("PATCH", bp("/api/admin/styles"), { preset: preset }).then(function (data) {
      applyStylesLive(data);
      styleStatusMsg("Colour scheme saved — applied across the public site. This admin panel keeps its original blue.", true);
      toast("Colour scheme saved");
    }).catch(function (err) {
      styleStatusMsg(err.message || "Could not save colour scheme", false);
      throw err;
    });
  }
  function saveStyleCustom() {
    var primary = val("style-primary-hex") || val("style-primary");
    var accent = val("style-accent-hex") || val("style-accent");
    if (!/^#[0-9a-fA-F]{6}$/.test(primary) || !/^#[0-9a-fA-F]{6}$/.test(accent)) {
      styleStatusMsg("Colours must be hex values like #2e7cc0.", false);
      return Promise.resolve();
    }
    return api("PATCH", bp("/api/admin/styles"), { primary: primary, accent: accent })
      .then(function (data) {
        applyStylesLive(data);
        styleStatusMsg("Custom colours saved — applied across the public site. This admin panel keeps its original blue.", true);
        toast("Custom colours saved");
      }).catch(function (err) {
        styleStatusMsg(err.message || "Could not save custom colours", false);
        throw err;
      });
  }
  function uploadStyleLogo(target) {
    target = target === "footer" ? "footer" : "primary";
    var label = target === "footer" ? "footer logo" : "primary logo";
    var input = document.getElementById(
      target === "footer" ? "style-footer-logo-file" : "style-logo-file");
    var file = input && input.files && input.files[0];
    if (!file) {
      styleStatusMsg("Choose a " + label + " file first.", false);
      if (input) input.focus();
      return Promise.resolve();
    }
    if (file.size > 5 * 1024 * 1024) {
      styleStatusMsg("The " + label + " must be 5 MB or smaller.", false);
      return Promise.resolve();
    }
    var form = new FormData();
    form.append("file", file);
    form.append("target", target);
    return fetch(bp("/api/admin/styles/logo"), {
      method: "POST", credentials: "same-origin",
      headers: { Accept: "application/json" }, body: form
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) throw new Error((data && data.error) || ("Upload failed (" + res.status + ")"));
        return data;
      });
    }).then(function (data) {
      applyStylesLive(data);
      if (input) input.value = "";
      styleStatusMsg(target === "footer"
        ? "Footer logo uploaded — now used in the site footer."
        : "Primary logo uploaded — now used in the site header" +
          (data && data.styles && /^\/uploads\/logo\//.test(data.styles.footerLogoUrl || "")
            ? "." : ", and in the footer."), true);
      toast(target === "footer" ? "Footer logo updated" : "Primary logo updated");
    }).catch(function (err) {
      styleStatusMsg(err.message || ("Could not upload " + label), false);
      throw err;
    });
  }
  function removeStyleLogo(target) {
    target = target === "footer" ? "footer" : "primary";
    return api("DELETE", bp("/api/admin/styles/logo?target=") + target)
      .then(function (data) {
      applyStylesLive(data);
      if (target === "footer") {
        styleStatusMsg("Footer logo removed — the footer uses the " +
          (data && data.styles && /^\/uploads\/logo\//.test(data.styles.logoUrl || "")
            ? "custom primary logo again." : "default TownHall footer logo again."), true);
        toast("Footer logo removed");
      } else {
        styleStatusMsg("Custom primary logo removed — back to the default logo" +
          (data && data.styles && /^\/uploads\/logo\//.test(data.styles.footerLogoUrl || "")
            ? " (footer logo kept)." : "."), true);
        toast("Default primary logo restored");
      }
    }).catch(function (err) {
      styleStatusMsg(err.message || ("Could not remove " +
        (target === "footer" ? "footer logo" : "primary logo")), false);
      throw err;
    });
  }
  function resetStyles() {
    if (!window.confirm("Reset primary logo, footer logo, colours and site font to the defaults?")) return Promise.resolve();
    return api("DELETE", bp("/api/admin/styles")).then(function (data) {
      applyStylesLive(data);
      styleStatusMsg("Styles reset to the default primary and footer logos, TownHall Blue colours and Poppins font.", true);
      toast("Styles reset to default");
    }).catch(function (err) {
      styleStatusMsg(err.message || "Could not reset styles", false);
      throw err;
    });
  }

  /* ---------------- Styles > Navigation (primary + footer links) ---------------- */
  function navValidUrl(url) {
    if (!url || url.length > 500 || /\s/.test(url)) return false;
    if (/^(javascript|data|vbscript):/i.test(url)) return false;
    return /^(https?:\/\/|\/|\.\/|\.\.\/|#|[A-Za-z0-9][A-Za-z0-9._~/-]*(\?[A-Za-z0-9._~=&%+-]*)?(#[A-Za-z0-9._~-]*)?)$/.test(url);
  }
  function makeNavEditor(cfg, onData) {
    var rowsEl = document.getElementById(cfg.prefix + "-link-rows");
    if (!rowsEl) return null;
    var items = [];
    var custom = false;
    function error(msg) {
      var el = document.getElementById(cfg.prefix + "-error");
      if (!el) { if (msg) toast(msg); return; }
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    function render() {
      rowsEl.innerHTML = items.map(function (item, i) {
        return '<div style="display:flex;flex-wrap:wrap;gap:12px" data-row="' + i + '">' +
          '<input type="text" data-label value="' + esc(item.label) + '" aria-label="Link label" style="flex:1 1 180px" class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30">' +
          '<input type="text" data-url value="' + esc(item.url) + '" aria-label="Link URL" spellcheck="false" style="flex:2 1 240px" class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30">' +
          '<div class="flex items-center gap-2" style="flex:0 0 auto">' +
          '<button type="button" data-up="' + i + '" class="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" aria-label="Move link up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
          '<button type="button" data-down="' + i + '" class="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50" aria-label="Move link down"' + (i === items.length - 1 ? " disabled" : "") + '>↓</button>' +
          '<button type="button" data-remove="' + i + '" class="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">Remove</button>' +
          '</div></div>';
      }).join("");
      var status = document.getElementById(cfg.prefix + "-status");
      if (status) status.textContent = custom
        ? "Custom " + cfg.noun + " links are saved and shown to every visitor."
        : "Showing the default " + cfg.noun + " links.";
    }
    function collect() {
      return $$("[data-row]", rowsEl).map(function (row) {
        return { label: row.querySelector("[data-label]").value.trim(),
                 url: row.querySelector("[data-url]").value.trim() };
      });
    }
    if (!rowsEl._navBound) {
      rowsEl._navBound = true;
      rowsEl.addEventListener("click", function (e) {
        var btn = e.target.closest("button"); if (!btn) return;
        items = collect();
        if (btn.hasAttribute("data-remove")) {
          var i = Number(btn.getAttribute("data-remove"));
          if (!window.confirm('Remove the "' + items[i].label + '" ' + cfg.noun + ' link?')) return;
          items.splice(i, 1);
        } else if (btn.hasAttribute("data-up")) {
          var u = Number(btn.getAttribute("data-up"));
          items.splice(u - 1, 0, items.splice(u, 1)[0]);
        } else if (btn.hasAttribute("data-down")) {
          var d = Number(btn.getAttribute("data-down"));
          items.splice(d + 1, 0, items.splice(d, 1)[0]);
        } else { return; }
        error(""); render();
      });
      document.getElementById(cfg.prefix + "-add-btn").addEventListener("click", function () {
        items = collect(); items.push({ label: "", url: "" }); render();
        var inputs = $$("[data-label]", rowsEl);
        if (inputs.length) inputs[inputs.length - 1].focus();
      });
      document.getElementById(cfg.prefix + "-save-btn").addEventListener("click", function () {
        items = collect();
        if (!items.length) return error("Add at least one link.");
        for (var i = 0; i < items.length; i++) {
          if (!items[i].label) return error("Every link needs a label.");
          if (!navValidUrl(items[i].url))
            return error('"' + items[i].url + '" is not a valid URL. Use a page like blog.html or a full https:// address.');
        }
        var body = {}; body[cfg.field] = items;
        api("PATCH", bp("/api/admin/navigation"), body).then(function (data) {
          error(""); onData(data); toast(cfg.savedMsg);
        }).catch(function (err) { error(err.message || "Could not save links"); });
      });
      document.getElementById(cfg.prefix + "-reset-btn").addEventListener("click", function () {
        if (!window.confirm("Reset the " + cfg.noun + " links to the defaults?")) return;
        api("DELETE", bp("/api/admin/navigation?target=") + cfg.target).then(function (data) {
          error(""); onData(data); toast(cfg.resetMsg);
        }).catch(function (err) { error(err.message || "Could not reset links"); });
      });
    }
    return {
      setData: function (links, isCustom) {
        items = Array.isArray(links) ? links : [];
        custom = !!isCustom;
        render();
      }
    };
  }
  function loadNavigation() {
    if (!document.getElementById("navigation-section")) return Promise.resolve();
    var primary, footer;
    function onData(data) {
      if (!data) return;
      if (primary) primary.setData(data.links, data.custom);
      if (footer) footer.setData(data.footerLinks, data.footerCustom);
    }
    primary = makeNavEditor({ prefix: "nav", noun: "navigation", field: "links", target: "primary",
      savedMsg: "Primary navigation updated", resetMsg: "Primary navigation reset to default" }, onData);
    footer = makeNavEditor({ prefix: "footer", noun: "footer", field: "footerLinks", target: "footer",
      savedMsg: "Footer links updated", resetMsg: "Footer links reset to default" }, onData);
    return api("GET", bp("/api/admin/navigation")).then(onData);
  }

  /* ---------------- Template > Header & Footer (layout choices) ---------------- */
  function loadHeaderFooter() {
    if (!document.getElementById("header-layout-section")) return Promise.resolve();
    var LABELS = {
      header: { "logo-left": "Logo Left + Nav Right", "centered-logo": "Centered Logo",
                "stacked": "Stacked", "logo-right": "Logo Right + Nav Left" },
      navigation: { "horizontal": "Horizontal", "centered": "Centered",
                    "pills": "Pills", "spread": "Spread" },
      footer: { "standard": "Standard", "columns": "Columns",
                "centered": "Centered", "minimal": "Minimal" }
    };
    function error(msg) {
      var el = document.getElementById("hf-error");
      if (!el) { if (msg) toast(msg); return; }
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    function applyData(data) {
      if (!data || !data.layout) return;
      var layout = data.layout;
      $$("[data-hf-group]").forEach(function (btn) {
        var active = layout[btn.getAttribute("data-hf-group")] ===
                     btn.getAttribute("data-hf-value");
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.style.borderColor = active ? "#2e7cc0" : "";
        btn.style.boxShadow = active ? "0 0 0 1px #2e7cc0" : "";
        var badge = btn.querySelector("[data-hf-selected]");
        if (badge) badge.style.display = active ? "" : "none";
      });
      var companyInput = document.getElementById("company-name-input");
      var companyPreview = document.getElementById("company-name-preview");
      var companyName = layout.companyName || "TownHall";
      if (companyInput && document.activeElement !== companyInput) {
        companyInput.value = companyName;
      }
      if (companyPreview) companyPreview.textContent = "Preview: Copyright © 2026 " + companyName;
      var companyNote = document.getElementById("company-name-note");
      if (companyNote) companyNote.textContent = layout.companyNameExplicit
        ? "Saved copyright name: shown in both themes (Default and Civil & Local Government). Reset to Default restores TownHall / City of Riverton."
        : "Not saved yet: the footer shows TownHall in the Default theme and City of Riverton in the Civil & Local Government theme. Save a copyright name to use it in both themes.";
      var status = document.getElementById("hf-status");
      if (status) status.textContent =
        "Current layout — Header: " + (LABELS.header[layout.header] || layout.header) +
        " · Navigation: " + (LABELS.navigation[layout.navigation] || layout.navigation) +
        " · Footer: " + (LABELS.footer[layout.footer] || layout.footer) +
        " · Copyright: " + companyName +
        (data.custom ? ". Saved and shown to every visitor." : " (defaults).");
    }
    var root = document.querySelector("main");
    if (root && !root._hfBound) {
      root._hfBound = true;
      root.addEventListener("input", function (e) {
        if (e.target && e.target.id === "company-name-input") {
          var preview = document.getElementById("company-name-preview");
          if (preview) {
            preview.textContent = "Preview: Copyright © 2026 " +
              (e.target.value.trim() || "TownHall");
          }
          error("");
        }
      });
      root.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest("#company-name-save-btn")) {
          var input = document.getElementById("company-name-input");
          var name = input ? input.value.trim() : "";
          if (!name || name.length > 80 || /[<>]/.test(name)) {
            error("Enter a copyright name (up to 80 characters, no markup).");
            if (input) input.focus();
            return;
          }
          error("");
          api("PATCH", bp("/api/admin/header-footer"), { companyName: name }).then(function (data) {
            applyData(data);
            toast("Copyright name saved — footer copyright updated site-wide, in both themes");
          }).catch(function (err) {
            error(err.message || "Could not save copyright name");
          });
          return;
        }
        var btn = e.target.closest ? e.target.closest("[data-hf-group]") : null;
        if (btn) {
          if (btn.getAttribute("aria-pressed") === "true") return;
          var body = {};
          body[btn.getAttribute("data-hf-group")] = btn.getAttribute("data-hf-value");
          error("");
          api("PATCH", bp("/api/admin/header-footer"), body).then(function (data) {
            applyData(data);
            toast("Layout applied — header, navigation and footer updated site-wide");
          }).catch(function (err) {
            error(err.message || "Could not save layout");
          });
          return;
        }
        if (e.target.closest && e.target.closest("#hf-reset-btn")) {
          if (!window.confirm("Reset header, navigation and footer layouts and copyright name to the defaults?")) return;
          error("");
          api("DELETE", bp("/api/admin/header-footer")).then(function (data) {
            applyData(data);
            toast("Header & footer layouts and copyright name reset to default");
          }).catch(function (err) {
            error(err.message || "Could not reset layouts");
          });
        }
      });
    }
    return api("GET", bp("/api/admin/header-footer")).then(applyData);
  }

  /* ---------------- Template > Theme (area backgrounds) ---------------- */
  function loadTheme() {
    if (!document.getElementById("theme-topbar-section")) return Promise.resolve();
    var AREAS = ["topbar", "hero", "footer", "subpage"];
    var NAMES = { topbar: "Top bar", hero: "Hero slider", footer: "Footer", subpage: "Sub page header" };
    var MODE_NAMES = { "default": "Default Image", image: "Upload Image", solid: "Solid Color",
                       gradient: "Gradient", none: "No Background" };
    var DEFAULT_IMAGES = {
      topbar: "../images/uploaded/Header-Footer/top-bar-large.png",
      hero: "../images/uploaded/Index/hero-background-mobile.png",
      footer: "../images/uploaded/Header-Footer/footer-large.png",
      subpage: "../images/uploaded/Index/hero-background-large.png"
    };
    var draft = null;
    function error(msg) {
      var el = document.getElementById("theme-error");
      if (!el) { if (msg) toast(msg); return; }
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
    }
    function section(area) { return document.querySelector('[data-theme-area="' + area + '"]'); }
    function isHex(v) { return /^#[0-9a-fA-F]{6}$/.test(v || ""); }
    function previewStyle(area, cfg) {
      if (cfg.mode === "image" && cfg.image) {
        return "background-image:url(\"" + bp(cfg.image) + "\");background-size:cover;" +
               "background-position:center;background-color:#0d1b2e";
      }
      if (cfg.mode === "solid") return "background-image:none;background-color:" + cfg.color;
      if (cfg.mode === "gradient") {
        return "background-image:linear-gradient(" + cfg.gradientDirection + "," +
               cfg.gradientFrom + "," + cfg.gradientTo + ");background-color:" + cfg.gradientFrom;
      }
      if (cfg.mode === "none") {
        return "background-image:repeating-conic-gradient(#e2e8f0 0% 25%,#ffffff 0% 50%);" +
               "background-size:24px 24px;background-color:#ffffff";
      }
      return "background-image:url('" + DEFAULT_IMAGES[area] + "');background-size:cover;" +
             "background-position:center;background-color:#0d1b2e";
    }
    function renderArea(area) {
      var cfg = draft[area];
      var root = section(area);
      $("[data-theme-preview]", root).setAttribute("style", previewStyle(area, cfg));
      $$("[data-theme-mode]", root).forEach(function (btn) {
        var active = btn.getAttribute("data-theme-mode") === cfg.mode;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.style.borderColor = active ? "#2e7cc0" : "";
        btn.style.boxShadow = active ? "0 0 0 1px #2e7cc0" : "";
        btn.style.color = active ? "#155282" : "";
      });
      $$("[data-theme-panel]", root).forEach(function (panel) {
        panel.classList.toggle("hidden", panel.getAttribute("data-theme-panel") !== cfg.mode);
      });
      $("[data-theme-none-note]", root).classList.toggle("hidden", cfg.mode !== "none");
      var thumb = $("[data-theme-thumb]", root);
      var remove = $("[data-theme-remove-image]", root);
      if (cfg.image) { thumb.src = bp(cfg.image); thumb.classList.remove("hidden"); remove.classList.remove("hidden"); }
      else { thumb.removeAttribute("src"); thumb.classList.add("hidden"); remove.classList.add("hidden"); }
      $("[data-theme-color]", root).value = cfg.color;
      $("[data-theme-color-hex]", root).value = cfg.color;
      $("[data-theme-gradient-from]", root).value = cfg.gradientFrom;
      $("[data-theme-gradient-from-hex]", root).value = cfg.gradientFrom;
      $("[data-theme-gradient-to]", root).value = cfg.gradientTo;
      $("[data-theme-gradient-to-hex]", root).value = cfg.gradientTo;
      $("[data-theme-direction]", root).value = cfg.gradientDirection;
    }
    function applyData(data) {
      if (!data || !data.backgrounds) return;
      draft = data.backgrounds;
      AREAS.forEach(renderArea);
      var status = document.getElementById("theme-status");
      if (status) status.textContent = data.custom
        ? "Current backgrounds — " + AREAS.map(function (area) {
            return NAMES[area] + ": " + MODE_NAMES[draft[area].mode];
          }).join(" · ") + ". Saved and shown to every visitor."
        : "The template background images are in use for the top bar, hero slider, footer and sub page header.";
    }
    function bindArea(area) {
      var root = section(area);
      if (!root || root._themeBound) return;
      root._themeBound = true;
      $$("[data-theme-mode]", root).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!draft) return;
          draft[area].mode = btn.getAttribute("data-theme-mode");
          error("");
          renderArea(area);
        });
      });
      $("[data-theme-file]", root).addEventListener("change", function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        error("");
        var form = new FormData();
        form.append("file", file);
        form.append("area", area);
        $("[data-theme-status]", root).textContent = "Uploading…";
        fetch(bp("/api/admin/theme/upload"), { method: "POST", credentials: "same-origin", body: form })
          .then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (body) {
              if (!res.ok) throw new Error(body.error || "Image upload failed (" + res.status + ")");
              return body;
            });
          })
          .then(function (data) {
            applyData({ backgrounds: data.backgrounds, custom: true });
            $("[data-theme-status]", root).textContent = "Uploaded and applied.";
            toast(NAMES[area] + " background image uploaded");
          })
          .catch(function (err) {
            $("[data-theme-status]", root).textContent = "";
            error(err.message || "Could not upload background image");
          });
      });
      $("[data-theme-remove-image]", root).addEventListener("click", function () {
        if (!draft) return;
        draft[area].image = null;
        $("[data-theme-file]", root).value = "";
        renderArea(area);
      });
      function bindColor(inputSel, hexSel, field) {
        var input = $(inputSel, root);
        var hex = $(hexSel, root);
        input.addEventListener("input", function () {
          if (!draft) return;
          draft[area][field] = input.value;
          hex.value = input.value;
          renderArea(area);
        });
        hex.addEventListener("change", function () {
          if (!draft) return;
          var v = hex.value.trim();
          if (v && v[0] !== "#") v = "#" + v;
          if (!isHex(v)) { error("Enter a hex color like #155282"); hex.value = draft[area][field]; return; }
          error("");
          draft[area][field] = v.toLowerCase();
          renderArea(area);
        });
      }
      bindColor("[data-theme-color]", "[data-theme-color-hex]", "color");
      bindColor("[data-theme-gradient-from]", "[data-theme-gradient-from-hex]", "gradientFrom");
      bindColor("[data-theme-gradient-to]", "[data-theme-gradient-to-hex]", "gradientTo");
      $("[data-theme-direction]", root).addEventListener("change", function (e) {
        if (!draft) return;
        draft[area].gradientDirection = e.target.value;
        renderArea(area);
      });
      $("[data-theme-save]", root).addEventListener("click", function () {
        if (!draft) return;
        if (draft[area].mode === "image" && !draft[area].image) {
          error("Choose an image to upload for the " + NAMES[area].toLowerCase() + ", or pick another type");
          return;
        }
        error("");
        var body = {};
        body[area] = draft[area];
        api("PATCH", bp("/api/admin/theme"), body).then(function (data) {
          applyData(data);
          $("[data-theme-status]", root).textContent = "Saved and applied.";
          toast(NAMES[area] + " background applied site-wide");
        }).catch(function (err) {
          error(err.message || "Could not save background");
        });
      });
      $("[data-theme-reset-area]", root).addEventListener("click", function () {
        if (!window.confirm("Reset the " + NAMES[area].toLowerCase() + " background to the template image?")) return;
        var body = {};
        body[area] = { mode: "default", image: null };
        api("PATCH", bp("/api/admin/theme"), body).then(function (data) {
          applyData(data);
          $("[data-theme-status]", root).textContent = "Reset to the template image.";
          toast(NAMES[area] + " background reset");
        }).catch(function (err) {
          error(err.message || "Could not reset background");
        });
      });
    }
    AREAS.forEach(bindArea);
    var resetBtn = document.getElementById("theme-reset-btn");
    if (resetBtn && !resetBtn._themeBound) {
      resetBtn._themeBound = true;
      resetBtn.addEventListener("click", function () {
        if (!window.confirm("Reset the top bar, hero slider, footer and sub page header backgrounds to the template images?")) return;
        api("DELETE", bp("/api/admin/theme")).then(function (data) {
          applyData(data);
          toast("Theme backgrounds reset to default");
        }).catch(function (err) {
          error(err.message || "Could not reset backgrounds");
        });
      });
    }
    /* ---- Login / Register right-side image ---- */
    (function loadLoginImage() {
      var preview = document.getElementById("login-image-preview");
      var fileInput = document.getElementById("login-image-file");
      var resetBtn = document.getElementById("login-image-reset");
      var status = document.getElementById("login-image-status");
      if (!preview || !fileInput || preview._loginImageBound) return;
      preview._loginImageBound = true;
      function render(data) {
        if (!data) return;
        preview.src = data.custom && data.image ? bp(data.image) : "../images/login-council-meeting.jpg?v=20261226";
        if (status) status.textContent = data.custom
          ? "Your uploaded image is in use on the Login, Register, Forgot Password and Reset Password pages."
          : "The default Login / Register image is in use.";
        if (resetBtn) resetBtn.disabled = !data.custom;
      }
      fileInput.addEventListener("change", function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        error("");
        var form = new FormData();
        form.append("file", file);
        if (status) status.textContent = "Uploading…";
        fetch(bp("/api/admin/login-image/upload"), { method: "POST", credentials: "same-origin", body: form })
          .then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (body) {
              if (!res.ok) throw new Error(body.error || ("Image upload failed (" + res.status + ")"));
              return body;
            });
          })
          .then(function (data) {
            render(data);
            toast("Login / Register image uploaded and applied");
          })
          .catch(function (err) {
            error(err.message || "Could not upload the Login / Register image");
            api("GET", bp("/api/admin/login-image")).then(render).catch(function () {});
          })
          .then(function () { fileInput.value = ""; });
      });
      if (resetBtn) resetBtn.addEventListener("click", function () {
        if (!window.confirm("Reset the Login / Register image to the default image?")) return;
        error("");
        api("DELETE", bp("/api/admin/login-image")).then(function (data) {
          render(data);
          toast("Login / Register image reset to default");
        }).catch(function (err) {
          error(err.message || "Could not reset the Login / Register image");
        });
      });
      api("GET", bp("/api/admin/login-image")).then(render).catch(function () {});
    })();

    /* Per-Page Faded Backgrounds: one row per public page with an
       on/off toggle, upload (switches the page on) and reset.
       Persisted server-side via /api/admin/page-backgrounds. */
    (function loadPageBackgrounds() {
      var root = document.getElementById("page-bg-fields");
      if (!root || root._pageBgBound) return;
      root._pageBgBound = true;
      var state = null;
      function error(msg) {
        var el = document.getElementById("page-bg-error");
        if (!el) { if (msg) toast(msg); return; }
        el.textContent = msg || "";
        el.classList.toggle("hidden", !msg);
      }
      function render() {
        if (!state) return;
        var on = state.pages.filter(function (p) {
          return state.backgrounds[p.file] && state.backgrounds[p.file].enabled;
        }).length;
        var status = document.getElementById("page-bg-status");
        if (status) status.textContent = on
          ? on + " page" + (on === 1 ? " has" : "s have") +
            " a custom faded background switched on."
          : "No per-page faded backgrounds are switched on; every page uses the site-wide backgrounds above.";
        root.innerHTML = state.pages.map(function (p) {
          var entry = state.backgrounds[p.file] || { enabled: false, image: null };
          var themeDefault = state.themeDefaults && state.themeDefaults[p.file];
          var previewSrc = entry.image || themeDefault;
          var preview = previewSrc
            ? '<div class="about-image-preview" role="img" aria-label="' + esc(p.label) +
              ' theme background preview" style="background-image:linear-gradient(rgba(13,27,46,0.84),rgba(21,82,130,0.8)),url(\'' +
              esc(bp(previewSrc)) + '\');background-size:cover;background-position:center">' +
              '<span class="rounded bg-black/45 px-2 py-1 text-xs font-semibold text-white">' +
              (entry.image ? "Faded preview" : esc(state.themeLabel || "Theme") + " theme background") + "</span></div>"
            : '<div class="about-image-preview"><span class="px-2 text-center text-xs text-slate-500">Site-wide background</span></div>';
          return '<div class="about-image-row" data-page-bg-row="' + esc(p.file) +
            '" data-page-bg-label="' + esc((p.label + " " + p.file).toLowerCase()) + '">' +
            preview +
            '<div class="min-w-0"><p class="text-sm font-medium text-slate-700">' +
            esc(p.label) + ' <span class="font-normal text-slate-400">' + esc(p.file) + "</span></p>" +
            '<label class="about-toggle mt-1"><input type="checkbox" data-page-bg-toggle="' +
            esc(p.file) + '"' + (entry.enabled ? " checked" : "") +
            (entry.image ? "" : " disabled") + "> Show faded background</label>" +
            '<p class="mt-1 text-xs text-slate-500">' + (entry.image
              ? (entry.enabled ? "Uploaded image is showing, faded, on this page in both themes."
                 : "Uploaded image is stored but switched off for this page.")
              : (state.themeLabel || "Theme") + " theme background for this page — upload an image to replace it with your own faded background.") + "</p>" +
            '<label class="about-field"><span>Background image file</span>' +
            '<input type="file" id="page-bg-file-' + esc(p.file) +
            '" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" class="mt-1 block w-full text-sm text-slate-600"></label>' +
            '<div class="mt-2 flex flex-wrap gap-2">' +
            '<button type="button" class="about-btn about-btn-primary" data-page-bg-upload="' + esc(p.file) + '">Upload &amp; Switch On</button>' +
            '<button type="button" class="about-btn about-btn-plain" data-page-bg-reset="' + esc(p.file) + '"' +
            (entry.image ? "" : " disabled") + ">Reset page</button>" +
            '<a class="about-btn about-btn-plain" href="../' + esc(p.file) +
            '" target="_blank" rel="noreferrer">View page</a></div></div></div>';
        }).join("");
        applyFilter();
      }
      function applyFilter() {
        var q = (document.getElementById("page-bg-search") || {}).value || "";
        q = q.trim().toLowerCase();
        $$("[data-page-bg-row]", root).forEach(function (row) {
          row.style.display = !q ||
            row.getAttribute("data-page-bg-label").indexOf(q) !== -1 ? "" : "none";
        });
      }
      function applyData(data) { state = data; render(); }
      root.addEventListener("change", function (e) {
        var file = e.target.getAttribute && e.target.getAttribute("data-page-bg-toggle");
        if (!file) return;
        error("");
        var pages = {};
        pages[file] = { enabled: e.target.checked };
        api("PATCH", bp("/api/admin/page-backgrounds"), { pages: pages })
          .then(function (data) {
            applyData(data);
            toast(e.target.checked
              ? "Faded background switched on for " + file
              : "Faded background switched off for " + file);
          })
          .catch(function (err) {
            error(err.message || "Could not save the page background toggle");
            render();
          });
      });
      root.addEventListener("click", function (e) {
        var up = e.target.closest ? e.target.closest("[data-page-bg-upload]") : null;
        var reset = e.target.closest ? e.target.closest("[data-page-bg-reset]") : null;
        if (up) {
          var file = up.getAttribute("data-page-bg-upload");
          var input = document.getElementById("page-bg-file-" + file);
          var chosen = input && input.files && input.files[0];
          if (!chosen) {
            error("Choose a background image file for " + file + " first.");
            if (input) input.focus();
            return;
          }
          error("");
          var form = new FormData();
          form.append("file", chosen);
          form.append("page", file);
          fetch(bp("/api/admin/page-backgrounds/upload"), {
            method: "POST", credentials: "same-origin", body: form
          }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (body) {
              if (!res.ok) throw new Error(body.error || "Upload failed (" + res.status + ")");
              return body;
            });
          }).then(function (data) {
            applyData(data);
            toast("Faded background uploaded and switched on for " + file);
          }).catch(function (err) {
            error(err.message || "Could not upload the page background");
          });
        } else if (reset) {
          var page = reset.getAttribute("data-page-bg-reset");
          if (!window.confirm("Reset the faded background for " + page + "? The uploaded image will be removed.")) return;
          error("");
          var pages = {};
          pages[page] = { enabled: false, image: null };
          api("PATCH", bp("/api/admin/page-backgrounds"), { pages: pages })
            .then(function (data) {
              applyData(data);
              toast("Page background reset for " + page);
            })
            .catch(function (err) {
              error(err.message || "Could not reset the page background");
            });
        }
      });
      var search = document.getElementById("page-bg-search");
      if (search) search.addEventListener("input", applyFilter);
      var resetAll = document.getElementById("page-bg-reset-all");
      if (resetAll) resetAll.addEventListener("click", function () {
        if (!window.confirm("Reset every per-page faded background? All uploaded page background images will be removed.")) return;
        error("");
        api("DELETE", bp("/api/admin/page-backgrounds")).then(function (data) {
          applyData(data);
          toast("All per-page faded backgrounds reset");
        }).catch(function (err) {
          error(err.message || "Could not reset page backgrounds");
        });
      });
      api("GET", bp("/api/admin/page-backgrounds")).then(applyData)
        .catch(function (err) {
          error(err.message || "Could not load per-page backgrounds");
        });
    })();
    return api("GET", bp("/api/admin/theme")).then(applyData);
  }


  /* ---------------- forums (admin/forums.html) ----------------
     Categories + threads CRUD and moderation (pin/lock/hide, reply
     approve/reject/delete, report review) over /api/admin/forums.
     The public forum.html / forum-thread.html read the same rows. */
  var forumAdmin = { categories: [], threads: [], replies: [], reports: [], bound: false };
  function forumBtn(text, action, id, cls) {
    return '<button type="button" class="' + (cls || BTN_PLAIN) +
      '" data-forum-action="' + action + '" data-forum-id="' + id + '">' + esc(text) + "</button>";
  }
  function renderForums() {
    var d = forumAdmin;
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
    set("forum-stat-categories", d.categories.length);
    set("forum-stat-threads", d.threads.length);
    set("forum-stat-threads-sub",
      d.threads.filter(function (t) { return !t.hidden; }).length + " visible on the public forum");
    set("forum-stat-replies", d.replies.length);
    set("forum-stat-reports", d.reports.length);
    var catOptions = d.categories.map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.name) + "</option>";
    }).join("");
    var threadCat = document.getElementById("forum-thread-category");
    if (threadCat) threadCat.innerHTML = catOptions;
    var filter = document.getElementById("forum-thread-category-filter");
    if (filter) {
      var keep = filter.value;
      filter.innerHTML = '<option value="">All categories</option>' + catOptions;
      filter.value = keep;
    }
    var catBody = $("#forum-categories-table tbody");
    if (catBody) catBody.innerHTML = d.categories.map(function (c) {
      return '<tr class="hover:bg-slate-50" data-forum-category-row="' + c.id + '">' +
        '<td class="min-w-56 px-4 py-3"><p class="font-medium text-slate-800">' + esc(c.name) + "</p>" +
        '<p class="mt-1 text-xs text-slate-500">' + esc(c.description || "No description yet.") + "</p></td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(c.section === "services" ? "WebHosting Services" : "Announcements") + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + c.threadCount + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(c.lastPostAuthorName || "—") +
          (c.lastPostAt ? '<span class="block text-xs text-slate-400">' + esc(fmtDate(c.lastPostAt)) + "</span>" : "") + "</td>" +
        '<td class="px-4 py-3"><div class="flex flex-wrap gap-2">' +
          forumBtn("Edit", "category-edit", c.id) +
          forumBtn("Delete", "category-delete", c.id, BTN_RED) +
        "</div></td></tr>";
    }).join("") || '<tr><td class="px-4 py-3 text-slate-500" colspan="5">No forum categories yet.</td></tr>';
    var q = (document.getElementById("forum-thread-search") || {}).value || "";
    q = q.trim().toLowerCase();
    var catFilter = filter ? filter.value : "";
    var threads = d.threads.filter(function (t) {
      return (!catFilter || String(t.categoryId) === catFilter) &&
        (!q || (t.title + " " + t.authorName + " " + t.categoryName).toLowerCase().indexOf(q) !== -1);
    });
    var threadBody = $("#forum-threads-table tbody");
    if (threadBody) threadBody.innerHTML = threads.map(function (t) {
      var badges = [];
      if (t.pinned) badges.push("Pinned");
      if (t.locked) badges.push("Locked");
      if (t.hidden) badges.push("Hidden");
      return '<tr class="hover:bg-slate-50" data-forum-thread-row="' + t.id + '">' +
        '<td class="min-w-64 px-4 py-3"><p class="font-medium text-slate-800"><a class="text-brand hover:underline" href="../forum-thread.html?id=' + t.id + '">' + esc(t.title) + "</a></p>" +
        '<p class="mt-1 text-xs text-slate-500">' + esc(fmtDate(t.createdAt)) + "</p></td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(t.categoryName) + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(t.authorName) + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + t.replyCount + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + (badges.length ? esc(badges.join(" · ")) : "Visible") + "</td>" +
        '<td class="px-4 py-3"><div class="flex flex-wrap gap-2">' +
          forumBtn("Edit", "thread-edit", t.id) +
          forumBtn(t.pinned ? "Unpin" : "Pin", "thread-pin", t.id) +
          forumBtn(t.locked ? "Unlock" : "Lock", "thread-lock", t.id) +
          forumBtn(t.hidden ? "Unhide" : "Hide", "thread-hide", t.id) +
          forumBtn("Delete", "thread-delete", t.id, BTN_RED) +
        "</div></td></tr>";
    }).join("") || '<tr><td class="px-4 py-3 text-slate-500" colspan="6">No forum threads match.</td></tr>';
    var reportsEl = document.getElementById("forum-reports-list");
    if (reportsEl) reportsEl.innerHTML = d.reports.map(function (r) {
      return '<div class="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3" data-forum-report-row="' + r.id + '">' +
        '<p class="min-w-0 flex-1 text-sm text-slate-700"><span class="font-semibold">Report</span> by ' +
        esc(r.reporterName) + " on " + esc(r.threadTitle || "a thread") +
        (r.reason ? " — " + esc(r.reason) : "") + "</p>" +
        forumBtn("Mark reviewed", "report-reviewed", r.id, BTN_BRAND) +
        forumBtn("Dismiss", "report-dismissed", r.id) + "</div>";
    }).join("");
    var replyBody = $("#forum-replies-table tbody");
    if (replyBody) replyBody.innerHTML = d.replies.map(function (r) {
      return '<tr class="hover:bg-slate-50" data-forum-reply-row="' + r.id + '">' +
        '<td class="min-w-64 px-4 py-3"><p class="text-slate-700">' + esc(String(r.body || "").slice(0, 160)) + "</p>" +
        '<p class="mt-1 text-xs text-slate-500">' + esc(fmtDate(r.createdAt)) + "</p></td>" +
        '<td class="px-4 py-3 text-slate-600"><a class="text-brand hover:underline" href="../forum-thread.html?id=' + r.threadId + '">' + esc(r.threadTitle) + "</a></td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(r.authorName) + "</td>" +
        '<td class="px-4 py-3 text-slate-600">' + esc(titleCase(String(r.status || "").toLowerCase())) + "</td>" +
        '<td class="px-4 py-3"><div class="flex flex-wrap gap-2">' +
          (r.status !== "APPROVED" ? forumBtn("Approve", "reply-approve", r.id, BTN_BRAND) : "") +
          (r.status !== "REJECTED" ? forumBtn("Reject", "reply-reject", r.id) : "") +
          forumBtn("Delete", "reply-delete", r.id, BTN_RED) +
        "</div></td></tr>";
    }).join("") || '<tr><td class="px-4 py-3 text-slate-500" colspan="5">No forum replies yet.</td></tr>';
  }
  function forumApply(data) {
    if (!data) return;
    ["categories", "threads", "replies", "reports"].forEach(function (k) {
      if (Array.isArray(data[k])) forumAdmin[k] = data[k];
    });
    renderForums();
  }
  function forumError(id, message) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = message || "";
    el.classList.toggle("hidden", !message);
  }
  /* TinyMCE rich-text editor for the New/Edit thread body — the same
     self-hosted full-options editor + allowlist sanitizer as the
     public Add Thread modal and the admin blog post body
     (public/js/tinymce-blog-editor.js + public/js/blog-html.js,
     loaded by templates/admin/forums.html). sync() writes sanitized
     HTML into the hidden #forum-thread-body-html field the submit
     reads; the server re-sanitizes on create/update
     (lib/sanitize-html.ts). Created lazily and only ensured once the
     form is shown (a hidden container sizes TinyMCE to zero); legacy
     plain-text bodies load as paragraphs via toHtml() and save back
     as HTML. If TinyMCE fails to load the textarea stays as a
     plain-text fallback and its value is sanitized the same way. */
  var forumThreadEditor = null;
  function ensureForumThreadEditor() {
    if (forumThreadEditor) return forumThreadEditor;
    var target = document.getElementById("forum-thread-body");
    var field = document.getElementById("forum-thread-body-html");
    if (!target || !field || !window.TownHallTinyMceBlogEditor) return null;
    var BH = window.TownHallBlogHtml;
    forumThreadEditor = window.TownHallTinyMceBlogEditor.create({
      target: target, field: field, baseUrl: "../js/vendor/tinymce",
      placeholder: "Write the thread…",
      /* Shared Reply Email Body TinyMCE options (helper-owned). */
      sanitize: function (h) { return BH ? BH.sanitize(h) : h; },
      toHtml: function (body) { return BH ? BH.toHtml(body) : (body || ""); },
      textOf: function (h) { return BH ? BH.textOf(h) : h; },
      /* Escape closes TinyMCE menus only — never hides the form,
         so the thread draft stays visible/saveable. */
      onEscape: function () { /* menus close themselves; keep draft */ }
    });
    return forumThreadEditor;
  }
  /* Call after the thread form is shown, with "" for New or the
     stored body for Edit. */
  function openForumThreadEditor(body) {
    var ed = ensureForumThreadEditor();
    if (ed) { ed.setValue(body || ""); ed.ensure(); return; }
    var target = document.getElementById("forum-thread-body");
    if (target) target.value = body || "";
  }
  function forumThreadBodyHtml() {
    var ed = ensureForumThreadEditor();
    if (ed) return ed.sync();
    var target = document.getElementById("forum-thread-body");
    var raw = target ? target.value : "";
    return window.TownHallBlogHtml
      ? window.TownHallBlogHtml.sanitize(raw) : raw;
  }
  function bindForums() {
    if (forumAdmin.bound) return;
    forumAdmin.bound = true;
    var showForm = function (id, show) {
      var f = document.getElementById(id);
      if (f) { f.classList.toggle("hidden", !show); f.classList.toggle("grid", show); }
    };
    document.addEventListener("click", function (e) {
      if (page !== "forums.html") return;
      var btn = e.target.closest("[data-forum-action], #forum-category-new, #forum-thread-new, #forum-category-cancel, #forum-thread-cancel");
      if (!btn) return;
      if (btn.id === "forum-category-new") {
        document.getElementById("forum-category-id").value = "";
        document.getElementById("forum-category-form").reset();
        forumError("forum-category-error", "");
        showForm("forum-category-form", true);
        document.getElementById("forum-category-name").focus();
        return;
      }
      if (btn.id === "forum-thread-new") {
        document.getElementById("forum-thread-id").value = "";
        document.getElementById("forum-thread-form").reset();
        forumError("forum-thread-error", "");
        showForm("forum-thread-form", true);
        openForumThreadEditor("");
        document.getElementById("forum-thread-title").focus();
        return;
      }
      if (btn.id === "forum-category-cancel") return showForm("forum-category-form", false);
      if (btn.id === "forum-thread-cancel") return showForm("forum-thread-form", false);
      var action = btn.getAttribute("data-forum-action");
      var id = btn.getAttribute("data-forum-id");
      var cat = forumAdmin.categories.filter(function (c) { return String(c.id) === id; })[0];
      var thread = forumAdmin.threads.filter(function (t) { return String(t.id) === id; })[0];
      var done = function (msg) {
        return function (data) { forumApply(data); toast(msg); };
      };
      var run = function (promise, msg) {
        btn.disabled = true;
        promise.then(done(msg)).catch(function (err) { fail(err); })
          .then(function () { btn.disabled = false; });
      };
      if (action === "category-edit" && cat) {
        document.getElementById("forum-category-id").value = cat.id;
        document.getElementById("forum-category-name").value = cat.name || "";
        document.getElementById("forum-category-section").value = cat.section || "announcements";
        document.getElementById("forum-category-description").value = cat.description || "";
        document.getElementById("forum-category-sort").value = cat.sortOrder != null ? cat.sortOrder : "";
        forumError("forum-category-error", "");
        showForm("forum-category-form", true);
      } else if (action === "category-delete" && cat) {
        if (window.confirm('Delete category "' + cat.name + '" and all its threads? This also removes it from the public forum.'))
          run(api("DELETE", bp("/api/admin/forums/categories/") + id), "Forum category deleted");
      } else if (action === "thread-edit" && thread) {
        document.getElementById("forum-thread-id").value = thread.id;
        document.getElementById("forum-thread-title").value = thread.title || "";
        document.getElementById("forum-thread-category").value = thread.categoryId;
        document.getElementById("forum-thread-pinned").checked = !!thread.pinned;
        document.getElementById("forum-thread-locked").checked = !!thread.locked;
        document.getElementById("forum-thread-hidden").checked = !!thread.hidden;
        forumError("forum-thread-error", "");
        showForm("forum-thread-form", true);
        openForumThreadEditor(thread.body || "");
      } else if (action === "thread-pin" && thread) {
        run(api("PATCH", bp("/api/admin/forums/threads/") + id, { pinned: !thread.pinned }),
          thread.pinned ? "Thread unpinned" : "Thread pinned");
      } else if (action === "thread-lock" && thread) {
        run(api("PATCH", bp("/api/admin/forums/threads/") + id, { locked: !thread.locked }),
          thread.locked ? "Thread unlocked" : "Thread locked");
      } else if (action === "thread-hide" && thread) {
        run(api("PATCH", bp("/api/admin/forums/threads/") + id, { hidden: !thread.hidden }),
          thread.hidden ? "Thread visible on the public forum" : "Thread hidden from the public forum");
      } else if (action === "thread-delete" && thread) {
        if (window.confirm('Delete thread "' + thread.title + '" and its replies?'))
          run(api("DELETE", bp("/api/admin/forums/threads/") + id), "Forum thread deleted");
      } else if (action === "reply-approve") {
        run(api("PATCH", bp("/api/admin/forums/replies/") + id, { status: "APPROVED" }), "Reply approved");
      } else if (action === "reply-reject") {
        run(api("PATCH", bp("/api/admin/forums/replies/") + id, { status: "REJECTED" }), "Reply rejected and hidden publicly");
      } else if (action === "reply-delete") {
        if (window.confirm("Delete this reply?"))
          run(api("DELETE", bp("/api/admin/forums/replies/") + id), "Reply deleted");
      } else if (action === "report-reviewed" || action === "report-dismissed") {
        run(api("PATCH", bp("/api/admin/forum-reports/") + id,
          { status: action === "report-reviewed" ? "REVIEWED" : "DISMISSED" })
          .then(function () { return api("GET", bp("/api/admin/forums")); }),
          action === "report-reviewed" ? "Report marked reviewed" : "Report dismissed");
      }
    });
    var catForm = document.getElementById("forum-category-form");
    if (catForm) catForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var id = document.getElementById("forum-category-id").value;
      var sort = document.getElementById("forum-category-sort").value;
      var payload = {
        kind: "category",
        name: document.getElementById("forum-category-name").value.trim(),
        section: document.getElementById("forum-category-section").value,
        description: document.getElementById("forum-category-description").value.trim()
      };
      if (sort !== "") payload.sortOrder = Number(sort);
      var req = id
        ? api("PATCH", bp("/api/admin/forums/categories/") + id, payload)
        : api("POST", bp("/api/admin/forums"), payload);
      req.then(function (data) {
        forumApply(data); showForm("forum-category-form", false);
        toast(id ? "Forum category saved" : "Forum category created");
      }).catch(function (err) { forumError("forum-category-error", err.message); });
    });
    var threadForm = document.getElementById("forum-thread-form");
    if (threadForm) threadForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var id = document.getElementById("forum-thread-id").value;
      /* Editor syncs sanitized HTML into the hidden field; a body of
         empty markup (<p><br></p>) counts as missing, as on the
         public Add Thread modal. The server re-sanitizes. */
      var bodyHtml = forumThreadBodyHtml();
      var bodyText = window.TownHallBlogHtml
        ? window.TownHallBlogHtml.textOf(bodyHtml) : bodyHtml;
      var title = document.getElementById("forum-thread-title").value.trim();
      if (!title || !bodyText) {
        forumError("forum-thread-error", "Thread title and body are required");
        return;
      }
      forumError("forum-thread-error", "");
      var payload = {
        kind: "thread",
        title: title,
        categoryId: Number(document.getElementById("forum-thread-category").value),
        body: bodyHtml,
        pinned: document.getElementById("forum-thread-pinned").checked,
        locked: document.getElementById("forum-thread-locked").checked,
        hidden: document.getElementById("forum-thread-hidden").checked
      };
      var req = id
        ? api("PATCH", bp("/api/admin/forums/threads/") + id, payload)
        : api("POST", bp("/api/admin/forums"), payload);
      req.then(function (data) {
        forumApply(data); showForm("forum-thread-form", false);
        toast(id ? "Forum thread saved" : "Forum thread created");
      }).catch(function (err) { forumError("forum-thread-error", err.message); });
    });
    ["forum-thread-search", "forum-thread-category-filter"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("input", renderForums);
      if (el) el.addEventListener("change", renderForums);
    });
  }
  function loadForums() {
    bindForums();
    return api("GET", bp("/api/admin/forums")).then(forumApply);
  }

  /* ---------------- Content > About Us ----------------
     Whole public About page editor (admin/about-us.html). Fields are
     built from GET /api/admin/about-page {content, defaults,
     defaultImages, custom}; Save PATCHes the complete validated
     document, image/video uploads POST one slot at a time (unsaved
     edits are saved first), per-image/logo Reset persists that slot
     back to its shipped default, Reset section restores defaults in
     the form, and Reset Whole Page DELETEs back to the shipped page.
     Saved content applies server-side in both themes; fields left at
     the default keep each theme's wording/imagery. */
  function loadAboutUs() {
    var root = document.getElementById("about-fields");
    if (!root) return Promise.resolve();
    var data = null;   /* last server payload */
    var draft = null;  /* working copy (image/video URLs live here) */
    var dirty = false;
    var SECTIONS = [
      ["cooperative", "Cooperative Web Hosting Section"],
      ["voting", "Member Voting Section"],
      ["transparency", "Complete Transparency Section"],
      ["meetings", "Monthly Member Meetings Section"],
      ["redundancy", "Server Redundancy Section"]
    ];

    function clone(v) { return JSON.parse(JSON.stringify(v)); }
    function getPath(obj, path) {
      return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, obj);
    }
    function setPath(obj, path, value) {
      var parts = path.split("."), last = parts.pop();
      var target = parts.reduce(function (o, k) { return o[k]; }, obj);
      target[last] = value;
    }
    function error(msg) {
      var el = document.getElementById("about-error");
      if (!el) { if (msg) toast(msg); return; }
      el.textContent = msg || "";
      el.classList.toggle("hidden", !msg);
      if (msg) el.scrollIntoView({ block: "nearest" });
    }
    function status() {
      var el = document.getElementById("about-status");
      if (!el || !data) return;
      el.textContent = (data.custom
        ? "Custom About page content is saved and shown to every visitor in both themes."
        : "The shipped default About page is in use.") +
        (dirty ? " You have unsaved edits — press Save About Page to apply them." : "");
    }
    function field(path, label, max, help) {
      return '<label class="about-field"><span>' + esc(label) + "</span>" +
        '<input type="text" class="about-input" data-about-path="' + path +
        '" maxlength="' + max + '" value="' + esc(getPath(draft, path)) + '">' +
        (help ? "<small>" + esc(help) + "</small>" : "") + "</label>";
    }
    function area(path, label, rows, help) {
      return '<label class="about-field"><span>' + esc(label) + "</span>" +
        '<textarea class="about-input" data-about-path="' + path + '" rows="' +
        rows + '" maxlength="4000">' + esc(getPath(draft, path)) + "</textarea>" +
        (help ? "<small>" + esc(help) + "</small>" : "") + "</label>";
    }
    function toggle(path, label) {
      return '<label class="about-toggle"><input type="checkbox" data-about-path="' +
        path + '"' + (getPath(draft, path) ? " checked" : "") + "> " +
        esc(label) + "</label>";
    }
    function card(key, title, inner, withToggle) {
      return '<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-about-card="' + key + '">' +
        '<div class="flex flex-wrap items-center gap-3"><h2 class="text-base font-semibold text-navy">' +
        esc(title) + '</h2><div class="flex-1"></div>' +
        (withToggle ? toggle(key + ".enabled", "Show section") : "") +
        '<button type="button" class="about-btn about-btn-plain" data-about-action="reset-section" data-section="' +
        key + '">Reset section</button></div>' + inner + "</section>";
    }
    function headingFields(key) {
      return '<div class="about-grid">' +
        field(key + ".heading", "Heading", 200, "First part of the heading (light).") +
        field(key + ".headingBold", "Heading — bold part", 200, "Second part, shown bold. Leave either part blank to use only the other.") +
        "</div>";
    }
    function imageBlock(slot, label, altPath, help, isLogo) {
      var url = slot === "share" ? draft.meta.shareImage
        : slot === "features" ? draft.features.image
        : slot.indexOf("logo-") === 0 ? draft.logos.items[Number(slot.slice(5))].image
        : draft[slot].image;
      var src = url ? bp(url) : "../" + data.defaultImages[slot];
      var noun = isLogo ? "logo" : "image";
      return '<div class="about-image-row">' +
        '<div class="about-image-preview' + (isLogo ? " about-logo-preview" : "") +
        '"><img src="' + esc(src) + '" alt="' + esc(label) + ' preview"></div>' +
        '<div class="min-w-0"><p class="text-sm font-medium text-slate-700">' + esc(label) + "</p>" +
        '<p class="mt-0.5 text-sm text-slate-500">' + esc(help) + "</p>" +
        '<p class="mt-1 text-xs text-slate-500">' + (url
          ? "Using your uploaded " + noun + " (shown in both themes)."
          : "Using the shipped default " + noun + ".") + "</p>" +
        '<label class="about-field"><span>Replace ' + noun + ' file</span>' +
        '<input type="file" id="about-file-' + slot + '" accept="image/jpeg,image/png,image/gif,image/webp,image/avif,image/svg+xml" class="mt-1 block w-full text-sm text-slate-600"></label>' +
        '<div class="mt-2 flex flex-wrap gap-2">' +
        '<button type="button" class="about-btn about-btn-primary" data-about-action="upload" data-slot="' + slot + '">Upload ' + (isLogo ? "Logo" : "Image") + "</button>" +
        '<button type="button" class="about-btn about-btn-plain" data-about-action="reset-image" data-slot="' + slot + '"' +
        (url ? "" : " disabled") + ">Reset " + noun + " to default</button></div></div></div>" +
        (altPath ? field(altPath, label + " alt text", 300,
          "Describes the image for screen readers and search engines.") : "");
    }
    function bullets(key) {
      var out = '<h3 class="mt-4 text-sm font-semibold text-slate-700">Bullet points</h3>';
      for (var i = 0; i < 3; i++) {
        out += '<div class="about-grid">' +
          field(key + ".bullets." + i + ".label", "Bullet " + (i + 1) + " label", 120) +
          field(key + ".bullets." + i + ".text", "Bullet " + (i + 1) + " text", 600) +
          "</div>";
      }
      return out;
    }
    function youtubeId(url) {
      var m = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{6,20})/.exec(url || "");
      return m ? m[1] : null;
    }
    function videoPreview() {
      var v = draft.intro;
      if (v.videoType === "youtube" && youtubeId(v.youtubeUrl))
        return '<div class="about-video-preview"><iframe src="https://www.youtube-nocookie.com/embed/' +
          youtubeId(v.youtubeUrl) + '" title="About video preview" allowfullscreen loading="lazy"></iframe></div>';
      if (v.videoType === "theme")
        return '<div class="about-video-preview"><video controls preload="metadata" poster="../videos/about-cooperative.jpg?v=intro-v7" src="../videos/about-cooperative.mp4?v=intro-v7"><track kind="captions" src="../videos/about-cooperative.vtt?v=intro-v7" srclang="en" label="English captions" default></video></div>' +
          '<p class="mt-2 text-sm text-slate-500">The active theme\'s example explainer video shows on the About page (Cooperative preview above; each theme has its own).</p>';
      if (v.videoType === "upload" && v.videoUpload)
        return '<div class="about-video-preview"><video controls preload="metadata" src="' +
          esc(bp(v.videoUpload)) + '"></video></div>';
      return '<p class="mt-2 text-sm text-slate-500">No video will be shown.</p>';
    }

    function render() {
      var html = "";
      html += card("meta", "Page Title & Sharing",
        '<div class="about-grid">' +
        field("meta.title", "Browser / search title", 200) +
        field("meta.description", "Meta description", 500, "Used by search engines and social shares.") +
        "</div>" +
        imageBlock("share", "Share image (Open Graph / Twitter)", null,
          "Shown when the About page is shared. Recommended 1200 × 630 pixels. JPG, PNG, GIF, WebP, AVIF or SVG, 5 MB or smaller."),
        false);
      html += card("hero", "Hero Banner",
        '<div class="about-grid">' +
        field("hero.heading", "Hero heading", 200, "Also used as the breadcrumb's current-page label.") +
        field("hero.subheading", "Hero subheading", 300) + "</div>", true);
      html += card("breadcrumb", "Breadcrumb",
        '<p class="mt-2 text-sm text-slate-500">The Home &raquo; Blog &raquo; About Us trail under the hero. Its last label follows the hero heading above.</p>',
        true);
      html += card("intro", "Intro & Video",
        '<div class="about-grid">' +
        field("intro.heading", "Intro heading", 200) +
        field("intro.subheading", "Intro subheading", 300) + "</div>" +
        '<label class="about-field"><span>Video source</span>' +
        '<select class="about-input" id="about-video-type" data-about-path="intro.videoType">' +
        [["theme", "Theme example explainer video"], ["youtube", "YouTube URL"], ["upload", "Uploaded video file"], ["none", "No video"]]
          .map(function (o) {
            return '<option value="' + o[0] + '"' +
              (draft.intro.videoType === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
          }).join("") + "</select></label>" +
        field("intro.youtubeUrl", "YouTube URL", 500,
          "Any YouTube link works — watch, youtu.be, Shorts or embed. Shown via the privacy-enhanced youtube-nocookie player.") +
        '<div class="about-image-row"><div class="min-w-0">' +
        '<p class="text-sm font-medium text-slate-700">Uploaded video</p>' +
        '<p class="mt-0.5 text-sm text-slate-500">MP4, WebM or MOV, 50 MB or smaller; 16:9 works best. Uploading switches the video source to the uploaded file.</p>' +
        '<p class="mt-1 text-xs text-slate-500">' + (draft.intro.videoUpload
          ? "A video file is uploaded." : "No video file uploaded yet.") + "</p>" +
        '<label class="about-field"><span>Video file</span>' +
        '<input type="file" id="about-file-video" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" class="mt-1 block w-full text-sm text-slate-600"></label>' +
        '<div class="mt-2 flex flex-wrap gap-2">' +
        '<button type="button" class="about-btn about-btn-primary" data-about-action="upload" data-slot="video">Upload Video</button>' +
        '<button type="button" class="about-btn about-btn-plain" data-about-action="reset-image" data-slot="video"' +
        (draft.intro.videoUpload ? "" : " disabled") + ">Remove uploaded video</button></div></div></div>" +
        field("intro.videoTitle", "Video title", 200, "Accessible title for the player.") +
        '<div id="about-video-preview">' + videoPreview() + "</div>", true);
      var logos = '<p class="mt-2 text-sm text-slate-500">Five logos scroll across the page in a seamless marquee (pausing on hover), each in the same size box. Replace any logo with your own upload (transparent PNG or SVG, about 720 × 224 pixels, 5 MB or smaller) or reset it to the shipped logo; replacements are saved immediately and shown in both themes.</p>';
      for (var i = 0; i < 5; i++)
        logos += imageBlock("logo-" + i, "Slider logo " + (i + 1),
          "logos.items." + i + ".alt",
          "Logo " + (i + 1) + " of 5 in the marquee.", true);
      html += card("logos", "Press Logo Slider", logos, true);
      SECTIONS.forEach(function (pair) {
        var key = pair[0];
        html += card(key, pair[1],
          headingFields(key) +
          area(key + ".body", "Body text", 5, "Plain text. Leave a blank line between paragraphs.") +
          bullets(key) +
          imageBlock(key, pair[1].replace(/ Section$/, "") + " image",
            key + ".imageAlt",
            "Recommended about 1000 × 750 pixels. JPG, PNG, GIF, WebP, AVIF or SVG, 5 MB or smaller."),
          true);
        if (key === "cooperative") {
          var feats = headingFields("features") +
            '<h3 class="mt-4 text-sm font-semibold text-slate-700">Feature items</h3>';
          for (var j = 0; j < 6; j++)
            feats += '<div class="about-grid">' +
              field("features.items." + j + ".title", "Item " + (j + 1) + " title", 120) +
              field("features.items." + j + ".text", "Item " + (j + 1) + " text", 600) +
              "</div>";
          feats += imageBlock("features", "Features image", "features.imageAlt",
            "Recommended about 900 × 900 pixels. JPG, PNG, GIF, WebP, AVIF or SVG, 5 MB or smaller.");
          html += card("features", "Innovative Features Section", feats, true);
        }
      });
      html += card("closing", "Closing Panel & Button",
        headingFields("closing") +
        area("closing.body", "Body text", 5, "Plain text. Leave a blank line between paragraphs.") +
        '<div class="mt-3">' + toggle("closing.ctaEnabled", "Show button") + "</div>" +
        '<div class="about-grid">' +
        field("closing.ctaLabel", "Button label", 80) +
        field("closing.ctaUrl", "Button link", 500,
          "A page on this site (e.g. register.html), a full https:// address, a mailto: address, or an anchor like #signup.") +
        "</div>", true);
      root.innerHTML = html;
      status();
    }

    function collect() {
      var next = clone(draft);
      $$("[data-about-path]", root).forEach(function (el) {
        var path = el.getAttribute("data-about-path");
        setPath(next, path, el.type === "checkbox" ? el.checked : el.value);
      });
      return next;
    }
    function applyData(payload) {
      data = payload;
      draft = clone(payload.content);
      dirty = false;
      render();
    }
    function save(content) {
      return api("PATCH", bp("/api/admin/about-page"), { content: content })
        .then(function (payload) { applyData(payload); return payload; });
    }
    function busy(on) {
      $$("#about-save-btn,#about-save-btn-bottom,#about-reset-btn,#about-reset-btn-bottom")
        .forEach(function (b) { b.disabled = on; });
      $$("[data-about-action]", root).forEach(function (b) {
        if (on) { b.dataset.wasDisabled = b.disabled ? "1" : ""; b.disabled = true; }
        else b.disabled = b.dataset.wasDisabled === "1";
      });
    }
    function doSave() {
      error(""); busy(true);
      return save(collect()).then(function () {
        toast("About page saved — shown to every visitor in both themes");
      }).catch(function (err) {
        error(err.message || "Could not save the About page");
      }).then(function () { busy(false); });
    }
    function doResetAll() {
      if (!window.confirm("Reset the whole About page to the shipped default? Custom text, section toggles, uploaded images, slider logos and video will be removed.")) return;
      error(""); busy(true);
      api("DELETE", bp("/api/admin/about-page")).then(function (payload) {
        applyData(payload);
        toast("About page reset to the shipped default");
      }).catch(function (err) {
        error(err.message || "Could not reset the About page");
      }).then(function () { busy(false); });
    }
    function setSlot(next, slot, url) {
      if (slot === "share") next.meta.shareImage = url;
      else if (slot === "features") next.features.image = url;
      else if (slot === "video") {
        next.intro.videoUpload = url;
        if (!url && next.intro.videoType === "upload")
          next.intro.videoType = next.intro.youtubeUrl ? "youtube" : "theme";
      } else if (slot.indexOf("logo-") === 0)
        next.logos.items[Number(slot.slice(5))].image = url;
      else next[slot].image = url;
    }
    function doUpload(slot) {
      var input = document.getElementById("about-file-" + slot);
      var file = input && input.files && input.files[0];
      if (!file) {
        error(slot === "video" ? "Choose a video file to upload first."
          : "Choose an image file to upload first.");
        if (input) input.focus();
        return;
      }
      error(""); busy(true);
      var next = collect();
      /* Pre-save unsaved edits; an upload-type video with no file yet
         would fail validation, so park it until the upload lands. */
      if (next.intro.videoType === "upload" && !next.intro.videoUpload)
        next.intro.videoType = next.intro.youtubeUrl ? "youtube" : "theme";
      save(next).then(function () {
        var form = new FormData();
        form.append("file", file);
        form.append("slot", slot);
        return fetch(bp("/api/admin/about-page/upload"), {
          method: "POST", credentials: "same-origin", body: form
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (body) {
            if (!res.ok) throw new Error(body.error || "Upload failed (" + res.status + ")");
            return body;
          });
        });
      }).then(function (payload) {
        applyData(payload);
        toast(slot === "video" ? "About video uploaded and applied"
          : slot.indexOf("logo-") === 0 ? "Slider logo replaced and saved"
          : "About image uploaded and applied");
      }).catch(function (err) {
        error(err.message || "Could not upload the file");
        render();
      }).then(function () { busy(false); });
    }
    function doResetImage(slot) {
      error(""); busy(true);
      var next = collect();
      setSlot(next, slot, null);
      save(next).then(function () {
        toast(slot === "video" ? "Uploaded video removed"
          : slot.indexOf("logo-") === 0 ? "Slider logo reset to the shipped logo"
          : "Image reset to the shipped default");
      }).catch(function (err) {
        error(err.message || "Could not reset the image");
      }).then(function () { busy(false); });
    }

    if (!root._aboutBound) {
      root._aboutBound = true;
      root.addEventListener("input", function () {
        if (!dirty) { dirty = true; status(); }
      });
      root.addEventListener("change", function (e) {
        if (e.target && e.target.id === "about-video-type") {
          draft = collect(); render();
        } else if (e.target && e.target.getAttribute("data-about-path") === "intro.youtubeUrl") {
          draft = collect();
          var prev = document.getElementById("about-video-preview");
          if (prev) prev.innerHTML = videoPreview();
        }
      });
      root.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-about-action]") : null;
        if (!btn || btn.disabled) return;
        var action = btn.getAttribute("data-about-action");
        if (action === "upload") doUpload(btn.getAttribute("data-slot"));
        else if (action === "reset-image") doResetImage(btn.getAttribute("data-slot"));
        else if (action === "reset-section") {
          var key = btn.getAttribute("data-section");
          draft = collect();
          draft[key] = clone(data.defaults[key]);
          dirty = true;
          render();
          toast("Section restored to its shipped default in the form — press Save About Page to apply");
        }
      });
      ["about-save-btn", "about-save-btn-bottom"].forEach(function (id) {
        var b = document.getElementById(id);
        if (b) b.addEventListener("click", doSave);
      });
      ["about-reset-btn", "about-reset-btn-bottom"].forEach(function (id) {
        var b = document.getElementById(id);
        if (b) b.addEventListener("click", doResetAll);
      });
    }
    return api("GET", bp("/api/admin/about-page")).then(applyData);
  }

  /* ---------------- Support tickets (SUPPORT section) ---------------- */
  var TICKET_STATUS_LABEL = { OPEN: "Open", IN_PROGRESS: "In Progress", WAITING_ON_REQUESTER: "Waiting on Member", RESOLVED: "Resolved", CLOSED: "Closed" };
  var TICKET_PRIORITY_LABEL = { LOW: "Low", NORMAL: "Normal", HIGH: "High", URGENT: "Urgent" };
  var TICKET_SOURCE_LABEL = { "support-page": "Support page form", "report-abuse": "Report Abuse", "account-deactivation": "Account deactivation / deletion", admin: "Admin panel", "contact-form": "Contact form", newsletter: "Newsletter signup", other: "Other" };
  function ticketPill(text, kind) {
    var cls = {
      OPEN: "bg-amber-100 text-amber-700", IN_PROGRESS: "bg-sky-100 text-sky-700",
      WAITING_ON_REQUESTER: "bg-violet-100 text-violet-700",
      RESOLVED: "bg-emerald-100 text-emerald-700", CLOSED: "bg-slate-200 text-slate-600",
      URGENT: "bg-red-100 text-red-700", HIGH: "bg-orange-100 text-orange-700",
      NORMAL: "bg-slate-100 text-slate-600", LOW: "bg-slate-100 text-slate-500"
    }[kind] || "bg-slate-100 text-slate-600";
    return '<span class="th-ticket-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ' + cls + '">' + esc(text) + "</span>";
  }
  function ticketError(id, msg) {
    var el = document.getElementById(id);
    if (!el) { if (msg) toast(msg); return; }
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  }
  function fillSelect(el, options, value) {
    if (!el) return;
    el.innerHTML = options.map(function (o) {
      return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + "</option>";
    }).join("");
    if (value !== undefined && value !== null) el.value = String(value);
  }
  function assigneeOptions(assignees, first) {
    return [first || ["", "Unassigned"]].concat((assignees || []).map(function (a) {
      return [String(a.id), a.name + " (" + roleLabel(a.role) + ")"];
    }));
  }

  function loadCreateTicket() {
    var form = document.getElementById("ticket-create-form");
    if (!form) return Promise.resolve();
    return api("GET", bp("/api/admin/tickets")).then(function (data) {
      fillSelect(document.getElementById("ticket-department"),
        (data.departments || []).map(function (d) { return [d, d]; }),
        data.settings && data.settings.defaultDepartment);
      fillSelect(document.getElementById("ticket-category"),
        (data.categories || []).map(function (c) { return [c, c]; }));
      fillSelect(document.getElementById("ticket-assignee"),
        assigneeOptions(data.assignees), "");
      var pri = document.getElementById("ticket-priority");
      if (pri && data.settings) pri.value = data.settings.defaultPriority || "NORMAL";
      var st = document.getElementById("ticket-status");
      if (st && data.settings) st.value = data.settings.defaultStatus || "OPEN";
      if (data.settings && data.settings.enabled === false) {
        ticketError("ticket-create-error",
          "The ticket system is switched off in Ticket System Settings, so new tickets cannot be created.");
      }
    }).catch(function (err) {
      ticketError("ticket-create-error", err.message || "Could not load ticket options");
    }).then(function () {
      if (form._ticketBound) return;
      form._ticketBound = true;
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        ticketError("ticket-create-error", "");
        ticketError("ticket-create-success", "");
        var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; };
        var btn = document.getElementById("ticket-create-submit");
        if (btn) btn.disabled = true;
        api("POST", bp("/api/admin/tickets"), {
          requesterName: val("ticket-requester-name"),
          requesterEmail: val("ticket-requester-email"),
          requesterPhone: val("ticket-requester-phone"),
          subject: val("ticket-subject"),
          department: val("ticket-department"),
          category: val("ticket-category"),
          priority: val("ticket-priority"),
          status: val("ticket-status"),
          assigneeId: val("ticket-assignee") || null,
          description: val("ticket-description"),
          internalNote: val("ticket-internal-note")
        }).then(function (data) {
          var problems = (data.email && data.email.problems) || [];
          var msg = "Ticket " + data.reference + " created." +
            (data.email && data.email.requesterSent ? " Confirmation emailed to the member." : "") +
            (data.email && data.email.adminSent ? " Admin notification emailed to " + data.email.adminEmail + "." : "") +
            (problems.length ? " Email problem: " + problems.join(" ") : "");
          ticketError("ticket-create-success", msg);
          toast("Ticket " + data.reference + " created");
          form.reset();
        }).catch(function (err) {
          ticketError("ticket-create-error", err.message || "Could not create the ticket");
        }).then(function () { if (btn) btn.disabled = false; });
      });
    });
  }

  var ticketListState = { tickets: [], assignees: [], departments: [], openId: null, timer: null,
    page: 1, pageSize: 10, pagination: null };
  try {
    var savedPageSize = Number(localStorage.getItem("townhall.ticketPageSize"));
    if ([5, 10, 20, 50].indexOf(savedPageSize) !== -1) ticketListState.pageSize = savedPageSize;
  } catch (e) { /* default 10 */ }
  function ticketQuery() {
    var val = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
    var params = new URLSearchParams();
    if (val("ticket-search").trim()) params.set("q", val("ticket-search").trim());
    [["ticket-filter-status", "status"], ["ticket-filter-priority", "priority"],
     ["ticket-filter-department", "department"], ["ticket-filter-source", "source"],
     ["ticket-filter-assignee", "assignee"], ["ticket-sort", "sort"]].forEach(function (pair) {
      var v = val(pair[0]);
      if (v && v !== "all") params.set(pair[1], v);
    });
    params.set("page", String(ticketListState.page));
    params.set("pageSize", String(ticketListState.pageSize));
    return bp("/api/admin/tickets") + "?" + params.toString();
  }
  function renderTicketRows() {
    var tbody = document.getElementById("ticket-rows");
    if (!tbody) return;
    var tickets = ticketListState.tickets;
    tbody.innerHTML = tickets.map(function (t) {
      var overdue = t.sla && (t.sla.firstResponseOverdue || t.sla.resolutionOverdue);
      return '<tr class="hover:bg-slate-50' + (ticketListState.openId === t.id ? " bg-brand/5" : "") + '">' +
        '<td data-label="Ticket"><div class="th-ticket-cell"><span class="block font-medium"><a href="?ticket=' + t.id + '" data-ticket-open="' + t.id + '" class="th-ticket-title-link" aria-label="Open ticket ' + esc(t.reference) + ": " + esc(t.subject) + '">' + esc(t.subject) + "</a></span>" +
          '<span class="mt-0.5 block text-xs"><a href="?ticket=' + t.id + '" data-ticket-open="' + t.id + '" class="th-ticket-ref-link" aria-label="Open ticket ' + esc(t.reference) + '">' + esc(t.reference) + "</a>" +
          (overdue ? ' <span class="th-ticket-badge ml-1 inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700" title="Past its response-time target">Overdue</span>' : "") + "</span>" +
          (t.messageCount ? '<span class="th-ticket-sub">' + t.messageCount + " message" + (t.messageCount === 1 ? "" : "s") + "</span>" : "") + "</div></td>" +
        '<td data-label="Member"><div class="th-ticket-cell"><span class="block text-slate-800">' + esc(t.requesterName) + '</span><span class="th-ticket-sub">' + esc(t.requesterEmail) + "</span></div></td>" +
        '<td data-label="Department"><div class="th-ticket-cell"><span class="block text-slate-600">' + esc(t.department) + '</span>' +
          '<span class="th-ticket-sub">' + esc(t.category) + "</span>" +
          '<span class="th-ticket-sub">Source: ' + esc(TICKET_SOURCE_LABEL[t.source] || t.source) + "</span></div></td>" +
        '<td data-label="Status / Priority"><div class="th-ticket-cell th-ticket-badges">' +
          ticketPill(TICKET_STATUS_LABEL[t.status] || t.status, t.status) +
          ticketPill(TICKET_PRIORITY_LABEL[t.priority] || t.priority, t.priority) + "</div></td>" +
        '<td data-label="Assignee"><div class="th-ticket-cell"><span class="block text-slate-600">' + esc(t.assignee ? t.assignee.name : "Unassigned") + '</span>' +
          '<span class="th-ticket-sub">Created ' + esc(fmtDateTime(t.createdAt)) + "</span>" +
          /* Assign / Change Assignment (Brian 2026-12-19): compact
             action in the Assignee cell — no Actions column. */
          '<button type="button" class="th-ticket-assign-btn" data-ticket-assign="' + t.id +
          '" aria-label="' + (t.assignee ? "Change assignment of ticket " : "Assign ticket ") +
          esc(t.reference) + '">' +
          (t.assignee ? "Change Assignment" : "Assign") +
          "</button></div></td></tr>";
    }).join("");
    var empty = document.getElementById("ticket-empty");
    if (empty) empty.classList.toggle("hidden", tickets.length > 0);
    var pg = ticketListState.pagination || { page: 1, pages: 1, total: tickets.length, from: tickets.length ? 1 : 0, to: tickets.length };
    var status = document.getElementById("ticket-list-status");
    if (status) status.textContent = pg.total + " ticket" + (pg.total === 1 ? "" : "s") + " match · updated " + new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
    var info = document.getElementById("ticket-page-info");
    if (info) info.textContent = pg.total === 0 ? "No tickets" :
      "Showing " + pg.from + "–" + pg.to + " of " + pg.total;
    var prev = document.getElementById("ticket-page-prev");
    var next = document.getElementById("ticket-page-next");
    if (prev) prev.disabled = pg.page <= 1;
    if (next) next.disabled = pg.page >= pg.pages;
    var numbers = document.getElementById("ticket-page-numbers");
    if (numbers) {
      var pageList = [];
      for (var i = 1; i <= pg.pages; i++) {
        if (i === 1 || i === pg.pages || Math.abs(i - pg.page) <= 2) pageList.push(i);
        else if (pageList[pageList.length - 1] !== "…") pageList.push("…");
      }
      numbers.innerHTML = pageList.map(function (n) {
        if (n === "…") return '<span class="text-sm text-slate-500" aria-hidden="true">…</span>';
        var active = n === pg.page;
        /* Same button padding as the generic admin pagination
           (BTN_PLAIN/BTN_BRAND, Brian 2026-12-19). */
        return '<button type="button" data-ticket-page="' + n + '"' +
          (active ? ' aria-current="page"' : "") +
          ' aria-label="Page ' + n + '"' +
          ' class="' + (active ? BTN_BRAND : BTN_PLAIN) + '">' + n + "</button>";
      }).join("");
    }
    var sizeSel = document.getElementById("ticket-page-size");
    if (sizeSel && sizeSel.value !== String(ticketListState.pageSize)) {
      sizeSel.value = String(ticketListState.pageSize);
    }
  }
  function refreshTicketList() {
    return api("GET", ticketQuery()).then(function (data) {
      ticketListState.tickets = data.tickets || [];
      ticketListState.pagination = data.pagination || null;
      if (data.pagination) {
        ticketListState.page = data.pagination.page;
        ticketListState.pageSize = data.pagination.pageSize;
      }
      ticketListState.assignees = data.assignees || ticketListState.assignees;
      ticketListState.departments = data.departments || ticketListState.departments;
      var stats = data.stats || {};
      var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = fmtNum(v || 0); };
      set("ticket-stat-active", stats.active);
      set("ticket-stat-open", stats.open);
      set("ticket-stat-progress", stats.inProgress);
      set("ticket-stat-waiting", stats.waiting);
      set("ticket-stat-done", (stats.resolved || 0) + (stats.closed || 0));
      var total = document.getElementById("ticket-stat-total");
      if (total) total.textContent = fmtNum(stats.total || 0) + " tickets in total";
      var deptSel = document.getElementById("ticket-filter-department");
      if (deptSel && deptSel.options.length <= 1) {
        fillSelect(deptSel, [["all", "All departments"]].concat(
          ticketListState.departments.map(function (d) { return [d, d]; })), deptSel.value || "all");
      }
      var asgSel = document.getElementById("ticket-filter-assignee");
      if (asgSel && asgSel.options.length <= 2) {
        fillSelect(asgSel, [["all", "Anyone"], ["unassigned", "Unassigned"]].concat(
          ticketListState.assignees.map(function (a) { return [String(a.id), a.name]; })), asgSel.value || "all");
      }
      renderTicketRows();
      ticketError("ticket-list-error", "");
      return data;
    }).catch(function (err) {
      ticketError("ticket-list-error", err.message || "Could not load tickets");
      throw err;
    });
  }
  /* Reply avatar (Brian 2026-12-19): profile picture to the left of
     the author's name on member + admin replies and internal
     notes. The API sends authorAvatar (the author's saved profile
     photo, validated server-side) or null; null and any failed load
     fall back to the faded default — never a broken image. */
  function ticketReplyHead(m, meta, metaCls) {
    var name = m.authorName || "Admin";
    var src = (m.authorAvatar && !/avatar-default\.svg/.test(m.authorAvatar))
      ? bp(m.authorAvatar) : bp("/images/avatar-default.svg");
    /* Employee label (Brian 2026-12-19): under the name on
       admin/staff replies only. PUBLIC_REPLY and INTERNAL_NOTE are
       both authored by staff, so both carry it; REQUESTER_MESSAGE
       and SYSTEM never do. */
    var employee = (m.kind === "PUBLIC_REPLY" || m.kind === "INTERNAL_NOTE")
      ? '<span class="th-ticket-employee-label">Employee</span>' : "";
    return '<div class="th-ticket-reply-head">' +
      '<img class="th-ticket-reply-avatar" src="' + esc(src) +
      '" alt="" width="36" height="36" onerror="this.onerror=null;this.src=\'' +
      esc(bp("/images/avatar-default.svg")) + '\'">' +
      '<div class="th-ticket-reply-who"><p class="th-ticket-reply-name">' +
      esc(name) + "</p>" + employee +
      '<p class="' + metaCls + '">' + meta + '</p></div></div>';
  }
  function renderTicketDetail(t) {
    ticketListState.openId = t.id;
    var panel = document.getElementById("ticket-detail");
    if (!panel) return;
    panel.classList.remove("hidden");
    document.getElementById("ticket-detail-title").textContent = t.reference + " — " + t.subject;
    document.getElementById("ticket-detail-meta").textContent =
      (TICKET_STATUS_LABEL[t.status] || t.status) + " · " + (TICKET_PRIORITY_LABEL[t.priority] || t.priority) +
      " priority · " + t.department + " · " + t.category + " · from " +
      (TICKET_SOURCE_LABEL[t.source] || t.source) + " · created " + fmtDateTime(t.createdAt) +
      " · Assigned to: " + (t.assignee ? t.assignee.name : "Unassigned") +
      (t.sla ? " · first response due " + fmtDateTime(t.sla.firstResponseDueAt) +
        ", resolution due " + fmtDateTime(t.sla.resolutionDueAt) : "");
    var formLines = "";
    if (t.formData && typeof t.formData === "object") {
      formLines = Object.keys(t.formData).map(function (k) {
        return '<p class="text-sm"><span class="font-semibold text-slate-700">' + esc(k) + ":</span> " + esc(t.formData[k]) + "</p>";
      }).join("");
    }
    document.getElementById("ticket-detail-body").innerHTML =
      '<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">' +
      '<div class="rounded-lg border border-slate-200 bg-slate-50 p-4"><h3 class="text-sm font-semibold text-slate-700">Member</h3>' +
      '<p class="mt-2 text-sm text-slate-800">' + esc(t.requesterName) + "</p>" +
      '<p class="text-sm text-slate-600"><a class="font-semibold text-brand hover:text-brand-dark" href="mailto:' + esc(t.requesterEmail) + '">' + esc(t.requesterEmail) + "</a></p>" +
      (t.requesterPhone ? '<p class="text-sm text-slate-600">' + esc(t.requesterPhone) + "</p>" : "") +
      (t.pageUrl ? '<p class="mt-1 break-all text-xs text-slate-500">Page: ' + esc(t.pageUrl) + "</p>" : "") + formLines + "</div>" +
      '<div class="rounded-lg border border-slate-200 bg-slate-50 p-4"><h3 class="text-sm font-semibold text-slate-700">Original Message</h3>' +
      '<p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">' + esc(t.description) + "</p></div></div>";
    /* No Edit Ticket section on List Tickets (Brian 2026-12-19):
       the detail panel shows the ticket, internal notes and the
       conversation/reply only. */
    /* Internal notes render in their own prominent staff-only panel
       in the ticket detail (Brian 2026-12-19) — no reply-type toggle.
       The Conversation below shows public messages only. */
    var notesBox = document.getElementById("ticket-internal-notes");
    if (notesBox) {
      notesBox.innerHTML = (t.messages || []).filter(function (m) {
        return m.kind === "INTERNAL_NOTE";
      }).map(function (m) {
        return '<div class="th-internal-note-item">' +
          ticketReplyHead(m, "Internal note · " + esc(fmtDateTime(m.createdAt)),
            "th-internal-note-meta") +
          '<p class="th-internal-note-body">' + esc(m.body) + "</p></div>";
      }).join("") || '<p class="th-internal-notes-empty">No internal notes yet. Add the first one below.</p>';
    }
    var kindLabel = { REQUESTER_MESSAGE: "Member", PUBLIC_REPLY: "Public reply", SYSTEM: "System" };
    document.getElementById("ticket-messages").innerHTML = (t.messages || []).filter(function (m) {
      return m.kind !== "INTERNAL_NOTE";
    }).map(function (m) {
      return '<div class="rounded-lg border p-4 ' + (m.kind === "SYSTEM" ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white") + '">' +
        ticketReplyHead(m, esc(kindLabel[m.kind] || m.kind) + " · " +
          esc(fmtDateTime(m.createdAt)) +
          (m.kind === "PUBLIC_REPLY" ? (m.emailedToRequester ? " · emailed to member" : " · not emailed") : ""),
          "th-ticket-reply-meta") +
        '<p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">' + esc(m.body) + "</p></div>";
    }).join("") || '<p class="text-sm text-slate-500">No public messages yet.</p>';
    renderTicketRows();
  }
  /* Add-note toggle (Brian 2026-12-19): the internal-note textarea
     is hidden by default behind "Add Internal Ticket Note"; the
     revealed form's Add/Cancel hide it again. Existing notes stay
     visible in the panel either way. Plain textarea (no editor),
     so nothing is created/destroyed while typing. */
  function setInternalNoteForm(open) {
    var form = document.getElementById("ticket-internal-note-form");
    var toggle = document.getElementById("ticket-internal-note-toggle");
    if (form) form.classList.toggle("hidden", !open);
    if (toggle) {
      toggle.classList.toggle("hidden", !!open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (open) {
      var body = document.getElementById("ticket-internal-note-body");
      if (body) body.focus();
    }
  }
  function openTicket(id, scroll) {
    if (ticketListState.openId !== id) {
      ["ticket-internal-note-body", "ticket-reply-body"].forEach(function (elId) {
        var el = document.getElementById(elId);
        if (el) el.value = "";
      });
      setInternalNoteForm(false);
    }
    return api("GET", bp("/api/admin/tickets/" + id)).then(function (data) {
      if (data.assignees) ticketListState.assignees = data.assignees;
      if (data.departments) ticketListState.departments = data.departments;
      renderTicketDetail(data.ticket);
      ticketError("ticket-detail-error", "");
      if (scroll !== false) {
        var panel = document.getElementById("ticket-detail");
        if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return data.ticket;
    }).catch(function (err) {
      ticketError("ticket-list-error", err.message || "Could not open that ticket");
      throw err;
    });
  }
  /* Assign / Change Assignment picker (Brian 2026-12-19): the
     button in each row's Assignee cell opens a modal listing the
     real staff admins (active ADMIN/BOARD/MODERATOR accounts from
     the API) plus Unassigned. Saving PATCHes assigneeId (the API
     re-validates role/status, audits, records a system message
     and emails the new assignee per Ticket System Settings), then
     the list — search, filters and page preserved — and any open
     detail update in place. No Actions column. */
  var ticketAssignState = { id: null, opener: null, saving: false };
  var TICKET_ROLE_LABEL = { ADMIN: "Admin", BOARD: "Board Member",
    MODERATOR: "Moderator" };
  function closeAssignPicker() {
    var modal = document.getElementById("ticket-assign-modal");
    if (modal) modal.hidden = true;
    ticketAssignState.id = null;
    var opener = ticketAssignState.opener;
    ticketAssignState.opener = null;
    if (opener && document.contains(opener)) opener.focus();
  }
  function openAssignPicker(id) {
    var t = ticketListState.tickets.filter(function (row) {
      return String(row.id) === String(id);
    })[0];
    if (!t) return;
    ticketAssignState.id = t.id;
    ticketAssignState.opener =
      document.querySelector('[data-ticket-assign="' + t.id + '"]');
    var currentId = t.assignee ? String(t.assignee.id) : "";
    document.getElementById("ticket-assign-title").textContent =
      t.assignee ? "Change Assignment" : "Assign Ticket";
    document.getElementById("ticket-assign-sub").textContent =
      t.reference + " — " + t.subject + " · currently assigned to " +
      (t.assignee ? t.assignee.name : "Unassigned") +
      ". Choose an admin, then Save Assignment.";
    var err = document.getElementById("ticket-assign-error");
    err.hidden = true; err.textContent = "";
    var options = [{ id: "", name: "Unassigned",
      meta: "No admin assigned" }].concat(
      ticketListState.assignees.map(function (a) {
        return { id: String(a.id), name: a.name,
          meta: (TICKET_ROLE_LABEL[a.role] || a.role || "Admin") +
            (a.email ? " · " + a.email : "") };
      }));
    document.getElementById("ticket-assign-options").innerHTML =
      options.map(function (a) {
        return '<label class="th-ticket-assign-option">' +
          '<input type="radio" name="ticket-assign-admin" value="' +
          esc(a.id) + '"' + (a.id === currentId ? " checked" : "") + ">" +
          '<span><span class="th-ticket-assign-option-name">' +
          esc(a.name) + '</span>' +
          '<span class="th-ticket-assign-option-meta">' + esc(a.meta) +
          "</span></span></label>";
      }).join("");
    document.getElementById("ticket-assign-modal").hidden = false;
    var checked = document.querySelector(
      '#ticket-assign-options input[name="ticket-assign-admin"]:checked') ||
      document.querySelector(
        '#ticket-assign-options input[name="ticket-assign-admin"]');
    if (checked) checked.focus();
  }
  function saveAssignPicker() {
    if (ticketAssignState.saving || !ticketAssignState.id) return;
    var chosen = document.querySelector(
      '#ticket-assign-options input[name="ticket-assign-admin"]:checked');
    var err = document.getElementById("ticket-assign-error");
    if (!chosen) {
      err.textContent = "Choose an admin (or Unassigned) first.";
      err.hidden = false;
      return;
    }
    var id = ticketAssignState.id;
    var saveBtn = document.getElementById("ticket-assign-save");
    ticketAssignState.saving = true;
    if (saveBtn) saveBtn.disabled = true;
    api("PATCH", bp("/api/admin/tickets/" + id), {
      assigneeId: chosen.value ? Number(chosen.value) : null
    }).then(function (data) {
      ticketAssignState.saving = false;
      if (saveBtn) saveBtn.disabled = false;
      var updated = data.ticket || {};
      closeAssignPicker();
      /* Refresh with the current search/filters/page, then update
         the open detail from the saved ticket if it is this one. */
      return refreshTicketList().then(function () {
        if (ticketListState.openId === id && updated.id) {
          renderTicketDetail(updated);
        }
        var btn = document.querySelector(
          '[data-ticket-assign="' + id + '"]');
        if (btn) btn.focus();
        var name = updated.assignee ? updated.assignee.name : "Unassigned";
        if (name === "Unassigned") {
          toast((updated.reference || "Ticket") + " unassigned");
        } else if (data.assignmentEmail && data.assignmentEmail.sent) {
          toast((updated.reference || "Ticket") + " assigned to " + name +
            " — assignment email sent to them");
        } else {
          toast((updated.reference || "Ticket") + " assigned to " + name +
            ". " + (((data.assignmentEmail || {}).problems || []).join(" ") ||
              "The assignee was not emailed."));
        }
      });
    }).catch(function (e) {
      ticketAssignState.saving = false;
      if (saveBtn) saveBtn.disabled = false;
      err.textContent = e.message || "Could not save that assignment";
      err.hidden = false;
    });
  }
  function loadTickets() {
    var tbody = document.getElementById("ticket-rows");
    if (!tbody) return Promise.resolve();
    if (!tbody._ticketBound) {
      tbody._ticketBound = true;
      /* Overview ticket cards link here pre-filtered
         (tickets.html?status=ACTIVE / ?status=AWAITING_RESPONSE);
         honour any status the filter dropdown actually offers. */
      var wantedStatus = new URLSearchParams(location.search)
        .get("status");
      var statusSel = document.getElementById("ticket-filter-status");
      if (wantedStatus && statusSel &&
          Array.prototype.some.call(statusSel.options, function (opt) {
            return opt.value === wantedStatus;
          })) statusSel.value = wantedStatus;
      var debounce = null;
      ["ticket-search", "ticket-filter-status", "ticket-filter-priority",
       "ticket-filter-department", "ticket-filter-source",
       "ticket-filter-assignee", "ticket-sort"].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener(el.tagName === "SELECT" ? "change" : "input", function () {
          ticketListState.page = 1;
          clearTimeout(debounce);
          debounce = setTimeout(function () { refreshTicketList().catch(function () {}); }, 250);
        });
      });
      var clearSearch = document.getElementById("ticket-search-clear");
      if (clearSearch) clearSearch.addEventListener("click", function () {
        var search = document.getElementById("ticket-search");
        if (search) { search.value = ""; search.focus(); }
        ticketListState.page = 1;
        refreshTicketList().catch(function () {});
      });
      var pageSizeSel = document.getElementById("ticket-page-size");
      if (pageSizeSel) {
        pageSizeSel.value = String(ticketListState.pageSize);
        pageSizeSel.addEventListener("change", function () {
          var size = Number(pageSizeSel.value);
          ticketListState.pageSize = [5, 10, 20, 50].indexOf(size) !== -1 ? size : 10;
          ticketListState.page = 1;
          try { localStorage.setItem("townhall.ticketPageSize", String(ticketListState.pageSize)); }
          catch (e) { /* ignore */ }
          refreshTicketList().catch(function () {});
        });
      }
      var prevBtn = document.getElementById("ticket-page-prev");
      if (prevBtn) prevBtn.addEventListener("click", function () {
        if (ticketListState.page > 1) {
          ticketListState.page -= 1;
          refreshTicketList().catch(function () {});
        }
      });
      var nextBtn = document.getElementById("ticket-page-next");
      if (nextBtn) nextBtn.addEventListener("click", function () {
        var pages = ticketListState.pagination ? ticketListState.pagination.pages : 1;
        if (ticketListState.page < pages) {
          ticketListState.page += 1;
          refreshTicketList().catch(function () {});
        }
      });
      var numbersEl = document.getElementById("ticket-page-numbers");
      if (numbersEl) numbersEl.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-ticket-page]") : null;
        if (!btn) return;
        ticketListState.page = Number(btn.getAttribute("data-ticket-page")) || 1;
        refreshTicketList().catch(function () {});
      });
      var refresh = document.getElementById("ticket-refresh");
      if (refresh) refresh.addEventListener("click", function () {
        refreshTicketList().then(function () { toast("Ticket list refreshed"); }).catch(function () {});
      });
      var assignCancel = document.getElementById("ticket-assign-cancel");
      if (assignCancel) assignCancel.addEventListener("click", closeAssignPicker);
      var assignSave = document.getElementById("ticket-assign-save");
      if (assignSave) assignSave.addEventListener("click", saveAssignPicker);
      var assignModal = document.getElementById("ticket-assign-modal");
      if (assignModal) assignModal.addEventListener("click", function (e) {
        if (e.target === assignModal) closeAssignPicker(); /* backdrop */
      });
      document.addEventListener("keydown", function (e) {
        var modal = document.getElementById("ticket-assign-modal");
        if (e.key === "Escape" && modal && !modal.hidden) closeAssignPicker();
      });
      document.addEventListener("click", function (e) {
        var assignBtn = e.target.closest ? e.target.closest("[data-ticket-assign]") : null;
        if (assignBtn) { openAssignPicker(assignBtn.getAttribute("data-ticket-assign")); return; }
        var open = e.target.closest ? e.target.closest("[data-ticket-open]") : null;
        if (open) { if (open.tagName === "A") e.preventDefault(); openTicket(open.getAttribute("data-ticket-open")).catch(function () {}); return; }
        if (!ticketListState.openId) return;
        var id = ticketListState.openId;
        var val = function (elId) { var el = document.getElementById(elId); return el ? el.value.trim() : ""; };
        if (e.target.closest && e.target.closest("#ticket-detail-close")) {
          ticketListState.openId = null;
          setInternalNoteForm(false);
          document.getElementById("ticket-detail").classList.add("hidden");
          renderTicketRows();
        } else if (e.target.closest && e.target.closest("#ticket-internal-note-toggle")) {
          setInternalNoteForm(true);
        } else if (e.target.closest && e.target.closest("#ticket-internal-note-cancel")) {
          var cancelBody = document.getElementById("ticket-internal-note-body");
          if (cancelBody) cancelBody.value = "";
          setInternalNoteForm(false);
          var toggleBtn = document.getElementById("ticket-internal-note-toggle");
          if (toggleBtn) toggleBtn.focus();
        } else if (e.target.closest && e.target.closest("#ticket-internal-note-add")) {
          var noteBody = val("ticket-internal-note-body");
          if (!noteBody) { ticketError("ticket-detail-error", "Write the internal note first."); return; }
          /* internal:true — the API stores an INTERNAL_NOTE and never
             emails the member (see messages route). */
          api("POST", bp("/api/admin/tickets/" + id + "/messages"), {
            body: noteBody, internal: true
          }).then(function (data) {
            renderTicketDetail(data.ticket);
            var note = document.getElementById("ticket-internal-note-body");
            if (note) note.value = "";
            setInternalNoteForm(false);
            toast("Internal note added — staff only, not emailed");
            return refreshTicketList();
          }).catch(function (err) { ticketError("ticket-detail-error", err.message); });
        } else if (e.target.closest && e.target.closest("#ticket-reply-send")) {
          if (!val("ticket-reply-body")) { ticketError("ticket-detail-error", "Write the reply first."); return; }
          api("POST", bp("/api/admin/tickets/" + id + "/messages"), {
            body: val("ticket-reply-body"), internal: false,
            status: val("ticket-reply-status") || undefined
          }).then(function (data) {
            renderTicketDetail(data.ticket);
            var reply = document.getElementById("ticket-reply-body");
            if (reply) reply.value = "";
            if (data.email && data.email.sent) toast("Reply sent and emailed to the member");
            else toast("Reply saved. " + ((data.email && data.email.problems || []).join(" ") || "The member was not emailed."));
            return refreshTicketList();
          }).catch(function (err) { ticketError("ticket-detail-error", err.message); });
        }
      });
      /* Live update: new website tickets appear without a reload.
         The open detail panel is left alone so typing is never lost. */
      ticketListState.timer = setInterval(function () {
        if (!document.hidden) refreshTicketList().catch(function () {});
      }, 30000);
    }
    return refreshTicketList().then(function () {
      var wanted = new URLSearchParams(location.search).get("ticket");
      if (wanted && /^\d+$/.test(wanted)) return openTicket(wanted, false);
    });
  }

  var TICKET_TEMPLATE_TYPES = ["adminNewTicket", "requesterConfirmation",
    "requesterReply", "statusChange", "adminRequesterReply",
    "adminAssignment"];
  var ticketTemplateEditors = {};
  var ticketSettingsDefaults = null;
  var ticketSettingsLoaded = null;
  function ticketTemplateEditor(type) {
    if (ticketTemplateEditors[type]) return ticketTemplateEditors[type];
    var target = document.getElementById("ts-template-" + type + "-body");
    var field = document.getElementById("ts-template-" + type + "-body-html");
    if (!target || !field || !window.TownHallTinyMceBlogEditor) return null;
    var BH = window.TownHallBlogHtml;
    /* Proven pattern (blog/thread editors): created ONCE for this
       page and never destroyed/rebuilt while typing or on sync —
       sync() only copies sanitized HTML into the hidden field.
       No placeholder (it must never overlay typed text), Escape
       only closes TinyMCE's own menus (onEscape is a no-op here:
       there is no modal to close and the draft must survive), and
       the toolbar scrolls in one row at phone width so it stays
       visible/clickable without eating the edit area. */
    ticketTemplateEditors[type] = window.TownHallTinyMceBlogEditor.create({
      target: target, field: field, baseUrl: "../js/vendor/tinymce",
      height: 300, placeholder: "", /* shared Reply Email Body options */
      sanitize: function (h) { return BH ? BH.sanitize(h) : h; },
      toHtml: function (body) { return BH ? BH.toHtml(body) : (body || ""); },
      textOf: function (h) { return BH ? BH.textOf(h) : h; },
      onEscape: function () { /* menus close themselves; keep draft */ },
      onInput: function () {
        try {
          localStorage.setItem("townhall.ticketTemplateDraft." + type,
            ticketTemplateEditors[type].sync());
        } catch (e) { /* storage unavailable: draft stays in editor */ }
      }
    });
    return ticketTemplateEditors[type];
  }
  var ticketSignatureEditor = null;
  function signatureEditor() {
    if (ticketSignatureEditor) return ticketSignatureEditor;
    var target = document.getElementById("ts-signature-body");
    var field = document.getElementById("ts-signature-body-html");
    if (!target || !field || !window.TownHallTinyMceBlogEditor) return null;
    var BH = window.TownHallBlogHtml;
    /* Same proven pattern as the template editors: created once,
       never destroyed/rebuilt while typing or on sync, no
       placeholder overlay, Escape only closes TinyMCE menus. */
    ticketSignatureEditor = window.TownHallTinyMceBlogEditor.create({
      target: target, field: field, baseUrl: "../js/vendor/tinymce",
      height: 220, placeholder: "", /* shared Reply Email Body options */
      sanitize: function (h) { return BH ? BH.sanitize(h) : h; },
      toHtml: function (body) { return BH ? BH.toHtml(body) : (body || ""); },
      textOf: function (h) { return BH ? BH.textOf(h) : h; },
      onEscape: function () { /* menus close themselves; keep draft */ },
      onInput: function () {
        try {
          localStorage.setItem("townhall.ticketSignatureDraft",
            ticketSignatureEditor.sync());
        } catch (e) { /* ignore */ }
      }
    });
    return ticketSignatureEditor;
  }
  function signatureBody() {
    var ed = signatureEditor();
    if (ed) return ed.sync();
    var target = document.getElementById("ts-signature-body");
    var raw = target ? target.value : "";
    return window.TownHallBlogHtml ? window.TownHallBlogHtml.sanitize(raw) : raw;
  }
  function setSignatureBody(body) {
    var ed = signatureEditor();
    if (ed) { ed.setValue(body || ""); ed.ensure(); return; }
    var target = document.getElementById("ts-signature-body");
    if (target) target.value = body || "";
  }
  function ticketTemplateBody(type) {
    var ed = ticketTemplateEditor(type);
    if (ed) return ed.sync();
    var target = document.getElementById("ts-template-" + type + "-body");
    var raw = target ? target.value : "";
    return window.TownHallBlogHtml
      ? window.TownHallBlogHtml.sanitize(raw) : raw;
  }
  function setTicketTemplateBody(type, body) {
    var ed = ticketTemplateEditor(type);
    if (ed) { ed.setValue(body || ""); ed.ensure(); return; }
    var target = document.getElementById("ts-template-" + type + "-body");
    if (target) target.value = body || "";
  }
  function clearTicketTemplateDrafts() {
    TICKET_TEMPLATE_TYPES.forEach(function (type) {
      try { localStorage.removeItem("townhall.ticketTemplateDraft." + type); }
      catch (e) { /* ignore */ }
    });
    try { localStorage.removeItem("townhall.ticketSignatureDraft"); }
    catch (e) { /* ignore */ }
    var note = document.getElementById("ts-draft-note");
    if (note) note.classList.add("hidden");
  }

  function loadTicketSettings() {
    var form = document.getElementById("ticket-settings-form");
    if (!form) return Promise.resolve();
    function apply(data, keepDrafts) {
      var s = data.settings || {};
      ticketSettingsLoaded = s;
      if (data.defaults) ticketSettingsDefaults = data.defaults;
      var setVal = function (id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? "" : String(v); };
      setVal("ts-admin-email", s.adminNotificationEmail);
      setVal("ts-from-email", s.fromEmail || "");
      setVal("ts-from-name", s.fromName || "");
      setVal("ts-departments", (s.departments || []).join("\n"));
      fillSelect(document.getElementById("ts-default-department"),
        (s.departments || []).map(function (d) { return [d, d]; }), s.defaultDepartment);
      setVal("ts-default-priority", s.defaultPriority);
      setVal("ts-default-status", s.defaultStatus);
      setVal("ts-reference-prefix", s.referencePrefix);
      setVal("ts-sla-first", s.slaFirstResponseHours);
      setVal("ts-sla-resolution", s.slaResolutionHours);
      $$("[data-ticket-switch]").forEach(function (btn) {
        setToggle(btn, !!s[btn.getAttribute("data-ticket-switch")]);
      });
      var restoredDraft = false;
      TICKET_TEMPLATE_TYPES.forEach(function (type) {
        var t = (s.emailTemplates || {})[type] || {};
        setVal("ts-template-" + type + "-subject", t.subject || "");
        var sw = document.querySelector('[data-template-switch="' + type + '"]');
        if (sw) setToggle(sw, t.enabled !== false);
        var esw = document.querySelector('[data-email-switch="' + type + '"]');
        if (esw) setToggle(esw, t.enabled !== false);
        var body = t.body || "";
        if (keepDrafts) {
          try {
            var draft = localStorage.getItem("townhall.ticketTemplateDraft." + type);
            if (draft && draft !== body) { body = draft; restoredDraft = true; }
          } catch (e) { /* ignore */ }
        }
        setTicketTemplateBody(type, body);
      });
      var logoMode = s.emailLogoMode === "custom" && s.emailLogoUrl
        ? "custom" : "default";
      var radioDefault = document.getElementById("ts-logo-default");
      var radioCustom = document.getElementById("ts-logo-custom");
      if (radioDefault) radioDefault.checked = logoMode === "default";
      if (radioCustom) radioCustom.checked = logoMode === "custom";
      var logoPanel = document.getElementById("ts-logo-custom-panel");
      if (logoPanel) logoPanel.classList.toggle("hidden", logoMode !== "custom");
      var logoPreview = document.getElementById("ts-logo-preview");
      var logoNone = document.getElementById("ts-logo-none");
      if (logoPreview) {
        if (s.emailLogoUrl) {
          logoPreview.src = bp(s.emailLogoUrl);
          logoPreview.classList.remove("hidden");
        } else logoPreview.classList.add("hidden");
      }
      if (logoNone) logoNone.classList.toggle("hidden", !!s.emailLogoUrl);
      var signature = s.signature || "";
      if (keepDrafts) {
        try {
          var sigDraft = localStorage.getItem("townhall.ticketSignatureDraft");
          if (sigDraft && sigDraft !== signature) {
            signature = sigDraft; restoredDraft = true;
          }
        } catch (e) { /* ignore */ }
      }
      setSignatureBody(signature);
      var note = document.getElementById("ts-draft-note");
      if (note && restoredDraft) {
        note.textContent = "An unsaved email-template draft was restored. Press Save Ticket Settings to keep it, or Reset to discard it.";
        note.classList.remove("hidden");
      }
      var eff = document.getElementById("ts-from-effective");
      if (eff) {
        if (data.ticketFrom && data.ticketFrom.configured) {
          eff.textContent = "Ticket emails currently go out from " +
            data.ticketFrom.name + " <" + data.ticketFrom.email + ">" +
            (data.ticketFrom.isOverride
              ? " (the Ticket System Settings From address above, overriding the system email for ticket mail only)."
              : data.ticketFrom.source === "admin-fallback"
                ? " (the administrator email fallback — no system email is saved in Admin > Notifications yet; save an address above to override it for ticket mail only)."
                : " (the system email from Admin > Notifications, because the From address above is blank or invalid — save an address above to override it for ticket mail only).");
        } else {
          eff.textContent = "No system email or administrator email is available yet — ticket email cannot be sent until you set the system email in Admin > Notifications.";
        }
      }
      updateFromWarning();
      if (data.adminEmailIsFallback) {
        ticketError("ticket-settings-success",
          "The admin notification email is prefilled from the earliest admin account. Press Save Ticket Settings to store it, or change it first.");
      }
    }
    function updateFromWarning() {
      var warn = document.getElementById("ts-from-warning");
      var input = document.getElementById("ts-from-email");
      if (!warn || !input) return;
      var email = input.value.trim().toLowerCase();
      var host = (window.location.hostname || "").toLowerCase().replace(/^www\./, "");
      var domain = email.split("@").pop() || "";
      var registrable = function (h) {
        var parts = h.split(".").filter(Boolean);
        return parts.length <= 2 ? h : parts.slice(-2).join(".");
      };
      var show = !!email && !!host && host !== "localhost" &&
        !/^\d+\.\d+\.\d+\.\d+$/.test(host) &&
        registrable(domain) !== registrable(host);
      warn.textContent = show
        ? "This From address is not on this website's domain (" + host + "). " +
          "Unless that domain's SPF, DKIM and DMARC records authorise this server, " +
          "ticket emails are likely to be rejected or filed as spam."
        : "";
      warn.classList.toggle("hidden", !show);
    }
    function collectSettings() {
      var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; };
      var settings = {
        adminNotificationEmail: val("ts-admin-email"),
        fromEmail: val("ts-from-email"),
        fromName: val("ts-from-name"),
        emailLogoMode: (document.getElementById("ts-logo-custom") || {}).checked
          ? "custom" : "default",
        emailLogoUrl: ticketSettingsLoaded
          ? (ticketSettingsLoaded.emailLogoUrl || "") : "",
        signature: signatureBody(),
        departments: val("ts-departments").split("\n").map(function (d) { return d.trim(); }).filter(Boolean),
        defaultDepartment: val("ts-default-department"),
        defaultPriority: val("ts-default-priority"),
        defaultStatus: val("ts-default-status"),
        referencePrefix: val("ts-reference-prefix"),
        slaFirstResponseHours: Number(val("ts-sla-first")),
        slaResolutionHours: Number(val("ts-sla-resolution")),
        emailTemplates: {}
      };
      $$("[data-ticket-switch]").forEach(function (btn) {
        settings[btn.getAttribute("data-ticket-switch")] = toggleOn(btn);
      });
      TICKET_TEMPLATE_TYPES.forEach(function (type) {
        var sw = document.querySelector('[data-template-switch="' + type + '"]');
        settings.emailTemplates[type] = {
          enabled: sw ? toggleOn(sw) : true,
          subject: val("ts-template-" + type + "-subject"),
          body: ticketTemplateBody(type)
        };
      });
      return settings;
    }
    function previewTemplate(type) {
      var panel = document.getElementById("ts-template-" + type + "-preview");
      if (!panel) return;
      var subjectEl = document.getElementById("ts-template-" + type + "-subject");
      var vars = {
        ticket_reference: "TH-0001", reference: "TH-0001",
        requester_name: "Emily Chen", name: "Emily Chen",
        requester_email: "emily@example.com", email: "emily@example.com",
        subject: "Cannot sign in after changing my password",
        form_name: "Support page form",
        form_data: "Reference: TH-0001\nName: Emily Chen\nEmail: emily@example.com\nSubject: Cannot sign in after changing my password\nDepartment: Account Help\nCategory: Account Help\nPriority: High\nStatus: Open\nSource: support-page\n\nMessage:\nI changed my password and now cannot sign in.",
        status: "In Progress", new_status: "In Progress",
        previous_status: "Open", priority: "High",
        ticket_url: window.location.origin + bp("/admin/tickets.html?ticket=1"),
        site_name: "TownHall", department: "Account Help",
        category: "Account Help", source: "support-page",
        message: "Thanks for your message — we have reset your sign-in and you can log in now.",
        reply: "Thanks for your message — we have reset your sign-in and you can log in now."
      };
      var sub = function (input, html) {
        return String(input || "").replace(/\{(\w+)\}/g, function (m, key) {
          if (vars[key] === undefined) return m;
          return html ? esc(vars[key]).replace(/\n/g, "<br>") : vars[key];
        });
      };
      var BH = window.TownHallBlogHtml;
      var bodyHtml = ticketTemplateBody(type);
      var renderedHtml = sub(BH ? BH.sanitize(bodyHtml) : bodyHtml, true);
      var sigHtml = signatureBody();
      if (sigHtml && sigHtml.replace(/<[^>]*>/g, "").trim()) {
        renderedHtml += sub(BH ? BH.sanitize(sigHtml) : sigHtml, true);
      }
      var plainBody = bodyHtml + (sigHtml || "");
      var plain = sub(plainBody.replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""), false);
      panel.innerHTML =
        '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Preview with sample data</p>' +
        '<p class="mt-2 text-sm"><span class="font-semibold text-slate-700">Subject:</span> ' +
          esc(sub(subjectEl ? subjectEl.value : "", false)) + "</p>" +
        '<div class="mt-3 rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700">' +
          renderedHtml + "</div>" +
        '<p class="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Plain-text version</p>' +
        '<pre class="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">' +
          esc(plain.trim()) + "</pre>";
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    function resetTemplate(type) {
      var defaults = ticketSettingsDefaults &&
        ticketSettingsDefaults.emailTemplates &&
        ticketSettingsDefaults.emailTemplates[type];
      if (!defaults) return;
      var subjectEl = document.getElementById("ts-template-" + type + "-subject");
      if (subjectEl) subjectEl.value = defaults.subject;
      var sw = document.querySelector('[data-template-switch="' + type + '"]');
      if (sw) setToggle(sw, defaults.enabled !== false);
      var esw = document.querySelector('[data-email-switch="' + type + '"]');
      if (esw) setToggle(esw, defaults.enabled !== false);
      setTicketTemplateBody(type, defaults.body);
      try { localStorage.removeItem("townhall.ticketTemplateDraft." + type); }
      catch (e) { /* ignore */ }
      toast("Template reset — press Save Ticket Settings to apply");
    }
    if (!form._ticketBound) {
      form._ticketBound = true;
      $$("[data-ticket-switch]").forEach(function (btn) {
        btn.addEventListener("click", function () { setToggle(btn, !toggleOn(btn)); });
      });
      $$("[data-template-switch]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          setToggle(btn, !toggleOn(btn));
          /* "Email the member/admin", "Email on Reply" and
             "Email on Status Change" are the same switches as the
             template "Send" toggles: keep both in step. */
          var esw = document.querySelector(
            '[data-email-switch="' + btn.getAttribute("data-template-switch") + '"]');
          if (esw) setToggle(esw, toggleOn(btn));
        });
      });
      $$("[data-email-switch]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          setToggle(btn, !toggleOn(btn));
          var sw = document.querySelector(
            '[data-template-switch="' + btn.getAttribute("data-email-switch") + '"]');
          if (sw) setToggle(sw, toggleOn(btn));
        });
      });
      $$("[data-template-preview]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          previewTemplate(btn.getAttribute("data-template-preview"));
        });
      });
      $$("[data-template-reset]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          resetTemplate(btn.getAttribute("data-template-reset"));
        });
      });
      var resetAllTemplates = document.getElementById("ts-reset-templates");
      if (resetAllTemplates) resetAllTemplates.addEventListener("click", function () {
        TICKET_TEMPLATE_TYPES.forEach(resetTemplate);
        toast("All email templates reset — press Save Ticket Settings to apply");
      });
      ["ts-logo-default", "ts-logo-custom"].forEach(function (id) {
        var radio = document.getElementById(id);
        if (radio) radio.addEventListener("change", function () {
          var panel = document.getElementById("ts-logo-custom-panel");
          var custom = document.getElementById("ts-logo-custom");
          if (panel && custom) panel.classList.toggle("hidden", !custom.checked);
        });
      });
      var logoUpload = document.getElementById("ts-logo-upload");
      if (logoUpload) logoUpload.addEventListener("click", function () {
        var fileInput = document.getElementById("ts-logo-file");
        var file = fileInput && fileInput.files && fileInput.files[0];
        if (!file) {
          ticketError("ticket-settings-error", "Choose a logo image first.");
          return;
        }
        ticketError("ticket-settings-error", "");
        logoUpload.disabled = true;
        var data = new FormData();
        data.append("file", file);
        fetch(bp("/api/admin/ticket-settings/logo"),
          { method: "POST", body: data, credentials: "same-origin" })
          .then(function (res) {
            return res.json().catch(function () { return {}; })
              .then(function (body) {
                if (!res.ok) throw new Error(body.error || "Logo upload failed");
                return body;
              });
          })
          .then(function () {
            return api("GET", bp("/api/admin/ticket-settings"));
          })
          .then(function (data) {
            apply(data, true);
            ticketError("ticket-settings-success",
              "Custom email logo uploaded. Ticket emails now use it at the top.");
            toast("Email logo uploaded");
          })
          .catch(function (err) { ticketError("ticket-settings-error", err.message); })
          .then(function () { logoUpload.disabled = false; });
      });
      var logoRemove = document.getElementById("ts-logo-remove");
      if (logoRemove) logoRemove.addEventListener("click", function () {
        if (!window.confirm("Remove the custom email logo and use the default logo?")) return;
        logoRemove.disabled = true;
        api("DELETE", bp("/api/admin/ticket-settings/logo"))
          .then(function () { return api("GET", bp("/api/admin/ticket-settings")); })
          .then(function (data) {
            apply(data, true);
            ticketError("ticket-settings-success",
              "Custom email logo removed. Ticket emails use the default logo again.");
            toast("Email logo removed");
          })
          .catch(function (err) { ticketError("ticket-settings-error", err.message); })
          .then(function () { logoRemove.disabled = false; });
      });
      var sigReset = document.getElementById("ts-signature-reset");
      if (sigReset) sigReset.addEventListener("click", function () {
        var def = ticketSettingsDefaults && ticketSettingsDefaults.signature;
        setSignatureBody(def || "");
        try { localStorage.removeItem("townhall.ticketSignatureDraft"); }
        catch (e) { /* ignore */ }
        toast("Signature reset — press Save Ticket Settings to apply");
      });
      var fromInput = document.getElementById("ts-from-email");
      if (fromInput) fromInput.addEventListener("input", updateFromWarning);
      var deptArea = document.getElementById("ts-departments");
      if (deptArea) deptArea.addEventListener("input", function () {
        var depts = deptArea.value.split("\n").map(function (d) { return d.trim(); }).filter(Boolean);
        var sel = document.getElementById("ts-default-department");
        fillSelect(sel, depts.map(function (d) { return [d, d]; }),
          depts.indexOf(sel.value) !== -1 ? sel.value : depts[0]);
      });
      var testBtn = document.getElementById("ts-test-email");
      if (testBtn) testBtn.addEventListener("click", function () {
        ticketError("ticket-settings-error", "");
        testBtn.disabled = true;
        /* Save first so the test uses exactly what is on screen. */
        api("PATCH", bp("/api/admin/ticket-settings"),
          { settings: collectSettings() })
          .then(function (data) {
            apply(data, false);
            return api("POST", bp("/api/admin/ticket-settings/test-email"), {});
          })
          .then(function (data) {
            clearTicketTemplateDrafts();
            if (data.ok) {
              ticketError("ticket-settings-success",
                "Test email sent to " + data.to + " from " +
                data.from.name + " <" + data.from.email + ">.");
              toast("Test email sent");
            } else {
              ticketError("ticket-settings-error",
                "Test email was not sent: " +
                (data.skipped || (data.errors || []).join("; ") || "unknown error"));
            }
          })
          .catch(function (err) { ticketError("ticket-settings-error", err.message); })
          .then(function () { testBtn.disabled = false; });
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        ticketError("ticket-settings-error", "");
        ticketError("ticket-settings-success", "");
        var btn = document.getElementById("ts-save");
        if (btn) btn.disabled = true;
        api("PATCH", bp("/api/admin/ticket-settings"),
          { settings: collectSettings() })
          .then(function (data) {
            clearTicketTemplateDrafts();
            apply(data, false);
            ticketError("ticket-settings-success", "Ticket settings saved. New tickets and emails will use them straight away.");
            toast("Ticket settings saved");
          })
          .catch(function (err) { ticketError("ticket-settings-error", err.message); })
          .then(function () { if (btn) btn.disabled = false; });
      });
      var reset = document.getElementById("ts-reset");
      if (reset) reset.addEventListener("click", function () {
        if (!window.confirm("Reset all ticket settings to the shipped defaults?")) return;
        ticketError("ticket-settings-error", "");
        api("POST", bp("/api/admin/ticket-settings"), { action: "reset" })
          .then(function (data) {
            clearTicketTemplateDrafts();
            apply(data, false);
            ticketError("ticket-settings-success", "Ticket settings reset to defaults.");
            toast("Ticket settings reset");
          })
          .catch(function (err) { ticketError("ticket-settings-error", err.message); });
      });
    }
    return api("GET", bp("/api/admin/ticket-settings"))
      .then(function (data) { apply(data, true); })
      .catch(function (err) {
        ticketError("ticket-settings-error", err.message || "Could not load ticket settings");
      });
  }

  /* ---------------- newsletter: View Email List ---------------- */
  var newsletterListState = { page: 1, perPage: 10, totalPages: 1, bound: false, timer: null, mailchimp: null, subscribed: 0 };
  function newsletterQuery(extra) {
    var q = (document.getElementById("newsletter-search") || {}).value || "";
    var status = (document.getElementById("newsletter-filter-status") || {}).value || "all";
    var params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (status && status !== "all") params.set("status", status);
    Object.keys(extra || {}).forEach(function (k) { params.set(k, extra[k]); });
    var qs = params.toString();
    return qs ? "?" + qs : "";
  }
  function newsletterSourceLabel(source) {
    var v = String(source || "footer");
    /* Stored codes ("footer") get a friendly label; free-text
       sources typed in Add Email Contact show as entered. */
    return /^[a-z0-9_-]+$/i.test(v) ? titleCase(v) : v;
  }
  function newsletterBadge(status) {
    var sub = status === "SUBSCRIBED";
    return '<span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ' +
      (sub ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600") + '">' +
      (sub ? "Subscribed" : "Unsubscribed") + "</span>";
  }
  function newsletterMailchimpCell(r) {
    if (!r.mailchimpStatus) return '<span class="text-slate-400">—</span>';
    var label = titleCase(r.mailchimpStatus);
    var cls = r.mailchimpStatus === "failed"
      ? "bg-red-100 text-red-700"
      : r.mailchimpStatus === "pending"
        ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800";
    var title = r.mailchimpError || (r.mailchimpSyncedAt
      ? "Synced " + fmtDateTime(r.mailchimpSyncedAt) : "");
    return '<span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ' +
      cls + '"' + (title ? ' title="' + esc(title) + '"' : "") + ">" + esc(label) + "</span>" +
      (r.mailchimpStatus === "failed" && r.mailchimpError
        ? '<span class="mt-1 block max-w-[220px] text-xs text-red-600">' + esc(r.mailchimpError) + "</span>" : "");
  }
  function renderNewsletterRows(data) {
    var counts = data.counts || {};
    newsletterListState.subscribed = counts.subscribed || 0;
    if (data.mailchimp) {
      newsletterListState.mailchimp = data.mailchimp;
      var mc = data.mailchimp;
      var mcBtn = document.getElementById("newsletter-mailchimp-export");
      var mcNote = document.getElementById("newsletter-mailchimp-note");
      var connected = mc.enabled && mc.configured;
      if (mcBtn) mcBtn.disabled = !connected;
      if (mcNote) {
        mcNote.innerHTML = connected
          ? "Mailchimp is connected (audience " + esc(mc.audienceId) + ")" +
            (mc.doubleOptIn ? " with double opt-in on" : "") +
            (mc.tags && mc.tags.length ? "; tags: " + esc(mc.tags.join(", ")) : "") +
            ". Export sends everyone currently subscribed; duplicates are updated in place and unsubscribed addresses are not sent or re-subscribed."
          : 'Mailchimp is not connected, so Export to Mailchimp is unavailable. Connect it in <a class="font-semibold text-brand hover:text-brand-dark" href="newsletter-settings.html">Newsletter Settings</a> (step-by-step instructions are there). Export CSV and Print List work without Mailchimp.';
      }
    }
    var setText = function (id, v) {
      var el = document.getElementById(id);
      if (el) el.textContent = fmtNum(v);
    };
    setText("newsletter-stat-total", counts.total);
    setText("newsletter-stat-subscribed", counts.subscribed);
    setText("newsletter-stat-unsubscribed", counts.unsubscribed);
    setText("newsletter-stat-showing", counts.filtered);
    var rows = data.subscribers || [];
    var tbody = document.getElementById("newsletter-rows");
    if (tbody) {
      tbody.innerHTML = rows.map(function (r) {
        return "<tr class=\"hover:bg-slate-50\">" +
          '<td class="px-4 py-3 font-medium text-slate-800 break-all">' + esc(r.email) +
            ((r.name || (r.user && r.user.name)) ? '<span class="block text-xs font-normal text-slate-500">' + esc(r.name || r.user.name) + "</span>" : "") + "</td>" +
          '<td class="px-4 py-3">' + newsletterBadge(r.status) + "</td>" +
          '<td class="px-4 py-3 text-slate-600">' + esc(newsletterSourceLabel(r.source)) +
            (r.tags ? '<span class="block text-xs text-slate-500">Tags: ' + esc(r.tags) + "</span>" : "") +
            (r.pageUrl ? '<span class="block max-w-[200px] truncate text-xs text-slate-400" title="' + esc(r.pageUrl) + '">' + esc(r.pageUrl) + "</span>" : "") + "</td>" +
          '<td class="px-4 py-3">' + (r.ticket
            ? '<a class="font-semibold text-brand hover:text-brand-dark" href="tickets.html?ticket=' + esc(r.ticket.id) + '">' + esc(r.ticket.reference) + "</a>"
            : '<span class="text-slate-400">—</span>') + "</td>" +
          '<td class="px-4 py-3">' + newsletterMailchimpCell(r) + "</td>" +
          '<td class="px-4 py-3 text-slate-600">' + esc(fmtDateTime(r.subscribedAt)) + "</td>" +
          '<td class="px-4 py-3 text-right"><button type="button" data-newsletter-delete="' + esc(r.id) +
            '" data-newsletter-email="' + esc(r.email) +
            '" class="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">Delete</button></td>' +
          "</tr>";
      }).join("");
    }
    var empty = document.getElementById("newsletter-empty");
    if (empty) empty.classList.toggle("hidden", rows.length > 0);
    var pg = data.pagination || {};
    newsletterListState.page = pg.page || 1;
    newsletterListState.totalPages = pg.totalPages || 1;
    var status = document.getElementById("newsletter-list-status");
    if (status) {
      status.textContent = counts.filtered === 0
        ? "No email addresses match."
        : "Showing " + rows.length + " of " + fmtNum(counts.filtered) +
          " email address" + (counts.filtered === 1 ? "" : "es") + ".";
    }
    var info = document.getElementById("newsletter-page-info");
    if (info) info.textContent = "Page " + newsletterListState.page +
      " of " + newsletterListState.totalPages;
    var pager = document.getElementById("newsletter-pagination");
    if (pager) {
      var btn = function (label, page, disabled, current) {
        return '<button type="button" data-newsletter-page="' + page + '"' +
          (disabled ? " disabled" : "") +
          ' class="rounded-lg border px-3 py-2 text-sm font-semibold ' +
          (current ? "border-brand bg-brand text-white"
            : "border-slate-300 text-slate-600 hover:bg-slate-50") +
          (disabled ? " cursor-not-allowed opacity-50" : "") + '">' + label + "</button>";
      };
      var html = btn("Previous", newsletterListState.page - 1,
        newsletterListState.page <= 1, false);
      var start = Math.max(1, Math.min(newsletterListState.page - 2,
        newsletterListState.totalPages - 4));
      for (var p = start; p <= Math.min(newsletterListState.totalPages, start + 4); p++) {
        html += btn(String(p), p, false, p === newsletterListState.page);
      }
      html += btn("Next", newsletterListState.page + 1,
        newsletterListState.page >= newsletterListState.totalPages, false);
      pager.innerHTML = html;
    }
  }
  function refreshNewsletterList() {
    return api("GET", bp("/api/admin/newsletter") + newsletterQuery({
      page: newsletterListState.page, perPage: newsletterListState.perPage
    })).then(function (data) {
      ticketError("newsletter-list-error", "");
      renderNewsletterRows(data);
      return data;
    }).catch(function (err) {
      ticketError("newsletter-list-error", err.message || "Could not load the email list");
      throw err;
    });
  }
  function loadNewsletterList() {
    if (!document.getElementById("newsletter-table")) return Promise.resolve();
    try {
      var saved = Number(localStorage.getItem("townhall.newsletterPerPage"));
      if ([5, 10, 20, 50, 100].indexOf(saved) !== -1) newsletterListState.perPage = saved;
    } catch (e) { /* ignore */ }
    var perPage = document.getElementById("newsletter-per-page");
    if (perPage) perPage.value = String(newsletterListState.perPage);
    if (!newsletterListState.bound) {
      newsletterListState.bound = true;
      var debounce = null;
      var search = document.getElementById("newsletter-search");
      if (search) search.addEventListener("input", function () {
        clearTimeout(debounce);
        debounce = setTimeout(function () {
          newsletterListState.page = 1;
          refreshNewsletterList().catch(function () {});
        }, 300);
      });
      var clear = document.getElementById("newsletter-search-clear");
      if (clear) clear.addEventListener("click", function () {
        if (search) search.value = "";
        newsletterListState.page = 1;
        refreshNewsletterList().catch(function () {});
      });
      var filter = document.getElementById("newsletter-filter-status");
      if (filter) filter.addEventListener("change", function () {
        newsletterListState.page = 1;
        refreshNewsletterList().catch(function () {});
      });
      if (perPage) perPage.addEventListener("change", function () {
        newsletterListState.perPage = Number(perPage.value) || 10;
        newsletterListState.page = 1;
        try { localStorage.setItem("townhall.newsletterPerPage", String(newsletterListState.perPage)); } catch (e) { /* ignore */ }
        refreshNewsletterList().catch(function () {});
      });
      /* Add Email Contact modal (Brian 2026-12-19): POSTs to
         /api/admin/newsletter (manage_newsletter + same-origin
         CSRF server-side); duplicates come back as a 409 message
         shown in the modal, nothing is overwritten. */
      var contactModal = document.getElementById("newsletter-add-contact-modal");
      var contactBtn = document.getElementById("newsletter-add-contact-btn");
      var contactForm = document.getElementById("newsletter-add-contact-form");
      if (contactModal && contactBtn && contactForm) {
        var closeContactModal = function () {
          contactModal.classList.add("hidden");
          contactModal.classList.remove("flex");
          contactBtn.focus();
        };
        contactBtn.addEventListener("click", function () {
          var errBox = document.getElementById("newsletter-contact-error");
          if (errBox) errBox.classList.add("hidden");
          var emailErr = document.getElementById("newsletter-contact-email-error");
          if (emailErr) emailErr.classList.add("hidden");
          contactModal.classList.remove("hidden");
          contactModal.classList.add("flex");
          var nameEl = document.getElementById("newsletter-contact-name");
          if (nameEl) nameEl.focus();
        });
        contactModal.addEventListener("click", function (e) {
          if (e.target.closest && e.target.closest("[data-close-contact]")) closeContactModal();
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && !contactModal.classList.contains("hidden")) closeContactModal();
        });
        contactForm.addEventListener("submit", function (e) {
          e.preventDefault();
          var val = function (id) {
            var el = document.getElementById(id);
            return el ? el.value.trim() : "";
          };
          var email = val("newsletter-contact-email");
          var emailErr = document.getElementById("newsletter-contact-email-error");
          var errBox = document.getElementById("newsletter-contact-error");
          var valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
          if (emailErr) emailErr.classList.toggle("hidden", valid);
          if (errBox) errBox.classList.add("hidden");
          if (!valid) {
            var emailEl = document.getElementById("newsletter-contact-email");
            if (emailEl) emailEl.focus();
            return;
          }
          var saveBtn = document.getElementById("newsletter-contact-save-btn");
          if (saveBtn) saveBtn.disabled = true;
          api("POST", bp("/api/admin/newsletter"), {
            name: val("newsletter-contact-name"),
            email: email,
            status: val("newsletter-contact-status") || "SUBSCRIBED",
            source: val("newsletter-contact-source"),
            tags: val("newsletter-contact-tags"),
            sendReply: !!(document.getElementById("newsletter-contact-send-reply") || {}).checked,
            createTicket: !!(document.getElementById("newsletter-contact-create-ticket") || {}).checked
          }).then(function (data) {
            var sub = (data && data.subscriber) || {};
            contactForm.reset();
            var sourceEl = document.getElementById("newsletter-contact-source");
            if (sourceEl) sourceEl.value = "Added by admin";
            /* Show the new contact: clear search/filter, page 1. */
            var searchEl = document.getElementById("newsletter-search");
            if (searchEl) searchEl.value = "";
            var filterEl = document.getElementById("newsletter-filter-status");
            if (filterEl) filterEl.value = "all";
            newsletterListState.page = 1;
            closeContactModal();
            toast((sub.email || email) + " added to the email list (" +
              (sub.status === "UNSUBSCRIBED" ? "Unsubscribed" : "Subscribed") + ")" +
              (data && data.ticket ? " — ticket " + data.ticket.reference + " created" : "") +
              (data && data.mail && data.mail.replySent ? " — reply email sent" : ""));
            if (data && data.mail && data.mail.problems && data.mail.problems.length) {
              ticketError("newsletter-list-error",
                "Contact added, but: " + data.mail.problems.join(" "));
            }
            return refreshNewsletterList();
          }).catch(function (err) {
            if (errBox) {
              errBox.textContent = err.message || "Could not add this contact.";
              errBox.classList.remove("hidden");
            }
            var emailEl2 = document.getElementById("newsletter-contact-email");
            if (emailEl2) emailEl2.focus();
          }).then(function () { if (saveBtn) saveBtn.disabled = false; });
        });
      }
      var exportBtn = document.getElementById("newsletter-export");
      if (exportBtn) exportBtn.addEventListener("click", function () {
        window.location.href = bp("/api/admin/newsletter/export") + newsletterQuery();
        toast("Exporting the email list as CSV");
      });
      var printBtn = document.getElementById("newsletter-print");
      if (printBtn) printBtn.addEventListener("click", function () {
        if (printBtn.disabled) return;
        printBtn.disabled = true;
        ticketError("newsletter-list-error", "");
        /* Print List prints the FULL list — every subscriber, not
           just the current page and regardless of the search/status
           filter (Brian 2026-12-19). Page through the API with no
           q/status until every record is in hand; never silently
           truncate. */
        var all = [];
        var counts = null;
        var fetchPage = function (page) {
          return api("GET", bp("/api/admin/newsletter") +
            "?page=" + page + "&perPage=100").then(function (data) {
            if (!counts) counts = data.counts || {};
            all = all.concat(data.subscribers || []);
            var totalPages = (data.pagination || {}).totalPages || 1;
            if (page < totalPages) {
              if (page >= 1000) throw new Error(
                "The email list is too large to print in one go (" +
                fmtNum(counts.total) + " subscribers). Use Export CSV instead.");
              return fetchPage(page + 1);
            }
            return data;
          });
        };
        fetchPage(1).then(function () {
          var area = document.getElementById("newsletter-print-area");
          if (!area) throw new Error("Could not prepare the print list");
          var subscribed = counts && counts.subscribed != null
            ? counts.subscribed
            : all.filter(function (r) { return r.status === "SUBSCRIBED"; }).length;
          var unsubscribed = counts && counts.unsubscribed != null
            ? counts.unsubscribed : all.length - subscribed;
          area.innerHTML =
            '<h1 style="font-size:20px;font-weight:700;margin:0 0 4px">TownHall Newsletter \u2014 Email List</h1>' +
            '<p style="font-size:12px;color:#333;margin:0 0 12px">Printed ' +
              esc(new Date().toLocaleString("en-US")) + " \u00b7 " + fmtNum(all.length) +
              " subscriber" + (all.length === 1 ? "" : "s") + " (" +
              fmtNum(subscribed) + " subscribed, " + fmtNum(unsubscribed) +
              " unsubscribed)</p>" +
            '<table><colgroup><col style="width:13%"><col style="width:23%"><col style="width:11%">' +
            '<col style="width:15%"><col style="width:11%"><col style="width:9%">' +
            '<col style="width:8%"><col style="width:10%"></colgroup><thead><tr>' +
            ["Name", "Email", "Date subscribed", "Source", "Status", "Tags", "Ticket", "Mailchimp"].map(function (h) {
              return "<th>" + h + "</th>";
            }).join("") + "</tr></thead><tbody>" +
            (all.length ? all.map(function (r) {
              var cell = function (v) { return "<td>" + esc(v) + "</td>"; };
              return "<tr>" + cell(r.name || (r.user && r.user.name) || "\u2014") +
                cell(r.email) +
                cell(fmtDate(r.subscribedAt)) +
                cell(newsletterSourceLabel(r.source)) +
                cell(r.status === "SUBSCRIBED" ? "Subscribed" : "Unsubscribed") +
                cell(r.tags || "\u2014") +
                cell(r.ticket ? r.ticket.reference : "\u2014") +
                cell(r.mailchimpStatus ? titleCase(r.mailchimpStatus) : "\u2014") + "</tr>";
            }).join("") : '<tr><td colspan="8">No subscribers yet.</td></tr>') +
            "</tbody></table>";
          window.print();
        }).catch(function (err) {
          ticketError("newsletter-list-error",
            (err && err.message) || "Could not prepare the print list");
          toast("Could not prepare the print list");
        }).then(function () { printBtn.disabled = false; });
      });
      var mcExportBtn = document.getElementById("newsletter-mailchimp-export");
      if (mcExportBtn) mcExportBtn.addEventListener("click", function () {
        var mc = newsletterListState.mailchimp || {};
        var total = newsletterListState.subscribed || 0;
        if (!mc.enabled || !mc.configured) return;
        if (total === 0) {
          ticketError("newsletter-list-error", "There are no subscribed email addresses to export to Mailchimp yet.");
          return;
        }
        var confirmText = "Export " + total + " subscribed email address" +
          (total === 1 ? "" : "es") + " to Mailchimp audience " + (mc.audienceId || "") + "?\n\n" +
          (mc.doubleOptIn
            ? "Double opt-in is ON: new addresses get a Mailchimp confirmation email and are only subscribed once they click it.\n"
            : "Double opt-in is OFF: addresses are subscribed in Mailchimp straight away.\n") +
          (mc.tags && mc.tags.length ? "Tags applied: " + mc.tags.join(", ") + ".\n" : "") +
          "Duplicates already in Mailchimp are updated in place, not duplicated. " +
          "Unsubscribed addresses are not exported, and people who unsubscribed inside Mailchimp are not re-subscribed.";
        if (!window.confirm(confirmText)) return;
        ticketError("newsletter-list-error", "");
        var resultEl = document.getElementById("newsletter-mailchimp-result");
        if (resultEl) resultEl.classList.add("hidden");
        var progress = document.getElementById("newsletter-mailchimp-progress");
        var bar = document.getElementById("newsletter-mailchimp-bar");
        var progressText = document.getElementById("newsletter-mailchimp-progress-text");
        if (progress) progress.classList.remove("hidden");
        mcExportBtn.disabled = true;
        var done = 0, synced = 0, pending = 0, failed = 0;
        var updateProgress = function () {
          var pct = total ? Math.min(100, Math.round(done / total * 100)) : 100;
          if (bar) bar.style.width = pct + "%";
          if (progressText) progressText.textContent =
            "Exporting to Mailchimp… " + done + " of " + total + " (" + pct + "%)";
        };
        updateProgress();
        var chunk = function (offset) {
          return api("POST",
            bp("/api/admin/newsletter-settings/mailchimp/sync"),
            { limit: 25, offset: offset }).then(function (data) {
              synced += data.synced || 0;
              pending += data.pending || 0;
              failed += data.failed || 0;
              done += data.total || 0;
              if (data.totalSubscribed) total = data.totalSubscribed;
              updateProgress();
              if ((data.total || 0) > 0 && done < total) return chunk(done);
              return data;
            });
        };
        chunk(0).then(function () {
          if (progressText) progressText.textContent =
            "Export to Mailchimp finished: " + done + " of " + total + " processed.";
          if (resultEl) {
            resultEl.textContent = "Export to Mailchimp complete: " +
              (synced + pending) + " of " + done + " subscribed address" +
              (done === 1 ? "" : "es") + " sent to Mailchimp" +
              (pending ? " (" + pending + " awaiting double opt-in confirmation)" : "") +
              (failed ? "; " + failed + " failed — the Mailchimp column below shows the error for each." : ".") +
              " Duplicates were updated in place; unsubscribed addresses were not exported.";
            resultEl.classList.toggle("border-red-200", failed > 0);
            resultEl.classList.toggle("bg-red-50", failed > 0);
            resultEl.classList.toggle("text-red-700", failed > 0);
            resultEl.classList.toggle("border-emerald-200", failed === 0);
            resultEl.classList.toggle("bg-emerald-50", failed === 0);
            resultEl.classList.toggle("text-emerald-800", failed === 0);
            resultEl.classList.remove("hidden");
          }
          toast("Export to Mailchimp finished");
          return refreshNewsletterList();
        }).catch(function (err) {
          ticketError("newsletter-list-error",
            "Export to Mailchimp stopped after " + done + " of " + total +
            ": " + err.message + " Addresses already exported stay exported; press Export to Mailchimp to run it again — duplicates are updated in place, so re-running is safe.");
          if (progressText) progressText.textContent =
            "Export stopped at " + done + " of " + total + ".";
        }).then(function () {
          mcExportBtn.disabled = !(newsletterListState.mailchimp &&
            newsletterListState.mailchimp.enabled &&
            newsletterListState.mailchimp.configured);
        });
      });
      document.addEventListener("click", function (e) {
        if (!e.target.closest) return;
        var pageBtn = e.target.closest("[data-newsletter-page]");
        if (pageBtn && !pageBtn.disabled) {
          newsletterListState.page = Number(pageBtn.getAttribute("data-newsletter-page")) || 1;
          refreshNewsletterList().catch(function () {});
          return;
        }
        var del = e.target.closest("[data-newsletter-delete]");
        if (del) {
          var email = del.getAttribute("data-newsletter-email") || "";
          if (!window.confirm("Delete " + email + " from the newsletter email list permanently?")) return;
          del.disabled = true;
          api("DELETE", bp("/api/admin/newsletter/" + del.getAttribute("data-newsletter-delete")))
            .then(function () {
              toast(email + " deleted from the email list");
              return refreshNewsletterList();
            })
            .catch(function (err) { ticketError("newsletter-list-error", err.message); })
            .then(function () { del.disabled = false; });
        }
      });
      newsletterListState.timer = setInterval(function () {
        if (!document.hidden && document.getElementById("newsletter-table")) {
          refreshNewsletterList().catch(function () {});
        }
      }, 30000);
    }
    return refreshNewsletterList();
  }

  /* ---------------- newsletter: Newsletter Settings ---------------- */
  var newsletterSettingsDefaults = null;
  var newsletterSettingsLoaded = null;
  var newsletterReplyEditor = null;
  function replyEditor() {
    if (newsletterReplyEditor) return newsletterReplyEditor;
    var target = document.getElementById("ns-reply-body");
    var field = document.getElementById("ns-reply-body-html");
    if (!target || !field || !window.TownHallTinyMceBlogEditor) return null;
    var BH = window.TownHallBlogHtml;
    /* Proven pattern (ticket email templates): created ONCE for this
       page and never destroyed/rebuilt while typing or on sync —
       sync() only copies sanitized HTML into the hidden field.
       This Reply Email Body editor defines the shared TinyMCE
       options used by every editor. No placeholder, Escape only
       closes menus. */
    newsletterReplyEditor = window.TownHallTinyMceBlogEditor.create({
      target: target, field: field, baseUrl: "../js/vendor/tinymce",
      height: 300, placeholder: "", /* shared Reply Email Body options */
      sanitize: function (h) { return BH ? BH.sanitize(h) : h; },
      toHtml: function (body) { return BH ? BH.toHtml(body) : (body || ""); },
      textOf: function (h) { return BH ? BH.textOf(h) : h; },
      onEscape: function () { /* menus close themselves; keep draft */ },
      onInput: function () {
        try {
          localStorage.setItem("townhall.newsletterReplyDraft",
            newsletterReplyEditor.sync());
        } catch (e) { /* storage unavailable: draft stays in editor */ }
      }
    });
    return newsletterReplyEditor;
  }
  function newsletterReplyBody() {
    var ed = replyEditor();
    if (ed) return ed.sync();
    var target = document.getElementById("ns-reply-body");
    var raw = target ? target.value : "";
    return window.TownHallBlogHtml ? window.TownHallBlogHtml.sanitize(raw) : raw;
  }
  function setNewsletterReplyBody(body) {
    var ed = replyEditor();
    if (ed) { ed.setValue(body || ""); ed.ensure(); return; }
    var target = document.getElementById("ns-reply-body");
    if (target) target.value = body || "";
  }
  function loadNewsletterSettings() {
    var form = document.getElementById("newsletter-settings-form");
    if (!form) return Promise.resolve();
    function setVal(id, v) {
      var el = document.getElementById(id);
      if (el) el.value = v == null ? "" : String(v);
    }
    function val(id) {
      var el = document.getElementById(id);
      return el ? el.value.trim() : "";
    }
    function applyMailchimp(mc) {
      mc = mc || {};
      $$("[data-mailchimp-switch]").forEach(function (btn) {
        setToggle(btn, !!mc[btn.getAttribute("data-mailchimp-switch")]);
      });
      setVal("mc-audience-id", mc.audienceId || "");
      setVal("mc-server-prefix", mc.serverPrefix || "");
      setVal("mc-tags", (mc.tags || []).join(", "));
      /* The stored key is never sent to the browser: the field is
         always blank, with a masked status line instead. */
      setVal("mc-api-key", "");
      var keyStatus = document.getElementById("mc-api-key-status");
      if (keyStatus) {
        keyStatus.textContent = mc.apiKeySet
          ? "An API key is saved (" + (mc.apiKeyMasked || "••••••••") +
            "). It is stored encrypted and never shown. Paste a new key to replace it, or leave this blank to keep it."
          : "No API key saved yet.";
      }
      var clearBtn = document.getElementById("mc-clear-key");
      if (clearBtn) clearBtn.disabled = !mc.apiKeySet;
      var prefixStatus = document.getElementById("mc-server-prefix-status");
      if (prefixStatus) {
        prefixStatus.textContent = mc.effectiveServerPrefix
          ? "Currently using " + mc.effectiveServerPrefix + ".api.mailchimp.com" +
            (mc.serverPrefix ? " (your override)." : " (from your API key).")
          : "Taken from the end of your API key once one is saved.";
      }
      var status = document.getElementById("mc-status");
      if (status) {
        var counts = mc.counts || {};
        var lines = [];
        lines.push(mc.enabled
          ? "Mailchimp sync is ON" + (mc.configured
              ? " — new signups sync to audience " + (mc.audienceId || "") + "."
              : " but not fully configured yet (API key / Audience ID missing).")
          : "Mailchimp sync is OFF. Your TownHall list, tickets and reply emails work without it.");
        if (mc.lastTestAt) {
          lines.push("Last test: " + (mc.lastTestStatus === "ok" ? "connected" : "failed") +
            " · " + fmtDateTime(mc.lastTestAt) +
            (mc.lastTestError ? " — " + mc.lastTestError : ""));
        }
        if (mc.lastSyncAt) {
          lines.push("Last sync of existing subscribers: " +
            fmtDateTime(mc.lastSyncAt) +
            (mc.lastSyncError ? " — " + mc.lastSyncError : ""));
        }
        if (counts.synced || counts.pending || counts.failed) {
          lines.push("On your list: " + fmtNum(counts.synced) + " synced, " +
            fmtNum(counts.pending) + " pending double opt-in, " +
            fmtNum(counts.failed) + " failed (details in View Email List).");
        }
        status.textContent = lines.join(" ");
      }
    }
    function apply(data, keepDrafts) {
      var s = data.settings || {};
      newsletterSettingsLoaded = data;
      if (data.defaults) newsletterSettingsDefaults = data.defaults;
      $$("[data-newsletter-switch]").forEach(function (btn) {
        setToggle(btn, !!s[btn.getAttribute("data-newsletter-switch")]);
      });
      setVal("ns-reply-subject", s.replySubject || "");
      var body = s.replyBody || "";
      var restored = false;
      if (keepDrafts) {
        try {
          var draft = localStorage.getItem("townhall.newsletterReplyDraft");
          if (draft && draft !== body) { body = draft; restored = true; }
        } catch (e) { /* ignore */ }
      }
      setNewsletterReplyBody(body);
      var note = document.getElementById("ns-draft-note");
      if (note) {
        note.textContent = restored
          ? "An unsaved reply-email draft was restored. Press Save Newsletter Settings to keep it, or Reset to discard it."
          : "";
        note.classList.toggle("hidden", !restored);
      }
      var fromEl = document.getElementById("ns-from-effective");
      if (fromEl) {
        fromEl.textContent = data.ticketFrom && data.ticketFrom.configured
          ? "replies currently go out from " + data.ticketFrom.name +
            " <" + data.ticketFrom.email + ">" +
            (data.ticketFrom.isOverride
              ? " (the Ticket System Settings From address, overriding the system email)."
              : data.ticketFrom.source === "admin-fallback"
                ? " (the administrator email fallback — no system email is saved in Admin > Notifications yet)."
                : " (the system email from Admin > Notifications, because no From address is defined in Ticket System Settings).")
          : "no system email or administrator email is available yet — the reply cannot be sent until the system email is set in Admin > Notifications.";
      }
      var logoEl = document.getElementById("ns-logo-effective");
      if (logoEl) {
        logoEl.textContent = data.emailLogoMode === "custom" && data.emailLogoUrl
          ? "the custom email logo uploaded in Ticket System Settings, centred at the top of the reply."
          : "the site logo from Admin > Template > Logo (or the shipped TownHall logo), centred at the top of the reply.";
      }
      var sigEl = document.getElementById("ns-signature-effective");
      if (sigEl) {
        var sigText = String(data.signature || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        sigEl.textContent = sigText
          ? "Current signature: “" + sigText + "”"
          : "No signature is set, so none is added.";
      }
      var adminEl = document.getElementById("ns-admin-effective");
      if (adminEl) {
        adminEl.textContent = data.adminNotificationEmail
          ? data.adminNotificationEmail +
            (data.adminEmailIsFallback
              ? " (prefilled from the earliest admin account — save it in Ticket System Settings to store it)."
              : " (from Ticket System Settings).")
          : "not set — set it in Ticket System Settings so signup notifications reach you.";
      }
      var testTo = document.getElementById("ns-test-to");
      if (testTo && !testTo.value && data.adminNotificationEmail) {
        testTo.value = data.adminNotificationEmail;
      }
      applyMailchimp(data.mailchimp);
    }
    function collect() {
      var settings = {
        replySubject: val("ns-reply-subject"),
        replyBody: newsletterReplyBody(),
        mailchimp: {
          audienceId: val("mc-audience-id"),
          serverPrefix: val("mc-server-prefix"),
          tags: val("mc-tags")
        }
      };
      $$("[data-newsletter-switch]").forEach(function (btn) {
        settings[btn.getAttribute("data-newsletter-switch")] = toggleOn(btn);
      });
      $$("[data-mailchimp-switch]").forEach(function (btn) {
        settings.mailchimp[btn.getAttribute("data-mailchimp-switch")] = toggleOn(btn);
      });
      var key = val("mc-api-key");
      if (key) settings.mailchimp.apiKey = key;
      return settings;
    }
    function clearDraft() {
      try { localStorage.removeItem("townhall.newsletterReplyDraft"); }
      catch (e) { /* ignore */ }
      var note = document.getElementById("ns-draft-note");
      if (note) note.classList.add("hidden");
    }
    function save() {
      return api("PATCH", bp("/api/admin/newsletter-settings"),
        { settings: collect() })
        .then(function (data) {
          clearDraft();
          apply(data, false);
          return data;
        });
    }
    function preview() {
      var panel = document.getElementById("ns-preview-panel");
      if (!panel) return;
      var vars = {
        email: "emily@example.com",
        site_name: "TownHall",
        unsubscribe_url: window.location.origin +
          bp("/newsletter-unsubscribe.html?token=sample")
      };
      var sub = function (input, html) {
        return String(input || "").replace(/\{(\w+)\}/g, function (m, key) {
          if (vars[key] === undefined) return m;
          return html ? esc(vars[key]).replace(/\n/g, "<br>") : vars[key];
        });
      };
      var BH = window.TownHallBlogHtml;
      var bodyHtml = newsletterReplyBody();
      var rendered = sub(BH ? BH.sanitize(bodyHtml) : bodyHtml, true);
      var sig = newsletterSettingsLoaded && newsletterSettingsLoaded.signature;
      if (sig && String(sig).replace(/<[^>]*>/g, "").trim()) {
        rendered += sub(BH ? BH.sanitize(sig) : sig, true);
      }
      if (bodyHtml.indexOf("{unsubscribe_url}") === -1) {
        rendered += '<p><a href="' + esc(vars.unsubscribe_url) +
          '">Unsubscribe from the TownHall newsletter</a></p>';
      }
      var plain = sub((bodyHtml + (sig || ""))
        .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""), false);
      panel.innerHTML =
        '<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Preview with sample data</p>' +
        '<p class="mt-2 text-sm"><span class="font-semibold text-slate-700">Subject:</span> ' +
          esc(sub(val("ns-reply-subject"), false)) + "</p>" +
        '<div class="mt-3 rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700">' +
          rendered + "</div>" +
        '<p class="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Plain-text version</p>' +
        '<pre class="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">' +
          esc(plain.trim()) + "</pre>";
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    if (!form._newsletterBound) {
      form._newsletterBound = true;
      $$("[data-newsletter-switch]").forEach(function (btn) {
        btn.addEventListener("click", function () { setToggle(btn, !toggleOn(btn)); });
      });
      $$("[data-mailchimp-switch]").forEach(function (btn) {
        btn.addEventListener("click", function () { setToggle(btn, !toggleOn(btn)); });
      });
      var previewBtn = document.getElementById("ns-preview");
      if (previewBtn) previewBtn.addEventListener("click", preview);
      var resetTemplate = document.getElementById("ns-reset-template");
      if (resetTemplate) resetTemplate.addEventListener("click", function () {
        if (!newsletterSettingsDefaults) return;
        /* Reset returns "Send Reply Email" to its checked default
           (Brian, 2026-12-19), not just the subject/body wording. */
        $$("[data-newsletter-switch=\"replyEnabled\"]").forEach(function (btn) {
          setToggle(btn, newsletterSettingsDefaults.replyEnabled !== false);
        });
        setVal("ns-reply-subject", newsletterSettingsDefaults.replySubject);
        setNewsletterReplyBody(newsletterSettingsDefaults.replyBody);
        clearDraft();
        toast("Reply email reset — press Save Newsletter Settings to apply");
      });
      var testBtn = document.getElementById("ns-test-email");
      if (testBtn) testBtn.addEventListener("click", function () {
        ticketError("newsletter-settings-error", "");
        ticketError("newsletter-settings-success", "");
        testBtn.disabled = true;
        save().then(function () {
          return api("POST", bp("/api/admin/newsletter-settings/test-email"),
            { to: val("ns-test-to") });
        }).then(function (data) {
          if (data.ok) {
            ticketError("newsletter-settings-success",
              "Test reply email sent to " + data.to + " from " +
              data.from.name + " <" + data.from.email + ">.");
            toast("Test email sent");
          } else {
            ticketError("newsletter-settings-error",
              "Test email was not sent: " +
              (data.skipped || (data.problems || []).join(" ") ||
               (data.errors || []).join("; ") || "unknown error"));
          }
        }).catch(function (err) {
          ticketError("newsletter-settings-error", err.message);
        }).then(function () { testBtn.disabled = false; });
      });
      var mcTest = document.getElementById("mc-test");
      if (mcTest) mcTest.addEventListener("click", function () {
        ticketError("newsletter-settings-error", "");
        ticketError("newsletter-settings-success", "");
        mcTest.disabled = true;
        save().then(function () {
          return api("POST", bp("/api/admin/newsletter-settings/mailchimp/test"), {});
        }).then(function (data) {
          if (data.mailchimp) applyMailchimp(data.mailchimp);
          if (data.ok) {
            ticketError("newsletter-settings-success", data.message);
            toast("Mailchimp connected");
          } else {
            ticketError("newsletter-settings-error",
              "Mailchimp test failed: " + data.message);
          }
        }).catch(function (err) {
          ticketError("newsletter-settings-error", err.message);
        }).then(function () { mcTest.disabled = false; });
      });
      var mcSync = document.getElementById("mc-sync");
      if (mcSync) mcSync.addEventListener("click", function () {
        if (!window.confirm("Sync everyone currently subscribed on the TownHall email list to Mailchimp now?")) return;
        ticketError("newsletter-settings-error", "");
        ticketError("newsletter-settings-success", "");
        mcSync.disabled = true;
        save().then(function () {
          return api("POST", bp("/api/admin/newsletter-settings/mailchimp/sync"), {});
        }).then(function (data) {
          if (data.mailchimp) applyMailchimp(data.mailchimp);
          ticketError(data.ok ? "newsletter-settings-success" : "newsletter-settings-error",
            data.message);
          toast("Mailchimp sync finished");
        }).catch(function (err) {
          ticketError("newsletter-settings-error", err.message);
        }).then(function () { mcSync.disabled = false; });
      });
      var mcClear = document.getElementById("mc-clear-key");
      if (mcClear) mcClear.addEventListener("click", function () {
        if (!window.confirm("Remove the saved Mailchimp API key and switch Mailchimp sync off? Your TownHall email list is not affected.")) return;
        ticketError("newsletter-settings-error", "");
        mcClear.disabled = true;
        api("PATCH", bp("/api/admin/newsletter-settings"), {
          settings: { mailchimp: { clearApiKey: true, enabled: false } }
        }).then(function (data) {
          apply(data, true);
          ticketError("newsletter-settings-success",
            "Mailchimp API key removed and sync switched off.");
          toast("Mailchimp API key removed");
        }).catch(function (err) {
          ticketError("newsletter-settings-error", err.message);
        }).then(function () { mcClear.disabled = false; });
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        ticketError("newsletter-settings-error", "");
        ticketError("newsletter-settings-success", "");
        var btn = document.getElementById("ns-save");
        if (btn) btn.disabled = true;
        save().then(function () {
          ticketError("newsletter-settings-success",
            "Newsletter settings saved. The footer form and reply email use them straight away.");
          toast("Newsletter settings saved");
        }).catch(function (err) {
          ticketError("newsletter-settings-error", err.message);
        }).then(function () { if (btn) btn.disabled = false; });
      });
      var reset = document.getElementById("ns-reset");
      if (reset) reset.addEventListener("click", function () {
        if (!window.confirm("Reset the newsletter form toggles and reply email to the shipped defaults? Your Mailchimp connection is kept.")) return;
        ticketError("newsletter-settings-error", "");
        api("POST", bp("/api/admin/newsletter-settings"), { action: "reset" })
          .then(function (data) {
            clearDraft();
            apply(data, false);
            ticketError("newsletter-settings-success",
              "Newsletter settings reset to defaults. Mailchimp connection kept.");
            toast("Newsletter settings reset");
          })
          .catch(function (err) {
            ticketError("newsletter-settings-error", err.message);
          });
      });
    }
    return api("GET", bp("/api/admin/newsletter-settings"))
      .then(function (data) { apply(data, true); })
      .catch(function (err) {
        ticketError("newsletter-settings-error",
          err.message || "Could not load newsletter settings");
      });
  }


  /* ---------------- Marketplace templates/plugins ----------------
     Admin > Templates / Admin > Plugins (2026-12-25). Traditional
     licensing: purchase on the central Marketplace, copy the API
     key shown there, download the package ZIP alone, upload it here
     (only here), paste the API key, click Activate. */
  function loadMarketplaceProducts(kind) {
    var root = document.getElementById("marketplace-products");
    if (!root) return Promise.resolve();
    var label = kind === "template" ? "template" : "plugin";
    var Label = kind === "template" ? "Template" : "Plugin";
    var listEl = document.getElementById("mp-list");
    var statusEl = document.getElementById("mp-status");
    var errorEl = document.getElementById("mp-error");
    var successEl = document.getElementById("mp-success");
    var demoEl = document.getElementById("mp-demo-banner");
    function showError(msg) {
      if (!errorEl) return;
      errorEl.textContent = msg || "";
      errorEl.classList.toggle("hidden", !msg);
    }
    function showSuccess(msg) {
      if (!successEl) return;
      successEl.textContent = msg || "";
      successEl.classList.toggle("hidden", !msg);
    }
    function statusBadge(product) {
      var styles = {
        ACTIVE: "background:#dcfce7;color:#166534",
        INACTIVE: "background:#fef3c7;color:#92400e",
        INSTALLED: "background:#e2e8f0;color:#334155"
      };
      var text = product.status === "ACTIVE" ? "Active"
        : product.status === "INACTIVE" ? "Inactive" : "Installed — not activated";
      if (product.status === "ACTIVE" && product.verificationSource === "demo") {
        text = "Active (demo verification)";
      }
      return '<span style="display:inline-block;border-radius:9999px;padding:2px 10px;' +
        'font-size:12px;font-weight:600;' + (styles[product.status] || styles.INSTALLED) +
        '">' + esc(text) + "</span>";
    }
    function render(data) {
      var products = (data && data.products) || [];
      if (demoEl) demoEl.classList.toggle("hidden", !data || data.verificationMode !== "demo");
      $$("[data-mp-purchase]").forEach(function (a) {
        if (data && data.marketplaceUrl) a.href = data.marketplaceUrl;
      });
      if (statusEl) {
        statusEl.textContent = products.length
          ? products.length + " installed " + label + (products.length === 1 ? "" : "s") + "."
          : "No premium " + label + "s installed yet. Purchase one on the Marketplace, " +
            "download its package ZIP, then upload it below.";
      }
      if (!listEl) return;
      if (!products.length) { listEl.innerHTML = ""; return; }
      listEl.innerHTML = products.map(function (product) {
        var active = product.status === "ACTIVE";
        var meta = [product.slug, "v" + product.version];
        if (product.author) meta.push("by " + product.author);
        var apiKeyLine = product.hasApiKey
          ? '<p class="mt-1 text-sm text-slate-500">API key: ' +
            esc(product.apiKeyMasked || "••••") +
            (product.verificationSource === "demo"
              ? " (demo verification)" : " (verified with the Marketplace)") + "</p>"
          : '<p class="mt-1 text-sm text-slate-500">No API key bound yet.</p>';
        var errorLine = product.lastVerificationError && !active
          ? '<p class="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">' +
            esc(product.lastVerificationError) + "</p>" : "";
        var extraButtons =
          '<button type="button" data-mp-view-settings="' + product.id + '" class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">View Settings</button>' +
          '<button type="button" data-mp-delete="' + product.id + '" data-mp-delete-name="' + esc(product.name) + '" class="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>';
        var controls = active
          ? '<div class="flex flex-wrap gap-2"><button type="button" data-mp-deactivate="' + product.id + '" ' +
            'class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Deactivate</button>' + extraButtons + "</div>"
          : '<label class="block text-sm font-semibold text-slate-700" for="mp-api-key-' +
            product.id + '">API key</label>' +
            '<div class="mt-1 flex flex-wrap gap-2">' +
            '<input id="mp-api-key-' + product.id + '" data-mp-api-key="' + product.id + '" ' +
            'type="password" autocomplete="off" spellcheck="false" ' +
            'placeholder="Paste your API key from the Marketplace" ' +
            'class="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" ' +
            'style="min-width:220px">' +
            '<button type="button" data-mp-toggle-key="' + product.id + '" ' +
            'class="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Show API key</button>' +
            '<button type="button" data-mp-activate="' + product.id + '" ' +
            'class="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Activate</button>' +
            "</div>" +
            '<p class="mt-1 text-sm text-slate-500">Copy the API key from your Marketplace ' +
            "purchase and paste it here. A " + (kind === "template" ? "plugin" : "template") +
            " API key cannot activate this " + label + ".</p>" +
            '<div class="mt-3 flex flex-wrap gap-2">' + extraButtons + "</div>";
        return '<article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">' +
          '<div class="flex flex-wrap items-start justify-between gap-3">' +
          '<div class="min-w-0"><h3 class="text-base font-semibold text-navy">' +
          esc(product.name) + '</h3><p class="mt-1 text-sm text-slate-500">' +
          esc(meta.join(" · ")) + "</p></div>" + statusBadge(product) + "</div>" +
          (product.description
            ? '<p class="mt-2 text-sm text-slate-600">' + esc(product.description) + "</p>" : "") +
          apiKeyLine + errorLine +
          '<div class="mt-4">' + controls + "</div></article>";
      }).join("");
    }
    function refresh() {
      return api("GET", bp("/api/admin/marketplace-products?kind=" + kind)).then(render)
        .then(function () {
          return (kind === "plugin" ? loadPluginAdmin() : loadTemplateAdmin())
            .catch(function () {});
        });
    }
    if (!root.dataset.mpBound) {
      root.dataset.mpBound = "1";
      var uploadForm = document.getElementById("mp-upload-form");
      if (uploadForm) uploadForm.addEventListener("submit", function (e) {
        e.preventDefault();
        showError(""); showSuccess("");
        var fileInput = document.getElementById("mp-upload-file");
        var btn = document.getElementById("mp-upload-btn");
        var file = fileInput && fileInput.files && fileInput.files[0];
        if (!file) { showError("Choose the " + label + " package ZIP you downloaded from the Marketplace."); return; }
        var form = new FormData();
        form.append("kind", kind);
        form.append("file", file);
        if (btn) { btn.disabled = true; btn.textContent = "Uploading…"; }
        fetch(bp("/api/admin/marketplace-products/upload"), {
          method: "POST", credentials: "same-origin",
          headers: { Accept: "application/json" }, body: form
        }).then(function (res) {
          return res.text().then(function (text) {
            var data = null;
            try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
            if (!res.ok) throw new Error((data && data.error) || ("Upload failed (" + res.status + ")"));
            return data;
          });
        }).then(function (data) {
          if (fileInput) fileInput.value = "";
          showSuccess((data && data.message) || (Label + " uploaded."));
          toast(Label + " uploaded");
          return refresh();
        }).catch(function (err) {
          showError(err.message || "Upload failed");
        }).then(function () {
          if (btn) { btn.disabled = false; btn.textContent = "Upload " + Label; }
        });
      });
      root.addEventListener("click", function (e) {
        var toggle = e.target.closest("[data-mp-toggle-key]");
        if (toggle) {
          var input = document.getElementById("mp-api-key-" + toggle.getAttribute("data-mp-toggle-key"));
          if (input) {
            var showing = input.type === "text";
            input.type = showing ? "password" : "text";
            toggle.textContent = showing ? "Show API key" : "Hide API key";
          }
          return;
        }
        var activate = e.target.closest("[data-mp-activate]");
        if (activate) {
          var id = activate.getAttribute("data-mp-activate");
          var keyInput = document.getElementById("mp-api-key-" + id);
          var apiKey = keyInput ? keyInput.value.trim() : "";
          showError(""); showSuccess("");
          if (!apiKey) {
            showError("Paste your API key from the Marketplace first, then click Activate.");
            if (keyInput) keyInput.focus();
            return;
          }
          activate.disabled = true;
          activate.textContent = "Verifying API key…";
          api("POST", bp("/api/admin/marketplace-products/" + id + "/activate"), { apiKey: apiKey })
            .then(function (data) {
              if (keyInput) keyInput.value = "";
              showSuccess((data && data.message) || (Label + " activated."));
              toast(Label + " activated");
              return refresh();
            }).catch(function (err) {
              showError(err.message || "Activation failed");
              return refresh().catch(function () {});
            }).then(function () {
              activate.disabled = false;
              activate.textContent = "Activate";
            });
          return;
        }
        var viewSettings = e.target.closest("[data-mp-view-settings]");
        if (viewSettings) {
          var vsId = viewSettings.getAttribute("data-mp-view-settings");
          var target = document.querySelector(
            '[data-plugin-admin="' + vsId + '"],[data-template-admin="' + vsId + '"]');
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
            target.setAttribute("tabindex", "-1");
            target.focus({ preventScroll: true });
          } else {
            showError("This " + label + " package has no settings definition. " +
              "Upload the current package ZIP from the Marketplace to replace it.");
            var section = document.getElementById(
              kind === "plugin" ? "plugin-admin" : "template-admin");
            if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          return;
        }
        var del = e.target.closest("[data-mp-delete]");
        if (del) {
          var delName = del.getAttribute("data-mp-delete-name") || ("this " + label);
          if (!window.confirm("Delete " + delName + " altogether? Its settings and records on this TownHall will be removed. Your Marketplace purchase and API key remain valid.")) return;
          showError(""); showSuccess("");
          del.disabled = true;
          api("POST", bp("/api/admin/marketplace-products/" +
            del.getAttribute("data-mp-delete") + "/delete"), {})
            .then(function (data) {
              showSuccess((data && data.message) || (Label + " deleted."));
              toast(Label + " deleted");
              return refresh();
            }).catch(function (err) {
              showError(err.message || "Delete failed");
            }).then(function () { del.disabled = false; });
          return;
        }
        var deactivate = e.target.closest("[data-mp-deactivate]");
        if (deactivate) {
          if (!window.confirm("Deactivate this " + label + "? You can activate it again by pasting your API key.")) return;
          showError(""); showSuccess("");
          deactivate.disabled = true;
          api("POST", bp("/api/admin/marketplace-products/" +
            deactivate.getAttribute("data-mp-deactivate") + "/deactivate"), {})
            .then(function (data) {
              showSuccess((data && data.message) || (Label + " deactivated."));
              toast(Label + " deactivated");
              return refresh();
            }).catch(function (err) {
              showError(err.message || "Deactivation failed");
            }).then(function () { deactivate.disabled = false; });
        }
      });
    }
    return refresh().catch(function (err) {
      if (statusEl) statusEl.textContent = "";
      showError(err.message || ("Could not load installed " + label + "s"));
    });
  }
  function loadTemplates() { return loadMarketplaceProducts("template"); }

  /* Activated plugin settings/records (declarative plugin.json). */
  function pluginFieldInput(field, value, prefix) {
    var id = prefix + "-" + field.key;
    var label = '<label class="block text-sm font-semibold text-slate-700" for="' + esc(id) + '">' +
      esc(field.label) + (field.required ? " *" : "") + "</label>";
    var cls = 'class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"';
    if (field.type === "checkbox") {
      return '<label class="flex items-center gap-2 text-sm font-semibold text-slate-700">' +
        '<input id="' + esc(id) + '" data-plugin-field="' + esc(field.key) + '" type="checkbox"' +
        (value ? " checked" : "") + "> " + esc(field.label) + "</label>";
    }
    if (field.type === "select") {
      return "<div>" + label + '<select id="' + esc(id) + '" data-plugin-field="' + esc(field.key) + '" ' + cls + ">" +
        (field.options || []).map(function (o) {
          return '<option value="' + esc(o) + '"' + (o === value ? " selected" : "") + ">" + esc(o) + "</option>";
        }).join("") + "</select></div>";
    }
    if (field.type === "textarea") {
      return "<div>" + label + '<textarea id="' + esc(id) + '" data-plugin-field="' + esc(field.key) +
        '" rows="3" ' + cls + ">" + esc(value == null ? "" : value) + "</textarea></div>";
    }
    var type = field.type === "date" ? "date" : field.type === "email" ? "email"
      : field.type === "url" ? "url" : field.type === "color" ? "color"
      : (field.type === "number" || field.type === "money") ? "number" : "text";
    return "<div>" + label + '<input id="' + esc(id) + '" data-plugin-field="' + esc(field.key) +
      '" type="' + type + '" value="' + esc(value == null ? "" : value) + '" ' + cls + "></div>";
  }
  function readPluginFields(container) {
    var data = {};
    container.querySelectorAll("[data-plugin-field]").forEach(function (el) {
      data[el.getAttribute("data-plugin-field")] =
        el.type === "checkbox" ? el.checked : el.value;
    });
    return data;
  }
  function renderPluginAdmin(product, data) {
    var def = data.definition;
    var settings = def.settings.map(function (s) {
      return pluginFieldInput(s, data.settings[s.key], "ps-" + product.id);
    }).join("");
    var head = def.fields.map(function (f) {
      return '<th class="px-3 py-2 text-left font-semibold">' + esc(f.label) + "</th>";
    }).join("");
    var rows = (data.records || []).map(function (r) {
      return '<tr class="border-t border-slate-100">' + def.fields.map(function (f) {
        var v = r.data ? r.data[f.key] : "";
        return '<td class="px-3 py-2">' + esc(v === true ? "Yes" : v === false ? "No" : v == null ? "" : v) + "</td>";
      }).join("") + '<td class="px-3 py-2 text-slate-500">' + esc(r.source) +
        '</td><td class="px-3 py-2"><button type="button" data-plugin-delete="' + esc(r.id) +
        '" class="font-semibold text-red-600 hover:underline">Delete</button></td></tr>';
    }).join("");
    var addFields = def.fields.map(function (f) {
      return pluginFieldInput(f, "", "pr-" + product.id);
    }).join("");
    return '<article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-plugin-admin="' + esc(product.id) + '">' +
      '<h3 class="text-base font-semibold text-navy">' + esc(product.name) + " settings</h3>" +
      '<p class="mt-1 text-sm text-slate-500">' + esc(def.purpose) +
      (product.status === "ACTIVE"
        ? ' Front-end page: <a class="font-semibold text-brand" href="../plugin.html?slug=' +
          encodeURIComponent(product.slug) + '">plugin.html?slug=' + esc(product.slug) + "</a>"
        : " Not active yet — settings and records go live on its front-end page once you Activate it above.") +
      "</p>" +
      '<div class="mt-4 grid gap-3 sm:grid-cols-2" data-plugin-settings>' + settings + "</div>" +
      '<button type="button" data-plugin-save-settings class="mt-3 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Save settings</button>' +
      '<h4 class="mt-6 text-sm font-semibold text-navy">' + esc(def.recordLabel) + " records</h4>" +
      '<div class="mt-2 overflow-x-auto"><table class="min-w-full text-sm"><thead><tr>' + head +
      '<th class="px-3 py-2 text-left font-semibold">Source</th><th></th></tr></thead><tbody>' +
      (rows || '<tr><td class="px-3 py-2 text-slate-500">No records yet.</td></tr>') +
      "</tbody></table></div>" +
      '<h4 class="mt-6 text-sm font-semibold text-navy">Add ' + esc(def.recordLabel.toLowerCase()) + "</h4>" +
      '<div class="mt-2 grid gap-3 sm:grid-cols-2" data-plugin-new-record>' + addFields + "</div>" +
      '<button type="button" data-plugin-add-record class="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Add record</button>' +
      "</article>";
  }
  function loadPluginAdmin() {
    var host = document.getElementById("mp-plugin-admin");
    if (!host) return Promise.resolve();
    if (!host.dataset.bound) {
      host.dataset.bound = "1";
      host.addEventListener("click", function (e) {
        var article = e.target.closest("[data-plugin-admin]");
        if (!article) return;
        var id = article.getAttribute("data-plugin-admin");
        var save = e.target.closest("[data-plugin-save-settings]");
        var add = e.target.closest("[data-plugin-add-record]");
        var del = e.target.closest("[data-plugin-delete]");
        var done = function (msg) { toast(msg); return loadPluginAdmin(); };
        if (save) {
          api("POST", bp("/api/admin/marketplace-products/" + id + "/plugin"),
            { action: "saveSettings", values: readPluginFields(article.querySelector("[data-plugin-settings]")) })
            .then(function () { return done("Plugin settings saved"); })
            .catch(function (err) { toast(err.message || "Save failed"); });
        } else if (add) {
          api("POST", bp("/api/admin/marketplace-products/" + id + "/plugin"),
            { action: "createRecord", data: readPluginFields(article.querySelector("[data-plugin-new-record]")) })
            .then(function () { return done("Record added"); })
            .catch(function (err) { toast(err.message || "Add failed"); });
        } else if (del) {
          api("POST", bp("/api/admin/marketplace-products/" + id + "/plugin"),
            { action: "deleteRecord", recordId: Number(del.getAttribute("data-plugin-delete")) })
            .then(function () { return done("Record deleted"); })
            .catch(function (err) { toast(err.message || "Delete failed"); });
        }
      });
    }
    return api("GET", bp("/api/admin/marketplace-products?kind=plugin")).then(function (data) {
      var installed = (data && data.products) || [];
      if (!installed.length) {
        host.innerHTML = '<p class="text-sm text-slate-500">No plugins installed yet. Upload a plugin package above; its settings and records will appear here, and go live once you activate it with your API key.</p>';
        return;
      }
      return Promise.all(installed.map(function (p) {
        return api("GET", bp("/api/admin/marketplace-products/" + p.id + "/plugin"))
          .then(function (d) { return renderPluginAdmin(p, d); })
          .catch(function () { return ""; });
      })).then(function (html) { host.innerHTML = html.join(""); });
    }).catch(function () {});
  }

  /* Installed template palette/layout/content settings
     (declarative template.json). Editable before activation;
     applied to the public site while the template is Active. */
  function renderTemplateAdmin(product, data) {
    var def = data.definition;
    var palette = data.palette || def.palette;
    var swatches = ["primary", "accent", "background", "ink", "surface"].map(function (key) {
      return '<div class="flex items-center gap-2"><span aria-hidden="true" style="display:inline-block;width:22px;height:22px;border-radius:6px;border:1px solid #cbd5e1;background:' +
        esc(palette[key]) + '"></span><span class="text-sm text-slate-600">' +
        esc(key) + " " + esc(palette[key]) + "</span></div>";
    }).join("");
    var layoutBits = [def.layout.variant];
    if (def.layout.hero) layoutBits.push("hero: " + def.layout.hero);
    if (def.layout.navigation) layoutBits.push("navigation: " + def.layout.navigation);
    if (def.layout.radius) layoutBits.push("radius: " + def.layout.radius);
    var settings = def.settingFields.map(function (f) {
      return pluginFieldInput(f, data.settings[f.key], "ts-" + product.id);
    }).join("");
    return '<article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-template-admin="' + product.id + '">' +
      '<h3 class="text-base font-semibold text-navy">' + esc(product.name) + " settings</h3>" +
      '<p class="mt-1 text-sm text-slate-500">' +
      (product.status === "ACTIVE"
        ? "Active — this palette, layout and these content settings are applied to the public site. The admin panel keeps its original blue."
        : "Not active yet — settings are saved here and apply to the public site once you Activate this template above. Only one template can be Active at a time.") +
      "</p>" +
      '<h4 class="mt-4 text-sm font-semibold text-navy">Palette</h4>' +
      '<div class="mt-2 flex flex-wrap gap-x-5 gap-y-2">' + swatches + "</div>" +
      '<h4 class="mt-4 text-sm font-semibold text-navy">Layout</h4>' +
      '<p class="mt-1 text-sm text-slate-600">' + esc(layoutBits.join(" · ")) +
      (def.layout.description ? " — " + esc(def.layout.description) : "") + "</p>" +
      '<p class="mt-1 text-sm text-slate-600">Headings: ' + esc(def.typography.headings) +
      "<br>Body: " + esc(def.typography.body) + "</p>" +
      (def.sections.length
        ? '<p class="mt-1 text-sm text-slate-600">Sections: ' + esc(def.sections.join(", ")) + "</p>" : "") +
      (def.nav.length
        ? '<p class="mt-1 text-sm text-slate-600">Navigation: ' +
          esc(def.nav.map(function (n) { return n.label; }).join(", ")) + "</p>" : "") +
      (settings
        ? '<h4 class="mt-4 text-sm font-semibold text-navy">Content settings</h4>' +
          '<div class="mt-2 grid gap-3 sm:grid-cols-2" data-template-settings>' + settings + "</div>" +
          '<button type="button" data-template-save-settings class="mt-3 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Save settings</button>'
        : '<p class="mt-4 text-sm text-slate-500">This template declares no editable content settings.</p>') +
      "</article>";
  }
  function loadTemplateAdmin() {
    var host = document.getElementById("mp-template-admin");
    if (!host) return Promise.resolve();
    if (!host.dataset.bound) {
      host.dataset.bound = "1";
      host.addEventListener("click", function (e) {
        var article = e.target.closest("[data-template-admin]");
        if (!article) return;
        var save = e.target.closest("[data-template-save-settings]");
        if (!save) return;
        var id = article.getAttribute("data-template-admin");
        save.disabled = true;
        api("POST", bp("/api/admin/marketplace-products/" + id + "/template"),
          { action: "saveSettings", values: readPluginFields(article.querySelector("[data-template-settings]")) })
          .then(function (data) {
            toast((data && data.message) || "Template settings saved");
            return loadTemplateAdmin();
          })
          .catch(function (err) { toast(err.message || "Save failed"); })
          .then(function () { save.disabled = false; });
      });
    }
    return api("GET", bp("/api/admin/marketplace-products?kind=template")).then(function (data) {
      var installed = (data && data.products) || [];
      if (!installed.length) {
        host.innerHTML = '<p class="text-sm text-slate-500">No templates installed yet. Upload a template package below; its palette, layout and content settings will appear here.</p>';
        return;
      }
      return Promise.all(installed.map(function (p) {
        return api("GET", bp("/api/admin/marketplace-products/" + p.id + "/template"))
          .then(function (d) { return renderTemplateAdmin(p, d); })
          .catch(function (err) {
            return '<article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-template-admin="' + p.id + '">' +
              '<h3 class="text-base font-semibold text-navy">' + esc(p.name) + " settings</h3>" +
              '<p class="mt-1 text-sm text-slate-500">' +
              esc(err.message || "This template package has no template.json definition.") +
              "</p></article>";
          });
      })).then(function (html) { host.innerHTML = html.join(""); });
    }).catch(function () {});
  }

  function loadPlugins() { return loadMarketplaceProducts("plugin"); }

  /* ---------------- page dispatch ---------------- */
  var LOADERS = {
    "index.html": loadOverview,
    "petitions.html": loadPetitions,
    "categories.html": loadCategories,
    "roadmap.html": loadRoadmap,
    "meetings.html": loadMeetings,
    "blog.html": loadBlog,
    "about-us.html": loadAboutUs,
    "policies.html": loadPolicies,
    "notifications.html": loadNotifications,
    "members.html": loadMembers,
    "roles.html": loadRoles,
    "comments.html": loadComments,
    "moderation.html": loadModeration,
    "forums.html": loadForums,
    "projects.html": loadProjects,
    "pms.html": loadPms,
    "reports.html": loadReports,
    "security.html": loadSecurity,
    "settings.html": loadSettings,
    "logo.html": loadStyles,
    "navigation.html": loadNavigation,
    "header-footer.html": loadHeaderFooter,
    "theme.html": loadTheme,
    "create-ticket.html": loadCreateTicket,
    "tickets.html": loadTickets,
    "ticket-settings.html": loadTicketSettings,
    "newsletter.html": loadNewsletterList,
    "newsletter-settings.html": loadNewsletterSettings,
    "templates.html": loadTemplates,
    "plugins.html": loadPlugins
  };
  function loadPage() {
    var loader = LOADERS[page];
    if (!loader) return Promise.resolve();
    return loader().catch(function (err) {
      fail(err, "Could not load data");
    });
  }
  function run(promise) {
    return Promise.resolve(promise).catch(function (err) { fail(err); });
  }
  function reloadAfter(promise, message, rollback) {
    return promise.then(function (result) {
      if (message) toast(message);
      backgroundReload();
      return result;
    }).catch(function (err) {
      if (rollback) rollback();
      throw err;
    });
  }

  /* ---------------- click handling (capture) ---------------- */
  function fillMeetingZoomFields(meeting) {
    /* runs after the template's inline openForm() */
    setTimeout(function () {
      var create = document.getElementById("meeting-create-zoom");
      var manual = document.getElementById("meeting-manual-zoom-input");
      var existing = document.getElementById("meeting-zoom-existing");
      if (!create && !manual) return;
      if (manual) manual.value = meeting ? (meeting.manualZoomJoinUrl || "") : "";
      showError("meeting-manual-zoom-error", "");
      var hasZoom = !!(meeting && meeting.zoomJoinUrl);
      var isPast = !!(meeting && (meeting.status === "completed" ||
        (meeting.startsAt && new Date(meeting.startsAt).getTime() < Date.now() - 86400000)));
      /* Editing a past meeting must not spawn a Zoom meeting for it;
         the admin can still tick the box deliberately. */
      if (create) create.checked = !hasZoom && !isPast;
      if (existing) {
        existing.textContent = hasZoom
          ? "This meeting already has a Zoom meeting; its Launch Zoom Meeting link is kept."
          : "";
        existing.classList.toggle("hidden", !hasZoom);
      }
    }, 0);
  }
  function fillMeetingForm(meeting) {
    /* Runs after the template inline script opens the form (capture-phase
       recordEditing + setTimeout), so API values win over the card/row
       copy the inline script prefilled from — this is what makes Edit on
       a past-meeting row show its real agenda/location/Zoom fields. */
    if (!meeting) return;
    setTimeout(function () {
      var modal = document.getElementById("meeting-form-modal");
      if (!modal) return;
      var set = function (id, v) {
        var el = document.getElementById(id);
        if (el) el.value = v == null ? "" : v;
      };
      var heading = document.getElementById("meeting-form-title");
      if (heading) heading.textContent = "Edit Meeting";
      var save = document.getElementById("meeting-save-btn");
      if (save) save.textContent = "Save Changes";
      set("meeting-title-input", meeting.title || "");
      set("meeting-date-input", meeting.date || "");
      set("meeting-time-input", meeting.time || "");
      set("meeting-location-input", meeting.location || "");
      var agenda = document.getElementById("meeting-agenda-input");
      if (agenda) {
        agenda.value = (meeting.agenda || []).join("\n");
        /* inline script re-renders its agenda-item list on "input" */
        agenda.dispatchEvent(new Event("input", { bubbles: true }));
      }
      set("meeting-agenda-add-input", "");
      showError("meeting-title-error", "");
      showError("meeting-date-error", "");
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }, 0);
    fillMeetingZoomFields(meeting);
  }
  function recordEditing(e) {
    var t = e.target;
    var btn = t.closest ? t.closest("button, a") : null;
    if (!btn) return;
    var id = rowId(btn);
    if (btn.id === "new-petition-btn") state.editing.petition = null;
    else if (btn.id === "new-post-btn") {
      state.editing.post = null; resetFeaturedImageField("");
      /* inline openForm() clears the hidden field after this capture
         handler; load the (empty) editor from it on the next tick */
      setTimeout(syncEditorFromField, 0);
    }
    else if (btn.id === "add-member-btn") state.editing.member = null;
    else if (btn.id === "new-project-btn") state.editing.project = null;
    else if (btn.id === "schedule-meeting-btn") {
      state.editing.meeting = null;
      fillMeetingZoomFields(null);
    }
    else if (btn.id === "petition-detail-edit") state.editing.petition = state.lastPetition;
    else if (btn.id === "member-detail-edit") state.editing.member = state.lastMember;
    else if (btn.id === "project-detail-edit") state.editing.project = state.lastProject;
    else if (btn.id === "meeting-detail-edit") {
      if (state.lastMeetingKind === "card") {
        state.editing.meeting = state.lastMeeting;
        fillMeetingForm(findItem("meetings", state.lastMeeting));
      }
      else state.minutesMeeting = state.lastMeeting;
    }
    else if (btn.hasAttribute("data-edit") && id) {
      if (page === "petitions.html") state.editing.petition = id;
      else if (page === "blog.html") {
        state.editing.post = id;
        var editingPost = findItem("posts", id);
        resetFeaturedImageField(editingPost ? editingPost.image : "");
        /* inline openForm() fills the hidden field from row._post;
           render that body (HTML or legacy plain text) in the editor */
        setTimeout(syncEditorFromField, 0);
      }
      else if (page === "members.html") state.editing.member = id;
      else if (page === "projects.html") state.editing.project = id;
    }
    else if (btn.hasAttribute("data-view") && id) {
      if (page === "petitions.html") state.lastPetition = id;
      else if (page === "members.html") { state.lastMember = id; fetchMemberDetail(id, btn.closest("tr")); }
      else if (page === "projects.html") state.lastProject = id;
    }
    else if (btn.hasAttribute("data-view-meeting") && id) {
      state.lastMeeting = id;
      state.lastMeetingKind = btn.closest("article") ? "card" : "row";
      var viewed = findItem("meetings", id);
      setTimeout(function () {
        var extra = document.getElementById("meeting-detail-extra");
        if (!extra || !viewed || !viewed.joinUrl) return;
        var old = extra.parentNode.querySelector("[data-zoom-launch]");
        if (old) old.remove();
        var link = zoomLaunchLink(viewed,
          state.lastMeetingKind === "card" ? "Join Meeting" : "Launch Zoom Meeting");
        link.className = BTN_BRAND + " mt-3 inline-block";
        extra.parentNode.insertBefore(link, extra.nextSibling);
      }, 0);
    }
    else if (btn.hasAttribute("data-edit-meeting") && id) {
      state.editing.meeting = id;
      fillMeetingForm(findItem("meetings", id));
    }
    else if (btn.hasAttribute("data-edit-minutes") && id) state.minutesMeeting = id;
    else if (btn.classList.contains("edit-item") && id) state.editing.roadmap = id;
    else if (btn.id === "roadmap-cancel") state.editing.roadmap = null;
    else if (btn.hasAttribute("data-edit-policy")) {
      var slugKey = btn.getAttribute("data-edit-policy");
      state.currentPolicy = slugKey;
      /* inline script loads its baked-in copy first; overwrite with API data */
      setTimeout(function () {
        var p = state.policies[slugKey];
        if (p) fillPolicyEditor(p, false);
      }, 0);
    }
  }

  function fetchMemberDetail(id, row) {
    api("GET", bp("/api/admin/members/") + encodeURIComponent(id)).then(function (data) {
      var member = entityFrom(data, ["member"]);
      var view = memberView(Object.assign({}, member, { votingHistory: data.votingHistory || [] }));
      if (row && row._member) {
        row._member.history = view.history;
        if (view.experience) row._member.experience = view.experience;
      }
      var list = document.getElementById("member-detail-history");
      if (list && String(state.lastMember) === String(id)) {
        list.innerHTML = view.history.length ? view.history.map(function (h) {
          var yes = h.vote === "Yes";
          return '<li class="flex items-center gap-3 py-2"><span class="min-w-0 flex-1 truncate text-slate-600">I petition to ' +
            esc(h.petition) + '</span><span class="inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ' +
            (yes ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700") + '">' + h.vote + "</span></li>";
        }).join("") : '<li class="py-2 text-slate-400">No votes cast yet.</li>';
      }
      var exp = document.getElementById("member-detail-experience");
      if (exp && view.experience && String(state.lastMember) === String(id)) exp.textContent = view.experience;
    }).catch(function () { /* list data already shown */ });
  }
  function handleDataAction(btn) {
    var action = btn.getAttribute("data-action");
    var target = btn.getAttribute("data-target-status");
    var id = rowId(btn);
    var label = (btn.closest("[data-label]") || {}).getAttribute ?
      btn.closest("[data-label]").getAttribute("data-label") : "";
    var row = btn.closest ? btn.closest("tr, li") : null;

    if (page === "index.html" && (action === "approve" || action === "flag")) {
      return petitionStatus(id, action === "approve" ? "active" : "flagged",
        action === "approve" ? "approved" : "flagged for moderation", btn);
    }
    if (page === "petitions.html") {
      if (action === "delete") {
        if (!window.confirm('Delete "' + (label || "this petition") +
          '"? This removes the petition from the admin list and the public listings.'))
          return Promise.resolve();
        return reloadAfter(api("DELETE", bp("/api/admin/petitions/") + encodeURIComponent(id)),
          (label || "Petition") + " — deleted", removeRowLive(btn.closest("tr")));
      }
      if (action === "reject" && !window.confirm("Reject this petition?")) return Promise.resolve();
      var verb = action === "approve"
        ? (target === "passed" ? "approved and marked Passed"
          : "approved and now Active on the public listings")
        : action === "flag" ? "flagged for moderation and removed from the public listings"
        : PETITION_LABEL[target] ? ("status set to " + PETITION_LABEL[target]) : undefined;
      return petitionStatus(id, target, verb, btn);
    }
    if (page === "blog.html") {
      var post = findItem("posts", id);
      if (action === "delete") {
        if (!window.confirm("Delete this post permanently?")) return Promise.resolve();
        return reloadAfter(apiTry("DELETE", [bp("/api/admin/blog/") + encodeURIComponent(id)]), "Post deleted", removeRowLive(row));
      }
      if (action === "feature") {
        var featured = !(post && post.featured);
        if (post) post.featured = featured;
        var rbFeature = snapshotRow(row);
        btn.textContent = featured ? "Unfeature" : "Feature";
        var titleP = row && cells(row)[0] && cells(row)[0].querySelector("p");
        if (titleP) {
          var badge = titleP.querySelector("span");
          if (featured && !badge) titleP.innerHTML += ' <span class="ml-1 inline-flex items-center rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Featured</span>';
          if (!featured && badge) badge.remove();
        }
        return reloadAfter(api("PATCH", bp("/api/admin/blog/") + encodeURIComponent(id), { featured: featured }),
          featured ? "Post featured in the blog hero" : "Post removed from featured",
          function () { if (post) post.featured = !featured; rbFeature(); });
      }
      return reloadAfter(api("PATCH", bp("/api/admin/blog/") + encodeURIComponent(id),
        { status: target.toUpperCase(), published: target === "published" }),
        (label || "Post") + " — status set to " + titleCase(target),
        paintRowStatus(row, target, titleCase(target)));
    }
    if (page === "members.html") {
      var member = findItem("members", id);
      if (action === "promote") {
        var order = ["MEMBER", "MODERATOR", "BOARD", "ADMIN"];
        var next = order[Math.min(order.indexOf(member ? member.role : "MEMBER") + 1, order.length - 1)];
        var prevRole = member && member.role;
        if (member) member.role = next;
        var rbRole = snapshotRow(row);
        if (row) $$("td, span, p", row).forEach(function (el) {
          if (el.children.length === 0 && el.textContent.trim() === roleLabel(prevRole))
            el.textContent = roleLabel(next);
        });
        return reloadAfter(api("PATCH", bp("/api/admin/members/") + encodeURIComponent(id), { role: next }),
          (member ? member.name : "Member") + " promoted to " + roleLabel(next),
          function () { if (member) member.role = prevRole; rbRole(); });
      }
      return reloadAfter(api("PATCH", bp("/api/admin/members/") + encodeURIComponent(id),
        { status: target.toUpperCase(), suspended: target === "suspended" }),
        (member ? member.name : "Member") + " — status set to " + titleCase(target),
        paintRowStatus(row, target, titleCase(target)));
    }
    if (page === "comments.html" || page === "moderation.html") {
      if (String(id).indexOf("forum-report-") === 0) {
        return reloadAfter(
          api("PATCH", bp("/api/admin/forum-reports/") +
            encodeURIComponent(String(id).slice("forum-report-".length)),
            { status: action === "approve" ? "REVIEWED" : "DISMISSED" }),
          action === "approve" ? "Forum report marked reviewed" : "Forum report dismissed",
          paintRowStatus(row, target || (action === "approve" ? "approved" : "removed"),
            action === "approve" ? "Reviewed" : "Dismissed"));
      }
      var body = { status: target === "removed" ? "REJECTED" : target.toUpperCase(), action: action };
      if (action === "warn") { body.status = "PENDING"; body.warned = true; }
      return reloadAfter(api("PATCH", bp("/api/admin/comments/") + encodeURIComponent(id), body),
        action === "warn" ? "Warning issued to author — status set to Pending" :
          "Comment " + (action === "approve" ? "approved" : "removed"),
        paintRowStatus(row, action === "warn" ? "pending" : target,
          action === "warn" ? "Pending" : titleCase(target)));
    }
    if (page === "meetings.html" && action === "publish-minutes") {
      var meeting = findItem("meetings", id);
      return reloadAfter(api("PATCH", bp("/api/admin/meetings/") + encodeURIComponent(id),
        { minutes: meeting ? meeting.minutes : undefined, status: "COMPLETED" }),
        "Minutes published", paintRowStatus(row, "completed", "Completed"));
    }
    if (page === "projects.html") {
      var project = findItem("projects", id);
      var pbody = { status: PROJECT_API[target] || target.toUpperCase() };
      if (target === "completed") pbody.progress = 100;
      var rbProject = paintRowStatus(row, target, PROJECT_LABEL[target] || titleCase(target));
      if (target === "completed" && row) {
        var bar = row.querySelector('div[style*="width"]');
        if (bar) bar.style.width = "100%";
        $$("span", row).forEach(function (el) {
          if (/^\d+%$/.test(el.textContent.trim())) el.textContent = "100%";
        });
      }
      return reloadAfter(api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(id), pbody),
        (project ? project.name : "Project") + " — status set to " + (PROJECT_LABEL[target] || titleCase(target)),
        rbProject);
    }
    if (page === "pms.html" && (action === "start" || action === "complete")) {
      return reloadAfter(api("PATCH", bp("/api/admin/pms"),
        { type: "backlog", id: Number(id) || id, status: PMS_API[target] || target.toUpperCase() }),
        (label || "Item") + " — status set to " + (PMS_LABEL[target] || titleCase(target)),
        paintRowStatus(row, target, PMS_LABEL[target] || titleCase(target)));
    }
    if (page === "reports.html" && action === "export") {
      return exportReport(btn.getAttribute("data-format") === "pdf" ? "pdf" : "csv");
    }
    if (page === "reports.html" && action === "print-report") {
      window.print();
      return Promise.resolve();
    }
    if (page === "security.html" && (action === "approve" || action === "deny")) {
      var status = action === "approve" ? "APPROVED" : "REJECTED";
      return reloadAfter(api("PATCH", bp("/api/admin/security/deactivations/") + encodeURIComponent(id),
        { status: status, decision: action === "approve" ? "APPROVED" : "DENIED" }),
        "Deactivation request " + (action === "approve" ? "approved" : "denied") +
          (label ? " for " + label : ""),
        paintRowStatus(row, action === "approve" ? "approved" : "rejected",
          action === "approve" ? "Approved" : "Denied"));
    }
    if (page === "settings.html" && action === "style-custom-save") return saveStyleCustom();
    if (page === "logo.html" && action === "style-logo-upload") return uploadStyleLogo("primary");
    if (page === "logo.html" && action === "style-logo-remove") return removeStyleLogo("primary");
    if (page === "logo.html" && action === "style-footer-logo-upload") return uploadStyleLogo("footer");
    if (page === "logo.html" && action === "style-footer-logo-remove") return removeStyleLogo("footer");
    if (page === "settings.html" && action === "style-reset") return resetStyles();
    if (page === "settings.html" && action === "zoom-save") return saveZoomSettings();
    if (page === "settings.html" && action === "zoom-test") return testZoomSettings();
    if (page === "settings.html" && action === "save") {
      return saveSettings(null, "Settings saved");
    }
    if (page === "settings.html" && (action === "delete-demo-data" || action === "reset-data")) {
      var typed = window.prompt(
        "Delete ALL demo data? Petitions, votes, blog posts, comments, " +
        "meetings, forum threads, projects, sprints and demo member " +
        "accounts will be permanently deleted. Your administrator " +
        "account, site settings, policy pages and categories are kept. " +
        "This cannot be undone — back up first.\n\nType DELETE to confirm:");
      if (typed !== "DELETE") { toast("Demo data deletion cancelled"); return Promise.resolve(); }
      return api("POST", bp("/api/admin/demo-data"), { confirm: "DELETE" })
        .then(function (d) {
          var total = Object.keys(d.deleted || {}).reduce(function (n, k) { return n + (d.deleted[k] || 0); }, 0);
          toast("Demo data deleted (" + total + " records). Reloading…");
          window.setTimeout(function () { window.location.reload(); }, 900);
        })
        .catch(function (err) { toast(err.message || "Could not delete demo data"); });
    }
    return null;
  }

  function exportReport(format) {
    return fetch(bp("/api/admin/reports/export?format=") + format, { credentials: "same-origin" }).then(function (res) {
      if (!res.ok) throw new Error("Export failed (" + res.status + ")");
      var disposition = res.headers.get("Content-Disposition") || "";
      var match = disposition.match(/filename="?([^";]+)"?/);
      return res.blob().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = match ? match[1] : "townhall-report." + format;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        toast(format.toUpperCase() + " export downloaded");
      });
    });
  }

  function handleToggle(btn) {
    var on = !toggleOn(btn);
    var id = rowId(btn);
    var label = btn.getAttribute("data-toggle-label") || btn.getAttribute("aria-label") || "Setting";
    function optimistic(promise, message, toastOptions) {
      setToggle(btn, on);
      return promise.then(function () { if (message) toast(message, toastOptions); })
        .catch(function (err) { setToggle(btn, !on); throw err; });
    }
    if (page === "categories.html") {
      return optimistic(api("PATCH", bp("/api/admin/categories/") + encodeURIComponent(id), { enabled: on })
        .then(function () { recountStatusStats(); backgroundReload(); }), label + " turned " + (on ? "on" : "off"));
    }
    if (page === "notifications.html") {
      return optimistic(apiTry("PATCH",
        [bp("/api/admin/notifications/templates/") + encodeURIComponent(id),
         bp("/api/admin/notifications/") + encodeURIComponent(id)], { enabled: on })
          .then(function () { backgroundReload(); }),
        label + " turned " + (on ? "on" : "off"));
    }
    if (page === "policies.html" && btn.hasAttribute("data-policy-toggle")) {
      var slugKey = btn.getAttribute("data-policy-toggle");
      var policyRow = btn.closest("tr, li");
      var rbPolicy = paintRowStatus(policyRow, on ? "published" : "draft", on ? "Published" : "Draft");
      return optimistic(api("PATCH", bp("/api/admin/policies/") + encodeURIComponent(slugKey), { published: on })
        .then(function () { backgroundReload(); }), (btn.getAttribute("data-policy-name") || "Policy") + (on ? " published" : " unpublished"))
        .catch(function (err) { rbPolicy(); throw err; });
    }
    if (page === "roles.html" && btn.hasAttribute("data-permission")) {
      if (btn.getAttribute("data-role") === "ADMIN" || btn.disabled) return Promise.resolve();
      return optimistic(api("PATCH", bp("/api/admin/roles"), {
        role: btn.getAttribute("data-role"),
        permission: btn.getAttribute("data-permission"),
        allowed: on
      }), label + " turned " + (on ? "on" : "off"));
    }
    if (btn.id === "zoom-enabled-toggle") {
      return optimistic(Promise.resolve(),
        "Zoom " + (on ? "enabled" : "disabled") + " — click Save Zoom Settings to apply");
    }
    if (page === "settings.html" || page === "security.html") {
      var key = SETTING_TOGGLES[slug(btn.getAttribute("aria-label") || label)];
      if (key) {
        var extra = {}; extra[key] = on;
        /* Turning the two-factor requirement off: confirm with a
           notification centred at the top of the screen. */
        var toastOptions = key === "two_factor_required_for_admins" && !on
          ? { position: "top-center" } : undefined;
        return optimistic(saveSettings(extra), label + " turned " + (on ? "on" : "off"), toastOptions);
      }
    }
    return null;
  }

  function handleMove(btn) {
    var row = btn.closest("tr");
    var tbody = row && row.parentNode;
    if (!row || !tbody) return Promise.resolve();
    var up = btn.classList.contains("move-up");
    var sibling = up ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return Promise.resolve();
    if (up) tbody.insertBefore(row, sibling); else tbody.insertBefore(sibling, row);
    var collection = page === "categories.html" ? "categories" : "roadmap";
    $$("tr", tbody).forEach(function (r, i) {
      var num = r.querySelector(".priority-num");
      if (num) num.textContent = i + 1;
      var upBtn = r.querySelector(".move-up"), downBtn = r.querySelector(".move-down");
      var rows = $$("tr", tbody);
      if (upBtn) { upBtn.disabled = i === 0; upBtn.classList.toggle("opacity-40", i === 0); }
      if (downBtn) { downBtn.disabled = i === rows.length - 1; downBtn.classList.toggle("opacity-40", i === rows.length - 1); }
    });
    return persistOrder(collection, tbody).then(function () {
      toast(collection === "categories" ? "Category order saved" : "Roadmap order saved");
      backgroundReload();
    }).catch(function (err) {
      if (up) tbody.insertBefore(sibling, row); else tbody.insertBefore(row, sibling);
      throw err;
    });
  }

  document.addEventListener("click", function (e) {
    recordEditing(e);
    var btn = e.target.closest ? e.target.closest("button, [data-cycle-status]") : null;
    var handled = null;
    if (!btn) {
      var taskPill = e.target.closest ? e.target.closest("#project-detail-tasks li span:last-child") : null;
      if (taskPill) {
        e.preventDefault(); e.stopPropagation();
        run(cycleTaskStatus(taskPill));
      }
      return;
    }

    if (btn.id === "petition-detail-approve" || btn.id === "petition-detail-flag" || btn.id === "petition-detail-close") {
      var current = findItem("petitions", state.lastPetition);
      if (btn.id === "petition-detail-close") {
        /* Delete Petition (was Close Petition) */
        handled = window.confirm('Delete "' + (current ? current.title : "this petition") +
          '"? This removes the petition from the admin list and the public listings.')
          ? reloadAfter(api("DELETE", bp("/api/admin/petitions/") + encodeURIComponent(state.lastPetition)),
              (current ? current.title : "Petition") + " — deleted",
              removeRowLive($$("#petitions-table tbody tr[data-id]").filter(function (r) {
                return String(r.getAttribute("data-id")) === String(state.lastPetition);
              })[0]))
              .then(function () { closeModal("petition-detail-modal"); })
          : Promise.resolve();
      } else {
        var status = btn.id === "petition-detail-flag" ? "flagged" :
          (current && current.status === "active" ? "passed" : "active");
        /* Keep the modal open: pill, button, row and counts update
           in place so the new status is visible immediately. */
        handled = petitionStatus(state.lastPetition, status,
          status === "passed" ? "approved and marked Passed" :
            status === "active" ? "approved and now Active on the public listings" :
            "flagged for moderation and removed from the public listings", btn);
      }
    } else if (btn.id === "minutes-publish-btn") {
      handled = saveMinutes(true);
    } else if (btn.id === "project-task-add-btn") {
      handled = addProjectTask();
    } else if (btn.hasAttribute("data-edit-release")) {
      fillReleaseForm(findItem("releases", rowId(btn)));
      handled = Promise.resolve();
    } else if (btn.hasAttribute("data-delete-release")) {
      handled = deleteRelease(btn);
    } else if (btn.hasAttribute("data-cycle-status")) {
      handled = cyclePmsStatus(btn);
    } else if (btn.closest("#project-detail-tasks") && btn.tagName !== "BUTTON") {
      handled = cycleTaskStatus(btn);
    } else if (btn.hasAttribute("data-category-delete")) {
      handled = deleteCategory(btn);
    } else if (page === "members.html" && btn.hasAttribute("data-change-password") && rowId(btn)) {
      openMemberPassword(rowId(btn));
      handled = Promise.resolve();
    } else if (btn.id === "member-detail-password" && state.lastMember) {
      openMemberPassword(state.lastMember);
      handled = Promise.resolve();
    } else if (btn.hasAttribute("data-style-font")) {
      handled = saveStyleFont(btn.getAttribute("data-style-font"));
    } else if (btn.hasAttribute("data-style-preset")) {
      handled = saveStylePreset(btn.getAttribute("data-style-preset"));
    } else if (btn.hasAttribute("data-action")) {
      handled = handleDataAction(btn);
    } else if (btn.hasAttribute("data-toggle") && btn.id !== "post-featured-toggle") {
      handled = handleToggle(btn);
    } else if (btn.classList.contains("pin-comment")) {
      var comment = findItem("comments", rowId(btn));
      var pinned = !(comment && comment.pinned);
      if (comment) comment.pinned = pinned;
      btn.textContent = pinned ? "Unpin" : "Pin";
      handled = reloadAfter(api("PATCH", bp("/api/admin/comments/") + encodeURIComponent(rowId(btn)), { pinned: pinned }),
        pinned ? "Comment pinned to the top of its thread" : "Comment unpinned",
        function () { if (comment) comment.pinned = !pinned; btn.textContent = pinned ? "Pin" : "Unpin"; });
    } else if (btn.classList.contains("move-up") || btn.classList.contains("move-down")) {
      handled = handleMove(btn);
    } else if (btn.classList.contains("save-rename")) {
      handled = saveRename(btn);
    } else if (btn.hasAttribute("data-priority")) {
      handled = raisePriority(btn);
    } else if (btn.hasAttribute("data-revoke")) {
      handled = reloadAfter(api("POST",
        bp("/api/admin/security/sessions/") + encodeURIComponent(rowId(btn)) + "/revoke", {}),
        "Session revoked for " + (btn.getAttribute("data-member") || "member"),
        removeRowLive(btn.closest("tr, li")));
    }

    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      run(handled);
    }
  }, true);

  function deleteCategory(btn) {
    var id = rowId(btn);
    var cat = findItem("categories", id) || {};
    var name = cat.name || "this category";
    var count = countOf(cat, ["petitionCount", "petitions"]);
    var fallback = (state.categories || []).filter(function (c) {
      return String(c.id) !== String(id) && c.enabled !== false && slug(c.name) !== "featured";
    })[0] || (state.categories || []).filter(function (c) {
      return String(c.id) !== String(id) && c.enabled !== false;
    })[0] || (state.categories || []).filter(function (c) {
      return String(c.id) !== String(id);
    })[0];
    var message = 'Delete the "' + name + '" category?';
    if (count > 0) {
      if (!fallback) {
        toast("This is the last category; its petitions have nowhere to move. Create another category first.");
        return Promise.resolve();
      }
      message += " Its " + count + (count === 1 ? " petition" : " petitions") +
        " will move to \"" + fallback.name + "\" (petitions are not deleted).";
    }
    if (!window.confirm(message)) return Promise.resolve();
    return api("DELETE", bp("/api/admin/categories/") + encodeURIComponent(id))
      .then(function (r) {
        toast('Category "' + name + '" deleted' +
          (r && r.petitionsMoved ? "; " + r.petitionsMoved + " petition(s) moved to " +
            (r.movedTo ? r.movedTo.name : "another category") : ""));
        backgroundReload();
      });
  }
  function saveRename(btn) {
    var row = btn.closest("tr");
    var input = row && row.querySelector(".rename-input");
    var name = input ? input.value.trim() : "";
    if (!name) { toast("Category name cannot be empty"); if (input) input.focus(); return Promise.resolve(); }
    return reloadAfter(api("PATCH", bp("/api/admin/categories/") + encodeURIComponent(rowId(btn)), { name: name }),
      "Category renamed to " + name);
  }
  function raisePriority(btn) {
    var item = findItem("backlog", rowId(btn));
    var order = ["Low", "Medium", "High"];
    var current = item ? item.priority : "Medium";
    var next = order[Math.min(order.indexOf(current) + 1, order.length - 1)];
    var nextNum = Math.min(10, (item ? item.priorityNum : 0) + 3);
    return reloadAfter(api("PATCH", bp("/api/admin/pms"),
      { type: "backlog", id: Number(rowId(btn)) || rowId(btn), priority: nextNum }),
      (btn.getAttribute("data-code") || "Item") + " priority set to " + next);
  }
  function cyclePmsStatus(pill) {
    var kind = pill.getAttribute("data-cycle-status");
    var id = rowId(pill);
    var items = kind === "sprint" ? state.items.sprints : state.items.releases;
    var item = (items || []).filter(function (x) { return String(x.id) === String(id); })[0];
    var order = kind === "release" ? ["scheduled", "completed"] : ["scheduled", "in-progress", "completed"];
    var current = normStatus(item && item.status, PMS_STATUS, "scheduled");
    if (order.indexOf(current) === -1) current = "scheduled";
    var next = order[(order.indexOf(current) + 1) % order.length];
    return reloadAfter(api("PATCH", bp("/api/admin/pms"),
      { type: kind, id: Number(id) || id, status: (kind === "sprint" ? SPRINT_API : RELEASE_API)[next] }),
      (kind === "sprint" ? "Sprint" : "Release") + " status set to " + PMS_LABEL[next]);
  }
  function saveMinutes(publish) {
    var input = document.getElementById("minutes-input");
    var text = input ? input.value.trim() : "";
    showError("minutes-error", text ? "" : "Minutes cannot be empty.");
    if (!text) { toast("Minutes cannot be empty"); return Promise.resolve(); }
    var id = state.minutesMeeting;
    return api("PATCH", bp("/api/admin/meetings/") + encodeURIComponent(id), {
      minutes: text, status: publish ? "COMPLETED" : "SCHEDULED"
    }).then(function () {
      closeModal("minutes-form-modal");
      toast(publish ? "Minutes published" : "Minutes saved as draft");
      backgroundReload(); return;
    });
  }
  function cycleTaskStatus(pill) {
    var li = pill.closest("li");
    var list = document.getElementById("project-detail-tasks");
    if (!li || !list) return Promise.resolve();
    var idx = Array.prototype.indexOf.call(list.querySelectorAll("li"), li);
    var project = findItem("projects", state.lastProject);
    if (!project) return Promise.resolve();
    var order = ["TODO", "IN_PROGRESS", "DONE"];
    function nextStatus(current) {
      var cur = taskStatusSlug(current);
      var apiCur = cur === "done" ? "DONE" : cur === "in-progress" ? "IN_PROGRESS" : "TODO";
      return order[(order.indexOf(apiCur) + 1) % order.length];
    }
    if (idx < project.tasks.length) {
      var task = project.tasks[idx];
      var next = nextStatus(task.status);
      var updatedTasks = project.tasks.map(function (t, i) {
        return i === idx ? Object.assign({}, t, { status: next }) : t;
      });
      return (task.id ?
        api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(project.id) + "/tasks",
          { id: task.id, status: next }) :
        api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(project.id), { tasks: updatedTasks }))
        .then(function () {
          task.status = next;
          setPill(pill, slug(next), titleCase(next));
          toast("Task status set to " + titleCase(next));
          backgroundReload(); return;
        });
    }
    var mIdx = idx - project.tasks.length;
    var milestone = project.milestones[mIdx];
    if (!milestone) return Promise.resolve();
    var mNext = nextStatus(milestone.status || (milestone.completedAt || milestone.completed ? "done" : "todo"));
    var updatedMilestones = project.milestones.map(function (m, i) {
      return i === mIdx ? Object.assign({}, m, {
        completedAt: mNext === "DONE" ? new Date().toISOString() : null }) : m;
    });
    return (milestone.id ?
      api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(project.id) + "/milestones",
        { id: milestone.id, completed: mNext === "DONE",
          completedAt: mNext === "DONE" ? new Date().toISOString() : null }) :
      api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(project.id), { milestones: updatedMilestones }))
      .then(function () {
        milestone.completedAt = mNext === "DONE" ? new Date().toISOString() : null;
        setPill(pill, slug(mNext), titleCase(mNext));
        toast("Milestone status set to " + titleCase(mNext));
        backgroundReload(); return;
      });
  }
  function addProjectTask() {
    var input = document.getElementById("project-task-add");
    var title = input ? input.value.trim() : "";
    var project = findItem("projects", state.lastProject);
    if (!title) { toast("Type a task first"); return Promise.resolve(); }
    if (!project) return Promise.resolve();
    var tasks = project.tasks.concat([{ title: title, status: "TODO" }]);
    return apiTry("POST",
      [bp("/api/admin/projects/") + encodeURIComponent(project.id) + "/tasks"],
      { title: title, status: "TODO" })
      .catch(function (err) {
        if (err.status !== 404 && err.status !== 405) throw err;
        return api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(project.id), { tasks: tasks });
      })
      .then(function () {
        if (input) input.value = "";
        toast("Task added");
        backgroundReload(); return;
      });
  }


  /* -------- featured image upload (blog create/edit form) -------- */
  function ensureFeaturedImageField() {
    var form = document.getElementById("post-form");
    if (!form || document.getElementById("post-image-input")) return;
    var wrap = document.createElement("div");
    wrap.innerHTML =
      '<label for="post-image-input" class="text-xs font-semibold uppercase tracking-wide text-slate-500">Featured Image</label>' +
      '<input type="file" id="post-image-input" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" ' +
      'class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30">' +
      '<p class="mt-1 text-xs text-slate-500">Shown as the blog listing thumbnail, the index hero slider image and its thumbnail, and on the post page. JPG, PNG, GIF, WebP or AVIF, up to 5 MB.</p>' +
      '<img id="post-image-preview" alt="Featured image preview" class="mt-2 hidden h-28 w-auto rounded-lg border border-slate-200 object-cover">' +
      '<p id="post-image-error" class="mt-1 hidden text-xs font-medium text-red-600"></p>';
    var featuredLabel = document.getElementById("post-featured-checkbox");
    var anchor = featuredLabel ? featuredLabel.closest("label") : null;
    if (anchor && anchor.parentNode === form) form.insertBefore(wrap, anchor);
    else form.appendChild(wrap);
    document.getElementById("post-image-input").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      var preview = document.getElementById("post-image-preview");
      showError("post-image-error", "");
      if (!file) { preview.classList.add("hidden"); preview.removeAttribute("src"); return; }
      if (file.size > 5 * 1024 * 1024) {
        showError("post-image-error", "Featured image must be 5 MB or smaller.");
        e.target.value = ""; preview.classList.add("hidden"); return;
      }
      preview.src = URL.createObjectURL(file);
      preview.classList.remove("hidden");
    });
  }
  function resetFeaturedImageField(existingUrl) {
    ensureFeaturedImageField();
    var input = document.getElementById("post-image-input");
    var preview = document.getElementById("post-image-preview");
    if (input) input.value = "";
    showError("post-image-error", "");
    if (preview) {
      if (existingUrl) { preview.src = existingUrl; preview.classList.remove("hidden"); }
      else { preview.classList.add("hidden"); preview.removeAttribute("src"); }
    }
  }
  function uploadFeaturedImage() {
    var input = document.getElementById("post-image-input");
    var file = input && input.files && input.files[0];
    if (!file) return Promise.resolve(null);
    var data = new FormData();
    data.append("file", file);
    return fetch(bp("/api/admin/blog/upload"), { method: "POST", credentials: "same-origin", body: data })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok) throw new Error(body.error || "Image upload failed (" + res.status + ")");
          return body.url;
        });
      });
  }


  /* -------- TinyMCE editor (blog create/edit body) --------
     Self-hosted TinyMCE 7.9.3 (public/js/vendor/tinymce/, GPL, no
     API key/CDN) via public/js/tinymce-blog-editor.js. Syncs
     sanitized HTML (public/js/blog-html.js) into the hidden
     #post-body-input field the submit handler reads; the server
     re-sanitizes on save (lib/sanitize-html.ts). Initialized lazily
     when the modal first opens (hidden containers size it to zero);
     legacy plain-text bodies load as paragraphs, save back as HTML. */
  var tinyBlogEditor = null;
  function ensureBlogEditor() {
    if (tinyBlogEditor) return tinyBlogEditor;
    var target = document.getElementById("post-body-editor");
    var field = document.getElementById("post-body-input");
    if (!target || !field || !window.TownHallTinyMceBlogEditor) return null;
    var BH = window.TownHallBlogHtml;
    tinyBlogEditor = window.TownHallTinyMceBlogEditor.create({
      target: target, field: field, baseUrl: "../js/vendor/tinymce",
      sanitize: function (h) { return BH ? BH.sanitize(h) : h; },
      toHtml: function (body) { return BH ? BH.toHtml(body) : (body || ""); },
      textOf: function (h) { return BH ? BH.textOf(h) : h; },
      onInput: function () {
        if (field.value.trim()) showError("post-body-error", "");
      },
      /* Escape closes TinyMCE menus only — never the modal, so an
         unsaved post draft cannot be lost by pressing Escape
         while typing (close with Cancel/X instead). */
      onEscape: function () { /* menus close themselves; keep draft */ }
    });
    window.__thBlogEditor = tinyBlogEditor; /* full-screen toggle hook */
    return tinyBlogEditor;
  }
  function syncEditorToField() {
    var ed = ensureBlogEditor();
    var field = document.getElementById("post-body-input");
    if (ed) return ed.sync();
    return field ? field.value : "";
  }
  function syncEditorFromField() {
    var ed = ensureBlogEditor();
    var field = document.getElementById("post-body-input");
    if (!ed || !field) return;
    ed.setValue(field.value || "");
    ed.ensure();
  }

  /* ---------------- forms (capture submit) ---------------- */
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; }
  function formHandlers() {
    return {
      "petition-form": function () {
        var title = val("petition-title-input"), desc = val("petition-desc-input");
        showError("petition-title-error", title ? "" : "Give the petition a title.");
        showError("petition-desc-error", desc ? "" : "Describe what you are proposing.");
        if (!title || !desc) { toast("Please complete the required fields"); return null; }
        var status = val("petition-status-input") || "pending-review";
        var body = Object.assign({
          title: title, description: desc,
          status: PETITION_API[status] || status.toUpperCase(),
          deadline: val("petition-deadline-input") || null,
          votingClosesAt: val("petition-voting-closes-input")
            ? new Date(val("petition-voting-closes-input")).toISOString() : null
        }, categoryRef(val("petition-category-input")));
        if (val("petition-voting-window-input"))
          body.votingWindowMinutes = Math.floor(num(val("petition-voting-window-input")));
        var id = state.editing.petition;
        return (id ? api("PATCH", bp("/api/admin/petitions/") + encodeURIComponent(id), body)
                   : api("POST", bp("/api/admin/petitions"), body))
          .then(function () {
            closeModal("petition-form-modal");
            toast(id ? "Petition updated" : "Petition created");
            state.editing.petition = null;
            backgroundReload(); return;
          });
      },
      "post-form": function () {
        ensureBlogEditor();
        var title = val("post-title-input");
        /* Editor syncs sanitized HTML into the hidden field; a body
           of empty markup (<p><br></p>) counts as missing. */
        var bodyText = syncEditorToField() || val("post-body-input");
        var bodyWords = window.TownHallBlogHtml
          ? window.TownHallBlogHtml.textOf(bodyText) : bodyText;
        showError("post-title-error", title ? "" : "Give the post a title.");
        showError("post-body-error", bodyWords ? "" : "Write the post body.");
        if (!title || !bodyWords) { toast("Please complete the required fields"); return null; }
        var status = val("post-status-input") || "published";
        var featuredBox = document.getElementById("post-featured-checkbox") ||
          document.getElementById("post-featured-toggle");
        var body = Object.assign({
          title: title, excerpt: val("post-excerpt-input"), body: bodyText,
          status: status.toUpperCase(), published: status === "published",
          featured: featuredBox
            ? (featuredBox.type === "checkbox" ? featuredBox.checked : toggleOn(featuredBox))
            : false
        }, categoryRef(val("post-category-input")));
        var id = state.editing.post;
        return uploadFeaturedImage().then(function (imageUrl) {
          if (imageUrl) body.image = imageUrl;
          return (id ? api("PATCH", bp("/api/admin/blog/") + encodeURIComponent(id), body)
                     : api("POST", bp("/api/admin/blog"), body));
        }).then(function () {
          closeModal("post-form-modal");
          toast(id ? "Post updated" : "Post created as " + titleCase(status));
          state.editing.post = null;
          resetFeaturedImageField("");
          backgroundReload(); return;
        });
      },
      "member-password-form": function () {
        var id = state.passwordMember;
        var newEl = document.getElementById("member-password-new");
        var confirmEl = document.getElementById("member-password-confirm");
        var next = newEl ? newEl.value : "";
        var confirm = confirmEl ? confirmEl.value : "";
        var err = !id ? "Choose a member first."
          : next.length < 8 ? "Password must be at least 8 characters."
          : next.length > 72 ? "Password must be 72 characters or fewer."
          : next !== confirm ? "Passwords do not match." : "";
        showError("member-password-error", err);
        if (err) return null;
        var m = findItem("members", id);
        return api("POST", bp("/api/admin/members/") + encodeURIComponent(id) + "/password",
          { newPassword: next, confirmPassword: confirm })
          .then(function (data) {
            if (newEl) newEl.value = "";
            if (confirmEl) confirmEl.value = "";
            closeModal("member-password-modal");
            toast("Password changed for " + (m ? m.name : "member") +
              (data && data.sessionsRevoked ? " — signed out on all devices" : ""));
            state.passwordMember = null;
          })
          .catch(function (e) {
            showError("member-password-error", e.message || "Could not change password");
            throw e;
          });
      },
      "member-form": function () {
        var name = val("member-name-input"), email = val("member-email-input");
        var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        showError("member-name-error", name ? "" : "Enter the member's name.");
        showError("member-email-error", emailOk ? "" : "Enter a valid email address.");
        if (!name || !emailOk) { toast("Please complete the required fields"); return null; }
        var body = {
          name: name, email: email,
          role: roleEnum(val("member-role-input")),
          status: (val("member-status-input") || "active").toUpperCase(),
          suspended: val("member-status-input") === "suspended"
        };
        var id = state.editing.member;
        return (id ? api("PATCH", bp("/api/admin/members/") + encodeURIComponent(id), body)
                   : api("POST", bp("/api/admin/members"), body))
          .catch(function (err) {
            if (/email/i.test(err.message || "")) showError("member-email-error", err.message);
            throw err;
          })
          .then(function () {
            closeModal("member-form-modal");
            toast(id ? name + " updated" : name + " added as " + roleLabel(body.role));
            state.editing.member = null;
            backgroundReload(); return;
          });
      },
      "meeting-form": function () {
        var title = val("meeting-title-input"), date = val("meeting-date-input");
        showError("meeting-title-error", title ? "" : "Give the meeting a title.");
        showError("meeting-date-error", date ? "" : "Pick a date.");
        var manualZoom = val("meeting-manual-zoom-input");
        var manualOk = !manualZoom || /^https:\/\/[^\s]+$/.test(manualZoom);
        showError("meeting-manual-zoom-error",
          manualOk ? "" : "Enter a valid https:// Zoom join link, or leave it blank.");
        if (!title || !date || !manualOk) { toast("Please complete the required fields"); return null; }
        var time = val("meeting-time-input") || "19:00";
        var starts = new Date(date + "T" + time + ":00");
        var agendaText = val("meeting-agenda-input");
        var createZoomBox = document.getElementById("meeting-create-zoom");
        /* Deliberately no minutes/status/attendance here: editing a past
           meeting must not clobber its minutes, published state or
           attendance — the PATCH endpoint only updates fields present. */
        var body = {
          title: title,
          startsAt: isNaN(starts) ? date : starts.toISOString(),
          date: date, time: time,
          location: val("meeting-location-input") || "Online — TownHall video room",
          agenda: agendaText, agendaText: agendaText,
          createZoom: createZoomBox ? !!createZoomBox.checked : false,
          manualZoomJoinUrl: manualZoom
        };
        var id = state.editing.meeting;
        return (id ? api("PATCH", bp("/api/admin/meetings/") + encodeURIComponent(id), body)
                   : api("POST", bp("/api/admin/meetings"), body))
          .then(function (data) {
            closeModal("meeting-form-modal");
            toast(id ? title + " updated" : title + " scheduled for " + fmtDate(body.startsAt));
            state.editing.meeting = null;
            return backgroundReload().then(function () {
              if (data && data.zoom && data.zoom.message) {
                showZoomNotice(data.zoom.message, data.zoom.status === "created");
                toast(data.zoom.message);
              }
            });
          });
      },
      "minutes-form": function () { return saveMinutes(false); },
      "project-form": function () {
        var name = val("project-name-input"), owner = val("project-owner-input");
        showError("project-name-error", name ? "" : "Give the project a name.");
        showError("project-owner-error", owner ? "" : "Name an owner or team.");
        if (!name || !owner) { toast("Please complete the required fields"); return null; }
        var status = val("project-status-input") || "planning";
        var progress = status === "completed" ? 100 :
          Math.max(0, Math.min(100, num(val("project-progress-number"))));
        var body = {
          name: name, title: name, description: val("project-desc-input"),
          owner: owner, ownerLabel: owner,
          status: PROJECT_API[status] || status.toUpperCase(), progress: progress
        };
        var id = state.editing.project;
        return (id ? api("PATCH", bp("/api/admin/projects/") + encodeURIComponent(id), body)
                   : api("POST", bp("/api/admin/projects"), body))
          .then(function () {
            closeModal("project-form-modal");
            toast(id ? name + " updated" : name + " created");
            state.editing.project = null;
            backgroundReload(); return;
          });
      },
      "category-form": function () {
        var name = val("category-name");
        if (!name) { showError("category-error", "Give the new category a name first."); return null; }
        showError("category-error", "");
        return api("POST", bp("/api/admin/categories"),
          { name: name, description: val("category-description"), enabled: true })
          .then(function () {
            document.getElementById("category-form").reset();
            toast(name + " category added");
            backgroundReload(); return;
          });
      },
      "roadmap-form": function () {
        var title = val("roadmap-title"), when = val("roadmap-when");
        if (!title || !when) {
          showError("roadmap-error", "A title and a quarter / timeframe are both required.");
          return null;
        }
        showError("roadmap-error", "");
        var status = val("roadmap-status") || "draft";
        var linked = val("roadmap-linked");
        var id = state.editing.roadmap;
        var existing = id ? findItem("roadmap", id) : null;
        var body = {
          title: title,
          description: existing ? (existing.description || "") : "",
          timeframe: when, when: when, quarter: when,
          status: ROADMAP_API[status] || status.toUpperCase(),
          linked: linked || null, linkedLabel: linked || null
        };
        var m = linked.match(/^(Petition|Project):\s*(.+)$/i);
        body.petitionId = null; body.projectId = null;
        if (m && state.roadmapLinks) {
          if (/petition/i.test(m[1])) body.petitionId = state.roadmapLinks.petitions[slug(m[2])] || null;
          else body.projectId = state.roadmapLinks.projects[slug(m[2])] || null;
        }
        return (id ? api("PATCH", bp("/api/admin/roadmap/") + encodeURIComponent(id), body)
                   : api("POST", bp("/api/admin/roadmap"), body))
          .then(function () {
            var cancel = document.getElementById("roadmap-cancel");
            state.editing.roadmap = null;
            if (cancel && !cancel.classList.contains("hidden")) cancel.click();
            else document.getElementById("roadmap-form").reset();
            toast(id ? "Roadmap item updated: " + title : title + " added to the roadmap");
            backgroundReload(); return;
          });
      },
      "policy-form": function () {
        var title = val("policy-title"), bodyText = val("policy-body");
        if (!title || !bodyText) {
          showError("policy-error", "Title and body cannot be empty.");
          return null;
        }
        showError("policy-error", "");
        var slugKey = state.currentPolicy || "privacy";
        return api("PATCH", bp("/api/admin/policies/") + encodeURIComponent(slugKey),
          { title: title, body: bodyText })
          .then(function () {
            toast(title + " saved");
            backgroundReload(); return;
          });
      },
      "notification-email-form": function () {
        var fromEmail = val("notification-from-email").trim().toLowerCase();
        var fromName = val("notification-from-name").trim() || "TownHall";
        if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
          notificationEmailStatus("Enter a valid system email address, e.g. notifications@yourdomain.com — on the same domain as this site — or leave it blank to use the administrator email fallback.", true);
          return null;
        }
        return api("PATCH", bp("/api/admin/notifications/email"),
          { fromEmail: fromEmail, fromName: fromName }).then(function (data) {
          notificationEmailStatus((data && data.warning) ||
            "System email saved. All TownHall email will be delivered from " +
            fromEmail + " by default, unless a settings page defines its own From.",
            !!(data && data.warning));
          toast("System email saved");
          return;
        });
      },
      "broadcast-form": function () {
        var audience = val("broadcast-audience");
        var subject = val("broadcast-subject");
        var message = val("broadcast-message");
        var channels = $$('input[name="broadcast-channel"]:checked').map(function (b) { return b.value; });
        var problem = !audience ? "Choose an audience before sending." :
          !subject ? "Add a subject line before sending." :
          !message ? "Write a message before sending." :
          !channels.length ? "Pick at least one channel (Email or In-app)." : "";
        if (problem) { showError("broadcast-error", problem); return null; }
        showError("broadcast-error", "");
        var audienceKey = /board/i.test(audience) ? "BOARD" :
          /moderator/i.test(audience) ? "MODERATORS" : "ALL";
        return apiTry("POST", [bp("/api/admin/notifications/broadcast"), bp("/api/admin/notifications")], {
          title: subject, subject: subject, body: message, message: message,
          audience: audience, audienceKey: audienceKey, channels: channels
        }).then(function (data) {
          var sent = pick(entityFrom(data, ["broadcast"]), ["sentCount", "sent", "recipients"]);
          if (sent === undefined && data) sent = pick(data, ["sentCount", "sent", "recipients"]);
          document.getElementById("broadcast-form").reset();
          var emailSent = data && data.emailSent;
          toast(sent !== undefined ?
            "Broadcast sent to " + fmtNum(sent) + " member" + (num(sent) === 1 ? "" : "s") +
              (emailSent ? " (" + fmtNum(emailSent) + " by email)" : "") :
            "Broadcast sent to " + audience);
          if (data && data.warning) toast(data.warning, true);
          backgroundReload(); return;
        });
      },
      "backlog-form": function () {
        var title = val("backlog-title");
        if (!title) {
          showError("backlog-error", "A backlog title is required.");
          return null;
        }
        showError("backlog-error", "");
        var body = {
          title: title,
          description: val("backlog-description") || null,
          priority: Number(val("backlog-priority")) || 2,
          points: Number(val("backlog-points")) || 3,
          status: "QUEUED", type: "backlog"
        };
        return api("POST", bp("/api/admin/pms"), body)
          .then(function () {
            document.getElementById("backlog-form").reset();
            toast("Backlog item " + title + " created");
            backgroundReload(); return;
          });
      },
      "sprint-form": function () {
        var name = val("sprint-name"), goal = val("sprint-goal");
        var start = val("sprint-start"), end = val("sprint-end");
        if (!name || !goal || !start || !end) {
          showError("sprint-error", "Name, goal, start date, and end date are all required.");
          return null;
        }
        if (end < start) { showError("sprint-error", "End date must be on or after the start date."); return null; }
        showError("sprint-error", "");
        var body = {
          name: name, title: name, goal: goal,
          startsAt: start, startDate: start, endsAt: end, endDate: end,
          status: "PLANNED", type: "sprint"
        };
        return api("POST", bp("/api/admin/pms"), body)
          .then(function () {
            document.getElementById("sprint-form").reset();
            toast("Sprint " + name + " created");
            backgroundReload(); return;
          });
      },
      "release-form": function () {
        var version = val("release-version"), date = val("release-date");
        if (!version || !date) { showError("release-error", "Version and date are required."); return null; }
        showError("release-error", "");
        var status = val("release-status") || "scheduled";
        var body = {
          version: version, name: version, title: version,
          date: date, releaseDate: date, releasedAt: date,
          status: RELEASE_API[status] || "PLANNED",
          notes: val("release-notes"), type: "release"
        };
        var editingId = state.editing.release;
        if (editingId) body.id = Number(editingId) || editingId;
        return api(editingId ? "PATCH" : "POST", bp("/api/admin/pms"), body)
          .then(function () {
            resetReleaseForm();
            toast(version + (editingId ? " updated" : " created"));
            backgroundReload(); return;
          });
      }
    };
  }
  document.addEventListener("submit", function (e) {
    var handler = formHandlers()[e.target.id];
    if (!handler) return;
    e.preventDefault();
    e.stopPropagation();
    var result;
    try { result = handler(); } catch (err) { fail(err); return; }
    if (result) run(result);
  }, true);

  /* ---------------- selects (capture change) ---------------- */
  document.addEventListener("focusin", function (e) {
    if (e.target && e.target.tagName === "SELECT") e.target.dataset.prevValue = e.target.value;
  }, true);
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (!el || el.tagName !== "SELECT") return;
    var prev = el.dataset.prevValue;
    function revert(err) { if (prev !== undefined) el.value = prev; throw err; }

    if (el.hasAttribute("data-role-select")) {
      e.preventDefault(); e.stopPropagation();
      var memberId = rowId(el);
      var role = roleEnum(el.value);
      run(api("PATCH", bp("/api/admin/members/") + encodeURIComponent(memberId), { role: role })
        .then(function () {
          toast((el.getAttribute("data-member") || "Member") + " is now a " + roleLabel(role));
          backgroundReload(); return;
        }).catch(revert));
    } else if (el.classList.contains("roadmap-status")) {
      e.preventDefault(); e.stopPropagation();
      var status = el.value;
      run(api("PATCH", bp("/api/admin/roadmap/") + encodeURIComponent(rowId(el)),
        { status: ROADMAP_API[status] || status.toUpperCase() })
        .then(function () {
          paintRowStatus(el.closest("tr"), status, ROADMAP_LABEL[status] || titleCase(status));
          toast("Roadmap item is now " + (ROADMAP_LABEL[status] || titleCase(status)));
          backgroundReload(); return;
        }).catch(revert));
    } else if (el.hasAttribute("data-session-timeout") || el.id === "session-timeout") {
      e.preventDefault(); e.stopPropagation();
      run(saveSettings({ session_timeout_minutes: timeoutMinutes(el.value) }, "Session timeout set to " + el.value).catch(revert));
    } else if (page === "security.html" && el.getAttribute("data-status-filter") === "#audit-table") {
      scheduleAuditSearch();
    }
  }, true);

  /* audit log server search/filter (client filter still applies on top) */
  var auditTimer = null;
  function scheduleAuditSearch() {
    if (page !== "security.html") return;
    clearTimeout(auditTimer);
    auditTimer = setTimeout(function () {
      var search = $('[data-table-search="#audit-table"]');
      var filter = $('[data-status-filter="#audit-table"]');
      var q = search ? search.value.trim() : "";
      var category = filter && filter.value !== "all" ? filter.value : "";
      var actionMap = { petitions: "petition", moderation: "comment", members: "member",
        "sign-in": "session", security: "admin", settings: "settings" };
      var action = actionMap[category] || category;
      var path = bp("/api/admin/security/audit?q=") + encodeURIComponent(q) +
        (action ? "&action=" + encodeURIComponent(action) : "");
      api("GET", path).then(function (data) {
        var rows = listFrom(data, ["audit", "entries", "logs"]);
        /* server search does not cover actor names; fall back to the
           loaded log so the client filter can match them */
        renderAudit(rows.length || !q ? rows : (state.items.audit || []));
      }).catch(function () { /* client-side filter already applied */ });
    }, 300);
  }
  document.addEventListener("input", function (e) {
    if (e.target && e.target.getAttribute &&
        e.target.getAttribute("data-table-search") === "#audit-table") scheduleAuditSearch();
  });

  /* ---------------- topbar menus (bell + user) ----------------
     The bell no longer links to the public notifications page: it
     opens a dropdown of recent admin actions from the audit log
     (sanitized ?recent=1 feed). The user name/avatar opens an account
     menu with Log out. Both work on every admin page because they are
     built here from the authored topbar markup. */
  var topbarMenus = [];
  function closeTopbarMenus(except) {
    topbarMenus.forEach(function (m) {
      if (m === except) return;
      m.panel.hidden = true;
      m.button.setAttribute("aria-expanded", "false");
    });
  }
  function makeTopbarMenu(button, panel) {
    var menu = { button: button, panel: panel };
    topbarMenus.push(menu);
    button.setAttribute("aria-haspopup", "true");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", panel.id);
    panel.hidden = true;
    button.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var opening = panel.hidden;
      closeTopbarMenus(menu);
      panel.hidden = !opening;
      button.setAttribute("aria-expanded", opening ? "true" : "false");
      if (opening && menu.onOpen) menu.onOpen();
    });
    panel.addEventListener("click", function (e) { e.stopPropagation(); });
    return menu;
  }
  function topbarPanel(id, label, width) {
    var panel = document.createElement("div");
    panel.id = id;
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", label);
    panel.className = "rounded-xl border border-slate-200 bg-white shadow-xl";
    panel.style.cssText = "position:absolute;right:0;top:calc(100% + 8px);" +
      "width:" + width + "px;max-width:calc(100vw - 2rem);z-index:50;" +
      "overflow:hidden;text-align:left";
    return panel;
  }
  function initBellMenu(header) {
    var bell = header.querySelector('a[href="../notifications.html"][aria-label="Notifications"]');
    if (!bell || document.getElementById("admin-bell-btn")) return;
    var wrap = document.createElement("div");
    wrap.className = "relative shrink-0";
    bell.parentNode.insertBefore(wrap, bell);
    var button = document.createElement("button");
    button.type = "button";
    button.id = "admin-bell-btn";
    button.className = bell.className;
    button.innerHTML = bell.innerHTML;
    button.setAttribute("aria-label", "Recent admin actions");
    button.title = "Recent admin actions";
    wrap.appendChild(button);
    bell.remove();
    var panel = topbarPanel("admin-bell-menu", "Recent admin actions", 320);
    panel.innerHTML =
      '<p class="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Recent admin actions</p>' +
      '<div id="admin-bell-list" class="overflow-y-auto" style="max-height:384px"></div>' +
      '<a href="security.html#audit-table" role="menuitem" class="block border-t border-slate-100 px-4 py-3 text-sm font-semibold text-brand hover:bg-slate-50">View all in Security &amp; Audit</a>';
    wrap.appendChild(panel);
    var list = panel.querySelector("#admin-bell-list");
    function renderBell(html) { list.innerHTML = html; }
    function loadBell() {
      renderBell('<p class="px-4 py-3 text-sm text-slate-500" role="status">Loading recent actions…</p>');
      api("GET", bp("/api/admin/security/audit?recent=1&limit=10")).then(function (data) {
        var entries = listFrom(data, ["audit", "entries", "logs"]);
        if (!entries.length) {
          renderBell('<p class="px-4 py-3 text-sm text-slate-500">No recent admin actions yet.</p>');
          return;
        }
        renderBell(entries.map(function (entry) {
          var actor = nameOf(entry.user, pick(entry, ["actorName", "actor"], "System"));
          var action = titleCase(String(entry.action || "action").replace(/[._]+/g, " "));
          var target = entry.target ? " · " + esc(entry.target) : "";
          var when = entry.createdAt || entry.at || entry.time;
          return '<div class="border-b border-slate-100 px-4 py-3">' +
            '<p class="text-sm text-slate-700"><span class="font-semibold text-slate-900">' +
            esc(actor) + "</span> " + esc(action) + target + "</p>" +
            '<p class="mt-0.5 text-xs text-slate-500" title="' + esc(fmtDateTime(when)) + '">' +
            esc(relTime(when)) + "</p></div>";
        }).join(""));
      }).catch(function () {
        renderBell('<p class="px-4 py-3 text-sm text-slate-500" role="status">' +
          "Couldn't load recent actions. Try again, or open Security &amp; Audit.</p>");
      });
    }
    makeTopbarMenu(button, panel).onOpen = loadBell;
  }
  function initUserMenu(header) {
    /* Server-painted viewer photo (uploaded, else faded default);
       find it by its marker — an https photo URL may not contain
       "avatar" at all. */
    var avatar = header.querySelector("img[data-profile-photo-viewer]") ||
      header.querySelector('img[src*="avatar"]');
    if (!avatar || document.getElementById("admin-user-btn")) return;
    var holder = avatar.parentNode;
    var nameSpan = holder.querySelector("span");
    var displayName = (user && user.name) ||
      (nameSpan ? nameSpan.textContent.trim() : "") || "Brian";
    var wrap = document.createElement("div");
    wrap.className = "relative shrink-0";
    holder.parentNode.insertBefore(wrap, holder);
    var button = document.createElement("button");
    button.type = "button";
    button.id = "admin-user-btn";
    button.className = "flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-slate-100";
    button.setAttribute("aria-label", "Account menu for " + displayName);
    button.appendChild(avatar);
    if (nameSpan) button.appendChild(nameSpan);
    wrap.appendChild(button);
    holder.remove();
    var panel = topbarPanel("admin-user-menu", "Account", 240);
    var sub = user && user.email ? user.email
      : user && user.role ? roleLabel(user.role) : "";
    panel.innerHTML =
      '<div class="border-b border-slate-100 px-4 py-3">' +
      '<p class="truncate text-sm font-semibold text-slate-900">' + esc(displayName) + "</p>" +
      (sub ? '<p class="truncate text-xs text-slate-500">' + esc(sub) + "</p>" : "") +
      "</div>" +
      '<button type="button" id="admin-logout-btn" role="menuitem" ' +
      'class="block w-full px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50">Log out</button>';
    wrap.appendChild(panel);
    makeTopbarMenu(button, panel);
    panel.querySelector("#admin-logout-btn").addEventListener("click", function () {
      var btn = this;
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = "Logging out…";
      api("POST", bp("/api/auth/logout"), {}).then(function () {
        window.location.assign(bp("/admin"));
      }).catch(function (err) {
        if (err && err.status === 401) { window.location.assign(bp("/admin")); return; }
        btn.disabled = false;
        btn.textContent = "Log out";
        fail(err, "Could not log out");
      });
    });
  }
  function initTopbarMenus() {
    var header = document.querySelector("header");
    if (!header || header.getAttribute("data-topbar-menus")) return;
    header.setAttribute("data-topbar-menus", "1");
    initBellMenu(header);
    initUserMenu(header);
    document.addEventListener("click", function () { closeTopbarMenus(null); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var open = topbarMenus.filter(function (m) { return !m.panel.hidden; })[0];
      if (!open) return;
      closeTopbarMenus(null);
      open.button.focus();
    });
  }

  /* ---------------- init ---------------- */
  function initChrome() {
    if (user && user.name) {
      var nameEl = $$("header span").filter(function (s) {
        return /font-semibold/.test(s.className) && s.textContent.trim() === "Brian";
      })[0];
      if (nameEl) nameEl.textContent = user.name.split(" ")[0];
      var avatar = $("header img[data-profile-photo-viewer]") || $("header img");
      if (avatar) {
        avatar.alt = user.name;
        /* Server already painted this photo at first paint; only
           assign on an actual change so it cannot flash. */
        var photo = (user.avatar && !/avatar-default\.svg/.test(user.avatar))
          ? bp(user.avatar) : bp("/images/avatar-default.svg");
        if (avatar.src !== new URL(photo, document.baseURI).href)
          avatar.src = photo;
      }
      $$("main p").forEach(function (p) {
        if (/^Welcome back,/.test(p.textContent.trim()))
          p.textContent = "Welcome back, " + user.name.split(" ")[0] +
            ". Here is what is happening across the co-op today.";
      });
    }
    initTopbarMenus();
    /* Sprints / Backlogs / Releases sub-items under Projects: the
       active one follows the pms.html section hash (default Sprints). */
    if (page === "pms.html") {
      var pmsLinks = $$("#admin-sidebar .admin-nav-subitem");
      var markPms = function () {
        var hash = (location.hash || "#sprints-section").slice(1);
        var found = pmsLinks.some(function (a) {
          return (a.getAttribute("href") || "").split("#")[1] === hash;
        });
        if (!found) hash = "sprints-section";
        pmsLinks.forEach(function (a) {
          var on = (a.getAttribute("href") || "").split("#")[1] === hash;
          a.classList.toggle("bg-brand", on);
          a.classList.toggle("text-white", on);
          if (on) a.setAttribute("aria-current", "page");
          else a.removeAttribute("aria-current");
        });
        /* Section-scoped PMS: only the selected section shows, so a
           sprint can only be created in Sprints, a backlog item only
           in Backlogs, and a release only in Releases. */
        var current = hash.replace(/-section$/, "");
        $$("[data-pms-panel]").forEach(function (panel) {
          panel.hidden = panel.getAttribute("data-pms-panel") !== current;
        });
      };
      markPms();
      window.addEventListener("hashchange", markPms);
    }
    /* no demo wording should survive in injected/hydrated UI */
    $$("main, header").forEach(function (root) {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) {
        /* Marketplace demo-verification labelling must stay explicit. */
        if (node.parentElement && node.parentElement.closest &&
            node.parentElement.closest("[data-keep-demo-wording]")) continue;
        if (/\bdemo\b/i.test(node.nodeValue))
          node.nodeValue = node.nodeValue.replace(/\s*\(?demo( data)?\)?/gi, "");
      }
    });
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", function () { initChrome(); loadPage(); });
  else { initChrome(); loadPage(); }
})();
