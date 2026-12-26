"use strict";
const A=require("node:assert/strict"), E=require("../Source/engine.js");
function arena(map="station"){
  const r=E.create([0,1,2,3,4],56,map,{},"prince");
  if(map==="station")for(const key of ["walls","windows","pallets"])r.terrain[key]=[];
  for(const p of r.players)Object.assign(p,{x:52+p.id*4,z:32,level:0,elevation:0,yaw:0});
  return r;
}
function tick(r,n,cmd={},hz=60){
 const h=r.players[0];h.input=E.input(cmd);
 for(let i=0;i<n;++i)E.step(r,1/hz);
}
const near=(x,y,e=.002)=>A(Math.abs(x-y)<e,x+" vs "+y);
for(const hz of [30,60,120]){
 const r=arena(),[h,v]=r.players,b=h.blade;
 tick(r,hz,{move:1},hz);near(h.z,36.6);
 tick(r,hz,{aim:true,move:1},hz);near(h.z,36.6+4.6*.85);
 const path=E.swordPath(r,h);near(path.points.at(-1)[2],h.z+12);
 tick(r,1,{aim:true,confirmPress:1},hz);A.equal(b.mode,"wind");
 tick(r,Math.ceil(hz*.18),{},hz);A.equal(b.mode,"fly");near(Math.hypot(b.vx,b.vz),25);
 tick(r,hz,{strikePress:1,move:1},hz);A.equal(b.mode,"land");A(!h.attackTime);near(b.z,36.6+4.6*.85+12,.01);
 tick(r,1,{crouch:true},hz);A.equal(b.mode,"land");
 tick(r,hz*3,{},hz);tick(r,1,{crouch:true},hz);
 A.equal(b.mode,"back");const {x,y,z}=b;tick(r,1,{},hz);near(Math.hypot(x-b.x,y-b.y,z-b.z),25/hz);
 tick(r,hz,{},hz);A.equal(b.mode,"catch");tick(r,hz,{},hz);A.equal(b.mode,"hand");
 console.log(hz+" Hz: throw, recall, speed OK");
}
{
 const r=arena(),[h,v]=r.players,b=h.blade;
 for(let i=1;i<=4;i++){
   Object.assign(v,{hp:2,x:52,z:41,boostUntil:0});
   tick(r,79,{aim:true,confirmPress:i});
   A.equal(v.hp,1);A.equal(b.mode,"stuck");A.equal(b.count,i);A(E.boundVictim(r,v));
   tick(r,232);tick(r,1,{crouch:true});
   A.equal(b.mode,"pull");near(v.z,41-1.5/60);
   tick(r,119);near(v.z,38);tick(r,23);A.equal(b.mode,"catch");tick(r,95);A.equal(b.mode,"hand");
 }
 A.equal(r.events.filter(e=>e.type==="steel").length,1);
 tick(r,33,{aim:true});near(b.lift,4);
 tick(r,1,{aim:true,confirmPress:5});A.equal(b.count,0);A.equal(r.rifts.length,0);tick(r,21);A.equal(r.rifts.length,1);
 tick(r,160);near(b.lift,0);A.equal(v.status,"down");
 console.log("4 throws, each pulls 3 m, full charge and descent OK");
}
{
 const r=arena("house"),[h,a,b,c,d]=r.players;
 h.blade.count=4;Object.assign(h,{x:52,z:26});
 Object.assign(a,{x:50.5,z:45});Object.assign(b,{x:53.5,z:56,level:1,elevation:3.2});
 Object.assign(c,{x:53.51,z:48});Object.assign(d,{x:50.49,z:48});
 tick(r,60,{aim:true});A(h.blade.lift>0&&h.blade.lift+1.77<3.2);
 tick(r,52,{aim:true,confirmPress:1});near(r.rifts[0].length,17.5);
 A.equal(a.hp,2);tick(r,31);A.equal(a.hp,0);A.equal(b.hp,0);A.equal(c.hp,2);A.equal(d.hp,2);
 tick(r,1000);c.x=52;tick(r,1);A.equal(c.hp,2);A(E.inRift(E.view(r),c));A(!E.inRift(r,d));
 console.log("3 m width, front 35 m/s, two floors, permanent reveal OK");
}
{
 const r=arena(),[h,v]=r.players;
 Object.assign(v,{x:52,z:40});
 r.terrain.walls.push({x:52,z:35,d:.55,w:5,h:3,kind:"wall"});
 tick(r,62,{aim:true,confirmPress:1});A.equal(v.hp,2);A.equal(h.blade.mode,"land");
 A(h.blade.z<35);
 console.log("wall stops a normal throw OK");
}
{
 const r=arena(),[h,v]=r.players;
 Object.assign(v,{x:52,z:33.4});h.blade.count=3;
 tick(r,18,{strikeHeld:true,strikePress:1});
 A.equal(h.blade.count,3);A.equal(v.hp,1);A.equal(h.recovery.type,"wipe");
 A.equal(r.events.filter(e=>e.type==="steel").length,0);
 tick(r,124);Object.assign(v,{x:h.x,z:h.z+6});
 tick(r,68,{aim:true,confirmPress:1});
 A.equal(v.hp,0);A.equal(h.blade.count,4);A.equal(r.events.filter(e=>e.type==="steel").length,1);
 console.log("75% + melee = 75%, then throw = 100% OK");
}
{
 const r=arena("west"),[h]=r.players;h.blade.count=4;h.x=39;h.z=9;
 tick(r,40,{aim:true});A(h.blade.lift>0&&h.blade.lift+2.8<r.terrain.saloon.lift);
 tick(r,10,{});near(h.blade.lift,0);A.equal(h.blade.count,4);
}
for(const map of ["station","west","house"]){
 for(let seed=0;seed<100;seed++){
  const t=E.generate(seed,map);
  if(map==="west")A(t.walls.some(b=>b.kind==="wagon"));
  if(map!=="house"){
   A(t.posts.concat(t.relays).every(q=>E.dist(q,t.spawn[0])>=3.1));
   const links=t.windows.concat(t.pallets).filter(o=>o.variant==="link");A(links.length>=10);
   for(const o of links)for(const d of [-1.13,1.13])A(E.clearAt(o.x+(o.axis==="x"?d:0),o.z+(o.axis==="z"?d:0),t.walls));
   if(map==="west")A(t.walls.some(b=>b.kind==="cactus"&&Math.max(b.w,b.d)>1.5));
  }
  for(const p of [...t.spawn,...t.relays,...t.posts,...t.gates])A(E.clearAt(p.x,p.z,t.walls.filter(b=>(b.level??0)===(p.level??0))),JSON.stringify([map,seed,p]));
 }
 console.log(map,"100 seeds: fixtures and connectors OK");
}

