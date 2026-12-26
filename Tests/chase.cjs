'use strict';
const assert=require('node:assert/strict');
require('../Source/audio.js');

// Test switching and cleanup with an offline stub. No media or sound device required.
const started=[],stopped=[];
const ctx={
 currentTime:1,
 createGain(){return {gain:{setTargetAtTime(){}},connect(){},disconnect(){}}},
 createBufferSource(){return {connect(bus){this.bus=bus},disconnect(){},start(){started.push(this)},stop(t){stopped.push(t)}}},
 async decodeAudioData(){
   return {duration:48,numberOfChannels:1,sampleRate:100,length:4800,getChannelData:()=>new Float32Array(4800)};
 }
};
async function run(){
 const sound=new ShiftSoundscape(ctx);
 sound.schedule=()=>{};
 let requests=0;
 global.fetch=async path=>{
   assert.equal(path,'./prince-chase.wav');requests++;
   return {ok:true,status:200,arrayBuffer:async()=>new ArrayBuffer(0)};
 };
 await Promise.all([sound.prepareTheme("prince"),sound.prepareTheme("prince")]);
 assert.equal(requests,1);
 sound.music('match',null);
 sound.music('match','mother');
 assert.equal(started.length,0);
 sound.music('match','prince');
 sound.music('match','prince');
 assert.equal(started.length,1);
 assert.equal(started[0].bus,sound.score.bus);assert.equal(sound.score.level,.46*.75);
 assert.equal(started[0].loop,true);assert.equal(started[0].loopEnd,48);
 assert.equal(started[0].loopStart,0);
 sound.music('match',null);
 assert.equal(stopped.length,1);
 sound.music('match','prince');sound.stop();
 assert.equal(started.length,2);assert.equal(stopped.length,2);
 for(const killer of ["thing","prototype","mother"]){
   global.fetch=async path=>{assert.equal(path,"./"+killer+"-chase.wav");return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)}};
   await sound.prepareTheme(killer);
   sound.music("match",killer);
   assert.equal(sound.score.key,killer+"-chase");
   assert.equal(sound.score.source.loop,true);
 }
 sound.stop();
 global.fetch=async()=>({ok:true,status:204});
 const absent=new ShiftSoundscape(ctx);absent.schedule=()=>{};
 await absent.prepareTheme("prince");absent.music('match','prince');
 assert.equal(absent.score.key,'prince');assert.equal(started.length,5);
 console.log('Chase bus, loop, stop and fallback OK');
}
run().catch(e=>{console.error(e);process.exitCode=1});
