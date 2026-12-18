/* TownHall TinyMCE blog editor (2026-12-13).
 * Self-hosted TinyMCE 7.9.3 (GPL, license_key:"gpl" — no API key,
 * no CDN) vendored under js/vendor/tinymce/. Replaces the previous
 * dependency-free contenteditable WYSIWYG in the Add/Edit Blog Post
 * modal. Content is still allowlist-sanitized by the caller-provided
 * sanitize() on every sync into the hidden field the submit handler
 * reads (and again server-side in the Next.js app), so TinyMCE's
 * richer markup can never persist scripts/handlers/iframes.
 * If TinyMCE fails to load, the target textarea stays visible as a
 * plain-text fallback and sync() sanitizes its value the same way.
 *
 * Slow-init typing (Brian 2026-12-18, "unable to type" / text
 * "disappears after seconds"): TinyMCE sets the target textarea
 * visibility:hidden + aria-hidden the moment init starts, while its
 * theme/plugins/skins are still loading — on a slow host/demo that
 * leaves an invisible, unclickable dead area for seconds (clicks
 * pass through to the form, keystrokes go nowhere), and anything
 * typed into the textarea before init finished was replaced by the
 * stale pending content when the iframe finally rendered. So while
 * init is pending this wrapper keeps the textarea visible and
 * typeable, mirrors early typing into pendingHtml, sync() reads the
 * textarea (not the half-built editor) until the editor is ready,
 * and focus carries into the iframe when it swaps in.
 *
 * Dead-editor watchdog (Brian 2026-12-18, still reproduced after
 * that round): if the TinyMCE skin CSS is slow or fails to load,
 * TinyMCE leaves its container visibility:hidden FOREVER with the
 * textarea display:none — the editor "disappears after seconds"
 * and nothing can be typed (Chrome-verified with skin 404 and
 * with 4s-delayed vendor files). A watchdog therefore falls back
 * to the plain, typeable textarea (preserving typed/stored text)
 * if init has not finished in 12s, or if the container is still
 * hidden 3s after the editor reported ready. Escape pressed
 * while focus is inside the editor iframe never reaches the
 * parent document, so the editor forwards it to close the modal
 * (unless a TinyMCE menu/dialog layer is visibly open). */
