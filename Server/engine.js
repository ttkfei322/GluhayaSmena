/* Shared simulation. World coordinates and movement rates use metres. */
(function(root){
  "use strict";
  const mapSource=typeof module==="object"&&module.exports?require("./terrain.js"):root.ShiftTerrain;
  const {width,depth,generate,surface}=mapSource;
  const config=Object.freeze({
    introTime:4,
    sword:Object.freeze({speed:25,range:12,height:1.65,throwTime:.18,pull:1.5,pullTime:2,hunt:2,inspectSpeed:3.8,inspectTime:1.5,rareTime:2.5,returnSpeed:25,grab:.86,snatchTime:2,fallTime:.35,stagger:1,ramp:2,half:1.5,wave:35}),
    width,depth, relayBase:Object.freeze({w:1.85,d:1.6}),survivorSpeed:4, get hunterSpeed(){return this.survivorSpeed*1.15;}, walkSpeed:2.2,
    pulseWindup:.8,pulseWindupSpeed:.80,pulseSpeed:18, pulseDuration:13.2/18, pulseCooldown:10, pulseRange:20, followupWindow:1.5, followupDistance:8, rocketSpeed:60,rocketCooldown:8,abilitySlowTime:1,abilitySlowFactor:.80,
    mother:Object.freeze({speed:4.4,prepareSpeed:3.8,wallRange:15,cooldown:6,wallPrepare:1,wallFlight:.32,dropRange:18,dropPrepare:.30,dropFlight:.50,radius:3,webSpeed:.95,brushSpeed:3.7,webTime:5,eye:.94}),
    stainRange:4,maxIsolations:3,bloodRushDuration:30,bloodRushCooldown:100,
    struggleTime:16, bodyRadius:.35, pulseWidth:.33, strikeWidth:.46, strikeReach:.73,
    footprintLife:5,bloodLife:7,windowLockTime:16,alertLife:5,
    palletDropTime:.5,palletImpactTime:.33,windowFast:.5,windowSlow:1.6,palletFast:1,palletSlow:2,
    repairTime:70, repairGoal:5, gateTime:13, overtime:145, lungeSpeed:7.1, lungeTime:.50, pickupTime:2,crouchSpeed:1.55, injuryBoost:1.5, injuryTime:2,
    wipeTime:1.8,wipeSpeedFactor:.34,abilityHitTime:1.8,abilityHitSpeedFactor:.40, aimCone:Math.PI*16/180,aimLimit:Math.PI*8/180,
    strikeCooldown:1.18, detentionTime:65, bleedTime:90, healTime:5,executionHold:1,executionDuration:7
  });
  const names=["Нечто","Вера","Макс","Лина","Ян"];
  const colors=["#e67c54","#82d2db","#a0b7d5","#dfb581","#bc9cc7"];
  const neutral=()=>({move:0,strafe:0,yaw:0,pitch:0,use:false,hit:false,aim:false,itemHeld:false,breachAim:false,strikeHeld:false,strikePress:0,confirmPress:0,aimRelease:0,walk:false,brush:false,skillHeld:false,skillPress:0,skillRelease:0});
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
      {id:'aid',name:'Помощь',description:'Силуэты союзников видны за препятствиями в радиусе 30 м. Лечение напарников на 25% быстрее.'},
      {id:'vigilance',name:'Бдительность',description:'Ауры окон и целых паллет видны за препятствиями в радиусе 20 м.'},
      {id:'lastRush',name:'Последний рывок',description:'После второй посадки в изолятор скорость починки реле увеличивается на 30%.'},
      {id:'combatAid',name:'Помощь в бою',description:'Видите ауру союзника в погоне и след к нему. Бежите к нему на 15% быстрее. После ранения навык отключается на 45 с.'},
      {id:'betterAlone',name:'Одному лучше',description:'Починка и лечение на 30% медленнее. Бег на 3%, а прыжки через окна и доски на 25% быстрее.'}
    ],
    killer:[
      {id:'lockdown',name:'Блокировка',description:'Три дальних реле блокируются на 100 с в начале матча. Блокировки снимаются, когда вы впервые сбиваете выжившего с ног.'},
      {id:'deny',name:'Нет, нельзя!',description:'Прыжок через окно блокирует его для выживших на 16 с. Навык блокирует только одно окно за раз.'},
      {id:'sky',name:'Страх с небес',description:'Когда осталось одно реле, удерживайте клавишу навыка, чтобы прицелиться, и отпустите её для прыжка вперёд до 12 м. Прыжок длится 0,6 с, ударная волна ранит выживших в пределах 3,5 м. Один раз за матч.'},
      {id:'tokens',name:'Страх во мне',description:'Каждая отправка в изолятор даёт жетон. За жетон на 4% быстрее повреждаются реле, ломаются заслоны и выполняются прыжки через окна.'},
      {id:'bloodRush',name:'Кровавый порыв',description:'Сбейте выжившего с ног, чтобы зарычать на всю карту. На 30 с взаимодействия ускоряются на 45%, бег на 10%. Перезарядка 100 с с момента активации.'},
      {id:'innerFear',name:'Страх внутри',description:'Выживший, который чинит реле, слышит сильное сердцебиение. Ваше красное свечение в этот момент исчезает только с его экрана.'},
      {id:'killstreak',name:'Киллстрик',description:'Сбейте выжившего с ног, чтобы на 4 с увидеть ауры выживших за препятствиями в радиусе 40 м.'},
      {id:'blastModule',name:'Модуль взрыва',description:'После посадки выжившего в изолятор навык активен 45 с. Следующий пинок отнимает 25 процентных пунктов прогресса реле и расходует заряд.'}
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
  const items=Object.freeze({
    flashlight:Object.freeze({name:"Фонарик",description:"Светите в лицо контроллеру 1 с, чтобы ослепить его на 2 с. При подъёме или переноске пленник вырвется. Заряда хватает на 10 с.",duration:10,range:12}),
    repairKit:Object.freeze({name:"Набор ремонтника",description:"Чинит реле на 20% быстрее. Заряда хватает на 15 с.",duration:15}),
    medkit:Object.freeze({name:"Аптечка",description:"Лечит напарника на 50% быстрее до 15 с. Самолечение идёт на 40% обычной скорости до 35 с. Заряд общий.",duration:15,selfDuration:35})
  });
  const itemKey=id=>Object.hasOwn(items,id)?id:"flashlight";
  const upgrades=Object.freeze({
    prince:[
      {id:"fatherRing",name:"Кольцо отца",description:"На обратном пути меч ранит здоровых и замедляет уже раненых на 10% на 4 с. Сбить с ног возвратом нельзя."},
      {id:"newGrip",name:"Новая рукоять",description:"После удара «Гнева тьмы» возвращает 50% заряда."},
      {id:"motherLetter",name:"Письмо матери",description:"Приземлившись, меч оставляет до конца матча круг диаметром 3 м. Принц видит ауры выживших внутри."}
    ],
    thing:[
      {id:"morePower",name:"ЕЩЕ СИЛЫ!",description:"В серии доступен третий рывок на 6 м. Перезарядка 12 с."},
      {id:"thousandHits",name:"Тысяча ударов",description:"Каждая успешная серия добавляет один доступный рывок к следующей серии. Каждый дополнительный рывок на 1,2 м короче предыдущего, минимум 3 м. Серия без попаданий сбрасывает бонус."},
      {id:"secretTactics",name:"Секретная тактика",description:"Три успешные серии подряд заряжают следующее попадание. Оно сразу сбивает выжившего с ног и обнуляет счётчик."}
    ],
    prototype:[
      {id:"logicalMultiplication",name:"Логическое Умножение",description:"Один пробивной заряд выпускает три ракеты веером с интервалом 30° по горизонтали. Перезарядка ракетницы 9 с."},
      {id:"fearOfMissing",name:"Страх промаха",description:"Если ракета никого не задела, перезарядка сокращается на 30%."},
      {id:"phaseTransition",name:"Модуль фазового перехода",description:"Пробивная ракета проходит через первый созданный проём в стене. Она может ранить выжившего или пробить вторую стену, после чего исчезает."}
    ],
    mother:[
      {id:"inMyWeb",name:"В моих сетях",description:"Паутина остаётся на месте приземления 15 с. Внутри выжившие замедлены на 10%, а Мать видит их ауры за препятствиями."},
      {id:"thinThread",name:"Тонкая нить",description:"Опутанные выжившие оставляют нити на 20 с. По нитям Мать передвигается на 7% быстрее."},
      {id:"slowPoison",name:"Медленный яд",description:"Выжившие начинают матч в паутине. Она наносит ранение через 60 с, если её не стряхнуть. В погоне таймер не идёт."}
    ]
  });
  const selectedUpgrades=raw=>Object.fromEntries(Object.entries(upgrades).map(([kind,choices])=>
    [kind,choices.find(choice=>choice.id===raw?.[kind])?.id??null]));
  const upgradeInfo=(kind,id)=>upgrades[kind]?.find(upgrade=>upgrade.id===id);
  function profile(raw={}){
    const text=typeof raw?.nickname==="string"?raw.nickname.normalize("NFC"):"";
    const nickname=Array.from(text.replace(/[\p{Cc}\p{Cf}]/gu,"").trim()).slice(0,20).join("");
    const hero=Number.isInteger(raw?.hero)&&raw.hero>=0&&raw.hero<4?raw.hero:null;
    return {nickname,hero,item:itemKey(raw?.item),upgrades:selectedUpgrades(raw?.upgrades),builds:{survivor:build('survivor',raw?.builds?.survivor),killer:build('killer',raw?.builds?.killer)}};
  }
  const hunters={thing:"Нечто",prototype:"Прототип",mother:"Мать",prince:"Падший Принц"};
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
    const heroes=heroesFor(profiles),hunterUpgrade=profile(profiles[0]).upgrades[killer];
    const round={time:0,soundtrack:1+Math.floor(Math.random()*4),isolations:0,killerRevealed:false,seed:terrain.seed,map:terrain.map,terrain,killer,rifts:[],scars:[],rockets:[],rocketSequence:0,webAreas:[],webThreads:[],breaches:[],floorHoles:[],players:names.map((name,id)=>{
      const selected=profile(profiles[id]);
      const hero=heroes[id];
      return {name:selected.nickname||(id?names[hero+1]:hunterName(killer)),hero,id,killer:id?null:killer,color:colors[id?hero+1:0],bot:!humans.includes(id),
      upgrade:id?null:hunterUpgrade,skills:selected.builds[id?'survivor':'killer'],perk:{fearUntil:0,sprintUntil:0,sprintCooldown:0,used:false,aiming:false,tokens:0,immuneUntil:0,bloodUntil:0,bloodReady:0,combatAidReady:0,streakUntil:0,blastUntil:0},
      item:id?{kind:selected.item,charge:1,mode:"",focus:0}:null,blindUntil:0,pickup:null,crouch:0,gesture:null,gestureSeq:0,
      skillPress:0,skillRelease:0,perkTravel:null,webbed:id>0&&hunterUpgrade==="slowPoison",webBrushing:false,webClear:0,poisonRemaining:id>0&&hunterUpgrade==="slowPoison"?60:null,threadStart:null,
      blade:!id&&killer==="prince"?{mode:"hand",count:0,lift:0,ready:0,rest:0,aim:0,target:null,cast:-5,called:-5,caught:-5}:null,
      mother:!id&&killer==="mother"?{charge:0,height:null,perch:null,flight:null,telegraph:null,readyAt:0}:null,
      ...spawn[id],cameraYaw:spawn[id].yaw,cameraPitch:id?-.19:-.02,level:spawn[id].level??0,elevation:(spawn[id].level??0)*(deckOf(terrain)?.lift??0),stair:null,fall:0,status:"up",hp:2,stages:0,stun:0,cooldown:0,dash:0,reveal:0,
      invulnerable:0,detention:0,bleed:0,aid:0,carry:null,post:null,action:"",amount:0,
      heldUse:false,input:neutral(),vault:null,vaultLandUntil:0,vaultLandYaw:null,actionYaw:0,palletGesture:null,executionCharge:0,executionTarget:null,route:null,plan:0,noise:0,moved:false,gaitMode:"idle",gaitBlend:0,gaitPhase:0,gaitAngle:0,pulseReady:0,followupUntil:0,pulseStep:0,pulseDistance:0,pulseChain:0,attackTime:0,attackMode:"",attackYaw:0,attackVictims:[],recovery:null,wipeUntil:0,pulseCharge:0,abilitySlowUntil:0,chargeMode:"",rocketReady:0,breachAmmo:0,strikePress:0,confirmPress:0,aimRelease:0,struggle:0,hitUntil:0,boostUntil:0,stepDistance:0,leftFoot:false,nextBlood:0};}),
      relays:relays.map(()=>({progress:0,online:false,regressing:false})),
      pallets:pallets.map(()=>"ready"),palletDrops:pallets.map(()=>null),gates:gates.map(()=>({progress:0,open:false})),
      windowLocks:windows.map(()=>0),vaultCounts:windows.map(()=>0),chaseEpoch:0,trails:[],
      chaseTarget:null,chaseSeen:0,powered:false,hatch:null,hatchSeed:(seed??(Math.random()*4294967296))>>>0,remaining:null,result:null,execution:null,events:[],sequence:0,killerWindow:null};
    if(has(round.players[0],"lockdown")){
      const start=round.players[0],distance=p=>Math.hypot(dist(p,start),(floorLevel(p)-start.level)*(deckOf(terrain)?.lift??0));
      const farthest=relays.map((p,i)=>({i,distance:distance(p)})).sort((a,b)=>b.distance-a.distance).slice(0,3);
      for(const {i} of farthest)round.relays[i].blockedUntil=100;
    }
    return round;
  }
  const relayBlocked=(round,i)=>(round.relays[i].blockedUntil??0)>round.time;
  const windowLockUntil=(round,i)=>Math.max(round.windowLocks[i],round.killerWindow?.i===i?round.killerWindow.until:0);
  const fearActive=(round,p)=>has(p,'proximity')&&p.perk.fearUntil<=round.time&&
    Math.hypot(dist(p,round.players[0]),floorY(round.terrain,p)-floorY(round.terrain,round.players[0]))<25;
  const bloodRushActive=(round,p,time=round.time)=>p.perk?.bloodUntil>time;
  const lastRushActive=p=>has(p,"lastRush")&&p.stages>=2;
  const innerFearActive=(round,p)=>Boolean(p?.id>0&&mobile(p)&&p.action?.startsWith("repair")&&has(round.players[0],"innerFear"));
  const interactionRate=(round,p,tokens=false)=>1+(tokens?.04*p.perk.tokens:0)+(bloodRushActive(round,p)?.45:0);
  const immune=(round,p)=>p.invulnerable>0||p.perk.immuneUntil>=round.time&&p.perk.immuneUntil>0;
  const skyReady=(round,p)=>has(p,'sky')&&!p.perk.used&&!round.powered&&round.relays.filter(r=>r.online).length===config.repairGoal-1;
  const droppingPallet=(round,p)=>p.palletGesture?.until>round.time+1e-8;
  function skillIdle(round,p){
    return mobile(p)&&!bladeBusy(p)&&!p.pickup&&!beingLifted(round,p)&&!droppingPallet(round,p)&&!p.stun&&!p.vault&&!p.fall&&p.stair==null&&!p.mother?.perch&&!p.mother?.flight&&!p.attackMode&&!p.perkTravel&&p.carry===null&&p.wipeUntil<=round.time;
  }
  function skillLanding(round,p,yaw,range=12){
    const solid=obstacles(round,floorLevel(p)),terrain=round.terrain;
    const dx=Math.sin(yaw),dz=Math.cos(yaw),end={x:p.x,z:p.z};
    const deck=deckOf(terrain);
    const openings=deck&&p.level?deckOpenings(round):[];
    for(let i=1;i<=Math.ceil(range/.12);i++){
      const distance=Math.min(i*.12,range),x=p.x+dx*distance,z=p.z+dz*distance;
      if(!clearAt(x,z,solid)||!heightStep(terrain,p,x,z,round))break;
      if(openings.some(gap=>inside(x,z,gap,.22)))break;
      if(deck&&p.level&&(x<deck.x0+.3||x>deck.x1-.3||z<deck.z0+.3||z>deck.z1-.3))break;
      end.x=x;end.z=z;
    }
    return end;
  }
  const skillLift=p=>p.perkTravel?.kind==='sky'?(p.perkTravel.limit??2.1)*Math.sin(Math.PI*p.perkTravel.elapsed/p.perkTravel.duration):p.blade?.lift??0;
  function startSkill(round,p,kind,yaw){
    const end=skillLanding(round,p,yaw,kind==='sky'?12:4);
    if(dist(p,end)<.4)return;
    const duration=kind==='sky'?.6:.28;
    p.perk.used=true;p.perk.aiming=false;p.pulseCharge=0;p.chargeMode='';p.action='';p.amount=0;
    p.perkTravel={kind,elapsed:0,duration,x:p.x,z:p.z,tx:end.x,tz:end.z};
    if(kind==="sky"){
      // Fit the whole arc before takeoff, including a doorway halfway through the leap.
      let limit=2.1;
      const n=Math.ceil(dist(p,end)/.12);
      for(let i=0;i<=n;++i)limit=Math.min(limit,skyLimit(round,{...p,x:p.x+(end.x-p.x)*i/n,z:p.z+(end.z-p.z)*i/n}));
      p.perkTravel.limit=limit;
    }
    if(kind==='lastChance')p.perk.immuneUntil=round.time+duration;
  }
  function advanceSkill(round,p,dt,solid){
    const travel=p.perkTravel;
    travel.elapsed=Math.min(travel.duration,travel.elapsed+dt);
    const t=travel.elapsed/travel.duration;
    const tx=travel.x+(travel.tx-travel.x)*t,tz=travel.z+(travel.tz-travel.z)*t;
    p.moved=move(p,tx-p.x,tz-p.z,solid,round.terrain,round);
    updateElevation(round,p,dt);
    if(travel.kind==="sky")travel.limit=Math.min(travel.limit,skyLimit(round,p));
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
        const part={...wall,sourceIndex:index,[horizontal?"x":"z"]:(lo+hi)/2,[horizontal?"w":"d"]:hi-lo};
        solid.push(part);draw.push(part);
      };
      let cursor=center-span/2;
      for(const cut of cuts){
        segment(cursor,cut.from);
        const lo=Math.max(cursor,cut.from),height=wall.h-2.36;
        if(cut.to>lo&&height>.035)
          draw.push({...wall,sourceIndex:index,[horizontal?"x":"z"]:(lo+cut.to)/2,[horizontal?"w":"d"]:cut.to-lo,h:height,y:(wall.y??0)+2.36,kind:"lintel"});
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
    const house=deckOf(round.terrain);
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
  const deckOf=t=>t.house??t.saloon?.deck;
  const floorLevel=p=>p.level??0;
  const sameLevel=(a,b)=>floorLevel(a)===floorLevel(b);
  function floorY(terrain,p){
    if(p.mother?.height!=null)return p.mother.height;
    return p.elevation??floorLevel(p)*(deckOf(terrain)?.lift??0);
  }
  function stairSurface(house,x,z,rider=null){
    const index=house.stairs.findIndex((s,i)=>Math.abs(x-s.x)<=s.half+(rider===i?.23:0)&&z>=s.top&&z<=s.bottom);
    if(index<0)return null;
    const stair=house.stairs[index];
    return {index,height:house.lift*(stair.bottom-z)/(stair.bottom-stair.top)};
  }
  function houseDeck(round,x,z){
    const house=deckOf(round.terrain);
    return x>=house.x0&&x<=house.x1&&z>=house.z0&&z<=house.z1&&
      !deckOpenings(round).some(o=>inside(x,z,o));
  }
  function updateElevation(round,p,dt){
    const house=deckOf(round.terrain);
    if(!house)return;
    const feet=floorY(round.terrain,p),tread=stairSurface(house,p.x,p.z,p.stair);
    const step=p.fall>0?.003:.34;
    // Feet partly over a side edge still have support. An intentional step
    // beyond the support band drops the player, including through breached floors.
    const side=tread&&house.stairs[tread.index];
    const lip=side&&p.stair==null&&feet>=house.lift-.01&&tread.height<house.lift-.34&&Math.abs(p.x-side.x)>side.half-.22&&
      !round.floorHoles.some(o=>inside(p.x,p.z,o));
    const onStair=!lip&&tread&&feet>=tread.height-step&&(!p.fall||tread.height<=feet+.003);
    const deck=(lip||houseDeck(round,p.x,p.z))&&feet>=house.lift-step;
    const support=onStair?tread.height:deck?house.lift:0;
    if(p.fall>0){
      p.fall+=12*dt;
      p.elevation=Math.max(support,feet-p.fall*dt);
      if(p.elevation>support+1e-8)return;
      p.fall=0;
    }else if(feet-support>.38){
      p.stair=null;p.fall=.28;return;
    }
    p.elevation=support;
    if(onStair){
      if(p.stair===null||p.stair===undefined)p.level=support>house.lift/2?1:0;
      p.stair=tread.index;
    }else{
      const changed=p.level!==(deck?1:0);p.stair=null;p.level=deck?1:0;
      if(changed)leaveFixture(round,p);
    }
  }
  function fixtureBoxes(terrain){
      return terrain.relays.map(o=>({...o,...config.relayBase,h:1.55,kind:"relay",fixture:o}))
        .concat(terrain.posts.map(o=>({...o,w:1.70,d:1.64,h:2.44,kind:"cell",fixture:o})));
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
      const fixtures=fixtureBoxes(terrain);
      const all=geometry.solid.concat(windows,pallets.filter((_,i)=>mask&(1<<i)),fixtures);
      cached.levels=deckOf(terrain)?[0,1].map(level=>all.filter(o=>o.level===null||floorLevel(o)===level)):[all,all];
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
      if(solid.some(o=>o!==ignore&&(!o.fixture||o.fixture!==ignore)&&inside(x,z,o,r)))return false;
    }
    return true;
  }
  function move(p,dx,dz,solid,terrain,round){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.16));
    let moved=false;
    for(let i=0;i<steps;i++){
      if(round&&deckOf(terrain)&&i>0){
        updateElevation(round,p,0);
        solid=obstacles(round,floorLevel(p));
      }
      if(dx&&clearAt(p.x+dx/steps,p.z,solid)&&heightStep(terrain,p,p.x+dx/steps,p.z,round)){p.x+=dx/steps;moved=true;}
      if(dz&&clearAt(p.x,p.z+dz/steps,solid)&&heightStep(terrain,p,p.x,p.z+dz/steps,round)){p.z+=dz/steps;moved=true;}
    }
    return moved;
  }
  function moveActor(round,p,input,dt,solid,time=round.time){
    const magnitude=Math.max(1,Math.hypot(input.move,input.strafe));
    let speed=!p.id?(p.carry!==null?3.7:hunterSpeed(p.killer)):
      p.status==="down"?.88:p.boostUntil>time?config.survivorSpeed*config.injuryBoost:input.walk?config.walkSpeed:config.survivorSpeed;
    if(!p.id&&p.carry===null&&bloodRushActive(round,p,time))speed*=1.10;
    if(p.id&&p.status==='up'&&p.perk.sprintUntil>time)speed=(input.walk?config.walkSpeed:config.survivorSpeed)*2.5;
    if(p.id&&p.webbed)speed=input.brush&&mobile(p)?config.mother.brushSpeed:speed*config.mother.webSpeed;
    if(p.mother?.charge>0)speed=config.mother.prepareSpeed;
    if(!p.id&&p.wipeUntil>time){
      if(p.recovery?.type==="barrelShake"||p.recovery?.type==="clawWipe")speed*=config.abilityHitSpeedFactor;
      else speed=config.survivorSpeed*config.wipeSpeedFactor;
    }
    else if(bladeLocked(p))return false;
    else if(p.blade?.mode==="pull"||p.blade?.mode==="back")speed=config.sword.hunt;
    else if(p.blade?.mode==="catch")speed=config.sword.inspectSpeed;
    else if(p.blade&&(p.blade.aim||p.blade.rest>time)){
      const s=p.blade;
      speed*=s.aim?(s.count===4?.5:.85):s.wrath?clamp(1-(s.rest-time)/config.sword.ramp,0,1):.85;
    }
    else if(!p.id&&p.pulseCharge>0)speed=hunterSpeed(p.killer)*config.pulseWindupSpeed;
    else if(!p.id&&p.abilitySlowUntil>time)speed=hunterSpeed(p.killer)*config.abilitySlowFactor;
    else if(!p.id&&p.cooldown>0&&!p.mother?.charge)speed*=.77;
    if(p.id&&p.ringUntil>time)speed*=.90;
    if(p.id&&webZoneAt(round,p,time))speed*=.90;
    if(p.upgrade==="thinThread"&&onWebThread(round,p,time))speed*=1.07;
    if(p.id&&mobile(p)&&input.crouch&&!(input.brush&&p.webbed))speed=Math.min(speed,config.crouchSpeed*(p.webbed?.95:1));
    const dx=(Math.sin(input.yaw)*input.move+Math.cos(input.yaw)*input.strafe)/magnitude;
    const dz=(Math.cos(input.yaw)*input.move-Math.sin(input.yaw)*input.strafe)/magnitude;
    if(p.id&&mobile(p)&&!input.walk&&!(p.webbed&&input.brush)){
      if(has(p,"betterAlone"))speed*=1.03;
      const ally=combatAidTarget(round,p,time);
      if(ally&&(dx||dz)){
        const destination=combatAidRoute(round,p,ally,solid)[0];
        if(destination){
          const x=destination.x-p.x,z=destination.z-p.z,along=dx*x+dz*z;
          if(along>.15*Math.hypot(dx,dz)*Math.hypot(x,z))speed*=1.15;
        }
      }
    }
    return move(p,dx*speed*dt,dz*speed*dt,solid,round.terrain,round);
  }
  function predictPosition(round,p,input,dt){
    if(bladeLocked(p)||boundVictim(round,p)&&round.players[0].blade.mode==="pull")return p;
    if(dt<=0||p.pickup||beingLifted(round,p)||round.execution||p.executionCharge>0||droppingPallet(round,p)||p.item?.mode&&p.item.mode!=="flashlight"&&input.itemHeld||p.perkTravel||p.mother?.flight||p.mother?.perch||input.use||p.stun>0||p.vault||p.fall>0||p.attackMode||!["up","down"].includes(p.status))return p;
    const projected={blade:p.blade,ringUntil:p.ringUntil,x:p.x,z:p.z,id:p.id,killer:p.killer,carry:p.carry,status:p.status,level:p.level,elevation:p.elevation,
      stair:p.stair,fall:p.fall,upgrade:p.upgrade,skills:p.skills,perk:p.perk,webbed:p.webbed,mother:p.mother,boostUntil:p.boostUntil,wipeUntil:p.wipeUntil,recovery:p.recovery,abilitySlowUntil:p.abilitySlowUntil,pulseCharge:p.pulseCharge,cooldown:p.cooldown};
    moveActor(round,projected,input,dt,obstacles(round,floorLevel(p)),round.time+dt);
    updateElevation(round,projected,0);return projected;
  }
  function heightStep(terrain,p,x,z,round){
    if(deckOf(terrain)){
      const feet=floorY(terrain,p),head=feet+(p.status==="down"?.58:1.93);
      const tread=stairSurface(deckOf(terrain),x,z,p.stair);
      if(tread&&tread.height-feet>.34&&head>tread.height-.17)return false;
      const lift=deckOf(terrain).lift;
      if(p.stair!=null&&tread&&Math.abs(tread.height-feet)<.35)return true;
      // The top deck is above the shoulder of a player stepping off sideways.
      if(p.stair!=null&&!tread&&x!==p.x)return true;
      return !round||!houseDeck(round,x,z)||feet>=lift-.34||head<=lift-.22;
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
    if(bladeBusy(p))return null;
    if(p.pickup)return {type:"carry",i:p.pickup.id,label:"Подъём",hold:config.pickupTime};
    if(round.hatch?.open&&p.carry==null&&(mobile(p)||p.status==="down")&&!beingLifted(round,p)&&
      !p.fall&&!p.stun&&!p.vault&&!p.perkTravel&&!p.attackMode&&!droppingPallet(round,p)&&!p.mother?.perch&&!p.mother?.flight&&
      !p.mother?.charge&&!p.pulseCharge&&p.wipeUntil<=round.time&&sameLevel(p,round.hatch)&&sameHeight(round,p,round.hatch)&&
      dist(p,round.hatch)<1.53&&line(p,round.hatch,solid))
      return p.id?{type:"hatchExit",i:0,label:"Сбежать через люк",hold:0}:{type:"shutHatch",i:0,label:"Закрыть люк",hold:.85};
    if(!mobile(p)||droppingPallet(round,p)||p.stun>0||p.vault||p.perkTravel||p.mother?.perch||p.mother?.flight||p.mother?.charge>0||p.blade?.aim||p.blade?.lift||p.blade?.mode==="pull"||p.wipeUntil>round.time||p.pulseCharge>0||p.fall>0)return null;
    const at=(items,range,filter=()=>true)=>nearest(p,items,range,(e,i)=>filter(e,i)&&sameLevel(p,e)&&line(p,e,solid,e.status==="held"?posts[e.post]:e));
    const action=(item,type,label,hold=0)=>item&&({i:item.i,type,label,hold});
    if(p.id===0){
      if(p.carry!==null)return action(at(posts,2.2,(_,i)=>!round.players.some(a=>a.status==="held"&&a.post===i)),"hold","Запереть пленника",.45);
      const target=p.blindUntil>round.time?null:at(round.players,1.85,a=>a.status==="down"&&!a.fall&&sameHeight(round,p,a));
      if(target)return action(target,"carry","Поднять",config.pickupTime);
      const barrier=at(pallets,1.95,(_,i)=>round.pallets[i]==="fallen");
      if(barrier)return action(barrier,"break","Разбить заслон",1.45);
      const relay=at(relays,1.95,(_,i)=>!round.powered&&!round.relays[i].online&&!relayBlocked(round,i)&&round.relays[i].progress>.02&&!round.relays[i].regressing);
      if(relay)return action(relay,"damage","Повредить реле",1.25);
    }else{
      const ally=at(round.players,1.75,a=>!beingLifted(round,a)&&a.id!==p.id&&(a.status==="held"||a.status==="down"));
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
  function itemContext(round,p,solid=obstacles(round,floorLevel(p))){
    if(!p.item||p.item.charge<=1e-8||!skillIdle(round,p))return null;
    const reachable=e=>sameLevel(p,e)&&line(p,e,solid,e);
    if(p.item.kind==="flashlight")return {type:"flashlight",label:"Светить фонариком"};
    if(p.item.kind==="repairKit"){
      if(round.powered)return null;
      const relay=nearest(p,round.terrain.relays,1.95,(e,i)=>reachable(e)&&!round.relays[i].online&&!relayBlocked(round,i));
      return relay?{type:"repair",i:relay.i,hold:config.repairTime,label:"Чинить набором"}:null;
    }
    const ally=nearest(p,round.players,1.75,a=>!beingLifted(round,a)&&a.id>0&&a.id!==p.id&&(a.status==="down"||mobile(a)&&a.hp===1)&&reachable(a));
    if(ally)return {type:"heal",i:ally.i,hold:config.healTime,label:"Лечить аптечкой"};
    return p.hp===1?{type:"selfHeal",i:p.id,hold:config.healTime,label:"Лечить себя"}:null;
  }
  function down(round,p){
    Object.assign(p,{status:"down",hp:0,gesture:null,crouch:0,bleed:config.bleedTime,aid:0,action:"",amount:0,vault:null});
    event(round,"down",{a:p.id});
  }
  function leaveFixture(round,p,helper){
    const solid=obstacles(round,floorLevel(p)),block=solid.find(o=>o.fixture&&inside(p.x,p.z,o,.32));
    if(!block)return;
    const start=helper?Math.atan2(helper.x-block.x,helper.z-block.z):Math.PI;
    for(let i=0;i<32;i++){
      const a=start+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/16,dx=Math.sin(a),dz=Math.cos(a);
      const d=Math.min((block.w/2+.38)/Math.abs(dx),(block.d/2+.38)/Math.abs(dz));
      const x=block.x+d*dx,z=block.z+d*dz;
      if(!clearAt(x,z,solid)||p.level&&!houseDeck(round,x,z)||!line(block,{x,z},solid,block.fixture,.28))continue;
      p.x=x;p.z=z;return;
    }
    if(helper){p.x=helper.x;p.z=helper.z;}
  }
  function free(round,p,helper){
    if(p.status==="held")leaveFixture(round,p,helper);
    Object.assign(p,{status:"up",hp:1,detention:0,post:null,aid:0,invulnerable:4.5});
    event(round,"rescue",{a:p.id});
  }
  function markCellDeath(round,p,post){
    p.cellDeath={at:round.time,post};p.yaw=p.cameraYaw=Math.PI;
    p.gaitBlend=0;p.gesture=null;p.webbed=false;p.vault=null;p.crouch=0;
  }
  function out(round,p){
    if(p.status==="held"&&p.post!=null)markCellDeath(round,p,p.post);
    Object.assign(p,{status:"out",post:null,aid:0,action:"",amount:0});
    event(round,"out",{a:p.id});
  }
  const pulseLimit=hunter=>2+(hunter.upgrade==="morePower"?1:hunter.upgrade==="thousandHits"?hunter.pulseChain:0);
  function dashLength(hunter,step){
    if(step<=1)return config.pulseDuration*config.pulseSpeed;
    if(step===2)return config.followupDistance;
    return hunter.upgrade==="morePower"?6:Math.max(3,config.followupDistance-1.2*(step-2));
  }
  function attackShape(kind,distance){
    return kind==="lunge"
      ?{width:config.strikeWidth,reach:config.strikeReach,duration:config.lungeTime,speed:config.lungeSpeed}
      :{width:config.pulseWidth,reach:.10,duration:(distance??(kind==="pulse2"?config.followupDistance:config.pulseDuration*config.pulseSpeed))/config.pulseSpeed,speed:config.pulseSpeed};
  }
  function finishPulseSeries(round,hunter,contact,ended=round.time){
    if(hunter.upgrade==="thousandHits")hunter.pulseChain=contact?hunter.pulseChain+1:0;
    if(hunter.upgrade==="secretTactics"){
      if(contact)hunter.pulseChain=hunter.pulseChain===3?0:hunter.pulseChain+1;
      else if(hunter.pulseChain<3)hunter.pulseChain=0;
    }
    hunter.pulseStep=0;hunter.followupUntil=0;
    hunter.pulseReady=ended+config.pulseCooldown+(hunter.upgrade==="morePower"?2:0);
    hunter.abilitySlowUntil=ended+config.abilitySlowTime;
  }
  function finishAttack(round,hunter,contact,cancel=false){
    const type=hunter.attackMode;
    if(!type)return;
    const recovery=contact?config.wipeTime:type==="lunge"?config.strikeCooldown:.32;
    if(contact)hunter.wipeUntil=round.time+recovery;
    hunter.recovery={type:contact?"wipe":type,ended:round.time,duration:recovery};
    if(hunter.blade&&type==="lunge"){
      hunter.recovery.swingAge=config.lungeTime-hunter.attackTime;
      hunter.recovery.swingStop=hunter.cutAt||config.lungeTime;
    }
    hunter.cooldown=recovery;
    if(type!=="lunge"){
      if(!contact&&!cancel&&hunter.pulseStep<pulseLimit(hunter))hunter.followupUntil=round.time+config.followupWindow;
      else finishPulseSeries(round,hunter,contact);
    }else if(!contact)event(round,"miss");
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
    if(hunter.blade)hunter.blade.rare=false;
    hunter.cutAt=null;hunter.attackMode=type;hunter.attackYaw=type==="lunge"?aimLunge(round,hunter,solid):hunter.cameraYaw;
    if(type!=="lunge"){
      hunter.pulseStep=type==="pulse"?1:hunter.pulseStep+1;
      hunter.pulseDistance=dashLength(hunter,hunter.pulseStep);
      hunter.followupUntil=0;
    }
    hunter.attackTime=attackShape(type,type==="lunge"?undefined:hunter.pulseDistance).duration;
    hunter.attackVictims=[];hunter.recovery=null;hunter.pulseCharge=0;hunter.chargeMode="";
    if(type!=="lunge"){
      for(const actor of round.players.slice(1)){
        if(mobile(actor)&&close(hunter,actor,config.pulseRange)&&actor.noise>0)actor.reveal=3.5;
      }
    }
    event(round,type,{x:hunter.x,z:hunter.z,yaw:hunter.attackYaw,step:hunter.pulseStep});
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
  function recoverAbilityHit(round,hunter,type){
    // One recovery for simultaneous hits. A later impact refreshes the window.
    if(hunter.recovery?.type===type&&hunter.recovery.ended===round.time)return;
    const duration=config.abilityHitTime;
    hunter.wipeUntil=round.time+duration;
    hunter.recovery={type,ended:round.time,duration};
    // A projectile may land while the controller has already started another action.
    hunter.attackMode="";hunter.attackTime=0;hunter.pulseCharge=0;hunter.chargeMode="";
    hunter.action="";hunter.amount=0;hunter.pickup=null;hunter.executionCharge=0;hunter.executionTarget=null;
    hunter.perk.aiming=false;
  }
  function injure(round,victim,mode,forceDown=false){
    if(has(victim,"proximity"))victim.perk.fearUntil=round.time+20;
    if(has(victim,"combatAid"))victim.perk.combatAidReady=round.time+45;
    round.killerRevealed=true;
    const owner=round.players[0];
    if(owner.blade&&mode==="sword"&&owner.blade.count<4){
      if(++owner.blade.count===4)event(round,"steel");
    }
    if(mode==="motherDrop"&&owner.killer==="mother")recoverAbilityHit(round,owner,"clawWipe");
    if((mode==="rocket"||mode==="breachRocket")&&owner.killer==="prototype")recoverAbilityHit(round,owner,"barrelShake");
    victim.webClear=0;victim.webBrushing=false;
    victim.hp=forceDown?0:victim.hp-1;victim.noise=1.5;victim.hitUntil=round.time+.23;
    event(round,"hit",{a:victim.id,x:victim.x,z:victim.z,y:floorY(round.terrain,victim),mode});
    if(!victim.hp){
      down(round,victim);
      const hunter=round.players[0];
      if(has(hunter,"killstreak"))hunter.perk.streakUntil=round.time+4;
      if(has(hunter,"bloodRush")&&hunter.perk.bloodReady<=round.time){
        hunter.perk.bloodUntil=round.time+config.bloodRushDuration;
        hunter.perk.bloodReady=round.time+config.bloodRushCooldown;
        event(round,"bloodRush",{a:hunter.id});
      }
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
      if(clearAt(end.x,end.z,solid)&&heightStep(round.terrain,origin,end.x,end.z,round)){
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
    const mode=hunter.attackMode,strike=mode==="lunge",shape=attackShape(mode,strike?undefined:hunter.pulseDistance);
    // Tapping commits only to the initial swing. Releasing during the rush
    // uses a short follow-through. A held swing accelerates to full stride.
    const elapsed=shape.duration-hunter.attackTime;
    if(strike&&!hunter.bot&&!hunter.input.strikeHeld&&hunter.cutAt==null)
      hunter.cutAt=Math.min(shape.duration,Math.max(.16,elapsed+.086));
    const stop=strike?(hunter.cutAt??shape.duration):shape.duration;
    const span=Math.min(dt,Math.max(0,stop-elapsed));
    const speed=strike?shape.speed*(.55+.45*clamp((elapsed+span*.5)/.14,0,1)):shape.speed;
    const distance=span*speed;
    const previous=hunter.attackYaw,next=strike?aimLunge(round,hunter,solid):previous;
    const turn=Math.atan2(Math.sin(next-previous),Math.cos(next-previous));
    const segments=Math.max(1,Math.ceil(distance/.075),Math.ceil(Math.abs(turn)/.11));
    const step=distance/segments;
    for(let i=0;i<segments;i++){
      const yaw=previous+turn*(i+1)/segments,dx=Math.sin(yaw),dz=Math.cos(yaw);
      hunter.attackYaw=yaw;hunter.yaw=yaw;
      const origin={x:hunter.x,z:hunter.z,level:hunter.level,elevation:hunter.elevation},x=origin.x+dx*step,z=origin.z+dz*step;
      // Do not run past a target pressed against the controller during the wind-up.
      const winding=strike&&elapsed+span*(i+1)/segments<.069;
      if(winding&&round.players.slice(1).some(v=>mobile(v)&&!immune(round,v)&&dist(origin,v)<.46&&hitAvailable(round,origin,v,solid,dx,dz,0,shape.width)))continue;
      const free=clearAt(x,z,solid)&&heightStep(round.terrain,hunter,x,z,round);
      if(!free&&!strike){finishAttack(round,hunter,false,dashObstacle(round,hunter,origin,{x,z},solid));return;}
      if(free){hunter.x=x;hunter.z=z;hunter.moved=true;updateElevation(round,hunter,0);if(hunter.fall>0){finishAttack(round,hunter,false,true);return;}}
      if(winding)continue;
      let target=null,nearest=Infinity;
      for(const victim of round.players.slice(1)){
        if(!mobile(victim)||immune(round,victim)||hunter.attackVictims.includes(victim.id))continue;
        if(!hitAvailable(round,origin,victim,solid,dx,dz,shape.reach+(free?step:0),shape.width))continue;
        const distance=dist(origin,victim);
        if(distance<nearest){nearest=distance;target=victim;}
      }
      if(target){
        hunter.attackVictims.push(target.id);
        const lethal=!strike&&hunter.upgrade==="secretTactics"&&hunter.pulseChain===3;
        injure(round,target,mode,lethal);finishAttack(round,hunter,true);return;
      }
      if(!free){finishAttack(round,hunter,false);return;}
    }
    hunter.attackTime-=dt;
    if(elapsed+dt>=stop-1e-8)finishAttack(round,hunter,false);
  }
  function rocketAngles(hunter,breach){
    return breach&&hunter.upgrade==="logicalMultiplication"?[-Math.PI/6,0,Math.PI/6]:[0];
  }
  function fireRocket(round,hunter,mode){
    const pitch=hunter.cameraPitch??0;
    const y=floorY(round.terrain,hunter)+1.55,breach=mode==="breach";
    if(breach)hunter.breachAmmo--;
    hunter.rocketReady=round.time+config.rocketCooldown+(hunter.upgrade==="logicalMultiplication"?1:0);
    hunter.abilitySlowUntil=round.time+config.abilitySlowTime;
    hunter.pulseCharge=0;hunter.chargeMode="";
    hunter.recovery={type:breach?"breachShot":"rocketShot",ended:round.time,duration:.32};
    const phase=breach&&hunter.upgrade==="phaseTransition";
    for(const angle of rocketAngles(hunter,breach)){
      const direction=shotVec(hunter.cameraYaw+angle,pitch);
      round.rockets.push({id:++round.rocketSequence,x:hunter.x,y,z:hunter.z,...direction,breach,phase,phaseWall:null,readyAt:hunter.rocketReady,life:3});
    }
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
  function shotGeometry(round){
    const {windows,pallets}=round.terrain;
    return wallFragments(round).draw.concat(fixtureBoxes(round.terrain),windows,pallets.filter((_,i)=>round.pallets[i]==="fallen"));
  }
  function shotContact(round,a,b,survivors,ignoreWall=null,geometry=null){
    let contact=Infinity,wallHit=null,victimHit=null,kind="";
    const terrain=round.terrain,{windows,pallets}=terrain;
    const solid=geometry??shotGeometry(round);
    const at=(t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    if(deckOf(terrain)&&Math.abs(b.y-a.y)>.00001){
      const house=deckOf(terrain),t=(house.lift-a.y)/(b.y-a.y),p=at(t);
      if(t>=0&&t<=1&&p.x>=house.x0&&p.x<=house.x1&&p.z>=house.z0&&p.z<=house.z1&&
        !deckOpenings(round).some(o=>inside(p.x,p.z,o))){contact=t;kind=terrain.house?"floor":"gallery";}
    }
    for(const wall of solid){
      if(Math.abs(wall.x-a.x)>wall.w*.5+Math.abs(b.x-a.x)+.081||Math.abs(wall.z-a.z)>wall.d*.5+Math.abs(b.z-a.z)+.081)continue;
      if(ignoreWall!==null&&(wall===terrain.walls[ignoreWall]||wall.sourceIndex===ignoreWall))continue;
      const first=segmentEntry(a,b,wall,.08);
      if(first===null||first>=contact)continue;
      const base=wallBottom(terrain,wall);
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
      if(relative<.18||relative>1.91-.49*(victim.crouch||0))continue;
      contact=t;victimHit=victim;kind="victim";
    }
    return contact===Infinity?null:{...at(contact),t:contact,kind,wall:wallHit,victim:victimHit};
  }

  function visibilityVolumes(round){
    const terrain=round.terrain;
    return wallFragments(round).draw.concat(terrain.windows,
      terrain.pallets.filter((_,i)=>round.pallets[i]==="fallen"));
  }
  function wallBottom(terrain,w){
    return w.y??(w.kind==="stairRail"?surface(terrain,w.x,w.z):floorLevel(w)*(deckOf(terrain)?.lift??0));
  }
  function geometryContact(round,a,b,walls,padding=0,ignore=null){
    let best=null,depth=Infinity;
    for(const wall of walls){
      if(wall===ignore)continue;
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
  function auraOccluded(round,eye,target,walls=visibilityVolumes(round),ignore=null){
    const hit=geometryContact(round,eye,target,walls,0,ignore);
    return Boolean(hit&&hit.t<.998);
  }
  function survivorViewTarget(round,p){
    if(beingLifted(round,p)){
      const h=round.players[0],t=clamp((h.amount-.18)/.71,0,1),k=t*t*(3-2*t);
      return {x:p.x+(h.x+.55*Math.cos(h.yaw)-p.x)*k,y:floorY(round.terrain,p)+.34+1.21*k,z:p.z+(h.z-.55*Math.sin(h.yaw)-p.z)*k};
    }
    const carrier=p.status==="carried"?round.players[0]:null;
    const vault=p.vault,arc=vault?Math.sin(Math.PI*clamp(vault.time/vault.duration,0,1))*(vault.kind==="pallet"?.41:.62):0;
    const height=p.status==="down"?.34:carrier?1.55:1.41-.47*(p.crouch||0);
    const yaw=carrier?.yaw??p.cameraYaw??p.yaw;
    return {x:p.x+(carrier?Math.cos(yaw)*.54:0),y:floorY(round.terrain,carrier??p)+skillLift(p)+height+arc,z:p.z-(carrier?Math.sin(yaw)*.54:0)};
  }
  // The lens transform is shared by the hand rig, aiming reticle and server.
  function flashlightBeam(round,p){
    const yaw=p.cameraYaw??p.yaw,pitch=p.cameraPitch??0;
    const source=survivorViewTarget(round,p);
    const {dx,dy,dz}=shotVec(yaw,pitch);
    const start={x:p.x-.305*Math.cos(yaw)+.49*dx,
      y:source.y-.053+.49*dy,z:p.z+.305*Math.sin(yaw)+.49*dz};
    const max=items.flashlight.range;
    const at=t=>({x:start.x+dx*t,y:start.y+dy*t,z:start.z+dz*t});
    const obstructed=cameraClearance(round,source,start,.013)<.999;
    const length=obstructed?0:max*cameraClearance(round,start,at(max),.008);
    const hunter=round.players[0],az=hunter.cameraYaw??hunter.yaw,hx=Math.sin(az),hz=Math.cos(az);
    const offset=hunter.mother?.50:.39;
    const duck=hunter.pickup?Math.sin(Math.PI*hunter.amount)*(hunter.mother?.12:.31):0;
    const face={x:hunter.x+hx*(offset+duck*.45),y:floorY(round.terrain,hunter)+skillLift(hunter)+(hunter.mother?1.05:hunter.killer==="prototype"?2.13:2.26)-duck,z:hunter.z+hz*(offset+duck*.45)};
    const x=face.x-start.x,y=face.y-start.y,z=face.z-start.z,along=x*dx+y*dy+z*dz;
    const frontal=(-x*hx-z*hz)>Math.hypot(x,z)*.20;
    const aimed=frontal&&along>.12&&along<=length+.025&&Math.hypot(x-dx*along,y-dy*along,z-dz*along)<.24+along*.028&&
      cameraClearance(round,start,face,0)>.998;
    const visible=aimed?Math.min(length,along):length;
    return {start,end:at(visible),dx,dy,dz,length:visible,aimed};
  }
  function updateFlashlight(round,p,dt){
    const item=p.item,hunter=round.players[0],amount=Math.min(dt,item.charge*items.flashlight.duration);
    const {aimed}=flashlightBeam(round,p);
    item.focus=aimed&&!hunter.blade?.snatch&&hunter.blindUntil<=round.time?item.focus+amount:0;
    if(item.focus>=1-1e-8){
      hunter.blindUntil=round.time+2;flashRescue(round,hunter);item.focus=0;event(round,"blind",{a:p.id});
    }
    item.mode="flashlight";item.charge=Math.max(0,item.charge-amount/items.flashlight.duration);
  }
  function cameraVolume(a,b,box,y0,y1,radius){
    const flat=segmentEntry(a,b,box,radius);
    if(flat===null)return 1;
    const t=zRange(a.y,b.y,y0-radius,y1+radius,flat);
    if(t===null)return 1;
    return inside(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,box,radius+.00002)?t:1;
  }
  const cameraCache=new WeakMap();
  function cameraGeometry(round){
    const terrain=round.terrain,geometry=wallFragments(round).draw;
    const palletKey=round.pallets.join("|"),deckKey=(round.floorHoles??[]).map(h=>h.x+":"+h.z+":"+h.w+":"+h.d).join("|");
    const cached=cameraCache.get(terrain);
    if(cached?.geometry===geometry&&cached.palletKey===palletKey&&cached.deckKey===deckKey)return cached.boxes;
    const boxes=[];
    const add=(x,z,w,d,y0,y1)=>boxes.push({x,z,w,d,y0,y1});
    for(const wall of geometry){
      if(wall.kind==="houseRail"||wall.kind==="stairRail")continue;
      const y=wallBottom(terrain,wall),cap=wall.kind==="crate"?.11:wall.kind==="machine"?.27:.025;
      add(wall.x,wall.z,wall.w+.08,wall.d+.08,y,y+(wall.h??.60)+cap);
    }
    const base=fixture=>floorLevel(fixture)*(deckOf(terrain)?.lift??0);
    for(const window of terrain.windows){
      const y=base(window),{x,z,w,d,axis}=window;
      add(x,z,w+.055,d+.055,y,y+1.04);add(x,z,w,d,y+2.55,y+2.98);
      for(const side of [-1,1])add(x+(axis==="z"?side*w*.48:0),z+(axis==="x"?side*d*.48:0),
        axis==="z"?.075:w+.02,axis==="x"?.075:d+.02,y+.91,y+2.71);
    }
    terrain.pallets.forEach(({x,z,w,d,axis,level},i)=>{
      const y=base({level}),across=axis==="z",span=across?w:d;
      if(round.pallets[i]==="fallen")add(x,z,across?span:.87,across?.87:span,y+.12,y+.40);
      if(round.pallets[i]==="ready")add(x-(across?span/2-.16:0),z-(across?0:span/2-.16),across?.22:1.13,across?1.13:.22,y+.07,y+1.91);
    });
    for(const relay of terrain.relays){
      const y=base(relay);add(relay.x,relay.z,1.85,1.60,y,y+1.49);
      add(relay.x,relay.z-.19,.94,.36,y+1.48,y+1.79);
    }
    for(const post of terrain.posts){
      const {x,z}=post,y=base(post);
      add(x,z+.01,1.70,1.64,y,y+.20);add(x,z+.57,1.31,.16,y+.14,y+2.29);
      add(x,z+.11,1.60,1.42,y+2.20,y+2.44);
      for(const side of [-1,1])add(x+side*.69,z+.05,.19,1.21,y+.18,y+2.22);
    }
    for(const lamp of terrain.lamps??[]){
      add(lamp.x,lamp.z,.18,.18,0,4.52);
      add(lamp.x,lamp.z,.65,.65,0,.097);
    }
    const {house,saloon}=terrain;
    if(house){
      const holes=deckOpenings(round);
      const split=(lo,hi,axis,size)=>[...new Set([lo,hi,...holes.flatMap(o=>[
        clamp(o[axis]-o[size]/2,lo,hi),clamp(o[axis]+o[size]/2,lo,hi)])])].sort((a,b)=>a-b);
      const xs=split(house.x0,house.x1,"x","w"),zs=split(house.z0,house.z1,"z","d");
      for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
        const w=xs[i]-xs[i-1],d=zs[j]-zs[j-1],x=xs[i]-w/2,z=zs[j]-d/2;
        if(!holes.some(h=>inside(x,z,h)))add(x,z,w,d,house.lift-.22,house.lift);
      }
      add((house.x0+house.x1)/2,(house.z0+house.z1)/2,house.x1-house.x0+.56,house.z1-house.z0+.52,6.02,6.34);
      for(const stair of house.stairs){
        const d=(stair.bottom-stair.top)/15;
        for(let i=0;i<15;i++){
          const y=house.lift*(15-i)/15,z=stair.top+(i+.50)*d;
          add(stair.x,z,stair.half*2-.11,d+.005,y-.17,y);
        }
      }
    }
    if(saloon){
      const {x,w,north,loftEnd,south,lift,stairsEnd,stairs}=saloon;
      add(x,(north+loftEnd)/2,w-.20,loftEnd-north+.09,lift-.16,lift);
      add(x,(north+loftEnd)/2,w+.96,loftEnd-north+1,6.34,6.86);
      add(x,south+1.17,w+.57,2.52,3.41,3.57);
      for(const mid of stairs){
        const d=(stairsEnd-loftEnd)/14;
        for(let i=0;i<14;i++){
          const z=loftEnd+(i+.50)*d,y=lift*(14-i)/14;
          add(mid,z,2.80,d+.012,y-.17,y);
          for(const side of [-1,1])add(mid+side*1.42,z,.17,d+.03,y+.78,y+.98);
        }
      }
    }
    cameraCache.set(terrain,{geometry,palletKey,deckKey,boxes});return boxes;
  }
  function cameraClearance(round,a,b,radius=.18){
    const terrain=round.terrain;
    let limit=1;
    for(const box of cameraGeometry(round)){
      if(Math.max(a.y,b.y)<box.y0-radius||Math.min(a.y,b.y)>box.y1+radius)continue;
      limit=Math.min(limit,cameraVolume(a,b,box,box.y0,box.y1,radius));
    }
    for(const [i,gate] of terrain.gates.entries()){
      const x=gate.x+(gate.edge==="west"?-.72:.72),open=round.gates[i]?.progress??0;
      limit=Math.min(limit,cameraVolume(a,b,{x,z:gate.z,w:.34,d:3.30},.045+2.85*open,2.895+2.85*open,radius));
    }
    const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    for(let i=1;i<=16;i++){
      const t=limit*i/16,point=at(t);
      if(point.y>=radius)continue;
      let lo=limit*(i-1)/16,hi=t;
      for(let j=0;j<6;j++){
        const mid=(lo+hi)/2,test=at(mid);
        if(test.y<radius)hi=mid;else lo=mid;
      }
      limit=lo;break;
    }
    return limit;
  }
  function motherPath(round,start,end,arc,walls){
    let a={...start,y:start.y+.41};
    for(let i=1;i<=9;i++){
      const t=i/9,b={x:start.x+(end.x-start.x)*t,z:start.z+(end.z-start.z)*t,
        y:start.y+(end.y-start.y)*t+.41+Math.sin(Math.PI*t)*arc};
      if(geometryContact(round,a,b,walls,.23))return false;
      a=b;
    }
    return true;
  }
  function motherGround(round,x,z,ceiling){
    const {terrain}=round,house=deckOf(terrain);
    let level=0,y=0;
    const tread=house&&stairSurface(house,x,z);if(tread&&ceiling>=tread.height+.30)y=tread.height;
    if(house&&ceiling>=house.lift+.30&&x>house.x0+.36&&x<house.x1-.36&&z>house.z0+.36&&z<house.z1-.36&&
      !deckOpenings(round).some(o=>inside(x,z,o,.23))){level=1;y=house.lift;}
    return y<ceiling+.12&&clearAt(x,z,obstacles(round,level),.36)?{x,y,z,level}:null;
  }
  function motherTarget(round,p,yaw,pitch){
    if(!p.mother||p.mother.flight||p.carry!==null||!p.mother.perch&&p.mother.readyAt>round.time)return null;
    const cfg=config.mother,walls=visibilityVolumes(round).concat(fixtureBoxes(round.terrain)),perch=p.mother.perch;
    const start={x:p.x,y:floorY(round.terrain,p),z:p.z};
    const aim={...start,y:start.y+cfg.eye},vec=shotVec(yaw,pitch);
    if(!perch){
      const ray={x:aim.x+vec.dx*cfg.wallRange,y:aim.y+vec.dy*cfg.wallRange,z:aim.z+vec.dz*cfg.wallRange};
      const hit=geometryContact(round,aim,ray,walls);
      if(!hit?.wall||!["wall","boundary","lintel","tank","machine","cactus","boulder","tree","crate","barrel","wagon","hedge","rock"].includes(hit.wall.kind))return null;
      const {wall,x,z,y,base}=hit;
      const edgeX=Math.abs(Math.abs(x-wall.x)-wall.w/2),edgeZ=Math.abs(Math.abs(z-wall.z)-wall.d/2);
      if(Math.min(edgeX,edgeZ)>.04){
        // Aiming down onto the top of a low prop lands the spider on its lid.
        if(Math.abs(y-base-wall.h)>.04||!["tank","machine","boulder","crate","barrel","wagon","rock"].includes(wall.kind))return null;
        const end={x,z,y,level:wall.level??0,nx:-Math.sin(yaw),nz:-Math.cos(yaw),hitY:y,hitX:x,hitZ:z,mode:"climb"};
        return motherPath(round,start,end,.35,walls)?end:null;
      }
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
    m.perch=null;m.height=null;m.telegraph=null;m.readyAt=round.time+config.mother.cooldown;p.elevation=f.end.y;
    event(round,"motherImpact",{x:p.x,y:f.end.y,z:p.z,radius:config.mother.radius});
    if(p.upgrade==="inMyWeb")round.webAreas.push({x:p.x,z:p.z,y:f.end.y,until:round.time+15});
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
    if(!able||!m.perch&&m.readyAt>round.time){m.charge=0;m.telegraph=null;p.chargeMode="";return Boolean(m.perch);}
    const mode=m.perch?"drop":"climb",needed=m.perch?cfg.dropPrepare:cfg.wallPrepare;
    p.chargeMode=mode;m.charge=Math.min(needed,m.charge+dt);
    const fire=m.charge+1e-8>=needed&&(confirm||p.bot);
    if(!m.perch&&!fire)return false;
    const end=motherTarget(round,p,input.yaw,input.pitch);
    m.telegraph=m.perch?end:null;
    if(fire){
      if(end){
        const start={x:p.x,y:floorY(round.terrain,p),z:p.z};
        m.flight={start,end,duration:mode==="climb"?cfg.wallFlight:cfg.dropFlight,elapsed:0,arc:mode==="climb"?.08:.52};
        m.height=start.y;m.charge=0;m.perch=null;m.telegraph=null;p.chargeMode="";p.action="";p.amount=0;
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
      p.webbed=false;p.webClear=0;p.poisonRemaining=null;p.threadStart=null;
      event(round,"webClear",{a:p.id,x:p.x,z:p.z});
    }
  }
  function webZoneAt(round,p,time=round.time){
    const y=floorY(round.terrain,p);
    return (round.webAreas??[]).some(area=>area.until>time&&Math.abs(area.y-y)<.75&&dist(area,p)<=config.mother.radius);
  }
  function onWebThread(round,p,time=round.time){
    const y=floorY(round.terrain,p);
    return (round.webThreads??[]).some(([x,z,a,b,height,at])=>{
      if(time-at>=20||Math.abs(height-y)>.74||Math.abs(a-p.x)>1.3||Math.abs(b-p.z)>1.3)return false;
      const dx=a-x,dz=b-z;
      const t=clamp(((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz||1),0,1);
      return Math.hypot(p.x-x-dx*t,p.z-z-dz*t)<=.54;
    });
  }
  function layWebThread(round,p,oldX,oldZ){
    if(!p.webbed||!mobile(p)||p.fall>0){p.threadStart=null;return;}
    const y=floorY(round.terrain,p);
    let point=p.threadStart;
    if(!point||Math.abs(point.y-y)>.65||Math.hypot(point.x-oldX,point.z-oldZ)>1.3){
      point=p.threadStart={x:oldX,z:oldZ,y};
    }
    if(dist(point,p)<.64)return;
    const compact=n=>Math.round(n*100)/100;
    round.webThreads.push([point.x,point.z,p.x,p.z,y,round.time].map(compact));
    p.threadStart={x:p.x,z:p.z,y};
  }
  function updatePoison(round,p,dt){
    if(p.poisonRemaining===null||!live(p)||!p.webbed||round.chaseTarget===p.id)return;
    p.poisonRemaining=Math.max(0,p.poisonRemaining-dt);
    if(p.poisonRemaining>1e-8||!mobile(p)||immune(round,p))return;
    p.poisonRemaining=null;
    injure(round,p,"webPoison");event(round,"webPoison",{a:p.id});
  }
  function rocketCut(round,hit){
    if(!hit)return null;
    if(hit.kind==="floor")return floorCut(round,hit.x,hit.z);
    if(hit.kind==="wall"&&hit.wall.kind==="wall")return wallCut(round,hit.x,hit.z,hit.wall);
    return null;
  }
  function breachPreview(round,hunter,yaw,pitch){
    const vec=shotVec(yaw,pitch),a={x:hunter.x,y:floorY(round.terrain,hunter)+1.55,z:hunter.z};
    const b={x:a.x+vec.dx*125,y:a.y+vec.dy*125,z:a.z+vec.dz*125};
    const hit=shotContact(round,a,b,false);
    if(!hit)return null;
    const cut=rocketCut(round,hit);
    const result={hit,cut,protectedRelay:hit.kind==="floor"&&!cut};
    if(cut?.type==="wall"&&hunter.upgrade==="phaseTransition"){
      const next=shotContact(round,hit,b,false,cut.wall);
      result.next=rocketCut(round,next);
    }
    return result;
  }
  function breachPreviews(round,hunter,yaw,pitch){
    return rocketAngles(hunter,true).map(angle=>breachPreview(round,hunter,yaw+angle,pitch));
  }
  function applyBreach(round,hit,cut){
    const {x,y,z}=hit;
    if(cut.type==="floor"){
      round.floorHoles.push(cut);
      event(round,"breach",{x,y,z,floor:true});
    }else{
      round.breaches.push({wall:cut.wall,from:cut.from,to:cut.to});
      event(round,"breach",{x,y,z,wall:cut.wall});
    }
  }
  function rocketMiss(round,rocket){
    const hunter=round.players[0];
    if(hunter.upgrade==="fearOfMissing"&&hunter.rocketReady===rocket.readyAt){
      hunter.rocketReady=Math.max(round.time,rocket.readyAt-config.rocketCooldown*.30);
    }
  }
  function advanceRockets(round,dt){
    const active=[];
    for(const rocket of round.rockets){
      const distance=config.rocketSpeed*Math.min(dt,rocket.life);
      const b={x:rocket.x+rocket.dx*distance,y:rocket.y+rocket.dy*distance,z:rocket.z+rocket.dz*distance};
      let hit=shotContact(round,rocket,b,true,rocket.phaseWall),cut=rocket.breach?rocketCut(round,hit):null;
      if(cut?.type==="wall"&&rocket.phase&&rocket.phaseWall===null){
        applyBreach(round,hit,cut);
        event(round,"rocketImpact",{x:hit.x,y:hit.y,z:hit.z,breach:true});
        rocket.phaseWall=cut.wall;
        hit=shotContact(round,hit,b,true,rocket.phaseWall);
        cut=rocketCut(round,hit);
      }
      if(hit||b.x<.6||b.x>width-.6||b.z<.6||b.z>depth-.6||b.y<=.03||b.y>20){
        const {x,y,z}=hit??b;
        if(hit?.kind==="victim")injure(round,hit.victim,rocket.breach?"breachRocket":"rocket");
        else{
          if(cut)applyBreach(round,hit,cut);
          rocketMiss(round,rocket);
        }
        event(round,"rocketImpact",{x,y,z,breach:rocket.breach});continue;
      }
      Object.assign(rocket,b);rocket.life-=dt;
      if(rocket.life>0)active.push(rocket);else rocketMiss(round,rocket);
    }
    round.rockets=active;
  }
  function beingLifted(round,p){return round.players[0].pickup?.id===p.id;}
  function liftTick(round,h){
    const lift=h.pickup,v=round.players[lift.id];
    if(h.stun>0||v.status!=="down"||h.fall>0||v.fall>0){
      h.pickup=null;h.action="";h.amount=0;return;
    }
    h.action="carry"+v.id;h.amount=clamp((round.time-lift.at)/config.pickupTime,0,1);
    h.yaw=h.cameraYaw=lift.yaw;
    h.cameraPitch=0;
    if(h.amount<1-1e-8)return;
    h.carry=v.id;h.pickup=null;h.action="";h.amount=0;
    Object.assign(v,{status:"carried",struggle:0,action:"",amount:0,stair:null,fall:0});
    event(round,"carry",{a:v.id});
  }
  function flashRescue(round,h){
    const id=h.pickup?.id??h.carry;
    if(id==null)return;
    const victim=round.players[id];
    h.pickup=null;
    h.carry=id;
    // Use the ordinary escape landing and the same short grace period.
    victim.struggle=config.struggleTime;
    struggle(round,victim,h,0,obstacles(round,h.level),true);
  }
  function struggle(round,p,hunter,dt,solid,pressed){
    if(hunter.carry!==p.id||!pressed)return;
    p.struggle=Math.min(config.struggleTime,p.struggle+dt);
    if(p.struggle<config.struggleTime-1e-8)return;
    const yaw=hunter.yaw;
    Object.assign(p,{x:hunter.x,z:hunter.z,level:hunter.level,elevation:hunter.elevation,stair:hunter.stair,fall:hunter.fall});
    for(const offset of [Math.PI/2,-Math.PI/2,Math.PI,0]){
      const x=hunter.x+Math.sin(yaw+offset)*.98,z=hunter.z+Math.cos(yaw+offset)*.98;
      if(clearAt(x,z,solid)&&line(hunter,{x,z},solid)&&heightStep(round.terrain,hunter,x,z,round)&&
        (!deckOf(round.terrain)||hunter.level!==1||houseDeck(round,x,z))){
        p.x=x;p.z=z;break;
      }
    }
    updateElevation(round,p,0);
    hunter.carry=null;hunter.action="";hunter.amount=0;hunter.stun=Math.max(hunter.stun,1.8);
    p.status="up";p.hp=1;p.invulnerable=2.2;p.aid=0;p.struggle=0;p.boostUntil=0;
    event(round,"struggle",{a:p.id,x:p.x,z:p.z});
  }
  function spawnHatch(round){
    const t=round.terrain,deck=deckOf(t),solid=obstacles(round,0);
    // Reachable ground only. Exclude stair footprints, equipment, doors and all interaction pads.
    const stairs=(deck?.stairs??[]).map(s=>({x:s.x,z:(s.top+s.bottom)/2,w:s.half*2+.6,d:s.bottom-s.top+1.6}));
    const avoid=solid.concat(t.pallets,t.windows,stairs);
    const fixtures=[...t.posts,...t.relays,...t.gates,...t.lamps];
    const [x0,x1,z0,z1]=t.house?[23,81,8,76]:[3,width-3,3,depth-3];
    let state=Math.imul(round.hatchSeed^0x7ad31e49,0x9E3779B9)>>>0;
    state^=state>>>16;
    function next(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
    const start=t.gates[0];
    const pathSolid=stairs.length?solid.concat(stairs):solid;
    for(let i=0;i<650;i++){
      const x=Math.floor(x0+next()*(x1-x0))+.5,z=Math.floor(z0+next()*(z1-z0))+.5;
      const hatch={x,z,level:0,open:true,at:round.time};
      if(!clearAt(x,z,avoid,1.58)||fixtures.some(o=>dist(o,hatch)<3.05))continue;
      if(i<90&&round.players.some(a=>live(a)&&dist(a,hatch)<7))continue;
      const route=navigate(start,hatch,pathSolid);
      if(!route.length||dist(route.at(-1),hatch)>1.05)continue;
      round.hatch=hatch;event(round,"hatchOpen");return;
    }
  }
  function power(round){
    if(round.powered)return;
    round.powered=true;round.remaining=config.overtime;event(round,"power");
  }
  const soloWork=p=>has(p,"betterAlone")?.70:1;
  function repairRate(round,p,usingItem=false){return (1+(fearActive(round,p)?.10:0)+(lastRushActive(p)?.30:0)+(usingItem?.20:0))*soloWork(p);}
  function healRate(p,usingItem=false,self=false){return (self?.40:1+(has(p,"aid")?.25:0)+(usingItem?.50:0))*soloWork(p);}
  function interact(round,p,action,dt,solid,fresh,input,usingItem=false){
    const {type,i}=action,target=round.players[i];
    const {relays,pallets,windows,posts}=round.terrain;
    const point=type==="repair"?relays[i]:type==="gate"?round.terrain.gates[i]:type==="drop"?pallets[i]:
      type==="heal"||type==="rescue"?target:null;
    if(p.id){
      if(point&&dist(p,point)>.10)p.actionYaw=Math.atan2(point.x-p.x,point.z-p.z);
      else if(type==="selfHeal")p.actionYaw=p.yaw;
    }
    if(type==="repair"){
      const relay=round.relays[i];
      relay.regressing=false;relay.progress=clamp(relay.progress+dt*repairRate(round,p,usingItem)/config.repairTime,0,1);
      p.amount=relay.progress;p.noise=.4;
      if(relay.progress>=1&&!relay.online){
        relay.online=true;event(round,"repair",{i,level:relays[i].level??0,a:p.id,x:relays[i].x,z:relays[i].z});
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
    if(type==="heal"||type==="selfHeal"){
      const rate=healRate(p,usingItem,type==="selfHeal");
      target.aid=clamp(target.aid+dt*rate/config.healTime,0,1);p.amount=target.aid;
      if(target.aid>=1){target.aid=0;if(target.status==="down")free(round,target);else target.hp=2;event(round,"heal",{a:target.id});}
      return;
    }
    if(type==="carry"){
      if(!target||target.status!=="down"||p.blindUntil>round.time)return;
      if(p.followupUntil)finishPulseSeries(round,p,false);
      // Collect only a blade embedded in this victim, even before Ctrl is ready.
      if(p.blade?.mode==="stuck"&&p.blade.target===i){
        Object.assign(p.blade,{mode:"hand",target:null,ready:0,rare:false});
        event(round,"catchBlade",{x:p.x,z:p.z});
      }
      p.pickup={id:i,at:round.time-dt,yaw:dist(p,target)>.05?Math.atan2(target.x-p.x,target.z-p.z):p.yaw};
      p.perk.aiming=false;
      target.gaitBlend=0;target.running=false;
      liftTick(round,p);return;
    }
    if(!action.hold&&!fresh)return;
    const rate=p.id||type==="shutHatch"?1:interactionRate(round,p,type==='break'||type==='damage');
    p.amount=action.hold?clamp(p.amount+dt*rate/action.hold,0,1):1;
    if(p.amount<1)return;
    if(type==="drop"&&round.pallets[i]==="ready"){
      const slot=pallets[i];
      if(inside(p.x,p.z,slot,.35)){
        const beside=landing(p,slot,false);
        if(clearAt(beside.x,beside.z,solid))Object.assign(p,beside);
      }
      p.actionYaw=Math.atan2(slot.x-p.x,slot.z-p.z);
      p.palletGesture={started:round.time,until:round.time+config.palletDropTime,yaw:p.actionYaw};
      round.pallets[i]="dropping";
      round.palletDrops[i]={started:round.time,actor:p.id,yaw:p.actionYaw};
    }
    if(type==="window"||type==="pallet"){
      const slot=(type==="window"?windows:pallets)[i],end=landing(p,slot);
      if(clearAt(end.x,end.z,solid)){
        const fast=p.id>0&&!input.walk&&Math.hypot(input.move,input.strafe)>.1;
        p.vault={x:p.x,z:p.z,tx:end.x,tz:end.z,time:0,kind:type,fast,yaw:Math.atan2(end.x-p.x,end.z-p.z),
          duration:p.id?(type==="window"?(fast?config.windowFast:config.windowSlow):(fast?config.palletFast:config.palletSlow))/
            ((fearActive(round,p)?1.10:1)*(has(p,"betterAlone")?1.25:1)):1.05/interactionRate(round,p,true),
          window:type==="window"?i:null,epoch:p.id===round.chaseTarget?round.chaseEpoch:null};
        if(fast){p.noise=1.1;event(round,type==="window"?"fastWindow":"fastPallet",{i,level:slot.level??0,a:p.id,x:slot.x,z:slot.z});}
      }
    }
    if(type==="break"){
      const board=pallets[i];
      round.pallets[i]="broken";
      event(round,"break",{i,x:board.x,z:board.z,a:p.id});
    }
    if(type==="damage"){
      const relay=round.relays[i],blast=has(p,"blastModule")&&p.perk.blastUntil>round.time;
      relay.progress=Math.max(0,relay.progress-(blast?.25:.08));relay.regressing=true;
      if(blast){p.perk.blastUntil=0;event(round,"blastModule",{i,a:p.id});}
      event(round,"damage",{i});
    }
    if(type==="hold"&&p.carry!==null){
      const captive=round.players[p.carry];p.carry=null;
      captive.x=posts[i].x;captive.z=posts[i].z;captive.level=floorLevel(posts[i]);captive.elevation=captive.level*(deckOf(round.terrain)?.lift??0);captive.stages++;round.isolations++;captive.struggle=0;
      if(p.killer==="prototype"){p.breachAmmo++;event(round,"breachAmmo",{a:p.id});}
      if(has(p,"tokens"))p.perk.tokens++;
      if(has(p,"blastModule"))p.perk.blastUntil=round.time+45;
      event(round,"isolate",{i,level:posts[i].level??0,a:captive.id,x:posts[i].x,z:posts[i].z});
      for(const dead of round.players)if(dead.cellDeath?.post===i)dead.cellDeath=null;
      captive.yaw=captive.cameraYaw=Math.PI;
      if(captive.stages>=config.maxIsolations){markCellDeath(round,captive,i);out(round,captive);}
      else{
        captive.status="held";captive.post=i;captive.detention=config.detentionTime;
        event(round,"hold",{a:captive.id});
      }
    }
    if(type==="rescue")free(round,target,p);
    if(type==="shutHatch"&&round.hatch?.open){
      Object.assign(round.hatch,{open:false,closedAt:round.time});
      power(round);event(round,"hatchClosed");p.action="";p.amount=0;
    }
    if(type==="hatchExit"&&round.hatch?.open){
      p.status="escaped";p.gesture=null;p.action="";event(round,"hatchExit",{a:p.id});
    }
    if(type==="exit"){p.status="escaped";event(round,"exit",{a:p.id});}
    p.action="";p.amount=0;
  }
  function advancePallets(round){
    round.palletDrops.forEach((drop,i)=>{
      if(!drop)return;
      const age=round.time-drop.started;
      if(age+1e-8>=config.palletDropTime)round.palletDrops[i]=null;
      if(age+1e-8<config.palletImpactTime||round.pallets[i]!=="dropping")return;
      const p=round.players[drop.actor],hunter=round.players[0],barrier=round.terrain.pallets[i];
      const solid=obstacles(round,floorLevel(barrier));
      round.pallets[i]="fallen";event(round,"pallet",{i,level:barrier.level??0,a:p.id,x:barrier.x,z:barrier.z});p.noise=2;
      if(sameLevel(hunter,barrier)&&Math.abs(floorY(round.terrain,hunter)-floorY(round.terrain,barrier))<1.10&&
        !hunter.mother?.flight&&!hunter.mother?.perch&&close(hunter,barrier,2.15)&&line(barrier,hunter,solid)){
        hunter.stun=1.65;finishAttack(round,hunter,hunter.attackVictims.length>0);
        if(hunter.carry!==null){
          const captive=round.players[hunter.carry];
          hunter.carry=null;captive.x=hunter.x;captive.z=hunter.z;captive.level=hunter.level;captive.elevation=hunter.elevation;down(round,captive);
        }
      }
      const occupied=obstacles(round,floorLevel(barrier));
      for(const actor of round.players){
        if(actor.mother?.flight||actor.mother?.perch||!sameLevel(actor,barrier)||!inside(actor.x,actor.z,barrier,.34))continue;
        const side=landing(actor,barrier,false),other=landing(actor,barrier);
        const point=clearAt(side.x,side.z,occupied)?side:other;
        if(clearAt(point.x,point.z,occupied)){actor.x=point.x;actor.z=point.z;}
      }
    });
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

  function combatAidTarget(round,p,time=round.time){
    const target=round.players[round.chaseTarget];
    return p.id>0&&has(p,"combatAid")&&mobile(p)&&(p.perk.combatAidReady??0)<=time&&target?.status==="up"&&target.id!==p.id?target:null;
  }
  const aidPaths=new WeakMap();
  function combatAidRoute(round,p,ally,solid=obstacles(round,floorLevel(p))){
    const terrain=round.terrain,house=deckOf(terrain),upper=floorLevel(p)===1;
    const goal={x:ally.x,z:ally.z,y:floorY(terrain,ally)};
    const stair=p.stair==null?null:house?.stairs[p.stair];
    if(stair){
      const towardUpper=floorLevel(ally)===1;
      return [{x:stair.x,z:towardUpper?stair.top-.62:stair.bottom+.62,y:towardUpper?house.lift:0}];
    }
    const entrances=house&&!sameLevel(p,ally)?house.stairs.map(s=>({x:s.x,z:upper?s.top-.67:s.bottom+.67,y:upper?house.lift:0,stair:s})):null;
    const routeTarget=entrances?.sort((a,b)=>dist(p,a)+dist(ally,a)-dist(p,b)-dist(ally,b))[0]??goal;
    if(routeTarget.stair&&dist(p,routeTarget)<.91){
      const s=routeTarget.stair,z=upper?s.top+.87:s.bottom-.87;
      if(Math.abs(p.x-s.x)<.85)return [{x:s.x,z,y:house.lift*(s.bottom-z)/(s.bottom-s.top)}];
    }
    const spansDeck=(a,b)=>{
      if(!upper||!house)return true;
      const steps=Math.ceil(dist(a,b)/.65);
      for(let i=1;i<=steps;i++){
        const f=i/steps;
        if(!houseDeck(round,a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f))return false;
      }
      return true;
    };
    const visible=(a,b)=>line(a,b,solid,null,.34)&&spansDeck(a,b);
    if(visible(p,routeTarget))return dist(p,routeTarget)>.10?[routeTarget]:[];
    const holes=(round.floorHoles??[]).length;
    let cache=aidPaths.get(terrain);
    if(!cache){cache=new Map();aidPaths.set(terrain,cache);}
    let record=cache.get(p.id);
    if(!record||record.until<round.time||record.solid!==solid||record.holes!==holes||record.ally!==ally.id||
      dist(routeTarget,record.goal)>1.25||dist(p,record.start)>1.55){
      const points=navigate(p,routeTarget,solid,upper&&house?(x,z)=>houseDeck(round,x,z):null);
      const end=points.at(-1)??p;
      if(visible(end,routeTarget))points.push(routeTarget);
      record={until:round.time+.35,solid,holes,ally:ally.id,goal:routeTarget,start:{x:p.x,z:p.z},
        points:points.map(point=>({...point,y:point.y??(house?floorY(terrain,p):surface(terrain,point.x,point.z))}))};
      cache.set(p.id,record);
    }
    let index=record.points.findIndex(point=>dist(p,point)>.61&&visible(p,point));
    if(index<0)return [];
    for(let i=index+1;i<Math.min(index+5,record.points.length);i++)if(visible(p,record.points[i]))index=i;
    return record.points.slice(index);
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
    const h=p.level?deckOf(round.terrain):round.terrain.house;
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
      if(round.hatch?.open&&dist(p,round.hatch)<16)return round.hatch;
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
  const groundRoutes=new WeakMap();
  function groundSolids(terrain,solid){
    let result=groundRoutes.get(solid);
    if(!result){
      const deck=deckOf(terrain);
      const ramps=deck.stairs.map(({x,top,bottom,half})=>{
        const back=top+(bottom-top)*Math.max(0,1-2.36/deck.lift),end=bottom-.28;
        return {x,z:(back+end)/2,w:half*2,d:end-back};
      });
      result=solid.concat(ramps);groundRoutes.set(solid,result);
    }
    return result;
  }
  function botInput(round,p,solid,dt){

    const input=neutral();input.yaw=p.yaw;p.botAction=null;
    const prompt=context(round,p,solid);
    if(prompt?.type==="shutHatch"||prompt?.type==="hatchExit"){
      input.use=prompt.hold>0||!p.heldUse;return input;
    }
    const seekHatch=round.hatch?.open&&p.id&&(mobile(p)||p.status==="down");
    if(!mobile(p)&&!seekHatch)return input;
    const hunter=round.players[0],distance=dist(p,hunter);
    const danger=!seekHatch&&p.id>0&&botDanger(round,p,hunter,solid);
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
    if(allowExit||!seekHatch&&prompt&&(!p.id&&["hold","carry","break"].includes(prompt.type)||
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
      p.escapePlan=null;target=seekHatch?round.hatch:goal(round,p,solid);
      input.brush=p.id>0&&p.webbed;
    }
    if(!target)return input;
    const original=target;
    // Seek a clear working position at the rim, not the blocked centre of a machine.
    const fixture=original.status==="held"?round.terrain.posts[original.post]:original;
    const approachingFixture=sameLevel(p,fixture)&&solid.some(o=>o.fixture===fixture);
    if(approachingFixture){
      const bearing=Math.atan2(p.x-fixture.x,p.z-fixture.z);
      let best=Infinity;
      for(let j=0;j<12;j++){
        const a=bearing+Math.PI*j/6,q={x:fixture.x+1.56*Math.sin(a),z:fixture.z+1.56*Math.cos(a),level:p.level};
        if(!clearAt(q.x,q.z,solid,.35)||!line(q,fixture,solid,fixture)||p.level&&!houseDeck(round,q.x,q.z))continue;
        const score=dist(p,q)+(line(p,q,solid,null,.32)?0:4);
        if(score<best){best=score;target=q;}
      }
    }
    let changingFloor=false,crossing=false;
    if(deckOf(round.terrain)&&(!sameLevel(p,target)||p.stair!==null)){
      const stairs=deckOf(round.terrain).stairs,upper=floorLevel(p)===1;
      const plan=s=>({x:s.x,z:upper?s.top-.79:s.bottom+.79});
      const current=p.stair!==null?stairs[p.stair]:nearest(p,stairs.map(s=>({...s,...plan(s)})),120)?.value;
      if(current){
        changingFloor=true;
        const entry=plan(current);
        crossing=p.stair!==null||dist(p,entry)<1.07;
        target=crossing?{x:current.x,z:floorLevel(original)===0?current.bottom+.85:current.top-.85}:entry;
      }
    }
    if(!crossing&&!p.level&&deckOf(round.terrain)){
      const ramps=deckOf(round.terrain).stairs;
      const foot=ramps.find(s=>p.z>=s.bottom&&p.z<s.bottom+.24&&Math.abs(p.x-s.x)<=s.half+.2);
      if(foot&&!changingFloor)target={x:p.x,z:foot.bottom+1.28};
      solid=groundSolids(round.terrain,solid);
    }
    let waypoint=target;
    p.plan-=dt;
    const routeAvoid=!crossing&&!seekHatch&&p.id>0&&!danger&&sameHeight(round,p,hunter)&&hunter.carry===null&&distance<29&&dist(hunter,target)>5.5;
    const upper=Boolean(deckOf(round.terrain)&&p.level&&!changingFloor);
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
    input.move=close(p,target,approachingFixture?.09:.58)?0:1;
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
    if(p.blade){
      input.aim=p.blade.mode==="hand"&&!!original.id&&mobile(original)&&round.time>6&&
        (p.blade.count===4||dist(p,original)<12.4&&(dist(p,original)>3.25||p.blade.aim)&&sameHeight(round,p,original)&&line(p,original,solid));
      if(input.aim){
        input.yaw=Math.atan2(original.x-p.x,original.z-p.z);
        input.pitch=Math.atan2(config.sword.height*(dist(p,original)/config.sword.range)**2-.58,dist(p,original));
        input.hit=false;
      }
    }
    if(!p.id&&p.mother&&p.mother.readyAt<=round.time&&!input.hit&&p.carry===null&&!p.attackMode&&round.time>9&&sameHeight(round,p,original)&&dist(p,original)<15){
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
    round.trails.push([centi(x),centi(z),centi(yaw),round.time,kind,deckOf(round.terrain)?centi(floorY(round.terrain,actor)):null]);
  }
  function executionTarget(round,p,solid=obstacles(round,floorLevel(p))){
    if(p.blade&&(p.blade.mode!=='hand'||p.blade.lift>0)||p.id!==0||round.execution||round.result||!skillIdle(round,p)||p.mother?.charge||p.pulseCharge||p.blindUntil>round.time)return null;
    const remaining=round.players.slice(1).filter(ally=>live(ally)&&ally.status!=="held");
    if(remaining.length!==1)return null;
    const [target]=remaining;
    if(target.status!=="down"||target.fall||target.stair!=null||dist(p,target)>1.85||
      Math.abs(floorY(round.terrain,p)-floorY(round.terrain,target))>.43||blockedAttack(p,target,solid))return null;
    return target;
  }
  function prepareExecution(round,p,input,dt,solid,aim){
    const target=!aim&&(!input.use||p.bot)&&(input.strikeHeld||p.bot)?executionTarget(round,p,solid):null;
    if(!target){p.executionCharge=0;p.executionTarget=null;return false;}
    if(p.executionTarget!==target.id){p.executionCharge=0;p.executionTarget=target.id;}
    p.executionCharge=Math.min(config.executionHold,p.executionCharge+dt);
    p.action="execute";p.amount=p.executionCharge/config.executionHold;
    if(p.executionCharge+1e-8<config.executionHold)return true;
    const yaw=dist(p,target)>.15?Math.atan2(target.x-p.x,target.z-p.z):p.yaw;
    round.execution={at:round.time,victim:target.id,yaw,hx:p.x,hz:p.z,x:target.x,z:target.z,y:floorY(round.terrain,target)};
    p.yaw=yaw;p.action="";p.amount=0;p.executionCharge=0;p.executionTarget=null;p.gaitBlend=0;
    target.action="";target.amount=0;target.gaitBlend=0;
    round.chaseTarget=null;round.rockets=[];
    event(round,"execution",{a:target.id});
    return true;
  }
  // Cursed sword. The host resolves every hit and pull, including on stairs.
  function terrorRadius(kind){return kind==="prince"?40:32;}
  const boundVictim=(r,p)=>r.players[0].blade?.target===p.id;
  function inRift(r,p){
    if(r.scars?.some(a=>Math.abs(a.y-floorY(r.terrain,p))<.95&&dist(a,p)<=1.5))return true;
    return (r.rifts??[]).some(a=>{
      const x=p.x-a.x,z=p.z-a.z,u=x*a.dx+z*a.dz;
      return u>=0&&u<=a.length&&Math.abs(x*a.dz-z*a.dx)<=config.sword.half+1e-8;
    });
  }
  // Test the whole helmet footprint against the underside of each solid slab.
  function headroom(r,h,height){
    const deck=deckOf(r.terrain);
    if(!deck)return 4;
    const floor=floorY(r.terrain,h),pad=.34;
    if(h.x<deck.x0-.29-pad||h.x>deck.x1+.29+pad||h.z<deck.z0-.26-pad||h.z>deck.z1+.26+pad)return 4;
    let top=r.terrain.house?6.02:6.345;
    if(floor<deck.lift-.1){
      const open=deckOpenings(r).some(o=>Math.abs(h.x-o.x)+pad<o.w/2&&Math.abs(h.z-o.z)+pad<o.d/2);
      if(!open)top=deck.lift-(r.terrain.house?.22:.06);
      const tread=stairSurface(deck,h.x,h.z);
      if(tread&&tread.height>floor+1.93)top=Math.min(top,tread.height-.17);
    }
    return clamp(top-floor-height,0,4);
  }
  function princeLift(r,h){return headroom(r,h,2.81);}
  function skyLimit(r,p){
    return Math.min(2.1,headroom(r,p,({thing:2.52,prototype:2.62,mother:2.18,prince:2.81})[p.killer]??2.81));
  }
  function wrathEffect(round){
    const h=round.players[0],s=h.blade;
    if(!s||round.result)return 0;
    if(s.mode==="slam"||h.chargeMode==="wrath")return 1;
    const last=round.rifts?.at(-1);
    return last?clamp(1-(round.time-last.at)/2,0,1):0;
  }
  function markLanding(r,h,s){
    if(h.upgrade!=="motherLetter")return;
    const deck=deckOf(r.terrain),stair=deck&&stairSurface(deck,s.x,s.z);
    const y=deck&&houseDeck(r,s.x,s.z)&&s.y>=deck.lift-.04?deck.lift:
      stair&&stair.height<=s.y+.08?stair.height:0;
    if(!r.scars.some(a=>Math.abs(a.y-y)<.01&&dist(a,s)<.015))r.scars.push({x:s.x,z:s.z,y});
  }
  function ringSweep(r,h,s,from){
    if(h.upgrade!=="fatherRing")return;
    const dx=s.x-from.x,dz=s.z-from.z;
    for(const v of r.players.slice(1)){
      const bit=1<<v.id;
      if(s.contacts&bit||!mobile(v)||immune(r,v))continue;
      const floor=floorY(r.terrain,v)+skillLift(v),high=floor+1.91-.49*(v.crouch||0);
      // Clip the swept segment to the vertical extent first, including vertical recalls.
      const enter=zRange(from.y,s.y,floor+.02,high,0);
      if(enter==null)continue;
      const last=1-zRange(s.y,from.y,floor+.02,high,0);
      const u=clamp(((v.x-from.x)*dx+(v.z-from.z)*dz)/Math.max(1e-9,dx*dx+dz*dz),enter,last);
      if(Math.hypot(from.x+dx*u-v.x,from.z+dz*u-v.z)>config.bodyRadius+.14)continue;
      s.contacts|=bit;
      if(v.hp>1)injure(r,v,"ring");
      else v.ringUntil=r.time+4;
    }
  }
  function riftAxis(r,h,yaw=h.yaw){
    const dx=Math.sin(yaw),dz=Math.cos(yaw),house=r.terrain.house;
    const limit=(v,d,lo,hi)=>Math.abs(d)<1e-7?Infinity:((d>0?hi:lo)-v)/d;
    const end=Math.min(limit(h.x,dx,house?21:0,house?83:width),limit(h.z,dz,house?6:0,house?78:depth));
    return {x:h.x,z:h.z,dx,dz,end:Math.max(0,end)};
  }
  function swordStart(r,h,yaw=h.yaw,pitch=h.cameraPitch){
    const v=shotVec(yaw,clamp(pitch??0,-.49,.50)),speed=config.sword.speed;
    return {x:h.x,z:h.z,y:floorY(r.terrain,h)+config.sword.height,vx:speed*v.dx,vy:speed*v.dy,vz:speed*v.dz};
  }
  // One ballistic integrator for the server and the local aiming guide.
  function swordStep(r,s,dt,geometry){
    const {speed,range,height}=config.sword,g=2*height*(speed/range)**2;
    const ground=(s.vy+Math.sqrt(s.vy*s.vy+2*g*Math.max(0,s.y)))/g;
    const span=Math.min(dt,ground);
    const b={x:s.x+s.vx*span,z:s.z+s.vz*span,y:ground<=dt?0:s.y+s.vy*span-.5*g*span*span};
    const hit=shotContact(r,s,b,true,null,geometry),point=hit??b;
    s.vy-=g*span*(hit?.t??1);
    s.x=point.x;s.z=point.z;s.y=point.y;
    if(hit)return hit;
    if(ground<=dt||s.x<0||s.z<0||s.x>width||s.z>depth)return {kind:"ground"};
    return null;
  }
  function swordPath(r,h,yaw=h.yaw,pitch=h.cameraPitch){
    const s=swordStart(r,h,yaw,pitch),points=[[s.x,s.y,s.z]],geometry=shotGeometry(r);
    let hit=null;
    for(let i=0;i<165&&!hit;i++){
      hit=swordStep(r,s,1/30,geometry);
      points.push([s.x,s.y,s.z]);
    }
    return {points,kind:hit?.kind};
  }
  function bladeLocked(p){
    const s=p.blade;
    return !!s&&(!!s.snatch||s.mode==="slam"||s.mode==="landed");
  }
  function bladeBusy(p){
    const s=p.blade;
    return !!s&&(bladeLocked(p)||s.mode==="pull"||s.mode==="back"||s.mode==="catch"||s.mode==="wind");
  }
  // The returning sword is tracked by its grip. Both renderers use this exact hand socket.
  const catchGrip=Object.freeze([.325,1.52,.83]);
  function returnTarget(r,h){
    const [x,y,z]=catchGrip,c=Math.cos(h.yaw),s=Math.sin(h.yaw);
    return {x:h.x+x*c+z*s,y:floorY(r.terrain,h)+y,z:h.z+z*c-x*s};
  }
  function startReturn(r,h){
    const s=h.blade,goal=returnTarget(r,h);
    s.contacts=0;
    const origin={x:s.x,y:s.y,z:s.z};
    const floor=s.mode==="land"&&s.impact==="ground";
    const axis=floor?[s.vx*.008,-1,s.vz*.008]:[s.vx,s.mode==="land"?s.vy:-3,s.vz];
    const length=Math.hypot(...axis)||1;
    s.returnAxis=axis.map(v=>v/length);
    const inset=s.mode==="land"?2.21-2.67*.4:1.32;
    s.x-=s.returnAxis[0]*inset;s.y-=s.returnAxis[1]*inset;s.z-=s.returnAxis[2]*inset;
    ringSweep(r,h,s,origin);
    // Roll once in the authoritative simulation, before the flight. Clients never roll.
    s.rare=Math.random()<.01;
    s.mode="back";s.target=null;s.returnAt=r.time;
    s.returnDistance=Math.hypot(goal.x-s.x,goal.y-s.y,goal.z-s.z);
  }
  function endPrinceLocks(r,h){
    const s=h.blade,t=r.time,c=config.sword;
    if(s.snatch&&(h.carry!==s.snatch.id||t-s.snatch.at>=c.snatchTime-1e-8))s.snatch=null;
    if(s.mode==="catch"&&t-s.caught>=c.inspectTime-1e-8)s.mode="hand";
    if(s.rare&&s.mode==="hand"&&t-s.caught>=c.rareTime-1e-8)s.rare=false;
    if(s.mode==="landed"&&t-s.impactAt>=c.stagger-1e-8)s.mode="hand";
    if(h.recovery&&t-h.recovery.ended>=h.recovery.duration-1e-8)h.recovery=null;
  }
  function seize(r,h,v){
    const s=h.blade;
    if(h.stun||h.blindUntil>r.time||h.pickup||h.carry!==null||h.fall||h.vault||h.perkTravel||
       dist(h,v)>config.sword.grab||!sameLevel(h,v)||Math.abs(floorY(r.terrain,h)-floorY(r.terrain,v))>.64||
       blockedAttack(h,v,obstacles(r,floorLevel(h))))return false;
    s.snatch={id:v.id,at:r.time,x:v.x,y:floorY(r.terrain,v),z:v.z,down:v.status==="down",yaw:h.yaw,victimYaw:v.yaw};
    Object.assign(s,{mode:"hand",target:null});
    Object.assign(h,{carry:v.id,action:"",amount:0,executionTarget:null,executionCharge:0});
    Object.assign(v,{status:"carried",hp:0,action:"",amount:0,aid:0,stair:null,fall:0,boostUntil:0,
      struggle:0,gesture:null,crouch:0,running:false,webBrushing:false,webClear:0,gaitBlend:0});
    event(r,"carry",{a:v.id,prince:true});
    return true;
  }
  function princeInput(r,h,input,confirm,released,dt){
    const s=h.blade,t=r.time;
    const free=!h.stun&&!h.attackMode&&!h.vault&&!h.pickup&&!h.perkTravel&&h.carry===null&&!h.fall&&t>=h.wipeUntil&&h.cooldown<=0;
    const call=input.recallPress>(s.recallPress??0)||input.crouch&&!s.ctrl||h.bot;
    s.recallPress=Math.max(s.recallPress??0,input.recallPress??0);
    s.ctrl=!!input.crouch;
    if(bladeLocked(h)||s.mode==="catch"||s.mode==="back"||s.mode==="pull")return;
    if(s.mode==="wind"){
      if(h.stun||h.carry!==null||h.pickup||h.vault||h.perkTravel){
        s.mode="hand";s.aim=0;s.queued=false;h.chargeMode="";
      }else if(t-s.windAt>=config.sword.throwTime-1e-8){
        Object.assign(s,swordStart(r,h),{mode:"fly",ready:t+4,cast:t,wrath:false,rest:t+1,aim:0});
        h.chargeMode="";event(r,"throwBlade");
      }
      return;
    }
    if(free&&call&&t+1e-7>=s.ready&&["land","stuck"].includes(s.mode)){
      if(s.target)s.mode="pull";
      else startReturn(r,h);
      s.called=t;
      event(r,"recall");
    }
    const rage=s.count===4;
    if(free&&s.mode==="hand"&&input.aim&&!released&&!input.use&&s.rest<=t){
      s.rare=false;
      s.aim=Math.min(1,s.aim+dt/(rage?.48:.29));h.chargeMode=rage?"wrath":"blade";
      s.queued||=confirm||h.bot;
      if(rage)s.lift=Math.min(princeLift(r,h)*s.aim,s.lift+dt*4/.48);
      if(s.queued&&s.aim>.9999){
        if(rage){
          Object.assign(s,{mode:"slam",cast:t,wrath:true,count:0,fromLift:s.lift,
            axis:riftAxis(r,h),impactAt:t+config.sword.fallTime,rest:t+config.sword.fallTime+config.sword.stagger+config.sword.ramp});
        }else{
          Object.assign(s,{mode:"wind",windAt:t,queued:false,aim:1});
          return;
        }
      }else return;
    }
    s.aim=0;s.queued=false;h.chargeMode="";
  }
  function advancePrince(r,dt){
    const h=r.players[0],s=h.blade,t=r.time;
    if(!s)return;
    if(s.mode==="slam"){
      const u=clamp((t-s.cast)/config.sword.fallTime,0,1);
      s.lift=s.fromLift*(1-u*u);
      if(t>=s.impactAt-1e-8){
        s.mode="landed";s.lift=0;
        if(h.upgrade==="newGrip")s.count=2;
        r.rifts.push({...s.axis,at:s.impactAt,length:0,hits:0});
        event(r,"wrath",{x:h.x,z:h.z});
      }
    }else if(!s.aim)s.lift=Math.max(0,s.lift-dt*9);
    if(s.lift>0)s.lift=Math.min(s.lift,princeLift(r,h));
    if(s.mode==="fly"){
      const hit=swordStep(r,s,dt);
      if(hit?.kind==="victim"){
        const v=hit.victim;s.mode="stuck";s.target=v.id;
        injure(r,v,"sword");
      }else if(hit){
        s.mode="land";s.impact=hit.kind;s.hitAt=t;markLanding(r,h,s);
      }
    }
    const v=r.players[s.target];
    if(v){
      if(!["up","down"].includes(v.status)||beingLifted(r,v)){
        if(s.mode==="pull")startReturn(r,h);else{s.target=null;s.mode="land";}
      }else{
        if(s.mode==="pull"){
          const d=dist(v,h),step=Math.min(config.sword.pull*clamp(config.sword.pullTime-(t-s.called),0,dt),Math.max(0,d-.72))/Math.max(.01,d);
          if(!v.vault&&!v.perkTravel&&!v.fall&&!immune(r,v)){
            move(v,(h.x-v.x)*step,(h.z-v.z)*step,obstacles(r,floorLevel(v)),r.terrain,r);
            updateElevation(r,v,0);
            if(!v.fall)seize(r,h,v);
          }

        }
        s.x=v.x;s.z=v.z;s.y=floorY(r.terrain,v)+(v.status==="down"?.26:1.07-.4*v.crouch);
        if(s.mode==="pull"&&t-s.called>=config.sword.pullTime-1e-7)startReturn(r,h);
      }
    }
    if(s.mode==="back"){
      const goal=returnTarget(r,h),dx=goal.x-s.x,dy=goal.y-s.y,dz=goal.z-s.z;
      const k=Math.min(1,config.sword.returnSpeed*dt/Math.max(.001,Math.hypot(dx,dy,dz)));
      const from={x:s.x,y:s.y,z:s.z};
      s.x+=k*dx;s.z+=k*dz;s.y+=k*dy;
      ringSweep(r,h,s,from);
      if(k===1){
        s.mode="catch";s.caught=t;s.target=null;
        event(r,"catchBlade",{x:h.x,z:h.z});
      }
    }
    for(const a of r.rifts){
      if(a.length>=a.end)continue;
      const last=a.length;a.length=Math.min(a.end,last+config.sword.wave*clamp(t-a.at,0,dt));
      for(const v of r.players.slice(1)){
        if(!mobile(v)||immune(r,v)||a.hits&(1<<v.id))continue;
        const x=v.x-a.x,z=v.z-a.z,u=x*a.dx+z*a.dz;
        if(u>=last-.001&&u<=a.length&&Math.abs(x*a.dz-z*a.dx)<=config.sword.half+1e-8){
          a.hits|=1<<v.id;injure(r,v,"rift",true);
        }
      }
    }
  }
  function heartbeatStrength(round,p){
    if(!p?.id||p.status!=="up"||round.execution||round.result)return 0;
    if(round.chaseTarget===p.id||innerFearActive(round,p))return 1;
    const h=round.players[0];
    const distance=Math.hypot(p.x-h.x,p.z-h.z,floorY(round.terrain,p)-floorY(round.terrain,h));
    return clamp(1-distance/terrorRadius(round.killer),0,1);
  }
  function isolationVictory(round){
    let held=0,escaped=0;
    for(let i=1;i<round.players.length;i++){
      const p=round.players[i];
      if(p.status==="held")held++;
      else if(p.status==="escaped")escaped++;
      else if(live(p))return false;
    }
    if(!held)return false;
    for(const v of round.players.slice(1))if(v.status==="held"&&v.post!=null)markCellDeath(round,v,v.post);
    round.result={time:round.time,winner:"killer",reason:"isolation",escaped,held};
    round.chaseTarget=null;
    return true;
  }
  // Negative match time is reserved for presentation. Timers, bots and perks start at zero.
  function beginMatch(...args){
    const r=api.create(...args);
    r.time=-config.introTime;
    return r;
  }
  function step(round,dt){
    if(round.result)return;
    if(round.time<0){
      round.time+=dt;
      if(round.time< -1e-8)return;
      round.time=0;return;
    }
    round.time+=dt;
    if(round.execution){
      const ended=round.execution.at+config.executionDuration;
      if(round.time+1e-8>=ended){
        round.time=ended;
        for(const actor of round.players.slice(1))if(live(actor))out(round,actor);
        round.result={escaped:round.players.filter(actor=>actor.status==="escaped").length,time:round.time,executed:round.execution.victim};
      }
      return;
    }
    if(isolationVictory(round))return;
    advancePallets(round);
    let solid;
    const hunter=round.players[0],survivors=round.players.slice(1);
    if(round.webAreas.length)round.webAreas=round.webAreas.filter(area=>area.until>round.time);
    if(round.webThreads.length)round.webThreads=round.webThreads.filter(thread=>round.time-thread[5]<20);
    const startX=hunter.x,startZ=hunter.z,priorCharge=hunter.chargeMode;
    if(hunter.blade)endPrinceLocks(round,hunter);
    if(hunter.followupUntil&&round.time>=hunter.followupUntil)finishPulseSeries(round,hunter,false,hunter.followupUntil);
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
      const wasLighting=p.item?.mode==="flashlight";
      if(p.item)p.item.mode="";
      if(p.fall>0){
        if(p.blade){p.blade.aim=0;p.blade.queued=false;}
        p.chargeMode="";p.pulseCharge=0;
        p.executionCharge=0;p.executionTarget=null;
        updateWeb(round,p,null,dt,true);
        if(p.mother){p.mother.telegraph=null;p.mother.charge=0;}
        p.perk.aiming=false;p.action="";p.amount=0;
        if(!p.bot&&live(p)&&p.status!=="held"){
          p.cameraYaw=p.input.yaw;p.cameraPitch=p.input.pitch;
          if(!p.id)p.yaw=p.input.yaw;
          const airborneLevel=floorY(round.terrain,p)>=deckOf(round.terrain).lift-.32?1:0;
          p.moved=moveActor(round,p,p.input,dt,obstacles(round,airborneLevel));
        }
        updateElevation(round,p,dt);continue;
      }
      for(const field of ["stun","cooldown","dash","reveal","invulnerable","noise"])p[field]=Math.max(0,p[field]-dt);
      if(p.status==="held"){p.detention-=dt;if(p.detention<=0)out(round,p);}
      if(beingLifted(round,p)){p.moved=false;continue;}
      if(p.status==="down"){p.bleed-=dt;if(p.bleed<=0)out(round,p);}
      const input=p.bot?botInput(round,p,solid,dt):p.input;
      if(!p.mother)input.pitch=clamp(input.pitch,-.49,.50);
      if(p.item&&(!input.itemHeld||!skillIdle(round,p)))p.item.focus=0;
      if(p.id){
        const ready=mobile(p)&&!p.vault&&!p.perkTravel&&!droppingPallet(round,p)&&!p.stun&&!input.use&&!input.brush;
        const low=ready&&input.crouch?1:0;
        p.crouch+= (low-p.crouch)*(1-Math.exp(-dt*18));
        if(!ready||input.itemHeld||p.gesture&&p.gesture.until<=round.time)p.gesture=null;
        if(input.gestureSeq>p.gestureSeq){
          p.gestureSeq=input.gestureSeq;
          if(ready&&!input.itemHeld&&input.gesture){
            const duration=[0,1.55,1.45,1.5,2.85][input.gesture];
            p.gesture={kind:input.gesture,at:round.time,until:round.time+duration,yaw:input.yaw};
          }
        }
      }
      const fresh=input.use&&!p.heldUse;p.heldUse=input.use;p.moved=false;
      const strike=input.strikePress>p.strikePress||input.hit;
      const confirm=input.confirmPress>p.confirmPress;
      p.strikePress=Math.max(p.strikePress,input.strikePress??0);
      p.confirmPress=Math.max(p.confirmPress,input.confirmPress??0);
      const released=input.aimRelease>p.aimRelease;
      p.aimRelease=Math.max(p.aimRelease,input.aimRelease??0);
      const aim=p.blade?(input.aim&&p.blade.mode==="hand"?"blade":""):p.killer==="prototype"&&input.breachAim?"breach":input.aim?(p.killer==="prototype"?"rocket":"dash"):"";
      if(!p.blade&&!p.mother&&(!aim||aim!==p.chargeMode||released||p.stun>0||p.vault||p.carry!==null)){p.pulseCharge=0;p.chargeMode="";}
      if(p.gaitBlend<=.001)p.gaitMode="idle";
      if(p.status==="carried"){updateWeb(round,p,input,dt,true);if(!hunter.blade?.snatch)struggle(round,p,hunter,dt,solid,p.bot||input.use);continue;}
      if(!live(p)||p.status==="held"){updateWeb(round,p,input,dt,true);continue;}
      if(!p.id&&p.pickup){liftTick(round,p);continue;}
      if(!p.id)p.yaw=input.yaw;
      p.cameraYaw=input.yaw;p.cameraPitch=input.pitch;
      if(!p.id){
        const release=input.skillRelease>p.skillRelease;
        const press=input.skillPress>p.skillPress;
        p.skillRelease=Math.max(p.skillRelease,input.skillRelease??0);
        p.skillPress=Math.max(p.skillPress,input.skillPress??0);
        const ready=skillIdle(round,p)&&skyReady(round,p)&&!aim&&!p.blade?.lift&&!["wind","pull"].includes(p.blade?.mode);
        if(ready&&release&&(p.perk.aiming||press))startSkill(round,p,'sky',input.yaw);
        p.perk.aiming=ready&&input.skillHeld&&!p.perkTravel;
      }
      if(p.blade){
        princeInput(round,p,input,confirm,released,dt);
        if(bladeLocked(p)){
          p.yaw=p.blade.snatch?.yaw??Math.atan2(p.blade.axis.dx,p.blade.axis.dz);
          p.gaitBlend=0;p.perk.aiming=false;p.amount=0;p.action="";continue;
        }
      }
      if(boundVictim(round,p)&&hunter.blade.mode==="pull"&&!p.vault&&!p.perkTravel){
        p.action="";p.amount=0;p.running=false;p.gesture=null;continue;
      }
      if(droppingPallet(round,p)&&mobile(p)){updateWeb(round,p,input,dt,true);p.action="";p.amount=0;continue;}
      if(p.perkTravel){updateWeb(round,p,input,dt,true);advanceSkill(round,p,dt,solid);continue;}
      if(p.vault){
        updateWeb(round,p,input,dt,true);
        const v=p.vault;v.time+=dt;
        const t=clamp(v.time/v.duration,0,1);
        const travel=p.id?t*t*(3-2*t):t;
        p.x=v.x+(v.tx-v.x)*travel;p.z=v.z+(v.tz-v.z)*travel;
        if(t===1||round.terrain.windows[v.window]?.variant!=="balcony")updateElevation(round,p,0);
        if(t===1){
          if(v.window!==null&&p.id===round.chaseTarget&&v.epoch===round.chaseEpoch&&round.windowLocks[v.window]<=round.time){
            if(++round.vaultCounts[v.window]===3){
              round.windowLocks[v.window]=round.time+config.windowLockTime;
              round.vaultCounts[v.window]=0;
            }
          }
          completeVault(round,p,v.window);
          if(p.id){p.yaw=v.yaw;p.vaultLandUntil=round.time+.19;p.vaultLandYaw=v.yaw;}
          p.vault=null;
        }
        continue;
      }
      if(!p.id&&(!skillIdle(round,p)||!input.strikeHeld&&!p.bot)){p.executionCharge=0;p.executionTarget=null;}
      if(p.stun>0){updateWeb(round,p,input,dt,true);if(p.mother){p.mother.charge=0;p.mother.telegraph=null;p.chargeMode="";}p.action="";p.amount=0;continue;}
      if(!p.id&&prepareExecution(round,p,input,dt,solid,aim)){if(round.execution)return;continue;}
      if(p.mother&&prepareMother(round,p,input,dt,confirm,released))continue;
      if(!p.id&&p.carry===null&&p.wipeUntil<=round.time){
        if(!p.attackTime){
          const followup=p.followupUntil>round.time;
          const ready=p.killer==="prototype"?p.rocketReady<=round.time&&(aim!=="breach"||p.breachAmmo>0):
            followup||(p.pulseReady<=round.time&&p.cooldown<=0);
          if(p.blade){
            if(!aim&&!p.blade.aim&&p.blade.mode==='hand'&&strike&&p.cooldown<=0&&!p.blade.lift&&round.time-p.blade.cast>.55)startAttack(round,p,'lunge',solid);
          }else if(aim&&ready&&!p.mother){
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
      const selectedItem=input.itemHeld?itemContext(round,p,solid):null;
      const normalAction=input.use&&!bladeBusy(p)&&!p.blade?.lift&&!p.blade?.aim&&p.blade?.mode!=="pull"?(p.botAction??context(round,p,solid)):null;
      const itemWork=selectedItem&&selectedItem.type!=="flashlight"?selectedItem:null;
      const action=itemWork??normalAction;
      if(p.item){
        if(selectedItem?.type==="flashlight"&&!(action&&(action.hold||fresh))&&!input.brush){
          if(!wasLighting)event(round,"torchClick",{a:p.id,x:p.x,z:p.z,y:floorY(round.terrain,p)});
          updateFlashlight(round,p,dt);
        }
        else p.item.focus=0;
      }
      if(action&&(action.hold||fresh)){
        updateWeb(round,p,input,dt,true);
        const key=action.type+action.i;
        if(p.action!==key){p.action=key;p.amount=0;}
        let duration=dt;
        if(itemWork){
          const {type,i}=itemWork,repair=type==="repair",self=type==="selfHeal",item=p.item;
          const budget=self?items.medkit.selfDuration:items[item.kind].duration;
          const remaining=repair?1-round.relays[i].progress:1-round.players[i].aid;
          const rate=repair?repairRate(round,p,true)/config.repairTime:healRate(p,true,self)/config.healTime;
          duration=Math.min(dt,item.charge*budget,(remaining+1e-10)/rate);
          item.mode=type;item.charge=Math.max(0,item.charge-duration/budget);
        }
        interact(round,p,action,duration,solid,fresh,input,Boolean(itemWork));
        if((action.type==="hold"||action.type==="exit")&&isolationVictory(round))return;
        solid=obstacles(round);continue;
      }
      p.action="";p.amount=0;
      const prevX=p.x,prevZ=p.z;
      p.moved=moveActor(round,p,input,dt,solid);
      updateWeb(round,p,input,dt,false);
      p.running=p.id>0&&mobile(p)&&p.moved&&!input.walk;
      updateElevation(round,p,dt);
      if(p.id&&p.moved&&hunter.upgrade==="thinThread")layWebThread(round,p,prevX,prevZ);
      if(p.moved)p.gaitBlend=Math.min(1,p.gaitBlend+dt*13);
      if(!p.id&&p.moved){
        // Keep foot placement tied to distance even as a controller speeds up or slows down.
        const stride=p.killer==="mother"?2.60:p.killer==="prototype"?3.02:3.18;
        p.gaitPhase=(p.gaitPhase+Math.hypot(p.x-prevX,p.z-prevZ)/stride*Math.PI*2)%(Math.PI*2);
      }
      if(p.id&&p.moved){
        p.gaitMode=p.status==="down"?"crawl":input.walk?"walk":"run";
        const length=p.gaitMode==="crawl"?.63:p.gaitMode==="walk"?1.17:1.75;
        const distance=Math.hypot(p.x-prevX,p.z-prevZ);
        p.gaitPhase=(p.gaitPhase+distance/length*Math.PI*2)%(Math.PI*2);
        const heading=Math.atan2(p.x-prevX,p.z-prevZ),delta=heading-p.yaw;
        p.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*17));
        p.yaw=Math.atan2(Math.sin(p.yaw),Math.cos(p.yaw));
        p.gaitAngle=heading-p.yaw;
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
    if(hunter.blade?.mode==="hand"&&hunter.blade.rare&&
      (hunter.action||hunter.pickup||hunter.vault||hunter.perkTravel||hunter.stun))hunter.blade.rare=false;
    // Keep the edge across network snapshots, even if a quick release is coalesced.
    if(hunter.chargeMode&&hunter.chargeMode!==priorCharge)
      hunter.chargeCue={mode:hunter.chargeMode,at:round.time};
    advancePrince(round,dt);
    if(round.rockets.length)advanceRockets(round,dt);
    const previousTarget=round.chaseTarget;
    updateChase(round,obstacles(round,floorLevel(hunter)),startX,startZ);
    if(round.chaseTarget!==previousTarget){round.chaseEpoch++;round.vaultCounts.fill(0);}
    for(const p of survivors){
      if(p.poisonRemaining!==null)updatePoison(round,p,dt);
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
      const captive=round.players[hunter.carry];captive.x=hunter.x;captive.z=hunter.z;captive.level=hunter.level;captive.elevation=hunter.elevation;
    }
    for(const relay of round.relays)if(relay.regressing)relay.progress=Math.max(0,relay.progress-dt*.009);

    if(round.remaining!==null){
      round.remaining=Math.max(0,round.remaining-dt);
      if(!round.remaining)survivors.filter(live).forEach(p=>out(round,p));
    }
    if(isolationVictory(round))return;
    if(!round.hatch&&survivors.filter(live).length===1)spawnHatch(round);
    if(survivors.every(p=>!live(p)))round.result={escaped:survivors.filter(p=>p.status==="escaped").length,time:round.time};
  }
  function input(raw={}){
    const number=(key,lo,hi)=>typeof raw?.[key]==="number"&&Number.isFinite(raw[key])?clamp(raw[key],lo,hi):0;
    return {move:number("move",-1,1),strafe:number("strafe",-1,1),yaw:number("yaw",-10000,10000),pitch:number("pitch",-1.45,1.45),
      use:raw?.use===true,itemHeld:raw?.itemHeld===true,brush:raw?.brush===true,hit:raw?.hit===true,strikeHeld:raw?.strikeHeld===true,aim:raw?.aim===true,breachAim:raw?.breachAim===true,
      strikePress:Math.floor(number("strikePress",0,1e8)),confirmPress:Math.floor(number("confirmPress",0,1e8)),
      skillHeld:raw?.skillHeld===true,skillPress:Math.floor(number('skillPress',0,1e8)),skillRelease:Math.floor(number('skillRelease',0,1e8)),
      aimRelease:Math.floor(number("aimRelease",0,1e8)),recallPress:Math.floor(number("recallPress",0,1e8)),crouch:raw?.crouch===true,gesture:Math.floor(number("gesture",0,4)),gestureSeq:Math.floor(number("gestureSeq",0,1e8)),walk:raw?.walk===true||raw?.crouch===true};
  }
  function view(round){
    return {time:round.time,soundtrack:round.soundtrack,rifts:round.rifts,scars:round.scars,execution:round.execution,isolations:round.isolations,killerRevealed:round.killerRevealed,seed:round.seed,map:round.map,killer:round.killer,webAreas:round.webAreas,webThreads:round.webThreads,rockets:round.rockets,breaches:round.breaches,floorHoles:round.floorHoles,players:round.players.map(({input,route,routeKey,plan,botMotion,botAction,botClimb,escapePlan,failedGoal,lastObstacle,heldUse,lastSeen,memoryTime,patrol,stepDistance,leftFoot,nextBlood,threadStart,attackVictims,strikePress,confirmPress,aimRelease,invulnerable,aid,noise,dash,...p})=>p),
      relays:round.relays,pallets:round.pallets,palletDrops:round.palletDrops,gates:round.gates,hatch:round.hatch,powered:round.powered,
      windowLocks:round.windowLocks,killerWindow:round.killerWindow,trails:round.trails,chaseTarget:round.chaseTarget,remaining:round.remaining,result:round.result,events:round.events.filter(item=>round.time-item.time<=config.alertLife+.25)};
  }
  const api={config,beginMatch,wrathEffect,skyLimit,princeLift,bladeLocked,bladeBusy,catchGrip,returnTarget,swordPath,riftAxis,terrorRadius,boundVictim,inRift,heartbeatStrength,names,hunters,upgrades,upgradeInfo,pulseLimit,dashLength,webZoneAt,onWebThread,items,itemContext,flashlightBeam,cameraClearance,survivorViewTarget,motherTarget,auraOccluded,visibilityVolumes,bloodRushActive,lastRushActive,innerFearActive,heroesFor,skills,has,relayBlocked,windowLockUntil,fearActive,skyReady,skillLanding,skillLift,combatAidTarget,combatAidRoute,generate,surface,floorY,deckOpenings,breachPreview,breachPreviews,profile,lobbySettings,droppingPallet,executionTarget,hunterName,hunterSpeed,wallFragments,create,step,input,view,context,predictPosition,dist,obstacles,clearAt,line,attackShape};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.ShiftEngine=api;
})(globalThis);





