"use strict";
const A=require("node:assert/strict"), E=require("../Source/engine.js");
const humans=[0,1,2,3,4], tick=r=>E.step(r,1/60);
for(const map of ["station","west","house"]){
 for(const killer of Object.keys(E.hunters)){
  const make=()=>E.create(humans,8,map,{},killer);
  const r=make(),[h,v]=r.players;
  A.equal(r.killer,killer);
  A.equal(E.heartbeatStrength(r,h),0);
  Object.assign(v,{x:20,z:25});const radius=killer==='prince'?40:32;Object.assign(h,{x:20+radius,z:25});
  A.equal(E.heartbeatStrength(r,v),0);
  h.x=20+radius/2;A.equal(E.heartbeatStrength(r,v),.5);
  h.x=22;A(E.heartbeatStrength(r,v)>.8);
  h.x=68;r.chaseTarget=1;A.equal(E.heartbeatStrength(r,v),1);
  v.status="out";A.equal(E.heartbeatStrength(r,v),0);
  for(const status of ["up","down","carried","held","escaped","out"]){
   const m=make(),[hunter,s]=m.players;
   m.players.slice(1).forEach((a,i)=>Object.assign(a,{status:"held",detention:60,post:i}));
   s.status=status;
   if(status==="carried")hunter.carry=1;
   if(status==="down")s.bleed=45;
   tick(m);
   if(["up","down","carried"].includes(status))A(!m.result);
   else {
    A.equal(m.result.reason,"isolation");A.equal(m.result.winner,"killer");
    A.equal(m.result.held,status==="held"?4:3);
    A.equal(E.view(m).result.escaped,Number(status==="escaped"));
   }
  }
  const m=make(),[hunter,s]=m.players;
  m.players.slice(2).forEach((a,i)=>Object.assign(a,{status:"held",detention:60,post:i+1}));
  Object.assign(hunter,{...m.terrain.posts[0],carry:1,input:E.input({use:true})});
  s.status="carried";
  for(let i=0;i<32&&!m.result;i++){
   A.equal(s.status,"carried");tick(m);
  }
  A.equal(s.status,"held");A.equal(m.result.held,4);A.equal(m.result.reason,"isolation");
  const t=m.time;tick(m);A.equal(m.time,t);
  console.log(map,killer,"heartbeat and last lock OK");
 }
}
A(Object.keys(E.hunters).length>=3);
