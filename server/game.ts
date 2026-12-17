import { deserialize, Message, MsgType, serialize } from "./message.ts";
import { NullSocket, Socket } from "./websocket.ts";

const winCount = 50;
const countDown = 5;

// How long the game waits for both names before giving up, and the
// longest a game may spend in the gaming state. Without these a client
// that connects but never names itself, or a game nobody finishes,
// would pin its state (and sockets) in memory indefinitely.
const namingTimeout = 30_000;
const gameTimeout = 120_000;

type PlayerID = 0 | 1;

// The game is defined as a state machine, each state being a class
// implementing this interface. Constructing a state must not have
// side effects, so the game can discard a state it doesn't accept.
// The start method performs the state's side effects (sending
// messages, setting up intervals/timers) and the stop method clears
// any timers. The game calls start when the state becomes current
// and stop when it's replaced. The update function handles any
// messages received during the state's lifetime.
export interface State {
  readonly id: string;

  start(): void;

  stop(): void;

  update(event: [PlayerID, Message]): State;
}

// The null state is the game's state before it's started with a call
// to Game.update. It ignores all messages and has no side effects.
// Because its ID differs from every other state's, any transition
// out of it is accepted.
export class NullState implements State {
  readonly id = "null";

  constructor(private readonly game: Game) {}

  start(): void {
  }

  stop(): void {
  }

  update(event: [PlayerID, Message]): State {
    this.game.ignored(event);
    return this;
  }
}

// During the naming state, the game asks each player for their name.
// When both names are received, the game switches to the counting state.
export class Naming implements State {
  readonly id = "naming";
  private timeoutID?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly game: Game,
    private readonly name: [string, string] = ["", ""],
  ) {}

  start(): void {
    this.game.broadcast({ id: MsgType.WINCOUNT, count: winCount });
    this.game.broadcast({ id: MsgType.NAMEPLEASE });

    // End the game if both names don't arrive in time, so a client that
    // connects and never names itself can't hold this game open forever.
    this.timeoutID = setTimeout(() => this.game.end(0), namingTimeout);
  }

  stop(): void {
    clearTimeout(this.timeoutID);
  }

  update(event: [PlayerID, Message]): State {
    const [i, msg] = event;
    if (msg.id !== MsgType.NAME) {
      this.game.ignored(event);
      return this;
    }

    this.name[i] = msg.name;
    if (!this.name.every((p) => p !== "")) {
      return this;
    }

    this.game.send(0, {
      id: MsgType.MATCHED,
      opponentName: this.name[1],
    });
    this.game.send(1, {
      id: MsgType.MATCHED,
      opponentName: this.name[0],
    });

    return new Counting(this.game);
  }
}

// During the counting state, the game counts down from 5 to 0,
// after which the game switches to the gaming state.
export class Counting implements State {
  readonly id = "counting";
  private intervalID?: ReturnType<typeof setInterval>;

  constructor(
    private readonly game: Game,
    private count: number = countDown,
  ) {}

  start(): void {
    // Start the count-down. When we
    // reach 0, switch to the gaming state.
    this.intervalID = setInterval(() => {
      this.game.broadcast({
        id: MsgType.COUNTDOWN,
        value: this.count,
      });

      this.count--;
      if (this.count < 0) {
        clearInterval(this.intervalID);
        this.game.update(new Gaming(this.game));
      }
    }, 1000);
  }

  stop(): void {
    clearInterval(this.intervalID);
  }

  update(event: [PlayerID, Message]): State {
    this.game.ignored(event);
    return this;
  }
}

// During the gaming state, the players send click events to the
// game. Periodically, the game sends the current scores to the
// players. When one of the players reaches the win count, the
// game switches to the done state.
export class Gaming implements State {
  readonly id = "gaming";
  private intervalID?: ReturnType<typeof setInterval>;
  private deadlineID?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly game: Game,
    private readonly score: [number, number] = [0, 0],
  ) {}

  start(): void {
    // Send score to each player every 300ms.
    this.intervalID = setInterval(() => {
      this.game.send(0, {
        id: MsgType.CLICKCOUNT,
        yourCount: this.score[0],
        theirCount: this.score[1],
      });
      this.game.send(1, {
        id: MsgType.CLICKCOUNT,
        yourCount: this.score[1],
        theirCount: this.score[0],
      });
    }, 300);

    // Cap the overall game length so an idle game can't run its
    // interval and hold its connections open forever. Whoever is ahead
    // when time runs out wins.
    this.deadlineID = setTimeout(() => {
      this.game.end(this.score[0] >= this.score[1] ? 0 : 1);
    }, gameTimeout);
  }

  stop(): void {
    clearInterval(this.intervalID);
    clearTimeout(this.deadlineID);
  }

  update(event: [PlayerID, Message]): State {
    const [i, msg] = event;
    if (msg.id !== MsgType.CLICK) {
      this.game.ignored(event);
      return this;
    }

    // Update the player's score and check if they won.
    this.score[i]++;
    if (this.score[i] < winCount) {
      return this;
    }

    return new Done(this.game, i);
  }
}

