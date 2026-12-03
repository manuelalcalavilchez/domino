import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { chooseAiMove, createGame, legalMoves, passTurn, playMove, type Player, type Seat } from "../src/game/engine.ts";

type RoomPlayer = { id: string; name: string; seat: Seat; socketId?: string };
type Room = {
  code: string;
  hostId: string;
  mode: "four-humans" | "two-humans-ai";
  pairing: "human-ai" | "mixed";
  difficulty: "easy" | "medium" | "hard";
  players: RoomPlayer[];
  game: ReturnType<typeof createGame> | null;
  createdAt: number;
};

const app = express();
const corsOrigin = process.env.CORS_ORIGIN === "*" ? true : process.env.CORS_ORIGIN?.split(",") ?? true;
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: "32kb" }));
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: corsOrigin, methods: ["GET", "POST"] } });
const rooms = new Map<string, Room>();
const PORT = Number(process.env.PORT ?? 3000);

const makeCode = () => randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
const publicRoom = (room: Room) => ({
  code: room.code, mode: room.mode, pairing: room.pairing, difficulty: room.difficulty,
  players: room.players.map(p => ({ id: p.id, name: p.name, seat: p.seat })),
  started: Boolean(room.game), createdAt: room.createdAt,
});

function stateFor(room: Room, seat: Seat) {
  if (!room.game) return { room: publicRoom(room), game: null, seat };
  const g = room.game;
  return {
    room: publicRoom(room), seat,
    game: {
      players: g.players,
      board: g.board,
      ends: g.ends,
      turn: g.turn,
      scores: g.scores,
      status: g.status,
      winner: g.winner,
      message: g.message,
      hand: g.hands[seat],
      handCounts: g.hands.map(h => h.length),
    },
  };
}

function emitRoom(room: Room) {
  room.players.forEach(p => {
    if (p.socketId) io.to(p.socketId).emit("room:state", stateFor(room, p.seat));
  });
}

function createPlayers(room: Room): [Player, Player, Player, Player] {
  const names = ["Juan", "Rival 2", "Rival 3", "Rival 4"];
  const seats = [0, 1, 2, 3].map(index => room.players.find(p => p.seat === index));
  return seats.map((p, index) => ({
    name: p?.name ?? names[index],
    kind: p ? "human" as const : "ai" as const,
    team: (room.pairing === "human-ai" ? (index % 2 === 0 ? 0 : 1) : (index === 0 || index === 3 ? 0 : 1)) as 0 | 1,
  })) as [Player, Player, Player, Player];
}

function runAi(room: Room) {
  if (!room.game || room.game.status !== "playing") return;
  let guard = 0;
  while (room.game && room.game.status === "playing" && room.game.players[room.game.turn].kind === "ai" && guard++ < 4) {
    const seat: Seat = room.game.turn;
    const move = chooseAiMove(room.game, seat, room.difficulty);
    room.game = move ? playMove(room.game, seat, move) : passTurn(room.game, seat);
  }
  emitRoom(room);
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "juan-el-rey-del-domino", rooms: rooms.size }));
app.post("/api/rooms", (req, res) => {
  const { playerId, playerName, mode = "four-humans", pairing = "human-ai", difficulty = "medium" } = req.body ?? {};
  if (typeof playerId !== "string" || typeof playerName !== "string" || !playerName.trim()) return res.status(400).json({ error: "playerId y playerName son obligatorios" });
  if (!["four-humans", "two-humans-ai"].includes(mode) || !["human-ai", "mixed"].includes(pairing) || !["easy", "medium", "hard"].includes(difficulty)) return res.status(400).json({ error: "Configuración no válida" });
  let code = makeCode();
  while (rooms.has(code)) code = makeCode();
  const room: Room = { code, hostId: playerId, mode, pairing, difficulty, players: [{ id: playerId, name: playerName.trim().slice(0, 24), seat: 0 }], game: null, createdAt: Date.now() };
  rooms.set(code, room);
  res.status(201).json({ room: publicRoom(room), inviteUrl: `${process.env.APP_PUBLIC_URL ?? "https://domino.tecnologiaalcala.com"}/partida/${code}` });
});
app.get("/api/rooms/:code", (req, res) => {
  const room = rooms.get(req.params.code.toUpperCase());
  if (!room) return res.status(404).json({ error: "La mesa no existe o ha caducado" });
  res.json(publicRoom(room));
});

