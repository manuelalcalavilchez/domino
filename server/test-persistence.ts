import { createGame } from "../src/game/engine.ts";
import { closeStorage, deleteRoom, initStorage, saveRoom, type StoredRoom } from "./storage.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL es obligatorio para test:persistence");
const suffix = Date.now().toString(36).toUpperCase().slice(-5);
const code = ("T" + suffix).slice(0, 6);
const expiredCode = ("X" + suffix).slice(0, 6);
const room: StoredRoom = {
  code, hostId: "test-host", mode: "two-humans-ai", pairing: "human-ai", difficulty: "hard",
  players: [{ id: "test-host", name: "Prueba", seat: 0 }, { id: "test-guest", name: "Invitado", seat: 2 }],
  game: createGame(), createdAt: Date.now(),
};

try {
  await initStorage();
  await Promise.all(Array.from({ length: 12 }, (_, index) => saveRoom({
    ...room,
    players: index % 2 ? room.players : room.players.slice(0, 1),
  })));
  await saveRoom({ ...room, players: room.players });
  await closeStorage();

  const restored = await initStorage();
  const recovered = restored.find(item => item.code === code);
  if (!recovered) throw new Error("La sala no se recuperó después de reinicializar el almacenamiento");
  if (recovered.players.length !== 2) throw new Error("La última escritura concurrente no quedó persistida");
  if (!recovered.game || (recovered.game as { hands?: unknown[] }).hands?.length !== 4) {
    throw new Error("El estado completo de la partida no se rehidrató");
  }

  await saveRoom({ ...room, code: expiredCode, createdAt: Date.now() - 7 * 60 * 60 * 1000 });
  const afterExpiry = await initStorage();
  if (afterExpiry.some(item => item.code === expiredCode)) throw new Error("La sala caducada no se eliminó");

  console.log("OK: persistencia PostgreSQL, 12 escrituras concurrentes, rehidratación tras reinicio y caducidad de 6 horas.");
} finally {
  await deleteRoom(code).catch(() => undefined);
  await deleteRoom(expiredCode).catch(() => undefined);
  await closeStorage();
}
