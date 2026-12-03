import { io } from "socket.io-client";
const base = process.env.TEST_API_URL || "http://127.0.0.1:3917";
const player1 = "rt-host-" + Date.now();
const player2 = "rt-guest-" + Date.now();
const created = await fetch(base + "/api/rooms", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({playerId:player1,playerName:"Manuel",mode:"two-humans-ai",pairing:"human-ai",difficulty:"medium"}) }).then(r=>r.json());
if (!created.room?.code) throw new Error("No se creó la sala");
const code = created.room.code;
const a = io(base, {transports:["websocket"],autoConnect:false});
const b = io(base, {transports:["websocket"],autoConnect:false});
const wait = (socket,event,ms=5000)=>new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error("Timeout "+event)),ms);socket.once(event,data=>{clearTimeout(t);resolve(data);});});
const conA=wait(a,"connect"); const conB=wait(b,"connect"); a.connect(); b.connect();
await Promise.all([conA,conB]);
const joinA = wait(a,"room:joined");
a.emit("room:join",{code,playerId:player1,playerName:"Manuel"});
const joinedA = await joinA;
const joinB = wait(b,"room:joined");
b.emit("room:join",{code,playerId:player2,playerName:"Amigo"});
const joinedB = await joinB;
if (joinedA.seat !== 0 || joinedB.seat !== 2) throw new Error("Asientos incorrectos para pareja humana: "+joinedA.seat+","+joinedB.seat);
const waitForGame = socket => new Promise((resolve,reject)=>{ const timer=setTimeout(()=>reject(new Error("Timeout game state")),8000); const handler=data=>{ if(data.game){ clearTimeout(timer); socket.off("room:state",handler); resolve(data); } }; socket.on("room:state",handler); });
const stateA = waitForGame(a);
const stateB = waitForGame(b);
a.emit("game:start",{code,playerId:player1});
const [sa,sb] = await Promise.all([stateA,stateB]);
if (!sa.game || !sb.game) throw new Error("La partida no arrancó");
if (sa.game.hand.length !== 7 || sb.game.hand.length !== 7) throw new Error("Las manos no tienen siete fichas");
if (sa.game.players[0].team !== 0 || sa.game.players[2].team !== 0) throw new Error("Las personas no quedaron en la misma pareja");
if (sa.game.handCounts.length !== 4) throw new Error("No se recibieron los conteos de las cuatro manos");
const activeSocket = sa.game.turn === sa.seat ? a : sb.game.turn === sb.seat ? b : null;
const activeState = activeSocket === a ? sa : activeSocket === b ? sb : null;
if (!activeSocket || !activeState) throw new Error("El turno no quedó en un jugador humano");
const handBefore=activeState.game.hand.length;
const ends=activeState.game.ends;
let legalTile=null, legalSide="right";
for (const tile of activeState.game.hand) {
  if (!ends && tile.a===6 && tile.b===6) { legalTile=tile; break; }
  if (ends && (tile.a===ends.left || tile.b===ends.left)) { legalTile=tile; legalSide="left"; break; }
  if (ends && (tile.a===ends.right || tile.b===ends.right)) { legalTile=tile; legalSide="right"; break; }
}
const hasLegalMove=Boolean(legalTile);
const afterAction = new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("No llegó el estado tras la acción")),5000);const handler=data=>{if(data.game && (data.game.turn!==activeState.game.turn || data.game.status!=="playing") && data.game.hand.length===handBefore-(hasLegalMove?1:0)){clearTimeout(timer);activeSocket.off("room:state",handler);resolve(data);}};activeSocket.on("room:state",handler);});
const activePlayerId=activeState.seat===joinedA.seat?player1:player2;
if(hasLegalMove) {
  activeSocket.emit("game:move",{code,playerId:activePlayerId,tileId:legalTile.id,side:legalSide});
  activeSocket.emit("game:move",{code,playerId:activePlayerId,tileId:legalTile.id,side:legalSide});
} else activeSocket.emit("game:pass",{code,playerId:activePlayerId});
const updated = await afterAction;
if (hasLegalMove && updated.game.hand.length !== handBefore-1) throw new Error("La mano no se actualizó después de colocar");
console.log("OK: sala "+code+", dos jugadores conectados, parejas correctas, manos privadas, partida iniciada y turno sincronizado ("+(hasLegalMove?"jugada":"pase")+").");

a.disconnect(); b.disconnect();
