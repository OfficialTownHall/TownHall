/**
 * TownHall — security page extras for INJECTED modal content.
 *
 * site.js binds its handlers at DOMContentLoaded, so it cannot reach the
 * security modals (injected into #modal-root at open time by
 * js/modals.js). This file adds the same behaviours by delegation:
 *
 *  - Login History: "Search History" filters the rows in-page only.
 *  - Login History: pagination re-renders the list (same placeholder
 *    rotate as site.js) and paints the active page.
 *  - Active Sessions / Trusted Devices: "Remove" drops the row in-page
 *    only (no session is really ended) and re-stripes the list.
 *  - Account Recovery: the notifications toggle updates its ON/OFF label.
 *  - Tooltips (.tip-wrap) inside injected modals are handled by site.js
 *    (delegated on document), so nothing extra is needed here.
 */
document.addEventListener("DOMContentLoaded", () => {
  /* ---------- Login History search ---------- */
  document.addEventListener("input", (e) => {
    if (!e.target || e.target.id !== "lh-search") return;
    var query = e.target.value.trim().toLowerCase();
    document.querySelectorAll("#lh-list .lh-row").forEach((row) => {
      var haystack = (row.textContent || "").toLowerCase();
      row.classList.toggle("hidden", query !== "" && !haystack.includes(query));
    });
  });

  /* ---------- Login History pagination (placeholder re-render) ---------- */
  function restripe(list) {
    if (!list) return;
    Array.from(list.children).forEach((row, i) => {
      row.classList.toggle("bg-gray-50", i % 2 === 1);
    });
  }
  document.addEventListener("click", (e) => {
    var pageBtn = e.target && e.target.closest
      ? e.target.closest(".pagination .page-btn")
      : null;
    if (!pageBtn || !pageBtn.closest("#modal-root")) return;
    var nav = pageBtn.closest(".pagination");
    var list = document.getElementById("lh-list");
    var pageBtns = Array.from(nav.querySelectorAll("[data-page]"));
    var currentEl = nav.querySelector('[aria-current="page"]');
    var current = currentEl ? Number(currentEl.dataset.page) || 1 : 1;
    var total = pageBtns.length || 4;
    var page = pageBtn.hasAttribute("data-page-next")
      ? (current % total) + 1
      : Number(pageBtn.dataset.page);
    pageBtns.forEach((btn) => {
      var isActive = Number(btn.dataset.page) === page;
      btn.classList.toggle("border-[#155282]", isActive);
      btn.classList.toggle("bg-[#155282]", isActive);
      btn.classList.toggle("font-semibold", isActive);
      btn.classList.toggle("text-white", isActive);
      btn.classList.toggle("border-gray-400", !isActive);
      btn.classList.toggle("bg-white", !isActive);
      btn.classList.toggle("text-black", !isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    if (list && list.firstElementChild) {
      list.appendChild(list.firstElementChild); // placeholder re-render
      list.classList.remove("slide-in-right");
      void list.offsetWidth;
      list.classList.add("slide-in-right");
      restripe(list);
    }
  });

  /* ---------- Remove a session / trusted device (in-page only) ---------- */
  document.addEventListener("click", (e) => {
    var remove = e.target && e.target.closest
      ? e.target.closest(".session-remove")
      : null;
    if (!remove || !remove.closest("#modal-root")) return;
    var row = remove.closest(".session-row");
    if (!row) return;
    var list = row.parentElement;
    row.remove();
    if (list && !list.querySelector(".session-row")) {
      var empty = document.createElement("p");
      empty.className = "session-empty px-4 py-8 text-center text-lg text-gray-500";
      empty.textContent = "No sessions to show.";
      list.appendChild(empty);
    } else {
      restripe(list);
    }
  });

  /* ---------- Recovery Email Notifications ON/OFF label ---------- */
  document.addEventListener("change", (e) => {
    if (!e.target || e.target.id !== "recovery-email-notify") return;
    var label = document.getElementById("recovery-email-notify-label");
    if (label) label.textContent = e.target.checked ? "ON" : "OFF";
  });
});
