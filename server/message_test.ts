import { assertEquals } from "@std/assert";
import { deserialize, Message, MsgType, serialize } from "./message.ts";

Deno.test("round trip", async (t) => {
  const messages: Message[] = [
    { id: MsgType.WINCOUNT, count: 13 },
    { id: MsgType.NAMEPLEASE },
    { id: MsgType.NAME, name: "foo" },
    { id: MsgType.MATCHED, opponentName: "bar" },
    { id: MsgType.COUNTDOWN, value: 5 },
    { id: MsgType.CLICK },
    { id: MsgType.CLICKCOUNT, yourCount: 31, theirCount: 29 },
    { id: MsgType.GAMEOVER, won: true },
  ];

  for (const msg of messages) {
    await t.step(MsgType[msg.id], () => {
      assertEquals(deserialize(serialize(msg)), msg);
    });
  }
});

Deno.test("missing field returns null", async (t) => {
  const messages = [
    { id: MsgType.WINCOUNT },
    { id: MsgType.NAME },
    { id: MsgType.MATCHED },
    { id: MsgType.COUNTDOWN },
    { id: MsgType.CLICKCOUNT, yourCount: 31 },
    { id: MsgType.CLICKCOUNT, theirCount: 29 },
    { id: MsgType.GAMEOVER },
  ];

  for (const msg of messages) {
    await t.step(MsgType[msg.id], () => {
      assertEquals(deserialize(JSON.stringify(msg)), null);
    });
  }
});

Deno.test("malformed input returns null", async (t) => {
  const cases: Record<string, string> = {
    "not json": "this is not json",
    "empty string": "",
    "json null": "null",
    "json number": "42",
    "unknown type": JSON.stringify({ id: 999 }),
    "missing id": JSON.stringify({ name: "foo" }),
    "oversized name": JSON.stringify({ id: MsgType.NAME, name: "x".repeat(65) }),
  };

  for (const [name, json] of Object.entries(cases)) {
    await t.step(name, () => {
      assertEquals(deserialize(json), null);
    });
  }
});
