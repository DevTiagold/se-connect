"use client";

import { Maximize, Minimize, Monitor } from "lucide-react";
import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { screenProfiles, type Presentation } from "@/lib/meeting-screen";
import { readPresentationStats, type VideoMeasurement } from "@/lib/presentation-stats";
import type { Track } from "livekit-client";

function formatVideo({ width, height, fps }: VideoMeasurement) {
  const dimensions = width && height ? `${width} × ${height}` : "dimensões indisponíveis";
  return `${dimensions} · ${fps === undefined ? "FPS indisponível" : `${fps.toFixed(1).replace(".", ",")} FPS`}`;
}

function PresentationStats({ presentation, track, video }: {
  presentation: Presentation;
  track: Track;
  video: RefObject<HTMLVideoElement | null>;
}) {
  const { local } = presentation;
  const [open, setOpen] = useState(false);
  const [sample, setSample] = useState<ReturnType<typeof readPresentationStats>>();
  const [viewport, setViewport] = useState<string>();

  useEffect(() => {
    if (!open) return;
    let active = true;
    let reading = false;
    let previous: RTCStatsReport | undefined;
    async function read() {
      if (reading) return;
      reading = true;
      try {
        const report = await track.getRTCStatsReport();
        if (!active) return;
        const box = local ? undefined : video.current?.getBoundingClientRect();
        if (box) setViewport(`${Math.round(box.width)} × ${Math.round(box.height)} px CSS · janela ${window.innerWidth} × ${window.innerHeight} · DPR ${window.devicePixelRatio}`);
        setSample(report ? readPresentationStats(report, previous, local) : undefined);
        previous = report;
      } catch {
        if (active) setSample(undefined);
        previous = undefined;
      } finally {
        reading = false;
      }
    }
    void read();
    const timer = window.setInterval(read, 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [local, open, track, video]);

  const requested = local ? screenProfiles[presentation.profile] : undefined;
  const settings = local && open ? track.mediaStreamTrack?.getSettings() : undefined;
  const captured = sample?.captured;
  const metrics = [
    requested && ["Solicitado (teto)", formatVideo(requested)],
    local && ["Captura", formatVideo({ width: captured?.width ?? settings?.width, height: captured?.height ?? settings?.height, fps: captured?.fps })],
    settings?.frameRate !== undefined && ["FPS configurado na origem", settings.frameRate.toFixed(1).replace(".", ",")],
    sample && [local ? "Codificado" : "Recebido", formatVideo(sample.video)],
    sample?.bitrate !== undefined && [local ? "Bitrate total de vídeo" : "Bitrate recebido", `${Math.round(sample.bitrate / 1000)} kbps`],
    sample?.loss !== undefined && ["Pacotes perdidos", sample.loss],
    sample?.dropped !== undefined && ["Quadros descartados", sample.dropped],
    sample?.processingMs !== undefined && [local ? "Codificação por quadro" : "Decodificação por quadro", `${sample.processingMs.toFixed(1).replace(".", ",")} ms`],
    sample?.limitation === "cpu" && ["Limitação do codificador", "CPU"],
    sample?.limitation === "bandwidth" && ["Limitação do codificador", "Largura de banda"],
    sample?.rtt !== undefined && ["RTT", `${Math.round(sample.rtt * 1000)} ms`],
    !local && viewport && ["Exibição", viewport],
  ];

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="max-h-[25vh] overflow-auto text-sm text-room-muted">
      <summary className="focus-ring w-fit cursor-pointer rounded">Métricas da apresentação</summary>
      {open && <>
        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {metrics.map((metric) => metric && <div key={metric[0]}>
            <dt className="inline font-medium">{metric[0]}</dt>{" "}
            <dd className="inline">{metric[1]}</dd>
          </div>)}
        </dl>
        {!sample && <p>Aguardando estatísticas RTP…</p>}
      </>}
    </details>
  );
}

function SharedVideo({ track, video }: { track: Track; video: RefObject<HTMLVideoElement | null> }) {
  useEffect(() => {
    const element = video.current!;
    track.attach(element);
    return () => {
      track.detach(element);
      element.srcObject = null;
    };
  }, [track, video]);
  return <video ref={video} muted autoPlay playsInline aria-label="Vídeo da tela compartilhada"
    className="h-full max-h-full w-full object-contain" />;
}

type PresentationMode = "native" | "expanded";

type PresentationStageProps = {
  presentation?: Presentation;
  fullscreenRoot?: RefObject<HTMLDivElement | null>;
  onModeChange?: (mode?: PresentationMode) => void;
};

function ActivePresentation({ presentation, fullscreenRoot, onModeChange }: PresentationStageProps & { presentation: Presentation }) {
  const stage = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const enlarged = fullscreen || expanded;

  useEffect(() => {
    const element = fullscreenRoot?.current ?? stage.current;
    let ownsFullscreen = false;
    const update = () => {
      const active = document.fullscreenElement === element;
      if (!active && !ownsFullscreen) return;
      ownsFullscreen = active;
      setFullscreen(active);
      onModeChange?.(active ? "native" : undefined);
    };
    document.addEventListener("fullscreenchange", update);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      if (element && document.fullscreenElement === element) void document.exitFullscreen().catch(() => {});
      onModeChange?.(undefined);
    };
  }, [fullscreenRoot, onModeChange]);

  useEffect(() => {
    if (!expanded) return;
    expandButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setExpanded(false);
        onModeChange?.(undefined);
        if (presentation.track) expandButton.current?.focus();
        else stage.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const element = fullscreenRoot?.current ?? stage.current;
      const items = [...(element?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]',
      ) ?? [])].filter((item) => !item.closest("[hidden], [inert]") &&
        (!item.closest("details:not([open])") || item.matches("summary")));
      const first = items[0];
      const last = items.at(-1);
      if (first && last && (!element?.contains(document.activeElement) ||
        (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [expanded, fullscreenRoot, onModeChange, presentation.track]);

  async function toggleFullscreen() {
    const element = fullscreenRoot?.current ?? stage.current;
    if (!element) return;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen().catch(() => {});
    } else if (expanded) {
      setExpanded(false);
      onModeChange?.(undefined);
      if (!presentation.track) stage.current?.focus();
    } else {
      try {
        if (document.fullscreenEnabled && element.requestFullscreen) {
          await element.requestFullscreen();
          return;
        }
      } catch { /* Keep the in-page presentation available if the browser refuses fullscreen. */ }
      if (!stage.current?.isConnected) return;
      setExpanded(true);
      onModeChange?.("expanded");
    }
  }

  const standaloneExpanded = expanded && !fullscreenRoot;
  return (
    <section ref={stage} tabIndex={-1} aria-label="Tela compartilhada" role={standaloneExpanded ? "dialog" : undefined}
      aria-modal={standaloneExpanded || undefined}
      className={`flex min-w-0 flex-col bg-ink ${enlarged ? "min-h-0 gap-2 p-2 sm:gap-3 sm:p-4" :
        "min-h-60 gap-3 rounded-2xl border border-room-line p-3 sm:p-4"} ${standaloneExpanded ? "fixed inset-0 z-50" : ""}`}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
          {presentation.local ? "Você está apresentando" : presentation.name + " está apresentando"}
        </p>
        {(presentation.track || enlarged) && <IconButton ref={expandButton}
          label={enlarged ? "Sair da tela cheia" : "Tela cheia"} variant="secondary"
          icon={enlarged ? <Minimize aria-hidden="true" className="size-5" /> : <Maximize aria-hidden="true" className="size-5" />}
          onClick={() => void toggleFullscreen()} />}
      </div>
      <div className={`min-h-0 overflow-hidden rounded-xl bg-black ${enlarged ? "flex-1" : "aspect-video"}`}>
        {presentation.track ? <SharedVideo track={presentation.track} video={video} />
          : <p className="grid h-full place-items-center p-4 text-center text-sm text-room-muted">Carregando apresentação…</p>}
      </div>
      {presentation.track && <PresentationStats key={presentation.track.mediaStreamTrack?.id}
        track={presentation.track} presentation={presentation} video={video} />}
    </section>
  );
}

export const PresentationStage = memo(function PresentationStage({ presentation, ...fullscreen }: PresentationStageProps) {
  if (presentation) return <ActivePresentation presentation={presentation} {...fullscreen} />;
  return (
    <section aria-label="Tela compartilhada" className="grid min-h-60 min-w-0 place-content-center justify-items-center gap-4 rounded-2xl border border-room-line bg-room-panel/40 p-5 text-center md:min-h-96">
      <span className="grid size-16 place-items-center rounded-2xl border border-room-line bg-room-panel text-room-muted">
        <Monitor aria-hidden="true" className="size-8" />
      </span>
      <h2 className="text-lg font-semibold sm:text-xl">Nenhuma tela compartilhada.</h2>
    </section>
  );
});
