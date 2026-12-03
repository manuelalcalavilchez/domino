import { readFileSync } from "node:fs";
import { Pool } from "pg";

export type StoredPlayer = { id: string; name: string; seat: 0 | 1 | 2 | 3 };
export type StoredRoom = {
  code: string;
  hostId: string;
  mode: "four-humans" | "two-humans-ai";
  pairing: "human-ai" | "mixed";
  difficulty: "easy" | "medium" | "hard";
  players: StoredPlayer[];
  game: unknown | null;
  createdAt: number;
};

let pool: Pool | null = null;

export async function initStorage(): Promise<StoredRoom[]> {
  const connectionString = process.env.DATABASE_URL
    ?? (process.env.DATABASE_URL_FILE ? readFileSync(process.env.DATABASE_URL_FILE, "utf8").trim() : undefined);
  if (!connectionString) {
    console.warn("[storage] DATABASE_URL no configurada; usando memoria (sin persistencia).");
    return [];
  }
  pool = new Pool({
    connectionString,
    max: 8,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "juan-el-rey-del-domino",
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS domino_rooms (
      code text PRIMARY KEY,
      host_id text NOT NULL,
      mode text NOT NULL CHECK (mode IN ('four-humans','two-humans-ai')),
      pairing text NOT NULL CHECK (pairing IN ('human-ai','mixed')),
      difficulty text NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
      players jsonb NOT NULL,
      game_state jsonb,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS domino_rooms_expires_at_idx ON domino_rooms (expires_at)");
  await pool.query("DELETE FROM domino_rooms WHERE expires_at <= now()");
  const { rows } = await pool.query(`
    SELECT code, host_id, mode, pairing, difficulty, players, game_state,
           (extract(epoch from created_at) * 1000)::bigint AS created_at_ms
    FROM domino_rooms
    WHERE expires_at > now()
    ORDER BY created_at
  `);
  return rows.map(row => ({
    code: row.code,
    hostId: row.host_id,
    mode: row.mode,
    pairing: row.pairing,
    difficulty: row.difficulty,
    players: row.players,
    game: row.game_state,
    createdAt: Number(row.created_at_ms),
  }));
}

export async function saveRoom(room: StoredRoom): Promise<void> {
  if (!pool) return;
  const players = room.players.map(({ id, name, seat }) => ({ id, name, seat }));
  await pool.query(`
    INSERT INTO domino_rooms (code, host_id, mode, pairing, difficulty, players, game_state, created_at, updated_at, expires_at)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,to_timestamp($8 / 1000.0),now(),to_timestamp($8 / 1000.0) + interval '6 hours')
    ON CONFLICT (code) DO UPDATE SET
      host_id=EXCLUDED.host_id, mode=EXCLUDED.mode, pairing=EXCLUDED.pairing,
      difficulty=EXCLUDED.difficulty, players=EXCLUDED.players, game_state=EXCLUDED.game_state,
      updated_at=now(), expires_at=EXCLUDED.expires_at
  `, [room.code, room.hostId, room.mode, room.pairing, room.difficulty, JSON.stringify(players), room.game === null ? null : JSON.stringify(room.game), room.createdAt]);
}

export async function deleteRoom(code: string): Promise<void> {
  if (pool) await pool.query("DELETE FROM domino_rooms WHERE code = $1", [code]);
}

export async function deleteExpiredRooms(): Promise<string[]> {
  if (!pool) return [];
  const { rows } = await pool.query("DELETE FROM domino_rooms WHERE expires_at <= now() RETURNING code");
  return rows.map(row => String(row.code));
}

export function storageEnabled(): boolean {
  return pool !== null;
}

export async function closeStorage(): Promise<void> {
  if (pool) await pool.end();
  pool = null;
}
