type VideoStats = RTCStats & {
  kind?: string;
  mediaType?: string;
  width?: number;
  height?: number;
  frameWidth?: number;
  frameHeight?: number;
  frames?: number;
  framesPerSecond?: number;
  framesEncoded?: number;
  framesDecoded?: number;
  framesDropped?: number;
  bytesSent?: number;
  bytesReceived?: number;
  packetsLost?: number;
  totalEncodeTime?: number;
  totalDecodeTime?: number;
  qualityLimitationReason?: string;
  active?: boolean;
  remoteId?: string;
  roundTripTime?: number;
  selectedCandidatePairId?: string;
  currentRoundTripTime?: number;
};

export type VideoMeasurement = { width?: number; height?: number; fps?: number };

function delta(stats: VideoStats, previous: VideoStats | undefined, field: keyof VideoStats) {
  const current = stats[field];
  const before = previous?.[field];
  if (typeof current === "number" && typeof before === "number" && current >= before) return current - before;
}

function perSecond(stats: VideoStats, previous: VideoStats | undefined, field: keyof VideoStats) {
  const change = delta(stats, previous, field);
  const elapsed = stats.timestamp - (previous?.timestamp ?? stats.timestamp);
  if (change !== undefined && elapsed > 0) return 1_000 * change / elapsed;
}

export function readPresentationStats(report: RTCStatsReport | undefined, previous: RTCStatsReport | undefined, local: boolean) {
  const entries = [...(report?.values() ?? [])] as VideoStats[];
  const type = local ? "outbound-rtp" : "inbound-rtp";
  const bytes = local ? "bytesSent" : "bytesReceived";
  const frames = local ? "framesEncoded" : "framesDecoded";
  const video = entries.filter((entry) => (entry.kind ?? entry.mediaType) === "video");
  const layers = video.filter((entry) => entry.type === type);
  const measured = layers.map((entry) => {
    const before = previous?.get(entry.id) as VideoStats | undefined;
    const framesChanged = delta(entry, before, frames);
    const timeChanged = delta(entry, before, local ? "totalEncodeTime" : "totalDecodeTime");
    return {
      entry,
      fps: perSecond(entry, before, frames) ?? entry.framesPerSecond,
      bitrate: perSecond(entry, before, bytes),
      processingMs: framesChanged && timeChanged !== undefined ? 1_000 * timeChanged / framesChanged : undefined,
    };
  });
  const active = measured.filter(({ entry, fps }) =>
    entry.active !== false && entry.frameWidth && entry.frameHeight && (fps === undefined || fps > 0),
  ).sort((a, b) => b.entry.frameWidth! * b.entry.frameHeight! - a.entry.frameWidth! * a.entry.frameHeight!);
  // A static share can legitimately produce zero new frames. Retain the last received dimensions.
  const selected = active[0] ?? measured.find(({ entry }) =>
    entry.active !== false && entry.frameWidth && entry.frameHeight,
  );
  const stream = selected?.entry;
  const source = video.find((entry) => entry.type === "media-source");
  const remote = stream?.remoteId ? report?.get(stream.remoteId) as VideoStats | undefined : undefined;
  const transport = entries.find((entry) => entry.type === "transport" && entry.selectedCandidatePairId);
  const pair = transport && report?.get(transport.selectedCandidatePairId!) as VideoStats | undefined;
  const rates = measured.flatMap(({ bitrate }) => bitrate === undefined ? [] : [bitrate * 8]);

  return {
    captured: source && {
      width: source.width, height: source.height,
      fps: perSecond(source, previous?.get(source.id), "frames") ?? source.framesPerSecond,
    },
    video: { width: stream?.frameWidth, height: stream?.frameHeight, fps: selected?.fps },
    bitrate: rates.length ? rates.reduce((sum, rate) => sum + rate, 0) : undefined,
    loss: local ? remote?.packetsLost : stream?.packetsLost,
    dropped: stream?.framesDropped,
    processingMs: selected?.processingMs,
    limitation: stream?.qualityLimitationReason,
    rtt: remote?.roundTripTime ?? pair?.currentRoundTripTime,
  };
}
