export type Seat = 0 | 1 | 2 | 3;
export type Side = "left" | "right";
export type Difficulty = "easy" | "medium" | "hard";
export type Tile = { id: string; a: number; b: number };
export type PlacedTile = Tile & { left: number; right: number; by: Seat };
export type Move = { tileId: string; side: Side };
export type Player = { name: string; kind: "human" | "ai"; team: 0 | 1 };
export type GameState = {
  players: [Player, Player, Player, Player];
  hands: [Tile[], Tile[], Tile[], Tile[]];
  board: PlacedTile[];
  ends: { left: number; right: number } | null;
  turn: Seat;
  startedBy: Seat;
  passes: number;
  scores: [number, number];
  status: "playing" | "round-over" | "match-over";
  winner: 0 | 1 | null;
  message: string;
};

export const makeSet = (): Tile[] => {
  const tiles: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push({ id: `${a}-${b}`, a, b });
  return tiles;
};

const shuffle = <T,>(items: T[]): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export function createGame(players?: [Player, Player, Player, Player], scores: [number, number] = [0, 0]): GameState {
  const seats: [Player, Player, Player, Player] = players ?? [
    { name: "Tú", kind: "human", team: 0 },
    { name: "Juan", kind: "ai", team: 1 },
    { name: "Amigo", kind: "human", team: 0 },
    { name: "Rival", kind: "ai", team: 1 },
  ];
  const deck = shuffle(makeSet());
  const hands = [deck.slice(0, 7), deck.slice(7, 14), deck.slice(14, 21), deck.slice(21, 28)] as [Tile[], Tile[], Tile[], Tile[]];
  let starter: Seat = 0;
  let best = -1;
  hands.forEach((hand, seat) => hand.forEach(tile => {
    if (tile.a === tile.b && tile.a > best) { best = tile.a; starter = seat as Seat; }
  }));
  return {
    players: seats, hands, board: [], ends: null, turn: starter, startedBy: starter,
    passes: 0, scores, status: "playing", winner: null,
    message: `${seats[starter].name} empieza con el doble más alto`,
  };
}

export function legalMoves(state: GameState, seat: Seat = state.turn): Move[] {
  const hand = state.hands[seat];
  if (!state.ends) {
    const highestDouble = Math.max(...state.hands.flat().filter(t => t.a === t.b).map(t => t.a));
    return hand.filter(t => t.a === t.b && t.a === highestDouble).map(t => ({ tileId: t.id, side: "right" as Side }));
  }
  const moves: Move[] = [];
  hand.forEach(tile => {
    if (tile.a === state.ends!.left || tile.b === state.ends!.left) moves.push({ tileId: tile.id, side: "left" });
    if (tile.a === state.ends!.right || tile.b === state.ends!.right) moves.push({ tileId: tile.id, side: "right" });
  });
  return moves;
}

const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
const teamPips = (state: GameState, team: 0 | 1) =>
  state.hands.reduce((sum, hand, seat) => sum + (state.players[seat].team === team ? hand.reduce((s, t) => s + t.a + t.b, 0) : 0), 0);

// La normativa FED contabiliza las fichas que quedan en las cuatro manos,
// incluidas las del compañero de la pareja ganadora.
export const CHAMPIONSHIP_TARGET = 300;
export const remainingPips = (state: GameState) =>
  state.hands.reduce((sum, hand) => sum + hand.reduce((subtotal, tile) => subtotal + tile.a + tile.b, 0), 0);

function finishRound(state: GameState, winner: 0 | 1 | null, message: string): GameState {
  if (winner === null) return { ...state, status: "round-over", winner: null, message };
  const points = remainingPips(state);
  const scores: [number, number] = [...state.scores] as [number, number];
  scores[winner] += points;
  return { ...state, scores, status: scores[winner] >= CHAMPIONSHIP_TARGET ? "match-over" : "round-over", winner, message: `${winner === 0 ? "Pareja verde" : "Pareja dorada"} gana ${points} puntos` };
}

export function playMove(state: GameState, seat: Seat, move: Move): GameState {
  if (state.status !== "playing" || state.turn !== seat) return state;
  const tile = state.hands[seat].find(t => t.id === move.tileId);
  if (!tile || !legalMoves(state, seat).some(m => m.tileId === move.tileId && m.side === move.side)) return state;
  const hands = state.hands.map(h => h.filter(t => t.id !== tile.id)) as GameState["hands"];
  let placed: PlacedTile;
  let ends: GameState["ends"];
  if (!state.ends) {
    placed = { ...tile, left: tile.a, right: tile.b, by: seat };
    ends = { left: tile.a, right: tile.b };
  } else if (move.side === "left") {
    const match = state.ends.left;
    const other = tile.a === match ? tile.b : tile.a;
    placed = { ...tile, left: other, right: match, by: seat };
    ends = { left: other, right: state.ends.right };
  } else {
    const match = state.ends.right;
    const other = tile.a === match ? tile.b : tile.a;
    placed = { ...tile, left: match, right: other, by: seat };
    ends = { left: state.ends.left, right: other };
  }
  const next: GameState = { ...state, hands, board: [...state.board, placed], ends, turn: nextSeat(seat), passes: 0, message: `${state.players[seat].name} coloca ${tile.a}–${tile.b}` };
  if (hands[seat].length === 0) return finishRound(next, state.players[seat].team, `${state.players[seat].name} se queda sin fichas`);
  return next;
}

export function passTurn(state: GameState, seat: Seat): GameState {
  if (state.status !== "playing" || state.turn !== seat || legalMoves(state, seat).length > 0) return state;
  const passes = state.passes + 1;
  const next = { ...state, turn: nextSeat(seat), passes, message: `${state.players[seat].name} pasa` };
  if (passes >= 4) {
    const a = teamPips(next, 0);
    const b = teamPips(next, 1);
    return finishRound(next, a === b ? null : a < b ? 0 : 1, a === b ? "Partida bloqueada: empate" : "Partida bloqueada: gana la pareja con menos puntos en mano");
  }
  return next;
}

export function chooseAiMove(state: GameState, seat: Seat, difficulty: Difficulty = "medium"): Move | null {
  const moves = legalMoves(state, seat);
  if (!moves.length) return null;
  const hand = state.hands[seat];
  const scored = moves.map(move => {
    const tile = hand.find(t => t.id === move.tileId)!;
    const remaining = hand.filter(t => t.id !== tile.id);
    const counts = Array(7).fill(0) as number[];
    remaining.forEach(t => { counts[t.a]++; counts[t.b]++; });
    const flexibility = counts[tile.a] + counts[tile.b];
    const pipValue = tile.a + tile.b;
    const doublePenalty = tile.a === tile.b ? 1.5 : 0;
    const score = difficulty === "easy"
      ? Math.random() * 10
      : difficulty === "medium"
        ? pipValue * 1.4 - doublePenalty + Math.random() * 1.5
        : pipValue * 1.6 + flexibility * 0.8 - doublePenalty + (move.side === "left" ? 0.1 : 0) + Math.random() * 0.2;
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].move;
}

export function formatTile(tile: Tile): string { return `${tile.a}–${tile.b}`; }
