"use client";

import { Link2, Plus, UserRound } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { invalidInviteMessage, normalizeName, parseInvite, roomPath, validateName } from "@/lib/meeting-entry";
import { requestProof, roomApi, roomRequest } from "@/lib/room-client";

export function MeetingForm() {
  const [name, setName] = useState("");
  const [invite, setInvite] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [inviteError, setInviteError] = useState<string>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<"create" | "join">();
  const inFlight = useRef(false);
  const lastSubmission = useRef<{ key: string; proof: string } | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const inviteField = useRef<HTMLInputElement>(null);
  const joinButton = useRef<HTMLButtonElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const isJoining = (event.nativeEvent as SubmitEvent).submitter === joinButton.current;
    const trimmedName = normalizeName(name);
    const trimmedInvite = invite.trim();
    const nextNameError = validateName(trimmedName);
    const roomId = isJoining ? parseInvite(trimmedInvite, window.location.origin) : undefined;
    const nextInviteError = isJoining && !roomId
      ? (trimmedInvite ? invalidInviteMessage : "Informe o link ou código da reunião.")
      : undefined;

    setName(trimmedName);
    if (isJoining) setInvite(trimmedInvite);
    setNameError(nextNameError);
    setInviteError(nextInviteError);

    if (nextNameError || nextInviteError) {
      setMessage("");
      (nextNameError ? nameField : inviteField).current?.focus();
      return;
    }

    inFlight.current = true;
    setPending(isJoining ? "join" : "create");
    setMessage("");
    try {
      const key = JSON.stringify([trimmedName, roomId]);
      if (lastSubmission.current?.key !== key) lastSubmission.current = { key, proof: requestProof() };
      const credentials = { name: trimmedName, proof: lastSubmission.current.proof };
      const result = await roomRequest<{ roomId: string }>(
        roomId ? roomApi(roomId) : "/api/rooms",
        roomId ? { ...credentials, action: "join" } : credentials,
        AbortSignal.timeout(15_000),
      );
      window.location.assign(roomPath(result.roomId));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível acessar a reunião.");
      inFlight.current = false;
      setPending(undefined);
    }
  }

  return (
    <Card aria-labelledby="meeting-form-title" className="home-card relative p-5 sm:p-8">
      <h2 id="meeting-form-title" className="mb-6 text-xl font-semibold tracking-tight">Acesso à reunião</h2>
      <form noValidate onSubmit={handleSubmit} className="grid gap-4">
        <Input
          ref={nameField}
          label="Seu nome"
          autoComplete="name"
          placeholder="Digite seu nome"
          icon={<UserRound className="size-5" />}
          value={name}
          error={nameError}
          required
          onChange={(event) => {
            setName(event.target.value);
            setNameError(undefined);
            setMessage("");
          }}
        />
        <Button type="submit" loading={pending === "create"} disabled={pending === "join"} className="min-h-12 w-full">
          <Plus aria-hidden="true" className="size-5 shrink-0" />
          {pending === "create" ? "Criando reunião…" : "Criar reunião"}
        </Button>
        <div className="flex items-center gap-3 text-sm font-medium text-muted">
          <span aria-hidden="true" className="h-px flex-1 bg-line" />
          ou
          <span aria-hidden="true" className="h-px flex-1 bg-line" />
        </div>
        <Input
          ref={inviteField}
          label="Link ou código de reunião"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Digite ou cole o convite"
          icon={<Link2 className="size-5" />}
          value={invite}
          error={inviteError}
          onChange={(event) => {
            setInvite(event.target.value);
            setInviteError(undefined);
            setMessage("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing && joinButton.current) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit(joinButton.current);
            }
          }}
        />
        <Button ref={joinButton} type="submit" variant="secondary" loading={pending === "join"} disabled={pending === "create"} className="min-h-12 w-full">
          {pending === "join" ? "Entrando na reunião…" : "Participar de uma reunião"}
        </Button>
      </form>
      <div role="status" aria-atomic="true">
        {message && <p className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{message}</p>}
      </div>
    </Card>
  );
}
