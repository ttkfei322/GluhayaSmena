/* Positional effects, ambient scores, and controller-specific chase music. */
(function(root){
  "use strict";
  class Soundscape{
    constructor(ctx){
      this.ctx=ctx;this.relays=new Map();this.score=null;this.bed=null;this.grain=null;
      this.shots=new Set();this.nextGroan=new Map();this.nextWeb=new Map();
      this.masterBus=ctx.createGain();this.effectsBus=ctx.createGain();this.musicBus=ctx.createGain();
      this.effectsBus.connect(this.masterBus);
      this.muffle=ctx.createGain();this.musicBus.connect(this.muffle);
      this.low=ctx.createBiquadFilter?.();
      if(this.low){
        this.low.type="lowpass";this.low.frequency.value=ctx.sampleRate*.48;this.low.Q.value=.35;
        this.muffle.connect(this.low);this.low.connect(this.masterBus);
      }else this.muffle.connect(this.masterBus);
      this.masterBus.connect(ctx.destination);
      this.ambience="campfire";this.tracks=new Map();
    }
    volume(mix,instant=false){
      const now=this.ctx.currentTime;
      for(const [key,bus] of [["master",this.masterBus],["effects",this.effectsBus],["music",this.musicBus]]){
        const level=mix[key];
        if(instant)bus.gain.setValueAtTime(level,now);else bus.gain.setTargetAtTime(level,now,.035);
      }
    }
    voice(bus,start,hz,endHz,duration,volume,type,attack=.012){
      const ctx=this.ctx,osc=ctx.createOscillator(),env=ctx.createGain();
      osc.type=type;osc.frequency.setValueAtTime(hz,start);
      osc.frequency.exponentialRampToValueAtTime(endHz,start+duration);
      env.gain.setValueAtTime(.0001,start);
      env.gain.exponentialRampToValueAtTime(volume,start+Math.min(attack,duration*.60));
      env.gain.exponentialRampToValueAtTime(.0001,start+duration);
      osc.connect(env);env.connect(bus);osc.start(start);osc.stop(start+duration+.01);
      osc.onended=()=>{osc.disconnect();env.disconnect();};
    }
    spatial(place,listener,yaw,duration){
      const ctx=this.ctx,pan=ctx.createStereoPanner();
      const dx=place.x-listener.x,dz=place.z-listener.z;
      pan.pan.value=.85*(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(.5,Math.hypot(dx,dz));
      pan.connect(this.effectsBus);this.shots.add(pan);
      setTimeout(()=>{if(this.shots.delete(pan))pan.disconnect();},Math.ceil(duration*1000)+180);
      return pan;
    }
    alert(entry,listener,yaw){
      const ctx=this.ctx,t=ctx.currentTime,pan=this.spatial(entry,listener,yaw,1);
      const volume=.62+.38/(1+Math.hypot(entry.x-listener.x,entry.z-listener.z)/15);
      const note=(delay,a,b,length,gain,wave)=>this.voice(pan,t+delay,a,b,length,gain*volume,wave);
      // A shared sharp attack carries across the map. The tail identifies the action.
      note(0,198,54,.22,.38,"triangle");
      if(entry.type==="repair"){
        note(.035,380,580,.30,.23,"sawtooth");note(.23,768,760,.48,.22,"sine");
      }else if(entry.type==="isolate"){
        note(.03,138,88,.43,.28,"sawtooth");note(.17,620,242,.48,.16,"triangle");
      }else{
        const wood=entry.type!=="fastWindow";
        note(.016,wood?338:1080,wood?72:236,.19,.23,"square");
        note(.095,wood?165:730,wood?56:410,.23,.17,"triangle");
      }
    }
    wounded(round,listener,yaw){
      const ctx=this.ctx,now=ctx.currentTime;
      for(const actor of round.players.slice(1)){
        const d=Math.hypot(actor.x-listener.x,actor.z-listener.z);
        if(actor.status!=="up"||actor.hp!==1||d>=12){this.nextGroan.delete(actor.id);continue;}
        if(!this.nextGroan.has(actor.id))this.nextGroan.set(actor.id,now+.20+actor.id*.08);
        if(now<this.nextGroan.get(actor.id))continue;
        this.nextGroan.set(actor.id,now+(actor.moved?2.45:3.35)+.38*Math.sin(round.time+actor.id));
        const pan=this.spatial(actor,listener,yaw,.9),osc=ctx.createOscillator(),gain=ctx.createGain();
        const pitch=91+actor.id*12,volume=.18*(1-d/12)**1.35;
        osc.type="sawtooth";osc.frequency.setValueAtTime(pitch*.88,now);
        osc.frequency.linearRampToValueAtTime(pitch*1.14,now+.19);osc.frequency.exponentialRampToValueAtTime(pitch*.71,now+.68);
        gain.gain.setValueAtTime(.0001,now);gain.gain.linearRampToValueAtTime(volume,now+.12);
        gain.gain.exponentialRampToValueAtTime(.0001,now+.73);
        const throat=ctx.createBiquadFilter();throat.type="bandpass";throat.Q.value=1.6;
        throat.frequency.setValueAtTime(540,now);throat.frequency.linearRampToValueAtTime(330,now+.62);
        osc.connect(throat);throat.connect(gain);gain.connect(pan);osc.start(now);osc.stop(now+.74);
        osc.onended=()=>{osc.disconnect();throat.disconnect();gain.disconnect();};
      }
    }
    strongHeartbeat(strength=1){
      const ctx=this.ctx,start=ctx.currentTime;
      this.voice(this.effectsBus,start,79,40,.135,.22*strength,"sine");
      this.voice(this.effectsBus,start+.132,68,37,.104,.125*strength,"triangle");
    }
    roar(killer){
      const ctx=this.ctx,start=ctx.currentTime,seconds=.86;
      const noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*seconds),ctx.sampleRate);
      const samples=noise.getChannelData(0);
      let previous=0;
      for(let i=0;i<samples.length;i++){
        previous=previous*.68+(Math.random()*2-1)*.32;
        samples[i]=previous*(.68+.32*Math.sin(i/ctx.sampleRate*66));
      }
      const origin=ctx.createBufferSource(),throat=ctx.createBiquadFilter(),volume=ctx.createGain();
      origin.buffer=noise;throat.type="bandpass";throat.Q.value=.72;
      const tone=killer==="mother"?82:killer==="prototype"?51:63;
      throat.frequency.setValueAtTime(tone*4.8,start);throat.frequency.exponentialRampToValueAtTime(tone*2,start+seconds);
      volume.gain.setValueAtTime(.0001,start);volume.gain.exponentialRampToValueAtTime(.42,start+.14);
      volume.gain.exponentialRampToValueAtTime(.0001,start+seconds);
      origin.connect(throat);throat.connect(volume);volume.connect(this.effectsBus);origin.start(start);
      this.voice(this.effectsBus,start,tone*1.35,tone,seconds,.13,"sawtooth");
      this.voice(this.effectsBus,start+.05,tone*.88,tone*.78,seconds*.78,.16,"triangle");
      origin.onended=()=>{origin.disconnect();throat.disconnect();volume.disconnect();};
    }
    webs(round,listener,yaw){
      const now=this.ctx.currentTime,E=root.ShiftEngine;
      for(const actor of round.players.slice(1)){
        const d=Math.hypot(E.dist(listener,actor),E.floorY(round.terrain,listener)-E.floorY(round.terrain,actor));
        if(!actor.webbed||actor.status!=="up"||d>=11){this.nextWeb.delete(actor.id);continue;}
        if(now<(this.nextWeb.get(actor.id)??0))continue;
        this.nextWeb.set(actor.id,now+1.50+.32*Math.sin(round.time*1.1+actor.id));
        const pan=this.spatial(actor,listener,yaw,.24),gain=.027*(1-d/11)**1.25;
        for(let i=0;i<4;i++)this.voice(pan,now+i*.027,520+i*94,190+i*41,.039,gain*(i%2?.54:.9),"triangle");
      }
    }
    princeImpact(entry,listener,yaw){
      const hit=entry.type==="wrath",distance=Math.hypot(entry.x-listener.x,entry.z-listener.z);
      const volume=Math.max(0,1-distance/(hit?52:12))**1.4;
      if(!volume)return;
      const bus=this.spatial(entry,listener,yaw,1.6),t=this.ctx.currentTime;
      if(hit){
        this.noise(bus,t,.27,.39*volume,510,1.05,.006);
        this.voice(bus,t,138,29,.59,.45*volume,"sine",.005);
        this.noise(bus,t+.055,.94,.33*volume,124,.95,.034);
      }
      this.metal(bus,t+.009,hit?184:430,(hit?.31:.13)*volume,hit?1.31:.33);
    }
    signal(kind){
      // Reuse the game's existing servo and metal impacts on the global effects bus.
      if(kind==="steel")this.metal(this.effectsBus,this.ctx.currentTime,546,.48,2.1);
      if(kind==="hatchOpen")this.metal(this.effectsBus,this.ctx.currentTime,215,.36,1.33);
    }
    hatchAudio(round,listener,yaw){
      const hatch=round.hatch,E=root.ShiftEngine;
      const d=hatch?.open?Math.hypot(E.dist(listener,hatch),E.floorY(round.terrain,listener)):Infinity;
      if(d>=16){
        if(this.hatch){this.hatch.level.disconnect();this.hatch.pan.disconnect();this.hatch=null;}
        return;
      }
      const ctx=this.ctx,t=ctx.currentTime;
      if(!this.hatch){
        const pan=ctx.createStereoPanner(),level=ctx.createGain();
        level.gain.value=0;level.connect(pan);pan.connect(this.effectsBus);
        this.hatch={level,pan,next:t};
      }
      const row=this.hatch;
      row.pan.pan.setTargetAtTime(((hatch.x-listener.x)*Math.cos(yaw)-(hatch.z-listener.z)*Math.sin(yaw))/Math.max(.5,d),t,.078);
      row.level.gain.setTargetAtTime((1-d/16)**1.17,t,.064);
      if(t>=row.next){
        // Existing low machinery ambience, with overlapping tails for the vent.
        this.noise(row.level,t,4.2,.46,132,2.1,.64);row.next=t+.69;
      }
    }
    submerge(depth){
      if(this.depth===depth)return;
      const t=this.ctx.currentTime;
      this.depth=depth;
      this.muffle.gain.setTargetAtTime(1-.84*depth,t,.036);
      this.low?.frequency.setTargetAtTime(this.ctx.sampleRate*.48*(360/(this.ctx.sampleRate*.48))**depth,t,.038);
    }
    menuClick(){
      const now=this.ctx.currentTime;
      if(now-(this.clicked??-1)<.055)return;
      this.clicked=now;
      const bank=this.tracks.get("powers")?.buffer;
      if(!bank){this.voice(this.effectsBus,now,1070,390,.054,.084,"sine",.002);return;}
      const s=this.ctx.createBufferSource(),g=this.ctx.createGain();
      s.buffer=bank;s.playbackRate.value=1.55;g.gain.value=.29;
      s.connect(g);g.connect(this.effectsBus);
      s.onended=()=>{s.disconnect();g.disconnect();};s.start(now,.04,.245);
    }
    torchClick(entry,listener,yaw,terrain){
      const ctx=this.ctx,now=ctx.currentTime,own=listener.id===entry.a;
      const d=own?0:Math.hypot(entry.x-listener.x,entry.z-listener.z,entry.y-root.ShiftEngine.floorY(terrain,listener));
      if(d>=8)return;
      const bus=own?this.effectsBus:this.spatial(entry,listener,yaw,.15);
      const volume=(1-d/8)**1.35;
      const bank=this.tracks.get("powers")?.buffer;
      if(bank){
        // Isolate the switch detent and its snap-back from the mechanical recording.
        const s=ctx.createBufferSource(),g=ctx.createGain();
        s.buffer=bank;s.playbackRate.value=1.12;
        g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(.61*volume,now+.003);
        g.gain.setValueAtTime(.61*volume,now+.061);g.gain.linearRampToValueAtTime(0,now+.103);
        s.connect(g);g.connect(bus);s.onended=()=>{s.disconnect();g.disconnect();};
        s.start(now,.132,.117);
      }else this.noise(bus,now,.066,.54*volume,3680,.76,.002);
      this.voice(bus,now+.009,770,250,.044,.16*volume,"triangle",.001);
    }
    stopCharge(){
      const row=this.charge;if(!row)return;
      this.charge=null;
      row.gain.gain.setTargetAtTime(0,this.ctx.currentTime,.015);
      row.sources.forEach(s=>s.stop(this.ctx.currentTime+.07));

    }
    chargeSound(r,p,yaw){
      const ctx=this.ctx,E=root.ShiftEngine,h=r.players[0];
      const {mode,at}=h.chargeCue??{mode:h.chargeMode,at:null};
      const clips={dash:[1],rocket:[2],breach:[2,5],climb:[3],drop:[3],blade:[4]};
      const dx=h.x-p.x,dz=h.z-p.z,dy=E.floorY(r.terrain,h)-E.floorY(r.terrain,p);
      const d=Math.hypot(dx,dz,dy),bank=this.tracks.get("powers")?.buffer;
      const fresh=this.lastCharge?.at!==at||this.lastCharge?.mode!==mode;
      if(fresh){
        if(!bank)return;
        this.lastCharge={mode,at};
        this.stopCharge();
        if(!clips[mode]||d>20||(at!=null&&r.time-at>.5))return;
        const pan=ctx.createStereoPanner(),gain=ctx.createGain(),fade=ctx.createGain();
        const now=ctx.currentTime,seconds=.5;
        gain.gain.value=0;gain.connect(fade);fade.connect(pan);pan.connect(this.effectsBus);
        fade.gain.setValueAtTime(1,now+seconds-.04);
        fade.gain.linearRampToValueAtTime(0,now+seconds);
        const row=this.charge={mode,gain,pan,fade,sources:[],pending:clips[mode].length};
        for(const i of clips[mode]){
          const s=ctx.createBufferSource(),rate=mode==="drop"?1.43:mode==="blade"?.88:1;
          // The targeting click is near the end of its slot. Both breach layers share one onset.
          const offset=i*1.25+(i===2?.41:0);
          s.buffer=bank;s.loop=false;s.playbackRate.value=rate;
          s.connect(gain);row.sources.push(s);
          s.onended=()=>{
            s.disconnect();
            if(--row.pending)return;
            gain.disconnect();fade.disconnect();pan.disconnect();
            if(this.charge===row)this.charge=null;
          };
          s.start(now,offset,seconds*rate);
        }
      }
      if(!this.charge)return;
      if(d>20){this.stopCharge();return;}
      const boost=r.chaseTarget!=null&&(p.id===0||p.id===r.chaseTarget)?1.15:1;
      this.charge.pan.pan.setTargetAtTime(.83*(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(.5,d),ctx.currentTime,.03);
      this.charge.gain.gain.setTargetAtTime(.67*(1-.82*d/20)*boost,ctx.currentTime,.025);
    }
    stopWorld(){
      this.stopCharge();this.submerge(0);
      if(this.hatch){this.hatch.level.disconnect();this.hatch.pan.disconnect();this.hatch=null;}
      for(const pan of this.shots)pan.disconnect();
      this.shots.clear();this.nextGroan.clear();this.nextWeb.clear();
      for(const row of this.relays.values()){row.level.disconnect();row.pan.disconnect();}
      this.relays.clear();
    }
    stop(){
      this.stopWorld();
      this.bed=this.changeTrack(this.bed,null,0);
      this.score=this.changeTrack(this.score,null,0);
    }
    changeTrack(track,key,level){
      const ctx=this.ctx,now=ctx.currentTime;
      if(track?.key===key){
        if(track.level!==level){
          track.bus.gain.setTargetAtTime(level,now,.32);track.level=level;
        }
        return track;
      }
      if(track){
        if(track.source)track.source.stop(now+.84);
        track.bus.gain.setTargetAtTime(0,now,.17);
        setTimeout(()=>track.bus.disconnect(),840);
      }
      if(!key)return null;
      const bus=ctx.createGain();bus.gain.value=0;bus.connect(this.musicBus);
      bus.gain.setTargetAtTime(level,now,.22);
      return {key,bus,level,next:now+.03,step:0};
    }
    noise(bus,start,duration,volume,frequency,q=.7,attack=.08){
      const ctx=this.ctx;
      if(!this.grain){
        this.grain=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
        const samples=this.grain.getChannelData(0);
        let seed=87371;
        for(let i=0;i<samples.length;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=seed/2147483648-1;
        }
      }
      const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
      node.buffer=this.grain;node.loop=true;
      filter.type="bandpass";filter.frequency.setValueAtTime(frequency,start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(28,frequency*.45),start+duration);filter.Q.value=q;
      env.gain.setValueAtTime(.0001,start);
      env.gain.exponentialRampToValueAtTime(volume,start+Math.min(attack,duration*.6));
      env.gain.exponentialRampToValueAtTime(.0001,start+duration);
      node.connect(filter);filter.connect(env);env.connect(bus);
      node.start(start,(start*.73)%1.9);node.stop(start+duration+.01);
      node.onended=()=>{node.disconnect();filter.disconnect();env.disconnect();};
    }
    metal(bus,t,pitch,strength,decay){
      this.noise(bus,t,.087,strength*.46,pitch*5,1.3,.005);
      for(const [ratio,tail,weight] of [[1,1,.48],[1.409,.69,.32],[2.125,.36,.19],[3.795,.21,.08]]){
        this.voice(bus,t,pitch*ratio,pitch*ratio*.997,decay*tail,strength*weight,"sine",.005);
      }
    }
    ambient(track,t,step){
      const bus=track.bus;
      if(track.key==="lobby"){
        const base=[43.65,46.25,43.65,41.20][step%4];
        this.voice(bus,t,base,base*.994,12,.068,"sine",2.4);
        this.voice(bus,t+.4,base*1.50,base*1.493,10,.031,"triangle",2.5);
        this.voice(bus,t+1.1,base*2.83,base*2.82,8.5,.010,"sine",2.9);
        this.noise(bus,t,8.9,.055,244,1.35,2.1);
        this.metal(bus,t+1.5+(step%3)*1.13,287+step%4*36,.070,2.15);
        if(step%3===1)this.metal(bus,t+5.9,204,.042,1.5);
        return 7.4;
      }
      const bass=[48.99,46.25,51.91,43.65][step%4];
      this.voice(bus,t,bass,bass*.987,7,.068,"sine",1.15);
      this.voice(bus,t+.14,bass*1.42,bass*1.415,6.6,.035,"triangle",1.9);
      this.voice(bus,t+.80,bass*2.12,bass*2.18,5.1,.017,"triangle",2);
      this.noise(bus,t+.20,5.5,.079,156+step%3*49,.9,1.9);
      for(const delay of [1.73,2.14,4.35])this.voice(bus,t+delay,bass*1.52,bass*.86,.31,.040,"sine",.033);
      return 4.9;
    }
    chase(track,t,step){
      const bus=track.bus,beat=step%16;
      const note=(delay,a,b,length,gain,wave,attack)=>this.voice(bus,t+delay,a,b,length,gain,wave,attack);
      if(track.key==="thing"){
        const bass=[48.99,48.99,51.91,46.25][Math.floor(beat/4)];
        if([0,5,8,11].includes(beat)){
          note(0,120,31,.27,.25,"sine");note(.079,78,33,.21,.14,"triangle");
          this.noise(bus,t,.16,.13,250,1.65,.015);
        }
        if([0,3,7,10,14].includes(beat))note(0,bass*2.025,bass*1.96,.29,.12,"sawtooth",.05);
        if([2,6,9,13,15].includes(beat))note(.015,bass*4.08,bass*3.86,.19,.085,"triangle");
        if(beat%8===0)note(0,bass*1.53,bass*1.48,.84,.092,"triangle",.09);
        return .145;
      }
      if(track.key==="prototype"){
        const bass=[55,58.27,55,49][Math.floor(beat/4)];
        if(beat%2===0)note(0,bass,bass*.996,.14,.12,"square",.018);
        if([0,4,7,8,12,15].includes(beat))note(0,142,38,.15,.25,"sine");
        if(beat%4===2||beat%4===3)this.metal(bus,t,beat%4===2?690:910,.15,.21);
        const arpeggio=[0,1.5,0,1.78,1.41,0,2,0,0,1.5,0,1.887,1.41,0,1.33,1.19][beat];
        if(arpeggio)note(.012,bass*arpeggio*3,bass*arpeggio*3.012,.12,.08,"triangle");
        return .108;
      }
      if([0,3,6,8,11,14].includes(beat)){
        note(0,77,32,.20,.21,"sine");
        this.noise(bus,t,.11,.14,540+beat*31,2,.009);
      }
      if([1,4,5,9,12,13,15].includes(beat)){
        const high=[466.16,349.23,415.30,311.13][beat%4];
        note(0,high,high*.89,.086,.091,"triangle");
        note(.035,high*1.63,high*1.38,.064,.043,"sine");
      }
      if(beat%8===0){
        note(0,187,172,.68,.080,"sawtooth",.17);
        note(.09,142,155,.53,.080,"sine",.12);
      }
      return beat%4===3?.142:.104;
    }
    execution(kind,id,elapsed){
      const timeline=kind==="prince"?[[.19,"cloth"],[.86,"strike"],[4.62,"servo"]]:kind==="thing"?[[.19,"growl"],[.71,"cloth"],[3.54,"strike"],[5.54,"thump"]]:
        kind==="prototype"?[[.12,"servo"],[1.69,"shot"],[3.18,"servo"],[4.02,"thump"],[4.33,"grind"],[5.76,"servo"]]:
          [[.25,"cloth"],[1.35,"strike"],[2.79,"silk"],[3.27,"silk"],[3.82,"silk"],[4.32,"silk"],[4.92,"silk"]];
      if(!this.executionCue||this.executionCue.id!==id){
        const index=timeline.findIndex(([when])=>when>=elapsed-.12);
        this.executionCue={id,index:index<0?timeline.length:index};
      }
      const state=this.executionCue,bus=this.effectsBus;
      while(state.index<timeline.length&&timeline[state.index][0]<=elapsed+.065){
        const [when,cue]=timeline[state.index++],t=this.ctx.currentTime+Math.max(0,when-elapsed);
        if(cue==="growl"){this.noise(bus,t,1.08,.24,270,2,.14);this.voice(bus,t,57,38,1.08,.14,"triangle",.13);}
        else if(cue==="cloth"){this.noise(bus,t,.55,.13,596,.8,.08);}
        else if(cue==="strike"){this.noise(bus,t,.31,.29,610,1.1,.012);this.voice(bus,t,152,42,.35,.23,"triangle");}
        else if(cue==="thump"){this.voice(bus,t,109,30,.43,.32,"sine");this.noise(bus,t,.34,.23,250,1.35,.014);}
        else if(cue==="shot"){this.noise(bus,t,.43,.35,890,.45,.008);this.voice(bus,t,171,45,.53,.42,"triangle");}
        else if(cue==="servo"){this.metal(bus,t,215,.12,.43);this.voice(bus,t+.04,420,168,.47,.09,"sawtooth",.08);}
        else if(cue==="grind"){this.noise(bus,t,1.12,.19,405,2.1,.16);this.metal(bus,t+.21,284,.085,.45);}
        else{this.noise(bus,t,.35,.14,1390,1.3,.03);this.voice(bus,t+.04,940,302,.13,.033,"triangle");}
      }
    }
    schedule(track,compose){
      if(!track)return;
      const now=this.ctx.currentTime;
      if(track.next<now-.3)track.next=now+.025;
      while(track.next<now+.065){
        const t=Math.max(now,track.next);
        track.next=t+compose.call(this,track,t,track.step++);
      }
    }
    prepareTheme(kind){
      const chase=["thing","prototype","mother","prince"].includes(kind);
      if(!chase&&!["night1","night2","night3","night4","powers","campfire"].includes(kind))return;
      this.tracks??=new Map();
      if(this.tracks.has(kind))return this.tracks.get(kind).loading;
      const track={buffer:null};
      this.tracks.set(kind,track);
      track.loading=fetch("./"+kind+(chase?"-chase":"")+".wav").then(async response=>{
        if(!response.ok||response.status===204)return;
        const buffer=await this.ctx.decodeAudioData(await response.arrayBuffer());
        if(buffer.duration>=1)track.buffer=buffer;
      }).catch(()=>{ /* The procedural score stays active if decoding fails. */ });
      return track.loading;
    }
    music(scene,killer=null,quiet=false){
      const bg=scene==="lobby"?"campfire":this.ambience;
      const recording=this.tracks.get(bg)?.buffer;
      this.bed=this.changeTrack(this.bed,recording?bg:scene,recording?(scene==="lobby"?.32:quiet?.075:killer?.058:.185):.30);
      if(recording&&!this.bed.source){
        const s=this.bed.source=this.ctx.createBufferSource();
        s.buffer=recording;s.loop=true;s.loopEnd=recording.duration;s.connect(this.bed.bus);
        s.onended=()=>s.disconnect();s.start();
      }
      const theme=this.tracks?.get(killer)?.buffer;
      this.score=this.changeTrack(this.score,theme?killer+"-chase":killer,(theme ? .46 : killer ? .65 : 0)*.75);
      if(!recording)this.schedule(this.bed,this.ambient);
      if(!theme){this.schedule(this.score,this.chase);return;}
      if(this.score.source)return;
      const source=this.score.source=this.ctx.createBufferSource();
      source.buffer=theme;source.loop=true;source.loopStart=0;
      source.loopEnd=theme.duration;source.connect(this.score.bus);
      source.onended=()=>source.disconnect();
      source.start();
    }
    update(round,listener,yaw){
      this.chargeSound(round,listener,yaw);
      const ctx=this.ctx,now=ctx.currentTime,E=root.ShiftEngine;
      round.terrain.relays.forEach((place,i)=>{
        const state=round.relays[i],p=state.progress,d=E.dist(listener,place);
        const working=round.players.some(a=>a.status==="up"&&a.action==="repair"+i);
        let row=this.relays.get(i);
        if(d>=14||(!working&&p<=0)){
          if(row){row.level.disconnect();row.pan.disconnect();this.relays.delete(i);}
          return;
        }
        if(!row){
          const pan=ctx.createStereoPanner(),level=ctx.createGain();
          level.gain.value=0;level.connect(pan);pan.connect(this.effectsBus);
          row={pan,level,next:now,cue:now+.3};this.relays.set(i,row);
        }
        const side=((place.x-listener.x)*Math.cos(yaw)-(place.z-listener.z)*Math.sin(yaw))/Math.max(.5,d);
        row.pan.pan.setTargetAtTime(Math.max(-1,Math.min(1,side)),now,.065);
        row.level.gain.setTargetAtTime((1-d/14)**1.5*(working?1:state.online?.55:.39),now,.065);
        if(now>=row.next){
          const pitch=41+54*p;
          this.voice(row.level,now,pitch*1.23,pitch,.17,.13,"triangle");
          this.voice(row.level,now+.03,570+p*520,135,.048,.045,"square");
          row.next=now+.70-.49*p;
        }
        if(now>=row.cue){
          // Every four seconds, count completed quarters from one starting tick to five at 100%.
          const count=1+Math.min(4,Math.floor(p*4));
          for(let n=0;n<count;n++)this.voice(row.level,now+.14*n,700+230*p,650+230*p,.082,.085,"sine");
          row.cue=now+4;
        }
      });
      this.hatchAudio(round,listener,yaw);this.wounded(round,listener,yaw);this.webs(round,listener,yaw);
    }
  }
  root.ShiftSoundscape=Soundscape;
})(globalThis);


