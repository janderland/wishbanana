# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Wish Banana is a competitive web-based click game where two players race to click a banana fastest. Monorepo with TypeScript client (browser) and Deno server communicating via WebSocket.

## Commands

### Client (`/client`)
```bash
deno task build      # Compile TypeScript to dist/
deno task serve      # Serve the client at http://localhost:8080
deno lint            # Lint src/
deno fmt             # Format src/
```

### Fake player (`/fake`)
```bash
deno task play                       # Join a game as "dogo" and send 50 clicks over 5s
deno task play --name=rex --duration=10 --url=ws://localhost:8000   # Options (defaults: dogo, 5s, wss://wishbanana.exe.xyz)
```

### Server (`/server`)
```bash
deno task serve      # Run on port 8000 in single-player mode, with watch
deno lint            # Lint all files
deno test            # Run all tests
deno test game_test.ts  # Run single test file
```

## Architecture

### Client (`/client/src`)
- **main.ts** - Entry point, page routing and event orchestration
- **game.ts** - WebSocket game client (state machine: Connected → Naming → Matched → Playing → GameOver)
- **page.ts** - PageManager for hierarchical page state management (pages hidden/shown via CSS)
- **messages.ts** - Message type definitions (must stay in sync with server)
- **animations.ts** - Hand animation logic using CSS transforms
- **dom.ts** - DOM utility helpers (a small stand-in for the jQuery the client once used): `select`, `selectMany`, `setHtml`, `setHtmlMany`, `show`, `hide`, etc.

### Server (`/server`)
- **main.ts** - Entry point, WebSocket server on port 8000
- **game.ts** - Game state machine (Naming → Counting → Gaming → Done). States are classes implementing the `State` interface. Constructors must have no side effects; `start()` sends messages and sets up timers, and `stop()` clears them. A `Game` begins in `NullState` and is started with `game.update(new Naming(game))`. `Game.update` is the only place states change: it rejects a new state with the same `id` as the current one (e.g. a second `Done` after a disconnect), otherwise it stops the old state and starts the new one
- **queue.ts** - Queue pairs connecting players into games, or starts a game immediately in single-player mode (`WB_SINGLE_PLAYER` env var, read in main.ts)
- **message.ts** - Message types and serialization (must stay in sync with client)
- **websocket.ts** - `Socket` interface abstraction for mocking in tests, and `NullSocket`, which stands in for a missing player and acts as the single-player bot (answers NAMEPLEASE with a name)

### Message Protocol
WebSocket with binary subprotocol "wishbanana". 8 message types (NAMEPLEASE, NAME, MATCHED, COUNTDOWN, CLICK, CLICKCOUNT, GAMEOVER, WINCOUNT) defined in message.ts files on both client and server.

## Game Flow
1. WebSocket connects, server sends NAMEPLEASE
2. Both players submit names → MATCHED with opponent info
3. 5-second COUNTDOWN before playing
4. Players click rapidly, server broadcasts CLICKCOUNT every 300ms
5. First to reach winCount (default 50) wins → GAMEOVER

## Testing
Server tests use Deno's `@std/testing` with spy mocks and FakeTime. The `env()` helper in game_test.ts builds a `Game` with two `TestPlayer` mock sockets and starts it in any state by passing that state to `Game.update`. `TestPlayer` records the game's listeners by event type, so tests can simulate messages, closes and errors.

## Important Notes
- **Message sync is critical**: Client `messages.ts` and server `message.ts` must stay in sync
- **Client WebSocket URL**: `wss://wishbanana.exe.xyz` (the exe.dev VM's proxy URL) in production (served over HTTPS by GitHub Pages). When the page is served over plain HTTP, it connects to `ws://<same host>:8000`, so a local copy works from this machine or from a phone on the LAN (`http://<mac-ip>:8080`; both dev servers listen on all interfaces). Renaming or replacing the VM requires updating `client/src/game.ts`
- **Deployment**: Server runs as a Docker container (`deploy/Dockerfile`) managed by systemd on the exe.dev VM `wishbanana`. Client is on GitHub Pages. See Deployment below
- **Single player testing**: `deno task serve` in `/server` sets `WB_SINGLE_PLAYER=1`, so each connection plays against the auto-responding bot. Any value enables it; only presence is checked

## Deployment
The server runs on an exe.dev VM (default name `wishbanana`, reachable via `ssh wishbanana.exe.xyz`) as a Docker container supervised by systemd (`deploy/wishbanana.service`). The image is built on the VM from `deploy/Dockerfile` with the repo root as the build context; `deploy/Dockerfile.dockerignore` limits the context to `server/`.

- **Deploy**: `deploy/deploy.sh [vm-name]` pulls `main` on the VM, rebuilds the image, and (re)enables and restarts the service.
- **Logs**: `ssh wishbanana.exe.xyz journalctl -u wishbanana -n 100 --no-pager`

### First-time VM setup
1. Create the VM: `ssh exe.dev new --name=wishbanana`
2. Confirm Docker is at `/usr/bin/docker` on the VM (the unit file uses that path).
3. Clone the repo: `ssh wishbanana.exe.xyz git clone https://github.com/janderland/wishbanana.git ~/wishbanana`
4. Run `deploy/deploy.sh`.
5. Make the server public: `ssh exe.dev share set-public wishbanana`. The proxy port is auto-picked from the exeuntu image's `EXPOSE 8000 9999`; confirm with `ssh exe.dev share show wishbanana` (should show port 8000).
