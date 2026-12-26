/* Local-network host. Node.js 18+, no package installation. */
"use strict";
const http=require("node:http");
const https=require("node:https");
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const os=require("node:os");
const dgram=require("node:dgram");
const E=require("./engine.js");
const page=fs.readFileSync(path.join(__dirname,"willows-whisper.html"));
const rooms=new Map();
const idleLimit=25_000;
const maxAge=4*60*60*1000;
const port=Number(process.env.SHIFT_PORT||process.env.PORT||4310);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error("SHIFT_PORT must be a TCP port.");

class RequestError extends Error{
  constructor(status,message){super(message);this.status=status;}
}
function json(res,status,object){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  res.end(JSON.stringify(object));
}
function token(){return crypto.randomBytes(24).toString("hex");}
function code(){
  let candidate;
  do{candidate=crypto.randomBytes(3).toString("hex").toUpperCase();}while(rooms.has(candidate));
  return candidate;
}
function roomFor(value){
  const room=rooms.get(String(value||"").toUpperCase());
  if(!room)throw new RequestError(404,"Комната с таким кодом не найдена.");
  return room;
}
function session(room,secret){
  const member=room.members.get(secret);
  if(!member)throw new RequestError(403,"Войдите в комнату снова.");
  return member;
}
function inviteAddresses(){
  try{
    return [...new Set(Object.values(os.networkInterfaces()).flat().filter(item=>item&&item.family==="IPv4"&&!item.internal).map(item=>item.address+":"+port))];
  }catch{return [];}
}
function attach(room,role,profile){
  const taken=new Set([...room.members.values()].map(member=>member.id));
  const options=role==="hunter"?[0]:[1,2,3,4];
  const id=options.find(value=>!taken.has(value));
  if(id===undefined)throw new RequestError(409,role==="hunter"?"Контролёр уже выбран.":"Все места выживших заняты.");
  const secret=token();
  const member={id,secret,profile:E.profile(profile),stream:null,alive:Date.now(),latestInput:0,version:0,latency:null,ping:null};
  room.members.set(secret,member);
  if(!room.host)room.host=secret;
  return {code:room.code,id,token:secret,host:secret===room.host,addresses:id===0?inviteAddresses():[]};
}
function eventPacket(payload){return "data: "+JSON.stringify(payload)+"\n\n";}
function writePacket(member,packet){
  const stream=member.stream;
  if(stream&&!stream.destroyed&&!stream.writableEnded&&stream.writableLength<32_000){
    stream.write(packet);
  }
}
function writeEvent(member,payload){writePacket(member,eventPacket(payload));}
function broadcast(room){
  if(room.round){
    const pings=Array(5).fill(null);
    for(const member of room.members.values())pings[member.id]=member.latency;
    const acks=Array(5).fill(null);
    for(const m of room.members.values())if(m.applied)acks[m.id]=m.applied;
    const packet=eventPacket({phase:"match",round:E.view(room.round),pings,acks});
    for(const member of room.members.values())writePacket(member,packet);
  }else{
    const members=new Map([...room.members.values()].map(member=>[member.id,member]));
    const heroes=E.heroesFor(Object.fromEntries([...members].map(([id,member])=>[id,member.profile])));
    const roster=heroes.map((hero,id)=>({id,hero,ready:!!members.get(id)?.ready,bot:!members.has(id),
      name:members.get(id)?.profile.nickname||(id?E.names[hero+1]:E.hunterName(room.settings.killer))}));
    for(const member of room.members.values()){
      const host=room.host===member.secret;
      const settings=host?room.settings:{map:room.settings.map};
      const lineup=host?roster:roster.map(player=>player.id===0?{id:0,hero:null,bot:false,name:"Контроллер"}:player);
      writeEvent(member,{phase:"lobby",seats:room.members.size,host,settings,roster:lineup});
    }
  }
}
function remove(room,member){
  if(member.stream&&!member.stream.writableEnded)member.stream.end();
  room.members.delete(member.secret);
  if(room.round){
    const actor=room.round.players[member.id];
    actor.bot=true;actor.input=E.input();actor.route=null;
  }
  if(room.host===member.secret&&!room.round){
    for(const guest of room.members.values()){
      writeEvent(guest,{phase:"closed"});
      if(guest.stream&&!guest.stream.writableEnded)guest.stream.end();
    }
    rooms.delete(room.code);return;
  }
  if(!room.members.size)rooms.delete(room.code);
  else broadcast(room);
}
async function body(req){
  if(!/^application\/json\b/i.test(req.headers["content-type"]||"")){
    throw new RequestError(415,"Ожидался JSON.");
  }
  const bytes=[];
  let size=0;
  for await(const part of req){
    size+=part.length;
    if(size>8192)throw new RequestError(413,"Слишком большой запрос.");
    bytes.push(part);
  }
  try{
    const result=JSON.parse(Buffer.concat(bytes).toString("utf8"));
    if(!result||Array.isArray(result)||typeof result!=="object")throw new Error();
    return result;
  }catch{throw new RequestError(400,"Некорректный запрос.");}
}
async function request(req,res){
  const address=new URL(req.url,"http://localhost");
  if(req.method==="GET"&&address.pathname==="/"){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"});
    res.end(page);return;
  }
  const theme=/^\/((?:thing|prototype|mother|prince)-chase|campfire|night[1-4]|powers)\.wav$/.exec(address.pathname);
  if(req.method==="GET"&&theme){
    const filename=theme[1]+".wav";
    // The Windows host shares its solo client's soundtrack. Standalone hosts use their own copy.
    const file=[path.join(__dirname,filename),path.join(__dirname,"..","Data",filename)].find(p=>fs.existsSync(p));
    if(!file){res.writeHead(204,{"Cache-Control":"no-store"});res.end();return;}
    res.writeHead(200,{"Content-Type":"audio/wav","Cache-Control":"private, no-cache","X-Content-Type-Options":"nosniff"});
    const stream=fs.createReadStream(file);
    stream.on("error",()=>res.destroy());stream.pipe(res);return;
  }
  if(req.method==="GET"&&address.pathname==="/api/status"){
    json(res,200,{game:"willows-whisper"});return;
  }
  if(req.method==="GET"&&address.pathname==="/api/stream"){
    const room=roomFor(address.searchParams.get("code"));
    const member=session(room,address.searchParams.get("token"));
    if(member.stream&&!member.stream.writableEnded)member.stream.end();
    req.socket.setNoDelay(true);
    res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8","Cache-Control":"no-store, no-transform","Connection":"keep-alive","X-Accel-Buffering":"no"});
    res.write("retry: 1500\n\n");
    member.stream=res;member.alive=Date.now();
    res.on("close",()=>{if(member.stream===res){member.stream=null;member.alive=Date.now();}});
    broadcast(room);return;
  }
  const actions=new Set(["create","join","start","input","leave","profile","settings","ready","ping"]);
  const action=address.pathname.startsWith("/api/")?address.pathname.slice(5):"";
  if(req.method!=="POST"||!actions.has(action))throw new RequestError(404,"Маршрут не найден.");
  const data=await body(req);
  if(action==="create"){
    if(rooms.size>=32)throw new RequestError(503,"На этом сервере слишком много комнат.");
    const room={code:code(),host:null,members:new Map(),round:null,settings:E.lobbySettings(data.settings),created:Date.now()};
    const result=attach(room,"hunter",data.profile);rooms.set(room.code,room);json(res,201,result);return;
  }
  const room=roomFor(data.code);
  if(action==="join"){
    if(room.round)throw new RequestError(409,"Матч уже идёт.");
    const result=attach(room,"crew",data.profile);broadcast(room);json(res,200,result);return;
  }
  const member=session(room,data.token);
  member.alive=Date.now();
  if(action==="ready"){
    if(room.round||member.id===0)throw new RequestError(409,"Нельзя изменить готовность.");
    member.ready=data.ready===true;broadcast(room);
  }
  if(action==="profile"){
    if(room.round)throw new RequestError(409,"Матч уже идёт.");
    member.ready=false;member.profile=E.profile(data.profile);broadcast(room);
  }
  if(action==="settings"){
    if(data.token!==room.host)throw new RequestError(403,"Параметры выбирает хозяин комнаты.");
    if(room.round)throw new RequestError(409,"Матч уже идёт.");
    room.settings=E.lobbySettings(data.settings);broadcast(room);
  }
  if(action==="start"){
    if(data.token!==room.host)throw new RequestError(403,"Матч запускает создатель комнаты.");
    if(room.round)throw new RequestError(409,"Матч уже запущен.");
    const members=[...room.members.values()];
    const profiles=Object.fromEntries(members.map(value=>[value.id,value.profile]));
    if(data.settings)room.settings=E.lobbySettings(data.settings);
    const {map,killer}=room.settings;
    room.round=E.beginMatch(members.map(value=>value.id),undefined,map==="random"?undefined:map,profiles,killer);
    broadcast(room);
  }
  if(action==="input"&&room.round&&room.round.time>=0&&Number.isSafeInteger(data.sequence)&&data.sequence>member.version){
    const actor=room.round.players[member.id];
    const next=E.input(data.input);
    // Repeat the press serial on subsequent packets in case key-up arrives first.
    if(Number.isSafeInteger(data.usePress)&&data.usePress>(member.usePress??0)){
      member.usePress=data.usePress;member.useEdge=true;
    }
    if(next.use&&!actor.input.use)member.useEdge=true;
    actor.input=next;member.latestInput=Date.now();member.version=data.sequence;
  }
  if(action==="ping"&&member.ping?.nonce===data.nonce&&member.ping){
    const sample=Math.min(9999,performance.now()-member.ping.started);
    member.latency=Math.round(member.latency===null?sample:.65*member.latency+.35*sample);
    member.ping=null;
  }
  if(action==="leave")remove(room,member);
  json(res,200,{ok:true});
}
const keyFile=process.env.SHIFT_TLS_KEY,certFile=process.env.SHIFT_TLS_CERT;
if(Boolean(keyFile)!==Boolean(certFile))throw Error("Set both SHIFT_TLS_KEY and SHIFT_TLS_CERT.");
const publicMode=process.env.SHIFT_PUBLIC==="1"||Boolean(keyFile)||Boolean(process.env.PORT);
function handle(req,res){
  request(req,res).catch(error=>{
    if(res.headersSent){res.end();return;}
    if(!(error instanceof RequestError))console.error(error);
    json(res,error.status||500,{error:error.status?error.message:"Внутренняя ошибка сервера."});
  });
}
const server=keyFile?https.createServer({key:fs.readFileSync(keyFile),cert:fs.readFileSync(certFile)},handle):http.createServer(handle);
server.maxConnections=220;
server.on('connection',socket=>socket.setNoDelay(true));
server.requestTimeout=12_000;
let lastTime=performance.now();
const simulation=setInterval(()=>{
  const now=Date.now();
  const clock=performance.now();
  if(clock-lastTime<14)return;
  const dt=Math.min(.09,Math.max(0,(clock-lastTime)/1000));
  lastTime=clock;
  for(const room of rooms.values()){
    for(const member of room.members.values()){
      if((!member.stream&&now-member.alive>idleLimit)||now-room.created>maxAge){
        remove(room,member);continue;
      }
      if(room.round&&now-member.latestInput>400)room.round.players[member.id].input=E.input();
    }
    if(!room.round)continue;
    const round=room.round,restore=[];
    let edge=false;
    for(const m of room.members.values()){
      const actor=round.players[m.id],input=actor.input;
      if(m.useEdge&&!input.use&&now-m.latestInput<400){
        edge=true;actor.input={...input,use:true};restore.push([actor,input]);
      }
      m.useEdge=false;
      if(m.version&&m.applied?.[0]!==m.version){
        // Only acknowledge the command at the tick that actually consumes it.
        m.applied=[m.version,round.time];
        const intent=[input.move,input.strafe,input.walk,input.crouch,input.gestureSeq,input.use,input.strikeHeld,input.strikePress,input.confirmPress,input.skillPress,input.aim,input.itemHeld].join('/');
        edge=edge||intent!==m.intent;m.intent=intent;
      }
    }
    const parts=Math.ceil(dt/.025);
    for(let i=0;i<parts;i++)E.step(round,dt/parts);
    for(const [actor,input] of restore)actor.input=input;
    // Keep full snapshots near 30 Hz, with an immediate one for an input edge.
    if(edge||clock-(room.lastBroadcast??0)>=30||round.result&&!room.resultSent){
      broadcast(room);room.lastBroadcast=clock;room.resultSent=!!round.result;
    }
  }
},8);
const keepAlive=setInterval(()=>{
  for(const room of rooms.values())for(const member of room.members.values()){
    const stream=member.stream;
    if(stream&&!stream.destroyed&&!stream.writableEnded&&stream.writableLength<32_000)stream.write(": ping\n\n");
  }
},8_000);
const pingTimer=setInterval(()=>{
  for(const room of rooms.values()){
    if(!room.round||room.round.result)continue;
    for(const member of room.members.values()){
      if(!member.stream||member.stream.destroyed||member.stream.writableLength>=32_000)continue;
      if(member.ping)member.latency=null;
      const nonce=crypto.randomBytes(6).toString('hex');
      member.ping={nonce,started:performance.now()};
      writeEvent(member,{phase:'ping',nonce});
    }
  }
},2500);
const discovery=dgram.createSocket("udp4");
discovery.on("error",()=>{try{discovery.close();}catch{}});
discovery.on("message",(message,remote)=>{
  if(message.length!==18)return;
  const match=/^SHIFT-FIND: ([A-F0-9]{6})$/.exec(message.toString("ascii"));
  if(!match)return;
  const room=rooms.get(match[1]);
  if(!room||room.round)return;
  discovery.send(Buffer.from("SHIFT-ROOM: "+room.code),remote.port,remote.address,()=>{});
});
if(publicMode)discovery.close();
else discovery.bind(port,"0.0.0.0");
server.on("close",()=>{clearInterval(simulation);clearInterval(keepAlive);clearInterval(pingTimer);try{discovery.close();}catch{}});
server.listen(port,"0.0.0.0",()=>{
  console.log("Willow's Whisper: "+(keyFile?"https":"http")+"://localhost:"+port);
  let interfaces;
  try{interfaces=os.networkInterfaces();}catch{return;}
  for(const group of Object.values(interfaces))for(const item of group||[]){
    if(item.family==="IPv4"&&!item.internal)console.log("LAN: http://"+item.address+":"+port);
  }
});