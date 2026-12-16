import { readFile, realpath } from "fs/promises";
import path from "path";

/**
 * Serves the uploaded site logo from public/uploads/logo/ (runtime uploads
 * are not reliably served from public/ after `next build` — same pattern
 * as app/uploads/blog/[file]/route.ts). SVG gets a restrictive CSP +
 * sandbox so even a crafted file cannot run script when opened directly.
 */
const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
};

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file) || file.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  const type = MIME[ext];
  if (!type) return new Response("Not found", { status: 404 });
  try {
    const dir = path.join(process.cwd(), "public", "uploads", "logo");
    const [realDir, realFile] = await Promise.all([realpath(dir), realpath(path.join(dir, file))]);
    if (!realFile.startsWith(realDir + path.sep)) return new Response("Not found", { status: 404 });
    const data = await readFile(realFile);
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Content-Length": String(data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    };
    if (ext === "svg") {
      headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
    }
    return new Response(new Uint8Array(data), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
