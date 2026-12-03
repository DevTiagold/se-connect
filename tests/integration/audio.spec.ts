import { mkdtemp, mkdir, unlink, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as filePath } from "node:path";
import { expect, type Page } from "@playwright/test";
import { TrackSource, TrackType } from "livekit-server-sdk";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitRooms } from "../../src/server/livekit/rooms";
import { connected, create, invite, join, meetingTest, participants } from "./meeting-browser";

// PCM used only as a synthetic source for real Chromium/WebRTC media transport.
function testAudio() {
  const rate = 48_000;
  const bytes = rate * 2 * 4;
  const wav = Buffer.alloc(44 + bytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + bytes, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(bytes, 40);
  for (let sample = 0; sample < bytes / 2; sample++) {
    const t = sample / rate;
    const amplitude = 0.65 + 0.35 * Math.sin(2 * Math.PI * 3.2 * t);
    const voiceBand = 0.55 * Math.sin(2 * Math.PI * 185 * t) + 0.45 * Math.sin(2 * Math.PI * 430 * t);
    wav.writeInt16LE(Math.round(22_000 * amplitude * voiceBand), 44 + sample * 2);
  }
  return wav;
}

const test = meetingTest.extend<object, { wave: string }>({
  wave: [async ({ browserName }, provide) => {
    const folder = await mkdtemp(filePath(tmpdir(), "se-connect-" + browserName + "-audio-"));
    const wave = filePath(folder, "test-signal.wav");
    try {
      await writeFile(wave, testAudio());
      await provide(wave);
    } finally {
      await unlink(wave);
      await rmdir(folder);
    }
  }, { scope: "worker" }],
  browser: [async ({ playwright, wave }, provide) => {
    const browser = await playwright.chromium.launch({
      channel: "chromium",
      args: ["--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + wave],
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
    audioTest: { peers: RTCPeerConnection[]; captures: MediaStreamTrack[] };
  }
}

async function instrument(page: Page, grant = true) {
  if (grant) await page.context().grantPermissions(["microphone"]);
  await page.addInitScript(() => {
    const peers: RTCPeerConnection[] = [];
    const captures: MediaStreamTrack[] = [];
    const NativePeer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config?: RTCConfiguration) {
        super(config);
        peers.push(this);
      }
    };
    if (navigator.mediaDevices) {
      const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await getMedia(constraints);
        captures.push(...stream.getTracks());
        return stream;
      };
    }
    window.audioTest = { peers, captures };
  });
}

const mic = (page: Page) => page.getByRole("button", { name: "Microfone", exact: true });
const remoteAudio = (page: Page) => page.locator("audio[data-remote-audio]");

async function setMicrophone(page: Page, enabled: boolean) {
  await mic(page).click();
  await expect(mic(page)).toHaveAttribute("aria-pressed", String(enabled));
}

async function rtp(page: Page, direction: "inbound-rtp" | "outbound-rtp") {
  return page.evaluate(async (type) => {
    let count = 0;
    for (const peer of window.audioTest.peers) {
      if (peer.connectionState === "closed") continue;
      const report = await peer.getStats();
      report.forEach((entry) => {
        if (entry.type === type && (entry.kind ?? entry.mediaType) === "audio") {
          count += type === "inbound-rtp" ? entry.packetsReceived ?? 0 : entry.packetsSent ?? 0;
        }
      });
    }
    return count;
  }, direction);
}

async function playing(page: Page) {
  const unblock = page.getByRole("button", { name: "Habilitar áudio da reunião" });
  await expect(remoteAudio(page)).toHaveCount(1);
  await expect.poll(async () => {
    if (await unblock.isVisible()) await unblock.click();
    return remoteAudio(page).evaluate((node: HTMLAudioElement) =>
      !node.paused && node.srcObject instanceof MediaStream &&
      node.srcObject.getAudioTracks().some((track) => track.readyState === "live"),
    );
  }).toBe(true);
  await expect.poll(() => rtp(page, "inbound-rtp"), { timeout: 15_000 }).toBeGreaterThan(0);
}

test("A–E — publica, recebe, troca áudio em ambos os sentidos e sinaliza voz e desativação", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await instrument(host);
  await instrument(guest);
  const id = await create(host, meetingPages.rooms, "Criador de teste de áudio");
  await join(guest, await invite(host), "Convidado de teste de áudio");
  await expect(participants(host)).toHaveCount(2);
  for (const page of [host, guest]) {
    await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => window.audioTest.captures.length)).toBe(0);
  }

  await setMicrophone(host, true);
  const admin = liveKitAdmin(readLiveKitConfig());
  const adminPeers = () => admin.listParticipants(id);
  await expect.poll(async () =>
    (await adminPeers()).flatMap(({ tracks }) => tracks.map(({ type, source }) => ({ type, source }))),
  ).toEqual([{ type: TrackType.AUDIO, source: TrackSource.MICROPHONE }]);
  await playing(guest);
  await expect(remoteAudio(host)).toHaveCount(0);
  await expect(participants(guest).filter({ hasText: "Criador de teste de áudio" })).toContainText("Falando", { timeout: 15_000 });
  await expect.poll(() => rtp(host, "outbound-rtp")).toBeGreaterThan(0);

  await setMicrophone(guest, true);
  await playing(host);
  await expect.poll(() => rtp(guest, "outbound-rtp")).toBeGreaterThan(0);
  await expect(participants(host).filter({ hasText: "Falando" })).toHaveCount(2, { timeout: 15_000 });
  await mkdir("artifacts/visual", { recursive: true });
  await host.screenshot({ path: "artifacts/visual/audio-speaking.png", fullPage: true });
  await setMicrophone(host, false);
  await expect(remoteAudio(guest)).toHaveCount(0);
  await expect(participants(guest).filter({ hasText: "Criador de teste de áudio" })).toContainText("Microfone desligado");
  await expect.poll(() => host.evaluate(() => window.audioTest.captures.map((track) => track.readyState))).toEqual(["ended"]);
  await expect.poll(async () => (await adminPeers()).flatMap(({ tracks }) => tracks).length).toBe(1);
  await connected(host);
  await connected(guest);
  await guest.getByRole("button", { name: "Sair da reunião" }).click();
  await expect(guest).toHaveURL((url) => url.pathname === "/");
  await expect(remoteAudio(host)).toHaveCount(0);
  await connected(host);
});