// Exercise the live attenuation and cleanup code without an audio device.
global.ShiftEngine=E;
require("../Source/audio.js");
{
 const mock=()=>({connect(){},disconnect(){},gain:{setTargetAtTime(v){this.value=v}},pan:{setTargetAtTime(v){this.value=v}}});
 const fx=new global.ShiftSoundscape({currentTime:0,createGain:mock,createStereoPanner:mock});
 const r=arena(),v=r.players[1],h=r.hatch={x:v.x+16,z:v.z,open:true};
 fx.noise=()=>{};
 fx.hatchAudio(r,v,0);A(!fx.hatch);
 h.x-=1;fx.hatchAudio(r,v,0);const far=fx.hatch.level.gain.value;A(far>0);
 h.x=v.x;fx.hatchAudio(r,v,0);A(fx.hatch.level.gain.value>far);
 h.open=false;fx.hatchAudio(r,v,0);A(!fx.hatch);
 console.log("16 m hatch, proximity and cleanup OK");
}

for (const kind of ["close","down","wall","floor","moving"]){
 const r=arena(),[h,v]=r.players,s=h.blade;
 v.x=h.x;v.z=h.z+(kind==="moving"?6:kind==="wall"?1.4:2.75);
 Object.assign(s,{mode:"stuck",target:1,ready:0,vy:0,vz:13,vx:0,count:1});
 v.hp=1;
 if(kind==="down")Object.assign(v,{hp:0,status:"down",bleed:88});
 if(kind==="wall")r.terrain.walls.push({x:52,z:32.7,w:3,d:.5,h:3,kind:"wall"});
 if(kind==="floor")Object.assign(v,{level:1,elevation:3.2});
 const z=h.z;
 tick(r,30,{crouch:true,move:kind==="moving"?1:0});
 if(kind==="moving"){near(h.z,z+1);near(v.z,z+6-.75)}
 tick(r,100,{move:kind==="moving"?1:0});
 if(kind==="wall"||kind==="floor"){A.equal(h.carry,null);A.notEqual(v.status,"carried");continue}
 A.equal(h.carry,1);A.equal(v.status,"carried");A.equal(s.mode,"hand");A.equal(s.count,1);A.equal(s.target,null);
 A.equal(E.view(r).players[0].carry,1);A.equal(r.events.filter(e=>e.type==="carry").length,1);
}
console.log("Auto carry OK, incl. no grabs through walls and floors");
for(const pitch of [-.35,0,.26,.45]){
 const r=arena(),[h]=r.players;
 const cmd={aim:true,pitch,yaw:-.31,confirmPress:1};
 const path=E.swordPath(r,h,cmd.yaw,pitch);
 tick(r,320,cmd);
 const [x,y,z]=path.points.at(-1);
 A.equal(h.blade.mode,"land");near(h.blade.x,x,.003);near(h.blade.z,z,.003);near(h.blade.y,y,.003);
}
for(const mode of ["expire","third","all"]){
 const r=arena(),[h,v]=r.players;
 const post=r.terrain.posts[0];
 Object.assign(v,{...post,status:"held",detention:.005,post:0});
 if(mode==="third"){Object.assign(h,{...post,carry:1});Object.assign(v,{status:"carried",stages:2,post:null});}
 if(mode==="all")r.players.slice(2).forEach((a,i)=>Object.assign(a,{status:"held",post:i+1,detention:60}));
 tick(r,35,{use:mode==="third"});
 A.equal(E.view(r).players[1].cellDeath.post,0);
 if(mode==="all")A.equal(r.result.reason,"isolation");else A.equal(v.status,"out");
}
console.log("Ballistic preview, timeout, third isolation, final isolation OK");