io.on("connection", socket => {
  socket.on("room:join", ({ code, playerId, playerName }) => {
    const room = rooms.get(String(code ?? "").toUpperCase());
    if (!room || typeof playerId !== "string" || typeof playerName !== "string") return socket.emit("room:error", { message: "Invitación no válida o caducada" });
    let player = room.players.find(p => p.id === playerId);
    if (!player) {
      const capacity = room.mode === "four-humans" ? 4 : 2;
      if (room.players.length >= capacity || room.game) return socket.emit("room:error", { message: "La mesa ya está completa" });
      const used = new Set(room.players.map(p => p.seat));
      const preferredSeat: Seat | undefined = room.mode === "two-humans-ai" && room.players.length === 1
        ? (room.pairing === "human-ai" ? 2 : 1)
        : undefined;
      const seat = preferredSeat !== undefined && !used.has(preferredSeat)
        ? preferredSeat
        : ([0, 1, 2, 3] as Seat[]).find(s => !used.has(s));
      if (seat === undefined) return socket.emit("room:error", { message: "No quedan asientos libres" });
      player = { id: playerId, name: playerName.trim().slice(0, 24), seat };
      room.players.push(player);
    }
    player.socketId = socket.id;
    socket.join(room.code);
    socket.emit("room:joined", { seat: player.seat, room: publicRoom(room) });
    emitRoom(room);
  });

  socket.on("game:start", ({ code, playerId }) => {
    const room = rooms.get(String(code ?? "").toUpperCase());
    if (!room || room.hostId !== playerId) return socket.emit("room:error", { message: "Solo quien creó la mesa puede iniciar" });
    const required = room.mode === "four-humans" ? 4 : 2;
    if (room.players.length !== required) return socket.emit("room:error", { message: `Se necesitan ${required} jugadores humanos` });
    room.game = createGame(createPlayers(room));
    runAi(room);
  });

  socket.on("game:move", ({ code, playerId, tileId, side }) => {
    const room = rooms.get(String(code ?? "").toUpperCase());
    const player = room?.players.find(p => p.id === playerId);
    if (!room?.game || !player || room.game.turn !== player.seat) return socket.emit("room:error", { message: "No es tu turno" });
    const move = { tileId: String(tileId), side };
    if (!legalMoves(room.game, player.seat).some(m => m.tileId === move.tileId && m.side === move.side)) {
      return socket.emit("room:error", { message: "Esa ficha no se puede colocar ahí" });
    }
    room.game = playMove(room.game, player.seat, move);
    runAi(room);
  });

  socket.on("game:pass", ({ code, playerId }) => {
    const room = rooms.get(String(code ?? "").toUpperCase());
    const player = room?.players.find(p => p.id === playerId);
    if (!room?.game || !player || room.game.turn !== player.seat) return socket.emit("room:error", { message: "No es tu turno" });
    room.game = passTurn(room.game, player.seat);
    runAi(room);
  });

  socket.on("game:next-round", ({ code, playerId }) => {
    const room = rooms.get(String(code ?? "").toUpperCase());
    if (!room?.game || room.hostId !== playerId || room.game.status === "playing") return;
    room.game = createGame(room.game.players, room.game.scores);
    runAi(room);
  });

  socket.on("disconnect", () => {
    rooms.forEach(room => {
      const player = room.players.find(p => p.socketId === socket.id);
      if (player) { player.socketId = undefined; emitRoom(room); }
    });
  });
});

setInterval(() => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000;
  rooms.forEach((room, code) => { if (room.createdAt < cutoff) rooms.delete(code); });
}, 30 * 60 * 1000).unref();

const webDist = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
app.use(express.static(webDist, { index: false, maxAge: "1h" }));
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api/") || req.path === "/health") return next();
  res.sendFile(resolve(webDist, "index.html"), error => { if (error) next(error); });
});

httpServer.listen(PORT, "0.0.0.0", () => console.log(`Juan Domino web + API listening on ${PORT}`));
