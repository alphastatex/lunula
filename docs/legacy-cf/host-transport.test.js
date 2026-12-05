import { describe, expect, it } from "vitest";
import worker from "../../worker/src/index.js";
import {
  bearerToken,
  requireSameOrigin,
} from "../../worker/src/lib/admin-guard.js";
import { corsHeaders, originAllowed } from "../../worker/src/lib/http.js";

const ENV = { ALLOWED_ORIGINS: "https://alphastatex.github.io" };
const PAGES = "https://alphastatex.github.io";
const WORKER = "https://lunula.alphastatex.workers.dev";

/** @param {string} [origin] */
function request(origin) {
  /** @type {Record<string,string>} */
  const headers = {};
  if (origin) headers.Origin = origin;
  return new Request(`${WORKER}/api/services`, { headers });
}

describe("CORS для статики на Pages", () => {
  it("отражает разрешённый Origin и разрешает credentials", () => {
    const headers = corsHeaders(request(PAGES), ENV);
    expect(headers["Access-Control-Allow-Origin"]).toBe(PAGES);
    expect(headers["Access-Control-Allow-Credentials"]).toBe("true");
    expect(headers.Vary).toBe("Origin");
  });

  it("не отдаёт CORS чужому источнику и звёздочке", () => {
    for (const origin of ["https://evil.example", ""]) {
      const headers = corsHeaders(request(origin), ENV);
      expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
      expect(headers["Access-Control-Allow-Credentials"]).toBeUndefined();
    }
  });

  it("originAllowed пустой Origin считает запрещённым", () => {
    expect(originAllowed("", ENV)).toBe(false);
    expect(originAllowed(PAGES, ENV)).toBe(true);
  });
});

describe("защита Origin для админских методов", () => {
  it("принимает разрешённый Origin Pages", () => {
    expect(() => requireSameOrigin(request(PAGES), ENV)).not.toThrow();
  });

  it("отклоняет чужой и отсутствующий Origin", () => {
    expect(() => requireSameOrigin(request("https://evil.example"), ENV)).toThrow(
      /источник/i,
    );
    expect(() => requireSameOrigin(request(), ENV)).toThrow(/источник/i);
  });
});

describe("Bearer-токен админской сессии", () => {
  it("читает токен из Authorization", () => {
    const req = new Request(WORKER, {
      headers: { Authorization: "Bearer abc.def" },
    });
    expect(bearerToken(req)).toBe("abc.def");
  });

  it("возвращает пустую строку без Bearer", () => {
    expect(bearerToken(new Request(WORKER))).toBe("");
    expect(
      bearerToken(new Request(WORKER, { headers: { Authorization: "Basic x" } })),
    ).toBe("");
  });
});

describe("роутер Worker", () => {
  it("preflight админки разрешает Authorization", async () => {
    const response = await worker.fetch(
      new Request(`${WORKER}/api/admin/login`, {
        method: "OPTIONS",
        headers: {
          Origin: PAGES,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "authorization,content-type",
        },
      }),
      ENV,
      {},
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(PAGES);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "authorization",
    );
  });

  it("уводит старые ссылки workers.dev на Pages", async () => {
    const response = await worker.fetch(
      new Request(`${WORKER}/admin`),
      { ...ENV, PUBLIC_SITE_URL: "https://alphastatex.github.io/lunula" },
      {},
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://alphastatex.github.io/lunula/admin.html",
    );
  });
});
