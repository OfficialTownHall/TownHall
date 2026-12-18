import { readFile, realpath } from "fs/promises";
import path from "path";

/**
 * Serves featured images uploaded at runtime from public/uploads/blog/.
 * (Files added to public/ after `next build` are not reliably served by
 * the production static handler, so uploads go through this route.)
 */
const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
};

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  // Unique generated names only — no path separators or traversal.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file) || file.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  const type = MIME[ext];
  if (!type) return new Response("Not found", { status: 404 });
  try {
    const dir = path.join(process.cwd(), "public", "uploads", "blog");
    const [realDir, realFile] = await Promise.all([realpath(dir), realpath(path.join(dir, file))]);
    if (!realFile.startsWith(realDir + path.sep)) return new Response("Not found", { status: 404 });
    const data = await readFile(realFile);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
