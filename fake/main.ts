// A fake player that connects to the server, names itself (by
// default "dogo") and sends 50 clicks at random times spread
// over a set duration.
//
// Usage: deno task play [--name=<name>] [--duration=<seconds>] [--url=<ws url>]

import { parseArgs } from "@std/cli/parse-args";
import { type Message, MsgType } from "../server/message.ts";

const clicks = 50;

const args = parseArgs(Deno.args, {
  string: ["name", "duration", "url"],
  default: { name: "dogo", duration: "5", url: "wss://wishbanana.exe.xyz" },
});

const name = args.name;
const duration = Number(args.duration);
if (!Number.isFinite(duration) || duration < 0) {
  console.error(`invalid duration '${args.duration}'`);
  Deno.exit(1);
}

// Random click times in milliseconds, sorted, with the last click
// landing at the end of the duration.
function clickTimes(): number[] {
  const times = Array.from({ length: clicks }, () => Math.random());
  const max = Math.max(...times);
  return times.map((t) => (t / max) * duration * 1000).sort((a, b) => a - b);
}

const ws = new WebSocket(args.url, ["wishbanana"]);
const timers: ReturnType<typeof setTimeout>[] = [];

function send(msg: Message) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function play() {
  console.log(`playing: ${clicks} clicks over ${duration}s`);
  for (const t of clickTimes()) {
    timers.push(setTimeout(() => send({ id: MsgType.CLICK }), t));
  }
}

ws.onopen = () => console.log(`connected to ${args.url}`);

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data) as Message;
  switch (msg.id) {
    case MsgType.NAMEPLEASE:
      send({ id: MsgType.NAME, name });
      console.log(`named '${name}'`);
      break;

    case MsgType.MATCHED:
      console.log(`matched against '${msg.opponentName}'`);
      break;

    case MsgType.COUNTDOWN:
      if (msg.value > 0) {
        console.log(`countdown ${msg.value}`);
      } else {
        play();
      }
      break;

    case MsgType.CLICKCOUNT:
      console.log(`score ${msg.yourCount} - ${msg.theirCount}`);
      break;

    case MsgType.GAMEOVER:
      console.log(msg.won ? "won" : "lost");
      ws.close();
      break;
  }
};

ws.onerror = (event) => {
  console.error(`socket error: ${(event as ErrorEvent).message ?? event}`);
};

ws.onclose = () => {
  timers.forEach(clearTimeout);
  console.log("disconnected");
};
