import { expect, test } from "@playwright/test";

test("carrega a página inicial em português brasileiro sem erros críticos", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("requestfailed", (request) => {
    errors.push(`${request.url()} — ${request.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });

  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page).toHaveTitle("Se Connect");
  await expect(page.getByRole("banner").getByText("Se Connect")).toBeVisible();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveAccessibleName("Conecte-se de qualquer lugar.");
  await expect(page.getByText("Conecte-se. Compartilhe. Colabore.")).toBeVisible();
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /\/icon\.svg/);
  expect(errors).toEqual([]);
});

test("valida os formulários pelo teclado e mantém a navegação na página inicial", async ({ page }) => {
  await page.goto("/");

  const name = page.getByRole("textbox", { name: "Seu nome" });
  const create = page.getByRole("button", { name: "Criar reunião" });
  const invite = page.getByRole("textbox", { name: "Link ou código de reunião" });
  const join = page.getByRole("button", { name: "Participar de uma reunião" });

  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(create).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Informe seu nome para continuar.");

  await name.fill("  Maria   da Silva  ");
  await page.keyboard.press("Tab");
  await expect(create).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(name).toHaveValue("Maria da Silva");
  await expect(page.getByRole("status")).toHaveText(/reuniões ainda estão em desenvolvimento/);

  await page.keyboard.press("Tab");
  await expect(invite).toBeFocused();
  await invite.fill("link errado");
  await page.keyboard.press("Enter");
  await expect(invite).toBeFocused();
  await expect(invite).toHaveAccessibleDescription(/Use um link de convite válido/);

  await invite.fill(" ABC-123 ");
  await page.keyboard.press("Tab");
  await expect(join).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(invite).toHaveValue("ABC-123");
  await expect(page.getByRole("status")).toHaveText(/reuniões ainda estão em desenvolvimento/);
  await expect(page).toHaveURL("/");
});

for (const width of [320, 375, 768, 1024, 1440, 1920]) {
  test(`mantém os controles acessíveis sem rolagem horizontal em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Conecte-se de qualquer lugar." })).toBeVisible();
    await expect(page.getByText(/Reuniões simples, rápidas e sem complicações/)).toBeInViewport();
    const join = page.getByRole("button", { name: "Participar de uma reunião" });
    await join.scrollIntoViewIfNeeded();
    await expect(join).toBeInViewport();
    const hasHorizontalOverflow = await page.evaluate(() => {
      const root = document.documentElement;
      return root.scrollWidth > root.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
  });
}

test("não disponibiliza as rotas de preview no build de produção", async ({ page }) => {
  for (const route of ["/preview/pre-entry", "/preview/meeting"]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(404);
  }
});
