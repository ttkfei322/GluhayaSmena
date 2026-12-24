const E=require("../Server/engine"),create=E.create,net=require("net");
const listen=net.Server.prototype.listen;
net.Server.prototype.listen=function(port,host,...args){return listen.call(this,port,"127.0.0.1",...args)};
E.create=(...args)=>{
 const r=create(...args);
 if(["3","4"].includes(process.env.TESTMODE)){
   const [h,v]=r.players;
   Object.assign(h,{x:52,z:27,yaw:0});
   Object.assign(v,{x:52,z:process.env.TESTMODE==="4"?30:33});r.terrain.walls=[];r.terrain.windows=[];
   r.players.slice(2).forEach(p=>{p.bot=false;p.x=72});
   return r;
 } if(process.env.TESTMODE==="2"){
  const [h,v]=r.players;Object.assign(h,{...r.terrain.posts[0],carry:1});v.status="carried";r.players.slice(2).forEach((a,i)=>Object.assign(a,{status:"held",detention:60,post:i+1}));return r;
}for(const p of r.players.slice(2))p.status='out';
 E.step(r,.01);const p=r.players[+process.env.TESTMODE];Object.assign(p,{x:r.hatch.x,z:r.hatch.z});
 return r;
}