(function () {
  "use strict";

  function create(opts) {
    var target = opts.target;          /* <textarea id="post-body-editor"> */
    var field = opts.field;            /* hidden sanitized-HTML field */
    var sanitize = opts.sanitize || function (h) { return h; };
    var toHtml = opts.toHtml || function (b) { return b || ""; };
    var textOf = opts.textOf || function (h) {
      var d = document.createElement("div"); d.innerHTML = h || "";
      return d.textContent.trim();
    };
    var onInput = opts.onInput || function () {};
    var baseUrl = opts.baseUrl || "../js/vendor/tinymce";
    var editor = null, initPromise = null, pendingHtml = null;
    var ready = false;          /* editor fired init; iframe is live */
    var fallbackBound = false;
    var userEdited = false;     /* typed in textarea during init */
    var wantFocus = false;      /* clicked/focused textarea during init */
    var htmlSource = false;     /* textarea started as HTML markup (Edit) */
    var stopWatching = null;    /* removes init-phase listeners/observer */
    /* Generation guards the close-during-init race: destroy()
       bumps it, so an init that finishes after its modal was
       discarded removes itself instead of registering a stale
       editor for a detached textarea (which then blocks the
       next open with the same id). */
    var generation = 0;
    var failed = false;         /* watchdog/init failure: plain textarea */
    var watchdog = null;
    var readyAt = 0;

    /* Literal text typed into the plain textarea -> paragraphs.
       (Callers' toHtml() is for stored bodies; early typing must
       never be reinterpreted as markup.) */
    function plainToHtml(text) {
      return String(text == null ? "" : text)
        .split(/\n\s*\n/)
        .map(function (para) { return para.trim(); })
        .filter(Boolean)
        .map(function (para) {
          return "<p>" + para.replace(/&/g, "&amp;").replace(/</g, "&lt;")
            .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
            .replace(/\n/g, "<br>") + "</p>";
        })
        .join("")
        /* Keep a trailing space so typing that continues after the
           iframe swap does not glue onto the last word. */
        .replace(/<\/p>$/, /\s$/.test(String(text || "")) ? "&nbsp;</p>" : "</p>");
    }
    /* Current textarea content as HTML, honouring an Edit body that
       was loaded into the textarea as markup before init. */
    function textareaHtml() {
      if (pendingHtml !== null && target.value === pendingHtml) return pendingHtml;
      return htmlSource ? target.value : plainToHtml(target.value);
    }
    function visibleToxLayer() {
      var layers = document.querySelectorAll(
        ".tox-dialog-wrap, .tox-menu, .tox-pop, .tox-tinymce.tox-fullscreen");
      for (var i = 0; i < layers.length; i++) {
        var cs = window.getComputedStyle(layers[i]);
        var r = layers[i].getBoundingClientRect();
        if (cs.display !== "none" && cs.visibility !== "hidden" &&
            r.width > 0 && r.height > 0) return true;
      }
      return false;
    }
    /* Removing an editor must never remove a NEWER editor that has
       since registered under the same id (close-during-slow-init,
       reopen, then the old init finishes). */
    function safeRemove(ed) {
      if (!ed) return;
      var reg = target.id && window.tinymce &&
        window.tinymce.get(target.id);
      if (reg && reg !== ed) return;
      try { ed.remove(); } catch (e) { /* already gone */ }
    }
    /* TinyMCE remove() writes the editor's (possibly stale) content
       back into the textarea; restore the live value afterwards so
       text typed in the plain textarea is never wiped. */
    function restoreTextarea(value) {
      target.classList.remove("hidden");
      target.style.display = "";
      target.style.removeProperty("visibility");
      target.removeAttribute("aria-hidden");
      if (value != null) target.value = value;
    }
    function htmlToPlain(html) {
      var withBreaks = String(html || "")
        .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n");
      var d = document.createElement("div");
      d.innerHTML = withBreaks;
      return (d.textContent || "").replace(/\u00a0/g, " ").trim();
    }
    /* Give up on TinyMCE for this instance and make the plain
       textarea the editor again: visible, typeable, content kept,
       sync() sanitizes it the same way. */
    function fallbackToTextarea() {
      if (failed) return;
      failed = true;
      generation++;
      if (watchdog) { clearInterval(watchdog); watchdog = null; }
      if (stopWatching) stopWatching();
      var html = pendingHtml;
      if (ready && editor && !userEdited) {
        try { html = editor.getContent(); } catch (e) { /* keep pending */ }
      } else if (userEdited) {
        html = textareaHtml();
      }
      var liveValue = target.value;
      if (editor) { safeRemove(editor); editor = null; }
      initPromise = null;
      ready = false;
      if (target.parentNode) {
        var toxes = target.parentNode.querySelectorAll(".tox-tinymce");
        for (var i = 0; i < toxes.length; i++) toxes[i].remove();
      }
      /* Stored rich HTML the user has not edited stays as markup so
         formatting survives a submit; typed/plain content becomes
         plain text in the textarea. */
      if (html && htmlSource && !userEdited && /<(?!p[ >]|br[ >])/i.test(html)) {
        restoreTextarea(html);
      } else if (html) {
        htmlSource = false;
        restoreTextarea(htmlToPlain(html));
      } else {
        htmlSource = false;
        restoreTextarea(liveValue || "");
      }
      pendingHtml = html || "";
      bindFallback();
      sync();
      if (wantFocus && target.isConnected) target.focus();
    }
    function startWatchdog(gen) {
      if (watchdog) clearInterval(watchdog);
      var started = Date.now();
      watchdog = setInterval(function () {
        if (gen !== generation || failed || !target.isConnected) {
          clearInterval(watchdog); watchdog = null; return;
        }
        if (ready && editor) {
          var container = editor.getContainer && editor.getContainer();
          var cs = container && window.getComputedStyle(container);
          if (cs && cs.display !== "none" && cs.visibility !== "hidden") {
            clearInterval(watchdog); watchdog = null; return; /* healthy */
          }
          /* Ready but container still hidden: skin CSS slow/failed.
             Give it a grace period, then fall back — never leave a
             hidden editor over a display:none textarea. */
          if (Date.now() - readyAt > 3000) fallbackToTextarea();
        } else if (Date.now() - started > 12000) {
          fallbackToTextarea();
        }
      }, 500);
    }
    function sync() {
      /* Until the editor is ready its getContent() is empty/stale;
         the textarea is the live surface, so read that instead —
         submitting during a slow init must not lose the body. */
      var raw = (ready && editor && !failed)
        ? editor.getContent() : textareaHtml();
      /* Pagebreak plugin inserts an HTML comment; persist it as a
         styled rule the sanitizer keeps (comments are stripped). */
      raw = String(raw || "").replace(/<!--\s*pagebreak\s*-->/gi,
        '<hr class="pagebreak">')
        /* TinyMCE renders pagebreak as a transparent-gif placeholder
           img in getContent(); persist the styled rule instead. */
        .replace(/<img[^>]*data:image\/gif;base64,R0lGODlhAQABAIAAAAAAAP[^>]*>/gi,
          '<hr class="pagebreak">');
      var clean = sanitize(raw || "");
      field.value = textOf(clean) ? clean : "";
      return field.value;
    }
    function setHtml(html) {
      pendingHtml = html || "";
      userEdited = false;
      if (ready && editor && !failed) { editor.setContent(pendingHtml); sync(); }
      else {
        target.value = pendingHtml;
        htmlSource = !!pendingHtml;
        field.value = sanitize(pendingHtml);
      }
    }
    function bindFallback() {
      if (fallbackBound) return;
      fallbackBound = true;
      target.addEventListener("input", function () {
        if (!ready) { sync(); onInput(); }
      });
    }
    /* body + format: static passes bodyFormat ("html"|plain), the app
       passes a stored body its toHtml() already understands. */
    function setValue(body, bodyFormat) {
      setHtml(toHtml(body || "", bodyFormat));
    }
    function ensure() {
      if (failed) {
        restoreTextarea(target.value);
        bindFallback();
        return Promise.resolve(null);
      }
      if (editor || initPromise) return initPromise || Promise.resolve(editor);
      if (!target.isConnected) return Promise.resolve(null);
      if (!window.tinymce) { /* fallback: plain textarea, still sanitized */
        target.classList.remove("hidden");
        bindFallback();
        return Promise.resolve(null);
      }
      /* A previous modal editor for this id whose DOM was discarded
         without destroy() must not block this init. */
      if (target.id) {
        var stale = window.tinymce.get(target.id);
        if (stale && stale.targetElm !== target) safeRemove(stale);
      }
      /* Keep the textarea visible/typeable while TinyMCE loads and
         mirror anything typed into it (see header). TinyMCE hides
         the target (visibility + aria-hidden) as soon as init
         starts; restore it until the editor is actually ready. */
      userEdited = false;
      wantFocus = document.activeElement === target;
      htmlSource = !!target.value && pendingHtml !== null &&
        target.value === pendingHtml;
      function keepVisible() {
        if (ready) return;
        if (target.style.visibility !== "visible")
          target.style.setProperty("visibility", "visible", "important");
        if (target.hasAttribute("aria-hidden"))
          target.removeAttribute("aria-hidden");
      }
      function onEarlyInput() {
        userEdited = true;
        pendingHtml = textareaHtml();
        sync(); onInput();
      }
      function onEarlyFocus() { wantFocus = true; }
      target.addEventListener("input", onEarlyInput);
      target.addEventListener("focus", onEarlyFocus);
      target.addEventListener("click", onEarlyFocus);
      var observer = null;
      if (window.MutationObserver) {
        observer = new MutationObserver(keepVisible);
        observer.observe(target, { attributes: true,
          attributeFilter: ["style", "aria-hidden"] });
      }
      keepVisible();
      stopWatching = function () {
        target.removeEventListener("input", onEarlyInput);
        target.removeEventListener("focus", onEarlyFocus);
        target.removeEventListener("click", onEarlyFocus);
        if (observer) observer.disconnect();
        stopWatching = null;
      };
      var gen = generation;
      var thisEditor = null;
      initPromise = Promise.resolve().then(function () {
        return window.tinymce.init({
        target: target,
        license_key: "gpl",
        base_url: baseUrl,
        suffix: ".min",
        height: opts.height || 420,
        placeholder: opts.placeholder || "",
        min_height: 220,
        resize: true, /* drag handle in the status bar corner */
        /* All free/open-source (GPL) TinyMCE options that are safe
           here. Premium plugins (export, powerpaste, spellchecker,
           mentions, ai, etc.) and save/autosave/autoresize/importcss
           (form-submit / draft-restore / height conflicts) are the
           only ones left out. */
        menubar: "file edit view insert format tools table help",
        branding: false,
        promotion: false,
        statusbar: true,
        plugins: "accordion advlist anchor autolink charmap code codesample " +
          "directionality emoticons fullscreen help image insertdatetime " +
          "link lists media nonbreaking pagebreak preview quickbars " +
          "searchreplace table visualblocks visualchars wordcount",
        toolbar: [
          "undo redo | blocks fontfamily fontsize | bold italic underline " +
          "strikethrough subscript superscript | forecolor backcolor | " +
          "alignleft aligncenter alignright alignjustify | lineheight",
          "bullist numlist outdent indent | blockquote hr pagebreak nonbreaking | " +
          "link unlink anchor image media table accordion | charmap emoticons " +
          "insertdatetime | ltr rtl | removeformat | searchreplace preview " +
          "visualblocks visualchars code codesample fullscreen help"
        ],
        /* Callers may pass toolbarMode:"scrolling" for narrow
           containers: the wrapped full toolbar + menubar is ~675px
           tall at phone width and would eat the whole editor,
           leaving a zero-height edit area (Chrome-verified 390px). */
        toolbar_mode: opts.toolbarMode || "wrap",
        quickbars_selection_toolbar: "bold italic underline | quicklink h2 h3 blockquote",
        quickbars_insert_toolbar: "quickimage quicktable hr pagebreak",
        block_formats: "Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3; " +
          "Heading 4=h4; Heading 5=h5; Heading 6=h6; Quote=blockquote; Code=pre",
        font_family_formats: "Poppins=Poppins,Arial,sans-serif;" +
          "Arial=Arial,Helvetica,sans-serif;Georgia=Georgia,serif;" +
          "Times New Roman='Times New Roman',Times,serif;" +
          "Courier New='Courier New',Courier,monospace;Verdana=Verdana,sans-serif",
        font_size_formats: "10px 12px 14px 16px 18px 20px 24px 28px 32px 36px",
        line_height_formats: "1 1.2 1.4 1.6 1.8 2",
        image_caption: true,
        image_title: true,
        image_advtab: true,
        media_live_embeds: false,
        table_advtab: true,
        table_cell_advtab: true,
        table_row_advtab: true,
        table_responsive_width: true,
        insertdatetime_formats: ["%B %d, %Y", "%Y-%m-%d", "%I:%M %p"],
        codesample_languages: [
          { text: "HTML/XML", value: "markup" },
          { text: "JavaScript", value: "javascript" },
          { text: "CSS", value: "css" },
          { text: "PHP", value: "php" },
          { text: "Python", value: "python" },
          { text: "Java", value: "java" },
          { text: "C", value: "c" },
          { text: "C#", value: "csharp" },
          { text: "C++", value: "cpp" },
          { text: "SQL", value: "sql" },
          { text: "Bash", value: "bash" }
        ],
        /* Only markup the TownHall sanitizer keeps (expanded safely:
           filtered style props, safe img/media URLs, strict embeds). */
        valid_elements: "p[style|dir],br,strong/b,em/i,u,s/strike,sub,sup,small," +
          "mark,abbr[title],cite,q,dfn,kbd,samp,var,time[datetime],bdi,bdo[dir]," +
          "span[style],h1[style|dir],h2[style|dir],h3[style|dir],h4[style|dir]," +
          "h5[style|dir],h6[style|dir],ul[style],ol[start|type|style],li[value]," +
          "blockquote[style|dir],a[href|title|rel|target|id|name],code[class],pre[class]," +
          "hr[class],img[src|alt|title|width|height|style],figure[class|style],figcaption," +
          "table[style|border|cellpadding|cellspacing],caption,colgroup,col[span|style]," +
          "thead,tbody,tfoot,tr[style],th[colspan|rowspan|scope|style|width]," +
          "td[colspan|rowspan|style|width],details[open],summary," +
          "video[src|poster|width|height|controls],audio[src|controls]," +
          "source[src|type],iframe[src|width|height|title|allowfullscreen|sandbox]",
        link_default_target: "_blank",
        link_rel_list: [{ title: "No opener", value: "noopener noreferrer" }],
        paste_preprocess: function (plugin, args) {
          args.content = sanitize(args.content);
        },
        content_style: "body{font-family:Poppins,Arial,sans-serif;font-size:14px;" +
          "line-height:1.6;color:#0f172a}h2{font-size:20px}h3{font-size:17px}" +
          "blockquote{border-left:4px solid #2e7cc0;margin-left:0;padding-left:1em;" +
          "color:#475569;font-style:italic}a{color:#2e7cc0}" +
          "img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}" +
          "th,td{border:1px solid #cbd5e1;padding:6px 8px}hr{border:0;border-top:2px solid #cbd5e1}" +
          "hr.pagebreak{border-top:2px dashed #2e7cc0}figure{margin:0 0 .9em}" +
          "figcaption{font-size:12px;color:#64748b;text-align:center}" +
          "video{max-width:100%}details{border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;margin:0 0 .9em}",
        setup: function (ed) {
          editor = ed;
          thisEditor = ed;
          ed.on("keydown", function (e) {
            /* Focus inside the iframe: Escape never reaches the
               parent document, so the modal could not be closed
               from the editor. Forward it unless a TinyMCE layer
               is visibly open (that layer closes first). */
            if (!e || e.key !== "Escape") return;
            /* A visible menu/dialog/fullscreen layer closes first;
               a quickbar pop (.tox-pop) must not trap Escape. */
            var layers = document.querySelectorAll(
              ".tox-dialog-wrap, .tox-menu, .tox-tinymce.tox-fullscreen");
            for (var i = 0; i < layers.length; i++) {
              var cs = window.getComputedStyle(layers[i]);
              var r = layers[i].getBoundingClientRect();
              if (cs.display !== "none" && cs.visibility !== "hidden" &&
                  r.width > 0 && r.height > 0) return;
            }
            if (opts.onEscape) opts.onEscape();
            else if (window.TownhallModals &&
                document.querySelector("#modal-root .modal-panel"))
              window.TownhallModals.close();
          });
          ed.on("init", function () {
            if (gen !== generation || !target.isConnected) {
              if (stopWatching) stopWatching();
              var liveValue = target.value;
              safeRemove(ed);
              if (target.isConnected && failed) restoreTextarea(liveValue);
              if (editor === ed) editor = null;
              return;
            }
            readyAt = Date.now();
            /* Anything typed into the textarea while loading wins
               over the content captured when init started. */
            if (userEdited) pendingHtml = textareaHtml();
            var focusWanted = wantFocus || document.activeElement === target;
            ready = true;
            if (stopWatching) stopWatching();
            target.style.removeProperty("visibility");
            if (pendingHtml !== null) ed.setContent(pendingHtml);
            sync();
            /* Clicking the edit-area frame (not the iframe) focuses
               the body instead of landing on a dead surface. */
            var container = ed.getContainer && ed.getContainer();
            if (container) container.addEventListener("click", function (e) {
              if (e.target && e.target.classList &&
                  e.target.classList.contains("tox-edit-area")) ed.focus();
            });
            /* Focus was in the textarea when the iframe swapped in:
               carry it over (caret at end) so typing continues. */
            if (focusWanted) {
              try {
                ed.focus();
                ed.selection.select(ed.getBody(), true);
                ed.selection.collapse(false);
              } catch (e) { /* editor still usable by click */ }
            }
          });
          ed.on("input change keyup undo redo", function () {
            sync(); onInput();
          });
        }
        });
      }).then(function () {
          if (gen !== generation) {
            if (thisEditor) {
              var liveValue = target.value;
              safeRemove(thisEditor);
              if (target.isConnected && failed) restoreTextarea(liveValue);
              if (editor === thisEditor) editor = null;
            }
            return null;
          }
          return editor;
        })
        .catch(function () {
          if (gen === generation && !failed) fallbackToTextarea();
          return null;
        });
      startWatchdog(gen);
      return initPromise;
    }
    /* Modal full-screen toggle: grow the editor with the panel. */
    function setFullscreen(on) {
      if (!editor) return;
      var container = editor.getContainer();
      if (container) container.style.height = on ? "58vh" : (opts.height || 420) + "px";
      var iframe = editor.iframeElement;
      if (iframe && on) iframe.style.height = "calc(58vh - 90px)";
      else if (iframe) iframe.style.height = ((opts.height || 420) - 120) + "px";
    }
    /* Modal editors: the modal DOM is discarded on close, so remove
       the TinyMCE instance before the next open re-creates it. */
    function destroy() {
      generation++;
      if (watchdog) { clearInterval(watchdog); watchdog = null; }
      if (stopWatching) stopWatching();
      ready = false; userEdited = false; wantFocus = false;
      failed = false;
      if (editor) { safeRemove(editor); editor = null; }
      initPromise = null;
      pendingHtml = null;
    }
    return { ensure: ensure, setValue: setValue, setHtml: setHtml,
             sync: sync, setFullscreen: setFullscreen, destroy: destroy,
             isReady: function () { return ready && !!editor && !failed; } };
  }

  window.TownHallTinyMceBlogEditor = { create: create };
})();
