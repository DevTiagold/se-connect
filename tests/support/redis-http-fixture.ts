import { createServer } from "node:http";

// Playwright starts this loopback process. It models the REST protocol and
// state transitions, with no claim that it executes or validates Redis Lua.
const token = process.env.SE_CONNECT_FIXTURE_TOKEN;
const port = Number(process.env.SE_CONNECT_FIXTURE_PORT);
if (!token || !port) throw new Error("Playwright fixture configuration is required.");

const data = new Map<string, { value: string; expires: number }>();
const unavailableId = "f".repeat(32);

function read(key: string) {
  const entry = data.get(key);
  if (entry && Date.now() < entry.expires) return entry.value;
  data.delete(key);
  return null;
}

function evalCommand(command: string[]) {
  const [, script, keyCount] = command;
  const keys = command.slice(3, 3 + Number(keyCount));
  const args = command.slice(3 + Number(keyCount));
  if (script.startsWith("-- se-connect:create\n")) {
    const prior = read(keys[0]);
    if (prior) return "existing:" + prior;
    if (read(keys[1])) return "";
    data.set(keys[1], { value: args[1], expires: Number(args[2]) });
    data.set(keys[0], { value: args[0], expires: Number(args[3]) });
    return "created:" + args[0];
  }
  if (script.startsWith("-- se-connect:write\n")) {
    if (read(keys[0]) !== args[0] || Date.now() >= Number(args[2])) return 0;
    data.set(keys[0], { value: args[1], expires: Number(args[3]) });
    return 1;
  }
  if (script.startsWith("-- se-connect:limit\n")) {
    const previous = read(keys[0]);
    const count = Number(previous ?? 0) + 1;
    const expires = previous ? data.get(keys[0])!.expires : Date.now() + Number(args[1]);
    data.set(keys[0], { value: String(count), expires });
    return count <= Number(args[0]) ? 1 : 0;
  }
  throw new Error("Unexpected script in Redis fixture.");
}

createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json");
  if (request.url === "/health") {
    response.end(JSON.stringify({ result: "ok" }));
    return;
  }
  if (request.headers.authorization !== "Bearer " + token || request.method !== "POST" || request.url !== "/") {
    response.writeHead(403).end(JSON.stringify({ error: "Redis fixture request rejected." }));
    return;
  }
  try {
    const chunks: Uint8Array[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const command = (JSON.parse(Buffer.concat(chunks).toString()) as unknown[]).map(String);
    let result;
    switch (command[0]?.toLowerCase()) {
      case "get":
        if (command[1].endsWith(":room:" + unavailableId)) throw new Error("Deliberate fixture outage.");
        result = read(command[1]);
        break;
      case "eval":
        result = evalCommand(command);
        break;
      default:
        throw new Error("Unexpected Redis fixture command.");
    }
    response.end(JSON.stringify({ result }));
  } catch (error) {
    response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Fixture error." }));
  }
}).listen(port, "127.0.0.1");
