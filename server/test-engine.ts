import { createGame, legalMoves, passTurn, playMove } from "../src/game/engine.ts";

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
console.log("OK: 100 rondas simuladas; 28 fichas conservadas y sin duplicados.");
