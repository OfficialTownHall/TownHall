/**
 * TownHall — Account Settings page behaviour (front-end demo only).
 *
 *  - Subject expert tags: a vanilla-JS tag input. No tag library is
 *    vendored for this site, so this is plain JavaScript consistent with
 *    the site's other page scripts. Type a tag and press Enter (or a
 *    comma) to add it as a removable pill; click a pill's × to remove
 *    it. The text field starts empty; the member's existing tags are
 *    rendered as pills in the HTML. Duplicates (case-insensitive) are
 *    ignored. Nothing is submitted or stored anywhere.
 *  - Validation: on blur of each field and when Save is clicked, the
 *    fields listed in RULES are checked and an inline error message is
 *    shown under any invalid field (required fields left empty, bad
 *    email format, bad URL format, bad phone format). Save is blocked
 *    while any field is invalid; when valid, Save stays a "#" placeholder
 *    link, as before — nothing is saved.
 *  - Change Profile Picture modal (partials/modals/change-photo.html):
 *    choosing a file shows a live preview; Save Photo swaps the chosen
 *    image into the profile-picture slot on this page. Front-end demo
 *    only: the image is never uploaded or saved anywhere.
 */
document.addEventListener("DOMContentLoaded", () => {
  /* ---------- Subject expert tags ---------- */
  var tagBox = document.getElementById("expert-tags");
  var tagInput = document.getElementById("expert-tag-input");

  if (tagBox && tagInput) {
    tagInput.value = ""; // the field must start empty

    function makePill(tag) {
      var pill = document.createElement("span");
      pill.className =
        "expert-tag inline-flex items-center gap-2 rounded-md bg-[#f0f0f0] px-5 py-2.5 text-lg text-gray-600";
      pill.textContent = tag;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className =
        "expert-tag-remove cursor-pointer text-xl font-bold leading-none text-gray-500 hover:text-red-700";
      remove.setAttribute("aria-label", "Remove tag " + tag);
      remove.innerHTML = "&times;";
      pill.appendChild(remove);
      return pill;
    }

    function addTagFromInput() {
      var value = tagInput.value.replace(/,+$/, "").trim();
      if (!value) {
        tagInput.value = "";
        return;
      }
      var duplicate = Array.from(
        tagBox.querySelectorAll(".expert-tag")
      ).some(function (el) {
        var existing = el.childNodes[0] ? el.childNodes[0].textContent : "";
        return existing.trim().toLowerCase() === value.toLowerCase();
      });
      if (!duplicate) tagBox.insertBefore(makePill(value), tagInput);
      tagInput.value = "";
    }

    tagInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        addTagFromInput();
      }
    });

    tagBox.addEventListener("click", (e) => {
      var remove =
        e.target && e.target.closest
          ? e.target.closest(".expert-tag-remove")
          : null;
      if (!remove) return;
      var pill = remove.closest(".expert-tag");
      if (pill) pill.remove();
      tagInput.focus();
    });
  }

  /* ---------- Validation ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var URL_RE = /^https?:\/\/\S+$/i;
  var PHONE_RE = /^[+()\-.\s\d]{7,}$/; // digits plus common separators

  // Only the fields this page actually has; no new fields invented.
  var RULES = [
    {
      id: "first-name",
      required: true,
      requiredMessage: "First name is required.",
    },
    {
      id: "last-name",
      required: true,
      requiredMessage: "Last name is required.",
    },
    {
      id: "username",
      required: true,
      requiredMessage: "Username is required.",
    },
    {
      id: "email-address",
      required: true,
      requiredMessage: "Email address is required.",
      pattern: EMAIL_RE,
      invalidMessage: "Enter a valid email address.",
    },
    {
      id: "phone-number",
      pattern: PHONE_RE,
      invalidMessage: "Enter a valid phone number.",
    },
    {
      id: "website-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid website URL, starting with http:// or https://.",
    },
    {
      id: "github-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid GitHub URL, starting with http:// or https://.",
    },
    {
      id: "facebook-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid Facebook URL, starting with http:// or https://.",
    },
    {
      id: "x-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid X URL, starting with http:// or https://.",
    },
    {
      id: "linkedin-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid LinkedIn URL, starting with http:// or https://.",
    },
    {
      id: "reddit-url",
      pattern: URL_RE,
      invalidMessage:
        "Enter a valid Reddit URL, starting with http:// or https://.",
    },
  ];

  function setError(input, errorEl, message) {
    if (!input || !errorEl) return;
    if (message) {
      errorEl.textContent = message;
      errorEl.classList.remove("hidden");
      input.classList.add("border-red-600");
      input.setAttribute("aria-invalid", "true");
    } else {
      errorEl.textContent = "";
      errorEl.classList.add("hidden");
      input.classList.remove("border-red-600");
      input.removeAttribute("aria-invalid");
    }
  }

  function validateRule(rule) {
    var input = document.getElementById(rule.id);
    if (!input) return true;
    var errorEl = document.getElementById(rule.id + "-error");
    var value = input.value.trim();
    if (rule.required && value === "") {
      setError(input, errorEl, rule.requiredMessage);
      return false;
    }
    if (value !== "" && rule.pattern && !rule.pattern.test(value)) {
      setError(input, errorEl, rule.invalidMessage);
      return false;
    }
    setError(input, errorEl, "");
    return true;
  }

  RULES.forEach((rule) => {
    var input = document.getElementById(rule.id);
    if (input) input.addEventListener("blur", () => validateRule(rule));
  });

  var saveBtn = document.getElementById("account-save");
  if (saveBtn) {
    saveBtn.addEventListener("click", (e) => {
      var results = RULES.map(validateRule);
      var firstBad = results.indexOf(false);
      if (firstBad !== -1) {
        e.preventDefault();
        var badInput = document.getElementById(RULES[firstBad].id);
        if (badInput) badInput.focus();
      }
      // When valid, Save stays a "#" placeholder link: nothing is saved.
    });
  }

  /* ---------- Change Profile Picture modal ---------- */
  // The modal markup is injected into #modal-root at open time
  // (js/modals.js), so all listeners are delegated from the document,
  // following the member-profile.js photo-upload pattern. Choosing a
  // file shows a live preview; Save Photo swaps the chosen image into
  // the profile-picture slot on this page. Front-end demo only: the
  // image is never uploaded or saved anywhere.
  function resetChangePhoto() {
    var input = document.getElementById("change-photo-file");
    if (input) {
      input.value = "";
      input.classList.remove("border-red-600");
    }
    var preview = document.getElementById("change-photo-preview");
    if (preview) {
      preview.classList.add("hidden");
      preview.removeAttribute("src");
    }
    var empty = document.getElementById("change-photo-preview-empty");
    if (empty) empty.classList.remove("hidden");
    var error = document.getElementById("change-photo-error");
    if (error) error.classList.add("hidden");
  }

  // Reset the file input and preview each time the modal opens (site.js
  // opens the modal synchronously in the same click dispatch; reset on
  // the next tick, after the markup is injected).
  document.addEventListener("click", (e) => {
    var trigger =
      e.target && e.target.closest
        ? e.target.closest('[data-modal-open="change-photo"]')
        : null;
    if (trigger) setTimeout(resetChangePhoto, 0);
  });

  // Live preview for the photo file input inside the modal.
  document.addEventListener("change", (e) => {
    if (!e.target || e.target.id !== "change-photo-file") return;
    var input = e.target;
    var preview = document.getElementById("change-photo-preview");
    var empty = document.getElementById("change-photo-preview-empty");
    var error = document.getElementById("change-photo-error");
    if (error) error.classList.add("hidden");
    input.classList.remove("border-red-600");
    if (!input.files || !input.files[0] || !preview) return;
    preview.src = URL.createObjectURL(input.files[0]);
    preview.classList.remove("hidden");
    if (empty) empty.classList.add("hidden");
  });

  // Save Photo: apply the chosen image to the page, front-end only.
  document.addEventListener("click", (e) => {
    var saveBtn =
      e.target && e.target.closest
        ? e.target.closest("#change-photo-save")
        : null;
    if (!saveBtn) return;
    var input = document.getElementById("change-photo-file");
    var error = document.getElementById("change-photo-error");
    if (!input || !input.files || !input.files[0]) {
      if (error) error.classList.remove("hidden");
      if (input) {
        input.classList.add("border-red-600");
        input.focus();
      }
      return;
    }
    var slot = document.getElementById("profile-picture-slot");
    if (slot) {
      var img = document.createElement("img");
      img.src = URL.createObjectURL(input.files[0]);
      img.alt = "Profile picture";
      img.className = "h-28 w-28 rounded-lg object-cover";
      slot.textContent = "";
      slot.appendChild(img);
    }
    if (window.TownhallModals) window.TownhallModals.close();
  });
});
