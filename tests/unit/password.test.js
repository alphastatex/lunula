import { describe, expect, it } from "vitest";
import {
  hashPassword,
  verifyPassword,
} from "../../worker/src/lib/password.js";

const PASSWORD = "correct-horse-battery";

describe("PBKDF2 admin password", () => {
  it("проверяет верный пароль и отклоняет неверный", async () => {
    const credential = await hashPassword(PASSWORD, { iterations: 1000 });
    expect(await verifyPassword(PASSWORD, credential)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}!`, credential)).toBe(false);
  });

  it("не хранит пароль в открытом виде и использует уникальную соль", async () => {
    const first = await hashPassword(PASSWORD, { iterations: 1000 });
    const second = await hashPassword(PASSWORD, { iterations: 1000 });
    expect(first.hash).not.toContain(PASSWORD);
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(first.iterations).toBe(1000);
  });

  it("уважает сохранённое число итераций", async () => {
    const credential = await hashPassword(PASSWORD, { iterations: 1000 });
    expect(
      await verifyPassword(PASSWORD, { ...credential, iterations: 2000 }),
    ).toBe(false);
  });

  it("не падает на пустых кредах", async () => {
    expect(await verifyPassword(PASSWORD, null)).toBe(false);
    expect(await verifyPassword(PASSWORD, {})).toBe(false);
  });
});
