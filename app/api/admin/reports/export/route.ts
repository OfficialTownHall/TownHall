import { handle, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { reportAggregates } from "@/lib/reports";

function csvCell(v: unknown): string {
  let s = String(v ?? "");
  // Spreadsheet formula injection: neutralise =, +, -, @, |, % even
  // after leading whitespace/control chars (Excel trims them), and
  // quote cells containing CR as well as LF/comma/quote.
  if (/^[\s\u0000-\u001f]*[=+\-@|%]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Minimal multi-page PDF (Helvetica, plain text lines) — no dependency. */
function textPdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) =>
    s.replace(/[^\x20-\x7e]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const perPage = 46;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const boldId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pageIds: number[] = [];
  pages.forEach((pageLines, pi) => {
    let stream = `BT /F2 16 Tf 48 756 Td (${esc(title)}) Tj ET\n`;
    stream += `BT /F1 9 Tf 48 736 Td (Page ${pi + 1} of ${pages.length}) Tj ET\n`;
    let y = 712;
    for (const line of pageLines) {
      const bold = line.startsWith("## ");
      const text = bold ? line.slice(3) : line;
      stream += `BT /${bold ? "F2" : "F1"} ${bold ? 12 : 10} Tf 48 ${y} Td (${esc(text.slice(0, 110))}) Tj ET\n`;
      y -= bold ? 20 : 14;
    }
    const contentId = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
    pageIds.push(add(
      `<< /Type /Page /Parent PAGES_ID 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    ));
  });
  const pagesId = add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body.replace(/PAGES_ID/g, String(pagesId))}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

export const GET = handle(async (req: Request) => {
  const me = await requireAdmin(req, "view_reports").catch((e) => { throw e instanceof ApiError ? e : new ApiError(500, "Export failed"); });
  const format = new URL(req.url).searchParams.get("format")?.toLowerCase();
  const r = await reportAggregates();
  await audit(me.id, "admin.reports.export", "reports", { format: format === "pdf" ? "pdf" : "csv" }, req);
  if (format === "pdf") {
    const lines: string[] = [`Generated ${new Date().toISOString().slice(0, 10)}`, "", "## Totals"];
    for (const [k, v] of Object.entries(r.totals)) lines.push(`${k}: ${v}`);
    lines.push("", "## Petitions by status");
    for (const [k, v] of Object.entries(r.petitionsByStatus)) lines.push(`${k}: ${v}`);
    lines.push("", "## Projects by status");
    for (const [k, v] of Object.entries(r.projectsByStatus)) lines.push(`${k}: ${v}`);
    lines.push("", "## Members by role");
    for (const [k, v] of Object.entries(r.membersByRole)) lines.push(`${k}: ${v}`);
    lines.push("", "## Votes by category");
    for (const c of r.votesByCategory)
      lines.push(`${c.category}: ${c.petitions} petitions, ${c.yes} yes, ${c.no} no, ${c.total} total`);
    lines.push("", "## Top petitions");
    for (const p of r.topPetitions)
      lines.push(`#${p.id} ${p.title} [${p.status}] ${p.category} by ${p.author}: ${p.yes} yes, ${p.no} no`);
    return new Response(new Uint8Array(textPdf("TownHall Report", lines)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="townhall-report.pdf"',
        "Cache-Control": "no-store",
      },
    });
  }
  const lines: string[] = ["section,metric,value"];
  for (const [k, v] of Object.entries(r.totals)) lines.push(`totals,${csvCell(k)},${v}`);
  for (const [k, v] of Object.entries(r.petitionsByStatus)) lines.push(`petitions_by_status,${csvCell(k)},${v}`);
  for (const [k, v] of Object.entries(r.projectsByStatus)) lines.push(`projects_by_status,${csvCell(k)},${v}`);
  for (const [k, v] of Object.entries(r.membersByRole)) lines.push(`members_by_role,${csvCell(k)},${v}`);
  lines.push("", "category,petitions,yes,no,total");
  for (const c of r.votesByCategory) {
    lines.push([csvCell(c.category), c.petitions, c.yes, c.no, c.total].join(","));
  }
  lines.push("", "petition_id,title,status,category,author,yes,no,total");
  for (const p of r.topPetitions) {
    lines.push([p.id, csvCell(p.title), p.status, csvCell(p.category), csvCell(p.author), p.yes, p.no, p.total].join(","));
  }
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="townhall-report.csv"',
      "Cache-Control": "no-store",
    },
  });
});
