
/* A deterministic seven-second timeline shared by the view, actor rigs, and effects. */
(function(root){
  "use strict";
  const progress=(t,start,end)=>Math.max(0,Math.min(1,(t-start)/(end-start)));
  function ease(t,start,end){const a=progress(t,start,end);return a*a*(3-2*a);}
  const mix=(a,b,t)=>a+(b-a)*t;
  function executionFrame(round,time=round.time){
    const s=round.execution;if(!s)return null;
    const t=Math.max(0,Math.min(root.ShiftEngine.config.executionDuration,time-s.at)),kind=round.killer;
    const {x,y,z,yaw}=s,sn=Math.sin(yaw),cs=Math.cos(yaw);
    const spot=(right,height,forward)=>[x+right*cs+forward*sn,y+height,z-right*sn+forward*cs];
    const distance=Math.max(.15,Math.hypot(s.x-s.hx,s.z-s.hz));
    let offset,raise=0,center=.25,tilt=Math.PI/2,turn=yaw+Math.PI,forward=0,squash=1;
    let grab=0,tendrils=0,aim=0,shot=0,stomp=0,stepUp=0,grind=0,pounce=0,claws=0,wrap=0,cue=0;
    let eyeLocal,targetLocal,cut;
    if(kind==="prince"){
      const deck=round.terrain.house??round.terrain.saloon?.deck;
      const indoors=deck&&y<.4&&x>=deck.x0&&x<=deck.x1&&z>=deck.z0&&z<=deck.z1;
      const rise=ease(t,1.55,3.8);
      offset=-mix(distance,1.12,ease(t,0,.49));
      center=.28+(indoors?2.05:2.81)*rise;
      tilt=1.57-.24*rise;
      forward=-.32*rise;
      cue=.86;cut=1.47;wrap=ease(t,4.71,5.06);
      if(t<cut){eyeLocal=[3.99,1.12,-.47];targetLocal=[0,1.16,-.54];}
      else if(t<3.96){
        eyeLocal=indoors?[1.25,2.94,1.42]:[.94,4.35+rise*1.66,1.4];
        targetLocal=[0,.84+rise*(indoors?.94:1.55),-.54];
      }else{
        eyeLocal=[-4.62,1.55,.39];targetLocal=[0,1.81-.63*ease(t,4.96,6.38),-.42];
      }
    }else if(kind==="thing"){
      const up=ease(t,.56,2.14),released=progress(t,4.52,5.56),drop=released*released;
      offset=-mix(distance,.93,ease(t,.05,.79))-.19*ease(t,5.65,7);
      center=mix(.25,1.29,up)*(1-drop)+.24*drop;
      tilt=mix(Math.PI/2,-.10,up)*(1-drop)+(Math.PI/2+.11)*drop;
      tilt+=Math.sin(t*10)*.09*up*(1-drop)*(1-ease(t,4.1,4.6));
      grab=ease(t,.10,.55)*(1-ease(t,4.53,4.89));
      tendrils=ease(t,2.50,3.52)*(1-ease(t,4.10,4.57));
      cue=3.54;cut=2.58;
      if(t<cut){eyeLocal=[3.05-.28*up,1.34+.44*up,-.64];targetLocal=[0,.97+.36*up,-.42];}
      else{eyeLocal=[3.59,3.10,-2.34];targetLocal=[0,1.31-.60*drop,-.01];}
    }else if(kind==="prototype"){
      aim=ease(t,.08,1.53)*(1-ease(t,2.09,2.67));
      shot=1-progress(t,1.69,2.16);if(t<1.69)shot=0;
      const push=ease(t,2.70,3.37),returnBoot=ease(t,5.38,6.51);
      offset=-mix(distance,1.25,ease(t,0,.49))+.36*push-.16*returnBoot;
      stepUp=.65*ease(t,2.97,3.62)*(1-ease(t,3.69,4.04))+.23*ease(t,5.39,5.61)*(1-ease(t,6.17,6.51));
      stomp=ease(t,2.98,3.82)*(1-returnBoot);
      grind=.06*Math.sin((t-4.19)*16)*ease(t,4.14,4.41)*(1-ease(t,5.12,5.38));
      tilt+=.10*shot*Math.sin((t-1.69)*29);center+=.06*shot;
      squash=1-.28*ease(t,3.96,4.08);
      cue=4.02;cut=2.63;
      if(t<cut){eyeLocal=[-1.34,2.27,-2.62-.32*aim];targetLocal=[-.19,.65,-.18];}
      else{eyeLocal=[3.35,.40+.21*ease(t,4.15,6.7),.65];targetLocal=[0,.87,-.37];}
    }else{
      const hop=progress(t,.31,1.36),back=ease(t,5.20,6.93);
      pounce=Math.sin(Math.PI*hop);raise=pounce*1.03;
      offset=-mix(distance,.66,ease(t,.31,1.36))-.93*back;
      claws=ease(t,.92,1.41)*(1-ease(t,2.38,2.73));
      claws=Math.max(claws,.34*Math.sin(t*11)**2*ease(t,2.82,3.05)*(1-ease(t,4.87,5.32)));
      wrap=ease(t,2.75,5.05);
      squash=1-.27*ease(t,1.34,1.63);
      cue=1.35;cut=2.64;
      if(t<cut){eyeLocal=[2.85,1.21,-.05];targetLocal=[0,.56,-.11];}
      else{eyeLocal=[-4.16,1.66,.35];targetLocal=[0,.86,-.18-.26*back];}
    }
    // Anticipation and follow-through share the same playback clock as network poses.
    const impactAge=t-cue;
    const ring=impactAge<0?0:Math.exp(-impactAge*6.4)*Math.sin(impactAge*24.);
    const struggle=(kind==="thing"?ease(t,.57,1.30):.34)*(1-ease(t,cue-.08,cue+.14));
    const breathe=Math.sin(t*5.2)*.018*(1-ease(t,cue,cue+.21));
    center+=breathe+.042*ring;
    tilt+=ring*.067;
    turn+=.13*struggle*Math.sin(t*6.25);
    if(kind==="thing"){
      const drawBack=ease(t,2.25,2.97)*(1-ease(t,3.04,3.53));
      offset-=.123*drawBack;
      tendrils=.29*ease(t,2.57,3.07)+.71*ease(t,3.10,3.53);
      tendrils*=1-ease(t,4.14,4.61);
      forward+=.06*struggle*Math.sin(t*4.5)+.113*ease(t,4.52,5.55);
      center+=.085*Math.sin(Math.PI*progress(t,5.56,5.91));
      if(t<cut){eyeLocal[0]-=.24*ease(t,0,cut);eyeLocal[2]+=.59*ease(t,0,cut);}
      else{eyeLocal[0]-=.84*ease(t,cut,7);eyeLocal[1]-=1.5*ease(t,4.36,6.51);targetLocal[1]-=.1*ease(t,4.53,5.25);}
    }else if(kind==="prototype"){
      const recoil=t<1.69?0:Math.sin((t-1.69)*19)*Math.exp(-(t-1.69)*6);
      offset-=recoil*.18;raise+=.025*recoil;
      stepUp+=.08*ease(t,3.48,3.72)*(1-ease(t,3.75,4.01));
      if(t<cut){eyeLocal[0]+=.29*aim;eyeLocal[1]+=.083*recoil;}
      else{eyeLocal[0]-=.54*ease(t,cut,4.06);eyeLocal[2]-=.64*ease(t,4.22,7);targetLocal[1]-=.18*stomp;}
    }else if(kind==="mother"){
      const k=progress(t,.31,1.36);
      raise=4*k*(1-k)*1.12-.13*ease(t,0,.24)*(1-ease(t,.24,.41))-.085*ring;
      const silk=ease(t,2.77,3.02)*(1-ease(t,4.9,5.25));
      offset+=.072*Math.sin(t*9)*silk;
      if(t<cut){eyeLocal[0]+=.45*pounce;targetLocal[1]+=.54*pounce;}
      else{eyeLocal[0]-=.76*ease(t,cut,7);eyeLocal[1]+=.83*ease(t,cut,7);eyeLocal[2]+=1.53*ease(t,cut,7);}
    }
    const original=[s.hx,y,s.hz],desired=spot(0,raise,offset);
    const E=root.ShiftEngine,solids=E.obstacles(round,round.players[0].level);
    const to={x:desired[0],z:desired[2]},from={x:original[0],z:original[2]};
    const hunter=E.clearAt(to.x,to.z,solids,.26)&&E.line(from,to,solids,null,.22)?desired:[original[0],y+raise,original[2]];
    const victim=spot(0,center,forward),ct=Math.cos(tilt),st=Math.sin(tilt);
    function victimPoint([right,h,fwd]){
      const up=(h-.91)*squash,depth=up*st+fwd*ct;
      const sin=Math.sin(turn),cos=Math.cos(turn);
      return [victim[0]+right*cos+depth*sin,victim[1]+up*ct-fwd*st,victim[2]-right*sin+depth*cos];
    }
    const torso=victimPoint([0,1.08,.015]),neck=victimPoint([0,1.46,.04]);
    const impact=Math.max(0,1-Math.abs(t-cue)/.18)*.13;
    eyeLocal[1]+=.48*impact*Math.sin(t*49)+.03*ring;eyeLocal[2]+=.073*ring;
    const target=spot(...targetLocal),anchor={x:target[0],y:target[1],z:target[2]};
    let best=null,bestScore=-1;
    const [side,height,depth]=eyeLocal;
    for(const pos of [eyeLocal,[-side,height,depth],[side*.80,height+.82,depth*.8],[-side*.7,height+.70,depth*.76],
      [side*.4,height+1.12,-depth*.51],[.64,1.52,2.5],[-.64,1.52,2.5]]){
      const eye=spot(...pos),end={x:eye[0],y:eye[1],z:eye[2]},len=Math.hypot(...eye.map((v,i)=>v-target[i]));
      const f=E.cameraClearance(round,anchor,end,.145),length=Math.max(0,len*f-.075);
      const position=eye.map((v,i)=>mix(target[i],v,Math.max(.081,length)/len));
      const origin={x:position[0],y:position[1],z:position[2]},head={x:neck[0],y:neck[1]+.17,z:neck[2]};
      const visible=E.cameraClearance(round,head,origin,.035)>.98;
      // Thin light posts are render-only so also check both framing rays explicitly.
      const clearPoles=!(round.terrain.lamps||[]).some(lamp=>[neck,torso].some(q=>{
        const dx=position[0]-q[0],dz=position[2]-q[2],fx=lamp.x-q[0],fz=lamp.z-q[2];
        const u=(fx*dx+fz*dz)/Math.max(.0001,dx*dx+dz*dz);
        return u>.10&&u<1.02&&Math.hypot(fx-u*dx,fz-u*dz)<.21;
      }));
      const score=length+(visible?2.45:0)+(clearPoles?1.8:0);
      if(score>bestScore){best=position;bestScore=score;}
      if(visible&&length>=2.12&&clearPoles)break;
    }
    const cutFlash=Math.max(0,1-Math.abs(t-cut)/.06);
    return {t,kind,yaw,hunter,victim,torso,neck,victimPoint,turn,tilt,squash,tendrils,grab,aim,shot,stomp,stepUp,grind,pounce,claws,wrap,
      cue,cut,cutFlash,struggle,ring,spot,camera:{eye:best,target}};
  }
  root.ShiftCinematics={executionFrame};
})(globalThis);
