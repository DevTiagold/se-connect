import { mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { TrackSource, TrackType } from "livekit-server-sdk";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { connected, create, invite, join, meetingTest, participants } from "./meeting-browser";

const test = meetingTest.extend({
  browser: [async ({ playwright }, provide) => {
    const browser = await playwright.chromium.launch({
      channel: "chromium", args: ["--use-fake-device-for-media-stream"],
    });
    try {
      await provide(browser);
    } finally {
      await browser.close();
    }
  }, { scope: "worker" }],
});

declare global {
  interface Window {
    screenTest: {
      peers: RTCPeerConnection[];
      captures: { track: MediaStreamTrack; options: DisplayMediaStreamOptions }[];
      captureError?: string;
    };
  }
}

async function instrument(page: Page, width = 2560, height = 1440) {
  await page.context().grantPermissions(["microphone"]);
  await page.addInitScript(({ width, height }) => {
    const peers: RTCPeerConnection[] = [];
    const captures: Window["screenTest"]["captures"] = [];
    const NativePeer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config?: RTCConfiguration) {
        super(config);
        peers.push(this);
      }
    };
    window.screenTest = { peers, captures };
    if (!navigator.mediaDevices) return;
    // Replace only the native picker in automation. The canvas enters the real SDK encoder and LiveKit transport.
    navigator.mediaDevices.getDisplayMedia = async (options = {}) => {
      if (!navigator.userActivation.isActive) throw new DOMException("Missing user interaction", "InvalidStateError");
      if (window.screenTest.captureError) throw new DOMException("Falha de teste", window.screenTest.captureError);
      const constraints = typeof options.video === "object" ? options.video : {};
      const cap = (value: ConstrainULong | undefined, fallback: number) =>
        Math.min(fallback, typeof value === "number" ? value : value?.max ?? value?.ideal ?? fallback);
      const fps = cap(constraints.frameRate, 30);
      const canvas = document.createElement("canvas");
      canvas.width = cap(constraints.width, width);
      canvas.height = cap(constraints.height, height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#f3f6fc";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "bold 42px sans-serif";
      ctx.fillStyle = "#14213b";
      ctx.fillText("Apresentação sintética · dados de teste", 45, 75);
      ctx.font = "24px monospace";
      for (let line = 0; line < 12; line++) {
        ctx.strokeRect(40, 125 + line * 38, canvas.width - 80, 38);
        ctx.fillText(`Linha de teste ${line + 1}  |  2 560 × 1 440  |  A / B / C`, 52, 150 + line * 38);
      }
      const stream = canvas.captureStream(fps);
      const track = stream.getVideoTracks()[0];
      let frame = 0;
      const timer = setInterval(() => {
        if (track.readyState === "ended") { clearInterval(timer); return; }
        ctx.fillStyle = "#e2eafa";
        ctx.fillRect(40, 610, Math.min(600, canvas.width - 80), 50);
        ctx.fillStyle = "#14213b";
        ctx.fillText(`Quadro de teste ${++frame}`, 52, 645);
      }, 1000 / fps);
      captures.push({ track, options });
      return stream;
    };
  }, { width, height });
}

const video = (page: Page) => page.getByLabel("Vídeo da tela compartilhada");
const start = (page: Page) => page.getByRole("button", { name: "Compartilhar tela", exact: true });
const choose = (page: Page) => page.getByRole("button", { name: "Selecionar tela", exact: true });
const stop = (page: Page) => page.getByRole("button", { name: "Parar compartilhamento", exact: true });
const waiting = (page: Page) => page.getByRole("heading", { name: "Nenhuma tela compartilhada." });
const profile = (page: Page) => page.getByRole("combobox", { name: "Qualidade da tela" });
const status = (page: Page) => page.getByRole("status", { name: "Estado do compartilhamento" });

async function share(page: Page) {
  await start(page).click();
  await choose(page).click();
}

async function receive(page: Page) {
  await expect(video(page)).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(() => video(page).evaluate((element: HTMLVideoElement) =>
    !element.paused && element.videoWidth > 0 && element.videoHeight > 0,
  ), { timeout: 20_000 }).toBe(true);
}

