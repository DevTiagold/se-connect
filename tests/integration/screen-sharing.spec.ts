import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { expect, type Page, type WebSocket } from "@playwright/test";
import { TrackSource, TrackType } from "livekit-server-sdk";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { connected, connection, controlSignaling, create, invite, join, meetingTest, participants } from "./meeting-browser";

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
      captures: { track: MediaStreamTrack; options: DisplayMediaStreamOptions; generated: number }[];
      scene?: "static" | "motion";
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
      const fps = cap(constraints.frameRate, 60);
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
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
      const capture = { track, options, generated: 0 };
      const period = 1_000 / fps;
      let next = performance.now();
      let scene: typeof window.screenTest.scene;
      function draw(now: number) {
        if (track.readyState === "ended") return;
        requestAnimationFrame(draw);
        if (now + 0.5 < next) return;
        next += Math.max(1, Math.floor((now - next) / period) + 1) * period;
        const nextScene = window.screenTest.scene ?? "motion";
        if (nextScene === "static" && scene === nextScene) return;
        scene = nextScene;
        const frame = ++capture.generated;
        const top = Math.min(590, canvas.height * 0.55);
        const area = canvas.height - top;
        ctx.save();
        ctx.translate(0, top);
        ctx.fillStyle = "#e2eafa";
        ctx.fillRect(0, 0, canvas.width, area);
        ctx.fillStyle = "#14213b";
        if (scene === "static") ctx.fillText("Texto estático · dados de teste", 52, 30);
        else {
          // Scrolling rows, rapid content changes, continuous motion and a rotating wireframe.
          for (let row = 0; row < Math.ceil(area / 30); row++) {
            const y = (row * 30 - frame % 30 + area) % area;
            ctx.fillText(`Linha ${row + Math.floor(frame / 30)} · ${Math.floor(frame / 6) % 2 ? "A / B / C" : "X / Y / Z"}`, 52, y);
          }
          ctx.fillRect(canvas.width * 0.38 + (frame * 9) % (canvas.width * 0.26), area * 0.15, 46, 46);
          ctx.translate(canvas.width * 0.8, area / 2);
          ctx.rotate(frame / 24);
          const size = Math.min(90, area / 4);
          ctx.strokeRect(-size, -size, size * 2, size * 2);
          ctx.strokeRect(-size * 0.65, -size * 0.65, size * 2, size * 2);
          ctx.beginPath();
          for (const x of [-size, size]) for (const y of [-size, size]) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + size * 0.35, y + size * 0.35);
          }
          ctx.stroke();
        }
        ctx.restore();
        track.requestFrame();
      }
      requestAnimationFrame(draw);
      captures.push(capture);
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

test("a fonte sintética em movimento sustenta cadência próxima de 60 FPS em Full HD", async ({ page }) => {
  await instrument(page, 1920, 1080);
  const url = "http://127.0.0.1:3102/fonte-de-teste";
  await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: '<button>Iniciar fonte de teste</button><video muted autoplay></video>' }));
  await page.goto(url);
  await page.evaluate(() => {
    document.querySelector("button")!.onclick = async () => {
      document.querySelector("video")!.srcObject = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 1920, height: 1080, frameRate: 60 },
      });
    };
  });
  await page.getByRole("button").click();
  await expect.poll(() => page.locator("video").evaluate((element: HTMLVideoElement) => element.videoWidth)).toBe(1920);
  const fps = await page.locator("video").evaluate((element: HTMLVideoElement) => new Promise<number>((resolve) => {
    element.requestVideoFrameCallback((start, first) => {
      const measure: VideoFrameRequestCallback = (now, current) => {
        if (now - start >= 3000) resolve((current.presentedFrames - first.presentedFrames) * 1000 / (now - start));
        else element.requestVideoFrameCallback(measure);
      };
      element.requestVideoFrameCallback(measure);
    });
  }));
  console.log("FPS apresentado pela fonte sintética Full HD (3 s)", fps);
  expect(fps).toBeGreaterThanOrEqual(50);
});

