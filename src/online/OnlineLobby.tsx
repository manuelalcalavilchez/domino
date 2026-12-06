import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Alert, Linking, Platform, SafeAreaView, ScrollView, StyleSheet, Text,
  TextInput, TouchableOpacity, View, useWindowDimensions,
} from "react-native";
import { io, Socket } from "socket.io-client";
import type { Move, Seat, Side, Tile } from "../game/engine";

const API = process.env.EXPO_PUBLIC_API_URL || "https://domino.tecnologiaalcala.com";
const P = { bg:"#071D18", panel:"#102C25", panel2:"#183A30", green:"#2ED39A", gold:"#F5C96B", text:"#F6F4E9", muted:"#9FB5AA", line:"#315347", tile:"#F8F1D9", ink:"#18352B" };

type Room = { code:string; mode:"four-humans"|"two-humans-ai"; pairing:"human-ai"|"mixed"; difficulty:"easy"|"medium"|"hard"; players:{id:string;name:string;seat:Seat}[]; started:boolean };
type OnlineGame = { players:{name:string;kind:"human"|"ai";team:0|1}[]; board:(Tile & {left:number;right:number;by:Seat})[]; ends:{left:number;right:number}|null; turn:Seat; scores:[number,number]; status:"playing"|"round-over"|"match-over"; winner:0|1|null; message:string; hand:Tile[]; handCounts:number[] };
type ServerState = { room:Room; game:OnlineGame|null; seat:Seat };

const PIP_LAYOUT: Record<number, number[]> = {
  0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8],
  4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function PipFace({value,small=false}:{value:number;small?:boolean}) {
  const active = PIP_LAYOUT[value] ?? [];
  return <View style={[s.pipGrid,small&&s.pipGridSmall]}>
    {Array.from({length:9},(_,i)=><View key={i} style={s.pipSlot}>
      {active.includes(i)&&<View style={[s.pipDot,small&&s.pipDotSmall]}><View style={s.pipHighlight}/></View>}
    </View>)}
  </View>;
}

function TileView({tile,small=false,horizontal=false}:{tile:Tile;small?:boolean;horizontal?:boolean}) {
  return <View style={[s.tile,small&&s.tileSmall,horizontal&&s.tileHorizontal]}>
    <View style={[s.tileFaces,horizontal&&s.tileFacesHorizontal]}>
      <PipFace value={tile.a} small={small}/>
      <View style={[s.tileLine,horizontal&&s.tileLineHorizontal]}/>
      <PipFace value={tile.b} small={small}/>
    </View>
  </View>;
}
function Button({label,onPress,muted=false,disabled=false}:{label:string;onPress:()=>void;muted?:boolean;disabled?:boolean}) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={[s.button,muted&&s.buttonMuted,disabled&&{opacity:.35}]}><Text style={[s.buttonText,muted&&{color:P.text}]}>{label}</Text></TouchableOpacity>;
}
function movesFor(hand:Tile[],ends:OnlineGame["ends"]):Move[] {
  if(!ends) return hand.filter(t=>t.a===t.b&&t.id==="6-6").map(t=>({tileId:t.id,side:"right" as Side}));
  const moves:Move[]=[];
  hand.forEach(t=>{if(t.a===ends.left||t.b===ends.left)moves.push({tileId:t.id,side:"left"});if(t.a===ends.right||t.b===ends.right)moves.push({tileId:t.id,side:"right"});});
  return moves;
}

