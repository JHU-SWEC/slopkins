// Meal photos are public, so nothing about where or when they were taken may
// stay in the file.

/** Segments that can hold a location: EXIF and XMP (APP1), Photoshop/IPTC (APP13) and comments. */
const PRIVATE_SEGMENTS = new Set([0xe1, 0xed, 0xfe]);

/** A JPEG without its EXIF, XMP, IPTC or comments. Throws if it isn't a JPEG. */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Not a JPEG.");
  const keep: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  // Every segment up to the picture itself: FF, its type, then its length.
  while (bytes[at] === 0xff && at + 4 <= bytes.length) {
    const type = bytes[at + 1];
    if (type === 0xff) {
      at++; // a fill byte
      continue;
    }
    if (type === 0xda) {
      keep.push(bytes.subarray(at));
      return join(keep);
    }
    const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (end > bytes.length || end < at + 4) break;
    if (!PRIVATE_SEGMENTS.has(type)) keep.push(bytes.subarray(at, end));
    at = end;
  }
  throw new Error("Not a readable JPEG.");
}

function join(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
