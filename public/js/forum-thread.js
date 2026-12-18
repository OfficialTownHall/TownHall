/* Forum thread page (forum-thread.html) — front-end only in the static
   site; in the Next.js app window.__TH__ is injected and
   js/app-wiring.js handles the page against the database instead.
   - Star rating: grey by default, hover preview, click to rate 1–5
     (rated stars turn yellow), persisted in localStorage.
   - "6 comments" toggle: flips its arrow and collapses/expands the
     comments section.
   - Every "Leave a Reply" link reveals a textarea directly underneath
     with a right-aligned blue "Reply" button; posting adds the
     comment/reply in place and updates the counts. The bottom
     "Leave a Reply" section posts a new comment too.
   - "Report Abuse" links open the report-abuse modal (js/modals.js);
     Submit validates, closes, and confirms. Nothing is sent anywhere. */
(function () {
  "use strict";

  if (window.__TH__) return; // Next.js app: app-wiring.js owns this page (database-backed).

  var RATING_KEY = "forum-thread-rating";
  var HELPFUL_KEY = "forum-thread-helpful";

  function showStatus(message) {
    var el = document.getElementById("thread-status");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /* ---------- Star rating ---------- */
  var ratingGroup = document.getElementById("star-rating");
  var ratingStatus = document.getElementById("rating-status");
  var stars = ratingGroup
    ? Array.prototype.slice.call(ratingGroup.querySelectorAll("[data-star]"))
    : [];
  var rating = 0;
  try {
    rating = parseInt(window.localStorage.getItem(RATING_KEY), 10) || 0;
  } catch (e) { /* storage unavailable: rating just won't persist */ }
  if (rating < 0 || rating > 5) rating = 0;

  function paintStars(upTo) {
    stars.forEach(function (star) {
      var value = parseInt(star.getAttribute("data-star"), 10);
      star.classList.toggle("is-on", value <= upTo);
      star.setAttribute("aria-checked", value === rating ? "true" : "false");
    });
  }

  function showRatingStatus() {
    if (!ratingStatus) return;
    if (rating > 0) {
      ratingStatus.textContent =
        "You rated this post " + rating + " out of 5 star" + (rating === 1 ? "" : "s") + ".";
      ratingStatus.classList.remove("hidden");
    } else {
      ratingStatus.classList.add("hidden");
    }
  }

  stars.forEach(function (star) {
    var value = parseInt(star.getAttribute("data-star"), 10);
    star.addEventListener("mouseenter", function () { paintStars(value); });
    star.addEventListener("focus", function () { paintStars(value); });
    star.addEventListener("click", function () {
      rating = value;
      try { window.localStorage.setItem(RATING_KEY, String(rating)); } catch (e) {}
      paintStars(rating);
      showRatingStatus();
    });
    star.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = Math.min(5, value + 1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = Math.max(1, value - 1);
      else if (e.key === "Home") next = 1;
      else if (e.key === "End") next = 5;
      if (next !== null) {
        e.preventDefault();
        stars[next - 1].focus();
      }
    });
  });
  if (ratingGroup) {
    ratingGroup.addEventListener("mouseleave", function () { paintStars(rating); });
    ratingGroup.addEventListener("focusout", function (e) {
      if (!ratingGroup.contains(e.relatedTarget)) paintStars(rating);
    });
  }
  paintStars(rating);
  showRatingStatus();

  /* ---------- Helpful button ---------- */
  var helpfulBtn = document.getElementById("helpful-btn");
  var helpfulCount = document.getElementById("helpful-count");
  var helpful = false;
  try { helpful = window.localStorage.getItem(HELPFUL_KEY) === "1"; } catch (e) {}
  function paintHelpful() {
    if (helpfulCount) helpfulCount.textContent = helpful ? "12" : "11";
    if (helpfulBtn) helpfulBtn.setAttribute("aria-pressed", helpful ? "true" : "false");
  }
  if (helpfulBtn) {
    helpfulBtn.addEventListener("click", function () {
      helpful = !helpful;
      try { window.localStorage.setItem(HELPFUL_KEY, helpful ? "1" : "0"); } catch (e) {}
      paintHelpful();
    });
  }
  paintHelpful();

  /* ---------- Comments collapse toggle ---------- */
  var commentsToggle = document.getElementById("comments-toggle");
  var commentsSection = document.getElementById("comments-section");
  var commentsArrow = document.getElementById("comments-arrow");
  var commentsLabel = document.getElementById("comments-count-label");
  var showingCount = document.getElementById("showing-count");
  var totalComments = 6;   /* as drawn: "6 comments" */
  var showingComments = 1; /* as drawn: "Showing 1 Comment" */

  function paintCounts() {
    if (commentsLabel) {
      commentsLabel.textContent =
        totalComments + " comment" + (totalComments === 1 ? "" : "s");
    }
    if (showingCount) {
      showingCount.textContent =
        "Showing " + showingComments + " Comment" + (showingComments === 1 ? "" : "s");
    }
  }

  function setCommentsOpen(open) {
    if (!commentsSection || !commentsToggle) return;
    commentsSection.classList.toggle("hidden", !open);
    commentsToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (commentsArrow) {
      commentsArrow.style.transform = open ? "" : "rotate(180deg)";
    }
  }

  if (commentsToggle) {
    commentsToggle.addEventListener("click", function () {
      setCommentsOpen(commentsToggle.getAttribute("aria-expanded") !== "true");
    });
  }

  /* ---------- Posting comments / replies ---------- */
  var replySeq = 1;

  function avatarSvg() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", "h-14 w-14 shrink-0 text-[#35648c]");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML =
      '<circle cx="50" cy="50" r="45" stroke="currentColor" stroke-width="6"/>' +
      '<circle cx="50" cy="38" r="15" fill="currentColor"/>' +
      '<path d="M20 84c5-17 16-25 30-25s25 8 30 25c-9 7-19 11-30 11s-21-4-30-11Z" fill="currentColor"/>';
    return svg;
  }

  function buildReplyForm(kind) {
    replySeq += 1;
    var id = "reply-form-" + replySeq;
    var wrap = document.createElement("div");
    wrap.id = id;
    wrap.setAttribute("data-reply-form", "");
    wrap.setAttribute("data-reply-kind", kind);
    wrap.className = "mt-4 hidden";

    var label = document.createElement("label");
    label.htmlFor = id + "-text";
    label.className = "sr-only";
    label.textContent = "Leave a reply";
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

  function buildComment(text, nested) {
    var article = document.createElement("article");
    article.setAttribute("data-comment", "");
    article.className = nested
      ? "ml-4 border-l-2 border-dashed border-[#35648c] py-4 pl-4 md:ml-10 md:pl-6"
      : "border-t border-dashed border-[#35648c] py-6";

    var head = document.createElement("div");
    head.className = "flex flex-wrap items-center gap-x-4 gap-y-2";
    head.appendChild(avatarSvg());
    var name = document.createElement("p");
    name.className = "text-xl font-bold text-[#35648c] md:text-2xl";
    name.textContent = "Brian Modansky";
    var when = document.createElement("p");
    when.className = "text-lg text-gray-600";
    when.textContent = "Just now";
    var report = document.createElement("a");
    report.href = "#";
    report.setAttribute("data-modal-open", "report-abuse");
    report.setAttribute("data-report-abuse", "");
    report.className = "ml-auto font-bold text-[#35648c] hover:underline";
    report.textContent = "Report Abuse";
    head.appendChild(name);
    head.appendChild(when);
    head.appendChild(report);

    var body = document.createElement("div");
    body.className = "mt-4 space-y-6 text-lg leading-relaxed";
    text.split(/\n\s*\n/).forEach(function (para) {
      var p = document.createElement("p");
      p.textContent = para.trim();
      body.appendChild(p);
    });

    var form = buildReplyForm("comment");
    var linkRow = document.createElement("p");
    linkRow.className = "mt-3";
    var link = document.createElement("a");
    link.href = "#";
    link.setAttribute("data-reply-toggle", form.id);
    link.setAttribute("aria-expanded", "false");
    link.setAttribute("aria-controls", form.id);
    link.className = "dashed-link font-bold";
    link.textContent = "Leave a Reply";
    linkRow.appendChild(link);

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

  function postComment(text) {
    var list = document.getElementById("comments-list");
    if (!list) return;
    list.appendChild(buildComment(text, false));
    totalComments += 1;
    showingComments += 1;
    paintCounts();
    setCommentsOpen(true);
  }

  function postReply(form, text) {
    var article = form.closest("[data-comment]");
    var replies = article ? article.querySelector("[data-replies]") : null;
    if (!replies) { postComment(text); return; }
    replies.appendChild(buildComment(text, true));
    totalComments += 1;
    paintCounts();
    setCommentsOpen(true);
  }

  /* ---------- Delegated clicks: reply links, Reply buttons, Report Abuse ---------- */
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

    var submit = e.target.closest("[data-reply-submit]");
    if (submit) {
      var replyForm = submit.closest("[data-reply-form]");
      if (!replyForm) return;
      var replyText = replyForm.querySelector("textarea");
      var replyError = replyForm.querySelector("[data-reply-error]");
      var value = replyText ? replyText.value.trim() : "";
      if (!value) {
        if (replyError) {
          replyError.textContent = "Please write a reply before posting.";
          replyError.classList.remove("hidden");
        }
        if (replyText) replyText.focus();
        return;
      }
      if (replyError) replyError.classList.add("hidden");
      if (replyForm.getAttribute("data-reply-kind") === "comment") {
        postReply(replyForm, value);
        showStatus("Your reply was posted.");
      } else {
        postComment(value);
        showStatus("Your reply was posted to the thread.");
      }
      replyText.value = "";
      replyForm.classList.add("hidden");
      var owner = document.querySelector(
        '[data-reply-toggle="' + replyForm.id + '"]'
      );
      if (owner) owner.setAttribute("aria-expanded", "false");
      return;
    }

    if (e.target.closest("[data-report-abuse]")) {
      /* js/site.js opens the modal; focus its textarea once injected. */
      window.setTimeout(function () {
        var field = document.getElementById("report-abuse-text");
        if (field) field.focus();
      }, 50);
      return;
    }

    var reportSubmit = e.target.closest("[data-report-submit]");
    if (reportSubmit) {
      var panel = reportSubmit.closest(".modal-panel") || document;
      var field = panel.querySelector("#report-abuse-text");
      var error = panel.querySelector("[data-report-error]");
      if (!field || !field.value.trim()) {
        if (error) {
          error.textContent = "Please describe the abuse before submitting.";
          error.classList.remove("hidden");
        }
        if (field) field.focus();
        return;
      }
      if (window.TownhallModals) window.TownhallModals.close();
      showStatus("Thank you — your report was submitted for review.");
    }
  });

  /* ---------- Bottom "Leave a Reply" section ---------- */
  var bottomSubmit = document.getElementById("bottom-reply-submit");
  if (bottomSubmit) {
    bottomSubmit.addEventListener("click", function () {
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
      postComment(value);
      field.value = "";
      showStatus("Your reply was posted to the thread.");
    });
  }

  /* Comments are shown by default (Brian, 2026-12-18), matching the
     template's first paint; the toggle still collapses/expands. */
  setCommentsOpen(true);
  paintCounts();
})();