async function performanceSnapshot(page: Page) {
  return page.evaluate(async () => {
    const streams = [];
    const encodings = [];
    for (const peer of window.screenTest.peers) {
      if (peer.connectionState !== "connected") continue;
      const report = await peer.getStats();
      for (const sender of peer.getSenders()) {
        if (sender.track?.kind === "video") encodings.push({
          degradation: sender.getParameters().degradationPreference, layers: sender.getParameters().encodings,
        });
      }
      for (const entry of report.values()) {
        if (!["media-source", "inbound-rtp", "outbound-rtp"].includes(entry.type)) continue;
        const kind = entry.kind ?? entry.mediaType;
        if (kind !== "video" && !(kind === "audio" && entry.type === "inbound-rtp")) continue;
        const transport = report.get(entry.transportId);
        const pair = report.get(transport?.selectedCandidatePairId);
        streams.push({
          id: entry.id as string, type: entry.type as string, kind: kind as string, rid: entry.rid,
          time: entry.timestamp as number, width: entry.frameWidth ?? entry.width, height: entry.frameHeight ?? entry.height,
          frames: (entry.framesEncoded ?? entry.framesDecoded ?? entry.frames) as number | undefined,
          bytes: (entry.bytesSent ?? entry.bytesReceived) as number | undefined,
          processing: (entry.totalEncodeTime ?? entry.totalDecodeTime) as number | undefined,
          packets: entry.packetsReceived as number | undefined, loss: entry.packetsLost,
          dropped: entry.framesDropped, concealedSamples: entry.concealedSamples, limitation: entry.qualityLimitationReason,
          rtt: pair?.currentRoundTripTime, protocol: report.get(pair?.localCandidateId)?.protocol,
          codec: report.get(entry.codecId)?.mimeType,
        });
      }
    }
    const capture = window.screenTest.captures.at(-1);
    const element = document.querySelector<HTMLVideoElement>("video");
    const bounds = element?.getBoundingClientRect();
    return {
      streams, encodings, generated: capture?.generated, capture: capture?.track.getSettings(),
      viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
      element: bounds && [Math.round(bounds.width), Math.round(bounds.height)],
      rendered: element && [element.videoWidth, element.videoHeight], fullscreen: !!document.fullscreenElement,
      time: performance.now(),
    };
  });
}

type Snapshot = Awaited<ReturnType<typeof performanceSnapshot>>;

function interval(before: Snapshot, after: Snapshot) {
  return {
    ...after,
    generatedFps: before.generated !== undefined && after.generated !== undefined
      ? (after.generated - before.generated) * 1000 / (after.time - before.time) : undefined,
    streams: after.streams.map((stream) => {
      const first = before.streams.find(({ id }) => id === stream.id);
      const seconds = first ? (stream.time - first.time) / 1000 : 0;
      const difference = (field: "frames" | "bytes" | "packets" | "processing") => {
        const a = first?.[field];
        const b = stream[field];
        return a !== undefined && b !== undefined && b >= a ? b - a : undefined;
      };
      const frames = difference("frames");
      const bytes = difference("bytes");
      const processing = difference("processing");
      return {
        ...stream, seconds, fps: seconds && frames !== undefined ? frames / seconds : undefined,
        kbps: seconds && bytes !== undefined ? bytes * 8 / seconds / 1000 : undefined,
        audioPackets: stream.kind === "audio" ? difference("packets") : undefined,
        processingMs: frames && processing !== undefined ? processing * 1000 / frames : undefined,
      };
    }),
  };
}

function trafficControl(pid: string, ...args: string[]) {
  if (!/^[1-9]\d*$/.test(pid)) throw new Error("PID do contêiner LiveKit inválido");
  return execFileSync("sudo", ["-n", "nsenter", "--target", pid, "--net", "--", "tc", ...args], {
    encoding: "utf8", timeout: 5_000,
  });
}

function netemCounters(pid: string) {
  const queues = JSON.parse(trafficControl(pid, "-s", "-j", "qdisc", "show", "dev", "eth0")) as {
    kind: string; handle: string; packets: number; drops: number;
  }[];
  const queue = queues.find(({ kind, handle }) => kind === "netem" && handle === "30:");
  if (!queue) throw new Error("Fila NetEm de teste indisponível");
  return { packets: queue.packets, drops: queue.drops };
}

