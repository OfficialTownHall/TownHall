/**
 * TownHall site — shared interactions (vanilla JS).
 * Used by every page. Page-specific behaviour lives in js/<page>.js.
 * (css/tailwind.css is compiled once from css/input.css — see README.)
 */
document.addEventListener("DOMContentLoaded", () => {
  /* ---------- Placeholder links: "#" goes nowhere for now ---------- */
  document.querySelectorAll('a[href="#"]').forEach((a) => {
    a.addEventListener("click", (e) => e.preventDefault());
  });

  /* ---------- Top-bar "User Brian" dropdown ---------- */
  const brianBtn = document.getElementById("brian-menu-btn");
  const brianMenu = document.getElementById("brian-menu");
  if (brianBtn && brianMenu) {
    brianBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = brianMenu.classList.toggle("hidden");
      brianBtn.setAttribute("aria-expanded", open ? "false" : "true");
    });
    document.addEventListener("click", (e) => {
      if (!brianMenu.classList.contains("hidden") && !e.target.closest("#brian-menu-wrap")) {
        brianMenu.classList.add("hidden");
        brianBtn.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        brianMenu.classList.add("hidden");
        brianBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ---------- Mobile hamburger menu (Round 15) ----------
   * #mobile-nav-btn toggles #mobile-nav-menu (both live in the header
   * partial, so they exist on every page). Clicking any link/button
   * inside the menu closes it; Escape closes it while open. This is
   * independent of the Brian dropdown above — separate elements, no
   * shared state — and the button deliberately does NOT stopPropagation,
   * so the Brian dropdown's document click-closer still runs. */
  const mobileNavBtn = document.getElementById("mobile-nav-btn");
  const mobileNavMenu = document.getElementById("mobile-nav-menu");
  if (mobileNavBtn && mobileNavMenu) {
    const setMobileNavOpen = (open) => {
      mobileNavMenu.classList.toggle("hidden", !open);
      mobileNavBtn.setAttribute("aria-expanded", open ? "true" : "false");
      mobileNavBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    mobileNavBtn.addEventListener("click", () => {
      setMobileNavOpen(mobileNavMenu.classList.contains("hidden"));
    });
    mobileNavMenu.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("click", () => setMobileNavOpen(false));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !mobileNavMenu.classList.contains("hidden")) {
        setMobileNavOpen(false);
      }
    });
  }

  /* ---------- Generic dropdowns: [data-dropdown-btn] toggles next [data-dropdown-menu] ---------- */
  document.querySelectorAll("[data-dropdown-btn]").forEach((btn) => {
    const menu = btn.parentElement.querySelector("[data-dropdown-menu]");
    if (!menu) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = menu.classList.contains("hidden");
      document.querySelectorAll("[data-dropdown-menu]").forEach((m) => m.classList.add("hidden"));
      if (isHidden) menu.classList.remove("hidden");
    });
  });
  document.addEventListener("click", () => {
    document.querySelectorAll("[data-dropdown-menu]").forEach((m) => m.classList.add("hidden"));
  });

  /* ---------- Online Status picker (member-profile): choosing an option
   * updates the label and the status dot (green = Online, grey = Offline). */
  document.querySelectorAll("[data-status-option]").forEach((opt) => {
    opt.addEventListener("click", () => {
      const wrap = opt.closest("span.relative");
      if (!wrap) return;
      const label = wrap.querySelector("[data-status-label]");
      const dot = wrap.querySelector("[data-status-dot]");
      const offline = opt.dataset.statusOption === "offline";
      if (label) label.textContent = offline ? "Offline" : "Online";
      if (dot) {
        dot.classList.toggle("bg-gray-400", offline);
        dot.classList.toggle("bg-green-500", !offline);
      }
    });
  });

  /* ---------- Hero / featured sliders: slide in from RIGHT to LEFT ----------
   * Container: [data-slider]. Track: .slider-track (slides are .slider-slide,
   * each w-full shrink-0). Thumbs/dots: [data-slide-to]. Chevrons:
   * [data-slider-prev] / [data-slider-next].
   * The outgoing slide also fades (class .slide-exit, see css/input.css)
   * while the track carries it left; the incoming slide enters from the
   * right at full opacity.
   * Sliders marked [data-autorotate] advance every 5s; hovering or
   * focusing the slider pauses it, and any manual thumb/chevron/dot
   * use restarts the 5s timer. */
  document.querySelectorAll("[data-slider]").forEach((slider) => {
    // In the Next.js app (window.__TH__ injected) app-wiring.js rebuilds
    // featured sliders from the DB and owns their rotation/controls.
    if (window.__TH__ && slider.hasAttribute("data-autorotate")) return;
    const track = slider.querySelector(".slider-track");
    // Remove duplicated thumbnail/slide images (Brian, 2026-12-13):
    // in featured (autorotate) sliders each image appears once; a
    // duplicate slide and its thumbnail/dot are dropped and the
    // remaining controls renumbered.
    if (slider.hasAttribute("data-autorotate")) {
      const seen = new Set();
      const drop = new Set();
      Array.from(slider.querySelectorAll(".slider-slide")).forEach((slide, i) => {
        const img = slide.querySelector("img");
        const src = img ? img.getAttribute("src") : "";
        if (src && seen.has(src)) { drop.add(i); slide.remove(); }
        else if (src) seen.add(src);
      });
      if (drop.size) {
        // map original index -> new index
        const origToNew = new Map();
        let next = 0;
        const totalBefore = drop.size + slider.querySelectorAll(".slider-slide").length;
        for (let i = 0; i < totalBefore; i++) if (!drop.has(i)) origToNew.set(i, next++);
        slider.querySelectorAll("[data-slide-to]").forEach((t) => {
          const orig = Number(t.dataset.slideTo);
          if (drop.has(orig)) t.remove();
          else if (origToNew.has(orig)) t.dataset.slideTo = String(origToNew.get(orig));
        });
      }
    }
    // Slides are authored most-recent-first. Homepage slider shows
    // up to 14 slides/thumbnails — only actual featured posts, so
    // with 7 featured there are exactly 7 slides and no empty slides
    // past 7 (Brian, 2026-12-13). Thumbnail strip shows max 7 at
    // once and slides to reveal extras (below).
    const pageFile =
      window.location.pathname.split("/").pop() || "index.html";
    const isHomeSlider =
      pageFile === "index.html" ||
      pageFile === "index-linked.html" ||
      !!slider.querySelector(".hero-thumb");
    const MAX_SLIDES = 14;
    Array.from(slider.querySelectorAll(".slider-slide"))
      .slice(MAX_SLIDES)
      .forEach((s) => s.remove());
    Array.from(slider.querySelectorAll("[data-slide-to]"))
      .filter((t) => Number(t.dataset.slideTo) >= MAX_SLIDES)
      .forEach((t) => t.remove());
    const slides = Array.from(slider.querySelectorAll(".slider-slide"));
    const targets = Array.from(slider.querySelectorAll("[data-slide-to]"));
    if (!track || slides.length === 0) return;
    let active = 0;
    const total = slides.length;

    /* Auto-rotate (only for sliders marked [data-autorotate]). */
    const AUTO_MS = 5000;
    const autoEnabled = slider.hasAttribute("data-autorotate");
    let autoTimer = null;
    // Pause reasons (Brian, 2026-12-13): pointer hover, keyboard focus
    // inside the slider, or a manual thumb/chevron/dot choice. A manual
    // choice pauses rotation until the pointer/focus leaves the slider
    // (touch resumes a few seconds after the touch ends).
    const pauseReasons = new Set();
    function startAuto() {
      if (!autoEnabled || autoTimer !== null || pauseReasons.size) return;
      autoTimer = window.setInterval(() => goTo(active + 1), AUTO_MS);
    }
    function stopAuto() {
      if (autoTimer !== null) {
        window.clearInterval(autoTimer);
        autoTimer = null;
      }
    }
    function pauseAuto(reason) {
      pauseReasons.add(reason);
      stopAuto();
    }
    function resumeAuto(reason) {
      pauseReasons.delete(reason);
      if (!pauseReasons.size) startAuto();
    }
    function resetAuto() {
      // Manual navigation: pause (see pauseReasons above).
      pauseAuto("manual");
    }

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
    function goTo(index) {
      const next = ((index % total) + total) % total;
      if (next !== active) {
        // Outgoing slide fades out as the track slides it left.
        slides.forEach((s) => s.classList.remove("slide-exit"));
        slides[active].classList.add("slide-exit");
      }
      active = next;
      track.style.transform = "translateX(-" + active * 100 + "%)";
      if (thumbStrip) thumbStrip.position(active);
      targets.forEach((t, i) => {
        // NOTE (Round 16): match by the control's own slide number, not by
        // its index in the combined list — dots are indices 0-6 and thumbs
        // 7-13, so `i === active` never highlighted a thumbnail.
        const isActive = Number(t.dataset.slideTo) === active;
        t.setAttribute("aria-current", isActive ? "true" : "false");
        // Thumbnail frame highlight
        const frame = t.querySelector(".thumb-frame");
        if (frame) {
          frame.classList.toggle("border-brand", isActive);
          frame.classList.toggle("border-white", !isActive);
          frame.classList.toggle("group-hover:border-brand", !isActive);
        }
        const title = t.querySelector(".thumb-title");
        if (title) {
          title.classList.toggle("font-semibold", isActive);
          title.classList.toggle("text-white", isActive);
          title.classList.toggle("text-white/90", !isActive);
        }
        // Dot highlight
        if (t.classList.contains("slider-dot")) {
          t.classList.toggle("bg-brand", isActive);
          t.classList.toggle("bg-gray-300", !isActive);
          const circleOnly = slider.hasAttribute("data-blog-slider");
          t.classList.toggle("w-8", isActive && !circleOnly);
          t.classList.toggle("w-3", !isActive || circleOnly);
          t.classList.toggle("h-3", true);
          t.classList.toggle("rounded-full", true);
        }
      });
    }
    targets.forEach((t) => {
      t.addEventListener("click", () => {
        goTo(Number(t.dataset.slideTo));
        resetAuto();
      });
    });
    const prev = slider.querySelector("[data-slider-prev]");
    const next = slider.querySelector("[data-slider-next]");
    if (prev) {
      prev.addEventListener("click", () => {
        goTo(active - 1);
        resetAuto();
      });
    }
    if (next) {
      next.addEventListener("click", () => {
        goTo(active + 1);
        resetAuto();
      });
    }
    // Pause auto-rotate while the pointer is over the slider or focus
    // is inside it; resume when the pointer / focus leaves.
    slider.addEventListener("touchstart", () => pauseAuto("touch"), { passive: true });
    slider.addEventListener("touchend", () => {
      window.setTimeout(() => {
        resumeAuto("touch");
        resumeAuto("manual");
      }, 3000);
    }, { passive: true });
    slider.addEventListener("mouseenter", () => pauseAuto("hover"));
    slider.addEventListener("mouseleave", () => {
      resumeAuto("hover");
      resumeAuto("manual");
    });
    slider.addEventListener("focusin", () => pauseAuto("focus"));
    slider.addEventListener("focusout", (e) => {
      if (!slider.contains(e.relatedTarget)) {
        resumeAuto("focus");
        resumeAuto("manual");
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseAuto("hidden");
      else resumeAuto("hidden");
    });
    goTo(0);
    startAuto();
  });

  /* ---------- Sticky sub-nav: shadow only while stuck ---------- */
  const subnav = document.getElementById("subnav");
  if (subnav) {
    const onScroll = () => {
      subnav.classList.toggle(
        "shadow-[0_4px_16px_rgba(0,0,0,0.15)]",
        subnav.getBoundingClientRect().top <= 0
      );
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ---------- Sub-nav tabs ----------
   * Clicking a tab marks it active and re-renders the section below it
   * with the same (placeholder) content — see the voting list on index.
   * The voting section heading follows the active tab: "Featured"
   * shows "TownHall Voting"; any other tab shows that tab's label.
   * Each tab also has a short description, shown in
   * #voting-tab-description under the heading. The petition list itself
   * is the same on every tab — there is no per-tab petition filtering.
   * The voting section exits first — fades and slides to the left —
   * then the new heading/content slides in from the right. */
  const VOTING_TAB_DESCRIPTIONS = {
    Featured:
      "The petitions members are talking about most right now — the highlighted proposals the cooperative is voting on this week. Browse them, read the details, and add your vote to help decide what happens next.",
    "Web Hosting":
      "Petitions about the hosting itself — servers, speed, storage, uptime, and the plans members want. Vote on the upgrades and changes that shape the service your site runs on.",
    "Cyber Security":
      "Petitions that keep member sites safe — stronger logins, better backups, SSL, and protection against attacks. Have your say on how the cooperative defends your data.",
    Development:
      "Petitions for the builders — developer tools, APIs, staging environments, and the platform features members need to create and run their sites. Vote for the tooling that helps you work faster.",
    AI: "Petitions about artificial intelligence on the cooperative — AI assistants, smart support, and new automated features for members. Decide which AI ideas are worth building, and how they should work.",
    Networking:
      "Petitions about connectivity — domains, DNS, email delivery, and the networks that keep member sites reachable. Vote on the improvements that keep your site online and easy to find.",
    Coop: "Petitions about how the cooperative itself is run — governance, membership, voting rules, and member benefits. This is where members shape the coop, its values, and its future direction.",
    Innovation:
      "Petitions for brand-new ideas — fresh services, experiments, and bold proposals members want the cooperative to try. Vote for the next big thing, or share an idea of your own.",
  };
  const subnavLinks = Array.from(document.querySelectorAll(".subnav-link"));
  if (subnavLinks.length > 0) {
    let votingSwapTimer;
    // Mobile subnav dropdown (Round 15): #subnav-select exists only on
    // index.html / townhall.html; null elsewhere, so guard every use.
    const subnavSelect = document.getElementById("subnav-select");
    subnavLinks.forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        subnavLinks.forEach((l) => {
          l.classList.remove("border-b-4", "border-brand", "font-semibold", "text-brand");
          l.classList.add("text-black");
          l.removeAttribute("aria-current");
        });
        link.classList.add("border-b-4", "border-brand", "font-semibold", "text-brand");
        link.classList.remove("text-black");
        link.setAttribute("aria-current", "true");
        // Keep the mobile subnav <select> in sync with the desktop tab
        // just clicked (no-op on pages without the select).
        if (subnavSelect) subnavSelect.value = link.textContent.trim();
        const votingSection = document.getElementById("voting-section");
        const swapVotingContent = () => {
          // The voting heading follows the active tab ("Featured" keeps
          // "TownHall Voting"). Only the heading text changes — the
          // petition content stays the same placeholder content.
          const votingHeading = document.getElementById("voting-heading");
          if (votingHeading) {
            const label = link.textContent.trim();
            const title = label === "Featured" ? "TownHall Voting" : label;
            const textNode = Array.from(votingHeading.childNodes).find(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim() !== ""
            );
            if (textNode) textNode.textContent = " " + title + " ";
          }
          // The description under the heading follows the active tab too
          // (default is the Featured text, already in the HTML on load).
          const votingTabDescription = document.getElementById("voting-tab-description");
          if (votingTabDescription) {
            const label = link.textContent.trim();
            votingTabDescription.textContent =
              VOTING_TAB_DESCRIPTIONS[label] || VOTING_TAB_DESCRIPTIONS.Featured;
          }
          // Re-render the voting section with the same placeholder content.
          const votingList = document.getElementById("voting-list");
          if (votingList) {
            const items = Array.from(votingList.children);
            items.forEach((item) => votingList.appendChild(item));
          }
          if (votingSection) {
            votingSection.classList.remove("slide-in-right");
            void votingSection.offsetWidth;
            votingSection.classList.add("slide-in-right");
          }
        };
        clearTimeout(votingSwapTimer);
        if (votingSection) {
          votingSection.classList.remove("slide-in-right");
          votingSection.classList.add("vote-exit");
          votingSwapTimer = setTimeout(() => {
            votingSection.classList.remove("vote-exit");
            swapVotingContent();
          }, 300);
        } else {
          swapVotingContent();
        }
      });
    });
    // Mobile subnav dropdown (Round 15): choosing an option activates
    // the matching desktop tab through its existing click behaviour —
    // the heading/description swap logic is NOT duplicated here.
    // Setting .value above never fires "change", so no loop.
    if (subnavSelect) {
      subnavSelect.addEventListener("change", () => {
        const match = subnavLinks.find(
          (l) => l.textContent.trim() === subnavSelect.value
        );
        if (match) match.click();
      });
    }
  }

  /* ---------- Blue "?" tooltips ----------
   * Delegated on document, so tooltips work both on the page AND inside
   * modal markup injected later into #modal-root.
   *
   * Behaviour:
   *  - Mouse hover or keyboard focus shows the tooltip; leaving/blurring
   *    hides it.
   *  - Click/tap pins it open (so a tap is not defeated by the hover or
   *    focus that precedes it); clicking/tapping the "?" again, tapping
   *    anywhere outside, pressing Escape, or moving focus away dismisses.
   *  - Only one tooltip is open at a time.
   *  - The bubble is positioned fixed, clamped inside the viewport (above
   *    the button when there is no room below), so it is never clipped by
   *    a scrolling modal or pushed off-screen at phone width; its
   *    z-index sits above the modals (z-[100]).
   *  - Each button gets aria-expanded + aria-describedby pointing at its
   *    bubble (role="tooltip", unique id generated here when the markup
   *    has none) and a meaningful aria-label. */
  let tipSeq = 0;
  let openTip = null; // { wrap, btn, bubble, mode: "hover"|"focus"|"pinned" }

  const tipParts = (btn) => {
    if (!btn) return null;
    const wrap = btn.closest(".tip-wrap") || btn.parentElement;
    const bubble = wrap ? wrap.querySelector(".tip-bubble") : null;
    return bubble ? { wrap, btn, bubble } : null;
  };

  const initTip = (btn) => {
    const parts = tipParts(btn);
    if (!parts) return null;
    const { bubble } = parts;
    if (btn.tagName === "BUTTON" && !btn.getAttribute("type")) {
      btn.setAttribute("type", "button");
    }
    if (!btn.hasAttribute("aria-expanded")) {
      btn.setAttribute("aria-expanded", "false");
    }
    if (!bubble.id) {
      do {
        tipSeq += 1;
        bubble.id = "tip-bubble-" + tipSeq;
      } while (document.getElementById(bubble.id) !== bubble);
    }
    if (!bubble.hasAttribute("role")) bubble.setAttribute("role", "tooltip");
    const describedBy = (btn.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter(Boolean);
    if (!describedBy.includes(bubble.id)) {
      describedBy.push(bubble.id);
      btn.setAttribute("aria-describedby", describedBy.join(" "));
    }
    const label = btn.getAttribute("aria-label");
    if (!label || label === "More information") {
      // Derive a meaningful label from the nearest heading/label text.
      let node = btn.parentElement;
      let name = "";
      for (let depth = 0; node && depth < 5 && !name; depth += 1) {
        const head = node.querySelector
          ? node.querySelector("h1, h2, h3, h4, legend")
          : null;
        const source =
          head ||
          (node.matches && node.matches("label, li, p") ? node : null);
        if (source) {
          const clone = source.cloneNode(true);
          clone
            .querySelectorAll(".tip-wrap, .tip-bubble")
            .forEach((el) => el.remove());
          name = clone.textContent.replace(/\s+/g, " ").trim().replace(/\?$/, "").trim();
        }
        node = node.parentElement;
      }
      btn.setAttribute("aria-label", name ? "About " + name : "More information");
    }
    return parts;
  };

  const initTipsIn = (root) => {
    if (!root || !root.querySelectorAll) return;
    if (root.classList && root.classList.contains("tip-btn")) initTip(root);
    root.querySelectorAll(".tip-btn").forEach(initTip);
  };
  initTipsIn(document);
  // Modal fragments are injected after load; initialise their tooltips too.
  new MutationObserver((mutations) => {
    mutations.forEach((m) =>
      m.addedNodes.forEach((node) => {
        if (node.nodeType === 1) initTipsIn(node);
      })
    );
  }).observe(document.body, { childList: true, subtree: true });

  const positionTip = () => {
    if (!openTip) return;
    const { btn, bubble } = openTip;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) {
      // Button is off-screen (e.g. smooth-scrolling into view on Tab
      // focus, or the page scrolled while pinned): hide the bubble but
      // keep the tooltip open; scroll events reposition it when the
      // button is back in view.
      bubble.style.visibility = "hidden";
      return;
    }
    bubble.style.visibility = "";
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;
    const margin = 8;
    const gap = 8;
    let left = rect.left + rect.width / 2 - bw / 2;
    left = Math.max(margin, Math.min(left, vw - bw - margin));
    const below = rect.bottom + gap;
    const above = rect.top - gap - bh;
    let top;
    if (below + bh <= vh - margin || above < margin) {
      top = below;
    } else {
      top = above;
    }
    top = Math.max(margin, Math.min(top, vh - bh - margin));
    bubble.style.left = left + "px";
    bubble.style.top = top + "px";
    // A transformed ancestor (e.g. the modal panel's entrance animation)
    // becomes the containing block for fixed positioning, offsetting the
    // bubble from the viewport coordinates above. Measure and correct.
    const placed = bubble.getBoundingClientRect();
    if (Math.abs(placed.left - left) > 0.5 || Math.abs(placed.top - top) > 0.5) {
      bubble.style.left = left + (left - placed.left) + "px";
      bubble.style.top = top + (top - placed.top) + "px";
    }
  };

  const closeTip = () => {
    if (!openTip) return;
    const { btn, bubble } = openTip;
    openTip = null;
    bubble.classList.add("hidden");
    bubble.classList.remove("tip-open");
    bubble.style.left = "";
    bubble.style.top = "";
    bubble.style.visibility = "";
    btn.setAttribute("aria-expanded", "false");
  };

  const openTipFor = (btn, mode) => {
    const parts = initTip(btn);
    if (!parts) return;
    if (openTip && openTip.btn === btn) {
      if (mode === "pinned") openTip.mode = "pinned";
      positionTip();
      return;
    }
    closeTip();
    openTip = { wrap: parts.wrap, btn, bubble: parts.bubble, mode };
    parts.bubble.classList.remove("hidden");
    parts.bubble.classList.add("tip-open");
    btn.setAttribute("aria-expanded", "true");
    positionTip();
  };

  const tipBtnOf = (target) =>
    target && target.closest ? target.closest(".tip-btn") : null;
  const tipWrapOf = (target) =>
    target && target.closest ? target.closest(".tip-wrap") : null;

  // Hover (mouse/pen only — a touch tap must not open-then-close).
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    const wrap = tipWrapOf(e.target);
    if (!wrap) return;
    const btn = wrap.querySelector(".tip-btn");
    if (btn && !(openTip && openTip.btn === btn && openTip.mode === "pinned")) {
      openTipFor(btn, "hover");
    }
  });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    const wrap = tipWrapOf(e.target);
    if (
      wrap &&
      openTip &&
      openTip.wrap === wrap &&
      openTip.mode === "hover" &&
      !wrap.contains(e.relatedTarget)
    ) {
      closeTip();
    }
  });

  // Keyboard focus.
  document.addEventListener("focusin", (e) => {
    const btn = tipBtnOf(e.target);
    if (btn && !(openTip && openTip.btn === btn && openTip.mode === "pinned")) {
      openTipFor(btn, "focus");
    }
  });
  document.addEventListener("focusout", (e) => {
    if (!openTip) return;
    const wrap = tipWrapOf(e.target);
    if (wrap === openTip.wrap && !wrap.contains(e.relatedTarget)) {
      closeTip();
    }
  });

  // Click/tap toggles the pinned state; a click anywhere outside dismisses.
  document.addEventListener("click", (e) => {
    const btn = tipBtnOf(e.target);
    if (btn) {
      if (openTip && openTip.btn === btn && openTip.mode === "pinned") {
        closeTip();
      } else {
        openTipFor(btn, "pinned");
      }
      return;
    }
    if (openTip && !openTip.wrap.contains(e.target)) closeTip();
  });

  // Escape dismisses the tooltip first (capture, so an open modal stays
  // open; a second Escape then closes the modal as usual).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && openTip) {
        closeTip();
        e.stopPropagation();
      }
    },
    true
  );

  // Keep the bubble next to its button while scrolling (page or modal)
  // or resizing; positionTip hides it while the button is off-screen.
  document.addEventListener("scroll", positionTip, true);
  window.addEventListener("resize", positionTip);

  /* ---------- Comments: sort top-level comments by vote count ----------
   * Every comment section is a <section aria-label="Comments"> (the
   * petition page uses aria-labelledby="comments-heading" instead).
   * On load, its top-level comments are ordered by vote count, highest
   * first; ties keep their original order (stable sort). Voting on a
   * comment re-sorts its section immediately — see the vote handler
   * below, which calls sortCommentsForRow(row) after updating the count.
   * Only the top-level comments move: each one is moved as a whole
   * (avatar + body), so the reply composer nested inside a comment
   * travels with its parent and is never sorted as a separate item.
   * The list is the element whose direct children are the comments:
   * the section itself on blog-post, or the thread container div
   * directly inside the section on the petition / PMS pages (found as
   * the nearest common ancestor of the section's votable comments).
   * A comment with no vote box (the poll comments) counts as 0 votes
   * and sorts last. Pages without a comment section are untouched. */
  const COMMENT_SECTION_SELECTOR =
    'section[aria-label="Comments"], section[aria-labelledby="comments-heading"]';

  function commentVotesOf(unit) {
    const row = unit.classList.contains("petition")
      ? unit
      : unit.querySelector(".petition");
    if (!row) return 0; // no vote box (poll comment) — counts as 0 votes
    const fromData = Number(row.dataset.votes);
    if (Number.isFinite(fromData)) return fromData;
    const countEl = row.querySelector(".vote-count");
    const fromText = countEl ? Number(countEl.textContent.trim()) : NaN;
    return Number.isFinite(fromText) ? fromText : 0;
  }

  function commentListOf(section) {
    const rows = Array.from(section.querySelectorAll(".petition"));
    if (rows.length === 0) return null;
    let list = rows[0].parentElement;
    for (const row of rows.slice(1)) {
      while (list && !list.contains(row)) list = list.parentElement;
    }
    return list;
  }

  // A direct child of the comment list is a top-level comment if it is
  // (or contains) a votable .petition, or contains a nested reply
  // composer (.comment-box). The new-comment composer at the top of
  // the section is itself a .comment-box with no .comment-box inside
  // it, so it is not matched; neither are the heading / divider.
  function isCommentUnit(el) {
    return (
      el.nodeType === 1 &&
      (el.classList.contains("petition") ||
        el.querySelector(".petition, .comment-box") !== null)
    );
  }

  function sortCommentsIn(section) {
    const list = commentListOf(section);
    if (!list) return;
    const items = Array.from(list.children).filter(isCommentUnit);
    if (items.length < 2) return;
    const sorted = items
      .map((el, index) => ({ el, index, votes: commentVotesOf(el) }))
      .sort((a, b) => b.votes - a.votes || a.index - b.index);
    sorted.forEach(({ el }) => list.appendChild(el));
  }

  function sortCommentsForRow(row) {
    const section = row.closest(COMMENT_SECTION_SELECTOR);
    if (section) sortCommentsIn(section);
  }

  document.querySelectorAll(COMMENT_SECTION_SELECTOR).forEach(sortCommentsIn);

  /* ---------- Blog post comments: entries-per-page dropdown ----------
   * Static site only (the Next.js app paginates server-side in
   * app-wiring.js and binds the same authored <select> there).
   * Choosing 5/10/20/50 re-paginates immediately from page 1 and the
   * choice persists in localStorage. */
  if (/blog-post\.html$/.test(window.location.pathname) && !window.__TH__) {
    const perPageSelect = document.querySelector("[data-blog-comments-per-page]");
    const commentSectionEl = document.querySelector('section[aria-label="Comments"]');
    if (perPageSelect && commentSectionEl) {
      const PER_PAGE_KEY = "townhall.blogCommentsPerPage";
      const PER_PAGE_OPTIONS = [5, 10, 20, 50];
      let perPage = 5;
      try {
        const saved = Number(window.localStorage.getItem(PER_PAGE_KEY));
        if (PER_PAGE_OPTIONS.includes(saved)) perPage = saved;
      } catch (e) { /* storage unavailable: keep default */ }
      perPageSelect.value = String(perPage);
      let commentPage = 1;
      const commentUnits = () =>
        Array.from(commentSectionEl.children).filter(
          (el) => el.nodeType === 1 && el.classList.contains("mt-8") && isCommentUnit(el)
        );
      const commentNav = document.createElement("nav");
      commentNav.className = "pagination mt-8 flex justify-end gap-2";
      commentNav.setAttribute("aria-label", "Comment pages");
      commentNav.dataset.blogCommentsPagination = "1";
      commentSectionEl.parentNode.insertBefore(commentNav, commentSectionEl.nextSibling);
      const pageBtnClass = (active) =>
        "page-btn h-10 w-10 rounded border " +
        (active
          ? "border-[#155282] bg-[#155282] font-semibold text-white"
          : "border-gray-400 bg-white text-black");
      function renderCommentPage() {
        const units = commentUnits();
        const totalPages = Math.max(1, Math.ceil(units.length / perPage));
        commentPage = Math.min(Math.max(1, commentPage), totalPages);
        units.forEach((unit, i) => {
          const onPage = i >= (commentPage - 1) * perPage && i < commentPage * perPage;
          unit.style.display = onPage ? "" : "none";
        });
        let html =
          '<button type="button" class="h-10 w-10 rounded border border-gray-400 bg-white text-xl text-brand" data-comment-page-prev aria-label="Previous page"' +
          (commentPage <= 1 ? ' disabled aria-disabled="true" style="opacity:0.4;cursor:default"' : "") +
          ">&lsaquo;</button>";
        for (let n = 1; n <= totalPages; n++) {
          html +=
            '<button type="button" class="' + pageBtnClass(n === commentPage) +
            '" data-comment-page="' + n + '" aria-label="Page ' + n + '"' +
            (n === commentPage ? ' aria-current="page"' : "") + ">" + n + "</button>";
        }
        html +=
          '<button type="button" class="h-10 w-10 rounded border border-gray-400 bg-white text-xl text-brand" data-comment-page-next aria-label="Next page"' +
          (commentPage >= totalPages ? ' disabled aria-disabled="true" style="opacity:0.4;cursor:default"' : "") +
          ">&rsaquo;</button>";
        commentNav.innerHTML = html;
        commentNav.style.display = totalPages > 1 ? "" : "none";
      }
      perPageSelect.addEventListener("change", () => {
        const chosen = Number(perPageSelect.value);
        if (!PER_PAGE_OPTIONS.includes(chosen)) return;
        perPage = chosen;
        commentPage = 1;
        try { window.localStorage.setItem(PER_PAGE_KEY, String(perPage)); } catch (e) {}
        renderCommentPage();
      });
      commentNav.addEventListener("click", (e) => {
        const prev = e.target.closest("[data-comment-page-prev]");
        const next = e.target.closest("[data-comment-page-next]");
        const btn = e.target.closest("[data-comment-page]");
        if (prev && !prev.disabled) commentPage -= 1;
        else if (next && !next.disabled) commentPage += 1;
        else if (btn) commentPage = Number(btn.dataset.commentPage) || 1;
        else return;
        renderCommentPage();
      });
      // Comment votes re-sort the section (vote handler runs first, this
      // bubbles after it): re-apply the current page to the new order.
      commentSectionEl.addEventListener("click", (e) => {
        if (e.target.closest(".vote-btn")) renderCommentPage();
      });
      renderCommentPage();
    }
  }

  /* ---------- TownHall Voting petitions: ordering ----------
   * Same pattern as the comment sorter above, but scoped to the voting
   * list inside #voting-section — which exists only on index.html and
   * townhall.html (index-linked.html is regenerated from index.html).
   * Member-profile / member-profile-voting-history also have a
   * #voting-list, but no #voting-section, so their readonly rows are
   * never re-ordered; neither is the single petition on
   * individual-petition-page.html nor the display rows on
   * roadmap / vote-history (no #voting-section there either).
   * Index orders highest vote count first; the TownHall page orders
   * most recent first (data-submitted, set by js/petition-store.js),
   * matching the Next.js app. Ties keep their original order
   * (stable sort). Voting re-sorts the index list immediately — see
   * the vote handler below, which calls sortPetitionsForRow(row)
   * after updating the count; TownHall order does not change on vote.
   * Runs before the List.js init further down, so List.js parses the
   * items in their sorted order. */
  const PETITION_LIST_SELECTOR = "#voting-section #voting-list";

  function petitionVotesOf(row) {
    const fromData = Number(row.dataset.votes);
    if (Number.isFinite(fromData)) return fromData;
    const countEl = row.querySelector(".vote-count");
    const fromText = countEl ? Number(countEl.textContent.trim()) : NaN;
    return Number.isFinite(fromText) ? fromText : 0;
  }

  /* Fade a voting petition's count out, swap the number, fade it back
   * in — voting petitions only (index / townhall #voting-list). The
   * 300ms hold matches the 0.3s opacity transition in css/input.css,
   * so the new number is swapped while the count is fully faded out.
   * Comment votes keep the instant update (no fade). A pending fade
   * on the same row is cancelled first, so rapid clicks cannot leave
   * a stale number or a stuck fading class behind. */
  function fadeVoteCount(row, countEl, votes) {
    if (!row.closest(PETITION_LIST_SELECTOR)) {
      countEl.textContent = String(votes);
      return;
    }
    clearTimeout(row._voteCountFadeTimer);
    countEl.classList.add("vote-count-fading");
    row._voteCountFadeTimer = setTimeout(() => {
      countEl.textContent = String(votes);
      countEl.classList.remove("vote-count-fading");
    }, 300);
  }

  function sortPetitionsIn(list, animate) {
    if (!list) return;
    const items = Array.from(list.children).filter(
      (el) => el.nodeType === 1 && el.classList.contains("petition")
    );
    if (items.length < 2) return;
    const newestFirst = /townhall\.html$/.test(window.location.pathname);
    const sorted = items
      .map((el, index) => ({
        el,
        index,
        votes: petitionVotesOf(el),
        submitted: el.getAttribute("data-submitted") || "",
      }))
      .sort((a, b) =>
        newestFirst
          ? b.submitted.localeCompare(a.submitted) || a.index - b.index
          : b.votes - a.votes || a.index - b.index
      );
    // Nothing moved — re-appending would be a visual no-op.
    if (sorted.every(({ el }, i) => items[i] === el)) return;
    if (animate) {
      // Rows that change position fade out as they move, then fade
      // back in at their new spot (300ms hold = the 0.3s transition
      // in css/input.css). Rows that stay put are left alone.
      const moved = sorted.filter(({ el }, i) => items[i] !== el).map(({ el }) => el);
      moved.forEach((el) => el.classList.add("petition-moving"));
      sorted.forEach(({ el }) => list.appendChild(el));
      clearTimeout(list._petitionMoveTimer);
      list._petitionMoveTimer = setTimeout(() => {
        moved.forEach((el) => el.classList.remove("petition-moving"));
      }, 300);
    } else {
      sorted.forEach(({ el }) => list.appendChild(el));
    }
  }

  function sortPetitionsForRow(row) {
    const list = row.closest(PETITION_LIST_SELECTOR);
    if (list) sortPetitionsIn(list, true);
  }

  document.querySelectorAll(PETITION_LIST_SELECTOR).forEach((list) => sortPetitionsIn(list));

  /* ---------- Voting (interactive) ----------
   * Thumbs up increases the count by 1, thumbs down decreases it by 1.
   * Clicking the same button again removes the vote (reversing the
   * change); switching sides moves the count by 2.
   * Vote status: every vote item starts at "Incomplete" on a silver/grey
   * strip (markup: .vote-status). An approved petition starts at
   * "INCOMPLETE" on the grey strip; voting flips it to "COMPLETE" on
   * the blue strip (bg-brand-dark), and withdrawing the vote (clicking
   * the same thumb again) returns it to "INCOMPLETE". Rows with class
   * .petition-readonly are display-only: their buttons are disabled
   * in the markup and never get handlers, so they stay Incomplete.
   * (Contract for all pages: the status div carries class .vote-status;
   * grey is bg-gray-200/bg-gray-300 with text-gray-600/text-gray-700.)
   * Vote buttons using the uploaded solid thumb icons carry
   * data-solid-thumb on their <svg>; those stay filled (currentColor)
   * in both states instead of going outline when idle. */
  const ACTIVE = ["border-brand-dark", "bg-brand-dark", "text-white"];
  const INACTIVE = ["border-gray-400", "bg-white", "text-black"];

  /* Voting close time: petition rows carry data-voting-closes-at
     (opening + configured duration, default 1 hour). Past it, the
     status is "CLOSED" and vote buttons disable — vote changes too.
     Comment rows carry no close time and are unaffected. */
  function votingWindowClosed(row) {
    if (row.dataset.petitionStatus === "closed" || row.dataset.petitionStatus === "CLOSED")
      return true;
    const closes = row.getAttribute("data-voting-closes-at");
    return !!closes && Date.now() >= Date.parse(closes);
  }
  function paintVoteStatus(row) {
    const statusEl = row.querySelector(".vote-status");
    if (!statusEl) return;
    const closed = votingWindowClosed(row);
    row.dataset.votingClosed = closed ? "1" : "";
    row.querySelectorAll(".vote-btn").forEach((b) => {
      if (closed) { b.disabled = true; b.setAttribute("aria-disabled", "true"); b.title = "Voting is CLOSED"; }
    });
    const complete = !closed && !!row.dataset.userVote;
    statusEl.textContent = closed ? "CLOSED" : complete ? "COMPLETE" : "INCOMPLETE";
    statusEl.classList.remove(
      "bg-gray-200", "bg-gray-300", "text-gray-600", "text-gray-700",
      "bg-brand-dark", "text-white"
    );
    if (complete) statusEl.classList.add("bg-brand-dark", "text-white");
    else statusEl.classList.add("bg-gray-200", "text-gray-600");
  }
  /* Static site: remember this browser's petition votes so COMPLETE
     survives reload (the Next.js app persists votes per user in its
     database and repaints from there). Keyed by petition title. */
  const VOTE_KEY = "townhall.petitionVotes.v1";
  function petitionVoteKey(row) {
    if (!row.closest("#voting-list") && !/individual-petition-page/.test(window.location.pathname))
      return null;
    const titleEl = row.querySelector(".title a, h2 a, h3 a");
    const title = titleEl ? titleEl.textContent.trim() : "";
    return title
      ? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      : null;
  }
  function storedVotes() {
    try {
      const map = JSON.parse(window.localStorage.getItem(VOTE_KEY) || "{}");
      return map && typeof map === "object" ? map : {};
    } catch (e) { return {}; }
  }
  function savePetitionVote(row) {
    const key = petitionVoteKey(row);
    if (!key) return;
    try {
      const map = storedVotes();
      if (row.dataset.userVote) map[key] = row.dataset.userVote;
      else delete map[key];
      window.localStorage.setItem(VOTE_KEY, JSON.stringify(map));
    } catch (e) { /* storage unavailable: vote still counts on-page */ }
  }
  function restorePetitionVote(row, buttons, paint) {
    const key = petitionVoteKey(row);
    if (!key) { paintVoteStatus(row); return; }
    const dir = storedVotes()[key];
    if (dir === "up" || dir === "down") {
      row.dataset.userVote = dir;
      const votes = Number(row.dataset.votes) + (dir === "up" ? 1 : -1);
      row.dataset.votes = String(votes);
      const countEl = row.querySelector(".vote-count");
      if (countEl) countEl.textContent = String(votes);
      buttons.forEach((b) => paint(b, b.dataset.vote === dir));
    }
    paintVoteStatus(row);
  }

  document.querySelectorAll(".petition:not(.petition-readonly)").forEach((row) => {
    const countEl = row.querySelector(".vote-count");
    const buttons = row.querySelectorAll(".vote-btn");
    if (!countEl || buttons.length === 0) return;

    const paint = (btn, isActive) => {
      btn.classList.remove(...(isActive ? INACTIVE : ACTIVE));
      btn.classList.add(...(isActive ? ACTIVE : INACTIVE));
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      const svg = btn.querySelector("svg");
      if (svg) {
        // Solid uploaded thumbs (data-solid-thumb) are filled shapes
        // with no stroke: they stay filled in both states and take
        // their colour from the button (black idle, white active).
        // Stroke thumbs keep the old outline-when-idle behaviour.
        svg.setAttribute(
          "fill",
          isActive || svg.hasAttribute("data-solid-thumb") ? "currentColor" : "none"
        );
      }
    };
    restorePetitionVote(row, buttons, paint);
    const closesAttr = row.getAttribute("data-voting-closes-at");
    if (closesAttr) {
      const ms = Date.parse(closesAttr) - Date.now();
      if (ms > 0 && ms < 2147483647)
        setTimeout(() => paintVoteStatus(row), ms + 50);
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (votingWindowClosed(row)) { paintVoteStatus(row); return; }
        const dir = btn.dataset.vote; // "up" | "down"
        const current = row.dataset.userVote || "";
        let votes = Number(row.dataset.votes);

        if (current === dir) {
          votes += dir === "up" ? -1 : 1;
          row.dataset.userVote = "";
        } else {
          const delta = current === "" ? 1 : 2;
          votes += dir === "up" ? delta : -delta;
          row.dataset.userVote = dir;
        }
        row.dataset.votes = String(votes);
        // Voting petitions fade the count out, swap the number, fade
        // back in (fadeVoteCount); comment votes update instantly.
        // The sort below reads row.dataset.votes, not the displayed
        // text, so it is unaffected by the delayed text swap.
        fadeVoteCount(row, countEl, votes);
        buttons.forEach((b) => paint(b, b.dataset.vote === row.dataset.userVote));

        // Voting marks this item COMPLETE: grey INCOMPLETE strip
        // becomes the blue COMPLETE strip. Withdrawing the vote
        // returns it to INCOMPLETE.
        paintVoteStatus(row);
        savePetitionVote(row);

        // Live comment re-sort: if this row is a comment, re-order its
        // section by the new vote counts (no-op anywhere else).
        sortCommentsForRow(row);

        // Live petition re-sort: if this row is a TownHall Voting
        // petition (index / townhall only), re-order its list by the
        // new vote counts (no-op anywhere else).
        sortPetitionsForRow(row);
      });
    });
  });

  /* ---------- Generic tabs: [data-tabs] ----------
   * Buttons carry data-tab="name"; panels carry data-panel="name". */
  document.querySelectorAll("[data-tabs]").forEach((group) => {
    const buttons = Array.from(group.querySelectorAll("[data-tab]"));
    const panels = Array.from(group.querySelectorAll("[data-panel]"));
    if (buttons.length === 0 || panels.length === 0) return;
    const TAB_ACTIVE = ["border-gray-300", "bg-white", "font-bold"];
    const TAB_IDLE = ["border-transparent", "bg-transparent"];
    function setTab(name) {
      buttons.forEach((b) => {
        const on = b.dataset.tab === name;
        b.classList.remove(...(on ? TAB_IDLE : TAB_ACTIVE));
        b.classList.add(...(on ? TAB_ACTIVE : TAB_IDLE));
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      panels.forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== name));
    }
    buttons.forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  });

  /* ---------- Pagination ----------
   * Clicking a page number or ">" swaps the content above it for the same
   * content as a temporary placeholder (re-render the same items) and
   * updates the active page state. Containers: .pagination, optionally
   * data-target="#list-id" for the list to re-render. */
  document.querySelectorAll(".pagination").forEach((nav) => {
    const pageBtns = Array.from(nav.querySelectorAll(".page-btn"));
    const nextBtn = nav.querySelector("[data-page-next]");
    const target = nav.dataset.target ? document.querySelector(nav.dataset.target) : null;
    let page = 1;
    const total = pageBtns.length || 4;

    function rerender() {
      if (!target) return;
      const items = Array.from(target.children);
      items.forEach((item) => target.appendChild(item));
      target.classList.remove("slide-in-right");
      void target.offsetWidth;
      target.classList.add("slide-in-right");
    }
    function paintPages() {
      pageBtns.forEach((btn) => {
        const isActive = Number(btn.dataset.page) === page;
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
    }
    pageBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        page = Number(btn.dataset.page);
        paintPages();
        rerender();
      });
    });
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        page = (page % total) + 1;
        paintPages();
        rerender();
      });
    }
  });

  /* ---------- Sidebar Featured / Recent tabs ----------
   * Featured and Recent render through the exact same item markup
   * (layout, image size, links) — only the post set differs. This
   * handler only paints the active tab and announces the choice;
   * hero-posts.js (static) / app-wiring.js (app) render the list. */
  const tabFeatured = document.getElementById("tab-featured");
  const tabRecent = document.getElementById("tab-recent");
  const articleList = document.getElementById("sidebar-articles");
  if (tabFeatured && tabRecent && articleList) {
    const TAB_ACTIVE = ["border-gray-300", "bg-white", "font-bold"];
    const TAB_IDLE = ["border-transparent", "bg-transparent"];
    function setTab(tab) {
      const featured = tab === "Featured";
      tabFeatured.classList.remove(...(featured ? TAB_IDLE : TAB_ACTIVE));
      tabFeatured.classList.add(...(featured ? TAB_ACTIVE : TAB_IDLE));
      tabRecent.classList.remove(...(featured ? TAB_ACTIVE : TAB_IDLE));
      tabRecent.classList.add(...(featured ? TAB_IDLE : TAB_ACTIVE));
      tabFeatured.setAttribute("aria-selected", featured ? "true" : "false");
      tabRecent.setAttribute("aria-selected", featured ? "false" : "true");
      articleList.dataset.activeTab = tab;
      articleList.dispatchEvent(
        new CustomEvent("blog-posts-tab", { detail: { tab } })
      );
    }
    tabFeatured.addEventListener("click", () => setTab("Featured"));
    tabRecent.addEventListener("click", () => setTab("Recent"));
  }

  /* ---------- Search filtering with List.js ----------
   * Container: [data-listjs] with an id; input inside with class "search";
   * items carry the class named in data-value-names (comma separated,
   * default "title"). Only matching titles stay visible. */
  document.querySelectorAll("[data-listjs]").forEach((container) => {
    if (typeof window.List === "undefined" || !container.id) return;
    const names = (container.dataset.valueNames || "title").split(",").map((s) => s.trim());
    new window.List(container.id, { valueNames: names });
  });

  /* ---------- Calendars (flatpickr) ----------
   * Any input with data-flatpickr gets a calendar; the calendar icon
   * inside a wrapping .date-field also opens it. */
  document.querySelectorAll("input[data-flatpickr]").forEach((input) => {
    if (typeof window.flatpickr === "undefined") return;
    const picker = window.flatpickr(input, { dateFormat: "m/d/Y" });
    const field = input.closest(".date-field");
    const icon = field ? field.querySelector("[data-calendar-icon]") : null;
    if (icon) icon.addEventListener("click", () => picker.open());
  });

  /* ---------- Emoji dropdowns ----------
   * .emoji-btn toggles .emoji-menu; picking an emoji sets the button label
   * (and appends it to a nearby [data-emoji-target] input if present). */
  document.querySelectorAll(".emoji-btn").forEach((btn) => {
    if (btn.dataset.emojiWired) return;
    btn.dataset.emojiWired = "1";
    const menu = btn.parentElement.querySelector(".emoji-menu");
    if (!menu) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("hidden");
    });
    menu.querySelectorAll("[data-emoji]").forEach((opt) => {
      opt.addEventListener("click", () => {
        const face = btn.querySelector(".emoji-face");
        if (face) face.textContent = opt.dataset.emoji;
        const target = btn.closest(".comment-box")?.querySelector("[data-emoji-target]");
        if (target) target.value = (target.value || "") + opt.dataset.emoji + " ";
        menu.classList.add("hidden");
      });
    });
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".emoji-wrap")) {
      document.querySelectorAll(".emoji-menu").forEach((m) => m.classList.add("hidden"));
    }
  });

  /* ---------- Star rating: grey by default, yellow on hover ----------
   * Markup order is 5→1 with the row reversed in CSS, so the stars up to
   * the hovered one are its DOM siblings AFTER it (j >= i). Hover paints
   * via .lit only (no CSS :hover rule) so hover and click agree;
   * mouseleave restores the clicked rating, or all grey when nothing
   * was clicked. */
  document.querySelectorAll(".star-rating").forEach((rating) => {
    const stars = Array.from(rating.querySelectorAll(".star"));
    const paint = (idx) => {
      stars.forEach((s, j) => s.classList.toggle("lit", idx >= 0 && j >= idx));
    };
    const selected = () => {
      const r = Number(rating.dataset.rating || 0);
      return r > 0 ? stars.length - r : -1;
    };
    stars.forEach((star, i) => {
      star.addEventListener("mouseenter", () => paint(i));
      star.addEventListener("mouseleave", () => paint(selected()));
      star.addEventListener("click", () => {
        rating.dataset.rating = String(stars.length - i);
        paint(i);
      });
    });
  });

  /* ---------- Collapsible sections: [data-collapse-toggle] ---------- */
  document.querySelectorAll("[data-collapse-toggle]").forEach((btn) => {
    const target = document.querySelector(btn.dataset.collapseToggle);
    if (!target) return;
    btn.addEventListener("click", () => {
      const collapsed = target.classList.toggle("hidden");
      const arrow = btn.querySelector(".collapse-arrow");
      if (arrow) arrow.style.transform = collapsed ? "rotate(-90deg)" : "rotate(0deg)";
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    });
  });

  /* ---------- Modal triggers (markup is injected by js/modals.js) ---------- */
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-modal-open]");
    if (trigger && window.TownhallModals) {
      e.preventDefault();
      window.TownhallModals.open(trigger.dataset.modalOpen);
    }
    const closer = e.target.closest("[data-modal-close]");
    if (closer && window.TownhallModals) {
      window.TownhallModals.close();
    }
    /* Meeting minutes Print / Download: the modal is injected dynamically,
       so these are delegated too. Print opens a print window containing
       only the minutes; Download saves the minutes text as a .txt file. */
    if (e.target.closest("[data-print-minutes]")) {
      var printPanel = e.target.closest(".modal-panel") || document;
      var pTitle = printPanel.querySelector("h2");
      var pSub = printPanel.querySelector("p");
      var pNotes = Array.from(printPanel.querySelectorAll("div.space-y-3 p"))
        .map((p) => p.textContent.trim()).filter(Boolean);
      var escHtml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      var printWin = window.open("", "_blank");
      if (!printWin) { window.print(); return; }
      printWin.document.write(
        "<!doctype html><html><head><title>" + escHtml(pTitle ? pTitle.textContent.trim() : "Meeting Minutes") + "</title>" +
        "<style>body{font-family:Georgia,serif;margin:48px;color:#111;line-height:1.6}h1{font-size:28px;margin:0 0 8px}.sub{color:#555;margin:0 0 24px}p{font-size:17px}</style></head><body>" +
        "<h1>" + escHtml(pTitle ? pTitle.textContent.trim() : "Meeting Minutes") + "</h1>" +
        (pSub ? '<p class="sub">' + escHtml(pSub.textContent.trim()) + "</p>" : "") +
        pNotes.map((n) => "<p>" + escHtml(n) + "</p>").join("") +
        "</body></html>"
      );
      printWin.document.close();
      printWin.focus();
      printWin.print();
      return;
    }
    const downloadBtn = e.target.closest("[data-download-minutes]");
    if (downloadBtn) {
      const panel = downloadBtn.closest(".modal-panel") || document;
      const title = panel.querySelector("h2");
      const subtitle = panel.querySelector("p");
      const notes = Array.from(panel.querySelectorAll("div.space-y-3 p"))
        .map((p) => p.textContent.trim())
        .filter(Boolean);
      const lines = [];
      if (title) lines.push(title.textContent.trim());
      if (subtitle) lines.push(subtitle.textContent.trim());
      if (notes.length) lines.push("", ...notes);
      const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "meeting-minutes-" + ((subtitle ? subtitle.textContent : "meeting").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "meeting") + ".txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  });
});
