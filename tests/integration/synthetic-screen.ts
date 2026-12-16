import type { Page } from "@playwright/test";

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

export async function instrument(page: Page, width = 2560, height = 1440) {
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
