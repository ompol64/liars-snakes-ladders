# Liar's Snakes & Ladders

A party game of bluffing, catching lies, and claiming the crown.

## Solo (Local) Mode

```bash
npm run dev
```

Open `http://localhost:5173` and click **PLAY VS BOTS**.

## Multiplayer Mode

```bash
npm run dev     # Terminal 1: start web
PORT=8787 npm start   # Terminal 2: start server
```

Or run both together:

```bash
npm run dev:server & npm run dev
```

The web will auto-connect to the local WebSocket server.

## Production Deploy

```bash
npm install -g tsx
npm run build
npm run build:server
npm start
```

Set `PORT` env var or defaults to `8787`.

## Environment

- `PORT` - server port (default 8787)
- `VITE_WS_URL` - optional WebSocket URL override