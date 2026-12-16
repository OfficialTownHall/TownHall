/** Blog HTML sanitizer tests. Run: npm run test:sanitize-html */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeBlogHtml, blogHtmlToText, safeHref } from "../lib/sanitize-html";

test("keeps editor formatting, normalizes b/i/div", () => {
  assert.equal(
    sanitizeBlogHtml(
      "<h1>Head</h1><div>Some <b>bold</b>, <i>italic</i>, <u>under</u></div>" +
      "<ul><li>One</li><li>Two</li></ul><blockquote><p>Quote</p></blockquote>"),
    "<h1>Head</h1><p>Some <strong>bold</strong>, <em>italic</em>, <u>under</u></p>" +
    "<ul><li>One</li><li>Two</li></ul><blockquote><p>Quote</p></blockquote>");
});

test("strips script/style/iframe/svg/form with their content", () => {
  assert.equal(
    sanitizeBlogHtml(
      '<p>Hi</p><script>alert(1)</script><style>p{color:red}</style>' +
      '<iframe src="https://evil.example"></iframe>' +
      '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>' +
      '<form action="https://evil.example"><input value="x"></form><p>Bye</p>'),
    "<p>Hi</p><p>Bye</p>");
  assert.equal(sanitizeBlogHtml("<script>alert(1)</script>"), "");
  assert.equal(sanitizeBlogHtml("<p><br></p>"), "");
  assert.equal(sanitizeBlogHtml("   "), "");
});

test("strips handlers/unsafe styles, keeps filtered presentation style", () => {
  assert.equal(
    sanitizeBlogHtml(
      '<p onclick="alert(1)" style="color: red; background: url(javascript:alert(1)); position: fixed" class="x" id="y">Text</p>' +
      '<img src="https://example.com/a.png" alt="A" onerror="alert(1)">' +
      '<img src="javascript:alert(1)" alt="bad">' +
      '<strong onmouseover="alert(1)">B</strong>'),
    '<p style="color: red">Text</p>' +
    '<p><img src="https://example.com/a.png" alt="A" loading="lazy"><strong>B</strong></p>');
});

test("keeps tables, figures, accordions, anchors, safe embeds only", () => {
  const out = sanitizeBlogHtml(
    '<table><thead><tr><th scope="col" colspan="2">H</th></tr></thead>' +
    '<tbody><tr><td style="text-align: center">1</td><td>2</td></tr></tbody></table>' +
    '<figure class="image"><img src="/a.png" alt="A"><figcaption>Cap</figcaption></figure>' +
    '<details open><summary>More</summary><p>Body</p></details>' +
    '<p><a id="sec-1"></a><a href="#sec-1">jump</a></p>' +
    '<iframe src="https://www.youtube.com/embed/abc123XYZ_0" width="560" height="315"></iframe>' +
    '<iframe src="https://evil.example/embed/x"></iframe>' +
    '<video src="https://example.com/v.mp4" controls></video><hr class="pagebreak">');
  assert.match(out, /<th colspan="2" scope="col">H<\/th>/);
  assert.match(out, /<td style="text-align: center">1<\/td>/);
  assert.match(out, /<figure class="image"><img src="\/a\.png"/);
  assert.match(out, /<details open><summary>More<\/summary>/);
  assert.match(out, /youtube-nocookie\.com\/embed\/abc123XYZ_0/);
  assert.match(out, /sandbox="allow-scripts/);
  assert.doesNotMatch(out, /evil\.example/);
  assert.match(out, /<video src="https:\/\/example\.com\/v\.mp4" controls><\/video>/);
  assert.match(out, /<hr class="pagebreak">/);
});

test("rejects javascript:/data:/vbscript: links, keeps the text", () => {
  for (const href of [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)",
    "java\tscript:alert(1)", "java\nscript:alert(1)",
    "&#106;avascript:alert(1)", "&#x6A;avascript:alert(1)",
    "&Tab;javascript:alert(1)", "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)", "file:///etc/passwd",
  ]) {
    assert.equal(
      sanitizeBlogHtml(`<p><a href="${href}">click</a></p>`),
      "<p>click</p>", href);
  }
});

test("keeps safe links and hardens external ones", () => {
  assert.equal(
    sanitizeBlogHtml('<p><a href="https://example.com/a?b=1&amp;c=2" title="T">x</a></p>'),
    '<p><a href="https://example.com/a?b=1&amp;c=2" title="T" ' +
    'rel="noopener noreferrer" target="_blank">x</a></p>');
  assert.equal(
    sanitizeBlogHtml('<p><a href="/blog.html">x</a> <a href="mailto:a@b.co">m</a> ' +
      '<a href="#frag">f</a></p>'),
    '<p><a href="/blog.html" rel="noopener noreferrer">x</a> ' +
    '<a href="mailto:a@b.co" rel="noopener noreferrer">m</a> ' +
    '<a href="#frag" rel="noopener noreferrer">f</a></p>');
  assert.equal(safeHref("//example.com/x"), "https://example.com/x");
  assert.equal(safeHref(""), null);
});

test("unwraps unknown tags, escapes text, survives malformed markup", () => {
  assert.equal(
    sanitizeBlogHtml('<span style="x">a &lt; b &amp; c</span><marquee>hi</marquee>'),
    "<p><span>a &lt; b &amp; c</span>hi</p>");
  assert.equal(sanitizeBlogHtml("<p>one<p>two"), "<p>one</p><p>two</p>");
  assert.equal(sanitizeBlogHtml("<ul><li>a<li>b</ul>"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(sanitizeBlogHtml("a < b and 3 <5"), "<p>a &lt; b and 3 &lt;5</p>");
  assert.equal(
    sanitizeBlogHtml("<p>ok</p><!-- comment --><p>also</p>"),
    "<p>ok</p><p>also</p>");
  assert.equal(
    sanitizeBlogHtml('<p title="&quot; onmouseover=&quot;alert(1)">x</p>'),
    "<p>x</p>");
});

test("plain-text seeded bodies become escaped paragraphs", () => {
  assert.equal(
    sanitizeBlogHtml("First para with **bold**.\n\nSecond <para> & more.\nline two"),
    "<p>First para with <strong>bold</strong>.</p>" +
    "<p>Second &lt;para&gt; &amp; more.<br>line two</p>");
});

test("wraps stray top-level inline runs in paragraphs", () => {
  assert.equal(
    sanitizeBlogHtml("Hello <strong>brave</strong> world<h2>Head</h2>tail"),
    "<p>Hello <strong>brave</strong> world</p><h2>Head</h2><p>tail</p>");
});

test("blogHtmlToText extracts visible text for excerpts", () => {
  assert.equal(
    blogHtmlToText("<h1>Head</h1><p>Some <strong>bold</strong> text.</p><ul><li>One</li></ul>"),
    "Head\n\nSome bold text.\n\nOne");
  assert.equal(blogHtmlToText("Plain **text** here"), "Plain text here");
});