export default function OnlineLobby({onBack}:{onBack:()=>void}) {
  const {width,height}=useWindowDimensions();
  const compact=width<390;
  const shortScreen=height<740;
  const wideScreen=width>=900;
  const [name,setName]=useState(()=>{
    if(Platform.OS==="web"&&typeof window!=="undefined"){
      try{return window.localStorage.getItem("juan-domino-player-name")??"";}catch{return "";}
    }
    return "";
  });
  const [joinCode,setJoinCode]=useState("");
  const [invitePhone,setInvitePhone]=useState("");
  const [mode,setMode]=useState<"four-humans"|"two-humans-ai">("four-humans");
  const [pairing,setPairing]=useState<"human-ai"|"mixed">("human-ai");
  const [difficulty,setDifficulty]=useState<"easy"|"medium"|"hard">("medium");
  const [room,setRoom]=useState<Room|null>(null);
  const [game,setGame]=useState<OnlineGame|null>(null);
  const [seat,setSeat]=useState<Seat>(0);
  const [playerId]=useState(()=>{
    const createId=()=>`guest-${Math.random().toString(36).slice(2,11)}`;
    if(Platform.OS==="web"&&typeof window!=="undefined"){
      const key="juan-domino-player-id";
      try {
        const saved=window.localStorage.getItem(key);
        if(saved)return saved;
        const next=createId();
        window.localStorage.setItem(key,next);
        return next;
      } catch { return createId(); }
    }
    return createId();
  });
  const [socket,setSocket]=useState<Socket|null>(null);
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [sidePrompt,setSidePrompt]=useState(false);
  const legal=useMemo(()=>game?movesFor(game.hand,game.ends):[],[game]);
  const inviteOrigin = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : API;
  const inviteUrl=room?`${inviteOrigin}/partida/${room.code}`:"";

  useEffect(()=>()=>{socket?.disconnect();},[socket]);
  useEffect(()=>{
    const acceptInvite=(url:string)=>{
      let code = url.match(/partida\/([A-Z0-9]{6})/i)?.[1];
      if (!code) {
        try { code = new URL(url, API).searchParams.get("mesa") ?? undefined; }
        catch { code = url.match(/[?&]mesa=([A-Z0-9]{6})/i)?.[1]; }
      }
      if(code && /^[A-Z0-9]{6}$/i.test(code)){
        setJoinCode(code.toUpperCase());
        setError("Invitación detectada. Comprueba tu nombre y pulsa «Unirme a la partida».");
      }
    };
    Linking.getInitialURL().then(url=>{if(url)acceptInvite(url);});
    const subscription=Linking.addEventListener("url",({url})=>acceptInvite(url));
    return ()=>subscription.remove();
  },[]);

  const connectRoom=(code:string)=>{
    const client=io(API,{transports:["websocket","polling"],reconnection:true});
    setSocket(client);
    client.on("connect",()=>client.emit("room:join",{code,playerId,playerName:name.trim()||"Jugador"}));
    client.on("room:joined",(data:{seat:Seat;room:Room})=>{setSeat(data.seat);setRoom(data.room);setError("");});
    client.on("room:state",(data:ServerState)=>{setRoom(data.room);setGame(data.game);setSeat(data.seat);setSelected(null);});
    client.on("room:error",(data:{message:string})=>{setError(data.message);});
    client.on("connect_error",()=>setError("No se pudo conectar con el servidor. Comprueba la dirección del servicio."));
  };

  const createRoom=async()=>{
    if(!name.trim()){setError("Escribe tu nombre para continuar.");return;}
    setBusy(true);setError("");
    try{
      const response=await fetch(`${API}/api/rooms`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({playerId,playerName:name.trim(),mode,pairing,difficulty})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"No se pudo crear la mesa");
      setRoom(data.room);connectRoom(data.room.code);
    }catch(e){setError(e instanceof Error?e.message:"Error de conexión");}
    finally{setBusy(false);}
  };
  const joinRoom=()=>{
    const code=joinCode.trim().toUpperCase();
    if(code.length<6){setError("Introduce el codigo de seis caracteres.");return;}
    if(!name.trim()){setError("Escribe tu nombre para continuar.");return;}
    setBusy(true);setError("");
    const client=io(API,{transports:["websocket","polling"],reconnection:true});
    setSocket(client);
    client.on("connect",()=>client.emit("room:join",{code,playerId,playerName:name.trim()}));
    client.on("room:joined",(data:{seat:Seat;room:Room})=>{setSeat(data.seat);setRoom(data.room);setError("");setBusy(false);});
    client.on("room:state",(data:ServerState)=>{setRoom(data.room);setGame(data.game);setSeat(data.seat);setSelected(null);});
    client.on("room:error",(data:{message:string})=>{setError(data.message);setBusy(false);});
    client.on("connect_error",()=>{setBusy(false);setError("No se pudo conectar con el servidor.");});
  };
  const shareInvite=async()=>{
    if(!room)return;
    const message = "¡Hola! Te invito a jugar al dominó conmigo.\n\n🎲 Mesa: "+room.code+"\n\nEntra directamente desde este enlace: "+inviteUrl+"\n\nNo necesitas registrarte; puedes entrar como invitado.";
    let phone = invitePhone.replace(/\D/g,"");
    if(phone.startsWith("00"))phone=phone.slice(2);
    if(phone.length===9)phone="34"+phone;
    if(phone && (phone.length<8 || phone.length>15)){
      setError("Comprueba el teléfono: incluye el prefijo del país, por ejemplo +34 600 000 000.");
      return;
    }
    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    try{
      if(Platform.OS==="web"){
        if(typeof window!=="undefined")window.open(whatsappUrl,"_blank","noopener,noreferrer");
      }else{
        await Linking.openURL(whatsappUrl);
      }
      setError("");
    }catch{
      setError("No se pudo abrir WhatsApp. Comprueba que está instalado y vuelve a intentarlo.");
    }
  };
  const start=()=>socket?.emit("game:start",{code:room?.code,playerId});
  const play=(move:Move)=>{socket?.emit("game:move",{code:room?.code,playerId,tileId:move.tileId,side:move.side});setSelected(null);};
  const pass=()=>{socket?.emit("game:pass",{code:room?.code,playerId});setSelected(null);};
  const playSelected=()=>{
    if(!selected||!game)return;
    const options=legal.filter(m=>m.tileId===selected);
    if(options.length===1)play(options[0]);
    else if(options.length>1){
      if(Platform.OS === "web") setSidePrompt(true);
      else Alert.alert("\u00bfPor qu\u00e9 lado?", "Elige d\u00f3nde colocar la ficha.",[
        {text:"Izquierda",onPress:()=>play(options.find(m=>m.side==="left")!)},
        {text:"Derecha",onPress:()=>play(options.find(m=>m.side==="right")!)},
        {text:"Cancelar",style:"cancel"},
      ]);
    }
  };
  const leave=()=>{socket?.disconnect();setSocket(null);setRoom(null);setGame(null);setSelected(null);setSidePrompt(false);onBack();};

  if(!room)return <SafeAreaView style={s.safe}><ScrollView contentContainerStyle={[s.container,wideScreen&&s.containerWide]}>
    <TouchableOpacity onPress={onBack}><Text style={s.back}>‹  VOLVER</Text></TouchableOpacity>
    <Text style={s.kicker}>MESA PRIVADA · EN TIEMPO REAL</Text><Text style={s.heading}>Juega con tus amigos</Text>
    <Text style={s.description}>Crea una mesa y comparte el código por WhatsApp, o entra en la mesa de un contacto.</Text>
    <Text style={s.label}>TU NOMBRE</Text>
    <TextInput value={name} onChangeText={value=>{setName(value);if(Platform.OS==="web"&&typeof window!=="undefined"){try{window.localStorage.setItem("juan-domino-player-name",value);}catch{}}}} placeholder="Escribe el nombre que verán los demás" placeholderTextColor="#789487" style={s.input} maxLength={24} autoCapitalize="words" returnKeyType="done"/>
    <Text style={s.label}>TIPO DE PARTIDA</Text>
    <TouchableOpacity onPress={()=>setMode("four-humans")} style={[s.choice,mode==="four-humans"&&s.choiceOn]}>
      <Text style={s.choiceTitle}>4 jugadores reales</Text><Text style={s.choiceText}>Cuatro móviles, dos parejas.</Text>
    </TouchableOpacity>
    <TouchableOpacity onPress={()=>setMode("two-humans-ai")} style={[s.choice,mode==="two-humans-ai"&&s.choiceOn]}>
      <Text style={s.choiceTitle}>2 personas + 2 virtuales</Text><Text style={s.choiceText}>Dos amigos online y dos rivales controlados por IA.</Text>
    </TouchableOpacity>
    <Text style={s.label}>PAREJAS</Text>
    <View style={s.row}>
      <TouchableOpacity onPress={()=>setPairing("human-ai")} style={[s.pill,pairing==="human-ai"&&s.pillOn]}><Text style={[s.pillText,pairing==="human-ai"&&s.pillTextOn]}>Humanos vs IA</Text></TouchableOpacity>
      <TouchableOpacity onPress={()=>setPairing("mixed")} style={[s.pill,pairing==="mixed"&&s.pillOn]}><Text style={[s.pillText,pairing==="mixed"&&s.pillTextOn]}>Parejas mixtas</Text></TouchableOpacity>
    </View>
    <Text style={s.label}>NIVEL DE LA IA</Text>
    <View style={s.row}>{(["easy","medium","hard"] as const).map((v,i)=><TouchableOpacity key={v} onPress={()=>setDifficulty(v)} style={[s.pill,{flex:1},difficulty===v&&s.pillOn]}><Text style={[s.pillText,difficulty===v&&s.pillTextOn]}>{["Fácil","Medio","Experto"][i]}</Text></TouchableOpacity>)}</View>
    <Button label={busy?"CREANDO MESA…":"CREAR MESA PRIVADA"} onPress={createRoom} disabled={busy}/>
    {busy&&<ActivityIndicator color={P.green} style={{marginTop:10}}/>}
    <View style={s.separator}><View style={s.separatorLine}/><Text style={s.separatorText}>O ENTRA EN UNA MESA</Text><View style={s.separatorLine}/></View>
    <TextInput value={joinCode} onChangeText={setJoinCode} placeholder="CÓDIGO DE 6 CARACTERES" placeholderTextColor="#789487" autoCapitalize="characters" maxLength={6} style={[s.input,{textAlign:"center",letterSpacing:4,fontWeight:"900"}]}/>
    <Button label="UNIRME A LA PARTIDA" onPress={joinRoom} muted disabled={busy}/>
    {!!error&&<Text style={s.error}>{error}</Text>}
    <Text style={s.foot}>Las mesas privadas se cierran automáticamente tras 6 horas.</Text>
  </ScrollView></SafeAreaView>;

  if(!game)return <SafeAreaView style={s.safe}><ScrollView contentContainerStyle={[s.container,wideScreen&&s.containerWide]}>
    <TouchableOpacity onPress={leave}><Text style={s.back}>‹  SALIR DE LA MESA</Text></TouchableOpacity>
    <Text style={s.kicker}>INVITACIÓN LISTA</Text><Text style={s.heading}>Mesa {room.code}</Text>
    <Text style={s.description}>Comparte el código con tus contactos. Cuando estén sentados, quien creó la mesa podrá iniciar.</Text>
    <View style={s.codeCard}><Text style={s.codeLabel}>NÚMERO DE MESA / INVITACIÓN</Text><Text style={s.code}>{room.code}</Text><Text style={s.codeHint}>{room.mode==="four-humans"?"4 jugadores reales":"2 personas + 2 virtuales"}</Text></View>
    <Text style={s.label}>WHATSAPP DEL INVITADO</Text>
    <TextInput value={invitePhone} onChangeText={setInvitePhone} placeholder="+34 600 000 000" placeholderTextColor="#789487" style={s.input} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber"/>
    <Text style={s.hint}>Prepararemos el mensaje con el número de mesa y el enlace directo. WhatsApp se abrirá listo para que pulses Enviar.</Text>
    <Button label="ABRIR WHATSAPP Y PREPARAR INVITACIÓN" onPress={shareInvite}/>
    <Text style={s.label}>JUGADORES CONECTADOS ({room.players.length}/{room.mode==="four-humans"?4:2})</Text>
    {room.players.map(p=><View key={p.id} style={s.playerRow}><Text style={s.playerSeat}>ASIENTO {p.seat+1}</Text><Text style={s.playerName}>{p.name}{p.id===playerId?" (tú)":""}</Text></View>)}
    {room.mode==="two-humans-ai"&&<Text style={s.hint}>Los dos asientos restantes los ocupará la inteligencia artificial.</Text>}
    {room.players.length===(room.mode==="four-humans"?4:2)&&room.players[0]?.id===playerId?<Button label="EMPEZAR PARTIDA" onPress={start}/>:<Text style={s.wait}>Esperando a que se sienten los demás…</Text>}
    {!!error&&<Text style={s.error}>{error}</Text>}
  </ScrollView></SafeAreaView>;

  const isMyTurn=game.turn===seat;
  const canPass=isMyTurn&&legal.length===0&&game.status==="playing";
  const selectedMoves=selected?legal.filter(m=>m.tileId===selected):[];
  return <SafeAreaView style={s.safe}><View style={[s.gameHeader,wideScreen&&s.gameHeaderWide]}>
    <TouchableOpacity onPress={leave}><Text style={s.back}>‹ SALIR</Text></TouchableOpacity>
    <View style={{alignItems:"center"}}><Text style={[s.gameTitle,compact&&s.gameTitleCompact]}>♛ JUAN, EL REY DEL DOMINÓ</Text><Text style={s.codeHint}>MESA {room.code}</Text></View>
    <TouchableOpacity onPress={shareInvite}><Text style={s.share}>INVITAR</Text></TouchableOpacity>
  </View>
  <View style={[s.scoreRow,wideScreen&&s.scoreRowWide]}><View style={s.score}><Text style={s.scoreLabel}>PAREJA VERDE</Text><Text style={s.scoreNumber}>{game.scores[0]}</Text></View><View style={s.score}><Text style={[s.scoreLabel,{color:P.gold}]}>PAREJA ORO</Text><Text style={[s.scoreNumber,{color:P.gold}]}>{game.scores[1]}</Text></View></View>
  <Text style={s.scoreHint}>CAMPEONATO · OBJETIVO 300 TANTOS</Text>
  <View style={[s.table,wideScreen&&s.tableWide,compact&&s.tableCompact,shortScreen&&s.tableShort]}>
    <View style={s.seatTop}><Text style={s.seatName}>{game.players[2]?.name}</Text><Text style={s.seatCount}>{game.handCounts[2]} fichas</Text></View>
    <View style={s.tableMiddle}>
      <View style={s.sideSeat}><Text style={s.seatName}>{game.players[1]?.name}</Text><Text style={s.seatCount}>{game.handCounts[1]}</Text></View>
      <ScrollView horizontal contentContainerStyle={s.board} showsHorizontalScrollIndicator={false}>
        {game.board.length?game.board.map((t,i)=><View key={t.id+"-"+i} style={s.boardTile}><TileView tile={{id:t.id,a:t.left,b:t.right}} small horizontal/></View>):<Text style={s.wait}>Esperando primera ficha…</Text>}
      </ScrollView>
      <View style={s.sideSeat}><Text style={s.seatName}>{game.players[3]?.name}</Text><Text style={s.seatCount}>{game.handCounts[3]}</Text></View>
    </View>
    <View style={s.seatBottom}><Text style={[s.seatName,{color:isMyTurn?P.green:P.text}]}>{game.players[seat]?.name} {isMyTurn?"· TU TURNO":""}</Text><Text style={s.seatCount}>{game.handCounts[seat]} fichas</Text></View>
  </View>
  <View style={[s.message,wideScreen&&s.messageWide]}><Text style={s.messageText}>{game.message}</Text></View>
  {game.status!=="playing"?<View style={s.endPanel}><Text style={s.endTitle}>{game.status==="match-over"?"¡PARTIDA COMPLETADA!":game.winner===null?"¡EMPATE!":"¡RONDA TERMINADA!"}</Text>{room.players[0]?.id===playerId?<Button label="SIGUIENTE RONDA" onPress={()=>socket?.emit("game:next-round",{code:room.code,playerId})}/>:<Text style={s.wait}>Esperando a que quien creó la mesa continúe…</Text>}</View>:
    <View style={[s.handPanel,wideScreen&&s.handPanelWide,compact&&s.handPanelCompact]}><View style={s.handHead}><Text style={s.label}>TUS FICHAS</Text><Text style={s.seatCount}>{game.hand.length} restantes</Text></View>
      <ScrollView horizontal contentContainerStyle={s.hand} showsHorizontalScrollIndicator={false}>
        {game.hand.map(t=>{const playable=legal.some(m=>m.tileId===t.id);return <TouchableOpacity key={t.id} disabled={!playable||!isMyTurn} onPress={()=>{setSelected(t.id);setSidePrompt(false);}} style={[s.handItem,selected===t.id&&s.handSelected,!playable&&s.handDisabled]}><TileView tile={t} small={compact}/></TouchableOpacity>;})}
      </ScrollView>
      {sidePrompt&&<View style={s.sidePrompt}><Text style={s.messageText}>Elige el extremo donde colocar la ficha</Text><View style={s.handActions}><Button label="IZQUIERDA" onPress={()=>{const m=selectedMoves.find(x=>x.side==="left");if(m)play(m);setSidePrompt(false);}} disabled={!selectedMoves.some(x=>x.side==="left")}/><Button label="DERECHA" onPress={()=>{const m=selectedMoves.find(x=>x.side==="right");if(m)play(m);setSidePrompt(false);}} disabled={!selectedMoves.some(x=>x.side==="right")}/><Button label="CANCELAR" muted onPress={()=>setSidePrompt(false)}/></View></View>}
      <View style={s.handActions}><Button label="COLOCAR FICHA" onPress={playSelected} disabled={!isMyTurn||!selected||!selectedMoves.length||sidePrompt}/><TouchableOpacity onPress={pass} disabled={!canPass} style={[s.passBtn,!canPass&&{opacity:.3}]}><Text style={s.passText}>PASAR</Text></TouchableOpacity></View>
    </View>}
  </SafeAreaView>;
}

