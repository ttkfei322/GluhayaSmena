const {spawn}=require("node:child_process"),A=require("node:assert/strict"),path=require('node:path');
const server=path.resolve(__dirname,'../Server'),base='http://127.0.0.1:19473/';
async function post(kind,body){ const res=await fetch(base+'api/'+kind,{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}});const result=await res.json();A(res.ok,JSON.stringify(result));return result}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run(mode){
 const child=spawn(process.execPath,['-r',path.resolve(__dirname,'fixture.cjs'),'server.cjs'],{cwd:server,windowsHide:true,env:{...process.env,PORT:'19473',TESTMODE:mode}});
 child.stderr.on("data",v=>console.error(v.toString()));
 const stop=new AbortController();
 try{
 await new Promise((ok,no)=>{const timeout=setTimeout(()=>no("startup timeout"),4000);child.stdout.once('data',()=>{clearTimeout(timeout);ok()})});
 A.equal((await (await fetch(base+'api/status')).json()).game,'willows-whisper');
 const host=await post("create",{settings:{map:'west',killer:mode>=3?'prince':'mother'}}),guest=await post("join",{code:host.code});
 const lobby=[[],[]];
 const clients=[host,guest],snapshots=[[],[]];
 const listeners=clients.map(async(c,i)=>{
  try{const res=await fetch(base+'api/stream?'+new URLSearchParams({code:c.code,token:c.token}),{signal:stop.signal});let line='';
  for await(const packet of res.body){line+=Buffer.from(packet).toString();const lines=line.split('\n\n');line=lines.pop();
   for(const chunk of lines)if(chunk.startsWith('data: ')){const data=JSON.parse(chunk.slice(6));if(data.phase==="lobby")lobby[i].push(data);if(data.round)snapshots[i].push(data.round)}
  }}catch(e){if(!stop.signal.aborted)throw e}
 });
 await wait(100);await post("ready",{...guest,ready:true});await wait(100);
 for(const [i,packets] of lobby.entries()){
   const p=packets.at(-1);A.equal(p.host,i===0);A(p.roster.find(a=>a.id===guest.id).ready);
   if(i)A.equal(p.roster[0].hero,null);
 }
 if(mode===1)for(const kind of ["thing","prototype","mother"]){
   const res=await fetch(base+kind+"-chase.wav");A.equal(res.status,200);
   const b=Buffer.from(await res.arrayBuffer());
   A.equal(b.readUInt32LE(40)/b.readUInt32LE(28),kind==="thing"?33:34.5);
 }
 if(mode===0)for(const kind of ["campfire","night1","night2","night3","night4","powers"]){
   const res=await fetch(base+kind+".wav");A.equal(res.status,200);
   const b=Buffer.from(await res.arrayBuffer());A.equal(b.toString("ascii",0,4),"RIFF");
 }
 await post("start",host);await wait(320);
 A.equal(snapshots[0].at(-1).soundtrack,snapshots[1].at(-1).soundtrack);
 for(const arr of snapshots)A(arr.at(-1).time<0);
 await wait(4000);
 const s=snapshots.map(a=>a.at(-1));if(mode>=3){
   A.equal(s[0].killer,"prince");
   for(let i=1;i<=5;i++){await post("input",{...host,sequence:i,input:{aim:true,confirmPress:1}});await wait(225)}
   for(const arr of snapshots){const r=arr.at(-1);A.equal(r.players[0].blade.target,1);A.equal(r.players[1].hp,1);A(arr.some(m=>m.players[0].blade.mode==="fly"))}
   await wait(3600);
   await post("input",{...host,sequence:6,input:{recallPress:1}});await wait(420);
   if(mode===3){
     const track=await fetch(base+"prince-chase.wav");
     A.equal(track.status,200);A.equal(track.headers.get("content-type"),"audio/wav");
     const audio=Buffer.from(await track.arrayBuffer());
     A.equal(audio.readUInt32LE(40)/audio.readUInt32LE(28),48);
   }
   if(mode===4){
     await wait(1600);
     for(const arr of snapshots){
       A(arr.some(m=>m.players[0].blade.mode==="pull"));
       A(arr.some(m=>m.players[0].blade.snatch?.id===1));
       const [h,v]=arr.at(-1).players;
       A.equal(h.blade.mode,"hand");A.equal(h.carry,1);A.equal(v.status,"carried");
     }
     console.log("prince auto carry, two clients OK");return;
   }
   for(const arr of snapshots){const r=arr.at(-1);A.equal(r.players[0].blade.mode,"pull");A(r.players[1].z<32.8&&r.players[1].z>31.85)}
   await wait(3650);
   const rolls=snapshots.map(frames=>frames.find(m=>m.players[0].blade.mode==="catch").players[0].blade.rare);
   A.equal(typeof rolls[0],"boolean");A.equal(rolls[0],rolls[1]);
   for(const arr of snapshots)A.equal(arr.at(-1).players[0].blade.mode,"hand");
   console.log("prince throw and recall, two clients OK");return;
 }
 if(mode!==2)A(s[0].hatch.open);A.deepEqual(s[0].hatch,s[1].hatch);A.equal(s[1].map,'west');
 for(let i=1;i<=6;++i){await post("input",{...clients[mode===1?1:0],sequence:i,input:{use:true},usePress:1});await wait(175);if(mode===1)break}
 await wait(150);
 for(const arr of snapshots){
 const r=arr.at(-1);
 if(mode===2){A.equal(r.result?.reason,"isolation");A.equal(r.result.winner,"killer");A.equal(r.result.held,4);A(r.players.slice(1).every(p=>p.cellDeath))}else if(mode){A(r.result?.escaped===1);A(r.players[1].status==='escaped')}else A(!r.hatch.open&&r.powered&&r.remaining>140);
 }
 console.log(mode===2?'isolation win':mode?'escape':'close',snapshots.map(a=>a.length),'two clients OK')
 }finally{stop.abort();child.kill();await wait(200)}
}
run(0).then(()=>run(1)).then(()=>run(2)).then(()=>run(3)).then(()=>run(4)).catch(e=>{console.error(e);process.exitCode=1});