if (process.env.SE_CONNECT_PERF === "1") {
  const minutes = Number(process.env.SE_CONNECT_PERF_MINUTES ?? "0");
  if (![0, 15, 30, 60].includes(minutes)) throw new Error("Use 0, 15, 30 ou 60 minutos no teste de desempenho");

  for (const sizes of minutes ? [[5, 5]] : [[2], [5], [10], [5, 5], [5, 5, 5]]) {
    test(`Carga sintética · ${sizes.join(" + ")} participantes · ${minutes || 0} min`, async ({ browser, meetingPages }, testInfo) => {
      test.setTimeout((minutes * 60 + 240) * 1000);
      const rooms = [];
      const timings: { phase: string; apiMs?: number; browserMs: number; signalingToUiMs?: number }[] = [];
      const { browserUrl } = readLiveKitConfig();
      const browserSession = await browser.newBrowserCDPSession();
      let screenRequests = 0;
      const scope = await Promise.all(sizes.map(async (size) => Promise.all(
        Array.from({ length: size }, async () => {
          const page = await meetingPages.newPage();
          await instrument(page, 1280, 720);
          page.on("request", (request) => {
            if (request.method() === "POST" && /\/sala\/[^/]+\/api$/.test(new URL(request.url()).pathname) &&
              request.postDataJSON()?.action === "screen-status") screenRequests++;
          });
          return page;
        }),
      )));
      const reconnectingGuest = scope[0][1];
      const signaling = await controlSignaling(reconnectingGuest);

      async function measureAccess<T>(page: Page, phase: "create" | "join", action: () => Promise<T>) {
        const start = performance.now();
        let signaling: number | undefined;
        const trackSignaling = (socket: WebSocket) => {
          if (new URL(socket.url()).origin === browserUrl) signaling ??= performance.now();
        };
        page.on("websocket", trackSignaling);
        try {
          const [response, result] = await Promise.all([
            page.waitForResponse((entry) => entry.request().method() === "POST" &&
              (phase === "create" ? new URL(entry.url()).pathname === "/api/rooms" : entry.request().postDataJSON()?.action === "join")),
            action(),
          ]);
          const { responseStart } = response.request().timing();
          const end = performance.now();
          timings.push({ phase, apiMs: responseStart >= 0 ? responseStart : undefined, browserMs: end - start,
            signalingToUiMs: signaling !== undefined ? end - signaling : undefined });
          return result;
        } finally {
          page.off("websocket", trackSignaling);
        }
      }

      async function snapshot() {
        const { processInfo } = await browserSession.send("SystemInfo.getProcessInfo");
        const cpu = processInfo.reduce((total, entry) => total + entry.cpuTime, 0);
        const pages = await Promise.all(scope.flat().map(async (page) => {
          const metrics = await page.context().newCDPSession(page);
          try {
            const [{ usedSize, totalSize }, media] = await Promise.all([metrics.send("Runtime.getHeapUsage"), performanceSnapshot(page)]);
            return { usedSize, totalSize, media };
          } finally {
            await metrics.detach();
          }
        }));
        return { utc: new Date().toISOString(), ms: performance.now(), cpuSeconds: cpu, screenRequests, pages };
      }

      try {
        for (const [index, pages] of scope.entries()) {
          const [host, ...guests] = pages;
          const id = await measureAccess(host, "create", () => create(host, meetingPages.rooms, `Anfitrião de teste ${index + 1}`));
          const link = await invite(host);
          for (const [guestIndex, guest] of guests.entries()) {
            await measureAccess(guest, "join", () => join(guest, link, `Participante de teste ${index + 1}.${guestIndex + 1}`));
          }
          await expect(participants(host)).toHaveCount(pages.length);
          rooms.push({ id, host, guests });
        }

        const idleStart = await snapshot();
        await delay(10_000);
        const idleEnd = await snapshot();
        await Promise.all(rooms.map(async ({ host, guests }) => {
          await enableMic(host);
          await enableMic(guests[0]);
          await profile(host).selectOption("economical");
          const start = performance.now();
          await share(host);
          await Promise.all(guests.map(async (guest, index) => {
            try {
              await receive(guest);
            } catch (error) {
              const [media, element] = await Promise.all([
                performanceSnapshot(guest),
                guest.evaluate(() => {
                  const video = document.querySelector("video");
                  return { visibility: document.visibilityState, readyState: video?.readyState, paused: video?.paused };
                }),
              ]);
              console.log("Espectador sintético sem reprodução", JSON.stringify({ index: index + 1, element, media }));
              throw error;
            }
          }));
          timings.push({ phase: "share", browserMs: performance.now() - start });
        }));

        const samples = [await snapshot()];
        const finish = performance.now() + (minutes ? minutes * 60_000 : 10_000);
        for (let window = 1; performance.now() < finish; window++) {
          for (const [index, { host, guests }] of rooms.entries()) {
            const text = `Mensagem sintética de teste ${index + 1}/${window}`;
            const editor = host.getByRole("textbox", { name: "Mensagem", exact: true });
            await editor.fill(text);
            const sent = performance.now();
            await editor.press("Enter");
            await expect(guests[0].getByRole("log").getByText(text, { exact: true })).toBeVisible();
            timings.push({ phase: "chat", browserMs: performance.now() - sent });
          }
          await delay(Math.max(0, Math.min(minutes ? 60_000 : 10_000, finish - performance.now())));
          const current = await snapshot();
          const previous = samples.at(-1)!;
          let offset = 0;
          for (const size of sizes) {
            for (const index of [offset, offset + 1]) {
              const streams = interval(previous.pages[index].media, current.pages[index].media).streams;
              expect(streams.some(({ audioPackets, codec }) => codec === "audio/opus" && (audioPackets ?? 0) > 0)).toBe(true);
            }
            for (let index = offset + 1; index < offset + size; index++) {
              const streams = interval(previous.pages[index].media, current.pages[index].media).streams;
              expect(streams.some(({ type, codec, fps }) => type === "inbound-rtp" && codec === "video/VP8" && (fps ?? 0) > 0)).toBe(true);
            }
            offset += size;
          }
          samples.push(current);
          if (!minutes) break;
        }

        const interrupted = performance.now();
        try {
          await signaling.interrupt();
          await expect(connection(reconnectingGuest)).toHaveText("Reconectando…");
          for (const { host } of rooms.slice(1)) await connected(host);
        } finally {
          signaling.restore();
        }
        await connected(reconnectingGuest);
        await receive(reconnectingGuest);
        timings.push({ phase: "reconnect", browserMs: performance.now() - interrupted });
        for (const { guests } of rooms.slice(1)) {
          await expect(guests[0].getByRole("log").getByText("Mensagem sintética de teste 1/1", { exact: true })).toHaveCount(0);
        }

        for (const { id, host, guests } of rooms) {
          const last = guests.at(-1)!;
          await last.getByRole("button", { name: "Sair da reunião" }).click();
          await expect(participants(host)).toHaveCount(guests.length);
          host.once("dialog", (dialog) => dialog.accept());
          await host.getByRole("button", { name: "Encerrar reunião" }).click();
          for (const page of [host, ...guests.slice(0, -1)]) {
            await expect(page.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
            await expect(page.locator("audio[data-remote-audio], video")).toHaveCount(0);
          }
          expect(await liveKitAdmin(readLiveKitConfig()).listRooms([id])).toHaveLength(0);
        }
        const closed = await snapshot();
        await delay(3_000);
        const released = await snapshot();
        expect(released.screenRequests).toBe(closed.screenRequests);
        expect(released.pages.every(({ media }) => media.streams.length === 0)).toBe(true);
        const report = testInfo.outputPath("meeting-load.json");
        await mkdir(testInfo.outputDir, { recursive: true });
        await writeFile(report, JSON.stringify({ sizes, minutes, timings, idleStart, idleEnd, samples, closed, released }, null, 2));
        await testInfo.attach("meeting-load", { path: report, contentType: "application/json" });
      } finally {
        await browserSession.detach();
      }
    });
  }
}

for (const [quality, width, height, fps] of [
  ["economical", 1280, 720, 30], ["balanced", 1920, 1080, 30], ["fluid", 1920, 1080, 60],
  ["sharp", 2560, 1440, 30], ["ultra", 3840, 2160, 30],
] as const) {
  test(`Desempenho sintético · ${quality} ${width}x${height}@${fps}`, async ({ meetingPages }, testInfo) => {
    const host = await meetingPages.newPage();
    const guest = await meetingPages.newPage();
    const second = quality === "fluid" ? await meetingPages.newPage() : undefined;
    const viewers = second ? [guest, second] : [guest];
    const pages = [host, ...viewers];
    await Promise.all(pages.map((page) => instrument(page, width, height)));
    await guest.setViewportSize(quality === "ultra" ? { width: 2560, height: 1440 } : { width: 1920, height: 1080 });
    if (second) await second.setViewportSize({ width: 960, height: 720 });
    await create(host, meetingPages.rooms, "Apresentador de desempenho");
    const link = await invite(host);
    await join(guest, link, "Espectador de desempenho", true);
    if (second) await join(second, link, "Segundo espectador de desempenho");
    await enableMic(host);
    await profile(host).selectOption(quality);
    await share(host);
    await Promise.all(viewers.map(receive));
    const observed = await performanceSnapshot(host);
    expect(observed.capture).toMatchObject({ width, height, frameRate: fps });
    const windows: { phase: string; samples: ReturnType<typeof interval>[][] }[] = [];
    async function measure(phase: string, count = 3) {
      const samples = [];
      let before = await Promise.all(pages.map(performanceSnapshot));
      for (let index = 0; index < count; index++) {
        await delay(2500);
        const after = await Promise.all(pages.map(performanceSnapshot));
        samples.push(after.map((entry, page) => interval(before[page], entry)));
        before = after;
      }
      windows.push({ phase, samples });
      return samples;
    }
    await delay(2000);
    const normal = await measure("movimento · convencional");
    await guest.getByRole("button", { name: "Tela cheia", exact: true }).click();
    await expect(guest.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
    await delay(2000);
    const fullscreen = await measure("movimento · tela cheia");
    if (quality === "sharp") {
      await guest.getByRole("button", { name: "Sair da tela cheia" }).click();
      const cdp = await guest.context().newCDPSession(guest);
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 2, mobile: false });
      try {
        await expect.poll(() => guest.evaluate(() => devicePixelRatio)).toBe(2);
        await delay(2000);
        await measure("movimento · convencional · DPR 2", 2);
      } finally {
        await cdp.send("Emulation.clearDeviceMetricsOverride");
        await cdp.detach();
      }
    }
    await host.evaluate(() => { window.screenTest.scene = "static"; });
    await measure("texto, planilha e desenho · estático", 2);

    const netem: { latency: number; packets: number; drops: number }[] = [];
    const liveKitPid = process.env.SE_CONNECT_TEST_LIVEKIT_PID;
    const recovery: { elapsedMs: number; width?: number; height?: number; fps?: number; audioPackets: (number | undefined)[][] }[] = [];
    if (second && liveKitPid) {
      test.setTimeout(180_000);
      await host.evaluate(() => { window.screenTest.scene = "motion"; });
      // Shape only the LiveKit container's outbound UDP media. HTTP signaling and the host are outside this queue.
      trafficControl(liveKitPid, "qdisc", "add", "dev", "eth0", "root", "handle", "1:", "prio",
        "bands", "3", "priomap", ...Array<string>(16).fill("0"));
      try {
        for (const latency of [60, 140]) {
          trafficControl(liveKitPid, "qdisc", "replace", "dev", "eth0", "parent", "1:3", "handle", "30:", "netem",
            "limit", "120", "delay", `${latency}ms`, "15ms", "loss", "2%", "rate", "1600kbit");
          if (latency === 60) trafficControl(liveKitPid, "filter", "add", "dev", "eth0", "protocol", "ip", "parent", "1:",
            "prio", "1", "u32", "match", "ip", "protocol", "17", "0xff", "match", "ip", "sport", "7882", "0xffff", "flowid", "1:3");
          await delay(2000);
          const before = netemCounters(liveKitPid);
          await measure(`rede · ${latency} ms configurados · 1,6 Mbit/s · 2% de perda`, 2);
          const after = netemCounters(liveKitPid);
          netem.push({ latency, packets: after.packets - before.packets, drops: after.drops - before.drops });
        }
      } finally {
        trafficControl(liveKitPid, "qdisc", "del", "dev", "eth0", "root", "handle", "1:");
      }
      const restored = performance.now();
      let before = await Promise.all(pages.map(performanceSnapshot));
      const samples = [];
      for (let window = 0; window < 20; window++) {
        await delay(window < 10 ? 1_000 : 5_000);
        const after = await Promise.all(pages.map(performanceSnapshot));
        const sample = after.map((entry, index) => interval(before[index], entry));
        samples.push(sample);
        before = after;
        const received = sample[1].streams.filter(({ kind, type, fps }) => kind === "video" && type === "inbound-rtp" && (fps ?? 0) > 0)
          .sort((a, b) => b.width * b.height - a.width * a.height)[0];
        recovery.push({ elapsedMs: Math.round(performance.now() - restored), width: received?.width,
          height: received?.height, fps: received?.fps, audioPackets: sample.map(({ streams }) =>
            streams.filter(({ kind }) => kind === "audio").map(({ audioPackets }) => audioPackets)) });
      }
      windows.push({ phase: "rede · após remoção da restrição", samples });
      console.log("Recuperação sintética NetEm", JSON.stringify(recovery));
    }

    const report = { quality, requested: { width, height, fps }, windows, netem, recovery };
    const reportPath = testInfo.outputPath(`streaming-${quality}.json`);
    await mkdir(testInfo.outputDir, { recursive: true });
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    await testInfo.attach(`streaming-${quality}`, { path: reportPath, contentType: "application/json" });
    for (const { phase, samples } of windows) {
      const summary = pages.map((_, index) => {
        const windows = samples.map((sample) => sample[index]);
        const video = windows.map(({ streams }) => streams
          .filter((entry) => entry.kind === "video" && entry.type === (index ? "inbound-rtp" : "outbound-rtp") && (entry.fps ?? 0) > 0)
          .sort((a, b) => b.width * b.height - a.width * a.height)[0]);
        const range = (values: (number | undefined)[]) => {
          const known = values.filter((value) => value !== undefined);
          return known.length ? { mean: known.reduce((sum, value) => sum + value, 0) / known.length, min: Math.min(...known), max: Math.max(...known) } : undefined;
        };
        return {
          element: windows.at(-1)?.element, viewport: windows.at(-1)?.viewport, dpr: windows.at(-1)?.dpr,
          dimensions: video.map((entry) => entry && [entry.width, entry.height]),
          captureFps: range(windows.map(({ streams }) => streams.find(({ type }) => type === "media-source")?.fps)),
          generatedFps: range(windows.map(({ generatedFps }) => generatedFps)),
          rtpFps: range(video.map((entry) => entry?.fps)), kbps: range(video.map((entry) => entry?.kbps)),
          loss: video.map((entry) => entry?.loss), dropped: video.map((entry) => entry?.dropped),
          rtt: range(video.map((entry) => entry?.rtt)),
          audioPackets: windows.map(({ streams }) => streams.filter(({ kind }) => kind === "audio").map(({ audioPackets }) => audioPackets)),
        };
      });
      console.log("Desempenho sintético", JSON.stringify({ quality, phase, summary }));
    }
    if (netem.length) {
      console.log("Rede sintética NetEm", JSON.stringify(netem));
      for (const { packets, drops } of netem) {
        expect(packets, "pacotes UDP de mídia que passaram pelo NetEm").toBeGreaterThan(0);
        expect(drops, "pacotes descartados pelo NetEm durante a janela").toBeGreaterThan(0);
      }
    }

    expect(fullscreen[0][1].element?.[0] ?? 0).toBeGreaterThan(normal[0][1].element?.[0] ?? 0);
    for (const samples of [normal, fullscreen]) {
      expect(samples.some((sample) => sample[1].streams.some(({ codec, fps }) => codec === "video/VP8" && (fps ?? 0) > 0))).toBe(true);
    }
    const audioWindows = windows.filter(({ phase }) => phase.startsWith("movimento") || phase.startsWith("rede"));
    for (const { samples } of audioWindows) {
      for (const page of [0, 1]) {
        expect(samples.some((sample) => sample[page].streams.some(({ audioPackets }) => (audioPackets ?? 0) > 0))).toBe(true);
      }
    }
  });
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

test("preserva apresentação, áudio e chat após interrupção de sinalização do apresentador", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  const signaling = await controlSignaling(host);
  await Promise.all([instrument(host, 1280, 720), instrument(guest, 1280, 720)]);
  const id = await create(host, meetingPages.rooms, "Apresentador de reconexão de teste");
  await join(guest, await invite(host), "Ouvinte de reconexão de teste");
  await enableMic(host);
  await enableMic(guest);
  await share(host);
  await receive(guest);
  const editor = (page: Page) => page.getByRole("textbox", { name: "Mensagem", exact: true });
  const send = (page: Page) => page.getByRole("button", { name: "Enviar mensagem", exact: true });
  await editor(guest).fill("Mensagem anterior de teste");
  await send(guest).click();
  await expect(host.getByText("Mensagem anterior de teste")).toBeVisible();
  await editor(host).fill("Rascunho de reconexão de teste");
  const admin = liveKitAdmin(readLiveKitConfig());
  const publications = async () => (await admin.listParticipants(id)).map(({ identity, tracks }) =>
    ({ identity, sources: tracks.map(({ source }) => source).sort() })).sort((a, b) => a.identity.localeCompare(b.identity));
  await expect.poll(async () => (await publications()).flatMap(({ sources }) => sources).sort())
    .toEqual([TrackSource.MICROPHONE, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE].sort());
  const before = await publications();
  try {
    await signaling.interrupt();
    await expect(connection(host)).toHaveText("Reconectando…");
    await expect(host.getByText("Restabelecendo a sinalização da reunião.")).toBeVisible();
    await expect(send(host)).toBeDisabled();
    await expect(editor(host)).toHaveValue("Rascunho de reconexão de teste");
    await expect(host.getByText("Mensagem anterior de teste")).toBeVisible();
    await expect(start(guest)).toBeDisabled();
    await receive(guest);
    for (const width of [320, 375, 768, 1024, 1440, 1920]) {
      await host.setViewportSize({ width, height: 812 });
      await expect.poll(() => host.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  } finally {
    signaling.restore();
  }
  await connected(host);
  await expect.poll(publications).toEqual(before);
  await receive(guest);
  for (const page of [host, guest]) {
    const packets = (await mediaStats(page, "audio", "inbound-rtp"))?.packets ?? 0;
    await expect.poll(async () => (await mediaStats(page, "audio", "inbound-rtp"))?.packets ?? 0).toBeGreaterThan(packets);
  }
  expect(await host.evaluate(() => window.screenTest.captures.length)).toBe(1);
  await send(host).click();
  await expect(guest.getByText("Rascunho de reconexão de teste")).toBeVisible();
  await stop(host).click();
  await expect(start(guest)).toBeEnabled();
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
  const admin = liveKitAdmin(readLiveKitConfig());
  async function expectPermissions(screenPublished: boolean) {
    await expect.poll(async () => (await admin.listParticipants(id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ permission }) => ({
        canPublishData: permission?.canPublishData,
        canUpdateMetadata: permission?.canUpdateMetadata,
        sources: permission?.canPublishSources,
      })),
    ).toEqual([
      { canPublishData: true, canUpdateMetadata: false,
        sources: screenPublished ? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE] : [TrackSource.MICROPHONE] },
      { canPublishData: true, canUpdateMetadata: false, sources: [TrackSource.MICROPHONE] },
    ]);
  }
  async function exchangeChat(phase: string) {
    for (const [sender, receiver] of [[host, guest], [guest, host]]) {
      const label = sender === host ? "Mensagem do apresentador" : "Resposta do espectador";
      const text = `${label} ${phase} · dados de teste`;
      const editor = sender.getByRole("textbox", { name: "Mensagem", exact: true });
      await editor.fill(text);
      await editor.press("Enter");
      await expect(receiver.getByRole("log", { name: "Mensagens da reunião" }).getByText(text)).toBeVisible();
    }
  }

  await expectPermissions(false);
  await exchangeChat("antes da apresentação");
  await profile(host).selectOption("sharp");
  await start(host).click();
  await expect(choose(host)).toBeEnabled();
  await expectPermissions(false);
  await choose(host).click();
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
  expect(captured).toMatchObject({
    settings: { width: 2560, height: 1440, frameRate: 30 },
    videoConstraints: { width: { max: 2560 }, height: { max: 1440 }, frameRate: { max: 30 } },
    audio: false, hint: "detail",
  });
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
  await expectPermissions(true);
  await exchangeChat("durante a apresentação");
  await receive(guest);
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
  await expect(guest.getByText("Recebido", { exact: true })).toBeVisible();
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
  await expectPermissions(false);
  await exchangeChat("depois da apresentação");
  expect(await host.evaluate(() => window.screenTest.captures[0].track.readyState)).toBe("ended");

  await profile(host).selectOption("economical");
  await share(host);
  await video(guest).scrollIntoViewIfNeeded();
  await receive(guest);
  await host.evaluate(() => {
    const track = window.screenTest.captures.at(-1)!.track;
    track.stop();
    track.dispatchEvent(new Event("ended")); // Emulate the browser-owned end-capture control.
  });
  await expect(waiting(guest)).toBeVisible();
  await expect(host.getByRole("status", { name: "Estado do compartilhamento" })).toContainText("encerrado pelo navegador");
});

