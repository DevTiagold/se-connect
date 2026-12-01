import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const output = "artifacts/visual";

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
}

async function capture(page: Page, filename: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: `${output}/${filename}.png`, fullPage: true, animations: "disabled", caret: "initial" });
}

for (const width of [320, 375, 768, 1024, 1440, 1920]) {
  test(`verifica o layout das três telas de desenvolvimento em ${width} px`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Conecte-se de qualquer lugar." })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    if (width === 375 || width === 1440) await capture(page, `home-${width}`);

    await page.goto("/preview/pre-entry");
    await expect(page.getByRole("heading", { name: "Você foi convidado!" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    if (width === 1440) await capture(page, "pre-entry-1440");

    await page.goto("/preview/meeting");
    await expect(page.getByRole("heading", { name: "Sala de reunião" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const stage = await page.getByRole("region", { name: "Tela compartilhada" }).boundingBox();
    const chat = await page.getByRole("complementary", { name: "Chat da reunião" }).boundingBox();
    expect(stage).not.toBeNull();
    expect(chat).not.toBeNull();
    if (stage && chat) {
      if (width >= 1024) {
        expect(chat.x).toBeGreaterThanOrEqual(stage.x + stage.width);
        expect(chat.y).toBeCloseTo(stage.y);
      } else {
        expect(chat.y).toBeGreaterThanOrEqual(stage.y + stage.height);
      }
    }

    if (width === 375 || width === 1440) await capture(page, `meeting-${width}`);
    expect(errors).toEqual([]);
  });
}
