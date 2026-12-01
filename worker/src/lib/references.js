// LUNULA — референсы: лимиты и определение реального типа по magic bytes.

export const REFERENCE_LIMIT = 3;
export const MAX_REFERENCE_BYTES = 3 * 1024 * 1024;
export const MAX_REFERENCE_TOTAL_BYTES = 9 * 1024 * 1024;

export const REFERENCE_CONTENT_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * @param {Uint8Array} bytes
 * @returns {"image/jpeg"|"image/png"|"image/webp"|null}
 */
export function detectImageType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  if (isPng) return "image/png";

  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isWebp) return "image/webp";

  return null;
}

/**
 * @param {"image/jpeg"|"image/png"|"image/webp"} contentType
 */
export function referenceExtension(contentType) {
  return REFERENCE_CONTENT_TYPES[contentType] || "bin";
}
