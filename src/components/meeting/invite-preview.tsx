"use client";

import { AudioLines, MicOff } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Header } from "@/components/brand/header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { normalizeName, validateName } from "@/lib/meeting-entry";
import { requestProof, roomApi, roomRequest, RoomRequestError } from "@/lib/room-client";
import { isRoomEnded, type RoomConnection, type RoomErrorCode } from "@/lib/room-contract";

export function InvitePreview({ roomId, onAdmission, onRoomEnded, focusName = false }: {
  roomId?: string;
  onAdmission?: (connection: RoomConnection, enableMicrophone: boolean) => void;
  onRoomEnded?: (code: RoomErrorCode) => void;
  focusName?: boolean;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);
  const [enableMicrophone, setEnableMicrophone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const submission = useRef<{ name: string; proof: string } | null>(null);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!roomId || !onAdmission || inFlight.current) return;
    const normalized = normalizeName(name);
    const validation = validateName(normalized);
    setName(normalized);
    setError(validation);
    setFeedback("");
    if (validation) {
      input.current?.focus();
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      if (submission.current?.name !== normalized) submission.current = { name: normalized, proof: requestProof() };
      const connection = await roomRequest<RoomConnection>(
        roomApi(roomId), { action: "join", ...submission.current }, AbortSignal.timeout(15_000),
      );
      onAdmission(connection, enableMicrophone);
    } catch (error) {
      if (error instanceof RoomRequestError && isRoomEnded(error.code)) onRoomEnded?.(error.code);
      setFeedback(error instanceof Error ? error.message : "Não foi possível entrar na reunião.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className="home-backdrop flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto grid w-full max-w-xl flex-1 items-center px-5 py-10 sm:px-8 sm:py-14">
        <Card className="home-card grid gap-6 p-5 sm:p-8" aria-labelledby="invite-title">
          <div>
            {!roomId && <Badge>Prévia de desenvolvimento</Badge>}
            <h1 id="invite-title" className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Você foi convidado!
            </h1>
            <p className="mt-2 text-base leading-relaxed text-muted">
              {roomId ? "Informe seu nome para entrar na reunião."
                : "Nesta prévia, você pode digitar seu nome. A entrada na reunião e os controles de áudio estão indisponíveis."}
            </p>
          </div>
          <form id="invite-form" noValidate onSubmit={join}>
            <Input ref={input} label="Seu nome" autoComplete="name" placeholder="Digite seu nome"
              value={name} error={error} autoFocus={focusName} required
              onChange={(event) => { setName(event.target.value); setError(undefined); setFeedback(""); }}
            />
          </form>
          {roomId ? (
            <label className="flex min-h-11 items-center gap-3 rounded-2xl border border-line bg-canvas p-4 text-sm font-semibold">
              <input type="checkbox" form="invite-form" checked={enableMicrophone} disabled={pending}
                onChange={(event) => setEnableMicrophone(event.target.checked)}
                className="focus-ring size-5 shrink-0 accent-brand" />
              Ativar microfone ao entrar
            </label>
          ) : <div className="grid gap-4 rounded-2xl border border-line bg-canvas p-4">
            <div>
              <label htmlFor="preview-microphone" className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <MicOff aria-hidden="true" className="size-4 text-muted" />
                Microfone
              </label>
              <select id="preview-microphone" disabled className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-muted">
                <option>Seleção indisponível</option>
              </select>
            </div>
            <div className="grid gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <AudioLines aria-hidden="true" className="size-4 text-muted" />
                Nível de áudio
              </p>
              <div aria-hidden="true" className="h-2 rounded-full bg-line" />
              <p className="text-sm text-muted">Indicador indisponível</p>
            </div>
          </div>}
          <Button type="submit" form="invite-form" disabled={!roomId} loading={pending}>
            {pending ? "Entrando na reunião…" : "Participar agora"}
          </Button>
          {feedback && <p role="status" className="text-sm font-medium text-danger">{feedback}</p>}
        </Card>
      </main>
    </div>
  );
}