const s=StyleSheet.create({
 safe:{flex:1,backgroundColor:P.bg},container:{padding:22,paddingBottom:34,flexGrow:1},containerWide:{width:"100%",maxWidth:680,alignSelf:"center"},
 back:{color:P.green,fontWeight:"900",fontSize:12,letterSpacing:1,marginBottom:24},
 kicker:{color:P.gold,fontWeight:"900",fontSize:10,letterSpacing:2},heading:{color:P.text,fontWeight:"900",fontSize:29,marginTop:8},description:{color:P.muted,fontSize:13,lineHeight:20,marginTop:8,marginBottom:12},
 label:{color:P.gold,fontWeight:"900",fontSize:10,letterSpacing:1.5,marginTop:17,marginBottom:9},
 input:{backgroundColor:P.panel,borderWidth:1,borderColor:P.line,borderRadius:12,padding:14,color:P.text,fontSize:14},
 choice:{backgroundColor:P.panel,borderWidth:1,borderColor:P.line,borderRadius:13,padding:14,marginBottom:8},choiceOn:{borderColor:P.green,backgroundColor:"#12382C"},choiceTitle:{color:P.text,fontSize:14,fontWeight:"900"},choiceText:{color:P.muted,fontSize:11,marginTop:4},
 row:{flexDirection:"row",gap:8},pill:{backgroundColor:P.panel,borderWidth:1,borderColor:P.line,borderRadius:10,padding:11,alignItems:"center",justifyContent:"center"},pillOn:{backgroundColor:P.gold,borderColor:P.gold},pillText:{color:P.muted,fontSize:11,fontWeight:"800"},pillTextOn:{color:P.bg},
 button:{backgroundColor:P.green,minHeight:50,borderRadius:13,alignItems:"center",justifyContent:"center",paddingHorizontal:14,marginTop:12},buttonMuted:{backgroundColor:P.panel2,borderWidth:1,borderColor:P.line},buttonText:{color:P.bg,fontSize:12,fontWeight:"900",letterSpacing:1},
 separator:{flexDirection:"row",alignItems:"center",gap:10,marginVertical:18},separatorLine:{height:1,backgroundColor:P.line,flex:1},separatorText:{color:P.muted,fontSize:9,fontWeight:"900",letterSpacing:1},
 error:{color:"#FF9C8B",fontSize:12,marginTop:12},foot:{color:"#668678",fontSize:10,textAlign:"center",marginTop:22},
 codeCard:{backgroundColor:P.panel,borderRadius:18,borderWidth:1,borderColor:P.line,alignItems:"center",padding:22,marginVertical:16},codeLabel:{color:P.gold,fontSize:10,fontWeight:"900",letterSpacing:1.5},code:{color:P.text,fontSize:42,fontWeight:"900",letterSpacing:7,marginVertical:7},codeHint:{color:P.muted,fontSize:10},
 playerRow:{flexDirection:"row",justifyContent:"space-between",padding:13,backgroundColor:P.panel,borderRadius:10,marginBottom:7},playerSeat:{color:P.green,fontSize:10,fontWeight:"900"},playerName:{color:P.text,fontSize:12,fontWeight:"800"},hint:{color:P.muted,fontSize:11,marginTop:7,lineHeight:17},wait:{color:P.muted,fontSize:12,textAlign:"center",marginTop:16},
 gameHeader:{height:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12},gameHeaderWide:{width:"100%",maxWidth:1180,alignSelf:"center"},gameTitle:{color:P.text,fontSize:10,fontWeight:"900",letterSpacing:1},gameTitleCompact:{fontSize:7,letterSpacing:0.2},share:{color:P.green,fontSize:10,fontWeight:"900"},
 scoreRow:{flexDirection:"row",marginHorizontal:12,backgroundColor:P.panel,borderRadius:12,padding:8},scoreRowWide:{width:"100%",maxWidth:1180,alignSelf:"center"},score:{flex:1,alignItems:"center"},scoreLabel:{color:P.green,fontSize:9,fontWeight:"900"},scoreNumber:{color:P.green,fontSize:22,fontWeight:"900"},scoreHint:{color:"#73998A",fontSize:8,fontWeight:"800",letterSpacing:1,textAlign:"center",marginTop:3},
 table:{flex:1,minHeight:210,margin:9,backgroundColor:"#155039",borderRadius:20,borderWidth:2,borderColor:"#27694C",padding:8,justifyContent:"space-between"},tableWide:{width:"100%",maxWidth:1180,alignSelf:"center"},tableCompact:{margin:6,padding:6,borderRadius:16},tableShort:{minHeight:175},seatTop:{alignItems:"center"},seatBottom:{alignItems:"center"},seatName:{color:P.text,fontSize:11,fontWeight:"900"},seatCount:{color:"#A9CDB8",fontSize:9,marginTop:3},tableMiddle:{flex:1,flexDirection:"row",alignItems:"center",gap:5},sideSeat:{width:52,alignItems:"center"},board:{alignItems:"center",justifyContent:"flex-start",gap:8,flexGrow:1,paddingHorizontal:12,paddingVertical:5},boardTile:{width:96,height:66,alignItems:"center",justifyContent:"center",flexShrink:0},
 message:{backgroundColor:P.panel,borderRadius:10,marginHorizontal:12,padding:9,alignItems:"center"},messageWide:{width:"100%",maxWidth:1180,alignSelf:"center"},messageText:{color:P.muted,fontSize:11},
 handPanel:{paddingHorizontal:10,paddingBottom:6},handPanelWide:{width:"100%",maxWidth:1180,alignSelf:"center"},handPanelCompact:{paddingHorizontal:7,paddingBottom:4},handHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},hand:{alignItems:"center",gap:7,paddingVertical:4},handItem:{padding:2,borderRadius:9,borderWidth:1,borderColor:"transparent"},handSelected:{borderColor:P.gold,backgroundColor:"#294C3B",transform:[{translateY:-4}]},handDisabled:{opacity:.35},handActions:{flexDirection:"row",alignItems:"center",gap:8},passBtn:{height:50,paddingHorizontal:15,borderRadius:13,borderWidth:1,borderColor:P.line,alignItems:"center",justifyContent:"center"},passText:{color:P.muted,fontSize:10,fontWeight:"900"},
 tile:{width:58,height:88,backgroundColor:"#F2F0D9",borderRadius:12,borderWidth:1.5,borderColor:"#D8D5BD",alignItems:"center",justifyContent:"center",padding:5,shadowColor:"#000",shadowOpacity:.3,shadowRadius:5,shadowOffset:{width:0,height:3},elevation:5},tileSmall:{width:50,height:76,borderRadius:10,padding:4},tileHorizontal:{width:88,height:58,flexDirection:"row",paddingHorizontal:4,paddingVertical:4},tileFaces:{flex:1,width:"100%",alignItems:"center",justifyContent:"space-evenly"},tileFacesHorizontal:{flexDirection:"row",justifyContent:"space-evenly"},pipGrid:{width:38,height:34,flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"center",backgroundColor:"transparent"},pipGridSmall:{width:31,height:28},pipSlot:{width:"33.333%",height:"33.333%",alignItems:"center",justifyContent:"center"},pipDot:{width:9.5,height:9.5,borderRadius:6,backgroundColor:"#05090A",borderWidth:1,borderColor:"#000",shadowColor:"#000",shadowOpacity:.4,shadowRadius:1,shadowOffset:{width:0,height:1},elevation:2,alignItems:"flex-start",justifyContent:"flex-start",padding:1},pipDotSmall:{width:7.5,height:7.5,borderRadius:5},pipHighlight:{width:2.5,height:2.5,borderRadius:2,backgroundColor:"#8D9993",opacity:.75},tileLine:{height:3,width:"82%",backgroundColor:"#101716",borderRadius:2,shadowColor:"#000",shadowOpacity:.25,shadowRadius:1,shadowOffset:{width:0,height:1},elevation:1},tileLineHorizontal:{height:"82%",width:3},
 sidePrompt:{backgroundColor:P.panel,borderWidth:1,borderColor:P.gold,borderRadius:12,padding:10,marginBottom:8},
 endPanel:{padding:12},endTitle:{color:P.gold,fontSize:16,fontWeight:"900",textAlign:"center",margin:8},
});