async function mediaStats(page: Page, kind: "audio" | "video", direction: "inbound-rtp" | "outbound-rtp") {
  return page.evaluate(async ({ kind, direction }) => {
    const stats: { width: number; height: number; frames: number; packets: number; bytes: number; time: number; fps?: number; codec?: string }[] = [];
    for (const peer of window.screenTest.peers) {
      if (peer.connectionState === "closed") continue;
      const report = await peer.getStats();
      report.forEach((entry) => {
        if (entry.type !== direction || (entry.kind ?? entry.mediaType) !== kind) return;
        stats.push({
          width: entry.frameWidth ?? 0, height: entry.frameHeight ?? 0,
          frames: entry.framesDecoded ?? entry.framesEncoded ?? 0,
          packets: entry.packetsReceived ?? entry.packetsSent ?? 0,
          bytes: entry.bytesReceived ?? entry.bytesSent ?? 0,
          time: entry.timestamp, fps: entry.framesPerSecond, codec: report.get(entry.codecId)?.mimeType,
        });
      });
    }
    return stats.sort((a, b) => b.width * b.height - a.width * a.height || b.packets - a.packets)[0];
  }, { kind, direction });
}

async function enableMic(page: Page) {
  const mic = page.getByRole("button", { name: "Microfone", exact: true });
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "true");
}

test("serializa pedidos reais, bloqueia a apresentação ocupada e permite a troca após revogar", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await Promise.all([instrument(host), instrument(guest)]);
  const id = await create(host, meetingPages.rooms, "Anfitrião de teste");
  await join(guest, await invite(host), "Convidado de teste");
  const pages = [host, guest];
  const attempts = pages.map(() => randomBytes(32).toString("hex"));
  async function request(page: Page, action: string, attempt: string) {
    return page.request.post(page.url() + "/api", { headers: { Origin: new URL(page.url()).origin }, data: { action, attempt } });
  }
  await expect(status(host)).toHaveText("Compartilhamento disponível.");
  await expect(status(guest)).toHaveText("Compartilhamento disponível.");
  const results = await Promise.all(pages.map((page, index) => request(page, "screen-reserve", attempts[index])));
  expect(results.map((entry) => entry.status()).sort()).toEqual([200, 409]);
  const winner = results.findIndex((entry) => entry.ok());
  const loser = 1 - winner;
  await expect(status(pages[loser])).toContainText("está preparando a apresentação");
  await expect(start(pages[loser])).toBeDisabled();
  expect((await request(pages[loser], "screen-publish", attempts[loser])).status()).toBe(409);
  expect((await request(pages[winner], "screen-release", attempts[winner])).status()).toBe(200);

  await share(host);
  await receive(guest);
  await expect(status(guest)).toContainText("Anfitrião de teste está compartilhando a tela.");
  await expect(start(guest)).toBeDisabled();
  const admin = liveKitAdmin(readLiveKitConfig());
  const presenters = async () => (await admin.listParticipants(id))
    .filter((participant) => participant.permission?.canPublishSources.includes(TrackSource.SCREEN_SHARE))
    .map(({ name }) => name);
  await expect.poll(presenters).toEqual(["Anfitrião de teste"]);
  await stop(host).click();
  await share(guest);
  await receive(host);
  await expect.poll(presenters).toEqual(["Convidado de teste"]);
  const tracks = (await admin.listParticipants(id)).flatMap((participant) => participant.tracks)
    .filter(({ source }) => source === TrackSource.SCREEN_SHARE);
  expect(tracks).toHaveLength(1);

  const current = (await admin.listParticipants(id)).find(({ name }) => name === "Convidado de teste")!;
  // Prevent client-side release so this also exercises server reconciliation after definitive disconnect.
  await guest.route("**/api", (route) => route.abort());
  await admin.removeParticipant(id, current.identity);
  await expect(start(host)).toBeEnabled();
  await expect(waiting(host)).toBeVisible();
  await expect.poll(presenters).toEqual([]);
});