test("F — entrega a track somente aos participantes da própria sala", async ({ meetingPages }) => {
  const [first, second, firstGuest, secondGuest] = await Promise.all(
    Array.from({ length: 4 }, () => meetingPages.newPage()),
  );
  await Promise.all([first, second, firstGuest, secondGuest].map((page) => instrument(page)));
  const a = await create(first, meetingPages.rooms, "Origem Alfa");
  const b = await create(second, meetingPages.rooms, "Origem Beta");
  await join(firstGuest, await invite(first), "Ouvinte Alfa");
  await join(secondGuest, await invite(second), "Ouvinte Beta");
  await setMicrophone(first, true);
  await setMicrophone(second, true);
  await playing(firstGuest);
  await playing(secondGuest);
  const admin = liveKitAdmin(readLiveKitConfig());
  for (const [id, name, page] of [[a, "Origem Alfa", firstGuest], [b, "Origem Beta", secondGuest]] as const) {
    const origin = (await admin.listParticipants(id)).find((p) => p.name === name);
    expect(origin?.tracks).toHaveLength(1);
    await expect(remoteAudio(page)).toHaveAttribute("data-remote-audio", origin!.identity);
  }
});

test("G — entrada opcional, atualização silenciosa e limpeza ao encerrar a sala", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await instrument(host);
  await instrument(guest);
  const id = await create(host, meetingPages.rooms, "Criador de teste");
  await join(guest, await invite(host), "Convidado de teste", true);
  await expect(mic(guest)).toHaveAttribute("aria-pressed", "true");
  await playing(host);
  await guest.reload();
  await connected(guest);
  await expect(mic(guest)).toHaveAttribute("aria-pressed", "false");
  expect(await guest.evaluate(() => window.audioTest.captures.length)).toBe(0);
  await expect(remoteAudio(host)).toHaveCount(0);
  await setMicrophone(host, true);
  await setMicrophone(guest, true);
  await playing(host);
  await playing(guest);
  host.once("dialog", (dialog) => dialog.accept());
  await host.getByRole("button", { name: "Encerrar reunião" }).click();
  for (const page of [host, guest]) {
    await expect(page.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    await expect(remoteAudio(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.audioTest.captures.map((track) => track.readyState))).toEqual(["ended"]);
  }
  await expect.poll(() => liveKitRooms(readLiveKitConfig()).find(id)).toBeNull();
});

