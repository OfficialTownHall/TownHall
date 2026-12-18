/**
 * Dependency-free allowlist HTML sanitizer for blog post bodies.
 *
 * Blog bodies are authored in the admin WYSIWYG editor and stored as
 * HTML; older seeded posts are plain text (blank line = paragraph).
 * `sanitizeBlogHtml` normalizes both to safe HTML on create/update:
 * plain text becomes escaped <p> paragraphs, markup is parsed and
 * re-serialized keeping only allowlisted tags/attributes. Scripts,
 * event handlers, javascript:/data: URLs, iframes, styles and every
 * other attribute are stripped. The client re-sanitizes on render
 * (public/js/blog-html.js) as defense in depth for rows written
 * before this existed.
 */

const ALLOWED = new Set([
  "p", "br", "strong", "em", "u", "s", "sub", "sup", "small", "mark",
  "abbr", "cite", "q", "dfn", "kbd", "samp", "var", "time", "bdi", "bdo",
  "span", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "blockquote", "a", "code", "pre", "hr", "img",
  "figure", "figcaption", "table", "caption", "colgroup", "col",
  "thead", "tbody", "tfoot", "tr", "th", "td", "details", "summary",
  "video", "audio", "source", "iframe",
]);

/** Tag aliases normalized to the allowlisted spelling. */
const ALIASES: Record<string, string> = {
  b: "strong", i: "em", strike: "s", del: "s",
  div: "p", section: "p", article: "p",
};

/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  "script", "style", "object", "embed", "form", "input",
  "textarea", "select", "button", "svg", "math", "template", "noscript",
  "title", "head", "link", "meta", "base", "frame", "frameset",
  "track", "canvas", "map", "applet",
]);

const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "hr", "figure", "table", "details", "video", "iframe"]);
const VOID = new Set(["br", "hr", "img", "col", "source"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  tab: "\t", newline: "\n", colon: ":", sol: "/", bsol: "\\",
  lpar: "(", rpar: ")", semi: ";", equals: "=", quest: "?",
  commat: "@", num: "#", dollar: "$", percnt: "%", plus: "+",
  comma: ",", period: ".", excl: "!", ast: "*", lsquo: "‘",
  rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…",
  mdash: "—", ndash: "–", copy: "©", reg: "®", trade: "™",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);?/g, (whole, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return "";
      try { return String.fromCodePoint(code); } catch { return ""; }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? whole : named;
  });
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

/**
 * Validate a link target. Returns the cleaned href or null when the
 * scheme is not http/https/mailto/tel or a relative reference.
 * Control characters and whitespace are removed first so obfuscated
 * schemes ("java\tscript:", "&#106;avascript:") cannot slip through —
 * callers pass entity-decoded values.
 */
export function safeHref(raw: string): string | null {
  const href = raw.replace(/[\u0000-\u0020\u007f]/g, "");
  if (!href) return null;
  // Backslash forms are protocol-relative in browsers ("/\evil",
  // "\/evil", "\\evil") — reject rather than emit a disguised
  // off-site link. Plain "//host" is made explicit https.
  if (/^[\\/]{2}/.test(href) && !href.startsWith("//")) return null;
  if (href.startsWith("////")) return null;
  if (href.startsWith("//")) return "https:" + href;
  const scheme = href.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (scheme) {
    return ["http", "https", "mailto", "tel"].includes(scheme[1].toLowerCase())
      ? href : null;
  }
  return href; // relative: /path, ./path, ../path, #frag, ?q, page.html
}

type Node =
  | { kind: "text"; text: string }
  | { kind: "element"; tag: string; attrs: Record<string, string>; children: Node[] };

const STYLE_PROPS = new Set(["color", "background-color", "font-family",
  "font-size", "text-align", "line-height", "margin-left", "list-style-type",
  "width", "height", "max-width", "vertical-align", "padding", "border",
  "border-width", "border-style", "border-color", "border-collapse"]);