// During the done state, the game ignores any messages received.
export class Done implements State {
  readonly id = "done";

  constructor(
    private readonly game: Game,
    private readonly winner: PlayerID,
  ) {}

  start(): void {
    const loser = this.winner ? 0 : 1;
    this.game.send(this.winner, { id: MsgType.GAMEOVER, won: true });
    this.game.send(loser, { id: MsgType.GAMEOVER, won: false });
  }

  stop(): void {
  }

  update(event: [PlayerID, Message]): State {
    this.game.ignored(event);
    return this;
  }
}

// A game begins in the null state. The caller starts it by passing
// the first state to update, usually Naming.
export class Game {
  private current: State = new NullState(this);
  get state(): State {
    return this.current;
  }

  private readonly players: [Socket, Socket] = [
    new NullSocket(),
    new NullSocket(),
  ];

  constructor(
    readonly id: string,
    p1: Socket = new NullSocket(),
    p2: Socket = new NullSocket(),
  ) {
    this.players[0] = p1;
    this.players[1] = p2;

    p1.addEventListener("message", this.onMessage(0));
    p2.addEventListener("message", this.onMessage(1));

    p1.addEventListener("close", this.onClose(0));
    p2.addEventListener("close", this.onClose(1));

    p1.addEventListener("error", this.onError(0));
    p2.addEventListener("error", this.onError(1));
  }

  send(i: PlayerID, msg: Message) {
    const data = serialize(msg);
    this.players[i].send(data);
  }

  broadcast(msg: Message) {
    for (const player of this.players) {
      player.send(serialize(msg));
    }
  }

  // end terminates the game from a state timeout. It declares the given
  // winner (sending GAMEOVER to both players) and then closes both
  // sockets so their connections are released. Sending before closing
  // lets GAMEOVER reach the still-open sockets; the resulting close
  // events are no-ops because the game is already in the done state.
  end(winner: PlayerID) {
    this.update(new Done(this, winner));
    for (const player of this.players) {
      player.close();
    }
  }

  update(event: [PlayerID, Message] | State) {
    const next = event instanceof Array ? this.current.update(event) : event;

    // A state with the same ID as the current one is rejected. This
    // covers a state returning itself (no change) and repeated
    // requests for the current state, like a disconnect after the
    // game is done. States are side-effect free until started, so
    // the rejected state can simply be dropped. Note this means a
    // state can't be restarted with a fresh instance of itself.
    if (next.id === this.current.id) {
      return;
    }

    // Whether the transition came from a message or was pushed
    // directly, the old state must be stopped to clear its timers.
    this.current.stop();
    this.current = next;
    this.log("state change");
    this.current.start();
  }

  ignored(event: [PlayerID, Message]) {
    this.log(`ignored event :: ${JSON.stringify(event)}`);
  }

  private log(msg: string) {
    console.log(`game ${this.id} :: ${this.state.id} :: ${msg}`);
  }

  private onMessage(i: PlayerID) {
    return (event: { data: string }) => {
      const msg = deserialize(event.data);
      if (msg === null) {
        // Drop malformed frames instead of letting the parse error
        // escape the listener. The raw payload is attacker-controlled,
        // so we log only that it happened, not its contents.
        this.log(`dropped malformed frame from player ${i}`);
        return;
      }
      this.update([i, msg]);
    };
  }

  private onClose(i: PlayerID) {
    return () => {
      this.log(`player ${i} closed`);
      this.players[i] = new NullSocket();
      this.update(new Done(this, i ? 0 : 1));
    };
  }

  private onError(i: PlayerID) {
    return () => {
      this.log(`player ${i} errored`);
      this.players[i] = new NullSocket();
      this.update(new Done(this, i ? 0 : 1));
    };
  }
}