for(const hz of [30,60,120]){
 const r=arena(),[h,v]=r.players,s=h.blade;
 Object.assign(s,{mode:"land",x:52,z:52,y:0,vx:0,vy:-5,vz:25,impact:"ground"});
 const z=h.z;
 tick(r,hz/2,{recallPress:1,move:1},hz);near(h.z,z+1);A.equal(s.mode,"back");
 for(let i=0;i<hz&&s.mode==="back";i++)tick(r,1,{},hz);
 A.equal(s.mode,"catch");const target=E.returnTarget(r,h);
 near(s.x,target.x);near(s.y,target.y);near(s.z,target.z);
 tick(r,hz,{move:1,hit:true},hz);near(h.z,z+4.8);A(!h.attackMode);
 tick(r,hz/2,{},hz);A.equal(s.mode,"hand");
 Object.assign(v,{x:52,z:h.z+1.2});tick(r,hz,{strikePress:1},hz);
 A.equal(h.recovery.type,"wipe");tick(r,hz,{},hz);A.equal(h.recovery,null);
 tick(r,hz,{aim:true},hz);near(s.aim,1);
 console.log(hz,"Hz: return / catch speeds, melee recovery OK");
}
for(const hz of [30,60,120]){
 const r=arena(),[h,v]=r.players,s=h.blade;
 s.count=4;tick(r,hz,{aim:true},hz);
 const z=h.z;
 tick(r,1,{aim:true,confirmPress:1,move:1},hz);A.equal(s.mode,"slam");
 tick(r,Math.ceil(hz*.35)-1,{move:1,yaw:1.9},hz);A.equal(r.rifts.length,0);
 tick(r,1,{move:1},hz);A.equal(s.mode,"landed");near(s.lift,0);near(r.rifts[0].dx,0);
 A.equal(r.events.filter(e=>e.type==="wrath").length,1);
 tick(r,hz-1,{move:1,hit:true},hz);near(z,h.z);A(!h.attackMode);
 tick(r,hz*2,{move:1},hz);near(h.z,z+4.6,.1);
 const end=h.z;tick(r,hz,{move:1},hz);near(h.z,end+4.6);
 console.log(hz,"Hz: drop, impact, full stop and ramp OK");
}
{
 const r=arena(),[h,v,helper]=r.players;
 Object.assign(v,{x:52,z:32.75,hp:1});
 Object.assign(h.blade,{mode:"stuck",target:1,ready:0,vy:0,vz:25,vx:0,count:1});
 Object.assign(helper,{x:51.695,z:36,item:{kind:"flashlight",charge:1,focus:0}});
 tick(r,1,{recallPress:1});A.equal(h.carry,1);
 helper.input=E.input({itemHeld:true,yaw:Math.PI,pitch:.25});v.input=E.input({use:true});
 tick(r,119,{move:1,hit:true,use:true});A(E.flashlightBeam(r,helper).aimed);
 A.equal(h.blindUntil,0);near(h.z,32);near(v.struggle,0);A(h.blade.snatch);near(helper.item.focus,0);
 tick(r,1);A(!h.blade.snatch);
 tick(r,59);A(h.blindUntil>r.time);A.equal(h.carry,null);
 console.log("2s snatch blocks flashlight, then flash rescue OK");
}

