
/* Original interface pictograms drawn at device-independent coordinates. */
(function(root){
  "use strict";
  function icon(id){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=64;canvas.setAttribute("aria-hidden","true");
    const c=canvas.getContext("2d");
    c.scale(2,2);
    c.strokeStyle=c.fillStyle=id==="bot"?"#efb4ff":"#fff7ff";
    c.lineWidth=1.55;c.lineCap="round";c.lineJoin="round";
    function line(points){
      c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();
    }
    function circle(x,y,r,fill=false){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(fill)c.fill();else c.stroke();
    }
    function arc(x,y,r,start,end){c.beginPath();c.arc(x,y,r,start,end);c.stroke();}
    switch(id){
      case "relay":
        line([[4,26],[4,9],[28,9],[28,26],[4,26]]);line([[8,9],[8,5],[24,5],[24,9]]);
        line([[17,11],[11,19],[16,18],[14,24],[22,15],[17,16],[19,11]]);
        line([[8,26],[8,29]]);line([[24,26],[24,29]]);break;
      case "gate":
        line([[5,28],[5,4],[22,4],[22,10]]);line([[22,22],[22,28],[5,28]]);
        line([[12,16],[29,16],[24,11]]);line([[29,16],[24,21]]);break;
      case "build":
        for(const [x,y] of [[16,9],[9,16],[23,16],[16,23]])line([[x,y-5],[x+5,y],[x,y+5],[x-5,y],[x,y-5]]);break;
      case "healthy":
        line([[3,17],[9,17],[13,7],[17,25],[21,13],[24,17],[29,17]]);break;
      case "hurt":
        line([[16,3],[9,14],[7,19],[8,24],[12,28],[20,28],[24,24],[25,19],[23,14],[16,3]]);
        arc(16,19,5,1.8,3);break;
      case "down":
        circle(6,17,3);line([[4,25],[28,25]]);line([[11,20],[17,20],[22,13],[28,21]]);break;
      case "out":
        circle(12,15,2,true);circle(20,15,2,true);
        line([[11,28],[11,22],[6,19],[5,11],[10,5],[16,4],[22,5],[27,11],[26,19],[21,22],[21,28],[11,28]]);
        line([[16,24],[16,28]]);break;
      case "web":
        for(let i=0;i<8;i++){const a=i*.785398;line([[16,16],[16+Math.cos(a)*13,16+Math.sin(a)*13]])}
        circle(16,16,5);circle(16,16,10);break;
      case "crew":
        circle(16,7,3);line([[5,13],[11,11],[16,13],[23,17],[27,12]]);
        line([[14,14],[11,20],[19,22],[23,29]]);line([[12,20],[8,26],[4,25]]);break;
      case "prince":
        line([[16,2],[20,10],[18,21],[14,21],[12,10],[16,2],[16,18]]);
        line([[6,16],[11,21],[21,21],[26,16]]);line([[16,21],[16,29]]);circle(16,28,2);break;
      case "thing":
        line([[4,6],[12,10],[16,8],[20,10],[28,6],[26,18],[21,26],[16,29],[11,26],[6,18],[4,6]]);
        line([[9,14],[13,16]]);line([[23,14],[19,16]]);line([[13,21],[16,23],[19,21]]);break;
      case "fatherRing":circle(16,19,9);circle(16,19,6);line([[11,8],[14,3],[19,3],[22,8],[16,12],[11,8]]);break;
      case "newGrip":line([[4,26],[17,13],[20,16],[7,29],[4,26]]);line([[10,7],[25,22]]);line([[18,11],[29,3],[22,15]]);break;
      case "motherLetter":line([[3,7],[29,7],[29,25],[3,25],[3,7],[16,17],[29,7]]);circle(16,17,3);break;
      case "prototype":
        circle(16,16,10);circle(16,16,4);for(let i=0;i<4;i++){const a=i*Math.PI/2;line([[16+Math.cos(a)*7,16+Math.sin(a)*7],[16+Math.cos(a)*14,16+Math.sin(a)*14]])}break;
      case "mother":
        circle(16,17,5);circle(16,9,3);
        for(const d of [-1,1])for(let i=0;i<4;i++)line([[16+4*d,14+i*1.5],[16+10*d,9+i*5],[16+13*d,4+i*8]]);break;
      case "menu":for(const h of [9,16,23])line([[5,h],[27,h]]);break;
      case "bots":
        line([[16,3],[28,10],[28,22],[16,29],[4,22],[4,10],[16,3]]);
        line([[12,10],[22,16],[12,22],[12,10]]);
        break;
      case "online":
        circle(16,7,3);circle(7,15,2.4);circle(25,15,2.4);
        line([[16,10],[16,19],[7,19],[7,17.4]]);line([[16,19],[25,19],[25,17.4]]);
        circle(16,25,3);line([[16,19],[16,22]]);
        break;
      case "guide":
        line([[16,8],[6,5],[4,6],[4,24],[7,23],[16,26],[25,23],[28,24],[28,6],[26,5],[16,8],[16,26]]);
        line([[8,11],[13,13]]);line([[8,16],[13,18]]);line([[19,13],[24,11]]);line([[19,18],[24,16]]);
        break;
      case "settings":
        circle(16,16,5.5);circle(16,16,9);
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4,point=(r,k)=>[16+Math.sin(k)*r,16+Math.cos(k)*r];
          line([point(8.9,a-.17),point(12,a-.14),point(12,a+.14),point(8.9,a+.17)]);
        }
        break;
      case "sound":
      case "muted":
        line([[5,12],[10,12],[16,7],[16,25],[10,20],[5,20],[5,12]]);
        if(id==="sound"){arc(16,16,6.1,-.82,.82);arc(16,16,10.5,-.83,.83);}
        else{line([[20,12],[27,20]]);line([[27,12],[20,20]]);}
        break;
      case "lan":
        c.strokeRect(12,4,8,7);c.strokeRect(3,21,9,7);c.strokeRect(20,21,9,7);
        line([[16,11],[16,16],[7.5,16],[7.5,21]]);line([[16,16],[24.5,16],[24.5,21]]);
        break;
      case "profile":
        circle(16,11,4.4);arc(16,27,9.3,Math.PI,0);line([[7,27],[25,27]]);
        break;
      case "quit":
        line([[15,5],[5,5],[5,27],[15,27]]);line([[11,16],[28,16]]);line([[22,10],[28,16],[22,22]]);
        break;
      case "flashlight":
        line([[5,22],[11,28],[20,19],[20,16],[24,12],[18,6],[14,10],[11,10],[5,22]]);
        line([[14,10],[20,16]]);line([[21,5],[23,3]]);line([[26,7],[29,7]]);line([[26,12],[29,14]]);
        break;
      case "repairKit":
        c.strokeRect(4,11,24,16);line([[11,11],[11,6],[21,6],[21,11]]);line([[4,17],[28,17]]);
        c.strokeRect(13,15,6,6);break;
      case "medkit":
        c.strokeRect(4,10,24,17);line([[11,10],[11,5],[21,5],[21,10]]);
        line([[16,14],[16,23]]);line([[11.5,18.5],[20.5,18.5]]);break;
      case "combatAid":
        circle(16,12,4);
        line([[16,3],[16,8]]);line([[16,16],[16,27]]);
        line([[4,12],[12,12]]);line([[20,12],[28,12]]);
        line([[9,20],[16,27],[23,20]]);
        break;
      case "betterAlone":
        circle(16,7,3.8);line([[12,15],[16,13],[20,15],[22,25],[10,25],[12,15]]);
        line([[5,7],[8,7]]);line([[24,7],[27,7]]);line([[5,22],[7,22]]);line([[25,22],[27,22]]);
        break;
      case "killstreak":
        line([[3,17],[9,9],[16,6],[24,9],[29,17],[23,24],[16,26],[8,24],[3,17]]);
        line([[13,12],[17,15],[20,12]]);line([[16,15],[16,21]]);circle(16,18,4);
        break;
      case "blastModule":
        line([[17,3],[20,10],[28,8],[24,15],[29,20],[22,22],[21,29],[16,24],[9,29],[10,22],[3,21],[8,15],[5,8],[13,10],[17,3]]);
        line([[17,11],[13,17],[19,17],[15,23]]);break;
      case "morePower":
        line([[5,25],[11,7],[15,7],[11,17],[16,17],[12,25],[5,25]]);
        line([[18,8],[28,8]]);line([[23,3],[23,13]]);line([[18,22],[27,22]]);line([[22.5,17],[22.5,27]]);
        break;
      case "thousandHits":
        for(let i=0;i<3;i++)line([[4+i*6,7],[13+i*6,16],[4+i*6,25]]);
        break;
      case "secretTactics":
        line([[16,3],[26,8],[27,17],[24,23],[16,29],[8,23],[5,17],[6,8],[16,3]]);
        line([[9,16],[16,10],[23,16],[16,22],[9,16]]);circle(16,16,2,true);
        break;
      case "logicalMultiplication":
        for(const [x,y] of [[6,13],[16,6],[26,13]]){
          line([[x-3,y+4],[x,y],[x+3,y+4]]);line([[x,y],[x,y+11]]);
        }
        line([[7,27],[25,27]]);break;
      case "fearOfMissing":
        arc(16,16,11,0,Math.PI*2);line([[16,9],[16,16],[22,19]]);line([[4,26],[28,6]]);break;
      case "phaseTransition":
        line([[17,6],[17,11]]);line([[17,21],[17,26]]);
        line([[4,16],[28,16]]);line([[23,11],[28,16],[23,21]]);
        line([[11,4],[11,11]]);line([[11,21],[11,28]]);break;
      case "inMyWeb":
        for(let k=0;k<6;k++){
          const a=k*Math.PI/3,b=(k+1)*Math.PI/3,point=(r,n)=>[16+Math.sin(n)*r,16+Math.cos(n)*r];
          line([[16,16],point(12,a),point(12,b)]);line([point(6,a),point(6,b)]);
        }
        break;
      case "thinThread":
        line([[5,27],[7,19],[15,19],[15,10],[25,6]]);
        line([[8,26],[10,22],[18,22],[18,13],[28,9]]);
        circle(25,6,2,true);break;
      case "slowPoison":
        line([[13,5],[19,5],[19,13],[25,23],[25,27],[7,27],[7,23],[13,13],[13,5]]);
        line([[10,21],[22,21]]);circle(16,24,1.3,true);break;
      case "isolation":
        line([[9,4],[23,4],[27,8],[27,28],[5,28],[5,8],[9,4]]);
        line([[16,6],[16,26]]);line([[10.5,8],[10.5,26]]);line([[21.5,8],[21.5,26]]);
        break;
      case "proximity":
        circle(16,16,10);circle(16,16,5.5);
        line([[16,3],[16,8]]);line([[16,23],[16,29]]);line([[3,16],[8,16]]);
        line([[23,16],[29,16]]);circle(16,16,1.8,true);
        break;
      case "sprint":
        line([[9,7],[20,7],[27,16],[20,25],[9,25],[16,16],[9,7]]);
        line([[4,12],[12,12]]);line([[3,17],[9,17]]);line([[4,22],[12,22]]);
        break;
      case "lastChance":
        line([[4,24],[12,16],[8,16],[24,5],[19,15],[24,15],[15,26],[17,18],[4,24]]);
        line([[5,9],[9,9]]);line([[24,24],[28,24]]);line([[26,22],[26,26]]);
        break;
      case "aid":
        circle(16,7,3);circle(7,11,2);circle(25,11,2);
        line([[11,23],[11,17],[14,13],[18,13],[21,17],[21,23]]);
        line([[3,23],[3,18],[7,15],[9,16]]);line([[23,16],[25,15],[29,18],[29,23]]);
        line([[16,17],[16,25]]);line([[12,21],[20,21]]);
        break;
      case "vigilance":
        line([[3,16],[9,9],[16,6],[23,9],[29,16],[23,23],[16,26],[9,23],[3,16]]);
        c.strokeRect(12,12,8,8);line([[16,12],[16,20]]);line([[12,16],[20,16]]);
        break;
      case "lastRush":
        line([[5,25],[27,25]]);line([[8,21],[14,15],[18,18],[26,7]]);
        line([[20,7],[26,7],[26,13]]);circle(9,8,3);line([[9,6],[9,10]]);
        break;
      case "bloodRush":
        line([[3,16],[8,16],[11,8],[15,26],[18,12],[22,20],[25,15],[29,15]]);
        line([[5,9],[8,6]]);line([[23,25],[27,25]]);line([[25,23],[25,27]]);
        break;
      case "innerFear":
        line([[5,16],[5,11],[9,7],[13,7],[16,11],[19,7],[23,7],[27,11],[27,16],[16,26],[5,16]]);
        line([[8,19],[12,17],[15,17],[17,14],[18,19],[22,16]]);
        break;
      case "lockdown":
        c.strokeRect(8,14,16,13);arc(16,12,5,Math.PI,0);line([[11,12],[11,14]]);line([[21,12],[21,14]]);
        circle(16,19,1.6);line([[16,21],[16,24]]);line([[4,17],[4,23]]);line([[28,17],[28,23]]);
        break;
      case "deny":
        c.strokeRect(6,5,20,22);line([[16,5],[16,27]]);line([[6,15],[26,15]]);line([[4,26],[28,6]]);
        break;
      case "sky":
        line([[16,4],[16,19],[11,14]]);line([[21,14],[16,19]]);
        line([[13,22],[9,24],[6,22],[3,24]]);line([[19,22],[23,24],[26,22],[29,24]]);line([[9,28],[23,28]]);
        break;
      case "tokens":
        [[11,10],[21,10],[16,21]].forEach(([x,y])=>{circle(x,y,4.25);circle(x,y,1.45,true);});
        break;
      case "bot":
        c.strokeRect(6,10,20,15);line([[16,10],[16,5]]);circle(16,4,1.3,true);
        line([[3,15],[6,15]]);line([[26,15],[29,15]]);line([[11,21],[21,21]]);
        circle(11,15,1.6,true);circle(21,15,1.6,true);
        canvas.className="bot-icon";canvas.setAttribute("aria-hidden","false");canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Бот");
        break;
      default:
        line([[16,11],[16,21]]);line([[11,16],[21,16]]);
    }
    return canvas;
  }
  function tile(id,role,label,button=false){
    const node=document.createElement(button?"button":"div");
    node.className="skill-plate";node.dataset.role=role;node.dataset.empty=String(!id);
    node.append(icon(id));node.title=label;node.setAttribute("aria-label",label);
    if(button)node.type="button";
    return node;
  }
  root.ShiftInterface={icon,tile};
})(globalThis);
