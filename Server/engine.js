/* Shared simulation. World coordinates and movement rates use metres. */
(function(root){
  "use strict";
  const mapSource=typeof module==="object"&&module.exports?require("./terrain.js"):root.ShiftTerrain;
  const {width,depth,generate,surface}=mapSource;
  const config=Object.freeze({
    width,depth, relayBase:Object.freeze({w:1.85,d:1.6}),survivorSpeed:4, get hunterSpeed(){return this.survivorSpeed*1.15;}, walkSpeed:2.2,
    pulseWindup:.8,pulseWindupSpeed:.80,pulseSpeed:18, pulseDuration:13.2/18, pulseCooldown:10, pulseRange:20, followupWindow:1.5, followupDistance:8, rocketSpeed:60,rocketCooldown:8,abilitySlowTime:1,abilitySlowFactor:.80,
    mother:Object.freeze({speed:4.4,prepareSpeed:3.8,wallRange:10,wallPrepare:1,wallFlight:.32,dropRange:18,dropPrepare:.30,dropFlight:.50,radius:3,webSpeed:.95,brushSpeed:3.7,webTime:5,eye:.94}),
    struggleTime:16, bodyRadius:.35, pulseWidth:.33, strikeWidth:.46, strikeReach:.73,
    footprintLife:5,bloodLife:7,windowLockTime:16,alertLife:5,
    repairTime:70, repairGoal:5, gateTime:13, overtime:145, lungeSpeed:7, lungeTime:.48, injuryBoost:1.5, injuryTime:2,
    wipeTime:1.8,wipeSpeedFactor:.34, aimCone:Math.PI*16/180,aimLimit:Math.PI*8/180,
    strikeCooldown:1.18, detentionTime:65, bleedTime:90, healTime:5
  });
  const names=["Нечто","Вера","Макс","Лина","Ян"];
  const colors=["#e67c54","#82d2db","#a0b7d5","#dfb581","#bc9cc7"];
  const neutral=()=>({move:0,strafe:0,yaw:0,pitch:0,use:false,hit:false,aim:false,breachAim:false,strikePress:0,confirmPress:0,aimRelease:0,walk:false,brush:false,skillHeld:false,skillPress:0,skillRelease:0});
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const close=(a,b,r)=>dist(a,b)<r;
  const live=p=>p.status!=="escaped"&&p.status!=="out";
  const mobile=p=>p.status==="up";
  const skills={
    survivor:[
      {id:'proximity',name:'Страх сближения',description:'Когда контроллер ближе 25 м, починка и прыжки через окна и заслоны на 10% быстрее. После ранения навык отключается на 20 с.'},
      {id:'sprint',name:'Перетяжка',description:'После прыжка через окно скорость ×2,5 на 3 с. Восстановление 30 с идёт, пока вы не бежите.'},
      {id:'lastChance',name:'Последний шанс',description:'Один раз за матч нажмите клавишу навыка, когда ранены и находитесь в погоне. Рывок на 4 м позволяет пройти сквозь атаки и снаряды.'},
      {id:'aid',name:'Помощь',description:'Видно силуэты союзников в радиусе 30 м через стены. Лечение напарников на 25% быстрее.'}
    ],
    killer:[
      {id:'lockdown',name:'Блокировка',description:'Три дальних реле блокируются на 100 с в начале матча. Блокировки снимаются, когда вы впервые сбиваете выжившего с ног.'},
      {id:'deny',name:'Нет, нельзя!',description:'Прыжок через окно блокирует его для выживших на 16 с. Навык блокирует только одно окно за раз.'},
      {id:'sky',name:'Страх с небес',description:'Когда осталось одно реле, удерживайте клавишу навыка, чтобы прицелиться, и отпустите её для прыжка вперёд до 12 м. Прыжок длится 0,6 с, ударная волна ранит выживших в пределах 3,5 м. Один раз за матч.'},
      {id:'tokens',name:'Страх во мне',description:'Каждая отправка в изолятор даёт жетон. За жетон на 4% быстрее повреждаются реле, ломаются заслоны и выполняются прыжки через окна.'}
    ]
  };
  function build(role,raw){
    const valid=skills[role].map(skill=>skill.id),seen=new Set();
    return Array.from({length:4},(_,i)=>{
      const id=Array.isArray(raw)?raw[i]:null;
      if(!valid.includes(id)||seen.has(id))return null;
      seen.add(id);return id;
    });
  }
  const has=(p,id)=>p?.skills?.includes(id)??false;
  function profile(raw={}){
    const text=typeof raw?.nickname==="string"?raw.nickname.normalize("NFC"):"";
    const nickname=Array.from(text.replace(/[\p{Cc}\p{Cf}]/gu,"").trim()).slice(0,20).join("");
    const hero=Number.isInteger(raw?.hero)&&raw.hero>=0&&raw.hero<4?raw.hero:null;
    return {nickname,hero,builds:{survivor:build('survivor',raw?.builds?.survivor),killer:build('killer',raw?.builds?.killer)}};
  }
  const hunters={thing:"Нечто",prototype:"Прототип",mother:"Мать"};
  const hunterName=kind=>hunters[kind]??hunters.thing;
  const hunterSpeed=kind=>kind==="mother"?config.mother.speed:config.survivorSpeed*(kind==="prototype"?1.10:1.15);
  function lobbySettings(value={}){
    const map=["station","west","house"].includes(value?.map)?value.map:"random";
    return {map,killer:Object.hasOwn(hunters,value?.killer)?value.killer:"thing"};
  }
  function heroesFor(profiles){
    const chosen=Array.from({length:5},(_,id)=>profile(profiles[id]).hero);
    const assigned=new Set(chosen.slice(1).filter(hero=>hero!==null));
    return chosen.map((hero,id)=>{
      if(!id)return null;
      const spare=Array.from({length:4},(_,i)=>(i+id-1)%4).find(i=>!assigned.has(i));
      const selected=hero??spare??id-1;assigned.add(selected);return selected;
    });
  }
  function create(humans=[1],seed,map,profiles={},killer="thing"){
    const theme=map??(seed===undefined?["station","west","house"][Math.floor(Math.random()*3)]:"station");
    const terrain=generate(seed??Math.floor(Math.random()*4294967296),theme);
    killer=lobbySettings({killer}).killer;
    const {spawn,relays,pallets,gates,windows}=terrain;
    const heroes=heroesFor(profiles);
    const round={time:0,killerRevealed:false,seed:terrain.seed,map:terrain.map,terrain,killer,rockets:[],breaches:[],floorHoles:[],players:names.map((name,id)=>{
      const selected=profile(profiles[id]);
      const hero=heroes[id];
      return {name:selected.nickname||(id?names[hero+1]:hunterName(killer)),hero,id,killer:id?null:killer,color:colors[id?hero+1:0],bot:!humans.includes(id),
      skills:selected.builds[id?'survivor':'killer'],perk:{fearUntil:0,sprintUntil:0,sprintCooldown:0,used:false,aiming:false,tokens:0,immuneUntil:0},
      skillPress:0,skillRelease:0,perkTravel:null,webbed:false,webBrushing:false,webClear:0,
      mother:!id&&killer==="mother"?{charge:0,height:null,perch:null,flight:null}:null,
      ...spawn[id],level:spawn[id].level??0,elevation:(spawn[id].level??0)*(terrain.house?.lift??0),stair:null,fall:0,status:"up",hp:2,stages:0,stun:0,cooldown:0,dash:0,reveal:0,
      invulnerable:0,detention:0,bleed:0,aid:0,carry:null,post:null,action:"",amount:0,
      heldUse:false,input:neutral(),vault:null,route:null,plan:0,noise:0,moved:false,gaitMode:"idle",gaitBlend:0,gaitPhase:0,gaitAngle:0,pulseReady:0,followupUntil:0,attackTime:0,attackMode:"",attackYaw:0,attackVictims:[],recovery:null,wipeUntil:0,pulseCharge:0,abilitySlowUntil:0,chargeMode:"",rocketReady:0,breachAmmo:0,strikePress:0,confirmPress:0,aimRelease:0,struggle:0,hitUntil:0,boostUntil:0,stepDistance:0,leftFoot:false,nextBlood:0};}),
      relays:relays.map(()=>({progress:0,online:false,regressing:false})),
      pallets:pallets.map(()=>"ready"),gates:gates.map(()=>({progress:0,open:false})),
      windowLocks:windows.map(()=>0),vaultCounts:windows.map(()=>0),chaseEpoch:0,trails:[],
      chaseTarget:null,chaseSeen:0,powered:false,remaining:null,result:null,events:[],sequence:0,killerWindow:null};
    if(has(round.players[0],"lockdown")){
      const start=round.players[0],distance=p=>Math.hypot(dist(p,start),(floorLevel(p)-start.level)*(terrain.house?.lift??0));
      const farthest=relays.map((p,i)=>({i,distance:distance(p)})).sort((a,b)=>b.distance-a.distance).slice(0,3);
      for(const {i} of farthest)round.relays[i].blockedUntil=100;
    }
    return round;
  }
  const relayBlocked=(round,i)=>(round.relays[i].blockedUntil??0)>round.time;
  const windowLockUntil=(round,i)=>Math.max(round.windowLocks[i],round.killerWindow?.i===i?round.killerWindow.until:0);
  const fearActive=(round,p)=>has(p,'proximity')&&p.perk.fearUntil<=round.time&&
    Math.hypot(dist(p,round.players[0]),floorY(round.terrain,p)-floorY(round.terrain,round.players[0]))<25;
  const tokenRate=p=>1+.04*p.perk.tokens;
  const immune=(round,p)=>p.invulnerable>0||p.perk.immuneUntil>=round.time&&p.perk.immuneUntil>0;
  const skyReady=(round,p)=>has(p,'sky')&&!p.perk.used&&!round.powered&&round.relays.filter(r=>r.online).length===config.repairGoal-1;
  function skillIdle(round,p){
    return mobile(p)&&!p.stun&&!p.vault&&!p.fall&&p.stair==null&&!p.mother?.perch&&!p.mother?.flight&&!p.attackMode&&!p.perkTravel&&p.carry===null&&p.wipeUntil<=round.time;
  }
  function skillLanding(round,p,yaw,range=12){
    const solid=obstacles(round,floorLevel(p)),terrain=round.terrain;
    const dx=Math.sin(yaw),dz=Math.cos(yaw),end={x:p.x,z:p.z};
    const deck=terrain.house;
    const openings=deck&&p.level?deckOpenings(round):[];
    for(let i=1;i<=Math.ceil(range/.12);i++){
      const distance=Math.min(i*.12,range),x=p.x+dx*distance,z=p.z+dz*distance;
      if(!clearAt(x,z,solid)||!heightStep(terrain,p,x,z))break;
      if(openings.some(gap=>inside(x,z,gap,.22)))break;
      if(deck&&p.level&&(x<deck.x0+.3||x>deck.x1-.3||z<deck.z0+.3||z>deck.z1-.3))break;
      end.x=x;end.z=z;
    }
    return end;
  }
  const skillLift=p=>p.perkTravel?.kind==='sky'?Math.sin(Math.PI*p.perkTravel.elapsed/p.perkTravel.duration)*2.1:0;
  function startSkill(round,p,kind,yaw){
    const end=skillLanding(round,p,yaw,kind==='sky'?12:4);
    if(dist(p,end)<.4)return;
    const duration=kind==='sky'?.6:.28;
    p.perk.used=true;p.perk.aiming=false;p.pulseCharge=0;p.chargeMode='';p.action='';p.amount=0;
    p.perkTravel={kind,elapsed:0,duration,x:p.x,z:p.z,tx:end.x,tz:end.z};
    if(kind==='lastChance')p.perk.immuneUntil=round.time+duration;
  }
  function advanceSkill(round,p,dt,solid){
    const travel=p.perkTravel;
    travel.elapsed=Math.min(travel.duration,travel.elapsed+dt);
    const t=travel.elapsed/travel.duration;
    const tx=travel.x+(travel.tx-travel.x)*t,tz=travel.z+(travel.tz-travel.z)*t;
    p.moved=move(p,tx-p.x,tz-p.z,solid,round.terrain);
    updateElevation(round,p,dt);
    if(t<1&&!p.fall&&!p.stun)return;
    if(travel.kind==='lastChance')p.perk.immuneUntil=round.time;
    p.perkTravel=null;
    if(travel.kind!=='sky'||p.fall||p.stun)return;
    event(round,'skyImpact',{x:p.x,z:p.z,y:floorY(round.terrain,p)});
    for(const victim of round.players.slice(1)){
      if(mobile(victim)&&!immune(round,victim)&&sameHeight(round,p,victim)&&dist(p,victim)<=3.5)injure(round,victim,'sky');
    }
  }
  function completeVault(round,p,i){
    if(i===null)return;
    if(!p.id&&has(p,'deny'))round.killerWindow={i,until:round.time+16};
    if(p.id&&has(p,'sprint')&&p.perk.sprintUntil<=round.time&&p.perk.sprintCooldown<=0){
      p.perk.sprintUntil=round.time+3;p.perk.sprintCooldown=30;
    }
  }
  function event(round,type,data={}){
    round.events.push({id:++round.sequence,time:round.time,type,...data});
    if(round.events.length>96)round.events.shift();
  }
  const wallCache=new WeakMap();
  function wallGeometry(terrain,breaches=[]){
    if(!breaches.length)return {solid:terrain.walls,draw:terrain.walls};
    const solid=[],draw=[];
    terrain.walls.forEach((wall,index)=>{
      const cuts=breaches.filter(item=>item.wall===index).sort((a,b)=>a.from-b.from);
      if(!cuts.length){solid.push(wall);draw.push(wall);return;}
      const horizontal=wall.w>=wall.d;
      const center=wall[horizontal?"x":"z"],span=wall[horizontal?"w":"d"];
      const segment=(lo,hi)=>{
        if(hi-lo<.005)return;
        const part={...wall,[horizontal?"x":"z"]:(lo+hi)/2,[horizontal?"w":"d"]:hi-lo};
        solid.push(part);draw.push(part);
      };
      let cursor=center-span/2;
      for(const cut of cuts){
        segment(cursor,cut.from);
        const lo=Math.max(cursor,cut.from),height=wall.h-2.36;
        if(cut.to>lo&&height>.035)
          draw.push({...wall,[horizontal?"x":"z"]:(lo+cut.to)/2,[horizontal?"w":"d"]:cut.to-lo,h:height,y:(wall.y??0)+2.36,kind:"lintel"});
        cursor=Math.max(cursor,cut.to);
      }
      segment(cursor,center+span/2);
    });
    return {solid,draw};
  }
  function wallFragments(round){
    const terrain=round.terrain,breaches=round.breaches??[];
    const key=breaches.map(c=>c.wall+":"+c.from+":"+c.to).join("|");
    let cached=wallCache.get(terrain);
    if(cached?.key!==key){cached={key,...wallGeometry(terrain,breaches)};wallCache.set(terrain,cached);}
    return cached;
  }
  function wallCut(round,x,z,solidWall){
    const walls=round.terrain.walls;
    const wallIndex=walls.findIndex((wall,index)=>index>=4&&wall.kind==="wall"&&
      (wall.level??0)===(solidWall.level??0)&&inside(solidWall.x,solidWall.z,wall,.005));
    if(wallIndex<0)return null;
    const wall=walls[wallIndex],horizontal=wall.w>=wall.d,axis=horizontal?"x":"z";
    const center=wall[axis],span=wall[horizontal?"w":"d"],position=horizontal?x:z;
    const half=1.30,margin=Math.min(half,span/2);
    const pivot=clamp(position,center-span/2+margin,center+span/2-margin);
    const from=Math.round(Math.max(center-span/2,pivot-half)*1000)/1000;
    const to=Math.round(Math.min(center+span/2,pivot+half)*1000)/1000;
    if(round.breaches.some(cut=>cut.wall===wallIndex&&cut.from<=from&&cut.to>=to))return null;
    const v=(from+to)/2;
    return {type:"wall",wall:wallIndex,from,to,x:horizontal?v:wall.x,z:horizontal?wall.z:v,
      y:wall.y??0,w:horizontal?to-from:wall.w,d:horizontal?wall.d:to-from,h:Math.min(2.36,wall.h),horizontal};
  }
  function deckOpenings(round){
    const house=round.terrain.house;
    if(!house)return [];
    return house.stairs.map(s=>({x:s.x,z:(s.top+s.bottom)/2,w:s.half*2,d:s.bottom-s.top})).concat(round.floorHoles??[]);
  }
  function floorCut(round,x,z){
    const house=round.terrain.house,half=1.16;
    if(!house)return null;
    const cx=clamp(x,house.x0+half,house.x1-half),cz=clamp(z,house.z0+half,house.z1-half);
    const cut={type:"floor",x:Math.round(cx*1000)/1000,z:Math.round(cz*1000)/1000,w:half*2,d:half*2,y:house.lift};
    const clearance=.23,{w,d}=config.relayBase;
    const underRelay=round.terrain.relays.some(relay=>relay.level===1&&
      Math.abs(cut.x-relay.x)<=half+w/2+clearance&&Math.abs(cut.z-relay.z)<=half+d/2+clearance);
    return underRelay?null:cut;
  }
  const floorLevel=p=>p.level??0;
  const sameLevel=(a,b)=>floorLevel(a)===floorLevel(b);
  function floorY(terrain,p){
    if(p.mother?.height!=null)return p.mother.height;
    return terrain.house?(p.elevation??floorLevel(p)*terrain.house.lift):surface(terrain,p.x,p.z);
  }
  function updateElevation(round,p,dt){
    const house=round.terrain.house;
    if(!house)return;
    if(p.fall>0){
      p.fall+=12*dt;p.elevation=Math.max(0,p.elevation-p.fall*dt);
      if(!p.elevation){p.fall=0;p.level=0;}
      return;
    }
    const index=house.stairs.findIndex(s=>Math.abs(p.x-s.x)<=s.half&&p.z>=s.top&&p.z<=s.bottom);
    if(index>=0){
      const stair=house.stairs[index];p.stair=index;
      p.elevation=house.lift*(stair.bottom-p.z)/(stair.bottom-stair.top);return;
    }
    if(p.stair!==null&&p.stair!==undefined){
      const stair=house.stairs[p.stair];
      if(p.z<=stair.top)p.level=1;
      else if(p.z>=stair.bottom)p.level=0;
      p.stair=null;
    }
    p.elevation=floorLevel(p)*house.lift;
    if(floorLevel(p)&&(p.x<house.x0||p.x>house.x1||p.z<house.z0||p.z>house.z1||
      round.floorHoles.some(h=>inside(p.x,p.z,h,-.15))))p.fall=.28;
  }
  const obstacleCache=new WeakMap();
  function obstacles(round,level=0){
    const terrain=round.terrain;
    let mask=0;
    for(let i=0;i<round.pallets.length;i++)if(round.pallets[i]==="fallen")mask|=1<<i;
    const geometry=wallFragments(round);
    let cached=obstacleCache.get(terrain);
    if(cached?.mask!==mask||cached.geometry!==geometry){
      const {windows,pallets}=terrain;
      cached={mask,geometry};
      const all=geometry.solid.concat(windows,pallets.filter((_,i)=>mask&(1<<i)));
      cached.levels=terrain.house?[0,1].map(level=>all.filter(o=>o.level===null||floorLevel(o)===level)):[all,all];
      obstacleCache.set(terrain,cached);
    }
    return cached.levels[level]??cached.levels[0];
  }
  function inside(x,z,b,r=0){return Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r;}
  function clearAt(x,z,solid,r=.32){
    return x>.72&&x<width-.72&&z>.72&&z<depth-.72&&!solid.some(b=>inside(x,z,b,r));
  }
  function line(a,b,solid,ignore=null,r=0){
    const steps=Math.ceil(dist(a,b)/.28);
    for(let i=1;i<steps;i++){
      const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
      if(solid.some(o=>o!==ignore&&inside(x,z,o,r)))return false;
    }
    return true;
  }
  function move(p,dx,dz,solid,terrain){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.16));
    let moved=false;
    for(let i=0;i<steps;i++){
      if(dx&&clearAt(p.x+dx/steps,p.z,solid)&&heightStep(terrain,p,p.x+dx/steps,p.z)){p.x+=dx/steps;moved=true;}
      if(dz&&clearAt(p.x,p.z+dz/steps,solid)&&heightStep(terrain,p,p.x,p.z+dz/steps)){p.z+=dz/steps;moved=true;}
    }
    return moved;
  }
  function moveActor(round,p,input,dt,solid,time=round.time){
    const magnitude=Math.max(1,Math.hypot(input.move,input.strafe));
    let speed=!p.id?(p.carry!==null?3.7:hunterSpeed(p.killer)):
      p.status==="down"?.88:p.boostUntil>time?config.survivorSpeed*config.injuryBoost:input.walk?config.walkSpeed:config.survivorSpeed;
    if(p.id&&p.status==='up'&&p.perk.sprintUntil>time)speed=(input.walk?config.walkSpeed:config.survivorSpeed)*2.5;
    if(p.id&&p.webbed)speed=input.brush&&mobile(p)?config.mother.brushSpeed:speed*config.mother.webSpeed;
    if(p.mother?.charge>0)speed=config.mother.prepareSpeed;
    if(!p.id&&p.wipeUntil>time)speed=config.survivorSpeed*config.wipeSpeedFactor;
    else if(!p.id&&p.pulseCharge>0)speed=hunterSpeed(p.killer)*config.pulseWindupSpeed;
    else if(!p.id&&p.abilitySlowUntil>time)speed=hunterSpeed(p.killer)*config.abilitySlowFactor;
    else if(!p.id&&p.cooldown>0&&!p.mother?.charge)speed*=.77;
    const dx=(Math.sin(input.yaw)*input.move+Math.cos(input.yaw)*input.strafe)/magnitude;
    const dz=(Math.cos(input.yaw)*input.move-Math.sin(input.yaw)*input.strafe)/magnitude;
    return move(p,dx*speed*dt,dz*speed*dt,solid,round.terrain);
  }
  function predictPosition(round,p,input,dt){
    if(dt<=0||p.perkTravel||p.mother?.flight||p.mother?.perch||input.use||p.stun>0||p.vault||p.fall>0||p.attackMode||!["up","down"].includes(p.status))return p;
    const projected={x:p.x,z:p.z,id:p.id,killer:p.killer,carry:p.carry,status:p.status,level:p.level,elevation:p.elevation,
      perk:p.perk,webbed:p.webbed,mother:p.mother,boostUntil:p.boostUntil,wipeUntil:p.wipeUntil,abilitySlowUntil:p.abilitySlowUntil,pulseCharge:p.pulseCharge,cooldown:p.cooldown};
    moveActor(round,projected,input,dt,obstacles(round,floorLevel(p)),round.time+dt);
    return projected;
  }
  function heightStep(terrain,p,x,z){
    if(terrain.house){
      const stair=terrain.house.stairs.find(s=>Math.abs(x-s.x)<=s.half&&z>=s.top&&z<=s.bottom);
      if(!stair)return true;
      const height=terrain.house.lift*(stair.bottom-z)/(stair.bottom-stair.top);
      return Math.abs(height-floorY(terrain,p))<.70;
    }
    return Math.abs(surface(terrain,x,z)-surface(terrain,p.x,p.z))<.70;
  }
  function nearest(p,list,range,filter=()=>true){
    let best=null,limit=range;
    list.forEach((value,i)=>{
      const distance=dist(p,value);
      if(distance<limit&&filter(value,i)){best={value,i};limit=distance;}
    });
    return best;
  }
  function landing(p,entry,across=true){
    const xAxis=entry.axis==="x", delta=xAxis?p.x-entry.x:p.z-entry.z;
    const sign=(delta>=0?1:-1)*(across?-1:1);
    const offset=(xAxis?entry.w:entry.d)/2+.78;
    return {x:entry.x+(xAxis?sign*offset:0),z:entry.z+(xAxis?0:sign*offset)};
  }
  function context(round,p,solid=obstacles(round,floorLevel(p))){
    const {posts,pallets,relays,gates,windows}=round.terrain;
    if(!mobile(p)||p.stun>0||p.vault||p.perkTravel||p.mother?.perch||p.mother?.flight||p.mother?.charge>0||p.wipeUntil>round.time||p.pulseCharge>0||p.fall>0)return null;
    const at=(items,range,filter=()=>true)=>nearest(p,items,range,(e,i)=>filter(e,i)&&sameLevel(p,e)&&line(p,e,solid,e));
    const action=(item,type,label,hold=0)=>item&&({i:item.i,type,label,hold});
    if(p.id===0){
      if(p.carry!==null)return action(at(posts,2.2,(_,i)=>!round.players.some(a=>a.status==="held"&&a.post===i)),"hold","Запереть пленника",.45);
      const target=at(round.players,1.85,a=>a.status==="down");
      if(target)return action(target,"carry","Поднять",.45);
      const barrier=at(pallets,1.95,(_,i)=>round.pallets[i]==="fallen");
      if(barrier)return action(barrier,"break","Разбить заслон",1.45);
      const relay=at(relays,1.95,(_,i)=>!round.powered&&!round.relays[i].online&&!relayBlocked(round,i)&&round.relays[i].progress>.02&&!round.relays[i].regressing);
      if(relay)return action(relay,"damage","Повредить реле",1.25);
    }else{
      const ally=at(round.players,1.75,a=>a.id!==p.id&&(a.status==="held"||a.status==="down"));
      if(ally)return ally.value.status==="held"?action(ally,"rescue","Освободить",1.4):action(ally,"heal","Поднять напарника",config.healTime);
      const pallet=at(pallets,1.76,(_,i)=>round.pallets[i]==="ready");
      if(pallet)return action(pallet,"drop","Сбросить заслон");
      if(round.powered){
        const gate=at(gates,2.45);
        if(gate)return round.gates[gate.i].open?action(gate,"exit","Покинуть станцию"):action(gate,"gate","Открыть шлюз",config.gateTime);
      }else{
        const relay=at(relays,1.95,(_,i)=>!round.relays[i].online&&!relayBlocked(round,i));
        if(relay)return action(relay,"repair","Настроить реле",config.repairTime);
      }
      const injured=at(round.players,1.7,a=>a.id>0&&a.id!==p.id&&mobile(a)&&a.hp===1);
      if(injured)return action(injured,"heal","Перевязать напарника",config.healTime);
    }
    const canLand=e=>{const target=landing(p,e);return clearAt(target.x,target.z,solid);};
    const window=at(windows,1.68,(e,i)=>canLand(e)&&(!p.id||windowLockUntil(round,i)<=round.time));
    if(window)return action(window,"window","Перелезть через окно");
    const fallen=p.id?at(pallets,1.68,(e,i)=>round.pallets[i]==="fallen"&&canLand(e)):null;
    return action(fallen,"pallet","Перепрыгнуть заслон");
  }
  function down(round,p){
    Object.assign(p,{status:"down",hp:0,bleed:config.bleedTime,aid:0,action:"",amount:0,vault:null});
    event(round,"down",{a:p.id});
  }
  function free(round,p){
    Object.assign(p,{status:"up",hp:1,detention:0,post:null,aid:0,invulnerable:4.5});
    event(round,"rescue",{a:p.id});
  }
  function out(round,p){
    Object.assign(p,{status:"out",post:null,aid:0,action:"",amount:0});
    event(round,"out",{a:p.id});
  }
  function attackShape(kind){
    return kind==="lunge"
      ?{width:config.strikeWidth,reach:config.strikeReach,duration:config.lungeTime,speed:config.lungeSpeed}
      :{width:config.pulseWidth,reach:.10,duration:kind==="pulse2"?config.followupDistance/config.pulseSpeed:config.pulseDuration,speed:config.pulseSpeed};
  }
  function finishAttack(round,hunter,contact,cancel=false){
    const type=hunter.attackMode;
    if(!type)return;
    const recovery=contact?config.wipeTime:type==="lunge"?config.strikeCooldown:.32;
    if(contact)hunter.wipeUntil=round.time+recovery;
    hunter.recovery={type:contact?"wipe":type,ended:round.time,duration:recovery};
    hunter.cooldown=recovery;
    if(type==="pulse"&&!contact&&!cancel)hunter.followupUntil=round.time+config.followupWindow;
    if(type==="pulse2"||type==="pulse"&&(contact||cancel)){
      hunter.followupUntil=0;hunter.pulseReady=round.time+config.pulseCooldown;
      hunter.abilitySlowUntil=round.time+config.abilitySlowTime;
    }
    if(!contact&&type==="lunge")event(round,"miss");
    hunter.attackTime=0;hunter.attackMode="";
  }
  function aimLunge(round,hunter,solid){
    const base=hunter.cameraYaw,shape=attackShape("lunge");
    const range=shape.speed*shape.duration+shape.reach+shape.width+config.bodyRadius;
    let adjustment=0,score=Infinity;
    for(const actor of round.players.slice(1)){
      if(!mobile(actor)||immune(round,actor))continue;
      const distance=dist(hunter,actor);
      if(distance>.999*range||distance<.28)continue;
      const delta=Math.atan2(actor.x-hunter.x,actor.z-hunter.z)-base;
      const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
      if(Math.abs(angle)>config.aimCone||!sameHeight(round,hunter,actor)||blockedAttack(hunter,actor,solid))continue;
      const candidateScore=Math.abs(angle)+distance*.035;
      if(candidateScore<score){
        adjustment=clamp(angle,-config.aimLimit,config.aimLimit);
        score=candidateScore;
      }
    }
    return base+adjustment;
  }
  function startAttack(round,hunter,type,solid){
    hunter.attackMode=type;hunter.attackYaw=type==="lunge"?aimLunge(round,hunter,solid):hunter.cameraYaw;
    hunter.attackTime=attackShape(type).duration;
    hunter.attackVictims=[];hunter.recovery=null;hunter.pulseCharge=0;hunter.chargeMode="";
    if(type==="pulse2")hunter.followupUntil=0;
    if(type!=="lunge"){
      for(const actor of round.players.slice(1)){
        if(mobile(actor)&&close(hunter,actor,config.pulseRange)&&actor.noise>0)actor.reveal=3.5;
      }
    }
    event(round,type,{x:hunter.x,z:hunter.z,yaw:hunter.attackYaw});
  }
  function segmentEntry(a,b,wall,padding=0){
    let enter=0,leave=1;
    const axes=[[a.x-wall.x,b.x-a.x,wall.w/2+padding],[a.z-wall.z,b.z-a.z,wall.d/2+padding]];
    for(const [offset,delta,half] of axes){
      if(Math.abs(delta)<1e-8){if(Math.abs(offset)>half)return null;}
      else{
        const near=(-half-offset)/delta,far=(half-offset)/delta;
        enter=Math.max(enter,Math.min(near,far));leave=Math.min(leave,Math.max(near,far));
      }
    }
    return enter<=leave?enter:null;
  }
  function blockedAttack(a,b,solid){return solid.some(wall=>segmentEntry(a,b,wall)!==null);}
  function injure(round,victim,mode){
    if(has(victim,'proximity'))victim.perk.fearUntil=round.time+20;
    round.killerRevealed=true;
    victim.webClear=0;victim.webBrushing=false;
    victim.hp--;victim.noise=1.5;victim.hitUntil=round.time+.23;
    event(round,"hit",{a:victim.id,x:victim.x,z:victim.z,y:floorY(round.terrain,victim),mode});
    if(!victim.hp){
      down(round,victim);
      for(const relay of round.relays)if(relay.blockedUntil)relay.blockedUntil=0;
    }
    else{victim.boostUntil=round.time+config.injuryTime;victim.invulnerable=.97;}
  }
  function dashObstacle(round,hunter,origin,target,solid){
    let contact=null,entry=Infinity;
    for(const wall of solid){
      const hit=segmentEntry(origin,target,wall,.32);
      if(hit!==null&&hit<entry){contact=wall;entry=hit;}
    }
    const {pallets,windows}=round.terrain,window=windows.indexOf(contact),board=pallets.indexOf(contact);
    if(window>=0){
      const end=landing(origin,contact);
      if(clearAt(end.x,end.z,solid)&&heightStep(round.terrain,origin,end.x,end.z)){
        hunter.vault={x:origin.x,z:origin.z,tx:end.x,tz:end.z,time:0,duration:.33,window,epoch:null,dash:true};
        event(round,"dashWindow",{x:contact.x,z:contact.z,i:window});
      }
    }
    if(board>=0&&round.pallets[board]==="fallen"){
      round.pallets[board]="broken";
      event(round,"break",{i:board,x:contact.x,z:contact.z,dash:true});
    }
    // A window or pallet consumes the full ability. An ordinary wall can still leave the second dash available.
    return window>=0||board>=0;
  }
  function sameHeight(round,a,b){
    const terrain=round.terrain;
    return Math.abs(floorY(terrain,a)-floorY(terrain,b))<1.10;
  }
  function hitAvailable(round,origin,victim,solid,dx,dz,reach,width){
    if(!sameHeight(round,origin,victim))return false;
    const x=victim.x-origin.x,z=victim.z-origin.z;
    const forward=x*dx+z*dz,side=x*dz-z*dx;
    const nearest=clamp(forward,0,reach);
    const distance=Math.hypot(side,forward-nearest);
    if(forward<-.15||distance>width+config.bodyRadius)return false;
    if(!blockedAttack(origin,victim,solid))return true;
    // A visible edge of the body can intersect the capsule even if its center is covered.
    const rx=dx*nearest-x,rz=dz*nearest-z,scale=Math.min(.31,distance)/Math.max(.00001,distance);
    const edge={x:victim.x+rx*scale,z:victim.z+rz*scale};
    return !blockedAttack(origin,edge,solid);
  }
  function advanceAttack(round,hunter,dt,solid){
    const mode=hunter.attackMode,shape=attackShape(mode),strike=mode==="lunge";
    const distance=Math.min(dt,hunter.attackTime)*shape.speed;
    const previous=hunter.attackYaw,next=strike?aimLunge(round,hunter,solid):previous;
    const turn=Math.atan2(Math.sin(next-previous),Math.cos(next-previous));
    const segments=Math.max(1,Math.ceil(distance/.075),Math.ceil(Math.abs(turn)/.11));
    const step=distance/segments;
    for(let i=0;i<segments;i++){
      const yaw=previous+turn*(i+1)/segments,dx=Math.sin(yaw),dz=Math.cos(yaw);
      hunter.attackYaw=yaw;hunter.yaw=yaw;
      const origin={x:hunter.x,z:hunter.z,level:hunter.level,elevation:hunter.elevation},x=origin.x+dx*step,z=origin.z+dz*step;
      const free=clearAt(x,z,solid)&&heightStep(round.terrain,origin,x,z);
      if(!free&&!strike){finishAttack(round,hunter,false,dashObstacle(round,hunter,origin,{x,z},solid));return;}
      if(free){hunter.x=x;hunter.z=z;hunter.moved=true;updateElevation(round,hunter,0);if(hunter.fall>0){finishAttack(round,hunter,false,true);return;}}
      let target=null,nearest=Infinity;
      for(const victim of round.players.slice(1)){
        if(!mobile(victim)||immune(round,victim)||hunter.attackVictims.includes(victim.id))continue;
        if(!hitAvailable(round,origin,victim,solid,dx,dz,shape.reach+(free?step:0),shape.width))continue;
        const distance=dist(origin,victim);
        if(distance<nearest){nearest=distance;target=victim;}
      }
      if(target){hunter.attackVictims.push(target.id);injure(round,target,mode);finishAttack(round,hunter,true);return;}
      if(!free){finishAttack(round,hunter,false);return;}
    }
    hunter.attackTime-=dt;
    if(hunter.attackTime<1e-8)finishAttack(round,hunter,false);
  }
  function fireRocket(round,hunter,mode){
    const pitch=hunter.cameraPitch??0;
    const {dx,dy,dz}=shotVec(hunter.cameraYaw,pitch);
    const y=floorY(round.terrain,hunter)+1.55,breach=mode==="breach";
    if(breach)hunter.breachAmmo--;
    hunter.rocketReady=round.time+config.rocketCooldown;
    hunter.abilitySlowUntil=round.time+config.abilitySlowTime;
    hunter.pulseCharge=0;hunter.chargeMode="";
    hunter.recovery={type:breach?"breachShot":"rocketShot",ended:round.time,duration:.32};
    round.rockets.push({id:round.sequence+1,x:hunter.x,y,z:hunter.z,dx,dy,dz,breach,life:3});
    event(round,"rocket",{x:hunter.x,y,z:hunter.z,breach});
  }
  function shotVec(yaw,pitch){return {dx:Math.sin(yaw)*Math.cos(pitch),dy:Math.sin(pitch),dz:Math.cos(yaw)*Math.cos(pitch)};}
  function zRange(a,b,low,high,t){
    const delta=b-a;
    if(Math.abs(delta)<1e-8)return a>=low&&a<=high?t:null;
    const first=(low-a)/delta,last=(high-a)/delta;
    const enter=Math.max(t,Math.min(first,last));
    return enter<=Math.min(1,Math.max(first,last))?enter:null;
  }
  function shotContact(round,a,b,survivors){
    let contact=Infinity,wallHit=null,victimHit=null,kind="";
    const terrain=round.terrain,{windows,pallets}=terrain;
    const solid=wallFragments(round).draw.concat(windows,pallets.filter((_,i)=>round.pallets[i]==="fallen"));
    const at=(t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    if(terrain.house&&Math.abs(b.y-a.y)>.00001){
      const house=terrain.house,t=(house.lift-a.y)/(b.y-a.y),p=at(t);
      if(t>=0&&t<=1&&p.x>=house.x0&&p.x<=house.x1&&p.z>=house.z0&&p.z<=house.z1&&
        !deckOpenings(round).some(o=>inside(p.x,p.z,o))){contact=t;kind="floor";}
    }
    for(const wall of solid){
      const first=segmentEntry(a,b,wall,.08);
      if(first===null||first>=contact)continue;
      const base=wall.y??(terrain.house?floorLevel(wall)*terrain.house.lift:surface(terrain,wall.x,wall.z));
      const sill=windows.includes(wall),bands=sill?[[0,1.08],[2.53,2.98]]:[[0,wall.h??.62]];
      for(const [lo,hi] of bands){
        const t=zRange(a.y,b.y,base+lo-.025,base+hi+.025,first);
        if(t===null||t>=contact)continue;
        const p=at(t);if(!inside(p.x,p.z,wall,.08001))continue;
        contact=t;wallHit=wall;kind="wall";
      }
    }
    if(survivors)for(const victim of round.players.slice(1)){
      if(!mobile(victim)||immune(round,victim))continue;
      const dx=b.x-a.x,dz=b.z-a.z,ax=a.x-victim.x,az=a.z-victim.z,r=config.bodyRadius+.10;
      const magnitude=dx*dx+dz*dz,projection=ax*dx+az*dz;
      const discriminant=projection*projection-magnitude*(ax*ax+az*az-r*r);
      if(discriminant<0||magnitude<1e-8)continue;
      const t=Math.max(0,(-projection-Math.sqrt(discriminant))/magnitude);
      if(t>1||t>=contact||Math.hypot(ax+t*dx,az+t*dz)>r+.00001)continue;
      const relative=at(t).y-floorY(terrain,victim)-skillLift(victim);
      if(relative<.18||relative>1.91)continue;
      contact=t;victimHit=victim;kind="victim";
    }
    return contact===Infinity?null:{...at(contact),kind,wall:wallHit,victim:victimHit};
  }

  function motherWalls(round){
    const terrain=round.terrain;
    return wallFragments(round).draw.concat(terrain.windows,
      terrain.pallets.filter((_,i)=>round.pallets[i]==="fallen"));
  }
  function wallBottom(terrain,w){
    return w.y??(["loftRail","stairRail"].includes(w.kind)?surface(terrain,w.x,w.z):0);
  }
  function motherContact(round,a,b,walls,padding=0){
    let best=null,depth=Infinity;
    for(const wall of walls){
      const entry=segmentEntry(a,b,wall,padding);
      if(entry===null||entry>depth)continue;
      const base=wallBottom(round.terrain,wall),window=round.terrain.windows.includes(wall);
      const bands=window?[[0,1.08],[2.53,2.98]]:[[0,wall.h??.60]];
      for(const [lo,hi] of bands){
        const t=zRange(a.y,b.y,base+lo,base+hi,entry);
        if(t===null||t>=depth)continue;
        const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
        if(!inside(x,z,wall,padding+.00002))continue;
        depth=t;best={x,y:a.y+(b.y-a.y)*t,z,wall,t,base};
      }
    }
    const {house,saloon}=round.terrain;
    if(saloon&&Math.abs(a.y-b.y)>1e-7){
      const t=(saloon.lift-a.y)/(b.y-a.y),x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
      if(t>0&&t<Math.min(1,depth)&&Math.abs(x-saloon.x)<saloon.w/2&&z>=saloon.north&&z<=saloon.loftEnd)
        return {x,y:saloon.lift,z,wall:null,t,base:saloon.lift};
    }
    if(house&&Math.abs(a.y-b.y)>1e-7){
      const t=(house.lift-a.y)/(b.y-a.y),x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
      if(t>0&&t<Math.min(1,depth)&&x>=house.x0&&x<=house.x1&&z>=house.z0&&z<=house.z1&&
        !deckOpenings(round).some(o=>inside(x,z,o,-padding)))return {x,y:house.lift,z,wall:null,t,base:house.lift};
    }
    return best;
  }
  function motherPath(round,start,end,arc,walls){
    let a={...start,y:start.y+.41};
    for(let i=1;i<=9;i++){
      const t=i/9,b={x:start.x+(end.x-start.x)*t,z:start.z+(end.z-start.z)*t,
        y:start.y+(end.y-start.y)*t+.41+Math.sin(Math.PI*t)*arc};
      if(motherContact(round,a,b,walls,.23))return false;
      a=b;
    }
    return true;
  }
  function motherGround(round,x,z,ceiling){
    const {terrain}=round,house=terrain.house;
    let level=0,y=surface(terrain,x,z);
    if(house&&ceiling>=house.lift+.30&&x>house.x0+.36&&x<house.x1-.36&&z>house.z0+.36&&z<house.z1-.36&&
      !deckOpenings(round).some(o=>inside(x,z,o,.23))){level=1;y=house.lift;}
    return y<ceiling+.12&&clearAt(x,z,obstacles(round,level),.36)?{x,y,z,level}:null;
  }
  function motherTarget(round,p,yaw,pitch){
    if(!p.mother||p.mother.flight||p.carry!==null)return null;
    const cfg=config.mother,walls=motherWalls(round),perch=p.mother.perch;
    const start={x:p.x,y:floorY(round.terrain,p),z:p.z};
    const aim={...start,y:start.y+cfg.eye},vec=shotVec(yaw,pitch);
    if(!perch){
      const ray={x:aim.x+vec.dx*cfg.wallRange,y:aim.y+vec.dy*cfg.wallRange,z:aim.z+vec.dz*cfg.wallRange};
      const hit=motherContact(round,aim,ray,walls);
      if(!hit?.wall||!["wall","boundary","lintel"].includes(hit.wall.kind))return null;
      const {wall,x,z,y,base}=hit;
      const edgeX=Math.abs(Math.abs(x-wall.x)-wall.w/2),edgeZ=Math.abs(Math.abs(z-wall.z)-wall.d/2);
      if(Math.min(edgeX,edgeZ)>.04)return null;
      const nx=edgeX<edgeZ?Math.sign(x-wall.x):0,nz=nx?0:Math.sign(z-wall.z);
      const end={x:x+nx*.56,z:z+nz*.56,y:clamp(y-.46,base+.14,base+wall.h-.10),
        level:wall.level??p.level,nx,nz,hitY:y,hitX:x,hitZ:z,mode:"climb"};
      return motherPath(round,start,end,.08,walls)?end:null;
    }
    const sx=Math.sin(yaw),sz=Math.cos(yaw),lookDown=Math.max(.001,-Math.tan(pitch));
    const maxDistance=Math.min(cfg.dropRange,Math.max(.22,(aim.y+.02)/lookDown));
    const minDistance=.22;
    let range=maxDistance;
    // Intersect the aim ray with the floor at the sampled side of any deck edge.
    for(let d=minDistance;d<=maxDistance;d+=.32){
      const place=motherGround(round,aim.x+sx*d,aim.z+sz*d,start.y);
      if(place&&aim.y-d*lookDown<=place.y+.12){
        const exact=(aim.y-place.y)/lookDown;
        const ground=exact>=minDistance&&exact<=maxDistance&&motherGround(round,aim.x+sx*exact,aim.z+sz*exact,start.y);
        range=ground&&ground.y===place.y?exact:d;break;
      }
    }
    for(let offset=0;offset<=range;offset+=.44){
      const d=Math.max(minDistance,range-offset),end=motherGround(round,start.x+sx*d,start.z+sz*d,start.y);
      if(end&&motherPath(round,start,end,.52,walls))return {...end,mode:"drop"};
    }
    if(sx*perch.nx+sz*perch.nz<=0)return null;
    const end=motherGround(round,start.x+perch.nx*.82,start.z+perch.nz*.82,start.y);
    return end&&motherPath(round,start,end,.52,walls)?{...end,mode:"drop"}:null;
  }
  function advanceMother(round,p,dt){
    const m=p.mother,f=m.flight;
    f.elapsed=Math.min(f.duration,f.elapsed+dt);
    const t=f.elapsed/f.duration;
    p.x=f.start.x+(f.end.x-f.start.x)*t;
    p.z=f.start.z+(f.end.z-f.start.z)*t;
    m.height=f.start.y+(f.end.y-f.start.y)*t+Math.sin(Math.PI*t)*f.arc;
    p.moved=true;
    if(t<1)return;
    m.flight=null;p.level=f.end.level;p.stair=null;p.fall=0;
    if(f.end.mode==="climb"){m.perch=f.end;m.height=f.end.y;return;}
    m.perch=null;m.height=null;p.elevation=f.end.y;
    event(round,"motherImpact",{x:p.x,y:f.end.y,z:p.z,radius:config.mother.radius});
    const solid=obstacles(round,p.level);
    for(const victim of round.players.slice(1)){
      if(!mobile(victim)||immune(round,victim)||!sameHeight(round,p,victim)||dist(p,victim)>config.mother.radius||
        !line(p,victim,solid,null,.03))continue;
      injure(round,victim,"motherDrop");victim.webbed=true;victim.webClear=0;victim.webBrushing=false;
    }
  }
  function prepareMother(round,p,input,dt,confirm,released){
    const m=p.mother,cfg=config.mother;
    if(m.flight){advanceMother(round,p,dt);return true;}
    const able=input.aim&&!released&&p.carry===null&&!p.vault&&!p.attackMode&&p.wipeUntil<=round.time&&!p.stun;
    if(!able){m.charge=0;p.chargeMode="";return Boolean(m.perch);}
    const mode=m.perch?"drop":"climb",needed=m.perch?cfg.dropPrepare:cfg.wallPrepare;
    p.chargeMode=mode;m.charge=Math.min(needed,m.charge+dt);
    if(m.charge+1e-8>=needed&&(confirm||p.bot)){
      const end=motherTarget(round,p,input.yaw,input.pitch);
      if(end){
        const start={x:p.x,y:floorY(round.terrain,p),z:p.z};
        m.flight={start,end,duration:mode==="climb"?cfg.wallFlight:cfg.dropFlight,elapsed:0,arc:mode==="climb"?.08:.52};
        m.height=start.y;m.charge=0;m.perch=null;p.chargeMode="";p.action="";p.amount=0;
        event(round,mode==="climb"?"motherClimb":"motherDrop",{x:p.x,y:start.y,z:p.z});
        advanceMother(round,p,dt);return true;
      }
    }
    return Boolean(m.perch);
  }
  function updateWeb(round,p,input,dt,interrupted=false){
    p.webBrushing=false;
    if(!p.webbed)return;
    if(interrupted||!mobile(p)){p.webClear=0;return;}
    if(!input.brush)return;
    p.webBrushing=true;
    p.webClear+=dt;
    if(p.webClear+1e-8>=config.mother.webTime){
      p.webbed=false;p.webClear=0;
      event(round,"webClear",{a:p.id,x:p.x,z:p.z});
    }
  }
  function breachPreview(round,hunter,yaw,pitch){
    const vec=shotVec(yaw,pitch),a={x:hunter.x,y:floorY(round.terrain,hunter)+1.55,z:hunter.z};
    const b={x:a.x+vec.dx*125,y:a.y+vec.dy*125,z:a.z+vec.dz*125};
    const hit=shotContact(round,a,b,false);
    if(!hit)return null;
    const cut=hit.kind==="floor"?floorCut(round,hit.x,hit.z):hit.wall.kind==="wall"?wallCut(round,hit.x,hit.z,hit.wall):null;
    return {hit,cut,protectedRelay:hit.kind==='floor'&&!cut};
  }
  function advanceRockets(round,dt){
    const active=[];
    for(const rocket of round.rockets){
      const distance=config.rocketSpeed*Math.min(dt,rocket.life);
      const b={x:rocket.x+rocket.dx*distance,y:rocket.y+rocket.dy*distance,z:rocket.z+rocket.dz*distance};
      const hit=shotContact(round,rocket,b,true);
      if(hit||b.x<.6||b.x>width-.6||b.z<.6||b.z>depth-.6||b.y<=.03||b.y>20){
        const {x,y,z}=hit??b;
        if(hit?.kind==="victim")injure(round,hit.victim,rocket.breach?"breachRocket":"rocket");
        else if(hit&&rocket.breach){
          const cut=hit.kind==="floor"?floorCut(round,x,z):hit.wall.kind==="wall"?wallCut(round,x,z,hit.wall):null;
          if(cut?.type==="floor"){round.floorHoles.push(cut);event(round,"breach",{x,y,z,floor:true});}
          if(cut?.type==="wall"){round.breaches.push({wall:cut.wall,from:cut.from,to:cut.to});event(round,"breach",{x,y,z,wall:cut.wall});}
        }
        event(round,"rocketImpact",{x,y,z,breach:rocket.breach});continue;
      }
      Object.assign(rocket,b);rocket.life-=dt;
      if(rocket.life>0)active.push(rocket);
    }
    round.rockets=active;
  }
  function struggle(round,p,hunter,dt,solid,pressed){
    if(hunter.carry!==p.id||!pressed)return;
    p.struggle=Math.min(config.struggleTime,p.struggle+dt);
    if(p.struggle<config.struggleTime-1e-8)return;
    const yaw=hunter.yaw;
    for(const offset of [Math.PI/2,-Math.PI/2,Math.PI,0]){
      const x=hunter.x+Math.sin(yaw+offset)*.98,z=hunter.z+Math.cos(yaw+offset)*.98;
      if(clearAt(x,z,solid)&&line(hunter,{x,z},solid)){p.x=x;p.z=z;break;}
    }
    hunter.carry=null;hunter.action="";hunter.amount=0;hunter.stun=Math.max(hunter.stun,1.8);
    p.status="up";p.hp=1;p.invulnerable=2.2;p.aid=0;p.struggle=0;p.boostUntil=0;
    event(round,"struggle",{a:p.id,x:p.x,z:p.z});
  }
  function power(round){
    round.powered=true;round.remaining=config.overtime;event(round,"power");
  }
  function interact(round,p,action,dt,solid,fresh,input){
    const {type,i}=action,target=round.players[i];
    const {relays,pallets,windows,posts}=round.terrain;
    if(type==="repair"){
      const relay=round.relays[i];
      relay.regressing=false;relay.progress=clamp(relay.progress+dt*(fearActive(round,p)?1.1:1)/config.repairTime,0,1);
      p.amount=relay.progress;p.noise=.4;
      if(relay.progress>=1&&!relay.online){
        relay.online=true;event(round,"repair",{i,a:p.id,x:relays[i].x,z:relays[i].z});
        if(round.relays.filter(r=>r.online).length>=config.repairGoal)power(round);
      }
      return;
    }
    if(type==="gate"){
      const gate=round.gates[i];gate.progress=clamp(gate.progress+dt/config.gateTime,0,1);
      p.amount=gate.progress;
      if(gate.progress>=1&&!gate.open){gate.open=true;event(round,"gate",{i});}
      return;
    }
    if(type==="heal"){
      target.aid=clamp(target.aid+dt*(has(p,'aid')?1.25:1)/config.healTime,0,1);p.amount=target.aid;
      if(target.aid>=1){target.aid=0;if(target.status==="down")free(round,target);else target.hp=2;event(round,"heal",{a:target.id});}
      return;
    }
    if(!action.hold&&!fresh)return;
    const rate=type==='break'||type==='damage'?tokenRate(p):1;
    p.amount=action.hold?clamp(p.amount+dt*rate/action.hold,0,1):1;
    if(p.amount<1)return;
    if(type==="drop"){
      const barrier=pallets[i],hunter=round.players[0];
      round.pallets[i]="fallen";event(round,"pallet",{i,a:p.id,x:barrier.x,z:barrier.z});p.noise=2;
      if(sameLevel(hunter,p)&&sameHeight(round,hunter,p)&&!hunter.mother?.flight&&!hunter.mother?.perch&&close(hunter,barrier,2.15)&&line(p,hunter,solid)){
        hunter.stun=1.65;finishAttack(round,hunter,hunter.attackVictims.length>0);
        if(hunter.carry!==null){
          const captive=round.players[hunter.carry];
          hunter.carry=null;captive.x=hunter.x;captive.z=hunter.z;captive.level=hunter.level;captive.elevation=hunter.elevation;down(round,captive);
        }
      }
      const occupied=obstacles(round,floorLevel(p));
      for(const actor of round.players){
        if(actor.mother?.flight||actor.mother?.perch||!sameLevel(actor,p)||!inside(actor.x,actor.z,barrier,.34))continue;
        const side=landing(actor,barrier,false),other=landing(actor,barrier);
        const point=clearAt(side.x,side.z,occupied)?side:other;
        if(clearAt(point.x,point.z,occupied)){actor.x=point.x;actor.z=point.z;}
      }
    }
    if(type==="window"||type==="pallet"){
      const slot=(type==="window"?windows:pallets)[i],end=landing(p,slot);
      if(clearAt(end.x,end.z,solid)){
        const fast=p.id>0&&!input.walk&&Math.hypot(input.move,input.strafe)>.1;
        p.vault={x:p.x,z:p.z,tx:end.x,tz:end.z,time:0,duration:p.id?(fast?.61:1.15)/(fearActive(round,p)?1.1:1):1.05/tokenRate(p),
          window:type==="window"?i:null,epoch:p.id===round.chaseTarget?round.chaseEpoch:null};
        if(fast){p.noise=1.1;event(round,type==="window"?"fastWindow":"fastPallet",{i,a:p.id,x:slot.x,z:slot.z});}
      }
    }
    if(type==="break"){round.pallets[i]="broken";event(round,"break",{i});}
    if(type==="damage"){
      const relay=round.relays[i];relay.progress=Math.max(0,relay.progress-.08);relay.regressing=true;
      event(round,"damage",{i});
    }
    if(type==="carry"){if(p.followupUntil){p.followupUntil=0;p.pulseReady=round.time+config.pulseCooldown;p.abilitySlowUntil=round.time+config.abilitySlowTime;}p.carry=i;target.status="carried";target.struggle=0;target.action="";target.amount=0;event(round,"carry",{a:i});}
    if(type==="hold"&&p.carry!==null){
      const captive=round.players[p.carry];p.carry=null;
      captive.x=posts[i].x;captive.z=posts[i].z;captive.level=floorLevel(posts[i]);captive.elevation=captive.level*(round.terrain.house?.lift??0);captive.stages++;captive.struggle=0;
      if(p.killer==="prototype"){p.breachAmmo++;event(round,"breachAmmo",{a:p.id});}
      if(has(p,'tokens'))p.perk.tokens++;
      event(round,"isolate",{i,a:captive.id,x:posts[i].x,z:posts[i].z});
      if(captive.stages>=2)out(round,captive);
      else{
        captive.status="held";captive.post=i;captive.detention=config.detentionTime;
        event(round,"hold",{a:captive.id});
      }
    }
    if(type==="rescue")free(round,target);
    if(type==="exit"){p.status="escaped";event(round,"exit",{a:p.id});}
    p.action="";p.amount=0;
  }
  // Path searches share a compact grid for the current pallet layout.
  const navigationCache=new WeakMap();
  const neighbours=[[1,0],[-1,0],[0,1],[0,-1]];
  function navigationEdges(solid){
    const existing=navigationCache.get(solid);
    if(existing)return existing;
    const floor=new Uint8Array(width*depth),edges=new Uint8Array(floor.length);
    for(let z=1;z<depth-1;z++)for(let x=1;x<width-1;x++){
      floor[z*width+x]=Number(clearAt(x+.5,z+.5,solid,.41));
    }
    for(let z=1;z<depth-1;z++)for(let x=1;x<width-1;x++){
      const index=z*width+x;
      for(let dir=0;dir<neighbours.length;dir++){
        const [dx,dz]=neighbours[dir],next=index+dz*width+dx;
        if(floor[next]&&clearAt(x+.5+dx*.5,z+.5+dz*.5,solid,.37))edges[index]|=1<<dir;
      }
    }
    navigationCache.set(solid,edges);
    return edges;
  }
  function navigate(from,to,solid,allowed=null){
    const edges=navigationEdges(solid);
    const count=width*depth,queue=new Int16Array(count),previous=new Int16Array(count);
    const start=Math.floor(from.z)*width+Math.floor(from.x);
    previous.fill(-1);previous[start]=start;queue[0]=start;
    let read=0,end=1,best=start,bestDistance=Infinity;
    while(read<end){
      const current=queue[read++],x=current%width,z=Math.floor(current/width);
      const d=Math.hypot(x+.5-to.x,z+.5-to.z);
      if(d<bestDistance){bestDistance=d;best=current;}
      if(d<.8)break;
      for(let dir=0;dir<neighbours.length;dir++){
        if(!(edges[current]&(1<<dir)))continue;
        const [dx,dz]=neighbours[dir],next=current+dx+dz*width;
        if(previous[next]>=0||allowed&&!allowed(next%width+.5,Math.floor(next/width)+.5))continue;
        previous[next]=current;queue[end++]=next;
      }
    }
    const path=[];
    for(let j=best;j!==start;j=previous[j])path.push({x:j%width+.5,z:Math.floor(j/width)+.5});
    return path.reverse();
  }

  function botDanger(round,p,hunter,solid){
    const visible=sameHeight(round,p,hunter)&&line(p,hunter,solid);
    const distance=dist(p,hunter),angle=hunter.cameraYaw??hunter.yaw;
    const facing=((p.x-hunter.x)*Math.sin(angle)+(p.z-hunter.z)*Math.cos(angle))/Math.max(.01,distance);
    if(hunter.carry!==null||hunter.stun>.35)return false;
    return round.chaseTarget===p.id||hunter.pursuing===p.id||
      sameHeight(round,p,hunter)&&distance<3.6||
      visible&&distance<(facing>.25&&round.chaseTarget===null?14:8.5);
  }
  function rescueTarget(round,p,hunter){
    let best=null,priority=Infinity;
    for(const captive of round.players.slice(1)){
      if(captive.status!=="held"&&captive.status!=="down")continue;
      const exposed=sameHeight(round,hunter,captive)&&line(hunter,captive,obstacles(round,floorLevel(captive)));
      const guard=sameHeight(round,hunter,captive)?dist(hunter,captive):18;
      const urgent=captive.status==="held"&&captive.detention<15;
      if(hunter.carry===null&&hunter.stun<.35&&guard<(urgent?4.8:exposed?11:6.5))continue;
      let assigned=null,score=Infinity;
      for(const helper of round.players.slice(1)){
        if(!helper.bot||!mobile(helper)||helper.id===round.chaseTarget)continue;
        if(!helper.id||helper.id===captive.id||botDanger(round,helper,hunter,obstacles(round,floorLevel(helper))))continue;
        const value=dist(helper,captive)+(sameLevel(helper,captive)?0:16)+(helper.hp===1?3:0)+
          (helper.action==="rescue"+captive.id||helper.action==="heal"+captive.id?-12:0);
        if(value<score){score=value;assigned=helper;}
      }
      const value=score+(captive.status==="held"?-10-captive.stages*3:4)+(urgent?-12:0);
      if(assigned===p&&value<priority){priority=value;best=captive;}
    }
    return best;
  }
  function escapeMargin(round,p,point){
    const h=round.terrain.house;
    if(!h)return Math.min(point.x,point.z,width-point.x,depth-point.z);
    const limits=p.level?[h.x0,h.x1,h.z0,h.z1]:[21,83,12,72];
    return Math.min(point.x-limits[0],limits[1]-point.x,point.z-limits[2],limits[3]-point.z);
  }
  function escapePlan(round,p,hunter,solid){
    const prior=p.escapePlan;
    if(prior&&prior.until>round.time&&dist(prior.hunter,hunter)<2.8&&dist(p,prior.point)>.63)return prior;
    let best=null,score=-Infinity;
    const distance=dist(p,hunter),base=Math.atan2(p.x-hunter.x,p.z-hunter.z);
    const evaluate=(point,exit=point,slot=null)=>{
      const margin=escapeMargin(round,p,exit),reach=dist(p,point);
      if(margin<.7||!clearAt(point.x,point.z,solid,.37)||!clearAt(exit.x,exit.z,solid,.37)
        ||!heightStep(round.terrain,p,point.x,point.z)||!heightStep(round.terrain,p,exit.x,exit.z))return;
      const direct=line(p,point,solid,null,.33);
      if(!direct&&(!slot||reach>8))return;
      const cover=Number(!line(hunter,exit,solid,null,.18));
      const travelRisk=direct&&distance>4&&distanceToRoute(hunter,p,point)<2.2?6:0;
      const edgeRisk=Math.max(0,3.8-margin)*(slot?1.4:3.2);
      const value=(dist(hunter,exit)-distance)*1.24+cover*3.1+Math.min(7,margin)*.65-reach*.29-travelRisk-edgeRisk+
        (slot?(slot.type==="drop"?3.7:5.4)+(dist(hunter,exit)>dist(hunter,point)+.75?2.6:0):0)-(!direct?3.4:0);
      if(value>score){score=value;best={point,slot,hunter:{x:hunter.x,z:hunter.z},until:round.time+.42};}
    };
    for(let i=0;i<16;i++){
      const angle=base+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/8;
      for(const length of [3.1,6.1])evaluate({x:p.x+Math.sin(angle)*length,z:p.z+Math.cos(angle)*length,level:p.level});
    }
    const add=(slot,i,type)=>{
      if(!sameLevel(p,slot)||dist(p,slot)>12||p.lastObstacle?.key===type+i&&p.lastObstacle.until>round.time)return;
      const approach=landing(p,slot,false),across=landing(p,slot);
      const slotPlan={slot,type,i};
      if(type==="drop"){
        const far=dist(hunter,across)>dist(hunter,approach)?across:approach;
        if(dist(hunter,slot)<14.5)evaluate(far,far,slotPlan);
      }else if(dist(hunter,across)>dist(hunter,approach)+.35||!line(hunter,across,solid,null,.18)){
        evaluate(approach,across,slotPlan);
      }
    };
    round.terrain.windows.forEach((s,i)=>{if(windowLockUntil(round,i)<=round.time)add(s,i,"window");});
    round.terrain.pallets.forEach((s,i)=>{
      const state=round.pallets[i];
      if(state!=="broken")add(s,i,state==="ready"?"drop":"pallet");
    });
    p.escapePlan=best;
    return best;
  }
  function distanceToRoute(from,a,b){
    const dx=b.x-a.x,dz=b.z-a.z;
    const t=clamp(((from.x-a.x)*dx+(from.z-a.z)*dz)/Math.max(.01,dx*dx+dz*dz),0,1);
    return Math.hypot(from.x-a.x-dx*t,from.z-a.z-dz*t);
  }
  function botObstacle(round,p,hunter,solid,plan,danger){
    if(!plan||p.heldUse||!danger)return null;
    const {type,i,slot}=plan;
    if(p.lastObstacle?.key===type+i&&p.lastObstacle.until>round.time)return null;
    if(type==="window"&&windowLockUntil(round,i)>round.time||
      type==="pallet"&&round.pallets[i]!=="fallen"||type==="drop"&&round.pallets[i]!=="ready")return null;
    if(dist(p,slot)>(type==="drop"?1.74:1.64)||!sameLevel(p,slot)||!line(p,slot,solid,slot))return null;
    const along=slot.axis,dp=p[along]-slot[along],dh=hunter[along]-slot[along];
    if(type==="drop"){
      if(dist(hunter,slot)>7.8||dp*dh>0&&dist(hunter,slot)>1.35)return null;
    }else{
      const end=landing(p,slot);
      if(!clearAt(end.x,end.z,solid)||dist(hunter,end)<dist(hunter,p)-.30)return null;
    }
    p.lastObstacle={key:type+i,until:round.time+2.6};p.escapePlan=null;
    return {type,i,hold:0};
  }
  function goal(round,p,solid){
    const {posts,relays,gates}=round.terrain;
    const hunter=round.players[0];
    if(!p.id){
      p.pursuing=null;
      if(p.carry!==null)return nearest(p,posts,100,(_,i)=>!round.players.some(a=>a.status==="held"&&a.post===i))?.value;
      const target=nearest(p,round.players,16,a=>a.id&&mobile(a)&&a.invulnerable<.35&&sameHeight(round,p,a)&&
        (line(p,a,solid)||(a.noise>0&&close(p,a,4.0))));
      const prone=nearest(p,round.players,9,a=>a.status==="down"&&sameHeight(round,p,a)&&(line(p,a,solid)||close(p,a,2.7)));
      if(prone&&(!target||dist(p,prone.value)<dist(p,target.value)*.85))return prone.value;
      if(target){
        p.pursuing=target.i;
        p.lastSeen={x:target.value.x,z:target.value.z};
        p.memoryTime=round.time+5.0;
        return target.value;
      }
      if(p.lastSeen&&p.memoryTime>round.time&&!close(p,p.lastSeen,1.1))return p.lastSeen;
      const patrol=round.powered?gates:relays;
      if(p.patrol===undefined||p.patrol>=patrol.length)p.patrol=0;
      if(close(p,patrol[p.patrol],2.1)||(!round.powered&&round.relays[p.patrol].online))p.patrol=(p.patrol+1)%patrol.length;
      return patrol[p.patrol];
    }
    const rescue=rescueTarget(round,p,hunter);
    if(rescue)return rescue;
    const targets=round.powered?gates:relays;
    let best=null,score=Infinity;
    targets.forEach((place,i)=>{
      if(!round.powered&&(round.relays[i].online||relayBlocked(round,i)))return;
      const benefit=round.powered?(round.gates[i].open?10:0):round.relays[i].progress*6;
      const workers=round.players.filter(a=>a.id!==p.id&&a.action==="repair"+i).length;
      const crowd=round.powered?0:workers*5;
      const hunterNear=sameLevel(hunter,place)&&sameHeight(round,hunter,place)?1:0;
      const cross=hunterNear&&dist(p,hunter)<23?Math.max(0,8-distanceToRoute(hunter,p,place))*2.4:0;
      const rejected=p.failedGoal?.place===place&&p.failedGoal.until>round.time?30:0;
      const value=crowd+(sameLevel(p,place)?0:12)+dist(p,place)+hunterNear*Math.max(0,15-dist(hunter,place))*3.1+cross+rejected-benefit+((i+p.id)%4)*1.25;
      if(value<score){score=value;best=place;}
    });
    return best;
  }
  function botInput(round,p,solid,dt){

    const input=neutral();input.yaw=p.yaw;p.botAction=null;
    if(!mobile(p))return input;
    const hunter=round.players[0], prompt=context(round,p,solid), distance=dist(p,hunter);
    const danger=p.id>0&&botDanger(round,p,hunter,solid);
    const allowExit=prompt?.type==="exit"&&!p.heldUse;
    if(p.id===0&&p.mother?.perch){
      const prey=nearest(p,round.players.slice(1),config.mother.dropRange+2,mobile)?.value;
      const perch=p.mother.perch,point=prey??{x:p.x+perch.nx*2,z:p.z+perch.nz*2};
      input.yaw=Math.atan2(point.x-p.x,point.z-p.z);
      input.pitch=Math.atan2(floorY(round.terrain,point)-floorY(round.terrain,p)-config.mother.eye,Math.max(.3,dist(p,point)));
      input.aim=Boolean(motherTarget(round,p,input.yaw,input.pitch));
      if(!input.aim){
        input.yaw=Math.atan2(perch.nx,perch.nz);input.pitch=-1.24;input.aim=true;
      }
      return input;
    }
    if(allowExit||prompt&&(!p.id&&["hold","carry","break"].includes(prompt.type)||
      p.id&&!danger&&(["gate","repair"].includes(prompt.type)||
        prompt.type==="heal"&&round.players[prompt.i]?.status==="up"||
        ["rescue","heal"].includes(prompt.type)&&rescueTarget(round,p,hunter)?.id===prompt.i))){
      input.use=true;return input;
    }
    let target=null,escape=null;
    if(danger){
      escape=escapePlan(round,p,hunter,solid);
      let use=botObstacle(round,p,hunter,solid,escape?.slot,true);
      if(!use){
        const barrier=nearest(p,round.terrain.pallets,1.74,(slot,i)=>sameLevel(p,slot)&&round.pallets[i]==="ready");
        if(barrier)use=botObstacle(round,p,hunter,solid,{type:"drop",i:barrier.i,slot:barrier.value},true);
      }
      if(use){
        p.botAction=use;input.use=true;input.move=1;
        const slot=(use.type==="window"?round.terrain.windows:round.terrain.pallets)[use.i];
        input.yaw=Math.atan2(slot.x-p.x,slot.z-p.z);return input;
      }
      target=escape?.point??null;
      if(!target){p.escapePlan=null;target={x:(p.x+52)/2,z:(p.z+42)/2,level:p.level};}
    }else{
      p.escapePlan=null;target=goal(round,p,solid);
      input.brush=p.id>0&&p.webbed;
    }
    if(!target)return input;
    const original=target;
    let changingFloor=false;
    if(round.terrain.house&&(!sameLevel(p,target)||p.stair!==null)){
      const stairs=round.terrain.house.stairs,upper=floorLevel(p)===1;
      const plan=s=>({x:s.x,z:upper?s.top-.79:s.bottom+.79});
      const current=p.stair!==null?stairs[p.stair]:nearest(p,stairs.map(s=>({...s,...plan(s)})),120)?.value;
      if(current){
        changingFloor=true;
        const entry=plan(current);
        target=p.stair!==null||dist(p,entry)<1.07?{x:current.x,z:upper?current.bottom+.85:current.top-.85}:entry;
      }
    }
    let waypoint=target;
    p.plan-=dt;
    const routeAvoid=p.id>0&&!danger&&sameHeight(round,p,hunter)&&hunter.carry===null&&distance<29&&dist(hunter,target)>5.5;
    const upper=Boolean(round.terrain.house&&p.level&&!changingFloor);
    const safePoint=(x,z)=>!upper||escapeMargin(round,p,{x,z})>.56&&!round.floorHoles.some(h=>inside(x,z,h,.28));
    const directSafe=!upper||safePoint(target.x,target.z)&&!round.floorHoles.some(h=>segmentEntry(p,target,h,.31)!==null);
    const risky=routeAvoid&&distanceToRoute(hunter,p,target)<5.4;
    if(!directSafe||risky||!line(p,target,solid,null,.34)){
      const key=Math.floor(target.x)+":"+Math.floor(target.z)+":"+floorLevel(p)+":"+Number(risky);
      if(!p.route||p.routeKey!==key||p.plan<=0){
        const allowed=(x,z)=>safePoint(x,z)&&(!risky||Math.hypot(x-hunter.x,z-hunter.z)>5||Math.hypot(x-p.x,z-p.z)<1.0);
        p.route=navigate(p,target,solid,allowed);p.routeKey=key;p.plan=.48+p.id*.048;
      }
      while(p.route.length&&close(p,p.route[0],.47))p.route.shift();
      waypoint=p.route[0]??null;
      for(let i=Math.min(3,p.route.length-1);i>0;i--){
        const node=p.route[i];
        if((!risky||distanceToRoute(hunter,p,node)>4.8)&&line(p,node,solid,null,.38)){waypoint=node;break;}
      }
      if(!waypoint&&directSafe&&!risky&&line(p,target,solid,null,.23))waypoint=target;
    }else p.route=null;
    if(!waypoint){
      if(p.id){p.failedGoal={place:original,until:round.time+3};p.escapePlan=null;}
      return input;
    }
    if(p.id){
      const stuck=p.botMotion;
      if(!stuck||stuck.x===undefined||dist(p,stuck)>.37||dist(p,target)<.84)p.botMotion={x:p.x,z:p.z,at:round.time};
      else if(round.time-stuck.at>1.3){
        p.failedGoal={place:original,until:round.time+3};p.route=null;p.escapePlan=null;p.botMotion=null;
        if(!danger)return input;
      }
    }
    input.yaw=Math.atan2(waypoint.x-p.x,waypoint.z-p.z);
    input.move=close(p,target,.58)?0:1;
    if(danger&&escape?.slot?.type==="drop"&&input.move===0&&dist(hunter,escape.slot.slot)>8){
      p.escapePlan=null;input.move=1;input.yaw=Math.atan2(p.x-hunter.x,p.z-hunter.z);
      if(escapeMargin(round,p,{x:p.x+Math.sin(input.yaw),z:p.z+Math.cos(input.yaw)})<1.6){
        input.yaw=Math.atan2(52-p.x,42-p.z);
      }
    }
    if(p.id&&!danger&&!input.brush&&distance<17&&sameHeight(round,p,hunter)&&!line(p,hunter,solid))input.walk=true;
    if(!p.id&&original.id&&mobile(original)&&sameHeight(round,p,original)&&line(p,original,solid)){
      if(close(p,original,3.8)){input.hit=true;input.move=dist(p,original)>1.05?1:0;}
      if(p.killer!=="mother"&&(p.pulseCharge>0||dist(p,original)>4.5)&&dist(p,original)<12.5&&
        line(p,original,solid,null,.34)&&round.time>10)input.aim=true;
    }
    if(!p.id&&p.mother&&!input.hit&&p.carry===null&&!p.attackMode&&round.time>9&&sameHeight(round,p,original)&&dist(p,original)<15){
      const aim=p.botClimb;
      if(aim?.until>round.time&&motherTarget(round,p,aim.yaw,aim.pitch)){
        input.yaw=aim.yaw;input.pitch=aim.pitch;input.aim=true;input.move=0;
      }else if(!p.botClimb||p.botClimb.until+2<round.time){
        for(const offset of [.7,-.7,1.43,-1.43,0,Math.PI]){
          const yaw=input.yaw+offset,pitch=.42;
          if(!motherTarget(round,p,yaw,pitch))continue;
          p.botClimb={yaw,pitch,until:round.time+1.35};input.yaw=yaw;input.pitch=pitch;input.aim=true;input.move=0;break;
        }
        if(!input.aim)p.botClimb={until:round.time};
      }
    }
    return input;
  }
  function updateChase(round,solid,startX,startZ){
    const h=round.players[0],old=round.chaseTarget;
    if(h.carry!==null||h.mother?.perch||h.mother?.flight||round.result){round.chaseTarget=null;return;}
    const valid=id=>Number.isInteger(id)&&id>0&&mobile(round.players[id]);
    const heading=h.cameraYaw??h.yaw,forwardX=Math.sin(heading),forwardZ=Math.cos(heading);
    let next=null,best=-Infinity;
    for(const p of round.players.slice(1)){
      if(!mobile(p)||!sameHeight(round,h,p)||!line(h,p,solid))continue;
      const d=dist(h,p),facing=((p.x-h.x)*forwardX+(p.z-h.z)*forwardZ)/Math.max(d,.01);
      if(d>(p.id===old?16:12)||facing<(p.id===old?.10:.56))continue;
      if(h.bot&&h.pursuing!==p.id&&!h.attackTime)continue;
      const dx=h.x-startX,dz=h.z-startZ,travel=Math.hypot(dx,dz);
      const toward=dx*(p.x-h.x)+dz*(p.z-h.z);
      if(!h.attackTime&&!(travel>.0001&&toward>=-.05*d*travel))continue;
      const score=facing*7-d*.55+(p.id===old?1.8:0);
      if(score>best){best=score;next=p.id;}
    }
    if(next!==null){round.chaseTarget=next;round.chaseSeen=round.time;}
    else if(!valid(old)||round.time-round.chaseSeen>2.2||dist(h,round.players[old])>18)round.chaseTarget=null;
  }
  function trail(round,x,z,yaw,kind,actor){
    const centi=n=>Math.round(n*100)/100;
    round.trails.push([centi(x),centi(z),centi(yaw),round.time,kind,round.terrain.house?centi(floorY(round.terrain,actor)):null]);
  }
  function step(round,dt){
    if(round.result)return;
    round.time+=dt;
    let solid;
    const hunter=round.players[0],survivors=round.players.slice(1);
    const startX=hunter.x,startZ=hunter.z;
    if(hunter.followupUntil&&round.time>=hunter.followupUntil){
      hunter.pulseReady=hunter.followupUntil+config.pulseCooldown;
      hunter.abilitySlowUntil=hunter.followupUntil+config.abilitySlowTime;hunter.followupUntil=0;
    }
    // Resolve the survivor's dodge before the controller or any projectile can hit this tick.
    for(const p of survivors){
      const press=p.input.skillPress>p.skillPress;
      p.skillPress=Math.max(p.skillPress,p.input.skillPress??0);
      if(press&&has(p,'lastChance')&&!p.perk.used&&p.hp===1&&round.chaseTarget===p.id&&skillIdle(round,p))startSkill(round,p,'lastChance',p.input.yaw);
    }
    for(const p of round.players){
      solid=obstacles(round,floorLevel(p));
      p.gaitBlend=Math.max(0,(p.gaitBlend??0)-dt*4.8);
      p.running=false;
      if(p.fall>0){updateWeb(round,p,null,dt,true);p.perk.aiming=false;updateElevation(round,p,dt);continue;}
      for(const field of ["stun","cooldown","dash","reveal","invulnerable","noise"])p[field]=Math.max(0,p[field]-dt);
      if(p.status==="held"){p.detention-=dt;if(p.detention<=0)out(round,p);}
      if(p.status==="down"){p.bleed-=dt;if(p.bleed<=0)out(round,p);}
      const input=p.bot?botInput(round,p,solid,dt):p.input;
      if(!p.mother)input.pitch=clamp(input.pitch,-.49,.50);
      const fresh=input.use&&!p.heldUse;p.heldUse=input.use;p.moved=false;
      const strike=input.strikePress>p.strikePress||input.hit;
      const confirm=input.confirmPress>p.confirmPress;
      p.strikePress=Math.max(p.strikePress,input.strikePress??0);
      p.confirmPress=Math.max(p.confirmPress,input.confirmPress??0);
      const released=input.aimRelease>p.aimRelease;
      p.aimRelease=Math.max(p.aimRelease,input.aimRelease??0);
      const aim=p.killer==="prototype"&&input.breachAim?"breach":input.aim?(p.killer==="prototype"?"rocket":"dash"):"";
      if(!p.mother&&(!aim||aim!==p.chargeMode||released||p.stun>0||p.vault||p.carry!==null)){p.pulseCharge=0;p.chargeMode="";}
      if(p.gaitBlend<=.001)p.gaitMode="idle";
      if(p.status==="carried"){updateWeb(round,p,input,dt,true);struggle(round,p,hunter,dt,solid,p.bot||input.use);continue;}
      if(!live(p)||p.status==="held"){updateWeb(round,p,input,dt,true);continue;}
      p.yaw=input.yaw;p.cameraYaw=input.yaw;p.cameraPitch=input.pitch;
      if(!p.id){
        const release=input.skillRelease>p.skillRelease;
        const press=input.skillPress>p.skillPress;
        p.skillRelease=Math.max(p.skillRelease,input.skillRelease??0);
        p.skillPress=Math.max(p.skillPress,input.skillPress??0);
        const ready=skillIdle(round,p)&&skyReady(round,p)&&!aim;
        if(ready&&release&&(p.perk.aiming||press))startSkill(round,p,'sky',input.yaw);
        p.perk.aiming=ready&&input.skillHeld&&!p.perkTravel;
      }
      if(p.perkTravel){updateWeb(round,p,input,dt,true);advanceSkill(round,p,dt,solid);continue;}
      if(p.vault){
        updateWeb(round,p,input,dt,true);
        const v=p.vault;v.time+=dt;
        const t=clamp(v.time/v.duration,0,1);
        p.x=v.x+(v.tx-v.x)*t;p.z=v.z+(v.tz-v.z)*t;updateElevation(round,p,0);
        if(t===1){
          if(v.window!==null&&p.id===round.chaseTarget&&v.epoch===round.chaseEpoch&&round.windowLocks[v.window]<=round.time){
            if(++round.vaultCounts[v.window]===3){
              round.windowLocks[v.window]=round.time+config.windowLockTime;
              round.vaultCounts[v.window]=0;
            }
          }
          completeVault(round,p,v.window);p.vault=null;
        }
        continue;
      }
      if(p.stun>0){updateWeb(round,p,input,dt,true);if(p.mother){p.mother.charge=0;p.chargeMode="";}p.action="";p.amount=0;continue;}
      if(p.mother&&prepareMother(round,p,input,dt,confirm,released))continue;
      if(!p.id&&p.carry===null&&p.wipeUntil<=round.time){
        if(!p.attackTime){
          const followup=p.followupUntil>round.time;
          const ready=p.killer==="prototype"?p.rocketReady<=round.time&&(aim!=="breach"||p.breachAmmo>0):
            followup||(p.pulseReady<=round.time&&p.cooldown<=0);
          if(aim&&ready&&!p.mother){
            p.chargeMode=aim;
            p.pulseCharge=Math.min(config.pulseWindup,p.pulseCharge+dt);
            if(p.pulseCharge>=config.pulseWindup-1e-8&&(confirm&&!released||p.bot)){
              if(p.killer==="prototype")fireRocket(round,p,aim);
              else startAttack(round,p,followup?"pulse2":"pulse",solid);
            }
          }else{
            if(!p.mother){p.pulseCharge=0;p.chargeMode="";}
            if(!aim&&strike&&p.cooldown<=0)startAttack(round,p,"lunge",solid);
          }
        }
        if(p.attackTime>0){p.action="";p.amount=0;advanceAttack(round,p,dt,solid);solid=obstacles(round);continue;}
      }
      const action=input.use?(p.botAction??context(round,p,solid)):null;
      if(action&&(action.hold||fresh)){
        updateWeb(round,p,input,dt,true);
        const key=action.type+action.i;
        if(p.action!==key){p.action=key;p.amount=0;}
        interact(round,p,action,dt,solid,fresh,input);solid=obstacles(round);continue;
      }
      p.action="";p.amount=0;
      const prevX=p.x,prevZ=p.z;
      p.moved=moveActor(round,p,input,dt,solid);
      updateWeb(round,p,input,dt,false);
      p.running=p.id>0&&mobile(p)&&p.moved&&!input.walk;
      updateElevation(round,p,dt);
      if(p.moved)p.gaitBlend=Math.min(1,p.gaitBlend+dt*13);
      if(p.id&&p.moved){
        p.gaitMode=p.status==="down"?"crawl":input.walk?"walk":"run";
        const length=p.gaitMode==="crawl"?.63:p.gaitMode==="walk"?1.17:1.75;
        const distance=Math.hypot(p.x-prevX,p.z-prevZ);
        p.gaitPhase=(p.gaitPhase+distance/length*Math.PI*2)%(Math.PI*2);
        p.gaitAngle=Math.atan2(p.x-prevX,p.z-prevZ)-p.yaw;
      }
      if(p.id&&mobile(p)&&p.moved){
        const travelled=Math.hypot(p.x-prevX,p.z-prevZ);
        p.stepDistance+=travelled;
        const stride=input.walk?.54:.84;
        if(p.stepDistance>=stride){
          p.stepDistance%=stride;p.leftFoot=!p.leftFoot;
          const yaw=Math.atan2(p.x-prevX,p.z-prevZ),offset=p.leftFoot?-.13:.13;
          trail(round,p.x+Math.cos(yaw)*offset,p.z-Math.sin(yaw)*offset,yaw,p.leftFoot?1:2,p);
        }
      }
      if(p.id&&p.moved&&!input.walk&&mobile(p))p.noise=.68;

    }
    if(round.rockets.length)advanceRockets(round,dt);
    const previousTarget=round.chaseTarget;
    updateChase(round,obstacles(round,floorLevel(hunter)),startX,startZ);
    if(round.chaseTarget!==previousTarget){round.chaseEpoch++;round.vaultCounts.fill(0);}
    for(const p of survivors){
      if(!p.running&&p.perk.sprintCooldown>0&&p.perk.sprintUntil<round.time){
        p.perk.sprintCooldown=Math.max(0,p.perk.sprintCooldown-Math.min(dt,round.time-p.perk.sprintUntil));
      }
      if((mobile(p)&&p.hp===1||p.status==="down")&&!p.vault){
        if(p.nextBlood<=round.time){
          const angle=round.time*4.29+p.id;
          trail(round,p.x+Math.cos(angle)*.095,p.z+Math.sin(angle)*.095,angle,0,p);
          p.nextBlood=round.time+1.36+.19*Math.sin(angle);
        }
      }else p.nextBlood=0;
    }
    round.trails=round.trails.filter(m=>round.time-m[3]<(m[4]?config.footprintLife:config.bloodLife));
    if(hunter.carry!==null){
      const captive=round.players[hunter.carry];captive.x=hunter.x;captive.z=hunter.z;
    }
    for(const relay of round.relays)if(relay.regressing)relay.progress=Math.max(0,relay.progress-dt*.009);

    if(round.remaining!==null){
      round.remaining=Math.max(0,round.remaining-dt);
      if(!round.remaining)survivors.filter(live).forEach(p=>out(round,p));
    }
    if(survivors.every(p=>!live(p)))round.result={escaped:survivors.filter(p=>p.status==="escaped").length,time:round.time};
  }
  function input(raw={}){
    const number=(key,lo,hi)=>typeof raw?.[key]==="number"&&Number.isFinite(raw[key])?clamp(raw[key],lo,hi):0;
    return {move:number("move",-1,1),strafe:number("strafe",-1,1),yaw:number("yaw",-10000,10000),pitch:number("pitch",-1.45,1.45),
      use:raw?.use===true,brush:raw?.brush===true,hit:raw?.hit===true,aim:raw?.aim===true,breachAim:raw?.breachAim===true,
      strikePress:Math.floor(number("strikePress",0,1e8)),confirmPress:Math.floor(number("confirmPress",0,1e8)),
      skillHeld:raw?.skillHeld===true,skillPress:Math.floor(number('skillPress',0,1e8)),skillRelease:Math.floor(number('skillRelease',0,1e8)),
      aimRelease:Math.floor(number("aimRelease",0,1e8)),walk:raw?.walk===true};
  }
  function view(round){
    return {time:round.time,killerRevealed:round.killerRevealed,seed:round.seed,map:round.map,killer:round.killer,rockets:round.rockets,breaches:round.breaches,floorHoles:round.floorHoles,players:round.players.map(({input,route,routeKey,plan,botMotion,botAction,botClimb,escapePlan,failedGoal,lastObstacle,heldUse,lastSeen,memoryTime,patrol,stepDistance,leftFoot,nextBlood,attackVictims,strikePress,confirmPress,aimRelease,invulnerable,aid,noise,dash,...p})=>p),
      relays:round.relays,pallets:round.pallets,gates:round.gates,powered:round.powered,
      windowLocks:round.windowLocks,killerWindow:round.killerWindow,trails:round.trails,chaseTarget:round.chaseTarget,remaining:round.remaining,result:round.result,events:round.events.filter(item=>round.time-item.time<=config.alertLife+.25)};
  }
  const api={config,names,hunters,motherTarget,heroesFor,skills,has,relayBlocked,windowLockUntil,fearActive,skyReady,skillLanding,skillLift,generate,surface,floorY,deckOpenings,breachPreview,profile,lobbySettings,hunterName,hunterSpeed,wallFragments,create,step,input,view,context,predictPosition,dist,obstacles,clearAt,line,attackShape};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.ShiftEngine=api;
})(globalThis);





