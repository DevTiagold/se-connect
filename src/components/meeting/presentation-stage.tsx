"use client";

import { Maximize, Minimize, Monitor } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import type { Presentation } from "@/lib/meeting-screen";
import type { Track } from "livekit-client";

type Observation = { width?: number; height?: number; fps?: number; bitrate: number; loss?: number };

function PresentationStats({ track, local }: { track: Track; local: boolean }) {
  const [open, setOpen] = useState(false);
  const [sample, setSample] = useState<Observation>();

  useEffect(() => {
    if (!open) return;
    let active = true;
    let reading = false;
    async function read() {
      if (reading) return;
      reading = true;
      try {
        const report = await track.getRTCStatsReport();
        const video = [...(report?.values() ?? [])].filter((entry) =>
          entry.type === (local ? "outbound-rtp" : "inbound-rtp") && (entry.kind ?? entry.mediaType) === "video" && entry.frameWidth,
        ).sort((a, b) => b.frameWidth * b.frameHeight - a.frameWidth * a.frameHeight)[0];
        const loss = local && video?.remoteId ? report?.get(video.remoteId)?.packetsLost : video?.packetsLost;
        if (active) setSample({
          width: video?.frameWidth, height: video?.frameHeight, fps: video?.framesPerSecond,
          bitrate: track.currentBitrate, loss,
        });
      } catch {
        if (active) setSample(undefined);
      } finally {
        reading = false;
      }
    }
    void read();
    const timer = window.setInterval(read, 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [local, open, track]);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="text-sm text-room-muted">
      <summary className="focus-ring w-fit cursor-pointer rounded">Métricas da apresentação</summary>
      {sample ? (
        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <div><dt className="inline">{local ? "Enviado" : "Recebido"} </dt><dd className="inline">
            {sample.width && sample.height ? `${sample.width} × ${sample.height}` : "dimensões aguardando dados"}
            {sample.fps !== undefined && ` · ${sample.fps} FPS`}
          </dd></div>
          {local && <div><dt className="inline">Captura </dt><dd className="inline">
            {(() => {
              const { width, height, frameRate } = track.mediaStreamTrack.getSettings();
              return width && height ? `${width} × ${height}${frameRate ? ` · ${Math.round(frameRate)} FPS` : ""}` : "aguardando dados";
            })()}
          </dd></div>}
          <div><dt className="inline">Bitrate </dt><dd className="inline">{Math.round(sample.bitrate / 1000)} kbps</dd></div>
          {sample.loss !== undefined && <div><dt className="inline">Pacotes perdidos </dt><dd className="inline">{sample.loss}</dd></div>}
        </dl>
      ) : <p>Aguardando métricas do navegador…</p>}
    </details>
  );
}

function SharedVideo({ track }: { track: Track }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current!;
    track.attach(element);
    return () => {
      track.detach(element);
      element.srcObject = null;
    };
  }, [track]);
  return <video ref={video} muted autoPlay playsInline aria-label="Vídeo da tela compartilhada"
    className="h-full max-h-full w-full object-contain" />;
}

function ActivePresentation({ presentation }: { presentation: Presentation }) {
  const stage = useRef<HTMLElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const enlarged = fullscreen || expanded;

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    expandButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
      if (event.key === "Tab") {
        event.preventDefault();
        expandButton.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [expanded]);

  async function toggleFullscreen() {
    const element = stage.current;
    if (!element) return;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen().catch(() => {});
    } else if (expanded) {
      setExpanded(false);
    } else {
      try {
        if (!document.fullscreenEnabled || !element.requestFullscreen) setExpanded(true);
        else await element.requestFullscreen();
      } catch {
        if (element.isConnected) setExpanded(true);
      }
    }
  }

  return (
    <section ref={stage} aria-label="Tela compartilhada" role={expanded ? "dialog" : undefined}
      aria-modal={expanded || undefined}
      className={`flex min-w-0 flex-col gap-3 bg-ink p-3 sm:p-4 ${expanded ? "fixed inset-0 z-50" : "min-h-60 rounded-2xl border border-room-line"}`}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
          {presentation.local ? "Você está apresentando" : presentation.name + " está apresentando"}
        </p>
        {presentation.track && <IconButton ref={expandButton}
          label={enlarged ? "Sair da tela cheia" : "Tela cheia"} variant="secondary"
          icon={enlarged ? <Minimize aria-hidden="true" className="size-5" /> : <Maximize aria-hidden="true" className="size-5" />}
          onClick={() => void toggleFullscreen()} />}
      </div>
      <div className={`min-h-0 overflow-hidden rounded-xl bg-black ${enlarged ? "flex-1" : "aspect-video"}`}>
        {presentation.track ? <SharedVideo track={presentation.track} />
          : <p className="grid h-full place-items-center p-4 text-center text-sm text-room-muted">Carregando apresentação…</p>}
      </div>
      {!enlarged && presentation.track && <PresentationStats track={presentation.track} local={presentation.local} />}
    </section>
  );
}

export function PresentationStage({ presentation }: { presentation?: Presentation }) {
  if (presentation) return <ActivePresentation presentation={presentation} />;
  return (
    <section aria-label="Tela compartilhada" className="grid min-h-60 min-w-0 place-content-center justify-items-center gap-4 rounded-2xl border border-room-line bg-room-panel/40 p-5 text-center md:min-h-96">
      <span className="grid size-16 place-items-center rounded-2xl border border-room-line bg-room-panel text-room-muted">
        <Monitor aria-hidden="true" className="size-8" />
      </span>
      <h2 className="text-lg font-semibold sm:text-xl">Nenhuma tela compartilhada.</h2>
    </section>
  );
}
