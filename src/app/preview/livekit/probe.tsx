"use client";

import { ConnectionError, Room, RoomEvent } from "livekit-client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RoomRequestError, roomRequest } from "@/lib/room-client";

const topic = "se-connect-probe";

export function LiveKitProbe() {
  const room = useRef<Room>(null);
  const [roomId, setRoomId] = useState("");
  const [busy, setBusy] = useState(false);
  const [identity, setIdentity] = useState("");
  const [peers, setPeers] = useState<{ id: string; name: string }[]>([]);
  const [lastSender, setLastSender] = useState("");
  const [status, setStatus] = useState("Desconectado");

  useEffect(() => () => {
    const client = room.current;
    room.current = null;
    void client?.disconnect();
  }, []);

  async function connect(event: FormEvent) {
    event.preventDefault();
    if (room.current) return;
    const client = new Room();
    room.current = client;
    setBusy(true);
    setLastSender("");
    setStatus("Conectando");
    const sync = () => {
      if (room.current !== client) return;
      setPeers(Array.from(client.remoteParticipants.values(), (p) => ({ id: p.identity, name: p.name ?? "" })));
    };
    client.on(RoomEvent.ParticipantConnected, sync).on(RoomEvent.ParticipantDisconnected, sync);
    client.on(RoomEvent.Reconnecting, () => {
      if (room.current === client) setStatus("Reconectando");
    }).on(RoomEvent.Reconnected, () => {
      if (room.current === client) {
        sync();
        setStatus("Conectado");
      }
    });
    client.on(RoomEvent.Disconnected, () => {
      if (room.current !== client) return;
      room.current = null;
      setIdentity("");
      setPeers([]);
      setLastSender("");
      setStatus("Desconectado");
    });
    client.on(RoomEvent.DataReceived, (_payload, sender, _kind, receivedTopic) => {
      if (room.current === client && sender && receivedTopic === topic) setLastSender(sender.identity);
    });
    try {
      const { token, url } = await roomRequest<{ token: string; url: string }>("/preview/livekit/api", { roomId });
      if (room.current !== client) return;
      await client.connect(url, token, {
        maxRetries: 0, peerConnectionTimeout: 10_000, rtcConfig: { iceServers: [] },
      });
      if (room.current !== client) return;
      setIdentity(client.localParticipant.identity);
      sync();
      setStatus("Conectado");
    } catch (error) {
      if (room.current === client) room.current = null;
      await client.disconnect();
      if (error instanceof ConnectionError) {
        setStatus(error.status ? "Conexão recusada (" + error.status + ")" : "Falha WebRTC (" + error.reasonName + ")");
      } else {
        setStatus(error instanceof RoomRequestError ? error.message : "Não foi possível conectar");
      }
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    try {
      await room.current?.localParticipant.publishData(new Uint8Array([1]), { reliable: true, topic });
    } catch {
      setStatus("Falha ao enviar o sinal de teste");
    }
  }

  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-6">
      <h1 className="text-2xl font-semibold">Prova de conceito LiveKit</h1>
      <p>Ambiente de desenvolvimento. Os dados são de teste e nenhum dispositivo é solicitado.</p>
      <form className="grid gap-3" onSubmit={connect}>
        <Input label="Código da sala de teste" value={roomId} onChange={(event) => setRoomId(event.target.value)} required />
        <Button type="submit" disabled={busy || !!identity}>Conectar</Button>
      </form>
      <p role="status" aria-label="Estado da conexão">{status}</p>
      <p>Identidade local <output aria-label="Identidade local">{identity}</output></p>
      <ul aria-label="Participantes remotos">
        {peers.map((peer) => <li key={peer.id}>{peer.name} ({peer.id})</li>)}
      </ul>
      <p>Último sinal recebido <output aria-label="Último sinal recebido">{lastSender}</output></p>
      <div className="flex flex-wrap gap-3">
        <Button disabled={status !== "Conectado"} onClick={send}>Enviar sinal de teste</Button>
        <Button variant="secondary" disabled={!identity} onClick={() => void room.current?.disconnect()}>Desconectar</Button>
      </div>
    </main>
  );
}
