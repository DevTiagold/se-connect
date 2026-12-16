import { expect, test } from "@playwright/test";
import { connected, connection, controlSignaling, create, invite, join } from "../integration/meeting-browser";
import { instrument } from "../integration/synthetic-screen";

const signalURL = process.env.SE_CONNECT_TEST_SIGNAL_URL ?? "https://rtc.localhost:3443";
const profiles = [
  ["economical", "Econômico", 1280, 720, 30],
  ["balanced", "Equilibrado", 1920, 1080, 30],
  ["fluid", "Alta fluidez", 1920, 1080, 60],
  ["sharp", "Alta nitidez", 2560, 1440, 30],
  ["ultra", "Ultra HD", 3840, 2160, 30],
] as const;

for (const [id, label, width, height, fps] of profiles) {
  test(`produz e recebe vídeo VP8 de fonte sintética no perfil ${label}`, async ({ browser, baseURL }) => {
    const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
    const [host, guest] = await Promise.all(contexts.map((context) => context.newPage()));
    try {
      await Promise.all([instrument(host, width, height), instrument(guest)]);
      const signaling = await controlSignaling(guest, signalURL.replace(/^https:/, "wss:"));
      await create(host, new Set(), "Apresentador de teste");
      await join(guest, await invite(host), "Espectador de teste");
      const quality = host.getByRole("combobox", { name: "Qualidade da tela" });
      await quality.selectOption(id);
      const present = host.getByRole("button", { name: "Compartilhar tela", exact: true });
      await present.click();
      await expect(guest.getByRole("button", { name: "Compartilhar tela", exact: true })).toBeDisabled();
      await host.getByRole("button", { name: "Selecionar tela", exact: true }).click();
      expect(await host.evaluate(() => window.screenTest.captures[0].options.video)).toMatchObject({
        width: { max: width }, height: { max: height }, frameRate: { max: fps },
      });

      const video = guest.getByLabel("Vídeo da tela compartilhada");
      await expect(video).toBeVisible();
      await expect.poll(() => guest.evaluate(async () => {
        for (const peer of window.screenTest.peers) {
          const stats = await peer.getStats();
          for (const track of stats.values()) {
            if (track.type === "inbound-rtp" && track.kind === "video" && track.framesDecoded > 0) {
              return stats.get(track.codecId)?.mimeType;
            }
          }
        }
      }), { timeout: 25_000 }).toBe("video/VP8");
      await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBeGreaterThan(0);
      const decoded = await video.evaluate((element: HTMLVideoElement) => [element.videoWidth, element.videoHeight]);
      console.log(`${label}: fonte sintética ${width}x${height}@${fps}, vídeo recebido ${decoded.join("x")}`);

      if (id === "balanced") {
        const microphone = host.getByRole("button", { name: "Microfone", exact: true });
        await microphone.click();
        await expect(microphone).toHaveAttribute("aria-pressed", "true");
        await expect.poll(() => guest.evaluate(async () => {
          for (const peer of window.screenTest.peers) {
            const stats = await peer.getStats();
            for (const track of stats.values()) {
              if (track.type === "inbound-rtp" && track.kind === "audio" && track.packetsReceived > 0) {
                return stats.get(track.codecId)?.mimeType;
              }
            }
          }
        }), { timeout: 15_000 }).toBe("audio/opus");

        const message = "Áudio, vídeo e chat de teste";
        const editor = host.getByRole("textbox", { name: "Mensagem", exact: true });
        await editor.fill(message);
        await editor.press("Enter");
        await expect(guest.getByRole("log").getByText(message)).toBeVisible();
        await guest.getByText("Métricas da apresentação").click();
        await expect(guest.getByText("Bitrate recebido", { exact: true })).toBeVisible();
        await guest.getByRole("button", { name: "Tela cheia", exact: true }).click();
        await expect(guest.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
        const controls = guest.getByRole("group", { name: "Controles da reunião" });
        await expect(controls.getByRole("button")).toHaveCount(6);
        expect(await controls.evaluate((element) => getComputedStyle(element.closest("footer")!).position)).toBe("fixed");
        await guest.getByRole("button", { name: "Sair da tela cheia" }).click();

        await signaling.interrupt();
        await expect(connection(guest)).not.toHaveText("Conectado");
        signaling.restore();
        await connected(guest);
        await expect(video).toBeVisible();
      }

      await host.getByRole("button", { name: "Parar compartilhamento", exact: true }).click();
      await expect(video).toHaveCount(0);
      await expect.poll(() => host.evaluate(() => window.screenTest.captures[0].track.readyState)).toBe("ended");
      await expect(guest.getByRole("button", { name: "Compartilhar tela", exact: true })).toBeEnabled();
      host.once("dialog", (dialog) => dialog.accept());
      await host.getByRole("button", { name: "Encerrar reunião" }).click();
      await expect(guest.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}
