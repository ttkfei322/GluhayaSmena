/* Presentation only. Server snapshots remain authoritative for actions and hits. */
(function(root){
  "use strict";
  const E=typeof module==="object"&&module.exports?require("./engine.js"):root.ShiftEngine;
  const blend=(a,b,t)=>a+(b-a)*t;
  function angle(a,b,t){
    const delta=b-a;
    return a+Math.atan2(Math.sin(delta),Math.cos(delta))*t;
  }
  function sameLocation(a,b){
    return a&&b&&a.id===b.id&&a.status===b.status&&a.post===b.post&&a.carry===b.carry&&
      (a.x-b.x)**2+(a.z-b.z)**2<=3.35**2;
  }
  function between(a,b,t,clock){
    if(!sameLocation(a,b))return {...b,poseTime:clock};
    const player={...b,poseTime:clock,elevation:blend(a.elevation??0,b.elevation??0,t),gaitBlend:blend(a.gaitBlend??0,b.gaitBlend??0,t),x:blend(a.x,b.x,t),z:blend(a.z,b.z,t),
      yaw:angle(a.yaw,b.yaw,t),cameraYaw:angle(a.cameraYaw??a.yaw,b.cameraYaw??b.yaw,t),
      cameraPitch:blend(a.cameraPitch??0,b.cameraPitch??0,t),gaitPhase:angle(a.gaitPhase,b.gaitPhase,t),gaitAngle:angle(a.gaitAngle,b.gaitAngle,t)};
    if(a.blade&&b.blade&&a.blade.mode===b.blade.mode){
      player.blade={...b.blade};
      for(const k of ["aim","lift","x","y","z","vy"])if(Number.isFinite(a.blade[k]))player.blade[k]=blend(a.blade[k],b.blade[k],t);
    }
    player.crouch=blend(a.crouch||0,b.crouch||0,t);
    if(a.action&&a.action===b.action)player.amount=blend(a.amount,b.amount,t);
    if(a.mother&&b.mother)player.mother={...b.mother,charge:blend(a.mother.charge,b.mother.charge,t)};
    if(a.attackMode===b.attackMode){player.attackTime=blend(a.attackTime,b.attackTime,t);player.attackYaw=angle(a.attackYaw,b.attackYaw,t);}
    else if(t<.78){player.attackMode=a.attackMode;player.attackTime=a.attackTime;}
    if(b.gaitMode==="idle"&&player.gaitBlend>.02)player.gaitMode=a.gaitMode;
    if(a.chargeMode===b.chargeMode)player.pulseCharge=blend(a.pulseCharge,b.pulseCharge,t);
    if(a.vault&&b.vault&&a.vault.tx===b.vault.tx&&a.vault.tz===b.vault.tz)
      player.vault={...b.vault,time:blend(a.vault.time,b.vault.time,t)};
    if(a.perkTravel&&b.perkTravel&&a.perkTravel.kind===b.perkTravel.kind)
      player.perkTravel={...b.perkTravel,elapsed:blend(a.perkTravel.elapsed,b.perkTravel.elapsed,t)};
    if(a.mother&&b.mother){
      const af=a.mother.flight,bf=b.mother.flight,heightA=a.mother.height??a.elevation??0,heightB=b.mother.height??b.elevation??0;
      if(a.mother.height!=null||b.mother.height!=null)player.mother={...player.mother,height:blend(heightA,heightB,t),
        flight:af&&bf&&af.end.mode===bf.end.mode?{...bf,elapsed:blend(af.elapsed,bf.elapsed,t)}:bf};
    }
    return player;
  }
  class NetworkMotion{
    constructor(){
      this.history=[];this.rtt=null;this.ack=null;this.lastSample=null;
      this.frames=[];this.receivedAt=0;this.offset=null;this.clock=0;
      this.interval=.033;this.deviation=0;this.self=null;
    }
    record(sequence,time,command){
      this.history.push({sequence,time,command});
      while(this.history.length>48)this.history.shift();
    }
    measure(seconds){
      if(!Number.isFinite(seconds)||seconds<=0||seconds>.65)return;
      this.rtt=this.rtt===null?seconds:blend(this.rtt,seconds,seconds<this.rtt?.26:.08);
    }
    push(round,now,ack,ping){
      const last=this.frames.at(-1),measured=now-round.time;
      if(last&&round.time<=last.time)return false;
      if(!last||now-this.receivedAt>.4||Math.abs(measured-this.offset)>.3){
        this.frames.length=0;this.offset=measured;this.clock=round.time-.041;this.lastSample=now;
        this.interval=.033;this.deviation=0;this.self=null;
      }else{
        const gap=round.time-last.time;
        this.interval=blend(this.interval,Math.min(.12,gap),.12);
        this.deviation=blend(this.deviation,Math.min(.12,Math.abs((now-this.receivedAt)-gap)),.20);
        this.offset=blend(this.offset,measured,measured<this.offset?.22:.06);
      }
      if(Number.isFinite(ping)&&this.rtt===null)this.measure(ping/1000);
      if(ack&&Number.isFinite(ack[1])){
        this.ack=ack;
        while(this.history.length>1&&this.history[1].sequence<=ack[0])this.history.shift();
      }
      this.receivedAt=now;this.frames.push(round);
      if(this.frames.length>12)this.frames.shift();
      return true;
    }
    sample(now,dt,id,command,watching=false){
      const latest=this.frames.at(-1);
      if(!latest)return null;
      if(latest.time<0)return {...latest,introClock:Math.min(0,latest.time+Math.max(0,now-this.receivedAt))};
      const delay=Math.max(.025,Math.min(.094,this.interval*1.18+this.deviation*1.55));
      const wanted=now-this.offset-delay;
      const elapsed=this.lastSample==null?dt:Math.min(.1,Math.max(0,now-this.lastSample));
      this.lastSample=now;
      // Slew the playback rate instead of jumping to each arriving timestamp.
      const speed=Math.min(1.16,Math.max(.82,1+(wanted-this.clock-elapsed)*5));
      const advance=elapsed*speed;
      this.clock=Math.min(latest.time,Math.max(this.clock,wanted-this.clock>.11?wanted:this.clock+advance));
      while(this.frames.length>2&&this.frames[1].time<this.clock)this.frames.shift();
      const a=this.frames[0],b=this.frames[1]??a;
      const ratio=a===b?1:Math.min(1,Math.max(0,(this.clock-a.time)/(b.time-a.time)));
      const players=b.players.map((player,i)=>between(a.players[i],player,ratio,this.clock));
      if(!watching)players[id]=this.localPose(latest,now,dt,id,command);
      for(const actor of players)if(actor.blade?.lift>0)
        actor.blade={...actor.blade,lift:Math.min(actor.blade.lift,E.princeLift(latest,actor))};
      const oldRockets=new Map(a.rockets.map(r=>[r.id,r]));
      const rockets=b.rockets.map(rocket=>{
        const old=oldRockets.get(rocket.id);
        return old?{...rocket,x:blend(old.x,rocket.x,ratio),y:blend(old.y,rocket.y,ratio),z:blend(old.z,rocket.z,ratio)}:rocket;
      });
      const waveTime=id===0&&!watching?latest.time+Math.min(.05,Math.max(0,now-this.receivedAt)):this.clock;
      const rifts=(latest.rifts??[]).map(q=>({...q,length:Math.max(0,Math.min(q.end,(waveTime-q.at)*E.config.sword.wave))}));
      return {...latest,players,rockets,rifts,renderTime:this.clock,
        effectTime:latest.time+Math.min(.052,Math.max(0,now-this.receivedAt))};
    }
    replay(round,p,now,command,age){
      // The server timestamps the tick at which a sequence became effective.
      // Reconstruct only the movement missing from that snapshot.
      const log=this.history,base=log[0],rtt=this.rtt??.044;
      let start=now-Math.min(.20,age+rtt);
      if(this.ack&&base?.sequence===this.ack[0]){
        const cursor=base.time+round.time-this.ack[1];
        start=Math.max(now-.21,Math.min(now,Math.max(start-.026,Math.min(start+.026,cursor))));
      }
      let actor=p,key=null;
      function integrate(end){
        const span=end-start;
        if(key&&span>.0001&&(key.move||key.strafe)){
          const next=E.predictPosition(round,actor,key,span);
          if(next!==actor)actor={...actor,...next};
        }
        start=end;
      }
      for(const entry of log){
        if(entry.time>now)break;
        if(entry.time>start)integrate(entry.time);
        key=entry.command;
      }
      if(!log.length)key=command;
      integrate(now);
      return actor;
    }
    localPose(round,now,dt,id,command){
      const latest=round.players[id],age=Math.max(0,now-this.receivedAt);
      const prior=this.self,step=Math.min(.05,Math.max(.001,dt));
      const special=latest.vault||latest.perkTravel||latest.mother?.flight||latest.mother?.perch||latest.attackMode;
      const frozen=E.bladeLocked(latest)||latest.pickup||round.players[0].pickup?.id===id||round.execution||round.result||age>.20||!["down","up"].includes(latest.status);
      const continuous=sameLocation(prior,latest)&&prior.level===latest.level;
      let actor={...latest,poseTime:round.time+Math.min(.05,age)};
      if(!frozen&&!special){
        const target=this.replay(round,latest,now,command,age);
        actor={...actor,x:target.x,z:target.z,elevation:target.elevation};
        if(continuous&&!prior.attackMode&&!prior.vault&&!prior.perkTravel&&!prior.mother?.flight){
          // Advance from the displayed position immediately, then amortise small server corrections.
          const local=E.predictPosition(round,{...latest,x:prior.x,z:prior.z,elevation:prior.elevation},command,step);
          const error=E.dist(local,target);
          if(error<.78&&latest.stun<=0&&!latest.fall&&!latest.action){
            const f=1-Math.exp(-step*(error>.24?26:11));
            const x=blend(local.x,target.x,f),z=blend(local.z,target.z,f);
            const walls=E.obstacles(round,latest.level);
            if(E.clearAt(x,z,walls,.316)&&E.line(local,{x,z},walls,null,.30)){
              actor.x=x;actor.z=z;actor.elevation=blend(local.elevation??0,target.elevation??0,f);
            }
          }
        }
        if(continuous){
          const d=E.dist(prior,actor),moving=(command.move||command.strafe)&&d>.0009&&!latest.action;
          const weight=blend(prior.gaitBlend,moving?1:0,1-Math.exp(-step*(moving?19:14)));
          actor.gaitBlend=weight;
          if(!id){
            const stride=latest.killer==="mother"?2.60:latest.killer==="prototype"?3.02:3.18;
            actor.gaitPhase=(prior.gaitPhase+(moving?Math.min(d,.27)/stride*Math.PI*2:0))%(Math.PI*2);
          }
          if(id){
            const gait=latest.status==="down"?"crawl":command.walk?"walk":"run";
            actor.gaitMode=moving?gait:weight>.02?prior.gaitMode:"idle";
            const stride=gait==="crawl"?.63:gait==="walk"?1.17:1.75;
            actor.gaitPhase=(prior.gaitPhase+(moving?Math.min(d,.27)/stride*Math.PI*2:0))%(Math.PI*2);
            if(moving){
              const heading=Math.atan2(actor.x-prior.x,actor.z-prior.z);
              actor.yaw=angle(prior.yaw,heading,1-Math.exp(-step*17));
              actor.gaitAngle=heading-actor.yaw;
            }else actor.yaw=angle(prior.yaw,latest.yaw,1-Math.exp(-step*12));
          }
        }
      }else if(!frozen&&special){
        const previous=this.frames.at(-2);
        if(previous){
          const gap=round.time-previous.time;
          const f=Math.min(1,Math.max(0,1+(age-this.interval*.82)/gap));
          const interpolated=between(previous.players[id],latest,f,previous.time+gap*f);
          actor={...interpolated,attackMode:latest.attackMode,attackTime:latest.attackMode===interpolated.attackMode?interpolated.attackTime:latest.attackTime};
        }
      }
      if(!frozen&&continuous&&!special){
        if(latest.blade&&prior.blade&&latest.blade.mode===prior.blade.mode){
          actor.blade={...latest.blade};
          for(const k of ["aim","lift","x","y","z","vy"])if(Number.isFinite(prior.blade[k]))actor.blade[k]=blend(prior.blade[k],latest.blade[k],1-Math.exp(-step*46));
        }
        if(latest.mother&&prior.mother&&latest.mother.charge>0)
          actor.mother={...latest.mother,charge:blend(prior.mother.charge,latest.mother.charge,1-Math.exp(-step*46))};
        if(latest.pulseCharge>0&&prior.chargeMode===latest.chargeMode)
          actor.pulseCharge=blend(prior.pulseCharge,latest.pulseCharge,1-Math.exp(-step*46));
      }
      if(!frozen&&continuous&&latest.action&&latest.action===prior.action)
        actor.amount=blend(prior.amount,latest.amount,1-Math.exp(-step*43));
      if(id&&continuous&&actor.status==="up"){
        actor.crouch=blend(prior.crouch||0,command.crouch&&!actor.action&&!actor.vault?1:0,1-Math.exp(-step*18));
      }
      if(latest.pickup)actor.amount=Math.min(1,Math.max(0,(actor.poseTime-latest.pickup.at)/E.config.pickupTime));
      this.self=actor;
      return actor;
    }
  }
  if(typeof module==="object"&&module.exports)module.exports=NetworkMotion;
  else root.ShiftNetworkMotion=NetworkMotion;
})(globalThis);

