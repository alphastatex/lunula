import { describe, expect, it } from "vitest";
import {
  staticCacheControl,
  staticCandidates,
  staticContentType,
} from "../../worker/src/lib/static-assets.js";

describe("KV-статика", () => {
  it("резолвит корень и extensionless-страницы", () => {
    expect(staticCandidates("/")).toEqual(["index.html"]);
    expect(staticCandidates("/admin")).toEqual(["admin.html"]);
    expect(staticCandidates("/miniapp")).toEqual(["miniapp.html"]);
    expect(staticCandidates("/css/base.css")).toEqual(["css/base.css"]);
  });

  it("отклоняет traversal и пустые сегменты", () => {
    expect(staticCandidates("/../secret")).toEqual([]);
    expect(staticCandidates("/css//base.css")).toEqual([]);
    expect(staticCandidates("/a/%2e%2e/b")).toEqual([]);
  });

  it("выдаёт content-type и cache-control", () => {
    expect(staticContentType("css/base.css")).toBe(
      "text/css; charset=utf-8",
    );
    expect(staticContentType("fonts/lora.woff2")).toBe("font/woff2");
    expect(staticContentType("unknown.bin")).toBe("application/octet-stream");
    expect(staticCacheControl("admin.html")).toContain("max-age=60");
    expect(staticCacheControl("css/base.css")).toContain("max-age=3600");
  });
});
