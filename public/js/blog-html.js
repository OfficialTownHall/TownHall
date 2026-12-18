/* TownHall blog body HTML — client-side allowlist sanitizer shared by
   the admin WYSIWYG editor (paste + field sync) and the public
   blog-post page (render). Mirrors lib/sanitize-html.ts, which is the
   authority on save; this is defense in depth for rows written before
   server sanitization existed. Plain-text bodies (seeded posts) are
   detected and rendered as escaped paragraphs. No dependencies. */
(function () {
  "use strict";

  var ALLOWED = {
    p: 1, br: 1, strong: 1, em: 1, u: 1, s: 1, sub: 1, sup: 1, small: 1,
    mark: 1, abbr: 1, cite: 1, q: 1, dfn: 1, kbd: 1, samp: 1, var: 1,
    time: 1, bdi: 1, bdo: 1, span: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1,
    h6: 1, ul: 1, ol: 1, li: 1, blockquote: 1, a: 1, code: 1, pre: 1,
    hr: 1, img: 1, figure: 1, figcaption: 1, table: 1, caption: 1,
    colgroup: 1, col: 1, thead: 1, tbody: 1, tfoot: 1, tr: 1, th: 1,
    td: 1, details: 1, summary: 1, video: 1, audio: 1, source: 1, iframe: 1
  };
  var ALIASES = {
    b: "strong", i: "em", strike: "s", del: "s",
    div: "p", section: "p", article: "p"
  };
  var DROP_WITH_CONTENT = {
    script: 1, style: 1, object: 1, embed: 1, form: 1,
    input: 1, textarea: 1, select: 1, button: 1, svg: 1, math: 1,
    template: 1, noscript: 1, title: 1, head: 1, link: 1, meta: 1,
    base: 1, frame: 1, frameset: 1,
    track: 1, canvas: 1, map: 1, applet: 1
  };
  /* Only recognized HTML tags make a body "markup" (mirrors the
     server); plain text containing angle brackets stays text. */
  var TAG_LIKE = new RegExp(
    "</?(?:" + Object.keys(ALLOWED).concat(Object.keys(ALIASES),
      Object.keys(DROP_WITH_CONTENT),
      ["html", "body", "span", "font", "img", "table", "thead", "tbody",
       "tr", "td", "th", "hr", "small", "sub", "sup", "mark", "abbr",
       "cite", "q", "figure", "figcaption", "picture", "details",
       "summary"]).join("|") + ")(?:\\s[^>]*)?/?>", "i");

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Same rule as the server: http/https/mailto/tel or relative only,
     after stripping control characters that could hide a scheme. */
  function safeHref(raw) {
    var href = String(raw || "").replace(/[\u0000-\u0020\u007f]/g, "");
    if (!href) return null;
    if (/^[\\/]{2}/.test(href) && href.indexOf("//") !== 0) return null;
    if (href.indexOf("////") === 0) return null;
    if (href.indexOf("//") === 0) return "https:" + href;
    var scheme = href.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (scheme) {
      return /^(http|https|mailto|tel)$/i.test(scheme[1]) ? href : null;
    }
    return href;
  }

  var STYLE_PROPS = { color: 1, "background-color": 1, "font-family": 1,
    "font-size": 1, "text-align": 1, "line-height": 1, "margin-left": 1,
    "list-style-type": 1, width: 1, height: 1, "max-width": 1,
    "vertical-align": 1, padding: 1, border: 1, "border-width": 1,
    "border-style": 1, "border-color": 1, "border-collapse": 1 };
  function safeStyle(raw) {
    if (!raw) return null;
    var out = [];
    String(raw).split(";").forEach(function (decl) {
      var i = decl.indexOf(":"); if (i < 0) return;
      var prop = decl.slice(0, i).trim().toLowerCase();
      var val = decl.slice(i + 1).trim();
      if (!STYLE_PROPS[prop]) return;
      if (!/^[a-zA-Z0-9#(),.%'" \-]+$/.test(val)) return;
      if (/url|expression|javascript/i.test(val)) return;
      var bad = false;
      val.replace(/(-?\d+(?:\.\d+)?)(px|em|rem|%|pt|vw|vh)?/g,
        function (_m, n, unit) {
          var v = Math.abs(Number(n));
          if (unit === "%" ? v > 100 : unit ? v > 2000 : v > 100) bad = true;
          return _m;
        });
      if (bad) return;
      out.push(prop + ": " + val);
    });
    return out.length ? out.join("; ") : null;
  }
  function safeSrc(raw, allowDataImage) {
    if (!raw) return null;
    var src = String(raw).replace(/[\u0000-\u0020\u007f]/g, "");
    if (allowDataImage && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(src)) return src;
    if (/^[\\/]{2}/.test(src) || src.indexOf("\\") !== -1) return null;
    if (/^https?:/i.test(src)) return src;
    if (/^(\/|\.\/|\.\.\/|#|\?)/.test(src)) return src;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(src)) return src;
    return null;
  }
  function safeEmbed(raw) {
    if (!raw) return null;
    var src = String(raw).replace(/[\u0000-\u0020\u007f]/g, "");
    var m = src.match(/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{6,20})/i);
    if (m) return "https://www.youtube-nocookie.com/embed/" + m[1];
    m = src.match(/^https:\/\/player\.vimeo\.com\/video\/(\d+)/i);
    if (m) return "https://player.vimeo.com/video/" + m[1];
    return null;
  }

  function cleanChildren(parent, doc, depth) {
    depth = depth || 0;
    Array.prototype.slice.call(parent.childNodes).forEach(function (node) {
      if (node.nodeType === 8) { node.remove(); return; } // comments
      if (node.nodeType !== 1) return; // text stays; serializer escapes
      var name = node.tagName.toLowerCase();
      if (DROP_WITH_CONTENT[name]) { node.remove(); return; }
      if (depth < 60) cleanChildren(node, doc, depth + 1); else node.textContent = node.textContent;
      var tag = ALIASES[name] || name;
      if (!ALLOWED[tag]) { // unwrap unknown tags, keep their children
        while (node.firstChild) parent.insertBefore(node.firstChild, node);
        node.remove();
        return;
      }
      var replacement = node;
      if (tag !== name) {
        replacement = doc.createElement(tag);
        while (node.firstChild) replacement.appendChild(node.firstChild);
        parent.replaceChild(replacement, node);
      }
      /* Strip every attribute, then re-add only validated ones. */
      var keep = {};
      Array.prototype.slice.call(replacement.attributes).forEach(function (attr) {
        keep[attr.name] = attr.value;
        replacement.removeAttribute(attr.name);
      });
      var href = tag === "a" ? safeHref(keep.href) : null;
      var title = tag === "a" ? keep.title : null;
      var style = safeStyle(keep.style);
      if (style && /^(p|h1|h2|h3|h4|h5|h6|span|ul|ol|blockquote|img|figure|table|tr|th|td|col)$/.test(tag))
        replacement.setAttribute("style", style);
      if (/^(ltr|rtl)$/i.test(keep.dir || "")) replacement.setAttribute("dir", keep.dir.toLowerCase());
      function num(name, max) {
        return keep[name] && /^\d{1,4}$/.test(keep[name]) && +keep[name] <= (max || 4000)
          ? keep[name] : null;
      }
      if (tag === "abbr" && keep.title) replacement.setAttribute("title", keep.title);
      if (tag === "time" && /^[0-9T:+-]+$/.test(keep.datetime || ""))
        replacement.setAttribute("datetime", keep.datetime);
      if ((tag === "code" || tag === "pre") && /^language-[a-z0-9-]+$/i.test(keep.class || ""))
        replacement.setAttribute("class", keep.class.toLowerCase());
      if (tag === "hr" && keep.class === "pagebreak") replacement.setAttribute("class", "pagebreak");
      if (tag === "figure" && keep.class === "image") replacement.setAttribute("class", "image");
      if (tag === "ol") {
        if (/^\d+$/.test(keep.start || "")) replacement.setAttribute("start", keep.start);
        if (/^(1|a|A|i|I)$/.test(keep.type || "")) replacement.setAttribute("type", keep.type);
      }
      if (tag === "li" && /^\d+$/.test(keep.value || "")) replacement.setAttribute("value", keep.value);
      if (tag === "img") {
        var isrc = safeSrc(keep.src, true);
        if (!isrc) { node.remove(); return; }
        replacement.setAttribute("src", isrc);
        replacement.setAttribute("alt", keep.alt || "");
        if (keep.title) replacement.setAttribute("title", keep.title);
        ["width", "height"].forEach(function (a) { var v = num(a); if (v) replacement.setAttribute(a, v); });
        replacement.setAttribute("loading", "lazy");
      }
      if (tag === "table") ["border", "cellpadding", "cellspacing"].forEach(function (a) {
        var v = num(a, 20); if (v !== null) replacement.setAttribute(a, v);
      });
      if (tag === "col" && /^\d+$/.test(keep.span || "")) replacement.setAttribute("span", keep.span);
      if (tag === "th" || tag === "td") {
        ["colspan", "rowspan"].forEach(function (a) { var v = num(a, 100); if (v) replacement.setAttribute(a, v); });
        var w = num("width"); if (w) replacement.setAttribute("width", w);
        if (tag === "th" && /^(row|col|rowgroup|colgroup)$/.test(keep.scope || ""))
          replacement.setAttribute("scope", keep.scope);
      }
      if (tag === "details" && keep.open !== undefined) replacement.setAttribute("open", "");
      if (tag === "video" || tag === "audio") {
        var vsrc = safeSrc(keep.src, false);
        if (vsrc) replacement.setAttribute("src", vsrc);
        replacement.setAttribute("controls", "");
        if (tag === "video") {
          var poster = safeSrc(keep.poster, false);
          if (poster) replacement.setAttribute("poster", poster);
          ["width", "height"].forEach(function (a) { var v = num(a); if (v) replacement.setAttribute(a, v); });
        }
      }
      if (tag === "source") {
        var ssrc = safeSrc(keep.src, false);
        if (!ssrc) { node.remove(); return; }
        replacement.setAttribute("src", ssrc);
        if (/^(video|audio)\/[a-z0-9.+-]+$/i.test(keep.type || ""))
          replacement.setAttribute("type", keep.type);
      }
      if (tag === "iframe") {
        var embed = safeEmbed(keep.src);
        if (!embed) { node.remove(); return; }
        replacement.setAttribute("src", embed);
        replacement.setAttribute("title", keep.title || "Embedded video");
        replacement.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
        replacement.setAttribute("allowfullscreen", "");
        replacement.setAttribute("loading", "lazy");
        ["width", "height"].forEach(function (a) { var v = num(a); if (v) replacement.setAttribute(a, v); });
      }
      if (tag === "a") {
        /* No id/name: DOM-clobbering guard (mirrors server). */
        if (!href) { // unsafe link: keep the text, drop the anchor
          while (replacement.firstChild)
            parent.insertBefore(replacement.firstChild, replacement);
          replacement.remove();
          return;
        }
        replacement.setAttribute("href", href);
        if (title) replacement.setAttribute("title", title);
        replacement.setAttribute("rel", "noopener noreferrer");
        if (/^https?:/i.test(href)) replacement.setAttribute("target", "_blank");
      }
    });
  }

  /* Remove empty blocks/inline wrappers the editor leaves behind. */
  function pruneEmpty(parent) {
    Array.prototype.slice.call(parent.children).forEach(function (el) {
      pruneEmpty(el);
      if (!/^(BR|HR|IMG|VIDEO|AUDIO|IFRAME|SOURCE|COL|TABLE|THEAD|TBODY|TFOOT|TR|TH|TD|FIGURE|DETAILS)$/.test(el.tagName) &&
          !el.textContent.trim() &&
          !el.querySelector("br, li, img, video, audio, iframe, table, hr, source, td, th")) el.remove();
    });
  }

  var BLOCK_TAGS = { p: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1,
    ul: 1, ol: 1, li: 1, blockquote: 1, pre: 1, hr: 1, figure: 1,
    table: 1, details: 1, video: 1, iframe: 1 };

  function sanitize(html) {
    var doc = new DOMParser().parseFromString(
      "<!DOCTYPE html><body>" + String(html || "") + "</body>", "text/html");
    cleanChildren(doc.body, doc);
    /* Wrap stray top-level text/inline runs (the editor's first
       typed line) in a paragraph like every other block. */
    var stray = [];
    function flushStray() {
      var hasText = stray.some(function (n) { return n.textContent.trim(); });
      if (hasText) {
        var p = doc.createElement("p");
        doc.body.insertBefore(p, stray[0]);
        stray.forEach(function (n) { p.appendChild(n); });
      } else {
        stray.forEach(function (n) { n.remove(); });
      }
      stray = [];
    }
    Array.prototype.slice.call(doc.body.childNodes).forEach(function (node) {
      if (node.nodeType === 1 && BLOCK_TAGS[node.tagName.toLowerCase()]) {
        flushStray();
      } else {
        stray.push(node);
      }
    });
    flushStray();
    pruneEmpty(doc.body);
    return doc.body.innerHTML.trim();
  }

  function isHtml(body) { return TAG_LIKE.test(String(body || "")); }

  /* Plain-text body (seeded posts) -> escaped paragraph HTML. */
  function plainToHtml(text) {
    return String(text || "").split(/\n\s*\n/)
      .map(function (para) { return para.trim(); })
      .filter(Boolean)
      .map(function (para) {
        return "<p>" + esc(para)
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
          .replace(/\n/g, "<br>") + "</p>";
      }).join("");
  }

  /* Any stored body (HTML or legacy plain text) -> safe HTML. */
  function toHtml(body) {
    if (!String(body || "").trim()) return "";
    return isHtml(body) ? sanitize(body) : plainToHtml(body);
  }

  function textOf(body) {
    if (!isHtml(body)) return String(body || "").trim();
    var doc = new DOMParser().parseFromString(
      "<!DOCTYPE html><body>" + sanitize(body) + "</body>", "text/html");
    return doc.body.textContent.replace(/\s+/g, " ").trim();
  }

  window.TownHallBlogHtml = {
    sanitize: sanitize, isHtml: isHtml, plainToHtml: plainToHtml,
    toHtml: toHtml, textOf: textOf, safeHref: safeHref, esc: esc
  };
})();