test("mantém os mesmos controles acessíveis na tela cheia nativa e na ampliação local", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  await Promise.all([instrument(host, 1280, 720), instrument(guest)]);
  await guest.setViewportSize({ width: 1440, height: 900 });
  await create(host, meetingPages.rooms, "Apresentador de teste da barra");
  await join(guest, await invite(host), "Espectador de teste da barra");
  await profile(host).selectOption("economical");
  await start(host).click();
  await expect(choose(host)).toHaveAttribute("data-active", "true");
  await choose(host).click();
  await expect(stop(host)).toHaveAttribute("data-active", "true");
  await receive(guest);

  const controls = guest.getByRole("group", { name: "Controles da reunião" });
  const original = (await controls.elementHandle())!;
  const expand = guest.getByRole("button", { name: "Tela cheia", exact: true });
  const exit = guest.getByRole("button", { name: "Sair da tela cheia" });
  await expand.click();
  await expect(exit).toBeVisible();
  await expect.poll(() => controls.evaluate((element) => document.fullscreenElement?.contains(element))).toBe(true);
  expect(await controls.evaluate((element, previous) => element === previous, original)).toBe(true);
  await expect(controls.getByRole("button")).toHaveCount(6);
  const microphone = controls.getByRole("button", { name: "Microfone" });
  await microphone.focus();
  await guest.keyboard.press("Space");
  await expect(microphone).toHaveAttribute("aria-pressed", "true");
  await microphone.click();
  await expect(microphone).toHaveAttribute("aria-pressed", "false");
  await expect(controls.getByRole("button", { name: "Compartilhar tela" })).toBeDisabled();
  await microphone.focus();
  for (const name of ["Ocultar painel de chat", "Copiar convite", "Configurações de áudio", "Sair da reunião"]) {
    await guest.keyboard.press("Tab");
    await expect(controls.getByRole("button", { name, exact: true })).toBeFocused();
  }

  await controls.getByRole("button", { name: "Ocultar painel de chat" }).click();
  const editor = host.getByRole("textbox", { name: "Mensagem", exact: true });
  await editor.fill("Mensagem sintética de teste em tela cheia");
  await editor.press("Enter");
  await controls.getByRole("button", { name: "Abrir painel de chat, 1 mensagem não lida" }).click();
  await expect(guest.getByRole("textbox", { name: "Mensagem", exact: true })).toBeFocused();
  await expect(guest.getByRole("log").getByText("Mensagem sintética de teste em tela cheia", { exact: true })).toBeVisible();

  const settings = controls.getByRole("button", { name: "Configurações de áudio" });
  await settings.focus();
  await guest.keyboard.press("Enter");
  await expect(settings).toHaveAttribute("aria-expanded", "true");
  const panel = guest.getByRole("region", { name: "Configurações de áudio" });
  const dockBox = (await controls.boundingBox())!;
  const panelBox = (await panel.boundingBox())!;
  expect(panelBox.y + panelBox.height).toBeLessThan(dockBox.y);
  await panel.getByRole("combobox", { name: "Microfone" }).focus();
  await guest.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(settings).toBeFocused();

  await mkdir("artifacts/stage10.1/depois", { recursive: true });
  await guest.screenshot({ path: "artifacts/stage10.1/depois/tela-cheia-1440.png", caret: "initial" });
  await exit.click();
  await expect(expand).toBeVisible();

  await guest.setViewportSize({ width: 320, height: 640 });
  await expand.evaluate((button) => {
    const room = button.closest<HTMLElement>(".room-window")!;
    Object.defineProperty(room, "requestFullscreen", {
      value: () => Promise.reject(new DOMException("Tela cheia indisponível no teste", "NotAllowedError")),
    });
  });
  await expand.click();
  const dialog = guest.getByRole("dialog", { name: "Sala de reunião" });
  await expect(dialog.getByRole("group", { name: "Controles da reunião" }).getByRole("button")).toHaveCount(6);
  expect(await controls.evaluate((element, previous) => element === previous, original)).toBe(true);
  await expect(exit).toBeFocused();
  await guest.screenshot({ path: "artifacts/stage10.1/depois/ampliacao-320.png", caret: "initial" });
  await guest.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(expand).toBeFocused();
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