for(const killer of ["thing","prototype","mother","prince"]){
 const r=E.beginMatch([0,1],56,"station",{},killer),[h,v]=r.players;
 const original=JSON.stringify(r.players);
 for(let i=0;i<240;i++)E.step(r,1/60);
 near(r.time,0);A.equal(JSON.stringify(r.players),original);
 E.step(r,1/60);A(r.time>0);
}
console.log("4 s intro, no match activity until frame 241 OK");

{
 const Motion=require("../Source/network-motion.js");
 const r=E.beginMatch([0,1],39,"house",{},"prince");
 const clients=[new Motion(),new Motion()];
 for(let i=0;i<254;i++){
   const now=100+i/60;
   for(const [id,motion] of clients.entries()){
     if(i%2===0)motion.push({...structuredClone(E.view(r)),terrain:r.terrain},now);
     const shot=motion.sample(now,1/60,id,E.input({}));
     if(i<240)near(shot.introClock,i/60-4);
     else A(shot.time>=0&&!('introClock' in shot));
     A(Number.isFinite(shot.players[id].x));
   }
   E.step(r,1/60);
 }
 console.log("Both clients interpolate 30 Hz intro snapshots and resume play OK");
}

// Picking up this carrier takes the blade immediately, even during recall cooldown.
// Picking up another survivor must not teleport a different carrier's blade.
for(const id of [1,2]){
 const r=arena(),[h,v]=r.players,b=h.blade;
 Object.assign(v,{x:52,z:32.7,hp:0,status:"down"});
 Object.assign(b,{mode:"stuck",target:id,ready:4,count:3,vx:0,vy:-2,vz:25});
 tick(r,1,{use:true});
 A.equal(h.pickup.id,1);A.equal(b.mode,id===1?"hand":"stuck");
 A.equal(b.target,id===1?null:2);A.equal(b.count,3);
 A.equal(r.events.filter(e=>e.type==="catchBlade").length,id===1?1:0);
 tick(r,119);A.equal(h.carry,1);A(!h.pickup);
 A.equal(b.mode,id===1?"hand":"stuck");
}
console.log("Pickup takes only the victim's sword on the first frame OK");
function returning(roll,hz){
 const r=arena(),h=r.players[0],s=h.blade;
 Object.assign(s,{mode:"land",x:52,z:37,y:0,vx:0,vy:-5,vz:25,impact:"ground"});
 const orig=Math.random;
 try{
   Math.random=()=>roll;
   tick(r,1,{recallPress:1},hz);
 }finally{Math.random=orig}
 A.equal(s.mode,"back");A.equal(s.rare,roll<.01);
 const snapshot=JSON.parse(JSON.stringify(E.view(r)));
 A.equal(snapshot.players[0].blade.rare,s.rare);
 for(let i=0;i<hz&&s.mode==="back";i++)tick(r,1,{},hz);
 A.equal(s.mode,"catch");A.equal(s.rare,roll<.01);
 return r;
}
for(const hz of [30,60,120]){
 for(const roll of [.009999,.01]){
   const r=returning(roll,hz),h=r.players[0],s=h.blade;
   tick(r,hz,{move:1},hz);near(h.z,35.8);
   tick(r,hz/2-1,{hit:true},hz);A.equal(s.mode,"catch");A(!h.attackTime);
   tick(r,1,{strikePress:1},hz);A.equal(h.attackMode,"lunge");A.equal(s.rare,false);
 }
 const r=returning(0,hz),h=r.players[0],s=h.blade;
 tick(r,1.5*hz,{},hz);A.equal(s.mode,"hand");A.equal(s.rare,true);
 tick(r,hz-1,{move:1},hz);A.equal(s.rare,true);
 tick(r,1,{move:1},hz);near(h.z,36.6);A.equal(s.rare,false);
}
console.log("1% roll, 1.5 s attack + speed unlock, 2.5 s cosmetic finish OK");
