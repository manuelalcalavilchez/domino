import { CHAMPIONSHIP_TARGET, createGame, legalMoves, passTurn, playMove, type GameState } from "../src/game/engine.ts";

for (let run = 0; run < 100; run++) {
  let game = createGame();
  const opening = legalMoves(game, game.turn);
  if (opening.length !== 1 || game.hands[game.turn].find(t => t.id === opening[0].tileId)?.id !== "6-6") {
    throw new Error("La apertura debe ser con el doble seis");
  }
  let turns = 0;
  while (game.status === "playing" && turns++ < 250) {
    const seat = game.turn;
    const moves = legalMoves(game, seat);
    if (!moves.length) game = passTurn(game, seat);
    else {
      const move = moves[Math.floor(Math.random() * moves.length)];
      game = playMove(game, seat, move);
    }
    const ids = [...game.board.map(t => t.id), ...game.hands.flat().map(t => t.id)];
    if (new Set(ids).size !== ids.length) throw new Error("Ficha duplicada detectada");
    if (ids.length !== 28) throw new Error(`Se esperaban 28 fichas, hay ${ids.length}`);
  }
  if (game.status === "playing") throw new Error("La ronda no terminó dentro del límite de turnos");
}
const scoringPlayers = [
  { name: "Juan", kind: "human" as const, team: 0 as const },
  { name: "Rival 1", kind: "ai" as const, team: 1 as const },
  { name: "Compañero", kind: "human" as const, team: 0 as const },
  { name: "Rival 2", kind: "ai" as const, team: 1 as const },
] as const;
const base = createGame(scoringPlayers as unknown as GameState["players"], [290, 0]);
const dominoState: GameState = {
  ...base,
  hands: [
    [{ id: "0-0", a: 0, b: 0 }],
    [{ id: "1-2", a: 1, b: 2 }],
    [{ id: "3-4", a: 3, b: 4 }],
    [{ id: "5-6", a: 5, b: 6 }],
  ],
  ends: { left: 0, right: 0 },
  turn: 0,
  status: "playing",
};
const dominoResult = playMove(dominoState, 0, { tileId: "0-0", side: "right" });
if (dominoResult.scores[0] !== 311 || dominoResult.status !== "match-over") {
  throw new Error("La puntuación de campeonato debe sumar las cuatro manos y terminar en 300 o más.");
}

const blockedState: GameState = {
  ...base,
  hands: [
    [{ id: "0-0", a: 0, b: 0 }],
    [{ id: "3-3", a: 3, b: 3 }],
    [{ id: "0-1", a: 0, b: 1 }],
    [{ id: "4-4", a: 4, b: 4 }],
  ],
  ends: { left: 5, right: 6 },
  turn: 0,
  passes: 3,
  status: "playing",
};
const blockedResult = passTurn(blockedState, 0);
if (blockedResult.winner !== 0 || blockedResult.scores[0] !== 305) {
  throw new Error("El cierre debe premiar a la pareja con menos tantos y sumar las cuatro manos.");
}
if (CHAMPIONSHIP_TARGET !== 300) throw new Error("La partida de campeonato debe jugarse a 300 puntos.");

console.log("OK: 100 rondas simuladas; 28 fichas conservadas; puntuación FED a 300 puntos verificada.");
