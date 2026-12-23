/**
 * Screening for uploaded SVG logos/images. SVGs render via <img>
 * (script never runs there) but are same-origin files if opened
 * directly, so anything executable or external is rejected, not
 * scrubbed. Checks run on an entity-decoded copy so &#106;avascript:
 * or &#104;ttps:// cannot disguise a scheme/host from the regexes
 * while the XML parser decodes it back.
 */
export function checkSvg(buf: Buffer): boolean {
  const raw = buf.toString("utf8");
  if (!/<svg[\s>]/i.test(raw.slice(0, 4096))) return false;
  const text = raw
    .replace(/&#x([0-9a-fA-F]+);?/g, (_m, h) => {
      const n = parseInt(h, 16);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&#(\d+);?/g, (_m, d) => {
      const n = parseInt(d, 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&colon;/gi, ":").replace(/&sol;/gi, "/")
    .replace(/&tab;/gi, "\t").replace(/&newline;/gi, "\n");
  if (/<\s*(?:[A-Za-z_][\w.-]*:)?(script|style|foreignObject|iframe|object|embed|form|a[\s>]|animate|set|handler|listener)/i.test(text)) return false;
  if (/\son\w+\s*=/i.test(text)) return false;
  if (/(javascript|vbscript|data)\s*:/i.test(text)) return false;
  if (/@import|url\s*\(/i.test(text)) return false;
  if (/<!ENTITY|<!DOCTYPE|<!\[CDATA|<!ATTLIST|<!ELEMENT/i.test(text)) return false;
  if (/<\?xml-stylesheet/i.test(text)) return false;
  // href/src (image/use/feImage/…): fragment references only.
  for (const m of text.matchAll(/(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const v = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (v && !v.startsWith("#")) return false;
  }
  return true;
}
