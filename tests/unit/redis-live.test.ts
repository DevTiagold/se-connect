// @vitest-environment node
import { randomBytes } from "node:crypto";
import { Redis } from "@upstash/redis";
import { expect, it } from "vitest";
import { RedisRoomStore } from "../../src/server/rooms/redis-store";
import { RoomService } from "../../src/server/rooms/service";

it.skipIf(process.env.SE_CONNECT_REDIS_INTEGRATION !== "1")(
  "confirma atomicidade da última vaga, repetição de criação e fechamento em Redis real",
  async () => {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("Configure um Upstash de teste para esta integração.");

    const proof = () => randomBytes(32).toString("hex");
    const prefix = "seconnect:live-test:" + proof().slice(0, 16);
    const client = () => new Redis({
      url, token, automaticDeserialization: false, enableAutoPipelining: false, responseEncoding: false,
    });
    const a = new RoomService(new RedisRoomStore(client(), prefix));
    const b = new RoomService(new RedisRoomStore(client(), prefix));

    const key = proof();
    const [creator, duplicate] = await Promise.all([a.create("Criador", key), b.create("Criador", key)]);
    expect(duplicate).toEqual(creator);
    const attempts = await Promise.allSettled(Array.from(
      { length: 10 }, (_, i) => (i % 2 ? a : b).join(creator.roomId, "Convidado " + i, proof()),
    ));
    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(9);
    expect(attempts.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "room_full" } });
    expect((await b.presence(creator.roomId, creator.token)).participants).toHaveLength(10);
    await a.close(creator.roomId, creator.token);
    await expect(b.join(creator.roomId, "Tarde", proof())).rejects.toMatchObject({ code: "room_closed" });
  },
  45_000,
);
