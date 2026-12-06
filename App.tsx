import React, { useEffect, useMemo, useState } from "react";
import {
  Alert, Linking, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity,
  View, useWindowDimensions,
} from "react-native";
import {
  chooseAiMove, createGame, formatTile, GameState, legalMoves, Move, passTurn,
  playMove, Seat, Tile,
} from "./src/game/engine";
import OnlineLobby from "./src/online/OnlineLobby";

type Pairing = "human-ai" | "mixed";
type Screen = "home" | "setup" | "game" | "online";

const C = {
  bg: "#071D18", panel: "#102C25", panel2: "#183A30", green: "#2ED39A",
  gold: "#F5C96B", text: "#F6F4E9", muted: "#9FB5AA", line: "#315347",
  red: "#F18B78", tile: "#F8F1D9", tileInk: "#18352B",
};

function PipTile({ tile, small = false, vertical = false }: { tile: Tile; small?: boolean; vertical?: boolean }) {
  return (
    <View style={[styles.tile, small && styles.tileSmall, vertical && styles.tileVertical]}>
      <Text style={[styles.tileNumber, small && styles.tileNumberSmall]}>{tile.a}</Text>
      <View style={[styles.tileDivider, vertical && styles.tileDividerVertical]} />
      <Text style={[styles.tileNumber, small && styles.tileNumberSmall]}>{tile.b}</Text>
    </View>
  );
}