test("H — autorização negada mantém a reunião e a recepção de áudio", async ({ meetingPages, baseURL }) => {
  const host = await meetingPages.newPage();
  const denied = await meetingPages.newPage();
  await instrument(host);
  await instrument(denied, false);
  const cdp = await denied.context().newCDPSession(denied);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  await cdp.send("Browser.setPermission", {
    permission: { name: "microphone" }, setting: "denied", origin: baseURL!, browserContextId: targetInfo.browserContextId,
  });
  await create(host, meetingPages.rooms, "Criador de teste");
  await join(denied, await invite(host), "Convidado de teste");
  await mic(denied).click();
  await expect(denied.getByRole("status", { name: "Estado do microfone" })).toContainText("Permissão de microfone negada");
  await expect(mic(denied)).toHaveAttribute("aria-pressed", "false");
  await connected(denied);
  await setMicrophone(host, true);
  await playing(denied);
});

test("I — enumera dispositivos e valida controles de áudio reais por teclado e largura", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await instrument(host);
  await instrument(guest);
  await host.setViewportSize({ width: 320, height: 812 });
  await create(host, meetingPages.rooms, "Criador de teste de áudio");
  const settings = host.getByRole("button", { name: "Configurações de áudio" });
  await settings.focus();
  await host.keyboard.press("Enter");
  expect(await settings.getAttribute("aria-expanded")).toBe("true");
  const input = host.getByRole("combobox", { name: "Microfone" });
  await expect(input).toHaveValue("");
  await input.focus();
  await expect(input).toBeFocused();
  await mkdir("artifacts/visual", { recursive: true });
  await host.screenshot({ path: "artifacts/visual/audio-muted-320.png", fullPage: true });
  await setMicrophone(host, true);
  const otherInput = input.locator('option[value]:not([value=""])').first();
  await expect(otherInput).toBeAttached();
  await input.selectOption(await otherInput.getAttribute("value") ?? "");
  await expect(input).toHaveValue(await otherInput.getAttribute("value") ?? "");
  await expect(mic(host)).toHaveAttribute("aria-pressed", "true");
  await join(guest, await invite(host), "Convidado de teste de áudio", true);
  await playing(host);
  const output = host.getByRole("combobox", { name: "Saída de áudio" });
  if (await output.isVisible()) {
    const other = output.locator('option[value]:not([value=""])').first();
    if (await other.count()) {
      const id = (await other.getAttribute("value"))!;
      await output.selectOption(id);
      await expect(output).toHaveValue(id);
      await expect.poll(() => remoteAudio(host).evaluate((element: HTMLMediaElement) => element.sinkId)).toBe(id);
    }
    await output.selectOption("");
    await expect(output).toHaveValue("");
    await expect.poll(() => remoteAudio(host).evaluate((element: HTMLMediaElement) => element.sinkId)).toBe("");
  } else {
    await expect(host.getByText("O navegador usa a saída padrão do sistema.")).toBeVisible();
  }
  await expect.poll(() => host.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await host.screenshot({ path: "artifacts/visual/audio-active-320.png", fullPage: true });
  await host.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => host.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await host.screenshot({ path: "artifacts/visual/audio-active-1440.png", fullPage: true });
});
