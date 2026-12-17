import { Queue } from "./queue.ts";
import { Game, Naming } from "./game.ts";

// Single-player mode is only ever used for local testing (the dev task
// grants --allow-env=WB_SINGLE_PLAYER). Production runs without env
// permission, where reading the variable throws; treat that as off.
function singlePlayerEnabled(): boolean {
  try {
    return Deno.env.get("WB_SINGLE_PLAYER") !== undefined;
  } catch {
    return false;
  }
}

const singlePlayer = singlePlayerEnabled();
const protocol = "wishbanana";
let gameID = 0;
let connID = 0;

// Caps that bound how much a flood of connections or messages from a
// single machine can cost the server. maxConns is the total number of
// concurrent connections; maxConnsPerIP limits how many one client IP
// may hold (the per-IP cap relies on X-Forwarded-For being set by the
// proxy, so it's generous rather than tight). maxMsgBytes rejects
// oversized frames, and the token bucket (msgRatePerSec sustained,
// msgBurst peak) bounds how fast one connection can feed the parser.
const maxConns = 500;
const maxConnsPerIP = 50;
const maxMsgBytes = 1024;
const msgRatePerSec = 100;
const msgBurst = 200;

let activeConns = 0;
const connsPerIP = new Map<string, number>();

const queue = new Queue<WebSocket>(singlePlayer, (p1, p2) => {
  const game = new Game((++gameID).toString(), p1, p2);
  game.update(new Naming(game));
});

function clientIP(req: Request, addr: Deno.NetAddr): string {
  // Behind a reverse proxy, remoteAddr is the proxy's address,
  // so prefer the client IP from X-Forwarded-For.
  return req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    addr.hostname;
}

function validate(req: Request, ip: string): Response | null {
  if (req.method !== "GET") {
    console.log(`${ip} :: invalid method '${req.method}'`);
    return new Response(null, { status: 400 });
  }

  const pathname = new URL(req.url).pathname;
  if (pathname !== "/") {
    console.log(`${ip} :: invalid path '${pathname}'`);
    return new Response(null, { status: 400 });
  }

  const upgrade = req.headers.get("upgrade");
  if (upgrade !== "websocket") {
    console.log(`${ip} :: invalid upgrade '${upgrade}'`);
    return new Response(null, { status: 400 });
  }

  const protocols = req.headers.get("sec-websocket-protocol")?.split(",").map((
    p,
  ) => p.trim());
  if (!protocols?.includes(protocol)) {
    console.log(`${ip} :: invalid protocols '${protocols}'`);
    return new Response(null, { status: 400 });
  }

  return null;
}

function accept(req: Request, ip: string): Response {
  if (activeConns >= maxConns) {
    console.log(`${ip} :: rejected :: server at capacity (${activeConns})`);
    return new Response(null, { status: 503 });
  }
  const ipCount = connsPerIP.get(ip) ?? 0;
  if (ipCount >= maxConnsPerIP) {
    console.log(`${ip} :: rejected :: too many connections (${ipCount})`);
    return new Response(null, { status: 429 });
  }

  const { socket, response } = Deno.upgradeWebSocket(req, {
    protocol,
  });

  // Matchmaking is not only keyed by client IP, but also by an
  // incrementing ID. This allows multiple connections from a
  // single IP. This may be necessary if multiple clients are
  // behind a NAT or there is a reverse-proxy infront of this
  // server.
  const clientID = `conn${connID}@${ip}`;
  console.log(`${ip} :: accepting connection ${connID}`);
  connID++;

  activeConns++;
  connsPerIP.set(ip, ipCount + 1);
  // Release the connection's slot exactly once, whether it ends with a
  // close event, an error event, or both.
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeConns--;
    const remaining = (connsPerIP.get(ip) ?? 1) - 1;
    if (remaining <= 0) {
      connsPerIP.delete(ip);
    } else {
      connsPerIP.set(ip, remaining);
    }
  };

  // Drop oversized frames and rate-limit messages so one connection
  // can't exhaust CPU by flooding the parser. The token bucket refills
  // at msgRatePerSec and allows short bursts up to msgBurst, which is
  // plenty for rapid clicking but bounds a sustained flood.
  let tokens = msgBurst;
  let last = Date.now();
  socket.addEventListener("message", (event) => {
    const data = event.data;
    const size = typeof data === "string"
      ? data.length
      : (data?.byteLength ?? 0);
    if (size > maxMsgBytes) {
      console.log(`${clientID} :: frame too large :: ${size}B`);
      socket.close(1009, "message too big");
      return;
    }

    const now = Date.now();
    tokens = Math.min(msgBurst, tokens + ((now - last) * msgRatePerSec) / 1000);
    last = now;
    if (tokens < 1) {
      console.log(`${clientID} :: message rate exceeded`);
      socket.close(1008, "rate limit");
      return;
    }
    tokens -= 1;
  });

  socket.addEventListener("open", () => {
    console.log(`${clientID} :: socket open`);
    queue.enqueue(clientID, socket);
  });

  socket.addEventListener("close", (event) => {
    cleanup();
    if (queue.drop(clientID)) {
      console.log(`${clientID} :: socket close :: ${JSON.stringify(event)}`);
    }
  });

  socket.addEventListener("error", (event) => {
    cleanup();
    if (queue.drop(clientID)) {
      console.log(`${clientID} :: socket error :: ${JSON.stringify(event)}`);
    }
  });

  return response;
}

Deno.serve((req, info) => {
  const ip = clientIP(req, info.remoteAddr);
  return validate(req, ip) || accept(req, ip);
});

console.log("ready");
