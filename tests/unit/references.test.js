import { describe, expect, it } from "vitest";
import {
  MAX_REFERENCE_BYTES,
  REFERENCE_LIMIT,
  detectImageType,
  referenceExtension,
} from "../../worker/src/lib/references.js";

function ascii(text) {
  return new TextEncoder().encode(text);
}

function concat(...chunks) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

describe("detectImageType", () => {
  it("распознаёт JPEG по magic bytes", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectImageType(bytes)).toBe("image/jpeg");
  });

  it("распознаёт PNG по сигнатуре", () => {
    const bytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    expect(detectImageType(bytes)).toBe("image/png");
  });

  it("распознаёт WebP по RIFF/WEBP", () => {
    const bytes = concat(
      ascii("RIFF"),
      new Uint8Array([0, 0, 0, 0]),
      ascii("WEBP"),
    );
    expect(detectImageType(bytes)).toBe("image/webp");
  });

  it("отклоняет GIF, SVG, HEIC и мусор", () => {
    const gif = concat(ascii("GIF89a"), new Uint8Array(6));
    const svg = ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const heic = concat(
      new Uint8Array([0, 0, 0, 0x18]),
      ascii("ftypheic"),
      new Uint8Array(4),
    );
    expect(detectImageType(gif)).toBe(null);
    expect(detectImageType(svg)).toBe(null);
    expect(detectImageType(heic)).toBe(null);
    expect(detectImageType(new Uint8Array(4))).toBe(null);
    expect(detectImageType(null)).toBe(null);
  });
});

describe("reference limits", () => {
  it("фиксирует лимит 3 фото и 3 МБ на файл", () => {
    expect(REFERENCE_LIMIT).toBe(3);
    expect(MAX_REFERENCE_BYTES).toBe(3 * 1024 * 1024);
  });

  it("даёт расширение для R2-ключа", () => {
    expect(referenceExtension("image/jpeg")).toBe("jpg");
    expect(referenceExtension("image/png")).toBe("png");
    expect(referenceExtension("image/webp")).toBe("webp");
    expect(referenceExtension("image/heic")).toBe("bin");
  });
});
