import { deserialize, MsgType, serialize } from "./message.ts";

export interface SocketListenerMap {
  open: () => void;
  close: () => void;
  error: () => void;
  message: (ev: { data: string }) => void;
}

// Socket is the subset of the WebSocket interface which is actually
// used. This allows us to easily mock the WebSocket during testing.
export interface Socket {
  addEventListener<K extends keyof SocketListenerMap>(
    type: K,
    listener: SocketListenerMap[K],
  ): void;

  send(msg: string): void;

  close(): void;
}

// Null-object pattern for our Socket interface.
export class NullSocket implements Socket {
  private listener: (ev: { data: string }) => void = () => {
  };

  addEventListener<K extends keyof SocketListenerMap>(
    type: K,
    listener: SocketListenerMap[K],
  ): void {
    if (type === "message") {
      this.listener = listener as SocketListenerMap["message"];
    }
  }

  send(data: string): void {
    const msg = deserialize(data);
    if (msg?.id === MsgType.NAMEPLEASE) {
      // Schedule a name message to be sent. We cannot call the listener
      // directly because NAMEPLEASE is sent while the game is still
      // starting the naming state.
      setTimeout(() => {
        this.listener({ data: serialize({ id: MsgType.NAME, name: "null" }) });
      });
    }
  }

  // A missing player has nothing to close.
  close(): void {
  }
}
