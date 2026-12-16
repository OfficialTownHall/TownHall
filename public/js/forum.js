/* Forum page (forum.html) — section collapse buttons + modal submits.
 *
 * Collapse: the triangular-arrow button in each section title bar
 * ("WebHosting.coop Announcements" / "WebHosting Services") collapses
 * the content below it and flips the arrow upside down; clicking again
 * expands the content and flips the arrow back.
 *
 * Modal submits: in the static site there is no back end, so creating a
 * thread/category updates the page in place (counts / new row) and shows
 * a confirmation. In the Next.js app window.__TH__ is injected and
 * js/app-wiring.js handles the submits against the database instead, so
 * this file then only wires the collapse buttons.
 */
(function () {
  "use strict";

  document.querySelectorAll("[data-forum-collapse]").forEach(function (btn) {
    var target = document.querySelector(btn.getAttribute("data-forum-collapse"));
    if (!target) return;
    btn.addEventListener("click", function () {
      var collapsed = target.classList.toggle("hidden");
      var arrow = btn.querySelector(".forum-collapse-arrow");
      if (arrow) arrow.style.transform = collapsed ? "rotate(180deg)" : "rotate(0deg)";
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      var label = btn.getAttribute("aria-label") || "";
      btn.setAttribute(
        "aria-label",
        label.replace(collapsed ? /^Collapse/ : /^Expand/, collapsed ? "Expand" : "Collapse")
      );
    });
  });

  if (window.__TH__) return; // Next.js app: app-wiring.js owns the submits.

  function showStatus(message) {
    var el = document.getElementById("forum-status");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function modalError(panel, message) {
    var el = panel && panel.querySelector("[data-forum-modal-error]");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
  }

  function slugify(text) {
    return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "category";
  }

  document.addEventListener("click", function (e) {
    var threadBtn = e.target.closest("[data-forum-thread-submit]");
    var categoryBtn = e.target.closest("[data-forum-category-submit]");
    if (!threadBtn && !categoryBtn) return;
    var panel = e.target.closest(".modal-panel");
    if (!panel) return;

    if (threadBtn) {
      var title = panel.querySelector("#forum-thread-title").value.trim();
      var category = panel.querySelector("#forum-thread-category");
      var body = panel.querySelector("#forum-thread-body").value.trim();
      if (!title || !body) {
        modalError(panel, "Please enter a thread title and write your thread.");
        return;
      }
      var row = document.querySelector('[data-forum-category-row="' + category.value + '"]');
      if (row) {
        ["[data-forum-thread-count]", "[data-forum-post-count]"].forEach(function (sel) {
          var count = row.querySelector(sel);
          if (count) count.textContent = String((parseInt(count.textContent, 10) || 0) + 1);
        });
        var author = row.querySelector("[data-forum-last-author]");
        if (author) author.textContent = "Brian Modansky";
        var date = row.querySelector("[data-forum-last-date]");
        if (date) date.textContent = "Today";
        var time = row.querySelector("[data-forum-last-time]");
        if (time) {
          time.textContent = new Date()
            .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
            .replace(/\s/g, "")
            .toLowerCase();
        }
      }
      if (window.TownhallModals) window.TownhallModals.close();
      showStatus('Your thread "' + title + '" was created in ' +
        category.options[category.selectedIndex].text + ".");
    }

    if (categoryBtn) {
      var catTitle = panel.querySelector("#forum-category-title").value.trim();
      var catDescription = panel.querySelector("#forum-category-description").value.trim();
      if (!catTitle) {
        modalError(panel, "Please enter a title for the category.");
        return;
      }
      var bodyEl = document.querySelector('[data-forum-section="announcements"] [data-forum-section-body]');
      var template = document.querySelector("[data-forum-category-row]");
      if (bodyEl && template) {
        var clone = template.cloneNode(true);
        clone.setAttribute("data-forum-category-row", slugify(catTitle));
        clone.classList.add("border-t", "border-gray-300");
        clone.querySelector("[data-forum-category-name]").textContent = catTitle;
        clone.querySelector("[data-forum-category-description]").textContent =
          catDescription || "No description yet.";
        clone.querySelector("[data-forum-thread-count]").textContent = "0";
        clone.querySelector("[data-forum-post-count]").textContent = "0";
        clone.querySelector("[data-forum-last-author]").textContent = "Brian Modansky";
        clone.querySelector("[data-forum-last-date]").textContent = "Today";
        clone.querySelector("[data-forum-last-time]").textContent = new Date()
          .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
          .replace(/\s/g, "")
          .toLowerCase();
        bodyEl.appendChild(clone);
      }
      if (window.TownhallModals) window.TownhallModals.close();
      showStatus('The category "' + catTitle + '" was created.');
    }
  });
})();