test("libera a reserva após cancelamento e falha do seletor com LiveKit real", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await Promise.all([instrument(host), instrument(guest)]);
  await create(host, meetingPages.rooms, "Criador de teste");
  await join(guest, await invite(host), "Pessoa de teste");
  for (const [name, message] of [["NotAllowedError", "cancelado"], ["NotReadableError", "outra origem"]]) {
    await host.evaluate((captureError) => { window.screenTest.captureError = captureError; }, name);
    await start(host).click();
    await expect(start(guest)).toBeDisabled();
    await choose(host).click();
    await expect(status(host)).toContainText(message);
    await expect(start(guest)).toBeEnabled();
  }
  await share(guest);
  await receive(host);
});

test("A–D, H e I — publica, recebe e mede a tela com áudio simultâneo, tela cheia e encerramento", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await instrument(host);
  await instrument(guest);
  await guest.setViewportSize({ width: 1920, height: 1080 });
  const id = await create(host, meetingPages.rooms, "Apresentador de teste");
  const link = await invite(host);
  await join(guest, link, "Ouvinte de teste");
  await expect(waiting(guest)).toBeVisible();
  await enableMic(host);
  await enableMic(guest);
  for (const page of [host, guest]) {
    await expect.poll(async () => (await mediaStats(page, "audio", "inbound-rtp"))?.packets ?? 0).toBeGreaterThan(0);
  }
  const audioBefore = await Promise.all([host, guest].map((page) => mediaStats(page, "audio", "inbound-rtp")));
  await profile(host).selectOption("sharp");
  await share(host);
  const admin = liveKitAdmin(readLiveKitConfig());
  const screenTracks = async () => (await admin.listParticipants(id)).flatMap(({ tracks }) =>
    tracks.filter(({ source }) => source === TrackSource.SCREEN_SHARE),
  );
  await expect.poll(async () => (await screenTracks()).length, { timeout: 20_000 }).toBe(1);
  expect((await screenTracks())[0].type).toBe(TrackType.VIDEO);
  await expect(guest.getByText("Apresentador de teste está apresentando")).toBeVisible();
  await expect(host.getByText("Você está apresentando")).toBeVisible();
  await receive(guest);
  await expect.poll(async () => (await mediaStats(guest, "video", "inbound-rtp"))?.frames ?? 0).toBeGreaterThan(0);
  const captured = await host.evaluate(() => {
    const { track, options } = window.screenTest.captures[0];
    const { width, height, frameRate } = track.getSettings();
    return { settings: { width, height, frameRate }, videoConstraints: options.video, audio: options.audio, hint: track.contentHint };
  });
  expect(captured).toMatchObject({ settings: { width: 2560, height: 1440, frameRate: 15 }, audio: false, hint: "detail" });
  const before = (await mediaStats(guest, "video", "inbound-rtp"))!;
  await expect.poll(async () => (await mediaStats(guest, "video", "inbound-rtp"))?.frames ?? 0).toBeGreaterThan(before.frames + 10);
  const after = (await mediaStats(guest, "video", "inbound-rtp"))!;
  const sender = (await mediaStats(host, "video", "outbound-rtp"))!;
  expect(sender.frames).toBeGreaterThan(0);
  const elapsed = (after.time - before.time) / 1000;
  expect(elapsed).toBeGreaterThan(0);
  const kbps = Math.round((after.bytes - before.bytes) * 8 / elapsed / 1000);
  expect(kbps).toBeGreaterThan(0);
  console.log("Tela sintética observada", JSON.stringify({
    capture: captured.settings, sent: [sender.width, sender.height], received: [after.width, after.height],
    receiveFps: Math.round((after.frames - before.frames) / elapsed), receiveKbps: kbps, codec: after.codec,
  }));
  for (const [index, page] of [host, guest].entries()) {
    await expect.poll(async () => (await mediaStats(page, "audio", "inbound-rtp"))?.packets ?? 0)
      .toBeGreaterThan(audioBefore[index]!.packets);
  }
  await guest.getByText("Métricas da apresentação").click();
  await expect(guest.getByText("Recebido", { exact: true })).toBeVisible();
  await expect(guest.getByText(/\d+ kbps/)).toBeVisible();
  await expect(video(guest)).toHaveCSS("object-fit", "contain");
  await mkdir("artifacts/visual", { recursive: true });
  await guest.screenshot({ path: "artifacts/visual/screen-sharing-active.png", fullPage: true });
  await guest.getByRole("button", { name: "Tela cheia", exact: true }).click();
  await expect(guest.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
  expect(await guest.evaluate(() => !!document.fullscreenElement || !!document.querySelector('[role="dialog"][aria-modal="true"]'))).toBe(true);
  await guest.screenshot({ path: "artifacts/visual/screen-sharing-fullscreen.png" });
  await guest.getByRole("button", { name: "Sair da tela cheia" }).click();
  await guest.setViewportSize({ width: 320, height: 812 });
  await guest.getByRole("button", { name: "Ocultar participantes" }).focus();
  await guest.keyboard.press("Enter");
  await expect(participants(guest)).toHaveCount(0);
  await expect(guest.getByRole("complementary", { name: "Chat da reunião" })).toBeVisible();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await guest.screenshot({ path: "artifacts/visual/screen-sharing-mobile.png", fullPage: true });
  await guest.getByRole("button", { name: "Mostrar participantes" }).click();
  await expect(participants(guest).filter({ hasText: "Apresentando" })).toHaveCount(1);
  await stop(host).click();
  await expect(waiting(guest)).toBeVisible();
  await expect.poll(async () => (await screenTracks()).length).toBe(0);
  expect(await host.evaluate(() => window.screenTest.captures[0].track.readyState)).toBe("ended");

  await profile(host).selectOption("economical");
  await share(host);
  await receive(guest);
  await host.evaluate(() => {
    const track = window.screenTest.captures.at(-1)!.track;
    track.stop();
    track.dispatchEvent(new Event("ended")); // Emulate the browser-owned end-capture control.
  });
  await expect(waiting(guest)).toBeVisible();
  await expect(host.getByRole("status", { name: "Estado do compartilhamento" })).toContainText("encerrado pelo navegador");
});

