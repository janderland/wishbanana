import {
  Counting,
  Done,
  Game,
  Gaming,
  Naming,
  NullState,
  State,
} from "./game.ts";
import { Socket, SocketListenerMap } from "./websocket.ts";
import { Message, MsgType, serialize } from "./message.ts";
import { assertSpyCall, assertSpyCalls, spy } from "@std/testing/mock";
import { FakeTime } from "@std/testing/time";
import { assertInstanceOf } from "@std/assert";

class TestPlayer implements Socket {
  private listeners: Partial<SocketListenerMap> = {};

  send = spy();
  close = spy();
  addEventListener = spy(
    <K extends keyof SocketListenerMap>(
      type: K,
      listener: SocketListenerMap[K],
    ) => {
      this.listeners[type] = listener;
    },
  );

  assertMsgForPlayer(i: number, msg: Message) {
    assertSpyCall(this.send, i, { args: [serialize(msg)] });
  }

  assertNoMsgForPlayer() {
    assertSpyCalls(this.send, 0);
  }

  sendMsgToServer(msg: Message) {
    this.listeners.message!({ data: serialize(msg) });
  }

  sendCloseToServer() {
    this.listeners.close!();
  }

  sendErrorToServer() {
    this.listeners.error!();
  }
}

// Initializes the game with spying players, starts it in the
// state built by init, runs the given test and ensures the
// game stops before exiting.
function env(
  init: (g: Game) => State,
  fn: (tm: FakeTime, g: Game, p1: TestPlayer, p2: TestPlayer) => void,
) {
  const tm = new FakeTime();
  const p1 = new TestPlayer();
  const p2 = new TestPlayer();
  const g = new Game("test", p1, p2);
  g.update(init(g));

  try {
    fn(tm, g, p1, p2);
  } finally {
    g.state.stop();
    tm.restore();
  }
}

