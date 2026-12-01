import { expect, test } from "@playwright/test";

test("лендинг открывается и показывает hero и прайс", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Тихий ритуал",
  );
  await expect(page.getByRole("heading", { name: "Услуги студии" })).toBeVisible();
  await expect(page.getByText("Классический маникюр")).toBeVisible();
});

test("Mini App открывается на шаге услуги", async ({ page }) => {
  await page.goto("/miniapp.html");
  await expect(
    page.getByRole("heading", { name: "Что делаем?" }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Шаги записи" })).toBeVisible();
});
