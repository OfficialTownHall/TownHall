import { readFile, realpath } from "fs/promises";
import path from "path";

/** Serves Complete Profile uploads (cover/gallery/video) from
 *  public/uploads/profile/ — same pattern as uploads/avatar. */
const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  gif: "image/gif", webp: "image/webp", avif: "image/avif",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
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
    const dir = path.join(process.cwd(), "public", "uploads", "profile");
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
