/* Deterministic station layout. All rooms derive obstacles and interaction slots from the same geometry. */
(function(root){
  "use strict";
  const width=104,depth=84,columns=4,rows=3,bayWidth=width/columns,bayDepth=depth/rows;
  function generate(seed,map="station"){
    const id=seed>>>0;
    if(map==="house")return buildHouse();
    for(let attempt=0;attempt<20;attempt++){
      const layout=buildLayout(id,id+Math.imul(attempt,0x9E3779B9),map);
      if(layout.relays.length===8)return layout;
    }
    return buildLayout(id,429178,map);
  }
  function buildHouse(){
    const x0=26.5,x1=77.5,z0=22.5,z1=61.5,lift=3.2;
    const stairs=[{x:36,top:36,bottom:44.5,half:1.55},{x:68,top:36,bottom:44.5,half:1.55}];
    const house={x0,x1,z0,z1,lift,stairs,garden:{x:52,z:14.3,w:59,d:15.5}};
    const walls=[],windows=[],pallets=[],slabs=[{x:52,z:42,w:51.8,d:39.8}],lamps=[{x:42,z:18},{x:64,z:64}],lanes=[];
    const add=(x,z,w,d,h,kind="wall",level=0)=>walls.push({x,z,w,d,h,kind,level,y:level*lift});
    add(21,42,.7,72,3.8,"boundary",null);add(83,42,.7,72,3.8,"boundary",null);
    add(52,6,62,.7,3.8,"boundary",null);add(52,78,62,.7,3.8,"boundary",null);
    function partition(axis,line,lo,hi,level,openings=[]){
      const horizontal=axis==="z",h=level?2.91:3.18;
      function span(a,b){if(b-a>.02)add(horizontal?(a+b)/2:line,horizontal?line:(a+b)/2,horizontal?b-a:.50,horizontal?.50:b-a,h,"wall",level);}
      let cursor=lo;
      for(const [mid,width,type] of openings){
        span(cursor,mid-width/2);cursor=mid+width/2;
        const slot={x:horizontal?mid:line,z:horizontal?line:mid,w:horizontal?width:.5,d:horizontal?.5:width,axis,level};
        if(type==="window")windows.push(slot);
        if(type==="pallet")pallets.push(slot);
      }
      span(cursor,hi);
    }
    for(let level=0;level<=1;level++){
      partition("z",z0,x0,x1,level,level?[]:[[37,2.4],[52,3.4],[67,2.4]]);
      partition("z",z1,x0,x1,level,level?[]:[[52,3.4],[66,2.5]]);
      partition("x",x0,z0,z1,level,level?[]:[[39,2.6],[52.8,2.05,"window"]]);
      partition("x",x1,z0,z1,level,level?[]:[[40,2.8],[54,2.6]]);
      partition("x",48,z0,z1,level,[[28,2.55],[39.5,2.65],[46.5,2.05,"window"],[55.2,2.8]]);
      partition("x",56,z0,z1,level,[[29,2.55],[40.6,2.65],[47,2.7,"pallet"],[55.2,2.8]]);
      partition("z",33,x0,48,level,[[36,2.8]]);
      partition("z",33,56,x1,level,[[68,2.8]]);
      partition("z",50,x0,48,level,[[33.6,2.75,level?"pallet":null],[43,2.65]]);
      partition("z",50,56,x1,level,[[64,2.65],[73,2.75,level?null:"pallet"]]);

    }
    partition("x",37.8,14,21,0,[[17.5,2.45,"pallet"]]);
    partition("x",44.2,14,21,0,[[17.5,1.95,"window"]]);
    for(const [x,z,type] of [[58,13,"window"],[72,16,"pallet"],[35,69,"pallet"],[60,70,"window"]]){
      partition("z",z,x-4.1,x+4.1,0,[[x,type==="window"?2.1:2.55,type]]);
      if(type==="pallet")for(const b of walls.slice(-2)){b.kind="hedge";b.h=1.73;b.d=1.12;}
    }
    for(const [x,z] of [[26,10],[34,10],[46,9],[65,11],[78,11],[24,22],[49,16],[77,20],[71,66],[47,73],[27,71],[41,65],[76,73],[56,65],[25,62]])
      add(x,z,1.05,1.05,5.4,"tree");
    add(40.9,55.8,2.4,1.15,.88,"crate");add(63,55.9,1.9,.95,1.13,"crate",1);
    const fixture=(x,z,level=0)=>({x,z,level});
    const relays=[fixture(31,17),fixture(52,26.8),fixture(73,27),fixture(31,39),fixture(54,44,1),fixture(73,44,1),fixture(34,57,1),fixture(60,59)];
    const gates=[{...fixture(23.4,35),edge:"west"},{...fixture(80.6,55),edge:"east"}];
    const posts=[fixture(39,26.5),fixture(61,39.8),fixture(43.6,56.6),fixture(41.8,29,1),fixture(69,54.8,1)];
    const spawn=[{...fixture(52,19),yaw:0},{...fixture(28.6,53),yaw:.8},{...fixture(75.6,36),yaw:-1.6},
      {...fixture(59,55,1),yaw:Math.PI},{...fixture(44,30,1),yaw:0}];
    return {seed:0,map:"house",house,saloon:null,tumbleweed:null,walls,windows,pallets,relays,gates,posts,spawn,slabs,lamps,lanes,buildings:[]};
  }
  function buildLayout(seed,layoutSeed,map){
    const western=map==="west";
    let saloon=null;
    let state=layoutSeed>>>0;
    const random=()=>{
      state=(state+0x6D2B79F5)|0;
      let value=Math.imul(state^(state>>>15),state|1);
      value^=value+Math.imul(value^(value>>>7),value|61);
      return ((value^(value>>>14))>>>0)/4294967296;
    };
    const number=(a,b)=>a+(b-a)*random();
    const pick=items=>items[Math.floor(random()*items.length)];
    function shuffled(items){
      const copy=items.slice();
      for(let i=copy.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];
      }
      return copy;
    }

    const walls=[],windows=[],pallets=[],relays=[],posts=[],slabs=[],lamps=[],lanes=[],buildings=[];
    function block(x,z,w,d,h=3,kind="wall"){walls.push({x,z,w,d,h,kind});}
    for(const x of [.35,width-.35])block(x,depth/2,.7,depth,3.8);
    for(const z of [.35,depth-.35])block(width/2,z,width,.7,3.8);
    for(let row=1;row<rows;row++)lanes.push({x:width/2,z:row*bayDepth,w:width-2,d:3.4});
    for(let col=1;col<columns;col++)lanes.push({x:col*bayWidth,z:depth/2,w:3.1,d:depth-2});

    // Each opening splits its wall into two solid jambs. The same opening defines its interaction slot.
    function sideWall(x,z,axis,length,height,opening){
      const horizontal=axis==="z",thickness=.7;
      const segment=(lo,hi)=>{
        const mid=(lo+hi)/2,span=hi-lo;
        if(horizontal)block(x+mid,z,span,thickness,height);
        else block(x,z+mid,thickness,span,height);
      };
      if(!opening){segment(-length/2,length/2);return;}
      const {mid,span,type}=opening;
      segment(-length/2,mid-span/2);segment(mid+span/2,length/2);
      const slot={x:x+(horizontal?mid:0),z:z+(horizontal?0:mid),axis,
        w:horizontal?span:thickness,d:horizontal?thickness:span};
      if(type==="window")windows.push(slot);
      if(type==="pallet")pallets.push({...slot,w:horizontal?span:.5,d:horizontal?.5:span});
    }
    function saloonRoom(tile){
      const {x,z}=tile,w=19.5,d=17.4,north=z-d/2,south=z+d/2;
      const loftEnd=north+5.25,stairsEnd=loftEnd+5.6,lift=2.95;
      const stairs=[x-6,x+6];
      saloon={x,z,w,d,north,south,loftEnd,stairsEnd,lift,stairs};
      // Two independent storeys. The rear door is directly under the gallery.
      saloon.deck={x0:x-w/2,x1:x+w/2,z0:north,z1:loftEnd,lift,
        stairs:stairs.map(x=>({x,half:1.41,top:loftEnd,bottom:stairsEnd}))};
      sideWall(x,north,"z",w,lift,{type:"door",mid:0,span:3.18});
      const start=walls.length;
      sideWall(x,north,"z",w,3.54,{type:"window",mid:3.82,span:2.22});
      Object.assign(windows.at(-1),{level:1,variant:"balcony"});
      for(const sign of [-1,1])block(x+sign*w/2,(north+loftEnd)/2,.66,loftEnd-north,3.50);
      for(const wall of walls.slice(start))Object.assign(wall,{level:1,y:lift});
      sideWall(x,south,"z",w,3.55,{type:"door",mid:0,span:4.7});
      sideWall(x-w/2,z,"x",d,3.45,{type:"window",mid:4.6,span:2.08});
      sideWall(x+w/2,z,"x",d,3.45,{type:"pallet",mid:4.7,span:2.75});
      // Railings leave two independent routes onto the upper landing.
      let from=x-w/2;
      for(const mid of stairs){
        const edge=mid-1.42;
        block((from+edge)/2,loftEnd,edge-from,.21,.94,"loftRail");
        from=mid+1.42;
        for(const sign of [-1,1])block(mid+sign*1.42,(loftEnd+stairsEnd)/2,.19,stairsEnd-loftEnd,.90,"stairRail");
      }
      const edge=x+w/2;
      block((from+edge)/2,loftEnd,edge-from,.21,.94,"loftRail");
      for(const o of walls)if(o.kind==="loftRail"){o.level=1;o.y=lift;}
        else if(o.kind==="stairRail")o.level=null;
      block(x-3.05,z+3.58,2.38,1.34,1.16,"crate");
      relays.push({x:x-1.42,z:north+2.42,level:1});
      slabs.push({x,z:z+.65,w:w+1.1,d:d+2});
      buildings.push({x,z,w,d,kind:"saloon"});
      return [];
    }
    function warehouse(){
      const x=39,z=42,w=20,d=18,h=5.35,west=x-w/2,east=x+w/2,north=z-d/2,south=z+d/2;
      sideWall(x,north,"z",w,h,{type:"window",mid:-7.9,span:1.9});
      windows.at(-1).variant="warehouse-short";
      sideWall(east,z,"x",d,h,{type:"pallet",mid:0,span:2.9});
      pallets.at(-1).variant="warehouse-long";
      sideWall(x,south,"z",w,h,{type:"pallet",mid:-7.2,span:2.52});
      pallets.at(-1).variant="warehouse-short";
      sideWall(west,z-d/4,"x",d/2,h,{type:"door",mid:-2.1,span:3.0});
      sideWall(west,z+d/4,"x",d/2,h,{type:"door",mid:2.1,span:3.0});
      block(x-1.6,z-2.95,3.8,2.4,1.52,"crate");
      block(x+3.1,z+4.5,4.2,1.68,1.85,"machine");
      slabs.push({x,z,w:w+1.5,d:d+1.6});
      buildings.push({x,z,w,d,kind:"warehouse"});
      return shuffled([{x:x+4.8,z:z-5.8},{x:x-5.7,z:z+2.6},{x:x+5.9,z:z+1.3}]);
    }
    function room(tile,kind){
      const {x,z}=tile;
      const pump=kind==="pump",w=pump?18:number(12,16.3),d=pump?15.6:number(11.6,15.2);
      const height=pump?4.3:number(3,3.75),hx=w/2,hz=d/2;
      const windowStart=windows.length,palletStart=pallets.length;
      const faces=shuffled(["window","pallet","door",null]);
      const sides=[[x,z-hz,"z",w],[x+hx,z,"x",d],[x,z+hz,"z",w],[x-hx,z,"x",d]];
      sides.forEach(([sx,sz,axis,length],index)=>{
        const type=faces[index];
        const opening=type?{type,mid:number(-length*.19,length*.19),
          span:type==="window"?number(1.7,2.25):type==="pallet"?number(2.4,3.1):number(3.35,4.35)}:null;
        sideWall(sx,sz,axis,length,height,opening);
      });
      block(x,z,pump?3.5:2.55,pump?3.8:2.45,pump?2.16:1.55,kind==="loading"?"crate":"machine");
      if(pump)block(x-3.1,z+.8,1.35,2.9,1.43,"machine");
      slabs.push({x,z,w:w+1.3,d:d+1.3});
      buildings.push({x,z,w,d,kind});
      // Leave both approaches to windows and pallets free of competing prompts.
      const slots=windows.slice(windowStart).concat(pallets.slice(palletStart));
      const pads=[{x:x+hx+2.6,z:z+hz*.50}];
      for(const sx of [-1,1])for(const sz of [-1,1])
        pads.push({x:x+sx*(hx-1.78),z:z+sz*(hz-1.78)});
      return shuffled(pads.filter(pad=>slots.every(slot=>{
        const offset=(slot.axis==="x"?slot.w:slot.d)/2+.78;
        return [-1,1].every(sign=>{
          const ax=slot.x+(slot.axis==="x"?sign*offset:0),az=slot.z+(slot.axis==="z"?sign*offset:0);
          return Math.hypot(pad.x-ax,pad.z-az)>2.35;
        });
      })));
    }
    function yard(tile,pallet){
      const {x,z}=tile;
      const horizontal=random()<.5,span=number(2.45,3.25);
      const a=number(2.0,2.8),b=number(2.2,3.1),offset=number(-2.2,2.2);
      const place=(along,across)=>horizontal?{x:x+along,z:z+across}:{x:x+across,z:z+along};
      const make=(along,across,w,d,height,kind)=>{
        const p=place(along,across);block(p.x,p.z,horizontal?w:d,horizontal?d:w,height,kind);
      };
      make(-span/2-a/2,offset,a,2.1,1.68,"crate");
      make(span/2+b/2,offset,b,2.55,2.02,"machine");
      if(pallet){const p=place(0,offset);pallets.push({...p,w:horizontal?span:.5,d:horizontal?.5:span,axis:horizontal?"z":"x"});}
      make(-3.2,-4.4,2.35,1.8,1.3,"crate");
      make(3.2,4.5,2.55,2.25,1.65,"machine");
      slabs.push({x,z,w:12.3,d:13.6});
      return shuffled([place(5.9,4.5),place(3.2,7.2),place(-3.2,-6.8)]);
    }

    function chaseTile(tile,paired){
      const turn=Math.floor(random()*4),flip=random()<.5?-1:1;
      const point=(u,v)=>{
        u*=flip;
        for(let i=0;i<turn;i++)[u,v]=[-v,u];
        return {x:tile.x+u,z:tile.z+v};
      };
      const variant=paired?"switchback":"fork";
      function span(u,v,axis,len,type,mid=0){
        const {x,z}=point(u,v),horizontal=axis==="z";
        if(turn%2)axis=horizontal?"x":"z";
        const a=point(u+(horizontal?mid:0),v+(horizontal?0:mid));
        sideWall(x,z,axis,len,number(2.98,3.42),type&&{type,mid:axis==="x"?a.z-z:a.x-x,span:type==="window"?2.06:2.62});
        if(type)(type==="window"?windows:pallets).at(-1).variant=variant;
      }
      if(paired){
        span(-1,-2.98,"z",12.3,"window",-1.92);
        span(1,2.98,"z",12.3,"pallet",1.82);
        span(-6.8,-1.47,"x",3.42);
        span(6.8,4.23,"x",2.84);
      }else{
        span(-5.65,-1.35,"x",9.7,"window",-1.5);
        span(-2.89,3.15,"z",5.92);
        span(3.64,-.10,"x",10.9,"window",2.48);
        span(3.64,-5.22,"z",7.94);
      }
      slabs.push({...tile,w:16.5,d:16.5});
      return shuffled(paired?[point(-3.9,4.95),point(3.26,-5.1)]:[point(-3.1,5.30),point(5.75,-1.73)]);
    }

    const tileIds=Array.from({length:rows*columns},(_,i)=>i);
    const pumpId=western?1:5;
    const layouts=shuffled(tileIds.filter(i=>i!==pumpId));
    const shedKinds=western?["stable","store","sheriff","bank","barn"]:["cooling","loading","electrical","filtration","storage"];
    const tiles=tileIds.map(i=>{
      const row=Math.floor(i/columns),col=i%columns,index=layouts.indexOf(i);
      const tile={x:(col+.5)*bayWidth+number(-.75,.75),z:(row+.5)*bayDepth+number(-.85,.85)};
      const pads=i===pumpId?(western?saloonRoom({x:39,z:13.9}):warehouse()):index<5?room(tile,shedKinds[index]):index<7?chaseTile(tile,index===6):yard(tile,index<9);
      lamps.push({x:(col+.5)*bayWidth+(western&&i===pumpId?-6:0),z:row*bayDepth+3.1});
      return {row,pads};
    });
    // Service lanes join the larger tiles. Small barriers leave both ends open.
    const connectors=[];
    for(let row=0;row<rows;row++){
      for(let col=1;col<columns;col++)connectors.push({x:col*bayWidth,z:(row+.5)*bayDepth,axis:"x"});
    }
    for(let row=1;row<rows;row++){
      for(let col=0;col<columns;col++)connectors.push({x:(col+.5)*bayWidth,z:row*bayDepth,axis:"z"});
    }
    let count=0;
    for(const {x,z,axis} of shuffled(connectors)){
      if(count===12)break;
      const type=count<6?"window":"pallet",span=type==="window"?number(1.7,1.98):number(2.24,2.52);
      const shortEnds=number(1.67,2.38);
      const existing=windows.concat(pallets);
      const wallCount=walls.length,list=type==="window"?windows:pallets;
      sideWall(x+number(-.57,.57),z+number(-.57,.57),axis,span+2*shortEnds,
        type==="window"?3.02:1.75,{type,span,mid:0});
      const slot=list.at(-1);
      const pair=walls.slice(wallCount),horizontal=axis==="z";
      slot.variant="link";
      const set=western?[["cactus","crate"],["crate","crate"],["boulder","cactus"]]:[["tank","crate"],["boulder","tank"],["machine","boulder"]];
      const pairKinds=set[(count+seed)%3];
      if(type==="pallet"){
        pair.forEach((b,j)=>{
          b.kind=pairKinds[j];b.h=b.kind==="cactus"?2.86:b.kind==="tank"?2.26:number(1.5,1.92);
          b[horizontal?"d":"w"]=number(1.1,1.54);
        });
      }else if(count%3!==0){
        const edge=pair[count%2],sign=count%2?1:-1;
        const reach=number(1.12,1.83),out=count%3===1?1:-1;
        block(edge.x+(horizontal?sign*(edge.w-.7)/2:out*(reach+.7)/2),
          edge.z+(horizontal?out*(reach+.7)/2:sign*(edge.d-.7)/2),
          horizontal?.7:reach,horizontal?reach:.7,2.67);
      }
      const safe=existing.every(other=>Math.hypot(slot.x-other.x,slot.z-other.z)>3.85)&&
        !walls.slice(wallCount).some(b=>walls.slice(0,wallCount).concat(existing).some(o=>
          Math.abs(b.x-o.x)<(b.w+o.w)/2+1.12&&Math.abs(b.z-o.z)<(b.d+o.d)/2+1.12));
      if(safe)count++;
      else {walls.length=wallCount;list.pop();}
    }
    const fixtures=walls.concat(windows,pallets);
    const clearPad=pad=>fixtures.every(obstacle=>
      Math.abs(pad.x-obstacle.x)>=obstacle.w/2+1.02||Math.abs(pad.z-obstacle.z)>=obstacle.d/2+1.02);
    const rowsByTiles=Array.from({length:rows},(_,row)=>shuffled(tiles.filter(tile=>tile.row===row)));
    const denseRow=pick([0,2]);
    const groups=rowsByTiles.flatMap((entries,row)=>entries.map((tile,i)=>({pads:tile.pads.filter(clearPad),row,i})))
      .sort((a,b)=>a.i-b.i||a.row-b.row);
    const counts=[western?1:0,0,0];
    function placeRelays(index){
      if(relays.length===8)return true;
      if(relays.length+groups.length-index<8)return false;
      const group=groups[index],limit=group.row===1||group.row===denseRow?3:2;
      if(counts[group.row]<limit){
        for(const candidate of group.pads){
          if(relays.some(other=>Math.hypot(candidate.x-other.x,candidate.z-other.z)<16))continue;
          relays.push(candidate);counts[group.row]++;
          if(placeRelays(index+1))return true;
          counts[group.row]--;relays.pop();
        }
      }
      return placeRelays(index+1);
    }
    placeRelays(0);

    // Find an open approach near each service intersection.
    function placePost(x,z){
      const offsets=shuffled([-2.3,2.3,-4.2,4.2,0]);
      for(const dx of offsets)for(const dz of offsets){
        const p={x:x+dx,z:z+dz};
        if(p.z>depth-2||!clearPad(p)||relays.concat(posts).some(other=>Math.hypot(p.x-other.x,p.z-other.z)<3))continue;
        posts.push(p);return;
      }
    }
    for(let row=1;row<rows;row++)for(let col=1;col<columns;col++)placePost(col*bayWidth,row*bayDepth);
    placePost(width/2,depth-5);
    const westZ=pick([18,30,53,67])+number(-1,1);
    const eastZ=pick([18,30,53,67].filter(v=>Math.abs(v-westZ)>15))+number(-1,1);
    const gates=[{x:2.6,z:westZ,edge:"west"},{x:width-2.6,z:eastZ,edge:"east"}];
    const corners=shuffled([
      {x:3.9,z:4.15,yaw:.7},{x:width-3.9,z:4.15,yaw:-.7},
      {x:3.9,z:depth-4.15,yaw:2.4},{x:width-3.9,z:depth-4.15,yaw:-2.4}
    ]);
    const spawn=[{x:3*bayWidth,z:pick([bayDepth,2*bayDepth]),yaw:pick([0,Math.PI])},
      ...corners.map(p=>({...p,x:p.x+number(-.7,.7),z:p.z+number(-.8,.8)}))];
    // Some isolation cells occupy the exact crossroads used for the hunter.
    // Search locally without drawing random numbers or moving objectives.
    const start=spawn[0],hardware=posts.concat(relays);
    const openStart=p=>clearPad(p)&&hardware.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>=3.1);
    if(!openStart(start)){
      findStart:for(let radius=1;radius<=9;radius+=.5)for(let j=0;j<24;j++){
        const a=Math.PI*j/12,candidate={x:start.x+radius*Math.cos(a),z:start.z+radius*Math.sin(a)};
        if(openStart(candidate)){Object.assign(start,candidate);break findStart;}
      }
    }
    // Place props only on free ground and leave approach space on both sides of vaults.
    const sceneryLimits=[...relays,...posts,...gates,...lamps,...spawn];
    const exterior=(kind,w,d,h,n)=>{
      for(let i=0;i<800&&n;i++){
        const x=number(2.6,width-2.6),z=number(2.6,depth-2.6);
        if(sceneryLimits.some(p=>Math.hypot(x-p.x,z-p.z)<3+Math.max(w,d)/2)||
           slabs.concat(lanes).some(b=>Math.abs(x-b.x)<(w+b.w)/2+.3&&Math.abs(z-b.z)<(d+b.d)/2+.3)||
           fixtures.some(b=>Math.abs(x-b.x)<(w+b.w)/2+1.74&&Math.abs(z-b.z)<(d+b.d)/2+1.74))continue;
        block(x,z,w,d,h,kind);fixtures.push(walls.at(-1));n--;
      }
    };
    if(western){
      exterior("wagon",3.9,1.87,1.76,1);
      exterior("cactus",.98,.97,2.58,22);
      exterior("boulder",1.58,1.47,1.05,11);
    }else{
      exterior("tank",2.08,2.08,3.55,7);
      exterior("tree",1.05,1.05,5.85,27);
      exterior("boulder",1.81,1.49,1.25,17);
    }
    let tumbleweed=null;
    if(western){
      // Pick an open run of a street and keep the rolling prop clear of gameplay objects.
      const routes=[];
      for(const z of [25.5,27.5,28.5,30.5,53.8,55.6,56.9,58.4,79.8]){
        let start=3;
        const scenery=fixtures.concat(relays.map(p=>({...p,w:2,d:1.75})),posts.map(p=>({...p,w:2,d:2})));
        for(let x=3;x<=width-3;x+=.5){
          const open=x<width-3&&scenery.every(b=>Math.abs(x-b.x)>b.w/2+.63||Math.abs(z-b.z)>b.d/2+.63);
          if(open)continue;
          if(x-start>=9)routes.push({a:start+.5,b:x-1,z});
          start=x+.5;
        }
      }
      const route=pick(routes);
      tumbleweed={...route,direction:pick([-1,1]),offset:number(0,1),speed:number(1.70,2.50)};
    }
    return {seed:seed>>>0,map,saloon,tumbleweed,walls,windows,pallets,relays,gates,posts,spawn,slabs,lamps,lanes,buildings};
  }
  function surface(terrain,x,z){
    const s=terrain.saloon;
    if(!s||Math.abs(x-s.x)>s.w/2||z<s.north||z>s.stairsEnd)return 0;
    if(z<=s.loftEnd)return s.lift;
    if(s.stairs.some(center=>Math.abs(center-x)<=1.53))return s.lift*(s.stairsEnd-z)/(s.stairsEnd-s.loftEnd);
    return 0;
  }
  const api={width,depth,generate,surface};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.ShiftTerrain=api;
})(globalThis);