Deno.test("game", async (t) => {
  await t.step("null", () => {
    const tm = new FakeTime();
    try {
      const p1 = new TestPlayer();
      const p2 = new TestPlayer();
      const g = new Game("test", p1, p2);

      // An unstarted game sends nothing and ignores messages.
      p1.sendMsgToServer({ id: MsgType.NAME, name: "p1" });
      p2.sendMsgToServer({ id: MsgType.CLICK });
      tm.tick(10000);

      p1.assertNoMsgForPlayer();
      p2.assertNoMsgForPlayer();
      assertInstanceOf(g.state, NullState);
    } finally {
      tm.restore();
    }
  });

  await t.step("naming", () => {
    env((g: Game) => new Naming(g), (_tm, g, p1, p2) => {
      p1.assertMsgForPlayer(0, { id: MsgType.WINCOUNT, count: 50 });
      p1.assertMsgForPlayer(1, { id: MsgType.NAMEPLEASE });

      p2.assertMsgForPlayer(0, { id: MsgType.WINCOUNT, count: 50 });
      p2.assertMsgForPlayer(1, { id: MsgType.NAMEPLEASE });

      p1.sendMsgToServer({ id: MsgType.NAME, name: "p1" });
      p2.sendMsgToServer({ id: MsgType.NAME, name: "p2" });

      p1.assertMsgForPlayer(2, { id: MsgType.MATCHED, opponentName: "p2" });
      p2.assertMsgForPlayer(2, { id: MsgType.MATCHED, opponentName: "p1" });

      assertInstanceOf(g.state, Counting);
    });
  });

  await t.step("counting", () => {
    env((g: Game) => new Counting(g), (tm, g, p1, p2) => {
      for (let i = 0; i <= 5; i++) {
        tm.tick(1000);
        p1.assertMsgForPlayer(i, { id: MsgType.COUNTDOWN, value: 5 - i });
        p2.assertMsgForPlayer(i, { id: MsgType.COUNTDOWN, value: 5 - i });
      }

      assertInstanceOf(g.state, Gaming);
    });
  });

  await t.step("gaming", () => {
    env((g: Game) => new Gaming(g), (tm, g, p1, p2) => {
      tm.tick(300);
      p1.assertMsgForPlayer(0, {
        id: MsgType.CLICKCOUNT,
        yourCount: 0,
        theirCount: 0,
      });
      p2.assertMsgForPlayer(0, {
        id: MsgType.CLICKCOUNT,
        yourCount: 0,
        theirCount: 0,
      });

      p1.sendMsgToServer({ id: MsgType.CLICK });
      tm.tick(300);
      p1.assertMsgForPlayer(1, {
        id: MsgType.CLICKCOUNT,
        yourCount: 1,
        theirCount: 0,
      });
      p2.assertMsgForPlayer(1, {
        id: MsgType.CLICKCOUNT,
        yourCount: 0,
        theirCount: 1,
      });

      p2.sendMsgToServer({ id: MsgType.CLICK });
      tm.tick(300);
      p1.assertMsgForPlayer(2, {
        id: MsgType.CLICKCOUNT,
        yourCount: 1,
        theirCount: 1,
      });
      p2.assertMsgForPlayer(2, {
        id: MsgType.CLICKCOUNT,
        yourCount: 1,
        theirCount: 1,
      });

      for (let i = 0; i < 49; i++) {
        p2.sendMsgToServer({ id: MsgType.CLICK });
      }
      p1.assertMsgForPlayer(3, {
        id: MsgType.GAMEOVER,
        won: false,
      });
      p2.assertMsgForPlayer(3, {
        id: MsgType.GAMEOVER,
        won: true,
      });

      assertInstanceOf(g.state, Done);

      // The Gaming state's CLICKCOUNT interval must be
      // stopped once the game is over.
      tm.tick(3000);
      assertSpyCalls(p1.send, 4);
      assertSpyCalls(p2.send, 4);

      // A disconnect after the game is over must not
      // send a second GAMEOVER to the remaining player.
      p1.sendCloseToServer();
      assertSpyCalls(p2.send, 4);
      assertInstanceOf(g.state, Done);
    });
  });

  await t.step("naming times out", () => {
    env((g: Game) => new Naming(g), (tm, g, p1, p2) => {
      // Neither player submits a name before the timeout.
      tm.tick(30000);

      // The game ends and both sockets are closed so a player who
      // never names themselves can't hold the game open forever.
      assertInstanceOf(g.state, Done);
      assertSpyCalls(p1.close, 1);
      assertSpyCalls(p2.close, 1);
    });
  });

  await t.step("gaming times out", () => {
    env((g: Game) => new Gaming(g), (tm, g, p1, p2) => {
      // p1 pulls ahead, then the game goes idle until the deadline.
      p1.sendMsgToServer({ id: MsgType.CLICK });
      tm.tick(120000);

      // The leader wins and both sockets are closed.
      assertInstanceOf(g.state, Done);
      p1.assertMsgForPlayer(p1.send.calls.length - 1, {
        id: MsgType.GAMEOVER,
        won: true,
      });
      assertSpyCalls(p1.close, 1);
      assertSpyCalls(p2.close, 1);
    });
  });

  const tests: { name: string; init: (g: Game) => State }[] = [
    { name: "naming", init: (g: Game) => new Naming(g) },
    { name: "counting", init: (g: Game) => new Counting(g) },
    { name: "gaming", init: (g: Game) => new Gaming(g) },
  ];

  await t.step("constructors have no side effects", () => {
    env((g: Game) => new Gaming(g), (tm, g, p1, p2) => {
      new Naming(g);
      new Counting(g);
      new Gaming(g);
      new Done(g, 0);
      tm.tick(10000);

      // Only the started Gaming state's CLICKCOUNTs are sent.
      assertSpyCalls(p1.send, 33);
      assertSpyCalls(p2.send, 33);
      assertInstanceOf(g.state, Gaming);
    });
  });

  await t.step("both players close", () => {
    env((g: Game) => new Gaming(g), (_tm, g, p1, p2) => {
      p1.sendCloseToServer();
      p2.assertMsgForPlayer(0, { id: MsgType.GAMEOVER, won: true });
      assertInstanceOf(g.state, Done);

      // The second disconnect requests Done again, which
      // is rejected, so no second GAMEOVER is sent. The
      // closed p1 was replaced by a null socket.
      p2.sendCloseToServer();
      assertSpyCalls(p1.send, 0);
      assertSpyCalls(p2.send, 1);
      assertInstanceOf(g.state, Done);
    });
  });

  await t.step("close", async (t) => {
    for (let i = 0; i < tests.length; i++) {
      const test = tests[i];

      await t.step(`p1 while ${test.name}`, () => {
        env(test.init, (_tm, g, p1, _p2) => {
          p1.sendCloseToServer();
          assertInstanceOf(g.state, Done);
        });
      });

      await t.step(`p2 while ${test.name}`, () => {
        env(test.init, (_tm, g, _p1, p2) => {
          p2.sendCloseToServer();
          assertInstanceOf(g.state, Done);
        });
      });
    }
  });

  await t.step("error", async (t) => {
    for (let i = 0; i < tests.length; i++) {
      const test = tests[i];

      await t.step(`p1 while ${test.name}`, () => {
        env(test.init, (_tm, g, p1, _p2) => {
          // Reset the spy to 0 calls.
          p1.send = spy();

          p1.sendErrorToServer();
          p1.assertNoMsgForPlayer();
          assertInstanceOf(g.state, Done);
        });
      });

      await t.step(`p2 while ${test.name}`, () => {
        env(test.init, (_tm, g, _p1, p2) => {
          // Reset the spy to 0 calls.
          p2.send = spy();

          p2.sendErrorToServer();
          p2.assertNoMsgForPlayer();
          assertInstanceOf(g.state, Done);
        });
      });
    }
  });
});
