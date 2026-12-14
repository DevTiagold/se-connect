import { expect, test as base, type Page, type WebSocketRoute } from "@playwright/test";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitRooms } from "../../src/server/livekit/rooms";

export const meetingTest = base.extend<{ meetingPages: { newPage: () => Promise<Page>; rooms: Set<string> } }>({
  meetingPages: async ({ browser, baseURL }, provide) => {
    const rooms = new Set<string>();
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    try {
      await provide({
        rooms,
        async newPage() {
          const context = await browser.newContext({ baseURL });
          contexts.push(context);
          return context.newPage();
        },
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      if (rooms.size) {
        const admin = liveKitRooms(readLiveKitConfig());
        for (const room of rooms) if (await admin.find(room)) await admin.remove(room);
      }
    }
  },
});

export const connection = (page: Page) => page.getByRole("status", { name: "Estado da conexão" });
export const participants = (page: Page) => page.getByRole("list", { name: "Participantes conectados" }).getByRole("listitem");

export async function connected(page: Page) {
  await expect(connection(page)).toHaveText("Conectado", { timeout: 20_000 });
}

// Intercept signaling only. Media continues to use actual peer connections and the LiveKit container.
export async function controlSignaling(page: Page) {
  const { browserUrl } = readLiveKitConfig();
  let active: WebSocketRoute | undefined;
  let pause: ReturnType<typeof Promise.withResolvers<void>> | undefined;
  let reject = false;
  await page.routeWebSocket((url) => url.origin === browserUrl && /\/rtc(?:\/|$)/.test(url.pathname), async (socket) => {
    await pause?.promise;
    if (reject) {
      await socket.close({ code: 1011, reason: "Sinalização indisponível no teste" });
      return;
    }
    socket.connectToServer();
    active = socket;
  });
  return {
    async interrupt(mode: "pause" | "reject" = "pause") {
      if (!active) throw new Error("Conexão de sinalização de teste ainda indisponível");
      if (mode === "pause") pause = Promise.withResolvers<void>();
      reject = mode === "reject";
      await active.close({ code: 1011, reason: "Interrupção de teste" });
    },
    restore() {
      reject = false;
      pause?.resolve();
      pause = undefined;
    },
  };
}

export async function create(page: Page, rooms: Set<string>, name: string) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  const response = page.waitForResponse((entry) => new URL(entry.url()).pathname === "/api/rooms");
  await page.getByRole("button", { name: "Criar reunião" }).click();
  expect((await response).status()).toBe(201);
  await expect(page).toHaveURL(/\/sala\/[a-f0-9]{32}$/);
  const roomId = new URL(page.url()).pathname.split("/").at(-1)!;
  rooms.add(roomId);
  await connected(page);
  return roomId;
}

export async function invite(page: Page) {
  await page.getByRole("button", { name: "Copiar convite" }).click();
  const link = await page.getByRole("textbox", { name: "Link de convite" }).inputValue();
  expect(link).toBe(page.url());
  return link;
}

export async function join(page: Page, link: string, name: string, enableMicrophone = false) {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Você foi convidado!" })).toBeVisible();
  const microphone = page.getByRole("checkbox", { name: "Ativar microfone ao entrar" });
  await expect(microphone).not.toBeChecked();
  if (enableMicrophone) await microphone.check();
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  await page.getByRole("button", { name: "Participar agora" }).click();
  await connected(page);
}
