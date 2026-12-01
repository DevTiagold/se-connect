// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { roomLimits } from "../../src/lib/room-contract";
import { createRoomId, RoomService } from "../../src/server/rooms/service";
import { MemoryRoomStore } from "../support/memory-room-store";

const proof = () => randomBytes(32).toString("hex");

function setup() {
  let time = 1_800_000_000_000;
  const clock = () => time;
  const store = new MemoryRoomStore(clock);
  const service = new RoomService(store, clock);
  return { service, store, advance: (ms: number) => { time += ms; } };
}

it("gera identificadores únicos com 16 bytes e formato hexadecimal", () => {
  const ids = Array.from({ length: 100 }, createRoomId);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.every((id) => /^[a-f0-9]{32}$/.test(id) && Buffer.from(id, "hex").byteLength === 16)).toBe(true);
});

describe("Ciclo de vida e concorrência no contrato em memória", () => {
  it("cria uma sala com a sessão do criador e sem credencial em texto claro no armazenamento", async () => {
    const { service, store } = setup();
    const created = await service.create("Tiago", proof());
    const view = await service.presence(created.roomId, created.token);
    expect(view).toMatchObject({ isCreator: true, participants: [{ name: "Tiago", isCreator: true }] });
    expect(view.participants[0].id).toBe(view.selfId);
    expect((await store.read(created.roomId))?.version).not.toContain(created.token);
    await expect(service.presence(created.roomId, view.selfId)).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("reutiliza a sala e a credencial após pedidos concorrentes de criação idênticos", async () => {
    const { service } = setup();
    const key = proof();
    const created = await Promise.all(Array.from({ length: 5 }, () => service.create("Tiago", key)));
    expect(new Set(created.map((c) => c.roomId)).size).toBe(1);
    expect(new Set(created.map((c) => c.token)).size).toBe(1);
    await expect(service.create("Outro", key)).rejects.toMatchObject({ code: "request_conflict" });
  });

  it("tenta um novo identificador quando a criação encontra uma colisão", async () => {
    const { service, store } = setup();
    const create = vi.spyOn(store, "create").mockResolvedValueOnce(null);
    const created = await service.create("Tiago", proof());
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][1].id).not.toBe(created.roomId);
    await expect(service.presence(created.roomId, created.token)).resolves.toHaveProperty("selfId");
  });

  it("permite nomes iguais e repete a mesma entrada sem criar duplicatas", async () => {
    const { service } = setup();
    const creator = await service.create("Tiago", proof());
    const key = proof();
    const results = await Promise.all(Array.from({ length: 5 }, () => service.join(creator.roomId, "Tiago", key)));
    expect(results.every((value) => JSON.stringify(value) === JSON.stringify(results[0]))).toBe(true);
    const { participants } = await service.presence(creator.roomId, creator.token);
    expect(participants.map((p) => p.name)).toEqual(["Tiago", "Tiago"]);
    expect(new Set(participants.map((p) => p.id)).size).toBe(2);
  });

  it("isola a leitura, o heartbeat e o encerramento entre salas", async () => {
    const { service } = setup();
    const a = await service.create("Ana", proof());
    const b = await service.create("Beto", proof());
    expect(await service.access(b.roomId, a.token)).toBeNull();
    await expect(service.presence(b.roomId, a.token)).rejects.toMatchObject({ code: "unauthorized" });
    await expect(service.heartbeat(b.roomId, a.token)).rejects.toMatchObject({ code: "unauthorized" });
    await expect(service.close(b.roomId, a.token)).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("respeita o limite quando participantes concorrem pela última vaga", async () => {
    const { service } = setup();
    const creator = await service.create("Ana", proof());
    const results = await Promise.allSettled(Array.from(
      { length: 12 }, (_, i) => service.join(creator.roomId, "Convidado " + i, proof()),
    ));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(9);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toMatchObject({ code: "room_full" });
    }
    expect((await service.presence(creator.roomId, creator.token)).participants).toHaveLength(roomLimits.participants);
  });

  it("revoga apenas a sessão que sai e permite nova entrada", async () => {
    const { service } = setup();
    const creator = await service.create("Ana", proof());
    const guest = await service.join(creator.roomId, "Tiago", proof());
    if (!("token" in guest)) throw new Error("Sessão do convidado ausente.");
    await service.leave(creator.roomId, guest.token);
    await expect(service.heartbeat(creator.roomId, guest.token)).rejects.toMatchObject({ code: "unauthorized" });
    expect((await service.presence(creator.roomId, creator.token)).participants).toHaveLength(1);
    await expect(service.join(creator.roomId, "Tiago", proof())).resolves.toHaveProperty("token");
  });

  it("permite encerramento apenas pelo criador e bloqueia entradas concorrentes após o fechamento", async () => {
    const { service } = setup();
    const creator = await service.create("Ana", proof());
    const guest = await service.join(creator.roomId, "Tiago", proof());
    if (!("token" in guest)) throw new Error("Sessão do convidado ausente.");
    await expect(service.close(creator.roomId, guest.token)).rejects.toMatchObject({ code: "forbidden" });
    const [closed] = await Promise.allSettled([
      service.close(creator.roomId, creator.token),
      service.join(creator.roomId, "Maria", proof()),
      service.heartbeat(creator.roomId, guest.token),
    ]);
    expect(closed.status).toBe("fulfilled");
    await expect(service.access(creator.roomId)).rejects.toMatchObject({ code: "room_closed" });
    await expect(service.join(creator.roomId, "Tarde", proof())).rejects.toMatchObject({ code: "room_closed" });
  });

  it("recupera presença sem duplicar a sessão após o heartbeat atrasar", async () => {
    const { service, advance } = setup();
    const creator = await service.create("Ana", proof());
    const initial = await service.presence(creator.roomId, creator.token);
    advance(roomLimits.presenceMs);
    expect((await service.presence(creator.roomId, creator.token)).participants).toHaveLength(0);
    const restored = await service.heartbeat(creator.roomId, creator.token);
    expect(restored.selfId).toBe(initial.selfId);
    expect(restored.participants).toEqual(initial.participants);
  });

  it("expira após a última presença, aplica o TTL e distingue sala inexistente", async () => {
    const { service, advance } = setup();
    const creator = await service.create("Ana", proof());
    await expect(service.access(createRoomId())).rejects.toMatchObject({ code: "room_not_found" });
    advance(roomLimits.presenceMs + roomLimits.idleMs);
    await expect(service.heartbeat(creator.roomId, creator.token)).rejects.toMatchObject({ code: "room_expired" });
    advance(roomLimits.tombstoneMs);
    await expect(service.access(creator.roomId)).rejects.toMatchObject({ code: "room_not_found" });
  });

  it("começa a inatividade imediatamente na saída do último participante", async () => {
    const { service, advance } = setup();
    const creator = await service.create("Ana", proof());
    await service.leave(creator.roomId, creator.token);
    advance(roomLimits.idleMs);
    await expect(service.access(creator.roomId)).rejects.toMatchObject({ code: "room_expired" });
  });

  it("respeita a duração máxima mesmo com heartbeats", async () => {
    const { service, advance } = setup();
    const creator = await service.create("Ana", proof());
    const step = roomLimits.idleMs / 2;
    for (let time = step; time < roomLimits.maxAgeMs; time += step) {
      advance(step);
      await service.heartbeat(creator.roomId, creator.token);
    }
    advance(step);
    await expect(service.access(creator.roomId)).rejects.toMatchObject({ code: "room_expired" });
  });

  it("rejeita uma gravação que cruza a expiração durante a operação", async () => {
    const { service, store, advance } = setup();
    const { roomId } = await service.create("Ana", proof());
    const write = store.write.bind(store);
    vi.spyOn(store, "write").mockImplementationOnce((...args) => {
      advance(roomLimits.presenceMs + roomLimits.idleMs);
      return write(...args);
    });
    await expect(service.join(roomId, "Tiago", proof())).rejects.toMatchObject({ code: "room_expired" });
  });

  it("não comunica sucesso na falha de armazenamento", async () => {
    const { store, service } = setup();
    store.fail = true;
    await expect(service.create("Ana", proof())).rejects.toThrow("Storage failure");
  });

  it("limita criações compartilhadas e libera nova janela", async () => {
    const { service, advance } = setup();
    await Promise.all(Array.from({ length: 60 }, () => service.create("Ana", proof())));
    await expect(service.create("Tiago", proof())).rejects.toMatchObject({ code: "rate_limited" });
    advance(60_000);
    await expect(service.create("Tiago", proof())).resolves.toHaveProperty("token");
  });
});
