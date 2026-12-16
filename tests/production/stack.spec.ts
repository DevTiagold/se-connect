import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { get } from "node:https";
import { rootCertificates } from "node:tls";
import { connected, connection, controlSignaling, create, invite, join, participants } from "../integration/meeting-browser";

const signalURL = process.env.SE_CONNECT_TEST_SIGNAL_URL ?? "https://rtc.localhost:3443";
const microphone = (page: Page) => page.getByRole("button", { name: "Microfone", exact: true });

function checkHttps(url: URL, ca: string[] | Buffer): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    // Keep the service hostname for TLS and HTTP while connecting directly to the local ingress.
    const request = get(url, { ca, hostname: "127.0.0.1", servername: url.hostname, headers: { Host: url.host } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on("error", reject);
    request.setTimeout(5_000, () => request.destroy(new Error("Tempo limite da verificação TLS")));
  });
}

declare global {
  interface Window {
    productionTestPeers: RTCPeerConnection[];
  }
}

test("serve HTTPS e os assets do Next, exclui prévias e encaminha só a sinalização pública", async ({ page, request }) => {
  const asset = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith("/_next/static/") && r.ok());
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Criar reunião" })).toBeVisible();
  await asset;
  for (const path of ["/preview/pre-entry", "/preview/meeting", "/preview/livekit", "/preview/livekit/api"]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  // Chromium resolves the reserved .localhost suffix on both Windows and Linux.
  expect((await page.goto(signalURL + "/rtc/validate"))?.status()).toBe(401);
  expect(await page.evaluate(async () => (await fetch("/twirp/livekit.RoomService/ListRooms", { method: "POST" })).status)).toBe(404);
});

test("HTTPS da aplicação e WSS de sinalização exigem a mesma CA local", async ({ baseURL }) => {
  const caFile = process.env.NODE_EXTRA_CA_CERTS;
  expect(caFile, "Informe o certificado público da CA local em NODE_EXTRA_CA_CERTS").toBeTruthy();
  const ca = readFileSync(caFile!);
  for (const [url, status] of [[new URL("/", baseURL), 200], [new URL("/rtc/validate", signalURL), 401]] as const) {
    await expect(checkHttps(url, [...rootCertificates])).rejects.toMatchObject({ code: expect.stringMatching(/CERT|ISSUER/) });
    await expect(checkHttps(url, ca)).resolves.toBe(status);
  }
});

test("opera reuniões reais com o build de produção e áudio sintético", async ({ browser, baseURL }) => {
  const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ baseURL, permissions: ["microphone"] })));
  try {
    const [host, guest, other] = await Promise.all(contexts.map((context) => context.newPage()));
    const network = await host.context().newCDPSession(host);
    await network.send("Network.enable");
    const upgraded = new Set<string>();
    const signalRequests = new Set<string>();
    network.on("Network.webSocketCreated", ({ requestId, url }) => {
      if (new URL(url).origin === signalURL.replace(/^https:/, "wss:")) signalRequests.add(requestId);
    });
    network.on("Network.webSocketHandshakeResponseReceived", ({ requestId, response }) => {
      if (response.status === 101 && signalRequests.has(requestId)) upgraded.add(requestId);
    });
    const signaling = await controlSignaling(guest, signalURL.replace(/^https:/, "wss:"));
    await guest.addInitScript(() => {
      const NativePeer = window.RTCPeerConnection;
      const peers: RTCPeerConnection[] = [];
      window.RTCPeerConnection = class extends NativePeer {
        constructor(configuration?: RTCConfiguration) {
          super(configuration);
          peers.push(this);
        }
      };
      window.productionTestPeers = peers;
    });

    const rooms = new Set<string>();
    const admission = host.waitForResponse((entry) => new URL(entry.url()).pathname === "/api/rooms");
    const room = await create(host, rooms, "Criador de teste");
    expect(upgraded.size).toBeGreaterThan(0);
    expect(await (await admission).headerValue("set-cookie")).toMatch(/;\s*Secure\b/i);
    const screenStatus = await host.evaluate(async () => {
      const response = await fetch(`${location.pathname}/api`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "screen-status" }),
      });
      return response.json();
    });
    expect(screenStatus).toEqual({ phase: "unavailable" });
    const link = await invite(host);
    await join(guest, link, "Convidado de teste");
    await create(other, rooms, "Sala isolada de teste");
    await expect(participants(host)).toHaveCount(2);
    await expect(participants(guest).filter({ hasText: "Criador de teste" })).toHaveCount(1);
    await expect(participants(other)).toHaveCount(1);
    await expect(participants(other)).not.toContainText("Criador de teste");

    const controls = host.getByRole("group", { name: "Controles da reunião" });
    await expect(controls.getByRole("button")).toHaveCount(6);
    await expect(controls.getByRole("button", { name: "Compartilhar tela" })).toBeDisabled();
    expect(await controls.evaluate((element) => getComputedStyle(element.closest("footer")!).position)).toBe("fixed");
    await expect(microphone(host)).toHaveAttribute("aria-pressed", "false");
    await microphone(host).click();
    await expect(microphone(host)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => guest.evaluate(async () => {
      for (const peer of window.productionTestPeers) {
        const stats = await peer.getStats();
        if ([...stats.values()].some((s) => s.type === "inbound-rtp" && s.kind === "audio" && s.packetsReceived > 0)) return true;
      }
      return false;
    }), { timeout: 15_000 }).toBe(true);
    await microphone(host).click();
    await expect(microphone(host)).toHaveAttribute("aria-pressed", "false");
    await expect(guest.locator("audio[data-remote-audio]")).toHaveCount(0);

    const message = "Mensagem de teste da produção";
    const editor = host.getByRole("textbox", { name: "Mensagem", exact: true });
    await editor.fill(message);
    await editor.press("Enter");
    await expect(guest.getByRole("log").getByText(message)).toBeVisible();
    await expect(other.getByRole("log").getByText(message)).toHaveCount(0);

    await signaling.interrupt();
    await expect(connection(guest)).not.toHaveText("Conectado", { timeout: 25_000 });
    signaling.restore();
    await connected(guest);

    await guest.getByRole("button", { name: "Sair da reunião" }).click();
    await expect(guest).toHaveURL((url) => url.pathname === "/");
    await expect(participants(host)).toHaveCount(1);
    await guest.getByRole("textbox", { name: "Seu nome" }).fill("Convidado por código de teste");
    await guest.getByRole("textbox", { name: "Link ou código de reunião" }).fill(room);
    await guest.getByRole("button", { name: "Participar de uma reunião" }).click();
    await connected(guest);
    await expect(participants(host)).toHaveCount(2);

    for (const creator of [host, other]) {
      creator.once("dialog", (dialog) => dialog.accept());
      await creator.getByRole("button", { name: "Encerrar reunião" }).click();
      await expect(creator.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    }
    await expect(guest.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
