import { readFile, realpath } from "fs/promises";
import path from "path";

/**
 * Serves uploaded About page images/video from public/uploads/about/
 * (runtime uploads are not reliably served from public/ after
 * `next build` — same pattern as app/uploads/login/[file]).
 * HTTP Range is supported so an uploaded About video can seek.
 */
const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file) || file.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  const type = MIME[ext];
  if (!type) return new Response("Not found", { status: 404 });
  try {
    const dir = path.join(process.cwd(), "public", "uploads", "about");
    const [realDir, realFile] = await Promise.all([
      realpath(dir), realpath(path.join(dir, file)),
    ]);
    if (!realFile.startsWith(realDir + path.sep))
      return new Response("Not found", { status: 404 });
    const data = await readFile(realFile);
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
      // Uploaded bytes are never a document: sandbox even a
      // polyglot file opened directly on this origin.
      "Content-Security-Policy": "default-src 'none'; sandbox",
    };
    const range = req.headers.get("range");
    const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
    if (m && (m[1] !== "" || m[2] !== "")) {
      const start = m[1] === ""
        ? Math.max(data.length - Number(m[2]), 0) : Number(m[1]);
      const end = m[1] === "" || m[2] === ""
        ? data.length - 1 : Math.min(Number(m[2]), data.length - 1);
      if (start > end || start >= data.length) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${data.length}` },
        });
      }
      headers["Content-Range"] = `bytes ${start}-${end}/${data.length}`;
      headers["Content-Length"] = String(end - start + 1);
      return new Response(new Uint8Array(data.subarray(start, end + 1)),
        { status: 206, headers });
    }
    headers["Content-Length"] = String(data.length);
    return new Response(new Uint8Array(data), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