function safeStyle(raw?: string): string | null {
  if (!raw) return null;
  const out: string[] = [];
  for (const decl of raw.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const val = decl.slice(i + 1).trim();
    if (!STYLE_PROPS.has(prop)) continue;
    if (!/^[a-zA-Z0-9#(),.%'" \-]+$/.test(val)) continue;
    if (/url|expression|javascript/i.test(val)) continue;
    // Cap lengths: font-size:999999px / width:99999px etc. are
    // page-defacement, not formatting. Percentages up to 100.
    let bad = false;
    for (const m of val.matchAll(/(-?\d+(?:\.\d+)?)(px|em|rem|%|pt|vw|vh)?/g)) {
      const n = Math.abs(Number(m[1]));
      if (m[2] === "%" ? n > 100 : m[2] ? n > 2000 : n > 100) bad = true;
    }
    if (bad) continue;
    out.push(`${prop}: ${val}`);
  }
  return out.length ? out.join("; ") : null;
}
function safeSrc(raw: string | undefined, allowDataImage: boolean): string | null {
  if (!raw) return null;
  const src = raw.replace(/[\u0000-\u0020\u007f]/g, "");
  if (allowDataImage && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(src)) return src;
  if (/^[\\/]{2}/.test(src)) return null; // protocol-relative / backslash disguise
  if (src.includes("\\")) return null;
  if (/^https?:/i.test(src)) return src;
  if (/^(\/|\.\/|\.\.\/|#|\?)/.test(src)) return src;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(src)) return src;
  return null;
}
function safeEmbed(raw?: string): string | null {
  if (!raw) return null;
  const src = raw.replace(/[\u0000-\u0020\u007f]/g, "");
  let m = src.match(/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{6,20})/i);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = src.match(/^https:\/\/player\.vimeo\.com\/video\/(\d+)/i);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const name = m[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

/** Small forgiving HTML parser: builds a tree, auto-closes blocks. */
function parseHtml(html: string): Node[] {
  const root: Node[] = [];
  const stack: { tag: string; children: Node[] }[] = [{ tag: "", children: root }];
  const top = () => stack[stack.length - 1];
  const pushText = (raw: string) => {
    if (raw) top().children.push({ kind: "text", text: decodeEntities(raw) });
  };
  const closeTag = (tag: string) => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) { stack.length = i; return; }
    }
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) { pushText(html.slice(i)); break; }
    pushText(html.slice(i, lt));

    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<![CDATA[", lt)) {
      const end = html.indexOf("]]>", lt + 9);
      pushText(end === -1 ? html.slice(lt + 9) : html.slice(lt + 9, end));
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const tagMatch = html.slice(lt).match(/^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/);
    if (!tagMatch) {
      // "<!" declarations, "<?…?>", or a stray "<" in text.
      if (/^<[!?]/.test(html.slice(lt))) {
        const end = html.indexOf(">", lt);
        i = end === -1 ? html.length : end + 1;
      } else {
        pushText("<");
        i = lt + 1;
      }
      continue;
    }
    const [, closing, rawName, attrSource, selfClosing] = tagMatch;
    const name = rawName.toLowerCase();
    i = lt + tagMatch[0].length;

    if (DROP_WITH_CONTENT.has(name)) {
      if (!closing && !selfClosing) {
        // Skip to the matching close tag (nesting-aware for same tag).
        const re = new RegExp(`</?${name}(?:\\s[^>]*)?/?>`, "gi");
        re.lastIndex = i;
        let depth = 1, m: RegExpExecArray | null;
        while ((m = re.exec(html))) {
          if (m[0].startsWith("</")) { if (--depth === 0) break; }
          else if (!m[0].endsWith("/>")) depth++;
        }
        i = m ? re.lastIndex : html.length;
      }
      continue;
    }

    const tag = ALIASES[name] ?? name;
    if (closing) {
      if (ALLOWED.has(tag) && !VOID.has(tag)) closeTag(tag);
      continue;
    }
    if (!ALLOWED.has(tag)) continue; // unwrap: keep children, drop the tag

    // A new block closes an open paragraph/heading; a new <li> closes
    // the previous one (browser behaviour for editor/pasted markup).
    if (BLOCKS.has(tag)) {
      if (["p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(top().tag)) stack.pop();
      if (tag === "li" && top().tag === "li") stack.pop();
    }
    // Depth cap: deeply nested markup (member forum bodies) must not
    // stack-overflow the recursive serializer. Beyond the cap tags
    // are unwrapped — text content is kept, structure is flattened.
    if (stack.length > 60 && !VOID.has(tag)) continue;
    const node: Node = { kind: "element", tag, attrs: parseAttrs(attrSource), children: [] };
    top().children.push(node);
    if (!VOID.has(tag) && !selfClosing) stack.push({ tag, children: node.children });
  }
  return root;
}

function serialize(nodes: Node[], topLevel = false): string {
  let out = "";
  let stray = "";
  const flushStray = () => {
    if (stray.replace(/<br>/g, "").trim()) out += `<p>${stray}</p>`;
    stray = "";
  };
  for (const node of nodes) {
    /* Editors leave the first typed line as bare text/inline nodes;
       wrap top-level runs in a paragraph like every other block. */
    if (topLevel && (node.kind === "text" ||
        (node.kind === "element" && !BLOCKS.has(node.tag)))) {
      stray += serialize([node]);
      continue;
    }
    if (topLevel) flushStray();
    if (node.kind === "text") { out += escapeText(node.text); continue; }
    if (node.tag === "br") { out += "<br>"; continue; }
    const at = node.attrs;
    const num = (name: string, max = 4000) =>
      at[name] && /^\d{1,4}$/.test(at[name]) && +at[name] <= max ? at[name] : null;
    const style = safeStyle(at.style);
    const styleAttr = style && /^(p|h1|h2|h3|h4|h5|h6|span|ul|ol|blockquote|img|figure|table|tr|th|td|col)$/.test(node.tag)
      ? ` style="${escapeAttr(style)}"` : "";
    const dirAttr = /^(ltr|rtl)$/i.test(at.dir || "") ? ` dir="${at.dir.toLowerCase()}"` : "";
    if (node.tag === "hr") {
      out += at.class === "pagebreak" ? '<hr class="pagebreak">' : "<hr>";
      continue;
    }
    if (node.tag === "img") {
      const src = safeSrc(at.src, true);
      if (!src) continue;
      const w = num("width"), h = num("height");
      out += `<img src="${escapeAttr(src)}" alt="${escapeAttr(at.alt || "")}"` +
        (at.title ? ` title="${escapeAttr(at.title)}"` : "") +
        (w ? ` width="${w}"` : "") + (h ? ` height="${h}"` : "") +
        `${styleAttr} loading="lazy">`;
      continue;
    }
    if (node.tag === "col") {
      out += `<col${/^\d+$/.test(at.span || "") ? ` span="${at.span}"` : ""}${styleAttr}>`;
      continue;
    }
    if (node.tag === "source") {
      const src = safeSrc(at.src, false);
      if (!src) continue;
      out += `<source src="${escapeAttr(src)}"` +
        (/^(video|audio)\/[a-z0-9.+-]+$/i.test(at.type || "") ? ` type="${escapeAttr(at.type)}"` : "") + ">";
      continue;
    }
    if (node.tag === "iframe") {
      const embed = safeEmbed(at.src);
      if (!embed) continue; // only YouTube/Vimeo embeds survive
      const w = num("width"), h = num("height");
      out += `<iframe src="${escapeAttr(embed)}" title="${escapeAttr(at.title || "Embedded video")}"` +
        ` sandbox="allow-scripts allow-same-origin allow-presentation" allowfullscreen loading="lazy"` +
        (w ? ` width="${w}"` : "") + (h ? ` height="${h}"` : "") + "></iframe>";
      continue;
    }
    const inner = serialize(node.children);
    // Drop empty blocks/inline wrappers (editor leaves <p><br></p> etc),
    // but keep media/table/accordion containers.
    if (!inner.replace(/<br>/g, "").trim() &&
        !/<(img|video|audio|iframe|table|hr|source|td|th)/.test(inner) && node.tag !== "table" &&
        node.tag !== "a" &&
        !((node.tag === "video" || node.tag === "audio") && safeSrc(at.src, false))) continue;
    if (node.tag === "a") {
      const href = at.href ? safeHref(at.href) : null;
      // No id/name: author-chosen ids enable DOM clobbering of
      // page globals/elements the wiring looks up by id.
      const anchorAttrs = "";
      if (!href) { out += anchorAttrs ? `<a${anchorAttrs}>${inner}</a>` : inner; continue; }
      const title = at.title ? ` title="${escapeAttr(at.title)}"` : "";
      const external = /^https?:/i.test(href);
      out += `<a href="${escapeAttr(href)}"${title}${anchorAttrs} rel="noopener noreferrer"` +
        `${external ? ' target="_blank"' : ""}>${inner}</a>`;
      continue;
    }
    let extra = styleAttr + dirAttr;
    if (node.tag === "abbr" && at.title) extra += ` title="${escapeAttr(at.title)}"`;
    if (node.tag === "time" && /^[0-9T:+-]+$/.test(at.datetime || ""))
      extra += ` datetime="${at.datetime}"`;
    if ((node.tag === "code" || node.tag === "pre") && /^language-[a-z0-9-]+$/i.test(at.class || ""))
      extra += ` class="${at.class.toLowerCase()}"`;
    if (node.tag === "figure" && at.class === "image") extra += ' class="image"';
    if (node.tag === "ol") {
      if (/^\d+$/.test(at.start || "")) extra += ` start="${at.start}"`;
      if (/^(1|a|A|i|I)$/.test(at.type || "")) extra += ` type="${at.type}"`;
    }
    if (node.tag === "li" && /^\d+$/.test(at.value || "")) extra += ` value="${at.value}"`;
    if (node.tag === "table") for (const a of ["border", "cellpadding", "cellspacing"]) {
      const v = num(a, 20); if (v !== null) extra += ` ${a}="${v}"`;
    }
    if (node.tag === "th" || node.tag === "td") {
      for (const a of ["colspan", "rowspan"]) { const v = num(a, 100); if (v) extra += ` ${a}="${v}"`; }
      const w = num("width"); if (w) extra += ` width="${w}"`;
      if (node.tag === "th" && /^(row|col|rowgroup|colgroup)$/.test(at.scope || ""))
        extra += ` scope="${at.scope}"`;
    }
    if (node.tag === "details" && at.open !== undefined) extra += " open";
    if (node.tag === "video" || node.tag === "audio") {
      const src = safeSrc(at.src, false);
      if (src) extra += ` src="${escapeAttr(src)}"`;
      extra += " controls";
      if (node.tag === "video") {
        const poster = safeSrc(at.poster, false);
        if (poster) extra += ` poster="${escapeAttr(poster)}"`;
        for (const a of ["width", "height"]) { const v = num(a); if (v) extra += ` ${a}="${v}"`; }
      }
    }
    out += `<${node.tag}${extra}>${inner}</${node.tag}>`;
  }
  if (topLevel) flushStray();
  return out;
}

/* Only recognized HTML tags make input "markup"; plain text that
   merely contains angle brackets ("Second <para> & more") stays text
   and is escaped. Anything dangerous (script, iframe, img…) is in
   the list, so payloads always take the sanitizing path. */
const TAG_LIKE = new RegExp(
  "</?(?:" + [...ALLOWED, ...Object.keys(ALIASES), ...DROP_WITH_CONTENT,
    "html", "body", "span", "font", "img", "table", "thead", "tbody",
    "tr", "td", "th", "hr", "small", "sub", "sup", "mark", "abbr",
    "cite", "q", "figure", "figcaption", "picture", "details", "summary",
  ].join("|") + ")(?:\\s[^>]*)?/?>", "i");

/** Plain-text body (seeded posts) → escaped paragraph HTML. */
export function plainTextToBlogHtml(text: string): string {
  return String(text || "")
    .split(/\n\s*\n/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) =>
      `<p>${escapeText(para)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * Sanitize a blog body for storage. Markup input is allowlist-filtered;
 * plain text is converted to paragraph HTML. Returns "" when nothing
 * but stripped/empty markup remains (callers treat that as missing).
 */
export function sanitizeBlogHtml(input: string): string {
  const raw = String(input ?? "");
  if (!raw.trim()) return "";
  if (!TAG_LIKE.test(raw)) return plainTextToBlogHtml(raw);
  return serialize(parseHtml(raw), true).trim();
}

/** Visible text of a (sanitized or plain) blog body, for excerpts. */
export function blogHtmlToText(input: string): string {
  const raw = String(input ?? "");
  if (!TAG_LIKE.test(raw)) return raw.replace(/\*\*([^*]+)\*\*/g, "$1").trim();
  const walk = (nodes: Node[]): string => nodes.map((n) => {
    if (n.kind === "text") return n.text;
    if (n.tag === "br") return "\n";
    const inner = walk(n.children);
    return BLOCKS.has(n.tag) ? `\n${inner}\n` : inner;
  }).join("");
  return walk(parseHtml(raw)).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}