test("E — isola apresentações publicadas em duas salas", async ({ meetingPages }) => {
  const [first, second, firstGuest, secondGuest] = await Promise.all(
    Array.from({ length: 4 }, () => meetingPages.newPage()),
  );
  await Promise.all([first, second, firstGuest, secondGuest].map((page) => instrument(page, 1280, 720)));
  await create(first, meetingPages.rooms, "Apresentador Alfa");
  await create(second, meetingPages.rooms, "Apresentador Beta");
  await join(firstGuest, await invite(first), "Ouvinte Alfa");
  await join(secondGuest, await invite(second), "Ouvinte Beta");
  await share(first);
  await share(second);
  await receive(firstGuest);
  await receive(secondGuest);
  await expect(firstGuest.getByText("Apresentador Alfa está apresentando")).toBeVisible();
  await expect(secondGuest.getByText("Apresentador Beta está apresentando")).toBeVisible();
  await expect(firstGuest.getByText(/Apresentador Beta/)).toHaveCount(0);
  await expect(secondGuest.getByText(/Apresentador Alfa/)).toHaveCount(0);
});

test("F e G — limpa a apresentação ao sair, atualizar e encerrar a reunião", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await instrument(host, 1280, 720);
  await instrument(guest, 1280, 720);
  await create(host, meetingPages.rooms, "Criador de teste");
  const link = await invite(host);
  await join(guest, link, "Convidado de teste");
  await share(guest);
  await receive(host);
  await guest.getByRole("button", { name: "Sair da reunião" }).click();
  await expect(guest).toHaveURL((url) => url.pathname === "/");
  await expect(waiting(host)).toBeVisible();
  await connected(host);
  await join(guest, link, "Convidado de teste");
  await share(host);
  await receive(guest);
  await host.reload();
  await connected(host);
  await expect(waiting(guest)).toBeVisible();
  expect(await host.evaluate(() => window.screenTest.captures.length)).toBe(0);
  await share(host);
  await receive(guest);
  host.once("dialog", (dialog) => dialog.accept());
  await host.getByRole("button", { name: "Encerrar reunião" }).click();
  for (const page of [host, guest]) {
    await expect(page.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    await expect(video(page)).toHaveCount(0);
  }
  expect(await host.evaluate(() => window.screenTest.captures[0].track.readyState)).toBe("ended");
});
