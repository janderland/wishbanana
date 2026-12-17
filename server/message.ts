// The longest name the server will accept. Caps the memory a single
// NAME message can occupy and the size it's echoed back at in MATCHED.
const maxNameLen = 64;

export enum MsgType {
  MATCHED,
  COUNTDOWN,
  CLICK,
  GAMEOVER,
  NAME,
  NAMEPLEASE,
  CLICKCOUNT,
  WINCOUNT,
}

export type WinCount = {
  id: MsgType.WINCOUNT;
  count: number;
};

export type NamePlease = {
  id: MsgType.NAMEPLEASE;
};

export type Name = {
  id: MsgType.NAME;
  name: string;
};

export type Matched = {
  id: MsgType.MATCHED;
  opponentName: string;
};

export type CountDown = {
  id: MsgType.COUNTDOWN;
  value: number;
};

export type Click = {
  id: MsgType.CLICK;
};

export type ClickCount = {
  id: MsgType.CLICKCOUNT;
  yourCount: number;
  theirCount: number;
};

export type GameOver = {
  id: MsgType.GAMEOVER;
  won: boolean;
};

export type Message =
  | WinCount
  | NamePlease
  | Name
  | Matched
  | CountDown
  | Click
  | ClickCount
  | GameOver;

export function serialize(msg: Message): string {
  return JSON.stringify(msg);
}

// Parse and validate a message received over the wire. Returns null
// for anything malformed: invalid JSON, an unknown type, or a known
// type with a missing or wrong-typed field. Callers short-circuit on
// null rather than handling a thrown error, so a hostile or buggy
// client can never crash the message handler with a bad frame.
export function deserialize(json: string): Message | null {
  let obj;
  try {
    obj = JSON.parse(json);
  } catch {
    return null;
  }

  switch (obj?.id) {
    case MsgType.NAMEPLEASE:
      return obj as NamePlease;

    case MsgType.NAME:
      if (typeof obj.name !== "string" || obj.name.length > maxNameLen) {
        return null;
      }
      return obj as Name;

    case MsgType.MATCHED:
      if (typeof obj.opponentName !== "string") {
        return null;
      }
      return obj as Matched;

    case MsgType.COUNTDOWN:
      if (typeof obj.value !== "number") {
        return null;
      }
      return obj as CountDown;

    case MsgType.CLICK:
      return obj as Click;

    case MsgType.CLICKCOUNT:
      if (typeof obj.yourCount !== "number") {
        return null;
      }
      if (typeof obj.theirCount !== "number") {
        return null;
      }
      return obj as ClickCount;

    case MsgType.GAMEOVER:
      if (typeof obj.won !== "boolean") {
        return null;
      }
      return obj as GameOver;

    case MsgType.WINCOUNT:
      if (typeof obj.count !== "number") {
        return null;
      }
      return obj as WinCount;

    default:
      return null;
  }
}
