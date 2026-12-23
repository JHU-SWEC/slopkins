import assert from "node:assert/strict";
import { test } from "node:test";
import { stripJpegMetadata } from "../src/ranking/jpeg.ts";

const segment = (type: number, body: string) => {
  const bytes = Buffer.from(body, "latin1");
  return Buffer.concat([Buffer.from([0xff, type, (bytes.length + 2) >> 8, (bytes.length + 2) & 255]), bytes]);
};
const START = Buffer.from([0xff, 0xd8]);
const PICTURE = Buffer.concat([segment(0xda, "scan"), Buffer.from([1, 2, 0xff, 0x00, 0xff, 0xe1, 3, 0xff, 0xd9])]);

test("a photo loses its location and keeps its color profile and picture", () => {
  const photo = Buffer.concat([
    START, segment(0xe0, "JFIF"), segment(0xe1, "Exif\0\0GPS 39.33,-76.62"), segment(0xe1, "http://ns.adobe.com/xap/1.0/ gps"),
    segment(0xe2, "ICC_PROFILE"), segment(0xed, "Photoshop 3.0"), segment(0xfe, "a comment"), segment(0xdb, "tables"), PICTURE,
  ]);
  const stripped = Buffer.from(stripJpegMetadata(photo));
  assert.deepEqual(stripped, Buffer.concat([START, segment(0xe0, "JFIF"), segment(0xe2, "ICC_PROFILE"), segment(0xdb, "tables"), PICTURE]));
});

test("anything that isn't a whole JPEG is refused, not uploaded as it is", () => {
  assert.throws(() => stripJpegMetadata(Buffer.from("not a photo")));
  assert.throws(() => stripJpegMetadata(Buffer.concat([START, segment(0xe1, "Exif").subarray(0, 6)])));
});
