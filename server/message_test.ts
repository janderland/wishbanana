import { assertEquals, assertThrows } from "@std/assert";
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

Deno.test("missing field", async (t) => {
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
      assertThrows(
        () => deserialize(JSON.stringify(msg)),
        Error,
        "has typeof",
      );
    });
  }
});
