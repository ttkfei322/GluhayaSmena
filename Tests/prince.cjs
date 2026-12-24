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
 tick(r,1,{aim:true,confirmPress:1},hz);A.equal(b.mode,"fly");
 tick(r,hz,{strikePress:1,move:1},hz);A.equal(b.mode,"land");A(!h.attackTime);near(b.z,36.6+4.6*.85+10,.01);
 tick(r,1,{crouch:true},hz);A.equal(b.mode,"land");
 tick(r,hz*3,{},hz);tick(r,1,{crouch:true},hz);
 A.equal(b.mode,"back");const {x,y,z}=b;tick(r,1,{},hz);near(Math.hypot(x-b.x,y-b.y,z-b.z),25/hz);
 tick(r,hz,{},hz);A.equal(b.mode,"hand");
 console.log(hz+" Hz: throw, recall, speed OK");
}
{
 const r=arena(),[h,v]=r.players,b=h.blade;
 for(let i=1;i<=4;i++){
   Object.assign(v,{hp:2,x:52,z:41,boostUntil:0});
   tick(r,54,{aim:true,confirmPress:i});
   A.equal(v.hp,1);A.equal(b.mode,"stuck");A.equal(b.count,i);A(E.boundVictim(r,v));
   tick(r,230);tick(r,1,{crouch:true});
   A.equal(b.mode,"pull");near(v.z,41-4/60);
   tick(r,119);near(v.z,33);tick(r,20);A.equal(b.mode,"hand");
 }
 A.equal(r.events.filter(e=>e.type==="steel").length,1);
 tick(r,33,{aim:true});near(b.lift,4);
 tick(r,1,{aim:true,confirmPress:5});A.equal(b.count,0);A.equal(r.rifts.length,1);
 tick(r,160);near(b.lift,0);A.equal(v.status,"down");
 console.log("4 throws, each pulls 8 m, full charge and descent OK");
}
{
 const r=arena("house"),[h,a,b,c,d]=r.players;
 h.blade.count=4;Object.assign(h,{x:52,z:26});
 Object.assign(a,{x:50,z:45});Object.assign(b,{x:54,z:56,level:1,elevation:3.2});
 Object.assign(c,{x:54.01,z:48});Object.assign(d,{x:49.99,z:48});
 tick(r,60,{aim:true});A(h.blade.lift>0&&h.blade.lift+1.77<3.2);
 tick(r,30,{aim:true,confirmPress:1});near(r.rifts[0].length,17.5);
 A.equal(a.hp,2);tick(r,31);A.equal(a.hp,0);A.equal(b.hp,0);A.equal(c.hp,2);A.equal(d.hp,2);
 tick(r,1000);c.x=52;tick(r,1);A.equal(c.hp,2);A(E.inRift(E.view(r),c));A(!E.inRift(r,d));
 console.log("4 m width, front 35 m/s, two floors, permanent reveal OK");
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
 tick(r,60,{aim:true,confirmPress:1});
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
