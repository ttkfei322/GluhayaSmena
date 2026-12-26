'use strict';
const A=require("node:assert/strict"),E=globalThis.ShiftEngine=require("../Source/engine.js");
require("../Source/audio.js");
const arena=(map="station",kind="thing")=>E.create([0,1,2,3,4],56,map,{0:{builds:{killer:["sky"]}}},kind);
const tick=(r,n)=>{for(let i=0;i<n;i++)E.step(r,1/60)};
for(const map of ["station","west","house"]){
  const r=arena(map);
  A.equal(E.view(r).soundtrack,r.soundtrack);A(r.soundtrack>=1&&r.soundtrack<=4);
  for(const key of ["posts","relays"])for(const o of r.terrain[key]){
    const solid=E.obstacles(r,o.level??0);
    A(!E.clearAt(o.x,o.z,solid));
    const a=Array.from({length:24},(_,j)=>({x:o.x+1.53*Math.cos(j*.262),z:o.z+1.53*Math.sin(j*.262)}))
      .find(a=>E.clearAt(a.x,a.z,solid)&&E.line(a,o,solid,o));
    A(a,"reachable fixture");
    const v=r.players[1];
    Object.assign(v,a,{level:o.level??0,elevation:(o.level??0)*3.2});
    const input=E.input({move:1,yaw:Math.atan2(o.x-v.x,o.z-v.z)});
    const pos=E.predictPosition(r,v,input,.45);A(E.clearAt(pos.x,pos.z,solid));
  }
}
{
 const r=arena(),[h,v,friend]=r.players;
 const post=r.terrain.posts[0],relay=r.terrain.relays[0];
 Object.assign(v,{...post,status:"held",detention:60,post:0});
 Object.assign(friend,{x:post.x,z:post.z-1.42,input:E.input({use:true})});
 A.equal(E.context(r,friend).type,"rescue");tick(r,90);
 A.equal(v.status,"up");A(E.clearAt(v.x,v.z,E.obstacles(r)));A(E.dist(v,post)>1.1);
 Object.assign(friend,{x:relay.x,z:relay.z-1.43});
 A.equal(E.context(r,friend).type,"repair");tick(r,30);A(r.relays[0].progress>0);
 Object.assign(h,{x:relay.x,z:relay.z-1.40});r.relays[0].progress=.5;
 A.equal(E.context(r,h).type,"damage");
 Object.assign(h,{x:post.x,z:post.z-1.42,carry:1});v.status="carried";
 A.equal(E.context(r,h).type,"hold");
}
for(const key of ["relays","posts"]){
 const r=arena("station","prince"),[h,v]=r.players;
 r.terrain.walls=[];r.terrain.windows=[];
 Object.assign(h,{x:52,z:27,yaw:0});Object.assign(v,{x:52,z:33});
 Object.assign(r.terrain[key][0],{x:52,z:30});
 h.input=E.input({aim:true,confirmPress:1});tick(r,75);
 A.equal(h.blade.mode,"land");A(h.blade.z<30);A.equal(v.hp,2);
}
for(const kind of Object.keys(E.hunters))for(const level of [0,1]){
 const r=arena("house",kind),h=r.players[0];
 for(const a of r.relays.slice(0,4))a.online=true;
 const y=level*3.2;
 Object.assign(h,{x:52,z:35,level,elevation:y,input:E.input({skillPress:1,skillRelease:1,yaw:0})});
 tick(r,1);A(h.perkTravel,kind+level);
 for(let i=0;i<36;i++){
   A(E.skillLift(h)<=E.skyLimit(r,h)+1e-6);
   A.equal(h.level,level);A.equal(h.elevation,y);tick(r,1);
 }
 A(!h.perkTravel);A(r.events.some(e=>e.type==="skyImpact"));
}
for(const kind of ["boulder","cactus","tank","machine","crate","tree","wagon","barrel"]){
 const r=arena("west","mother"),h=r.players[0];
 r.terrain.windows=[];r.terrain.pallets=[];r.terrain.posts=[];r.terrain.relays=[];
 r.terrain.walls=[{x:52,z:39,w:1.4,d:1.6,h:1.35,kind}];
 Object.assign(h,{x:52,z:32,yaw:0});
 const hit=E.motherTarget(r,h,0,0);A.equal(hit?.mode,"climb",kind);A(hit.z<38.2);
 Object.assign(h,{x:hit.x,z:hit.z});h.mother.perch=hit;h.mother.height=hit.y;
 A.equal(E.motherTarget(r,h,Math.PI,-.4)?.mode,"drop");
}
{
 const r=arena("station","prince"),h=r.players[0];
 h.chargeMode="wrath";A.equal(E.wrathEffect(r),1);
 h.chargeMode="";r.rifts.push({at:0});
 r.time=1;A.equal(E.wrathEffect(r),.5);r.time=2;A.equal(E.wrathEffect(r),0);
}
{
 const node=()=>({connect(){},disconnect(){},start(){},stop(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(v){this.value=v}},pan:{setTargetAtTime(){}},playbackRate:{}});
 const audio=new ShiftSoundscape({currentTime:0,createGain:node,createStereoPanner:node,createBufferSource:node});
 const r=arena("station","prototype"),[h,v]=r.players;
 Object.assign(h,{x:30,z:30,chargeMode:"breach"});Object.assign(v,{x:30,z:50});
 audio.tracks.set("powers",{buffer:{}});audio.chargeSound(r,v,0);
 A.equal(audio.charge.sources.length,2);
 const base=audio.charge.gain.gain.value;
 r.chaseTarget=1;audio.chargeSound(r,v,0);A(Math.abs(audio.charge.gain.gain.value/base-1.15)<1e-8);
 v.z+=.01;audio.chargeSound(r,v,0);A.equal(audio.charge,null);
 for(const mode of ["climb","dash","blade","rocket"]){
  h.chargeMode=mode;audio.chargeSound(r,h,0);A.equal(audio.charge.sources.length,1);
 }
 audio.stopWorld();A.equal(audio.charge,null);
}
{
 const r=arena(),v=r.players[1],clicks=()=>E.view(r).events.filter(e=>e.type==="torchClick").length;
 v.input=E.input({itemHeld:true});tick(r,62);A.equal(clicks(),1);
 v.input=E.input();tick(r,3);A.equal(clicks(),1);
 v.input=E.input({itemHeld:true});tick(r,3);A.equal(clicks(),2);
 v.input=E.input();tick(r,2);v.item.charge=0;
 v.input=E.input({itemHeld:true});tick(r,3);A.equal(clicks(),2);
 v.item.kind="medkit";v.item.charge=1;tick(r,3);A.equal(clicks(),2);
}
// Holding, range changes, and duplicate snapshots must not retrigger a cue.
for(const [kind,mode] of [["prototype","rocket"],["prototype","breach"],["thing","dash"],["mother","climb"],["prince","blade"]]){
 const r=arena("station",kind),[h,v]=r.players;
 h.breachAmmo=1;v.x=h.x+4;v.z=h.z;
 const starts=[];
 const node=()=>({connect(){},disconnect(){},stop(){},playbackRate:{},pan:{setTargetAtTime(){}},
  gain:{setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){}},
  start(t,offset,duration){A.equal(this.loop,false);A(Math.abs(duration/this.playbackRate.value-.5)<1e-8);starts.push(this)}});
 const audio=new ShiftSoundscape({currentTime:0,createGain:node,createStereoPanner:node,createBufferSource:node});
 audio.tracks.set("powers",{buffer:{}});
 const press=E.input(mode==="breach"?{breachAim:true}:{aim:true});
 h.input=press;tick(r,2);A.equal(h.chargeCue.mode,mode);
 const first=E.view(r).players[0].chargeCue.at,count=mode==="breach"?2:1;
 audio.chargeSound(r,v,0);A.equal(starts.length,count);
 for(const s of starts)s.onended();
 for(let i=0;i<100;i++){tick(r,1);audio.chargeSound(r,v,0);}
 A.equal(starts.length,count);A.equal(h.chargeCue.at,first);
 h.input=E.input({});tick(r,2);h.input=press;tick(r,2);
 A(h.chargeCue.at>first);audio.chargeSound(r,v,0);A.equal(starts.length,count*2);
 v.x=h.x+21;audio.chargeSound(r,v,0);v.x=h.x+4;audio.chargeSound(r,v,0);
 A.equal(starts.length,count*2);
}
for(const x of [33,45,39]){
 const r=E.create([0,2,3,4],42,"west"),p=r.players[1];
 Object.assign(p,{x,z:19});
 r.relays.slice(1).forEach(g=>g.blockedUntil=90);
 for(let i=0;i<420&&!r.relays[0].progress;i++)E.step(r,1/30);
 A.equal(p.level,1);A(r.relays[0].progress>0,"bot reaches gallery relay");
}
console.log("Echo: collisions, interactions, rescues, both decks, perches, audio radius and boost OK");
