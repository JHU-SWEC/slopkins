import { PaginationError } from "./pagination";

const MAX_CURSOR_LENGTH = 1024;

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const isTimestamp = (value: string) =>
  /^\d{4}-\d{2}-\d{2}[T ](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?(Z|[+-]\d{2}(:\d{2})?)$/.test(value) &&
  isCalendarDate(value.slice(0, 10)) &&
  Number.isFinite(Date.parse(value.replace(/([+-]\d{2})$/, "$1:00")));

export const isBigintId = (value: string) =>
  /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= "9223372036854775807");

export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// base64url of UTF-8 text, the same as Buffer's, which phones don't have.
function toBase64Url(text: string) {
  const bytes = Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("");
  return btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(token: string) {
  const bytes = atob(token.replaceAll("-", "+").replaceAll("_", "/"));
  return new TextDecoder().decode(Uint8Array.from(bytes, (char) => char.charCodeAt(0)));
}

export function encodeCursor(scope: string, parts: string[]) {
  return toBase64Url(JSON.stringify([1, scope, ...parts]));
}

export function decodeCursor(token: string | null, scope: string, checks: ((part: string) => boolean)[]) {
  if (!token || token.length > MAX_CURSOR_LENGTH || !/^[\w-]+$/.test(token)) {
    throw new PaginationError(400, "Invalid page cursor.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(token));
  } catch {
    throw new PaginationError(400, "Invalid page cursor.");
  }
  if (!Array.isArray(parsed) || parsed.length !== checks.length + 2 || parsed[0] !== 1 ||
      parsed[1] !== scope || checks.some((check, index) => {
        const part: unknown = parsed[index + 2];
        return typeof part !== "string" || !check(part);
      })) {
    throw new PaginationError(400, "Invalid page cursor.");
  }
  return parsed.slice(2) as string[];
}