function PrimaryButton({ title, onPress, secondary = false, disabled = false, inline = false }: {
  title: string; onPress: () => void; secondary?: boolean; disabled?: boolean; inline?: boolean;
}) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled}
      style={[styles.primaryButton, inline && styles.inlineButton, secondary && styles.secondaryButton, disabled && { opacity: 0.4 }]}>
      <Text style={[styles.primaryButtonText, secondary && { color: C.text }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export default function App() {
  const { width, height } = useWindowDimensions();
  const compact = width < 390;
  const shortScreen = height < 740;
  const wideScreen = width >= 900;
  const [screen, setScreen] = useState<Screen>("home");
  const [pairing, setPairing] = useState<Pairing>("human-ai");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [game, setGame] = useState<GameState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sidePrompt, setSidePrompt] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [round, setRound] = useState(1);
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    Linking.getInitialURL().then(url => {
      if (!url) return;
      try {
        const parsed = new URL(url);
        const pathInvite = /\/partida\/[A-Z0-9]{6}/i.test(parsed.pathname);
        const legacyInvite = /^[A-Z0-9]{6}$/i.test(parsed.searchParams.get("mesa") ?? "");
        if (pathInvite || legacyInvite) setScreen("online");
      } catch {
        if (/\/partida\/[A-Z0-9]{6}|[?&]mesa=[A-Z0-9]{6}/i.test(url)) setScreen("online");
      }
    }).catch(() => undefined);
  }, []);

  const startGame = (solo = false) => {
    const players = solo
      ? [
          { name: "Tú", kind: "human" as const, team: 0 as const },
          { name: "Juan", kind: "ai" as const, team: 1 as const },
          { name: "Tu compañero", kind: "ai" as const, team: 0 as const },
          { name: "Rival", kind: "ai" as const, team: 1 as const },
        ] as const
      : pairing === "human-ai"
        ? [
            { name: "Tú", kind: "human" as const, team: 0 as const },
            { name: "Juan", kind: "ai" as const, team: 1 as const },
            { name: "Amigo", kind: "human" as const, team: 0 as const },
            { name: "Rival", kind: "ai" as const, team: 1 as const },
          ] as const
        : [
            { name: "Tú", kind: "human" as const, team: 0 as const },
            { name: "Juan", kind: "ai" as const, team: 1 as const },
            { name: "Amigo", kind: "human" as const, team: 1 as const },
            { name: "Rival", kind: "ai" as const, team: 0 as const },
          ] as const;
    setGame(createGame(players as any));
    setSelected(null);
    setSidePrompt(false);
    setRound(1);
    setScreen("game");
  };

  useEffect(() => {
    if (!game || game.status !== "playing") return;
    const player = game.players[game.turn];
    if (player.kind !== "ai") return;
    setThinking(true);
    const timer = setTimeout(() => {
      const move = chooseAiMove(game, game.turn, difficulty);
      setGame(move ? playMove(game, game.turn, move) : passTurn(game, game.turn));
      setSelected(null);
      setThinking(false);
    }, 850 + Math.random() * 650);
    return () => clearTimeout(timer);
  }, [game, difficulty]);

  const currentMoves = useMemo(() => game ? legalMoves(game, game.turn) : [], [game]);
  const currentPlayer = game ? game.players[game.turn] : null;
  const hand = game && currentPlayer?.kind === "human" ? game.hands[game.turn] : [];
  const selectedMoves = selected ? currentMoves.filter(m => m.tileId === selected) : [];

  const takeTurn = (move: Move) => {
    if (!game) return;
    setGame(playMove(game, game.turn, move));
    setSelected(null);
    setSidePrompt(false);
  };

  const playSelected = () => {
    if (!selected || !game) return;
    const moves = currentMoves.filter(m => m.tileId === selected);
    if (moves.length === 1) takeTurn(moves[0]);
    else if (moves.length > 1 && Platform.OS === "web") setSidePrompt(true);
    else if (moves.length > 1) Alert.alert("¿Por qué lado?", "Elige dónde colocar la ficha.", [
      { text: "Izquierda", onPress: () => takeTurn(moves.find(m => m.side === "left")!) },
      { text: "Derecha", onPress: () => takeTurn(moves.find(m => m.side === "right")!) },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const nextRound = () => {
    if (!game) return;
    const scores = game.scores;
    const old = game.players;
    setGame(createGame(old, scores));
    setSelected(null);
    setSidePrompt(false);
    setRound(r => r + 1);
  };

  const playerName = (seat: Seat) => game?.players[seat].name ?? "";
  const teamLabel = (seat: Seat) => game?.players[seat].team === 0 ? "VERDE" : "ORO";

  if (screen === "home") return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={[styles.home, wideScreen && styles.homeWide]}>
        <View style={styles.brandMark}><Text style={styles.crown}>♛</Text></View>
        <Text style={styles.eyebrow}>EL JUEGO DE SIEMPRE, COMO NUNCA</Text>
        <Text style={styles.brandTitle}>JUAN, EL REY{"\n"}DEL DOMINÓ</Text>
        <Text style={styles.subtitle}>La mesa está puesta. ¿Te sientas?</Text>
        <View style={styles.heroTable}>
          <View style={styles.heroGlow} />
          <View style={styles.heroTiles}>
            {[{a:6,b:6,id:"66"},{a:2,b:5,id:"25"},{a:4,b:1,id:"41"}].map(t => <PipTile key={t.id} tile={t} />)}
          </View>
          <Text style={styles.heroCaption}>DOBLE SEIS. Y QUE EMPIECE LA PARTIDA.</Text>
        </View>
        <PrimaryButton title="JUGAR AHORA  →" onPress={() => setScreen("setup")} />
        <PrimaryButton title="Jugar online con amigos" secondary onPress={() => setScreen("online")} />
        <PrimaryButton title="Cómo se juega" secondary onPress={() => setShowRules(v => !v)} />
        {showRules && <View style={styles.rulesCard}>
          <Text style={styles.sectionTitle}>DOMINÓ ESPAÑOL · DOBLE SEIS</Text>
          <Text style={styles.bodyText}>28 fichas, 4 jugadores y dos parejas. Cada jugador recibe 7 fichas. Se empieza con el doble seis; si no está disponible, comienza el doble más alto. Gana la pareja que se queda sin fichas o la que tenga menos puntos cuando la partida queda bloqueada. Objetivo: llegar a 100 puntos.</Text>
        </View>}
        <Text style={styles.footer}>HECHO PARA JUGAR JUNTOS</Text>
      </ScrollView>
    </SafeAreaView>
  );

  if (screen === "online") return <OnlineLobby onBack={() => setScreen("home")} />;

  if (screen === "setup") return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={[styles.setup, wideScreen && styles.setupWide]}>
        <TouchableOpacity onPress={() => setScreen("home")}><Text style={styles.back}>‹  VOLVER</Text></TouchableOpacity>
        <Text style={styles.eyebrow}>PREPARA LA PARTIDA</Text>
        <Text style={styles.heading}>¿Cómo jugamos?</Text>
        <Text style={styles.muted}>Elige cómo quieres sentarte a la mesa.</Text>

        <Text style={styles.label}>DISTRIBUCIÓN DE PAREJAS</Text>
        <TouchableOpacity onPress={() => setPairing("human-ai")} style={[styles.option, pairing === "human-ai" && styles.optionActive]}>
          <View style={styles.optionIcon}><Text style={{fontSize:24}}>👥</Text></View>
          <View style={{flex:1}}>
            <Text style={styles.optionTitle}>Humanos contra virtuales</Text>
            <Text style={styles.optionDesc}>Tú y tu compañero contra Juan y otro rival.</Text>
          </View>
          <Text style={styles.radio}>{pairing === "human-ai" ? "●" : "○"}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setPairing("mixed")} style={[styles.option, pairing === "mixed" && styles.optionActive]}>
          <View style={styles.optionIcon}><Text style={{fontSize:24}}>🤝</Text></View>
          <View style={{flex:1}}>
            <Text style={styles.optionTitle}>Parejas mixtas</Text>
            <Text style={styles.optionDesc}>Cada persona juega con un compañero virtual.</Text>
          </View>
          <Text style={styles.radio}>{pairing === "mixed" ? "●" : "○"}</Text>
        </TouchableOpacity>

        <Text style={styles.label}>NIVEL DE LOS RIVALES VIRTUALES</Text>
        <View style={styles.levelRow}>
          {(["easy","medium","hard"] as const).map((level, i) => (
            <TouchableOpacity key={level} onPress={() => setDifficulty(level)} style={[styles.level, difficulty === level && styles.levelActive]}>
              <Text style={[styles.levelTitle, difficulty === level && {color:C.bg}]}>{["Fácil","Medio","Experto"][i]}</Text>
              <Text style={[styles.levelDesc, difficulty === level && {color:"#23463A"}]}>{["Para aprender","Equilibrado","A pensar"][i]}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <PrimaryButton title="EMPEZAR PARTIDA  →" onPress={() => startGame(false)} />
        <PrimaryButton title="Jugar solo contra 3 virtuales" secondary onPress={() => startGame(true)} />
        <View style={styles.note}><Text style={styles.noteText}>Esta modalidad es para jugar en el mismo dispositivo. Si quieres invitar a amigos desde otros móviles u ordenadores, vuelve al inicio y elige «Jugar online con amigos».</Text></View>
      </ScrollView>
    </SafeAreaView>
  );

  if (!game) return null;
  const isHumanTurn = currentPlayer?.kind === "human";
  const canPass = currentMoves.length === 0 && isHumanTurn && game.status === "playing";
  const team0 = game.players.filter(p => p.team === 0).map(p => p.name).join(" + ");
  const team1 = game.players.filter(p => p.team === 1).map(p => p.name).join(" + ");

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.gameHeader, wideScreen && styles.gameHeaderWide]}>
        <TouchableOpacity onPress={() => setScreen("setup")}><Text style={styles.back}>‹  SALIR</Text></TouchableOpacity>
        <View style={{alignItems:"center"}}>
          <Text style={[styles.gameBrand,compact&&styles.gameBrandCompact]}>♛ JUAN, EL REY DEL DOMINÓ</Text>
          <Text style={styles.roundLabel}>RONDA {round} · A 100 PUNTOS</Text>
        </View>
        <View style={{width:56}} />
      </View>

      <View style={[styles.scoreStrip, wideScreen && styles.scoreStripWide]}>
        <View style={styles.scoreTeam}>
          <Text style={styles.scoreTeamName}>PAREJA VERDE</Text>
          <Text style={styles.scoreNames}>{team0}</Text>
          <Text style={[styles.scoreNumber,{color:C.green}]}>{game.scores[0]}</Text>
        </View>
        <View style={styles.scoreDivider} />
        <View style={styles.scoreTeam}>
          <Text style={[styles.scoreTeamName,{color:C.gold}]}>PAREJA ORO</Text>
          <Text style={styles.scoreNames}>{team1}</Text>
          <Text style={[styles.scoreNumber,{color:C.gold}]}>{game.scores[1]}</Text>
        </View>
      </View>

      <View style={[styles.table, wideScreen && styles.tableWide, compact && styles.tableCompact, shortScreen && styles.tableShort]}>
        <View style={styles.seatTop}>
          <Text style={styles.seatName}>{playerName(2)}</Text>
          <Text style={styles.seatMeta}>{game.players[2].kind === "ai" ? "VIRTUAL" : "HUMANO"} · {teamLabel(2)}</Text>
          <View style={styles.opponentHand}>{game.hands[2].map((_,i)=><View key={i} style={styles.backTile}/>)}</View>
        </View>
        <View style={styles.sideSeats}>
          <View style={styles.sideSeat}>
            <Text style={styles.seatName}>{playerName(1)}</Text>
            <Text style={styles.seatMeta}>{game.players[1].kind === "ai" ? "IA" : "HUMANO"}</Text>
            <View style={styles.opponentHandVertical}>{game.hands[1].map((_,i)=><View key={i} style={styles.backTile}/>)}</View>
          </View>
          <View style={styles.boardArea}>
            {game.board.length === 0 ? <View style={styles.emptyBoard}><Text style={styles.emptyBoardText}>LA MESA TE ESPERA</Text><Text style={{color:"#6E9984",fontSize:28}}>✦</Text></View> :
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.boardTiles}>
                {game.board.map((tile,i)=><View key={tile.id + "-" + i} style={styles.boardTile}><PipTile tile={{...tile,a:tile.left,b:tile.right}} small /></View>)}
              </ScrollView>}
          </View>
          <View style={styles.sideSeat}>
            <Text style={styles.seatName}>{playerName(3)}</Text>
            <Text style={styles.seatMeta}>{game.players[3].kind === "ai" ? "IA" : "HUMANO"}</Text>
            <View style={styles.opponentHandVertical}>{game.hands[3].map((_,i)=><View key={i} style={styles.backTile}/>)}</View>
          </View>
        </View>
        <View style={styles.seatBottom}>
          <Text style={[styles.seatName,{color:C.green}]}>{playerName(game.turn)}</Text>
          <Text style={styles.seatMeta}>{isHumanTurn ? "TU TURNO" : thinking ? "PENSANDO…" : "TURNO VIRTUAL"} · {teamLabel(game.turn)}</Text>
        </View>
      </View>

      <View style={[styles.actionPanel, wideScreen && styles.actionPanelWide, compact && styles.actionPanelCompact]}>
        <View style={styles.turnMessage}><Text style={styles.turnMessageText}>{game.status === "playing" ? game.message : game.message}</Text></View>
        {game.status !== "playing" ? (
          <View style={{gap:10}}>
            <Text style={styles.resultTitle}>{game.status === "match-over" ? "¡PARTIDA COMPLETADA!" : game.winner === null ? "¡TABLAS!" : "¡RONDA TERMINADA!"}</Text>
            <PrimaryButton title={game.status === "match-over" ? "NUEVA PARTIDA" : "SIGUIENTE RONDA"} onPress={nextRound} />
            <PrimaryButton title="VOLVER AL INICIO" secondary onPress={() => setScreen("home")} />
          </View>
        ) : isHumanTurn ? (
          <>
            <View style={styles.handHeader}>
              <Text style={styles.handTitle}>TUS FICHAS</Text>
              <Text style={styles.handCount}>{hand.length} restantes</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hand}>
              {hand.map(tile => {
                const playable = currentMoves.some(m => m.tileId === tile.id);
                return <TouchableOpacity key={tile.id} onPress={() => { setSelected(tile.id); setSidePrompt(false); }} disabled={!playable}
                  style={[styles.handTile, selected === tile.id && styles.handTileSelected, !playable && styles.handTileDisabled]}>
                  <PipTile tile={tile} small={compact} />
                </TouchableOpacity>;
              })}
            </ScrollView>
            {sidePrompt && <View style={styles.sidePrompt}>
              <Text style={styles.sidePromptText}>Esta ficha encaja en los dos extremos. ¿Dónde la colocamos?</Text>
              <View style={styles.sidePromptActions}>
                <PrimaryButton inline title="IZQUIERDA" onPress={() => { const move = selectedMoves.find(m => m.side === "left"); if (move) takeTurn(move); }} disabled={!selectedMoves.some(m => m.side === "left")} />
                <PrimaryButton inline title="DERECHA" onPress={() => { const move = selectedMoves.find(m => m.side === "right"); if (move) takeTurn(move); }} disabled={!selectedMoves.some(m => m.side === "right")} />
                <TouchableOpacity onPress={() => setSidePrompt(false)} style={styles.sidePromptCancel}><Text style={styles.passText}>CANCELAR</Text></TouchableOpacity>
              </View>
            </View>}
            <View style={styles.actionButtons}>
              <PrimaryButton inline title={selected ? "COLOCAR FICHA" : "ELIGE UNA FICHA"} onPress={playSelected} disabled={!selected || selectedMoves.length === 0 || sidePrompt} />
              <TouchableOpacity onPress={() => setGame(passTurn(game,game.turn))} disabled={!canPass} style={[styles.passButton,!canPass && {opacity:0.35}]}>
                <Text style={styles.passText}>PASAR</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <View style={styles.aiThinking}><Text style={styles.aiDot}>●</Text><Text style={styles.aiText}>{thinking ? "Juan está pensando su jugada…" : "Turno de los jugadores virtuales"}</Text></View>
        )}
      </View>
      <View style={styles.gameFooter}><Text style={styles.footer}>JUAN, EL REY DEL DOMINÓ · DOBLE SEIS</Text></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:C.bg},
  home:{flexGrow:1,alignItems:"center",paddingHorizontal:24,paddingTop:30,paddingBottom:28},
  homeWide:{width:"100%",maxWidth:620,alignSelf:"center"},
  brandMark:{width:62,height:62,borderRadius:31,backgroundColor:"#15392E",borderWidth:1,borderColor:C.gold,alignItems:"center",justifyContent:"center",marginBottom:18},
  crown:{fontSize:38,color:C.gold,marginTop:-5},
  eyebrow:{color:C.gold,fontSize:10,fontWeight:"800",letterSpacing:2.2,textAlign:"center"},
  brandTitle:{color:C.text,fontSize:34,fontWeight:"900",letterSpacing:1.5,textAlign:"center",lineHeight:39,marginTop:12},
  subtitle:{color:C.muted,fontSize:14,marginTop:10},
  heroTable:{width:"100%",height:190,backgroundColor:"#174A36",borderRadius:26,marginTop:28,marginBottom:26,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#2D7556",overflow:"hidden"},
  heroGlow:{position:"absolute",width:240,height:240,borderRadius:120,borderWidth:1,borderColor:"#347B5C",opacity:.5},
  heroTiles:{flexDirection:"row",alignItems:"center",gap:10,transform:[{rotate:"-7deg"}]},
  heroCaption:{color:"#B7D5C5",fontSize:9,fontWeight:"800",letterSpacing:1.4,marginTop:20},
  tile:{width:55,height:84,backgroundColor:C.tile,borderRadius:9,borderWidth:1,borderColor:"#D6CCAD",alignItems:"center",justifyContent:"space-evenly",paddingVertical:4,shadowColor:"#000",shadowOpacity:.18,shadowRadius:3,elevation:2},
  tileSmall:{width:39,height:59,borderRadius:6,paddingVertical:2},
  tileVertical:{width:48,height:78},
  tileNumber:{fontSize:22,fontWeight:"900",color:C.tileInk},
  tileNumberSmall:{fontSize:16},
  tileDivider:{height:1,width:"70%",backgroundColor:"#B7AD91"},
  tileDividerVertical:{height:1},
  primaryButton:{backgroundColor:C.green,minHeight:52,borderRadius:15,alignItems:"center",justifyContent:"center",paddingHorizontal:18,width:"100%",marginTop:10},
  primaryButtonText:{fontSize:13,fontWeight:"900",letterSpacing:1,color:C.bg},
  inlineButton:{width:undefined,flex:1,minWidth:0,paddingHorizontal:8},
  secondaryButton:{backgroundColor:C.panel2,borderWidth:1,borderColor:C.line},
  rulesCard:{backgroundColor:C.panel,padding:16,borderRadius:16,marginTop:12,width:"100%"},
  sectionTitle:{color:C.gold,fontSize:11,fontWeight:"900",letterSpacing:1},
  bodyText:{color:C.muted,fontSize:13,lineHeight:20,marginTop:8},
  footer:{color:"#668678",fontSize:9,fontWeight:"800",letterSpacing:1.5,textAlign:"center",marginTop:22},
  setup:{padding:22,paddingBottom:32,flexGrow:1},
  setupWide:{width:"100%",maxWidth:680,alignSelf:"center"},
  back:{color:C.green,fontSize:12,fontWeight:"800",letterSpacing:1,marginBottom:28},
  heading:{fontSize:29,fontWeight:"900",color:C.text,marginTop:8},
  muted:{color:C.muted,fontSize:14,marginTop:6,marginBottom:24},
  label:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.5,marginTop:18,marginBottom:10},
  option:{flexDirection:"row",alignItems:"center",gap:12,backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:14,borderRadius:16,marginBottom:10},
  optionActive:{borderColor:C.green,backgroundColor:"#12382C"},
  optionIcon:{width:42,height:42,borderRadius:12,backgroundColor:C.panel2,alignItems:"center",justifyContent:"center"},
  optionTitle:{color:C.text,fontSize:14,fontWeight:"800"},
  optionDesc:{color:C.muted,fontSize:11,marginTop:4,lineHeight:16},
  radio:{color:C.green,fontSize:20,paddingHorizontal:3},
  levelRow:{flexDirection:"row",gap:8,marginBottom:20},
  level:{flex:1,backgroundColor:C.panel,borderRadius:13,borderWidth:1,borderColor:C.line,padding:10,alignItems:"center"},
  levelActive:{backgroundColor:C.gold,borderColor:C.gold},
  levelTitle:{color:C.text,fontSize:12,fontWeight:"900"},
  levelDesc:{color:C.muted,fontSize:9,marginTop:4},
  note:{padding:12,backgroundColor:"#0C2821",borderRadius:12,marginTop:14},
  noteText:{color:C.muted,fontSize:11,lineHeight:17},
  gameHeader:{height:58,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:14},
  gameHeaderWide:{width:"100%",maxWidth:1180,alignSelf:"center"},
  gameBrand:{color:C.text,fontSize:11,fontWeight:"900",letterSpacing:1},
  gameBrandCompact:{fontSize:8,letterSpacing:0.3},
  roundLabel:{color:C.muted,fontSize:8,letterSpacing:1,marginTop:3},
  scoreStrip:{flexDirection:"row",marginHorizontal:12,backgroundColor:C.panel,borderRadius:14,padding:10,alignItems:"center"},
  scoreStripWide:{width:"100%",maxWidth:1180,alignSelf:"center"},
  scoreTeam:{flex:1,alignItems:"center"},
  scoreTeamName:{color:C.green,fontSize:9,fontWeight:"900",letterSpacing:1},
  scoreNames:{color:C.muted,fontSize:9,marginTop:3},
  scoreNumber:{fontSize:25,fontWeight:"900",marginTop:1},
  scoreDivider:{width:1,height:42,backgroundColor:C.line},
  table:{flex:1,minHeight:220,margin:10,backgroundColor:"#155039",borderRadius:22,borderWidth:2,borderColor:"#27694C",padding:8,justifyContent:"space-between"},
  tableWide:{width:"100%",maxWidth:1180,alignSelf:"center"},
  tableCompact:{margin:7,padding:7,borderRadius:18},
  tableShort:{minHeight:190},
  seatTop:{alignItems:"center",gap:3},
  seatBottom:{alignItems:"center",gap:3},
  seatName:{color:C.text,fontSize:12,fontWeight:"900"},
  seatMeta:{color:"#A9CDB8",fontSize:8,fontWeight:"800",letterSpacing:1},
  opponentHand:{flexDirection:"row",justifyContent:"center",marginTop:5},
  opponentHandVertical:{alignItems:"center",marginTop:5},
  backTile:{width:17,height:24,borderRadius:3,backgroundColor:"#D5C79E",borderWidth:1,borderColor:"#F0E3BD",marginHorizontal:1},
  sideSeats:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flex:1,gap:5},
  sideSeat:{width:50,alignItems:"center",justifyContent:"center"},
  boardArea:{flex:1,minHeight:100,justifyContent:"center",alignItems:"center"},
  boardTiles:{alignItems:"center",justifyContent:"center",paddingHorizontal:6,gap:3},
  boardTile:{transform:[{rotate:"90deg"}],marginHorizontal:-3},
  emptyBoard:{alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#3A805D",borderStyle:"dashed",borderRadius:18,width:"100%",height:105},
  emptyBoardText:{color:"#9CC3AC",fontSize:9,fontWeight:"900",letterSpacing:1.4,marginBottom:8},
  actionPanel:{paddingHorizontal:12,paddingBottom:5},
  actionPanelWide:{width:"100%",maxWidth:1180,alignSelf:"center"},
  actionPanelCompact:{paddingHorizontal:9},
  turnMessage:{backgroundColor:C.panel,borderRadius:10,padding:9,marginBottom:8,alignItems:"center"},
  turnMessageText:{color:C.muted,fontSize:11},
  handHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:6},
  handTitle:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.4},
  handCount:{color:C.muted,fontSize:10},
  hand:{alignItems:"center",paddingVertical:5,paddingHorizontal:2,gap:7},
  handTile:{padding:2,borderRadius:10,borderWidth:1,borderColor:"transparent"},
  handTileSelected:{borderColor:C.gold,backgroundColor:"#294C3B",transform:[{translateY:-5}]},
  handTileDisabled:{opacity:.38},
  actionButtons:{flexDirection:"row",alignItems:"center",gap:10},
  sidePrompt:{backgroundColor:C.panel,borderWidth:1,borderColor:C.gold,borderRadius:12,padding:10,marginBottom:8},
  sidePromptText:{color:C.text,fontSize:12,textAlign:"center",marginBottom:8},
  sidePromptActions:{flexDirection:"row",alignItems:"center",gap:8},
  sidePromptCancel:{height:50,paddingHorizontal:12,borderRadius:14,borderWidth:1,borderColor:C.line,alignItems:"center",justifyContent:"center"},
  passButton:{height:50,paddingHorizontal:16,borderRadius:14,borderWidth:1,borderColor:C.line,alignItems:"center",justifyContent:"center"},
  passText:{color:C.muted,fontSize:11,fontWeight:"900"},
  aiThinking:{height:95,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:10},
  aiDot:{color:C.gold,fontSize:18},
  aiText:{color:C.muted,fontSize:12},
  resultTitle:{color:C.gold,fontSize:16,fontWeight:"900",textAlign:"center",marginVertical:6},
  gameFooter:{alignItems:"center",paddingBottom:8},
});
