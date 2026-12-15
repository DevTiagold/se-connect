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

    const controls = page.getByRole("group", { name: "Controles da reunião" });
    const actions = controls.getByRole("button");
    await expect(actions).toHaveCount(6);
    const bounds = (await controls.boundingBox())!;
    expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2, 0);
    expect(bounds.y + bounds.height).toBeLessThan(page.viewportSize()!.height);
    for (const action of await actions.all()) {
      const box = (await action.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await capture(page, `meeting-${width}`);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const afterScroll = (await controls.boundingBox())!;
    expect(afterScroll.y).toBeCloseTo(bounds.y);
    if (width < 768) expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const toggle = controls.getByRole("button", { name: /^(Ocultar|Abrir) painel de chat/ });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("complementary", { name: "Chat da reunião" })).toBeHidden();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    expect((await controls.boundingBox())!.y).toBeCloseTo(bounds.y);
    expect(await toggle.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    })).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("recoloca os controles acima da área ocupada por um teclado emulado", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 680 });
  await page.goto("/preview/meeting");
  const controls = page.getByRole("group", { name: "Controles da reunião" });
  const toggle = controls.getByRole("button", { name: /^(Ocultar|Abrir) painel de chat/ });
  await expect(toggle).toBeVisible();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, { height: { value: 400 }, offsetTop: { value: 0 }, scale: { value: 1 } });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect.poll(async () => {
    const box = (await controls.boundingBox())!;
    return box.y + box.height;
  }).toBeLessThan(400);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expectNoHorizontalOverflow(page);
});
