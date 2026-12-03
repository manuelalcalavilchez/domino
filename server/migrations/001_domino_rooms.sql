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
);
CREATE INDEX IF NOT EXISTS domino_rooms_expires_at_idx ON domino_rooms (expires_at);
