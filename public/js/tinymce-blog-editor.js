/* TownHall TinyMCE blog editor (2026-12-13).
 * Self-hosted TinyMCE 7.9.3 (GPL, license_key:"gpl" — no API key,
 * no CDN) vendored under js/vendor/tinymce/. Replaces the previous
 * dependency-free contenteditable WYSIWYG in the Add/Edit Blog Post
 * modal. Content is still allowlist-sanitized by the caller-provided
 * sanitize() on every sync into the hidden field the submit handler
 * reads (and again server-side in the Next.js app), so TinyMCE's
 * richer markup can never persist scripts/handlers/iframes.
 * If TinyMCE fails to load, the target textarea stays visible as a
 * plain-text fallback and sync() sanitizes its value the same way. */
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

    function sync() {
      var raw = editor ? editor.getContent() : target.value;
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
      if (editor) { editor.setContent(pendingHtml); sync(); }
      else { target.value = pendingHtml; field.value = sanitize(pendingHtml); }
    }
    /* body + format: static passes bodyFormat ("html"|plain), the app
       passes a stored body its toHtml() already understands. */
    function setValue(body, bodyFormat) {
      setHtml(toHtml(body || "", bodyFormat));
    }
    function ensure() {
      if (editor || initPromise) return initPromise || Promise.resolve(editor);
      if (!window.tinymce) { /* fallback: plain textarea, still sanitized */
        target.classList.remove("hidden");
        target.addEventListener("input", function () { sync(); onInput(); });
        return Promise.resolve(null);
      }
      initPromise = window.tinymce.init({
        target: target,
        license_key: "gpl",
        base_url: baseUrl,
        suffix: ".min",
        height: 420,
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
        toolbar_mode: "wrap",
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
          ed.on("init", function () {
            if (pendingHtml !== null) ed.setContent(pendingHtml);
            sync();
          });
          ed.on("input change keyup undo redo", function () {
            sync(); onInput();
          });
        }
      }).then(function () { return editor; })
        .catch(function () { editor = null; initPromise = null; return null; });
      return initPromise;
    }
    /* Modal full-screen toggle: grow the editor with the panel. */
    function setFullscreen(on) {
      if (!editor) return;
      var container = editor.getContainer();
      if (container) container.style.height = on ? "58vh" : "420px";
      var iframe = editor.iframeElement;
      if (iframe && on) iframe.style.height = "calc(58vh - 90px)";
      else if (iframe) iframe.style.height = "300px";
    }
    return { ensure: ensure, setValue: setValue, setHtml: setHtml,
             sync: sync, setFullscreen: setFullscreen,
             isReady: function () { return !!editor; } };
  }

  window.TownHallTinyMceBlogEditor = { create: create };
})();
