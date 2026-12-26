'use strict';
const A=require("node:assert/strict"),E=globalThis.ShiftEngine=require("../Source/engine.js");
require("../Source/cinematics.js");
function arena(upgrade,map="station"){
  const r=E.create([0,1,2,3,4],56,map,{0:{upgrades:{prince:upgrade}}},"prince");
  if(map==="station")for(const key of ["walls","windows","pallets"])r.terrain[key]=[];
  for(const p of r.players)Object.assign(p,{x:52+p.id*4,z:32,level:0,elevation:0,yaw:0});
  if(upgrade)A.equal(r.players[0].upgrade,upgrade);
  return r;
}
function tick(r,n,input={},hz=60){
 r.players[0].input=E.input(input);
 for(let i=0;i<n;++i)E.step(r,1/hz);
}
const near=(x,y,e=.002)=>A(Math.abs(x-y)<e,x+" vs "+y);
for(const hz of [30,60,120]){
 const r=arena("fatherRing"),[h,v,w,b,d]=r.players;
 Object.assign(h.blade,{mode:"land",x:52,z:44,y:0,vx:0,vy:-5,vz:25,impact:"ground",ready:0});
 Object.assign(v,{x:52,z:39});Object.assign(w,{x:52,z:36,hp:1});
 Object.assign(b,{x:53,z:37});Object.assign(d,{x:52,z:42});
 tick(r,hz,{recallPress:1},hz);
 A.equal(v.hp,1);A.equal(d.hp,1);A.equal(w.hp,1);A.equal(b.hp,2);
 A.equal(h.blade.count,0);A(!v.ringUntil);A(w.ringUntil>4&&w.ringUntil<4.5);
 const move=E.input({move:1});
 near(E.predictPosition(r,w,move,.1).z-w.z,.36);
 tick(r,hz*4,{},hz);near(E.predictPosition(r,w,move,.1).z-w.z,.4);
}
{
 const r=arena("newGrip"),h=r.players[0];
 h.blade.count=4;tick(r,30,{aim:true});near(h.blade.lift,4);
 tick(r,1,{aim:true,confirmPress:1});A.equal(h.blade.count,0);
 tick(r,21);A.equal(h.blade.count,2);A.equal(r.rifts.length,1);
 tick(r,200);A.equal(h.blade.count,2);
}
{
 const r=arena("motherLetter"),h=r.players[0];
 tick(r,20,{aim:true,confirmPress:1});tick(r,90);
 A.equal(r.scars.length,1);near(r.scars[0].z,44,.01);
 const a=r.scars[0];tick(r,200);tick(r,60,{recallPress:1});
 const scene=E.view(r);A.equal(scene.scars.length,1);
 for(const [x,y,inside] of [[1.50,0,true],[1.51,0,false],[0,3.2,false]])
   A.equal(E.inRift(scene,{x:a.x+x,z:a.z,elevation:y}),inside);
}
{
 const r=arena(null,"house"),h=r.players[0];
 Object.assign(h,{x:52,z:26});const deck=r.terrain.house;
 A(E.princeLift(r,h)+2.8<=deck.lift-.22);
 r.floorHoles.push({x:52,z:26,w:2.32,d:2.32});
 A(E.princeLift(r,h)>3&&E.princeLift(r,h)+2.8<=6.02);
 h.x+=1;A(E.princeLift(r,h)+2.8<=deck.lift-.22);
 const st=deck.stairs[0];Object.assign(h,{x:st.x,z:st.top+.4});
 A(E.princeLift(r,h)+2.8<deck.lift);
 r.floorHoles=[];Object.assign(h,{x:52,z:26,level:1,elevation:deck.lift});
 h.blade.count=4;tick(r,40,{aim:true});
 A.equal(h.level,1);A(h.blade.lift+2.8+h.elevation<=6.02);
 tick(r,26,{aim:true,confirmPress:1});A.equal(h.level,1);A.equal(r.rifts.length,1);
}
for(const map of ["station","house","west"]){
 const r=arena(null,map);
 r.execution={at:0,victim:1,x:52,y:0,z:33.23,hx:52,hz:32,yaw:0};
 for(let i=0;i<420;i++){
   const f=ShiftCinematics.executionFrame(r,i/60);
   A([...f.torso,...f.camera.eye,...f.camera.target].every(Number.isFinite));
   if(f.t>=.94&&f.t<=5.16)for(let k=0;k<3;k++)near(f.torso[k],f.blade.grip[k]+f.blade.axis[k]*f.blade.depth,1e-6);
 }
}
console.log("Thorn: 3 upgrades, floor/roof clearance, timed hits and sword socket OK");
