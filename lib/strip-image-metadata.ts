/**
 * Strip location/camera metadata (EXIF GPS, XMP, PNG text chunks)
 * from member-uploaded images before they are stored and served
 * publicly (security audit 2026-12-22). This is a container-level
 * strip, not a re-encode: pixel data is untouched, so image quality
 * and animation are preserved. Unknown/malformed containers are
 * returned unchanged (upload signature checks run before this).
 */
export function stripImageMetadata(buf: Buffer, ext: string): Buffer {
  try {
    if (ext === "jpg" || ext === "jpeg") return stripJpeg(buf);
    if (ext === "png") return stripPng(buf);
    if (ext === "webp") return stripWebp(buf);
  } catch {
    return buf;
  }
  return buf;
}

function stripJpeg(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // malformed: leave as-is
    const marker = buf[i + 1];
    if (marker === 0xda) { // SOS: rest is scan data
      parts.push(buf.subarray(i));
      return Buffer.concat(parts);
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    // Drop APP1 (EXIF/XMP), APP2 (ICC/MPF), APP13 (IPTC), APP15 and
    // COM comments. Keep APP0 (JFIF) and APP14 (Adobe colour) so
    // decoding/colour rendering is unchanged.
    const drop =
      marker === 0xe1 || marker === 0xe2 || marker === 0xed ||
      marker === 0xef || marker === 0xfe;
    if (!drop) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return Buffer.concat(parts);
}

const PNG_DROP = new Set(["tEXt", "iTXt", "zTXt", "eXIf", "tIME"]);

function stripPng(buf: Buffer): Buffer {
  if (buf.length < 8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.subarray(i + 4, i + 8).toString("ascii");
    const end = i + 12 + len;
    if (end > buf.length) return buf;
    if (!PNG_DROP.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return Buffer.concat(parts);
}

function stripWebp(buf: Buffer): Buffer {
  if (buf.length < 12 ||
      buf.subarray(0, 4).toString("ascii") !== "RIFF" ||
      buf.subarray(8, 12).toString("ascii") !== "WEBP") return buf;
  const parts: Buffer[] = [buf.subarray(0, 12)];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.subarray(i, i + 4).toString("ascii");
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len % 2);
    if (end > buf.length) return buf;
    if (type !== "EXIF" && type !== "XMP ") parts.push(buf.subarray(i, end));
    i = end;
  }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}
