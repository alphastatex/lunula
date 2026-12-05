// LUNULA — appointment reference photos.
// Photos are private: uploaded by the client, read only by the admin session.
// Limits are enforced server-side; clients pre-resize for comfort.
import { createHmac, timingSafeEqual } from "node:crypto";
import { badRequest } from "./errors.js";
import { nowSeconds } from "./time.js";

export const MAX_APPOINTMENT_REFS = 3;
export const MAX_REF_BYTES = 1024 * 1024;
export const REFS_TOKEN_TTL_SEC = 3600;

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer.subarray(0, 3).equals(JPEG_SIGNATURE)) return "image/jpeg";
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function decodeRefData(data) {
  if (typeof data !== "string" || !data) {
    throw badRequest("Некорректное изображение.");
  }
  const cleaned = data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
  const bytes = Buffer.from(cleaned, "base64");
  if (!bytes.length) throw badRequest("Некорректное изображение.");
  if (bytes.length > MAX_REF_BYTES) throw badRequest("Фото больше 1 МБ.");
  const mime = detectImageMime(bytes);
  if (!mime) throw badRequest("Поддерживаются JPEG, PNG и WebP.");
  return { bytes, mime };
}

function sign(secret, payload) {
  return createHmac("sha256", String(secret)).update(payload).digest("hex");
}

export function createRefsToken(secret, appointmentId, now = nowSeconds()) {
  const exp = Number(now) + REFS_TOKEN_TTL_SEC;
  const payload = `refs:${appointmentId}.${exp}`;
  return `${exp}.${sign(secret, payload)}`;
}

export function verifyRefsToken(secret, appointmentId, token, now = nowSeconds()) {
  if (typeof token !== "string") return false;
  const [expRaw, signature] = token.split(".");
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Number(now) || !signature) return false;
  const expected = sign(secret, `refs:${appointmentId}.${exp}`);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
