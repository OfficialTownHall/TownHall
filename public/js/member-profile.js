/**
 * TownHall — member profile pages (member-profile.html,
 * member-profile-voting-history.html, member-profile-experience.html).
 *
 * 1. "Complete Profile" live ring (member-profile.html only): a Chart.js
 *    doughnut with 10 equal segments. No steps are done yet (0%);
 *    each checked item in the "Complete Profile" checklist adds one
 *    segment (10%), so checking all 3 checklist items only reaches
 *    30%. The ring, the centre percentage and the "N of 10
 *    steps complete" line all repaint from the checkboxes, so checking
 *    or unchecking an item — or saving its modal form — updates the
 *    indicator live. Guarded: runs only when #profile-chart exists.
 *
 * 2. Pill tab bar (member-profile.html only): site.js's generic tabs
 *    toggle a fixed set of classes (bg-white / bg-transparent /
 *    border-gray-300 / border-transparent), so the pill look is
 *    re-painted here after every tab click (setTimeout 0, after
 *    site.js's handler) and once on load: active = solid brand-dark
 *    pill with white text, idle = light-grey pill. Standalone pages
 *    use plain links, so their active state is static markup.
 *
 * 3. Mobile profile-tab dropdown (#profile-tab-select, Round 19):
 *    below md the pill tablist is hidden and a <select> takes its
 *    place (same styling as the Round 15 #subnav-select). On
 *    member-profile.html the options are the tab names and choosing
 *    one clicks the matching [data-tab] pill, so site.js's generic
 *    tab toggle and paintProfileTabs() run exactly as a pill click
 *    (including the "View Voting History" button, which clicks the
 *    pill). On the standalone pages the pills are plain links, so
 *    the options are the pill hrefs and choosing one navigates to
 *    that page. The select is kept in sync when a pill is clicked.
 *
 * 4. Generic "member-link" modal: links/buttons with
 *    data-modal-open="member-link" carry data-link-title / data-link-body
 *    and, where the action has related fields, data-link-form
 *    ("add-skill", "upload-photo", "add-about",
 *    "update-cover", "download-resume"). This listener was registered
 *    before site.js's DOMContentLoaded handler, so it runs first in the
 *    click dispatch and fills the injected panel's title/body and shows
 *    the matching form panel on the next tick, after modals.js has
 *    injected the fragment. Add Skill saves through
 *    js/complete-profile.js (TownhallProfileSkills: the expertTags
 *    field/API in the app, browser-local on the static site) and
 *    the skill appears in the sidebar Experience list; the other
 *    forms apply front-end only: the photo upload
 *    replaces the avatar on Save, the cover upload replaces the
 *    primary cover photo live when picked (FileReader data URL) and
 *    on Save, About text replaces the About Brian paragraph, and
 *    completing a checklist form checks that item (which updates
 *    the ring).
 */
