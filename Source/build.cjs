"use strict";
const fs=require("node:fs");
const path=require("node:path");
const first=(name)=>fs.readFileSync(path.join(__dirname,name),"utf8");
const materialAtlas=fs.readFileSync(path.join(__dirname,"material-atlas.jpg")).toString("base64");
const materials=first("materials.js").replace('/* @ATLAS@ */ ""',()=>JSON.stringify("data:image/jpeg;base64,"+materialAtlas));
const fairy="data:image/png;base64,"+fs.readFileSync(path.join(__dirname,"willow.png")).toString("base64");
const page=first("template.html").replaceAll("@FAIRY@",fairy)
  .replace("/* @STYLE@ */",()=>first("interface.css")+"\n"+first("whisper.css")+"\n"+first("pulse.css"))
  .replace("/* @ENGINE@ */",()=>first("terrain.js")+"\n"+first("engine.js"))
  .replace("/* @CLIENT@ */",()=>first("audio.js")+"\n"+first("network-motion.js")+"\n"+materials+"\n"+first("cinematics.js")+"\n"+first("renderer.js")+"\n"+first("interface.js")+"\n"+first("client.js"));
fs.writeFileSync(path.join(__dirname,"willows-whisper.html"),page,"utf8");

// Keep the desktop client and the Node host on the same simulation revision.
const deploy=(folder,name,bytes)=>fs.writeFileSync(path.join(__dirname,"..",folder,name),bytes);
for(const folder of ["Data","Server"]){
  fs.mkdirSync(path.join(__dirname,"..",folder),{recursive:true});
  deploy(folder,"willows-whisper.html",page);
}
for(const name of ["engine.js","terrain.js"])deploy("Server",name,first(name));
for(const name of ["prince","thing","prototype","mother"]){
  const filename=name+"-chase.wav";
  deploy("Data",filename,fs.readFileSync(path.join(__dirname,"..","Server",filename)));
}

for(const name of ["campfire","night1","night2","night3","night4","powers"]){
  const filename=name+".wav";
  deploy("Data",filename,fs.readFileSync(path.join(__dirname,"..","Server",filename)));
}
