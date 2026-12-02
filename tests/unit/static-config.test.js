import { describe, expect, it } from "vitest";
import { renderConfigJs } from "../../worker/src/lib/static-config.js";

describe("renderConfigJs", () => {
  it("строит same-origin API_BASE из origin", () => {
    const source = renderConfigJs({
      origin: "https://lunula.alphastatex.workers.dev",
      turnstileSiteKey: "0x4AAAAAAGbxp3ww8kwRDY5y",
    });
    expect(source).toContain(
      'export const API_BASE = "https://lunula.alphastatex.workers.dev/api";',
    );
    expect(source).toContain(
      'export const TURNSTILE_SITE_KEY = "0x4AAAAAAGbxp3ww8kwRDY5y";',
    );
  });

  it("без site key отдаёт пустую строку", () => {
    const source = renderConfigJs({ origin: "https://lunula.alphastatex.workers.dev" });
    expect(source).toContain('export const TURNSTILE_SITE_KEY = "";');
  });

  it("на localhost site key не отдаётся", () => {
    const source = renderConfigJs({
      origin: "http://127.0.0.1:8787",
      turnstileSiteKey: "0x4AAAAAAGbxp3ww8kwRDY5y",
    });
    expect(source).toContain('export const API_BASE = "http://127.0.0.1:8787/api";');
    expect(source).toContain('export const TURNSTILE_SITE_KEY = "";');
  });
});