(function () {
  /* ---------- 0. "About <first name>" headings ---------- */
  (function () {
    var first = "";
    var params = new URLSearchParams(window.location.search);
    var viewId = params.get("id");
    if (window.__TH__ && window.__TH__.user && window.__TH__.user.name &&
        (!viewId || String(window.__TH__.user.id) === String(viewId))) {
      first = String(window.__TH__.user.name).trim().split(/\s+/)[0];
    } else if (!window.__TH__ && window.TownhallSettings) {
      var profile = window.TownhallSettings.section("profile") || {};
      first = String(profile["first-name"] || "").trim().split(/\s+/)[0] || "";
    }
    if (!first) {
      var h1 = document.querySelector("h1");
      first = h1 ? h1.textContent.trim().split(/\s+/)[0] : "";
    }
    if (first) {
      window.__thAboutFirstName = first;
      document.querySelectorAll("[data-about-firstname]").forEach(function (el) {
        el.textContent = first;
      });
      document.querySelectorAll('[aria-label*="Brian"]').forEach(function (el) {
        el.setAttribute("aria-label",
          el.getAttribute("aria-label").replace(/\bBrian\b/g, first));
      });
      // About video modal is injected on open: rename it too.
      new MutationObserver(function (mutations) {
        var name = window.__thAboutFirstName || first;
        mutations.forEach(function (m) {
          m.addedNodes.forEach(function (node) {
            if (node.nodeType !== 1) return;
            var els = [node].concat(Array.prototype.slice.call(
              node.querySelectorAll ? node.querySelectorAll("*") : []));
            els.forEach(function (el) {
              ["aria-label", "title"].forEach(function (attr) {
                var v = el.getAttribute && el.getAttribute(attr);
                if (v && v.indexOf("About Brian") !== -1)
                  el.setAttribute(attr, v.replace(/About Brian/g, "About " + name));
              });
              Array.prototype.slice.call(el.childNodes || []).forEach(function (n) {
                if (n.nodeType === 3 && n.textContent.indexOf("About Brian") !== -1)
                  n.textContent = n.textContent.replace(/About Brian/g, "About " + name);
              });
            });
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  })();

  /* ---------- 1. Live profile-completion ring ---------- */
  var BLUES = [
    "#a8c6de",
    "#8fb4d4",
    "#6f9cc4",
    "#5b8fb8",
    "#4a7fae",
    "#3d7099",
    "#335f82",
    "#2a4e6b",
    "#23405c",
    "#1d3349",
    "#16283a",
  ];
  var PALE = "#dde3d5";
  var BASE_DONE = 0; // no steps are complete yet; the 3 checklist items build up from 0
  var TOTAL_STEPS = 12;

  function ringColors(filled) {
    var colors = [];
    for (var i = 0; i < TOTAL_STEPS; i++) {
      colors.push(i < filled ? BLUES[i] : PALE);
    }
    return colors;
  }

  var profileChart = null;
  var canvas = document.getElementById("profile-chart");
  if (canvas && typeof window.Chart !== "undefined") {
    profileChart = new window.Chart(canvas, {
      type: "doughnut",
      data: {
        datasets: [
          {
            data: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
            backgroundColor: ringColors(BASE_DONE),
            borderColor: "#ffffff",
            borderWidth: 3,
            hoverOffset: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "70%",
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false },
        },
        animation: { animateRotate: false },
      },
    });
  }

  function checkedCount() {
    return document.querySelectorAll(".profile-check:checked").length;
  }

  function updateProfileRing() {
    var done = BASE_DONE + checkedCount();
    if (done > TOTAL_STEPS) done = TOTAL_STEPS;
    var pct = Math.round((done / TOTAL_STEPS) * 100);
    var pctEl = document.getElementById("profile-percent");
    if (pctEl) pctEl.textContent = pct + "%";
    var statusEl = document.getElementById("profile-status");
    if (statusEl) {
      statusEl.textContent = done + " of " + TOTAL_STEPS + " steps complete";
    }
    if (canvas) canvas.setAttribute("aria-label", "Profile " + pct + " percent complete");
    if (profileChart) {
      profileChart.data.datasets[0].backgroundColor = ringColors(done);
      profileChart.update();
    }
  }

  function checkItem(key) {
    var box = document.querySelector('.profile-check[data-complete-item="' + key + '"]');
    if (box) box.checked = true;
    updateProfileRing();
  }

  /* ---------- 2. Pill tab bar ---------- */
  function paintProfileTabs() {
    document.querySelectorAll("[data-tabs] [data-tab]").forEach(function (b) {
      var on = b.getAttribute("aria-selected") === "true";
      // Strip the classes site.js's generic tab toggle leaves behind,
      // then apply the pill active/idle look.
      b.classList.remove(
        "bg-white",
        "bg-transparent",
        "border-transparent",
        "border-gray-300",
        "bg-brand-dark",
        "bg-gray-100",
        "text-white",
        "text-gray-700",
        "border-brand-dark",
        "font-bold",
        "shadow"
      );
      if (on) {
        b.classList.add("bg-brand-dark", "text-white", "border-brand-dark", "font-bold", "shadow");
      } else {
        b.classList.add("bg-gray-100", "text-gray-700", "border-gray-300");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    paintProfileTabs();
    updateProfileRing();
  });
  // Repaint after site.js has toggled its tab classes for the click.
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-tab]")) {
      setTimeout(paintProfileTabs, 0);
    }
  });
  // "View Voting History" button at the bottom of Recent Votes: switch
  // to the Voting History tab on this page instead of navigating to
  // vote-history.html. It clicks the real tab button, so site.js's
  // generic tab toggle and paintProfileTabs() above both run exactly
  // as if the tab itself had been clicked, then scrolls the tab bar
  // into view (the button sits at the bottom of the Member Info panel).
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("#view-voting-history-btn")) return;
    var tab = document.querySelector('[data-tab="Voting History"]');
    if (!tab) return;
    tab.click();
    tab.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  // Checking / unchecking a checklist item updates the ring live.
  document.addEventListener("change", function (e) {
    if (e.target.closest && e.target.closest(".profile-check")) {
      updateProfileRing();
    }
  });

  /* ---------- 3. Mobile profile-tab dropdown ---------- */
  // #profile-tab-select exists on all three profile pages (Round 19).
  // On member-profile.html the options are the tab names: choosing one
  // clicks the matching [data-tab] pill, so site.js's generic tab
  // toggle and paintProfileTabs() above run exactly as if the pill
  // itself had been clicked — same panel swap, same active styling,
  // and the "View Voting History" button keeps working because it
  // clicks the pill too. On the standalone pages the pills are plain
  // links, so the options are the pill hrefs and choosing one
  // navigates to that page (only when a matching pill link exists).
  var profileTabSelect = document.getElementById("profile-tab-select");
  if (profileTabSelect) {
    profileTabSelect.addEventListener("change", function () {
      var value = profileTabSelect.value;
      var tab = document.querySelector('[data-tab="' + value + '"]');
      if (tab) {
        tab.click();
        return;
      }
      var pillLink = document.querySelector('[role="tablist"] a[href="' + value + '"]');
      if (pillLink) window.location.href = value;
    });
    // Keep the dropdown in sync when a desktop pill is clicked (the
    // "View Voting History" button clicks the pill, so it syncs too).
    document.addEventListener("click", function (e) {
      var tab = e.target.closest ? e.target.closest("[data-tab]") : null;
      if (tab) profileTabSelect.value = tab.getAttribute("data-tab");
    });
  }

  /* ---------- 4. Generic member-link modal ---------- */
  function closeModal() {
    if (window.TownhallModals && window.TownhallModals.close) {
      window.TownhallModals.close();
    }
  }

  function appendSkill(text) {
    var list = document.getElementById("experience-skill-list");
    if (!list) return;
    var placeholder = list.querySelector("[data-skill-placeholder]");
    if (placeholder) placeholder.remove();
    var li = document.createElement("li");
    var a = document.createElement("a");
    a.href = "expert-search.html?tag=" +
      encodeURIComponent(String(text).split(/\s+—\s+/)[0].trim());
    a.className = "dashed-link";
    a.textContent = text;
    li.appendChild(a);
    list.appendChild(li);
  }

  // The cover image most recently picked in the Update Cover Image
  // modal, as a data URL (FileReader). Applied to the page cover live
  // on change and reused by Save; cleared each time the modal opens.
  var pendingCoverDataUrl = "";

  // Set the primary cover photo on the page (front-end only, nothing
  // uploaded or stored). The cover img carries id="profile-cover-img";
  // the alt-text selector is a fallback for any copy without the id.
  function applyCoverImage(dataUrl) {
    var coverImg =
      document.getElementById("profile-cover-img") ||
      document.querySelector(
        'img[alt="Brian Modansky’s cover photo — code on a screen"]'
      );
    // Only on an actual change: re-assigning the same src would
    // repaint/flash the cover the server already defined.
    if (coverImg && coverImg.src !== dataUrl) {
      coverImg.src = dataUrl;
      coverImg.setAttribute("data-profile-cover", "saved");
    }
  }

  // Read an image file as a data URL, then call done(dataUrl).
  // Falls back to a blob URL when FileReader is unavailable.
  function readImageAsDataUrl(file, done) {
    if (typeof FileReader !== "undefined") {
      var reader = new FileReader();
      reader.onload = function () {
        done(reader.result);
      };
      reader.onerror = function () {
        done(URL.createObjectURL(file));
      };
      reader.readAsDataURL(file);
    } else {
      done(URL.createObjectURL(file));
    }
  }

  document.addEventListener("click", function (e) {
    var trigger = e.target.closest('[data-modal-open="member-link"]');
    if (!trigger) return;
    var title = trigger.getAttribute("data-link-title") || "Profile";
    var body = trigger.getAttribute("data-link-body") || "";
    var form = trigger.getAttribute("data-link-form") || "";
    // site.js opens the modal synchronously in the same click dispatch
    // (its handler was registered after this one); fill the injected
    // panel on the next tick.
    setTimeout(function () {
      var titleEl = document.getElementById("member-link-title");
      var bodyEl = document.getElementById("member-link-body");
      if (titleEl) titleEl.textContent = title;
      if (bodyEl) bodyEl.textContent = body;
      var extra = document.getElementById("member-link-extra");
      var saveBtn = document.getElementById("member-link-save");
      var shown = null;
      if (extra) {
        extra.querySelectorAll("[data-link-form-panel]").forEach(function (panel) {
          var match = !!form && panel.getAttribute("data-link-form-panel") === form;
          panel.classList.toggle("hidden", !match);
          if (match) shown = panel;
        });
        extra.classList.toggle("hidden", !shown);
      }
      if (saveBtn) {
        saveBtn.classList.toggle("hidden", !shown);
        saveBtn.setAttribute("data-form", form || "");
      }
      // Reset the Add Skill tag field each time the modal opens.
      var skillTagsBox = document.getElementById("member-link-skill-tags");
      if (skillTagsBox) {
        skillTagsBox.querySelectorAll(".skill-tag").forEach(function (pill) {
          pill.remove();
        });
      }
      var skillTagsInput = document.getElementById("member-link-skill-tags-input");
      if (skillTagsInput) skillTagsInput.value = "";
      // Reset file inputs and previews each time the modal opens.
      ["member-link-photo-file", "member-link-cover-file"].forEach(function (id) {
        var input = document.getElementById(id);
        if (input) input.value = "";
      });
      // Forget any cover image picked in a previous opening, so Save
      // never applies a stale file.
      pendingCoverDataUrl = "";
      ["member-link-photo-preview", "member-link-cover-preview"].forEach(function (id) {
        var img = document.getElementById(id);
        if (img) {
          img.classList.add("hidden");
          img.removeAttribute("src");
        }
      });
    }, 0);
  });

  // Add Skill "More skills" field (partials/modals/member-link.html):
  // same look and behaviour as the Skills field on
  // account-settings.html (js/account-settings.js). Type a skill and press
  // Enter (or a comma) to add it as a removable pill; click a pill's × to
  // remove it. Duplicates (case-insensitive) are ignored. Delegated from
  // the document because the modal markup is injected at open time.
  function makeSkillTagPill(tag) {
    var pill = document.createElement("span");
    pill.className =
      "skill-tag inline-flex items-center gap-2 rounded-md bg-[#f0f0f0] px-5 py-2.5 text-lg text-gray-600";
    pill.textContent = tag;
    var remove = document.createElement("button");
    remove.type = "button";
    remove.className =
      "skill-tag-remove cursor-pointer text-xl font-bold leading-none text-gray-500 hover:text-red-700";
    remove.setAttribute("aria-label", "Remove skill " + tag);
    remove.innerHTML = "&times;";
    pill.appendChild(remove);
    return pill;
  }

  document.addEventListener("keydown", function (e) {
    if (!e.target || e.target.id !== "member-link-skill-tags-input") return;
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    var input = e.target;
    var box = document.getElementById("member-link-skill-tags");
    if (!box) return;
    var value = input.value.replace(/,+$/, "").trim();
    if (!value) {
      input.value = "";
      return;
    }
    var duplicate = Array.from(box.querySelectorAll(".skill-tag")).some(function (el) {
      var existing = el.childNodes[0] ? el.childNodes[0].textContent : "";
      return existing.trim().toLowerCase() === value.toLowerCase();
    });
    if (!duplicate) box.insertBefore(makeSkillTagPill(value), input);
    input.value = "";
  });

  document.addEventListener("click", function (e) {
    var remove =
      e.target && e.target.closest
        ? e.target.closest(".skill-tag-remove")
        : null;
    if (!remove) return;
    var pill = remove.closest(".skill-tag");
    if (pill) pill.remove();
    var input = document.getElementById("member-link-skill-tags-input");
    if (input) input.focus();
  });

  // Live preview for the photo / cover file inputs inside the modal.
  // Cover: the picked file also replaces the primary cover photo on
  // the page live (FileReader data URL, front-end only — nothing is
  // uploaded or stored), as well as the preview inside the modal.
  document.addEventListener("change", function (e) {
    var input = e.target.closest
      ? e.target.closest("#member-link-photo-file, #member-link-cover-file")
      : null;
    if (!input || !input.files || !input.files[0]) return;
    var file = input.files[0];
    if (input.id === "member-link-cover-file") {
      var coverPreview = document.getElementById("member-link-cover-preview");
      readImageAsDataUrl(file, function (dataUrl) {
        pendingCoverDataUrl = dataUrl;
        if (coverPreview) {
          coverPreview.src = dataUrl;
          coverPreview.classList.remove("hidden");
        }
        applyCoverImage(dataUrl);
      });
      return;
    }
    var photoPreview = document.getElementById("member-link-photo-preview");
    if (!photoPreview) return;
    photoPreview.src = URL.createObjectURL(file);
    photoPreview.classList.remove("hidden");
  });

  // Save button: apply the visible form, front-end only.
  document.addEventListener("click", function (e) {
    var saveBtn = e.target.closest ? e.target.closest("#member-link-save") : null;
    if (!saveBtn) return;
    var form = saveBtn.getAttribute("data-form") || "";
    var focusInvalid = function (el) {
      if (el) {
        el.style.borderColor = "#dc2626";
        el.focus();
      }
    };

    if (form === "add-skill") {
      var nameEl = document.getElementById("member-link-skill-name");
      var name = nameEl ? nameEl.value.trim() : "";
      if (!name) {
        focusInvalid(nameEl);
        return;
      }
      var levelEl = document.getElementById("member-link-skill-level");
      var level = levelEl ? levelEl.value : "";
      var yearsEl = document.getElementById("member-link-skill-years");
      var years = yearsEl ? yearsEl.value.trim() : "";
      if (years && (!/^\d+$/.test(years) || Number(years) > 60)) {
        focusInvalid(yearsEl);
        return;
      }
      var label = name + " — " + level;
      if (years) label += " · " + years + (years === "1" ? " year" : " years");
      var entries = [label];
      // Any more skills typed into the pill field are added too.
      var skillTagsBox = document.getElementById("member-link-skill-tags");
      if (skillTagsBox) {
        skillTagsBox.querySelectorAll(".skill-tag").forEach(function (pill) {
          var tag = pill.childNodes[0] ? pill.childNodes[0].textContent.trim() : "";
          if (tag) entries.push(tag);
        });
      }
      var finishAddSkill = function () {
        if (nameEl) nameEl.value = "";
        if (yearsEl) yearsEl.value = "";
        checkItem("skills");
        closeModal();
      };
      if (window.TownhallProfileSkills && window.TownhallProfileSkills.add) {
        saveBtn.disabled = true;
        window.TownhallProfileSkills.add(entries).then(function () {
          saveBtn.disabled = false;
          finishAddSkill();
        }).catch(function (err) {
          saveBtn.disabled = false;
          var errorEl = document.getElementById("member-link-error");
          if (!errorEl) {
            errorEl = document.createElement("p");
            errorEl.id = "member-link-error";
            errorEl.setAttribute("role", "alert");
            errorEl.style.cssText = "margin-top:1rem;color:#b91c1c;font-weight:600";
            saveBtn.parentNode.parentNode.insertBefore(errorEl, saveBtn.parentNode);
          }
          errorEl.textContent = (err && err.message) || "Could not save that skill. Please try again.";
        });
      } else {
        entries.forEach(appendSkill);
        finishAddSkill();
      }
      return;
    }

    if (form === "upload-photo") {
      var photoInput = document.getElementById("member-link-photo-file");
      if (!photoInput || !photoInput.files || !photoInput.files[0]) {
        focusInvalid(photoInput);
        return;
      }
      var photoUrl = URL.createObjectURL(photoInput.files[0]);
      document.querySelectorAll('img[alt="Brian Modansky"]').forEach(function (img) {
        img.src = photoUrl;
      });
      checkItem("photo");
      closeModal();
      return;
    }

    if (form === "add-about") {
      var aboutEl = document.getElementById("member-link-about-text");
      var about = aboutEl ? aboutEl.value.trim() : "";
      if (!about) {
        focusInvalid(aboutEl);
        return;
      }
      var aboutPara = document.getElementById("about-brian-text");
      if (aboutPara) aboutPara.textContent = about;
      var aboutSectionEl = document.getElementById("about-brian-section");
      if (aboutSectionEl) aboutSectionEl.classList.remove("hidden");
      if (aboutEl) aboutEl.value = "";
      checkItem("about");
      closeModal();
      return;
    }

    if (form === "update-cover") {
      var coverInput = document.getElementById("member-link-cover-file");
      if (!coverInput || !coverInput.files || !coverInput.files[0]) {
        focusInvalid(coverInput);
        return;
      }
      // Reuse the data URL already read on change when available;
      // otherwise read the file now (FileReader is async, so the
      // modal closes after the cover has been applied).
      if (pendingCoverDataUrl) {
        applyCoverImage(pendingCoverDataUrl);
        closeModal();
        return;
      }
      readImageAsDataUrl(coverInput.files[0], function (dataUrl) {
        applyCoverImage(dataUrl);
        closeModal();
      });
      return;
    }

    // download-resume (and any plain form): nothing to apply — the
    // download itself is not connected yet, so just close the modal.
    closeModal();
  });
})();

/* Saved experience paragraph on profile pages without the Complete
 * Profile section (standalone Experience page, static site): paint
 * the Professional Summary / right-rail paragraph from the Complete
 * Profile store. Any non-empty text counts, however short. In the
 * app, js/app-wiring.js + js/complete-profile.js own this. */
document.addEventListener("DOMContentLoaded", function () {
  if (window.__TH__) return;
  var saved = null;
  try {
    saved = JSON.parse(localStorage.getItem("townhall.completeProfile.v1") || "null");
  } catch (e) { /* ignore */ }
  var text = saved && typeof saved.experience === "string" ? saved.experience : "";
  if (!text.trim()) return;
  document.querySelectorAll(
    "#experience-paragraph, [data-experience-paragraph]"
  ).forEach(function (el) {
    el.textContent = text;
    el.classList.remove("hidden");
  });
});
