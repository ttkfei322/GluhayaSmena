/* WebGL scene geometry and material rendering. */
(function(root){
  "use strict";
  const {config}=root.ShiftEngine,materials=root.ShiftMaterials;
  const vertexSize=14;
  const palette={
    ground:[.28,.365,.216],wall:[.41,.48,.48],trim:[.50,.59,.56],
    dark:[.16,.22,.27],machine:[.28,.45,.39],crate:[.65,.43,.26],
    pale:[.82,.88,.84],signal:[1,.57,.16],light:[.42,.84,.99],ready:[.47,.73,.62],
    active:[.61,.91,.77],blue:[.25,.62,.74],brown:[.51,.30,.15],slab:[.38,.435,.47]
  };
  const westernPalette={...palette,ground:[.59,.43,.30],slab:[.58,.40,.26],
    wall:[.57,.40,.30],trim:[.70,.51,.34],dark:[.26,.19,.18],machine:[.53,.39,.28],
    crate:[.67,.42,.23],pale:[.90,.76,.53],light:[1,.70,.38],brown:[.55,.31,.16],
    loftRail:[.76,.46,.25],stairRail:[.78,.46,.25]};
  const homePalette={...palette,ground:[.34,.40,.32],slab:[.48,.37,.31],wall:[.50,.40,.36],
    trim:[.64,.52,.45],light:[.91,.73,.57],dark:[.18,.16,.22],houseRail:[.50,.33,.27],boundary:[.30,.32,.29]};
  const paletteFor=terrain=>terrain.house?homePalette:terrain.map==="west"?westernPalette:palette;
  const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const faces=[
    [[0,1,2,0,2,3],.65],[[4,7,6,4,6,5],.78],[[0,3,7,0,7,4],.69],
    [[1,5,6,1,6,2],.87],[[3,2,6,3,6,7],1.12],[[0,4,5,0,5,1],.54]
  ];
  const tint=(color,k)=>color.map(c=>c*k);
  function colorHex(value){
    const valueInt=parseInt(value.slice(1),16);
    return [(valueInt>>16)/255,(valueInt>>8&255)/255,(valueInt&255)/255];
  }
  const concrete=1,metal=2,wood=3,fabric=4,sand=6,rusted=7,slabs=8,stone=9,iron=10,
    oldWood=13,mossSoil=14,leather=15,chitin=16,earth=17,stainedConcrete=18,rubber=19;
  const spheres=new Map();
  function unitSphere(detail){
    if(spheres.has(detail))return spheres.get(detail);
    const template=[],bands=Math.max(4,detail-3),tau=Math.PI*2;
    const point=(i,j)=>{
      const theta=i* Math.PI/bands,phi=j*tau/detail;
      return [Math.sin(theta)*Math.sin(phi),Math.cos(theta),Math.sin(theta)*Math.cos(phi),j/detail,i/bands];
    };
    for(let i=0;i<bands;i++)for(let j=0;j<detail;j++){
      const a=point(i,j),b=point(i+1,j),c=point(i,j+1),d=point(i+1,j+1);
      template.push(a,b,c,c,b,d);
    }
    spheres.set(detail,template);return template;
  }
  const ovals=new Map();
  function scaledSphere(detail,rx,ry,rz){
    const key=detail+"/"+rx+"/"+ry+"/"+rz;
    if(ovals.has(key))return ovals.get(key);
    if(ovals.size>=320)ovals.delete(ovals.keys().next().value);
    const points=unitSphere(detail),vertices=new Float32Array(points.length*8);
    let i=0;
    for(const [x,y,z,u,v] of points){
      const nx=x/rx,ny=y/ry,nz=z/rz,length=Math.sqrt(nx*nx+ny*ny+nz*nz);
      vertices[i++]=x*rx;vertices[i++]=y*ry;vertices[i++]=z*rz;
      vertices[i++]=nx/length;vertices[i++]=ny/length;vertices[i++]=nz/length;
      vertices[i++]=u*Math.PI*(rx+rz);vertices[i++]=v*ry*Math.PI;
    }
    ovals.set(key,vertices);return vertices;
  }
  // Camera-only broad phase. Build from the same primitives as the visible map,
  // including decorative geometry that isn't a movement obstacle.
  class CameraGrid{
    constructor(){this.cells=new Map();this.frame=0;}
    add(x,y,z,w,h,d){
      if(y+h*.5<.01||y-h*.5>9)return;
      const b={x,y,z,rx:w*.5,ry:h*.5,rz:d*.5,frame:0};
      for(let i=Math.floor((x-b.rx)/5);i<=Math.floor((x+b.rx)/5);i++)
        for(let j=Math.floor((z-b.rz)/5);j<=Math.floor((z+b.rz)/5);j++){
          const key=i*512+j;
          if(!this.cells.has(key))this.cells.set(key,[]);
          this.cells.get(key).push(b);
        }
    }
    sweep(a,v,length,r){
      const f=++this.frame,x=a.x+v[0]*length,z=a.z+v[2]*length;
      const loX=Math.floor((Math.min(a.x,x)-r)/5),hiX=Math.floor((Math.max(a.x,x)+r)/5);
      const loZ=Math.floor((Math.min(a.z,z)-r)/5),hiZ=Math.floor((Math.max(a.z,z)+r)/5);
      for(let i=loX;i<=hiX;i++)for(let j=loZ;j<=hiZ;j++){
        const items=this.cells.get(i*512+j);if(!items)continue;
        for(const b of items){
          if(b.frame===f)continue;b.frame=f;
          let enter=0,exit=length;
          for(let k=0;k<3;k++){
            const off=k===0?a.x-b.x:k===1?a.y-b.y:a.z-b.z;
            const half=(k===0?b.rx:k===1?b.ry:b.rz)+r;
            if(Math.abs(v[k])<1e-7){if(Math.abs(off)>half){exit=-1;break;}continue;}
            const t0=(-half-off)/v[k],t1=(half-off)/v[k];
            enter=Math.max(enter,Math.min(t0,t1));exit=Math.min(exit,Math.max(t0,t1));
            if(exit<enter)break;
          }
          if(enter<=exit&&exit>0)length=enter;
        }
      }
      return length;
    }
  }
  function followCamera(round,p,yaw,pitch,time,prior,grids=[],aspect=16/9){
    const a=ShiftEngine.survivorViewTarget(round,p);
    const length=p.status==="down"?3.30:4.15;
    const v=[-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
    // A shoulder offset keeps the reticle clear of the head. Sweep sideways
    // first so switching on the light cannot push the camera through a wall.
    const blend=p.item?.mode==="flashlight"?1:0;
    const valid=prior?.terrain===round.terrain&&prior.actor===p.id;
    const shoulder=valid?blend+(prior.shoulder-blend)*Math.exp(-18*Math.max(0,time-prior.time)):blend;
    if(shoulder>.002){
      const offset=[-Math.cos(yaw),0,Math.sin(yaw)],side=1.03*shoulder;
      let room=side*ShiftEngine.cameraClearance(round,a,{x:a.x+offset[0]*side,y:a.y,z:a.z+offset[2]*side},.13);
      for(const grid of grids)if(grid)room=grid.sweep(a,offset,room,.13);
      a.x+=offset[0]*room;a.z+=offset[2]*room;
    }
    const end={x:a.x+v[0]*length,y:a.y+v[1]*length,z:a.z+v[2]*length};
    const radius=Math.min(.165,Math.max(.105,.065*Math.tan(.47)*Math.hypot(aspect,1)+.031));
    let allowed=length*ShiftEngine.cameraClearance(round,a,end,radius);
    for(const grid of grids)if(grid)allowed=grid.sweep(a,v,allowed,radius);
    const limit=Math.max(0,allowed-.028);
    const same=prior?.terrain===round.terrain&&prior.actor===p.id&&prior.status===p.status;
    const dt=same?Math.min(.1,Math.max(0,time-prior.time)):0;
    // Collapse before impact. Only smooth the return, preserving the user's yaw.
    const distance=same?Math.min(limit,prior.distance+(limit-prior.distance)*(-Math.expm1(-dt*8.6))):limit;
    const eye=[a.x+v[0]*distance,a.y+v[1]*distance,a.z+v[2]*distance];
    const target=eye.map((n,k)=>n-v[k]*Math.max(.1,distance));
    return {terrain:round.terrain,actor:p.id,status:p.status,time,distance,eye,target,shoulder};
  }
  class Mesh{
    constructor(capacity=12288){this.buffer=new Float32Array(capacity);this.detail=8;this.length=0;this.material=metal;}
    get values(){return this.buffer.subarray(0,this.length);}
    reset(){this.length=0;this.detail=8;this.material=metal;}
    reserve(floats){
      const size=this.length+floats;
      if(size<=this.buffer.length)return;
      const bigger=new Float32Array(Math.max(size,this.buffer.length*2));
      bigger.set(this.buffer);this.buffer=bigger;
    }
    vertex(point,color,glow,u=0,v=0,w=0,h=0,material=0,tu=0,tv=0){
      this.reserve(vertexSize);
      const data=this.buffer,i=this.length;
      data[i]=point[0];data[i+1]=point[1];data[i+2]=point[2];
      data[i+3]=color[0];data[i+4]=color[1];data[i+5]=color[2];data[i+6]=glow;
      data[i+7]=u;data[i+8]=v;data[i+9]=w;data[i+10]=h;data[i+11]=material;data[i+12]=tu;data[i+13]=tv;
      this.length+=vertexSize;
    }
    flat(points,color,glow){for(const point of points)this.vertex(point,color,glow,0,0,0,0,0);}
    ring(x,y,z,rx,rz,yaw,color,glow,segments=22){
      const cx=Math.cos(yaw),sz=Math.sin(yaw);
      const point=(i,r)=>{const a=i/segments*Math.PI*2,lx=Math.sin(a)*rx*r,lz=Math.cos(a)*rz*r;return [x+lx*cx+lz*sz,y,z-lx*sz+lz*cx];};
      for(let i=0;i<segments;i++)this.flat([point(i,1),point(i+1,1),point(i,.89),point(i,.89),point(i+1,1),point(i+1,.89)],color,glow);
    }
    attackOutline(actor,shape){
      const yaw=actor.attackYaw,dx=Math.sin(yaw),dz=Math.cos(yaw);
      const tint=[1,.72,.24],y=.066;
      const point=(side,forward)=>[actor.x+dz*side+dx*forward,y,actor.z-dx*side+dz*forward];
      const half=shape.width;
      const bar=(a,b,c,d)=>this.flat([a,b,c,c,b,d],tint,.9);
      for(const sign of [-1,1]){
        bar(point(sign*half,-.08),point(sign*(half-.034),-.08),point(sign*half,shape.reach),point(sign*(half-.034),shape.reach));
      }
      bar(point(-half,-.08),point(half,-.08),point(-half,-.045),point(half,-.045));
      for(let i=0;i<14;i++){
        const end=(n,r)=>point(Math.cos(n*Math.PI/14)*r,shape.reach+Math.sin(n*Math.PI/14)*r);
        bar(end(i,half),end(i,half-.034),end(i+1,half),end(i+1,half-.034));
      }
    }
    oval(center,radii,yaw,color,glow=0,detail=8,material=5){
      if(this.grid){
        const r=Math.max(radii[0],radii[2]);
        this.grid.add(...center,2*r,2*radii[1],2*r);
      }
      const [x,y,z]=center,[rx,ry,rz]=radii,cs=Math.cos(yaw),sn=Math.sin(yaw);
      // Tiny details need fewer triangles even on a nearby model.
      const size=Math.max(rx,ry,rz),segments=size<.065?Math.min(detail,5):size<.135?Math.min(detail,7):detail;
      const sphere=scaledSphere(segments,rx,ry,rz);
      this.reserve(sphere.length/8*vertexSize);
      const data=this.buffer,r=color[0],g=color[1],b=color[2];
      let i=this.length;
      for(let j=0;j<sphere.length;j+=8){
        const px=sphere[j],py=sphere[j+1],pz=sphere[j+2],nx=sphere[j+3],ny=sphere[j+4],nz=sphere[j+5];
        data[i++]=x+px*cs+pz*sn;data[i++]=y+py;data[i++]=z+pz*cs-px*sn;
        data[i++]=r;data[i++]=g;data[i++]=b;data[i++]=glow;
        data[i++]=nx*cs+nz*sn;data[i++]=ny;data[i++]=nz*cs-nx*sn;data[i++]=0;data[i++]=material;data[i++]=sphere[j+6];data[i++]=sphere[j+7];
      }
      this.length=i;
    }
    tube(points,radii,color,glow=0,sides=9,material=5){
      if(this.grid)for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],d=2*Math.max(radii[i],radii[i-1]);
        if(d<.049)continue;
        const steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/.55));
        for(let k=0;k<steps;k++){
          const t=(k+.5)/steps;
          this.grid.add(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,
            d+Math.abs(a[0]-b[0])/steps,d+Math.abs(a[1]-b[1])/steps,d+Math.abs(a[2]-b[2])/steps);
        }
      }
      let basis=null;
      const rings=points.map((p,i)=>{
        const before=points[Math.max(0,i-1)],after=points[Math.min(i+1,points.length-1)];
        const along=norm(after.map((v,k)=>v-before[k]));
        // Carry the radial basis along the limb so a bend cannot flip a ring.
        const alignment=basis?dot(basis,along):0;
        const u=basis&&Math.abs(alignment)<.94?norm(basis.map((v,k)=>v-alignment*along[k])):
          norm(cross(along,Math.abs(along[1])>.85?[0,0,1]:[0,1,0]));
        basis=u;
        const v=cross(along,u);
        return Array.from({length:sides},(_,j)=>{
          const angle=j*Math.PI*2/sides,normal=u.map((value,k)=>value*Math.cos(angle)+v[k]*Math.sin(angle));
          return [p.map((value,k)=>value+normal[k]*radii[i]),normal];
        });
      });
      let v=0;
      const repeat=Math.PI*2*Math.max(...radii)/sides;
      const add=([point,normal],u,y)=>this.vertex(point,color,glow,...normal,0,material,u,y);
      for(let i=0;i<rings.length-1;i++){
        const next=v+Math.hypot(...points[i+1].map((x,k)=>x-points[i][k]));
        for(let j=0;j<sides;j++){
          const a=rings[i][j],b=rings[i][(j+1)%sides],c=rings[i+1][j],d=rings[i+1][(j+1)%sides];
          const lo=j*repeat,hi=(j+1)*repeat;
          add(a,lo,v);add(b,hi,v);add(c,lo,next);
          add(c,lo,next);add(b,hi,v);add(d,hi,next);
        }
        v=next;
      }
    }
    box(x,y,z,w,h,d,color,angle=0,glow=0,pitch=0,material=this.material){
      const sine=Math.sin(angle),cosine=Math.cos(angle),sp=Math.sin(pitch),cp=Math.cos(pitch);
      if(this.grid){
        const depth=Math.abs(sp*h)+Math.abs(cp*d);
        this.grid.add(x,y,z,Math.abs(w*cosine)+depth*Math.abs(sine),Math.abs(h*cp)+Math.abs(d*sp),Math.abs(w*sine)+depth*Math.abs(cosine));
      }
      const points=corners.map(v=>{
        const lx=v[0]*w/2,ly=v[1]*h/2,lz=v[2]*d/2;
        const ry=ly*cp-lz*sp,rz=ly*sp+lz*cp;
        return [x+lx*cosine+rz*sine,y+ry,z-lx*sine+rz*cosine];
      });
      const grainX=Math.sin(x*1.912+z*2.17)*.49,grainY=Math.cos(x*2.92-z*1.13)*.45;
      for(let face=0;face<faces.length;face++){
        const [ids,shade]=faces[face],c=tint(color,.76+shade*.24),wallOnX=face===2||face===3,horizontal=face>=4;
        const uAxis=wallOnX?2:0,vAxis=horizontal?2:1,spanU=wallOnX?d:w,spanV=horizontal?d:h;
        for(const i of ids)this.vertex(points[i],c,glow,(corners[i][uAxis]+1)*spanU/2,(corners[i][vAxis]+1)*spanV/2,spanU,spanV,material,grainX,grainY);
      }
    }
  }
  function shader(gl,type,source){
    const result=gl.createShader(type);gl.shaderSource(result,source);gl.compileShader(result);
    if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(result));
    return result;
  }
  function warpedBoards(mesh,wall){
    const {x,z,w,d,h}=wall,horizontal=w>d,length=horizontal?w:d;
    const rows=Math.floor(h/.31),divisions=Math.max(2,Math.ceil(length/1.35));
    const phase=x*.71+z*1.17;
    for(let row=0;row<rows;row++){
      const knot=Math.sin(phase+row*2.35),weather=Math.sin(phase+row*1.21);
      const brown=[.49+.074*knot,.347+.048*weather,.25+.028*knot];
      const gap=.016+.011*Math.abs(Math.sin(row*1.43+phase));
      for(const side of [-1,1]){
        function point(index,top){
          const local=index*length/divisions-length/2;
          const y=(wall.y??0)+.09+.31*row+(top?.31-gap:0)+.036*Math.sin(local*.92+row*1.54+phase);
          const lift=.021+.012*Math.sin(local*1.8+row);
          return horizontal?[x+local,y,z+side*(d/2+lift)]:[x+side*(w/2+lift),y,z+local];
        }
        for(let i=0;i<divisions;i++){
          const bridge=length/divisions,points=[point(i,false),point(i+1,false),point(i,true),point(i+1,true)];
          for(const k of [0,1,2,2,1,3])mesh.vertex(points[k],brown,.01,(i+(k%2))*bridge,k>=2?.29:0,length,.30,wood,phase*.031,row*.23);
        }
      }
    }
  }
  function architecture(mesh,wall,terrain){
    // All details are fitted to surviving wall fragments, including breached panels.
    const {x,z,w,d,h}=wall,base=wall.y||0,along=w>d,len=along?w:d,depth=along?d:w;
    if(len<1.6||len>78||depth>1.3||h<2.1)return;
    const woodTone=[.306,.189,.128],brass=[.57,.412,.246],coal=[.124,.126,.133];
    const orientation=along?0:Math.PI*.5;
    for(const dir of [-1,1]){
      const P=(u,y,v)=>along?[x+u,base+y,z+dir*(depth*.5+v)]:[x+dir*(depth*.5+v),base+y,z-u];
      const panel=(u,y,v,a,b,c,col,mat=iron,glow=0)=>mesh.box(...P(u,y,v),a,b,c,col,orientation,glow,0,mat);
      const pipe=(pts,radii,col,mat=11)=>mesh.tube(pts.map(q=>P(...q)),radii,col,0,7,mat);
      const seed=Math.floor(x*8.9+z*2.7+dir*2),reach=len*.48;
      if(terrain.house){
        panel(0,1.02,.024,len,.07,.07,woodTone,oldWood);
        panel(0,1.07,.043,len,.025,.048,brass,metal);
        panel(0,h-.31,.018,len,.077,.064,woodTone,oldWood);
        for(let i=0,n=Math.ceil(len/.93);i<n;i++)panel(((i+.5)/n-.5)*len,.626,.027,.039,.71,.041,woodTone,oldWood);
        if(len>2.9){
          const a=seed%2===0?.37:0;
          panel(a,1.83,.042,1.28,.92,.069,woodTone,oldWood);
          panel(a,1.83,.08,1.185,.831,.026,brass,metal);
          panel(a,1.83,.101,1.118,.773,.021,seed%2?[.207,.255,.226]:[.246,.221,.197],fabric);
          // A framed grove of trees under a tarnished moon.
          mesh.oval(P(a+.24,2.01,.116),[.106,.108,.012],orientation,[.71,.56,.39],.27,8);
          for(let k=0;k<8;k++){
            const size=.13+.33*Math.abs(Math.sin(k*17+seed)),u=a-.474+k*.132;
            pipe([[u,1.456,.121],[u,1.456+size,.121]],[.018,.005],coal);
            for(const s of [-1,1])mesh.flat([P(u,1.52,.123),P(u+.091*s,1.48,.123),P(u,1.456+size,.123)],coal,0);
          }
          if(len>4.5){
            const u=dir*reach*.75;
            panel(u,1.926,.053,.16,.37,.09,brass);
            panel(u,1.916,.132,.089,.27,.11,[1,.76,.47],0,1.42);
            mesh.lights.push([...P(u,1.916,.212),[1,.64,.21],.69]);
            for(const j of [-1,1])panel(u,1.916+j*.151,.132,.146,.039,.16,coal);
          }
        }
      }else if(terrain.map==="west"){
        panel(0,h-.36,.053,len,.105,.1,woodTone,wood);
        if(len>2.45){
          for(let i=0;i<2;i++){
            const sx=i?1:-1;
            pipe([[sx*reach,.37,.078],[sx*(reach-1.42),1.69,.078]],[.078,.071],woodTone,12);
            for(const h0 of [.42,1.51])mesh.oval(P(sx*(reach-(h0-.37)*1.07),h0,.14),[.029,.029,.026],orientation,coal,0,6,11);
          }
          if(len>4&&seed%3!==0){
            const u=dir*reach*.52;
            panel(u,2.17,.102,.056,.39,.2,coal);
            panel(u,2.19,.205,.217,.27,.133,[1,.56,.14],0,1.68);
            for(const sign of [-1,1]){
              panel(u,2.19+sign*.16,.205,.268,.065,.185,coal);
              panel(u+sign*.094,2.19,.277,.017,.276,.02,coal);
            }
            mesh.lights.push([...P(u,2.19,.275),[1,.54,.106],.94]);
          }
          if(len>4&&seed%3===0){
            panel(0,1.53,.06,.65,.85,.02,[.79,.652,.416],fabric);
            panel(0,1.79,.08,.51,.069,.015,woodTone,wood);
            mesh.oval(P(0,1.535,.078),[.132,.155,.018],orientation,woodTone,0,9);
            for(let k=0;k<3;k++)panel(0,1.29-.05*k,.083,.46-k*.04,.021,.014,woodTone,wood);
          }
        }
      }else{
        const steel=[.264,.326,.334],copper=[.467,.246,.143];
        for(let i=0;i<2;i++){
          const y=h-.46-i*.166;
          pipe([[-reach,y,.085],[reach,y,.085]],[.057,.057],i?copper:steel);
          for(let j=0;j<len/2.5;j++){
            const q=j*2.5-reach+.18;
            pipe([[q,y,.085],[q+.06,y,.085]],[.082,.082],coal);
          }
        }
        if(len>3.1){
          const u=dir*len*.19;
          panel(u,1.424,.062,.77,.838,.099,steel);
          const light=seed%3===0?[.39,.84,1]:[1,.126,.041];
          panel(u,1.92,.109,.46,.133,.16,coal);
          panel(u,1.92,.198,.395,.065,.041,light,0,1.83);
          mesh.lights.push([...P(u,1.92,.225),light,.74]);
          panel(u,1.424,.117,.657,.739,.031,coal);
          for(let j=0;j<7;j++)panel(u,1.167+j*.082,.145,.596,.039,.05,steel);
          pipe([[u,1.849,.074],[u,h-.628,.074]],[.032,.032],coal);
          panel(-u,.49,.038,1.16,.19,.04,coal);
          for(let j=0;j<6;j++)pipe([[-u-.53+j*.171,.41,.068],[-u-.42+j*.171,.562,.068]],[.032,.032],[.76,.49,.134]);
        }
      }
    }
  }
  function skyline(mesh,terrain){
    const dark=[.151,.171,.187],rust=[.31,.203,.157],warm=[.79,.33,.13],west=terrain.map==="west";
    for(let i=0;i<26;i++){
      const a=i*2.399,bx=Math.sin(a),bz=Math.cos(a),r=1/Math.max(Math.abs(bx)/(config.width/2+9),Math.abs(bz)/(config.depth/2+10));
      const x=config.width/2+bx*r,z=config.depth/2+bz*r,h=6+(i*7%11);
      if(west){
        const color=[.39+.031*(i%3),.207,.147];
        for(let j=0;j<3;j++)mesh.tube([[x,.05+j*h*.32,z],[x,(j+1)*h*.33,z]],[7.3-j*1.65,5.9-j*1.76],tint(color,1-j*.084),0,8,12);
        mesh.oval([x,h*.98,z],[2.5,.4,2.57],0,color,0,8,17);
      }else if(terrain.house){
        for(let j=0;j<4;j++){
          const sx=x*.66+17+Math.sin(j*3.41+i)*4,sz=z*.72+11+Math.cos(j*2.6+i)*4;
          mesh.tube([[sx,0,sz],[sx,h*.61,sz],[sx,h,sz]],[.29,.15,.02],rust,0,6,12);
          for(let k=0;k<3;k++)mesh.tube([[sx,h*(.22+.22*k),sz],[sx,h*(.67+.19*k),sz]],[2.28-.49*k,.06],[.105,.171,.139],0,8,12);
        }
      }else{
        mesh.box(x,h*.29,z,7+i%6,h*.58,8,dark,a,0,0,concrete);
        mesh.tube([[x,.09,z],[x,h,z]],[1.22,.67],i%2?rust:dark,0,12,11);
        for(let j=0;j<3;j++)mesh.tube([[x,h-j*.89,z],[x,h-j*.89+.27,z]],[.73+.04*j,.73+.04*j],j%2?rust:[.59,.55,.42],0,12,11);
        mesh.oval([x,h+.35,z],[.12,.17,.12],0,warm,1.44,6);
      }
    }
  }
  function roadside(mesh,b){
    const {x,z,w,d,h,kind}=b,green=[.21,.38,.225],bark=[.30,.22,.164],alloy=[.38,.435,.42],oxide=[.57,.26,.12];
    const v=(a,y,c)=>[x+a,y,z+c],ball=(pt,r,col,mat=wood)=>mesh.oval(pt,r,0,col,0,6,mat);
    const pipe=(a,b,r,col,mat=wood)=>mesh.tube([a,b],[r,r],col,0,6,mat);
    if(kind==="tree"){
      const u=Math.sin(x*5.7+z);
      mesh.tube([v(0,0,0),v(0,1.8,0),v(.22*u,3.8,.12),v(-.22,h+.45,0)],[.56,.36,.25,.04],bark,0,8,oldWood);
      for(let j=0;j<6;j++){
        const a=u+2.4*j,dx=Math.sin(a),dz=Math.cos(a),y=h-2.2+.41*j;
        mesh.tube([v(0,y-1.42,0),v(dx*.77,y-.7,dz*.77),v(dx*1.63,y,dz*1.63)],[.154,.1,.036],bark,0,5,oldWood);
        mesh.tube([v(dx*.26,.48,dz*.26),v(dx*.9,.02,dz*.9)],[.175,.025],bark,0,5,oldWood);
        ball(v(dx*1.16,y+.48,dz*1.16),[1.46,1.09,1.49],tint(green,.77+j*.079+u*.16),mossSoil);
      }
      ball(v(0,h+.26,0),[1.47,1.21,1.52],tint(green,1.19),mossSoil);
    }else if(kind==="cactus"){
      const wide=Math.max(w,d)>1.45;
      for(const j of wide?[-1,1]:[0]){
        const a=w>d?j*w*.23:0,c=w>d?0:j*d*.23,H=h*(j<0?.77:1),r=wide?.29:.32;
        const P=(u,y)=>v(a+(w>d?u:0),y,c+(w>d?0:u));
        mesh.tube([P(0,0),P(0,H-.18),P(0,H)],[r,r,.07],green,0,10,mossSoil);
        for(let i=0;i<7;i++)pipe(v(a+Math.sin(i*.898)*r,.08,c+Math.cos(i*.898)*r),v(a+Math.sin(i*.898)*r,H-.19,c+Math.cos(i*.898)*r),.019,[.46,.57,.27]);
        for(const k of [-1,1]){
          const y=H*(k===1?.37:.55),q=k*(wide?.44:.57);
          mesh.tube([P(0,y),P(q,y+.14),P(q,y+.71),P(q,y+.78)],[.16,.144,.158,.04],green,0,7,mossSoil);
          ball(P(q,y+.8),[.085,.102,.09],[.86,.24,.31]);
        }
        if(wide)ball(P(0,.35),[.52,.46,.51],[.48,.33,.23],stone);
      }
    }else if(kind==="boulder"||kind==="hedge"){
      const hedge=kind==="hedge",col=hedge?green:[.42,.414,.393],mat=hedge?mossSoil:stone;
      for(let i=-1;i<=1;i++)ball(v(i*w*.25,h*.36,i*d*.12),[w*.31,h*(i===0?.68:.53),d*.46],tint(col,1+i*.11),mat);
      if(hedge)mesh.box(x,h*.42,z,w,h*.84,d*.93,green,0,0,0,mossSoil);
    }else if(kind==="tank"){
      const r=Math.min(w,d)*.47,C=(a,y,c)=>v(a*w,y,c*d);
      const shell=(y1,y2,k,col)=>mesh.tube([C(0,y1,0),C(0,y2,0)],[r*k,r*k],col,0,12,rusted);
      shell(.06,h-.19,1,alloy);ball(C(0,h-.19,0),[r,.245,r],alloy,rusted);
      for(const y of [.23,h*.57,h-.29])shell(y,y+.074,1.06,oxide);
      pipe(C(.37,.13,.31),C(.37,h+.18,.31),.092,oxide,iron);
      pipe(C(.37,h+.18,.31),C(0,h+.18,0),.09,oxide,iron);
      mesh.box(x,.12,z,w,.24,d,[.30,.33,.35],0,0,0,stone);
      for(const sign of [-1,1])mesh.box(x+sign*(w/2-.16),h*.46,z,.19,h*.91,d-.18,alloy,0,0,0,rusted);
    }else if(kind==="wagon"){
      const timber=[.54,.34,.19],rim=[.24,.19,.15];
      mesh.box(x,.77,z,w,.16,1.55,timber,.02,0,0,oldWood);
      for(const side of [-1,1]){
        for(let k=0;k<4;k++){
          mesh.box(x,.93+k*.205,z+side*.716,w,.17,.1,timber,0,0,.03,oldWood);
          mesh.box(x+side*1.85,.93+k*.205,z,.1,.17,1.54,timber,0,0,0,oldWood);
        }
        for(const a of [-1.57,0,1.57])mesh.box(x+a,1.22,z+.8*side,.095,1.1,.09,rim);
        for(const a of [-1.25,1.25]){
          const hub=v(a,.66,.923*side),pts=[];
          for(let k=0;k<=16;k++){
            const angle=k*Math.PI/8,pt=v(a+.637*Math.cos(angle),.66+.637*Math.sin(angle),.923*side);
            pts.push(pt);if(k%2===0)pipe(hub,pt,.043,timber);
          }
          mesh.tube(pts,pts.map(()=>.071),rim,0,6,iron);ball(hub,[.145,.145,.16],oxide);
        }
      }
      mesh.box(x+.54,1.36,z,1.11,1.02,1,[.42,.30,.18],.13,0,0,wood);
    }else return false;
    return true;
  }
  function footpaths(mesh,t){
    // Wavering, eroded path edges. Grass follows the same lane mask.
    let seed=t.seed>>>0;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(const lane of t.lanes){
      const {x,z,w,d}=lane,X=w>d,L=Math.max(w,d);
      const at=(u,side)=>{
        const shift=.54*Math.sin(u*.32)+.37*Math.sin(u*.46)+side*(1.46+rand()*.41);
        return X?[x+u,.002,z+shift]:[x+shift,.004,z+u];
      };
      let a=at(-L/2,-1),b=at(-L/2,1);
      for(let u=1;u<=L;u++){
        const c=at(u-L/2,-1),e=at(u-L/2,1);
        for(const q of [a,b,c,c,b,e])mesh.vertex(q,[.44,.357,.263],0,0,1,0,0,earth,q[0],q[2]);
        a=c;b=e;
      }
    }
    const grassMask=t.lanes.concat(t.slabs.filter(b=>b.w!==16.5&&b.w!==12.3));
    for(let i=0;i<2140;i++){
      const x=1+rand()*102,z=1+rand()*82;
      if(grassMask.some(b=>Math.abs(x-b.x)<b.w/2&&Math.abs(z-b.z)<b.d/2))continue;
      const col=tint([.28,.4,.18],.68+rand()*.67);
      for(let j=0;j<7;j++){
        const a=x+rand()*.68,b=z+rand()*.5;
        mesh.flat([[a,0,b],[a+.042,0,b+.015],[a+rand()*.25,rand()*.21+.063,b+.08]],col,0);
      }
    }
  }
  function floor(mesh,terrain,geometry=terrain.walls,round){
    skyline(mesh,terrain);
    if(terrain.house)houseInterior(mesh,round);
    const west=terrain.map==="west",m=paletteFor(terrain);
    mesh.material=west?sand:mossSoil;
    mesh.box(config.width/2,-.282,config.depth/2,config.width,.55,config.depth,m.ground);
    if(terrain.map==="station")footpaths(mesh,terrain);
    else for(const {x,z,w,d} of terrain.lanes){
      if(west){
        const alongX=w>d;
        for(const lane of [-1,1])mesh.box(x+(alongX?0:lane*.94),-.011,z+(alongX?lane*.94:0),
          alongX?w:.31,.018,alongX?.31:d,[.45,.29,.198],0,0,0,sand);
        continue;
      }
      mesh.box(x,-.014,z,w,.022,d,m.slab);
      const horizontal=w>d,length=horizontal?w:d;
      for(let offset=-length/2+2;offset<length/2-1;offset+=3.8){
        mesh.box(x+(horizontal?offset:0),.012,z+(horizontal?0:offset),
          horizontal?1.1:.075,.019,horizontal?.075:1.1,m.signal,0,.12);
      }
    }
    for(const {x,z,w,d} of terrain.slabs)if(west||terrain.house||!((w===16.5&&d===16.5)||(w===12.3&&d===13.6)))mesh.box(x,-.003,z,w,.032,d,m.slab,0,0,0,west||terrain.house?oldWood:slabs);
    if(terrain.house?.garden){houseGarden(mesh,terrain.house.garden);houseGarden(mesh,{x:52,z:69.8,w:59,d:15.5});}
    mesh.material=metal;
    for(const wall of geometry){
      const {x,z,w,d,h,kind}=wall,y=wall.y??0;
      if(kind==="houseRail"||roadside(mesh,wall))continue;
      if(kind==="lintel"){
        mesh.box(x,wall.y+h/2,z,w,h,d,m.wall,0,0,0,west?wood:stainedConcrete);
        mesh.box(x,wall.y+.045,z,w+.02,.087,d+.021,m.dark);
        continue;
      }
      if(kind==="loftRail"||kind==="stairRail"){
        const base=ShiftEngine.surface(terrain,x,z);
        const length=Math.max(w,d),stepCount=Math.max(1,Math.ceil(length/1.05));
        for(let i=0;i<stepCount;i++){
          const along=(i+.5)/stepCount-.5;
          const railX=x+(w>d?along*w:0),railZ=z+(d>w?along*d:0);
          const height=kind==="loftRail"?base:ShiftEngine.surface(terrain,railX,railZ);
          mesh.box(railX,height+.46,railZ,.13,.92,.13,m.trim,0,0,0,wood);
          mesh.box(railX,height+.89,railZ,w>d?w/stepCount+.05:.15,.11,d>w?d/stepCount+.05:.15,m[kind],0,0,0,wood);
        }
        continue;
      }
      const wallMaterial=west||kind==="crate"?wood:terrain.house?oldWood:kind==="wall"?(w+d>17?concrete:stone):kind==="boundary"?stone:rusted;
      mesh.box(x,y+h/2,z,w,h,d,m[kind]??m.wall,0,0,0,wallMaterial);
      if(kind==="wall"){
        architecture(mesh,wall,terrain);
        if(west&&w<80&&d<80)warpedBoards(mesh,wall);
        const trim=west?wood:terrain.house?oldWood:iron;
        mesh.box(x,y+h-.16,z,w+.055,.16,d+.055,m.trim,0,0,0,trim);
        mesh.box(x,y+.18,z,w+.04,.29,d+.04,m.dark,0,0,0,trim);
        if(w>d){
          for(let offset=-w/2+.5;offset<w/2;offset+=2.9)mesh.box(x+offset,y+h/2,z,.09,h-.24,d+.04,m.trim,0,0,0,trim);
        }else{
          for(let offset=-d/2+.5;offset<d/2;offset+=2.9)mesh.box(x,y+h/2,z+offset,w+.04,h-.24,.09,m.trim,0,0,0,trim);
        }
      }else{
        mesh.box(x,y+h,z,w+.04,.11,d+.04,m.trim);
        mesh.box(x,y+h*.37,z,w+.09,.08,d+.09,m.dark);
        if(kind==="machine"){
          mesh.box(x,h+.16,z,w*.64,.22,d*.53,m.dark);
          mesh.box(x+w*.23,h+.3,z,.18,.28,.18,m.light,0,.8);
        }
      }
    }
    for(const o of terrain.windows){
      const w=o.w,d=o.d,x=o.x,z=o.z,y=(o.level??0)*(terrain.house?.lift??terrain.saloon?.lift??0);
      const frame=west?wood:terrain.house?oldWood:stainedConcrete;
      mesh.box(x,y+.46,z,w,.92,d,m.wall,0,0,0,frame);
      mesh.box(x,y+.94,z,w+.05,.10,d+.05,m.pale,0,0,0,frame);
      mesh.box(x,y+2.77,z,w,.39,d,m.trim,0,0,0,frame);
      // One strip of fabric drapes across the sill and hangs on both sides.
      const across=o.axis==="z",angle=across?0:Math.PI/2;
      const span=Math.min(.92,(across?w:d)*.72),thick=across?d:w;
      // Draped sill cloth uses continuous strips so the bottom edge follows the creases.
      for(let pleat=0;pleat<14;pleat++){
        const P=(u,row,side)=>{
          const a=u/14,fold=Math.cos(2.07*u+x*.4),ac=span*(a-.5)+row*.005*fold;
          const h=1.023+.008*fold-Math.max(0,row-1)*(.149+.025*Math.cos(u*1.41)+(side===1?.028:0));
          const f=side*(row===0?0:thick/2+.037+.018*fold+.008*row);
          return [x+(across?ac:f),y+h,z+(across?f:ac)];
        };
        for(const side of [-1,1])for(let row=0;row<3;row++){
          const points=[P(pleat,row,side),P(pleat+1,row,side),P(pleat,row+1,side),P(pleat+1,row+1,side)];
          const cloth=tint([1,.76,.122],.9+.08*Math.sin(pleat*1.99));
          for(const k of [0,1,2,2,1,3])mesh.vertex(points[k],cloth,.65,(pleat+k%2)*span/14,(row+(k>1?1:0))*.17,span,.51,fabric);
        }
      }
      if(o.axis==="z"){
        for(const side of [-1,1])mesh.box(x+side*w*.48,y+1.81,z,.075,1.80,d+.02,m.trim);
      }else{
        for(const side of [-1,1])mesh.box(x,y+1.81,z+side*d*.48,w+.02,1.80,.075,m.trim);
      }
    }
    for(const relay of terrain.relays)relayHousing(mesh,terrain,relay);
    for(const gate of terrain.gates){
      const side=gate.edge==="west"?-1:1;
      mesh.box(gate.x+side*.4,.11,gate.z,3.8,.22,4.4,m.dark);
      mesh.box(gate.x+side*.72,3.0,gate.z,.55,.31,3.9,m.trim);
      for(const end of [-1,1])mesh.box(gate.x+side*.72,1.51,gate.z+end*1.83,.58,3.02,.37,m.trim);
      mesh.box(gate.x,.55,gate.z+1.5,.4,1.1,.43,m.machine);
    }
    for(const post of terrain.posts)isolationCell(mesh,terrain,post);
    for(const {x,z} of terrain.lamps){
      const postTone=west?[.25,.148,.11]:m.dark;
      for(const level of [.19,3.92,4.31])mesh.box(x,level,z,.231,.083,.231,m.trim,0,0,0,west?wood:iron);
      mesh.tube([[x,3.82,z],[x,4.35,z+.52]],[.034,.035],postTone,0,6,11);
      mesh.box(x,2.26,z,.17,4.5,.17,m.dark);
      mesh.box(x,4.45,z+.3,.23,.17,.77,m.trim);
      mesh.box(x,4.33,z+.52,.35,.075,.42,m.light,0,1.3);
      mesh.lights.push([x,4.23,z+.52,west?[1,.64,.19]:[.45,.84,1],1.28]);
      mesh.box(x,.046,z,.65,.1,.65,m.wall);
    }
    for(let i=0;i<34;i++){
      const x=1+(i*17.53)%(config.width-2),z=1+(i*29.12)%(config.depth-2);
      if(terrain.walls.some(b=>Math.abs(x-b.x)<b.w/2+.4&&Math.abs(z-b.z)<b.d/2+.4))continue;
      if(west||terrain.house){
        if(terrain.house&&!((x<terrain.house.x0||x>terrain.house.x1||z<terrain.house.z0||z>terrain.house.z1)))continue;
        for(let j=0;j<12;j++){
          const a=j*2.4,dx=Math.sin(a)*.18,dz=Math.cos(a)*.18;
          mesh.flat([[x+dx,.015,z+dz],[x+dx+.046,.016,z+dz+.028],[x+dx*2,.1+.03*(j%5),z+dz*2]],west?[.59,.48,.22]:[.263,.389,.15],0);
        }
      }else for(let j=0;j<4;j++)mesh.oval([x+Math.cos(j*2.3)*.18,.007,z+.10*Math.sin(i+j*4)],[.05+.021*j,.025,.085],i+j,tint(m.ground,.70+.07*j),0,5,12);
    }
    const warehouse=terrain.buildings.find(o=>o.kind==="warehouse");
    if(warehouse){
      const {x,z,w,d}=warehouse;
      const front=z-d/2;
      for(let j=0;j<6;j++){
        const zz=front+(j+.5)*d/6;
        mesh.box(x,5.19,zz,w+.17,.197,.16,m.dark,0,0,0,iron);
        for(const a of [-1,1]){
          mesh.tube([[x+a*w*.49,5.21,zz],[x,6.52,zz]],[.133,.118],m.trim,0,7,11);
          mesh.tube([[x+a*w*.22,5.2,zz],[x+a*w*.36,5.59,zz]],[.067,.067],m.dark,0,6,11);
        }
        if(j%2){
          mesh.box(x,5.042,zz,2.92,.1,.4,m.light,0,1.09,0,0);
          mesh.lights.push([x,4.93,zz,[.31,.84,1],1.83]);
        }
      }
      for(const sign of [-1,1]){
        for(let i=0;i<5;i++){
          const xc=x+sign*w*(i+.5)/10;
          mesh.box(xc,6.56-(i+.5)*.255,z,w/10+.025,.112,d+.43,i===2?[.32,.42,.45]:m.dark,0,0,0,iron);
        }
      }
      mesh.box(x,5.25,front-.30,w+.42,.37,1.02,m.trim,0,0,0,stone);
      mesh.box(x,5.18,z+d/2+.24,w+.42,.32,.88,m.trim,0,0,0,stone);
      for(const side of [-1,1]){
        mesh.box(x+side*7.7,4.58,front-.42,1.21,.38,.16,m.light,0,.68);
        mesh.box(x+side*3.1,4.53,front-.38,2.1,1.13,.14,m.dark,0,0,0,metal);
        mesh.box(x+side*3.1,4.50,front-.49,1.94,.054,.06,m.trim,0,.24);
      }
    }
    if(west){
      westDetails(mesh,terrain);
      for(let i=0;i<24;i++){
        const t=i*.79,dx=Math.sin(t),dz=Math.cos(t);
        const scale=1/Math.max(Math.abs(dx)/(config.width/2+8),Math.abs(dz)/(config.depth/2+8));
        const x=config.width/2+dx*scale,z=config.depth/2+dz*scale,size=2.4+(i%5)*.92;
        mesh.oval([x,.88+(i%3)*.65,z],[size*1.2,size*.62,size],t,[.48,.28,.21],0,8);
      }
    }
  }
  const fixtureHeight=(terrain,p)=>(p.level??0)*(terrain.house?.lift??terrain.saloon?.lift??0);
  const lampOffsets=[-.36,-.12,.12,.36];
  function relayHousing(mesh,terrain,relay){
    const {x,z}=relay,y=fixtureHeight(terrain,relay);
    const shell=[.35,.39,.39],gunmetal=[.18,.21,.23],nickel=[.53,.55,.49],brown=[.28,.15,.09];
    const box=(dx,h,dz,w,hh,d,color,angle=0)=>mesh.box(x+dx,y+h,z+dz,w,hh,d,color,angle,0,0,iron);
    box(0,.055,0,config.relayBase.w,.13,config.relayBase.d,gunmetal);
    box(0,.70,0,1.26,1.27,.85,shell);
    box(0,1.353,.04,1.32,.16,.89,nickel);
    box(0,1.10,.454,1.11,.29,.12,gunmetal);
    box(0,.728,.432,.91,.39,.12,gunmetal);
    box(0,.38,.43,.98,.17,.08,nickel);
    for(const side of [-1,1]){
      box(side*.55,.73,.442,.105,1.11,.12,nickel);
      box(side*.62,.98,-.38,.18,.39,.21,brown);
      for(let slat=0;slat<6;slat++)box(side*.64,.47+slat*.102,0,.043,.039,.49,nickel);
      mesh.tube([[x+side*.37,y+.20,z-.42],[x+side*.72,y+.19,z-.58],[x+side*.73,y+.61,z-.59],
        [x+side*.52,y+.94,z-.47]],[.071,.068,.064,.073],brown,0,9,rubber);
      mesh.tube([[x+side*.31,y+1.41,z-.2],[x+side*.33,y+1.63,z-.2],[x+side*.42,y+1.70,z-.18]],
        [.105,.079,.056],shell,0,9,11);
    }
    for(let i=0;i<3;i++){
      const dx=(i-1)*.278;
      mesh.oval([x+dx,y+.74,z+.496],[.126,.119,.034],0,gunmetal,0,10,11);
      mesh.oval([x+dx,y+.74,z+.516],[.096,.092,.026],0,[.78,.71,.55],.15,10,12);
      mesh.tube([[x+dx,y+.71,z+.545],[x+dx+Math.sin(i+4)*.062,y+.788,z+.545]],[.012,.006],brown,0,5,11);
      mesh.tube([[x+dx,y+.11,z-.42],[x+dx+.075,y+.634,z-.49],[x+dx,y+1.23,z-.461]],[.042,.035,.041],i?brown:gunmetal,0,7,11);
    }
    for(const dx of lampOffsets)box(dx,1.095,.526,.171,.144,.082,nickel);
    for(const dx of [-.24,.24])box(dx,1.41,.462,.18,.15,.16,gunmetal);
  }
  function isolationCell(mesh,terrain,post){
    const {x,z}=post,y=fixtureHeight(terrain,post);
    const steel=[.31,.30,.29],frame=[.39,.33,.29],dark=[.14,.135,.143],blood=[.34,.039,.035];
    const box=(dx,h,dz,w,hh,d,color,angle=0)=>mesh.box(x+dx,y+h,z+dz,w,hh,d,color,angle,0,0,iron);
    for(const sign of [-1,1]){
      for(let i=0;i<6;i++)box(sign*.677,.395+i*.355,-.574,.086,.084,.085,steel);
      mesh.tube([[x+sign*.69,y+2.34,z+.09],[x+sign*.61,y+2.56,z-.08],[x+sign*.25,y+2.54,z-.12],[x,y+2.37,z-.21]],[.053,.052,.044,.044],dark,0,7,11);
    }
    box(0,.10,.01,1.70,.20,1.64,dark);
    box(0,1.21,.57,1.30,2.14,.14,steel);
    box(0,2.33,.115,1.60,.15,1.41,frame);
    box(0,2.20,-.525,1.36,.16,.10,dark);
    box(0,2.34,-.53,.30,.113,.067,[.49,.14,.08]);
    box(0,.205,-.085,.76,.019,.56,[.22,.058,.050],.10);
    for(const side of [-1,1]){
      box(side*.71,1.23,.33,.092,2.14,.55,dark);
      box(side*.66,1.22,-.48,.142,2.27,.15,frame);
      box(side*.66,1.22,.57,.15,2.27,.17,frame);
      for(let i=0;i<4;i++){
        const h=.48+i*.46;
        box(side*.69,h,.04,.14,.073,1.07,frame);
        box(side*.47,h+.18,.48,.082,.086,.084,[.48,.43,.36]);
        const point=[x+side*.40,y+h-.075,z+(i%2?.13:-.09)];
        const joint=[x+side*.51,y+h-.048,point[2]],base=[x+side*.652,y+h,point[2]];
        mesh.tube([base,joint,point],[.078,.062,.007],steel,0,9,11);
        mesh.tube([joint,point],[.063,.008],blood,0,9,chitin);
        const bx=side*(.14+i%2*.23),by=.47+i*.44;
        mesh.tube([[x+bx,y+by,z+.504],[x+bx,y+by-.043,z+.36],[x+bx,y+by-.078,z+.239]],
          [.065,.052,.007],i%2?blood:frame,0,9,11);
        if(i%2===0)box(side*.42,by-.11,.488,.048,.20,.012,blood,side*.08);
      }
    }
  }
  function houseInterior(mesh,round){
    const {house}=round.terrain,{x0,x1,z0,z1,lift,stairs}=house;
    const openings=ShiftEngine.deckOpenings(round);
    const split=(lo,hi,axis,size)=>[...new Set([lo,hi,...openings.flatMap(o=>[Math.max(lo,o[axis]-o[size]/2),Math.min(hi,o[axis]+o[size]/2)])])].sort((a,b)=>a-b);
    const xs=split(x0,x1,"x","w"),zs=split(z0,z1,"z","d");
    for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
      const x=(xs[i-1]+xs[i])/2,z=(zs[j-1]+zs[j])/2;
      if(openings.some(o=>Math.abs(x-o.x)<o.w/2&&Math.abs(z-o.z)<o.d/2))continue;
      mesh.box(x,lift-.11,z,xs[i]-xs[i-1],.22,zs[j]-zs[j-1],[.51,.37,.31],0,0,0,oldWood);
    }
    for(const stair of stairs){
      const depth=(stair.bottom-stair.top)/15;
      for(let i=0;i<15;i++){
        const h=lift*(15-i)/15;
        mesh.box(stair.x,h-.085,stair.top+(i+.5)*depth,stair.half*2-.11,.17,depth+.005,[.54,.37,.29],0,0,0,oldWood);
      }
      for(const side of [-1,1]){
        mesh.tube([[stair.x+side*(stair.half-.13),lift-.19,stair.top],
          [stair.x+side*(stair.half-.13),.04,stair.bottom]],[.053,.053],[.51,.35,.33],0,6,oldWood);
      }
    }
    mesh.box((x0+x1)/2,6.18,(z0+z1)/2,x1-x0+.56,.32,z1-z0+.52,[.27,.23,.31],0,.04,0,wood);
    for(const level of [0,lift])for(const x of [39,51,65])for(const z of [33,52]){
      mesh.box(x,level+2.94,z,.55,.18,.55,[.37,.30,.32],0,.04);
      mesh.oval([x,level+2.77,z],[.19,.12,.19],0,[.99,.74,.57],1.22,8);
      mesh.lights.push([x,level+2.65,z,[1,.65,.25],1.12]);
    }
  }
  function houseGarden(mesh,{x,z,w,d}){
    const moss=[.25,.36,.25],dry=[.47,.40,.26],stem=[.22,.31,.20];
    mesh.box(x,.005,z,w,.045,d,moss,0,0,0,mossSoil);
    mesh.box(x,.026,z+.3,w-.15,.012,1.34,dry,0,0,0,earth);
    for(let i=0;i<42;i++){
      const px=x-w/2+.5+(i*4.79)%(w-1),pz=z+(i%2?1:-1)*(2.1+(i*.27)%1.95);
      mesh.oval([px,.16,pz],[.29,.21,.23],i,[.35+i%3*.045,.48,.28],0,5);
      if(i%3===0){
        mesh.box(px,.29,pz,.037,.52,.039,stem,i,0,.1,0);
        mesh.oval([px,.56,pz],[.097,.086,.096],i,i%2?[.85,.61,.29]:[.58,.44,.67],0,5);
      }
    }
  }
  function westDetails(mesh,terrain){
    const saloon=terrain.saloon,{x,z,w,d,north,south,loftEnd,stairsEnd,lift,stairs}=saloon;
    const woodColor=[.63,.37,.22],light=[.91,.65,.36],roof=[.39,.19,.16],bronze=[.68,.37,.22];
    mesh.material=wood;
    // Suspended gallery and exposed joists above the through passage.
    for(const offset of [-7,-3.3,0,3.3,7])mesh.box(x+offset,lift-.265,(north+loftEnd)/2,.18,.21,loftEnd-north,woodColor);
    mesh.box(x,lift-.21,loftEnd-.13,w-.50,.35,.23,woodColor);
    mesh.box(x,lift-.34,north,3.19,.39,.69,woodColor);
    for(const sign of [-1,1]){
      mesh.box(x+sign*1.61,1.31,north,.17,2.60,.79,light);
      mesh.oval([x+sign*1.92,2.07,north+.51],[.12,.21,.12],0,[1,.60,.24],1.2,8);
    }
    mesh.box(x,lift-.08,(north+loftEnd)/2,w-.25,.16,loftEnd-north+.09,light);
    // Velvet runners, brass studs and two banks of back-bar shelves.
    const wine=[.37,.043,.081],gold=[.96,.61,.18],glass=[[.12,.4,.32],[.55,.18,.042],[.21,.35,.47]];
    for(const dir of [-1,1]){
      const shelf=x+dir*3.76;
      for(let j=0;j<3;j++){
        const y=.69+j*.58;
        mesh.box(shelf,y,north+.49,2.50,.072,.28,woodColor,0,0,0,oldWood);
        for(let i=0;i<8;i++){
          if((i+2*j)%5===0)continue;
          const bx=shelf+(i-3.5)*.268,bz=north+.5,h=.22+.04*((i+j)%3);
          mesh.tube([[bx,y+.04,bz],[bx,y+h,bz],[bx,y+h+.06,bz],[bx,y+h+.15,bz]],[.071,.068,.029,.029],glass[(i+j)%3],.09,6,11);
          mesh.box(bx,y+.14,bz+.067,.095,.093,.012,[.85,.61,.35],0,0,0,fabric);
        }
      }
      const dx=x+dir*3.13;
      for(let j=0;j<9;j++){
        const u=(j-4)*.26,b=2.06+.35*Math.abs(u);
        mesh.box(dx+u,(b+3.06)*.5,loftEnd+.031,.262,3.06-b,.068,wine,0,0,0,fabric);
        mesh.box(dx+u,b+.02,loftEnd+.045,.265,.045,.081,gold,0,.24);
      }
    }
    for(const h of [0,lift]){
      const end=h?loftEnd-.44:south-.25,begin=north+.4;
      mesh.box(x,h+.027,(end+begin)/2,2.04,.018,end-begin,wine,0,0,0,fabric);
      for(const sign of [-1,1])for(const offset of [.87,.94])
        mesh.box(x+sign*offset,h+.039,(end+begin)/2,.023,.005,end-begin,gold,0,.11);
      for(let z=begin+.67;z<end-.3;z+=1.38){
        mesh.ring(x,h+.04,z,.39,.61,0,gold,.12,4);
        mesh.ring(x,h+.04,z,.19,.33,0,gold,.12,4);
      }
    }
    // Stair treads follow the continuously walkable slope used by movement.
    for(const mid of stairs){
      for(let i=0;i<14;i++){
        const dy=lift*(14-i)/14,step=(stairsEnd-loftEnd)/14;
        mesh.box(mid,dy-.085,loftEnd+(i+.50)*step,2.77,.17,step+.009,woodColor);
        mesh.box(mid,dy-.043,loftEnd+(i+.91)*step,2.8,.069,.081,light);
      }
    }
    for(const side of [-1,1]){
      const wallX=x+side*w/2;
      for(let i=0;i<4;i++){
        const zz=north+.5+i*1.12;
        mesh.box(wallX,4.59,zz,.52,3.31,.53,woodColor);
      }
      mesh.box(wallX,5.67,(north+loftEnd)/2,.59,1.26,loftEnd-north,woodColor);
      mesh.box(wallX,3.26,(north+loftEnd)/2,.65,.62,loftEnd-north,light);
      mesh.box(x+side*(w/2-.38),1.69,south+1.65,.24,3.4,.24,woodColor);
      mesh.box(x+side*5.45,1.66,south+1.65,.26,3.34,.26,woodColor);
      mesh.oval([x+side*5.42,2.51,south+1.63],[.18,.24,.18],0,[1,.65,.30],.92,8);
      mesh.lights.push([x+side*5.42,2.51,south+1.8,[1,.58,.22],1.28]);
      mesh.box(x+side*6.2,3.30,south+1.72,7.42,.12,1.92,bronze);
    }
    mesh.box(x,6.53,(north+loftEnd)/2,w+.96,.37,loftEnd-north+1.0,roof);
    mesh.box(x,6.78,(north+loftEnd)/2,w+.30,.15,loftEnd-north+.36,[.62,.26,.175]);
    mesh.box(x,3.49,south+1.17,w+.57,.16,2.52,roof);
    for(let k=0;k<=18;k++){
      const a=k/18,x0=x+(a-.5)*w*.95,y=3.19-.24*Math.sin(a*Math.PI*2)**2;
      if(k<18)mesh.tube([[x0,y,south+2.33],[x0+w*.95/18,3.19-.24*Math.sin((a+1/18)*Math.PI*2)**2,south+2.33]],[.018,.018],[.18,.15,.13],0,5,11);
      mesh.oval([x0,y-.078,south+2.33],[.065,.09,.062],0,[1,.66,.28],1.3,7);
    }
    mesh.box(x,4.23,south+2.32,10.6,1.29,.22,[.34,.21,.17],0,0,0,oldWood);
    for(const d of [-1,1]){
      mesh.box(x+d*5.22,4.28,south+2.49,.12,1.5,.09,bronze);
      mesh.box(x,4.24+d*.674,south+2.43,10.65,.094,.089,bronze);
    }
    const letters={
      S:[[.05,1,.91,1],[.05,1,.05,.54],[.05,.54,.91,.54],[.91,.54,.91,.05],[.91,.05,.05,.05]],
      A:[[.04,.05,.48,1],[.48,1,.94,.05],[.23,.43,.74,.43]],
      L:[[.08,.98,.08,.05],[.08,.05,.88,.05]],
      O:[[.12,.1,.86,.1],[.86,.1,.86,.95],[.86,.95,.12,.95],[.12,.95,.12,.1]],
      N:[[.12,.06,.12,.95],[.12,.95,.86,.06],[.86,.06,.86,.95]]
    };
    Array.from("SALOON").forEach((letter,i)=>{
      const start=x+(i-3)*1.48+.08;
      for(const [a,b,c,e] of letters[letter]){
        const position=(u,v)=>[2*x-start-u,3.81+v*.84,south+2.442];
        const shade=[.91,.73,.45],length=Math.hypot(c-a,(e-b)*.84)||1;
        const nx=-(e-b)*.84/length*.055,ny=(c-a)/length*.065;
        mesh.flat([position(a-nx,b-ny),position(c-nx,e-ny),position(a+nx,b+ny),
          position(a+nx,b+ny),position(c-nx,e-ny),position(c+nx,e+ny)],shade,.38);
      }
    });
    for(const building of terrain.buildings){
      if(building.kind==="saloon")continue;
      const front=building.z+building.d/2;
      const hues=[[.62,.28,.19],[.32,.48,.43],[.55,.37,.22],[.46,.30,.34]];
      const shade=hues[Math.floor(building.x)%hues.length];
      mesh.box(building.x,3.75,front-.32,building.w+.25,.38,.84,shade);
      mesh.box(building.x,3.99,front-.44,building.w+.52,.16,.71,light);
      mesh.box(building.x,3.32,front+.23,building.w+.30,.16,1.53,shade);
    }
    for(const {x:lx,z:lz} of terrain.lamps){
      const offset=(lx+lz)%2?1:-1,cactus=[.27,.53,.30];
      mesh.tube([[lx+offset*2.7,.04,lz],[lx+offset*2.72,.76,lz],[lx+offset*2.67,1.32,lz]],[.17,.145,.05],cactus);
      mesh.tube([[lx+offset*2.69,.55,lz],[lx+offset*3.06,.68,lz+.07],[lx+offset*3.11,.98,lz+.07]],[.11,.10,.03],cactus);
    }
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const norm=a=>{const n=Math.hypot(...a)||1;return a.map(v=>v/n);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function getCamera(eye,look,aspect){
    const f=norm(look.map((v,i)=>v-eye[i]));
    const r=norm([f[2],0,-f[0]]);
    const u=cross(f,r);
    const view=new Float32Array([
      r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,
      -dot(eye,r),-dot(eye,u),dot(eye,f),1
    ]);
    const s=1/Math.tan(.94/2),n=.065,far=115;
    const proj=new Float32Array([s/aspect,0,0,0,0,s,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0]);
    return {f,r,u,s,aspect,eye,view,proj};
  }
  const smoothStep=(v,lo,hi)=>{const a=Math.min(1,Math.max(0,(v-lo)/(hi-lo)));return a*a*(3-2*a);};
  function boardPose(round,actor){
    if(!actor||actor.id||round.execution)return null;
    const clock=round.effectTime??round.time;
    const impact=round.events.findLast(e=>e.type==="break"&&!e.dash&&clock-e.time<.30);
    const active=/^break[0-9]+$/.test(actor.action||"");
    const index=active?Number(actor.action.slice(5)):impact?.i;
    const slot=round.terrain.pallets[index];
    if(!slot)return null;
    const complete=round.pallets[index]==="broken";
    if(complete&&!impact)return null;
    const progress=complete?1:Math.max(0,Math.min(1,actor.amount||0));
    const age=complete?Math.max(0,clock-impact.time):0;
    const follow=1-smoothStep(age,.015,.29);
    const turn=smoothStep(progress,0,.29)*follow;
    const direction=Math.atan2(slot.x-actor.x,slot.z-actor.z);
    const delta=direction-actor.yaw,yaw=actor.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*turn;
    const wind=smoothStep(progress,.16,.68)*(1-smoothStep(progress,.72,1));
    const strike=smoothStep(progress,.66,.99)*follow;
    const lift=smoothStep(progress,.18,.61)*(1-smoothStep(progress,.77,1))+.25*smoothStep(age,0,.12)*follow;
    const reach=Math.min(1.62,Math.max(.49,Math.hypot(slot.x-actor.x,slot.z-actor.z)-.23));
    const thud=complete?Math.sin(age*39)*Math.exp(-age*17):0;
    return {yaw,turn,wind,strike,lift,reach,progress,age,thud,index};
  }
  function exertion(actor){
    const t=Math.max(0,Math.min(1,actor.amount||0)),arc=Math.sin(t*Math.PI);
    const action=actor.action||"";
    if(actor.pickup)return {brace:0,kick:0,duck:1.55*smoothStep(t,0,.26)*(1-smoothStep(t,.33,.79)),stagger:0};
    if(actor.board)return {brace:actor.board.wind,kick:actor.board.strike,duck:0,stagger:0};
    const strike=/^damage/.test(action),reach=/^(hold|carry|execute)/.test(action);
    const brace=strike?Math.sin(Math.PI*Math.min(1,t/.63)):0;
    const kick=strike?Math.sin(Math.PI*Math.max(0,(t-.48)/.52)):0;
    const duck=reach?(action.startsWith("hold")?-.46:1)*arc:0;
    return {brace,kick,duck,stagger:Math.min(1,(actor.stun||0)*2.1)};
  }
  // Intro poses live on render copies only. Never move a spawn or consume a gameplay timer.
  function openingShot(r,id,look,grids,aspect){
    const t=Math.max(0,Math.min(config.introTime,config.introTime+(r.introClock??r.time)));
    const u=t/config.introTime;
    const actors=r.players.map(a=>{
      const p={...a,intro:t,poseTime:t},floor=ShiftEngine.floorY(r.terrain,p);
      if(p.id){
        const glance=-smoothStep(t,.15,.86)+1.98*smoothStep(t,1.3,1.98)-.98*smoothStep(t,2.52,3.54);
        p.yaw+=glance*.28;p.cameraYaw=p.yaw+1.12*glance;
        p.cameraPitch=-.24+.32*smoothStep(t,.32,1.48)-.21*smoothStep(t,2,2.93);
        p.crouch=.25*(1-smoothStep(t,2.5,3.76));
      }else if(p.killer==="mother"){
        const deck=r.terrain.house??r.terrain.saloon?.deck;
        const under=deck&&floor<deck.lift-.1&&p.x>=deck.x0&&p.x<=deck.x1&&p.z>=deck.z0&&p.z<=deck.z1;
        p.anchor=under?deck.lift:floor+8;
        const lift=Math.min(4.2,Math.max(.4,p.anchor-floor-2.12));
        p.hanging=1-smoothStep(t,.1,2.85);
        p.cinematicY=floor+lift*p.hanging+.09*Math.sin(t*7)*p.hanging-.095*Math.sin(Math.PI*smoothStep(t,2.75,3.29));
      }else if(p.killer==="prototype"){
        p.power=smoothStep(t,.94,1.87)*(.78+.22*smoothStep(t,1.98,2.28));
        p.offline=1-smoothStep(t,1.22,2.92);
      }else if(p.blade){
        const caught=2.36,b=p.blade={...p.blade,rare:false,called:.36,caught,returnAt:.18,
          mode:t<caught?"back":t<caught+config.sword.inspectTime?"catch":"hand"};
        if(t<caught){
          const a=ShiftEngine.returnTarget(r,p),side=1-smoothStep(t,.24,caught);
          const f=Math.sin(side*Math.PI);
          b.x=a.x+3.36*Math.cos(p.yaw)*side-.32*Math.sin(p.yaw)*f;
          b.z=a.z-3.36*Math.sin(p.yaw)*side-.32*Math.cos(p.yaw)*f;
          b.y=a.y+.52*f-.43*side;b.returnDistance=3.4;
          b.returnAxis=[Math.cos(p.yaw),.08,-Math.sin(p.yaw)];
        }
      }
      return p;
    });
    const round={...r,players:actors,time:t,effectTime:t},p=actors[id];
    const y=p.cinematicY??ShiftEngine.floorY(r.terrain,p);
    const settle=smoothStep(t,3.19,4),spin=.58*u+.42*smoothStep(u,0,1);
    const angle=look.yaw+Math.PI*spin;
    const tall=!id&&p.killer!=="mother",high=tall?1.31:id?.97:.98;
    const a={x:p.x,y:y+high+settle*((id?1.41:1.77)-high),z:p.z};
    const radius=(id?2.94:p.mother?5.25:4.16)+.31*Math.cos(u*Math.PI*2);
    const elevation=.10+.24*Math.cos(2*Math.PI*u);
    const v=norm([Math.sin(angle),elevation,Math.cos(angle)]);
    // Keep a smooth arc. Fade only intervening scenery, never the subject.
    const d=radius;
    const eye=[a.x+d*v[0],a.y+d*v[1],a.z+d*v[2]],target=[a.x,a.y,a.z];
    if(id&&settle){
      const orbit=followCamera(r,p,look.yaw,look.pitch,t,null,grids,aspect);
      for(let i=0;i<3;i++){eye[i]+=(orbit.eye[i]-eye[i])*settle;target[i]+=(orbit.target[i]-target[i])*settle;}
    }
    return {round,eye,target,cut:1-(id?settle:0)};
  }
  function attackPose(p,time){
    if(p.pulseCharge>0)return {type:"charge",progress:Math.min(1,p.pulseCharge/config.pulseWindup),amount:0,yaw:p.yaw};
    if(p.attackMode){
      if(p.attackMode==="lunge"){
        const age=config.lungeTime-p.attackTime;
        const t=age/(p.cutAt||config.lungeTime);
        return {type:"lunge",progress:.28*smoothStep(age,0,.085)+.72*smoothStep(t,.29,.97),amount:1,yaw:p.attackYaw};
      }
      const shape=ShiftEngine.attackShape(p.attackMode,p.pulseDistance||undefined);
      return {type:p.attackMode,progress:1-p.attackTime/shape.duration,amount:1,yaw:p.attackYaw};
    }
    const animation=p.recovery;
    if(!animation)return {type:"",amount:0,progress:0,yaw:p.yaw};
    const progress=Math.min(1,Math.max(0,(time-animation.ended)/animation.duration));
    if(animation.type==="barrelShake"||animation.type==="clawWipe")
      return {type:animation.type,progress,amount:0,yaw:p.yaw};
    return {type:animation.type,progress:animation.type==="wipe"?progress:1,amount:(1-progress)**1.7,yaw:p.yaw};
  }
  function actionRig(mesh,actor,yaw,baseY,pose,first,time){
    const dark=[.115,.102,.164],ridge=[.34,.09,.20],pad=[.69,.13,.28];
    const effort=exertion(actor),cs=Math.cos(yaw),sn=Math.sin(yaw),lift=(first?-.19:0)-.16*effort.duck-.12*effort.stagger+.055*effort.brace-.1*effort.kick;
    const world=([x,y,z])=>{
      z+=effort.duck*.32+effort.kick*.23;
      return [actor.x+cs*x+sn*z,y+baseY+lift,actor.z+cs*z-sn*x];
    };
    const limb=(joints,radii,color=dark)=>mesh.tube(joints.map(world),radii,color);
    const ball=(x,y,z,r,c)=>mesh.oval(world([x,y,z]),[r,r*.83,r],yaw,c,.15,9);
    if(actor.board&&actor.board.turn>.001){
      const b=actor.board,q=b.strike,high=b.wind;
      const joints=[[.52,1.52,.12],[.62,1.25+.41*high,.42],[.57-.14*q,1.12+.62*high,.65],
        [.39-.21*q,1.22+.84*high-.56*q,.84+(b.reach-.84)*q],
        [.32-.27*q,1.23+.98*high-.67*q,.94+(b.reach-.82)*q]];
      limb(joints,[.155,.143,.11,.075,.009]);
      limb(joints.slice(1).map(([x,h,z])=>[x-.052,h+.03,z]),[.053,.043,.031,.003],ridge);
      if(first)limb([[-.48,1.36,.27],[-.54,1.10+.23*high,.51],[-.49,1.19+.26*high,.77]],[.17,.138,.093]);
      return;
    }
    if(pose.type==="charge"){
      const t=pose.progress*pose.progress*(3-2*pose.progress);
      for(const side of [-1,1]){
        const raise=first?-.24:0,z=first?.68:.23;
        limb([[side*.53,1.67+raise,z-.10],[side*.61,1.27+.25*t+raise,z+.14],
          [side*(.57-.92*t),1.24+.63*t+side*.095+raise,z+.36]], [.18,.142,.112],dark);
        ball(side*(.57-.92*t),1.24+.63*t+side*.095+raise,z+.36,.119,side===1?ridge:dark);
      }
      return;
    }
    const lunge=pose.type==="lunge",wipe=pose.type==="wipe"&&pose.progress<1;
    const windup=lunge?Math.sin(Math.PI*pose.progress**1.45)*pose.amount:0;
    const trail=Math.max(0,Math.min(1,(pose.progress-.20)/.65)),swipe=lunge?trail*trail*(3-2*trail)*pose.amount:0;
    const raised=wipe?Math.min(1,pose.progress/.17,(1-pose.progress)/.18):0;
    const pulse=pose.type.startsWith("pulse")?pose.amount:0;
    const bend=Math.sin(time*4.25)*.038+.055*Math.sin(time*9)*(actor.gaitBlend||0)-.12*swipe;
    const tip=[.54-.92*swipe-.24*raised,1.21+.53*windup+.52*raised-.12*pulse,.66+.93*windup+.12*pulse];
    const wrist=first?[.44,1.18,.35]:[.53,1.46,.06];
    const joints=[wrist,[.59,1.20+.12*raised,.35],
      [.58-.29*swipe,1.17+.28*windup+.19*raised,.47+.41*windup],
      [tip[0]+.10,tip[1]-.08,tip[2]-.16], [tip[0],tip[1]+bend,tip[2]]];
    if(actor.pickup){
      const t=actor.amount,f=smoothStep(t,0,.25)*(1-smoothStep(t,.83,1)),raise=smoothStep(t,.31,.8);
      for(let j=1;j<joints.length;j++){
        const k=j/4;
        joints[j][0]+=f*(.17*raise-.36)*k;
        joints[j][1]+=f*(-.92+1.51*raise)*k;
        joints[j][2]+=f*(.85-1.11*raise)*k;
      }
    }
    limb(joints,[.155,.145,.12,.086,.014],dark);
    const crest=joints.slice(1).map(([x,y,z],i)=>[x-.044,y+.055-i*.007,z-.033]);
    limb(crest,[.048,.042,.024,.004],ridge);
    for(const dir of [-1,1]){
      const sinew=joints.map(([x,h,z],i)=>[x+dir*.089*(1-i*.22),h+.043*Math.sin(i*1.6+time*2.7),z-.041]);
      mesh.tube(sinew.map(world),[.044,.041,.035,.02,.004],[.135,.121,.191],0,7,chitin);
    }
    if(wipe){
      const sweep=Math.max(0,Math.min(1,(pose.progress-.20)/.63));
      const hand=[.21+sweep*.40,1.50+.10*raised,.49+sweep*.19];
      limb([[-.48,1.55,first?.34:.12],[-.18,1.33,.40],hand],[.16,.13,.10],dark);
      ball(hand[0],hand[1],hand[2],.109,pad);
    }
  }
  function kneeJoint(hip,foot){
    const delta=foot.map((value,i)=>value-hip[i]),distance=Math.min(.849,Math.hypot(...delta));
    const direction=norm(delta),upper=.425,lower=.425;
    const along=(distance*distance+upper*upper-lower*lower)/(2*Math.max(distance,.10));
    const bend=Math.sqrt(Math.max(0,upper*upper-along*along));
    const forward=[0,0,1],projection=dot(forward,direction);
    const arc=norm(forward.map((value,i)=>value-direction[i]*projection));
    return hip.map((value,i)=>value+direction[i]*along+arc[i]*bend);
  }
  const heroes=[
    {skin:[.90,.69,.52],hair:[.20,.135,.10],cloth:[.34,.40,.25],accent:[.56,.44,.28]},
    {skin:[.68,.46,.32],hair:[.12,.093,.092],cloth:[.30,.365,.41],accent:[.54,.48,.37]},
    {skin:[.93,.75,.66],hair:[.42,.20,.135],cloth:[.49,.288,.274],accent:[.64,.42,.33]},
    {skin:[.85,.61,.49],hair:[.121,.137,.148],cloth:[.42,.392,.335],accent:[.38,.49,.468]}
  ];
  function prototypeArms(mesh,p,yaw,baseY,pose,first,time){
    const cs=Math.cos(yaw),sn=Math.sin(yaw),rust=[.37,.22,.15],dark=[.137,.129,.124],steel=[.38,.40,.37];
    const warm=[1,.27,.037],cold=[.32,.82,.86];
    const world=([x,y,z])=>[p.x+cs*x+sn*z,y+baseY+bob,p.z+cs*z-sn*x];
    const limb=(joints,radii,color,glow=0,sides=9,mat=5)=>mesh.tube(joints.map(world),radii,color,glow,sides,mat);
    const cinema=p.cinema;
    const raised=pose.type==="charge"?pose.progress*pose.progress*(3-2*pose.progress):0;
    const recoil=pose.type==="rocketShot"||pose.type==="breachShot"?pose.amount:0;
    const gait=(p.gaitBlend||0)*Math.sin(p.gaitPhase??time*9.15)*(1-raised);
    const work=exertion(p),bob=-.17*work.duck-.12*work.stagger+.061*work.brace-.095*work.kick+(p.gaitBlend||0)*.037*Math.sin((p.gaitPhase??time*9.15)*2)+(first?0:p.vault?.duration?Math.sin(p.vault.time/p.vault.duration*Math.PI)*.52:0);
    const charged=p.chargeMode==="breach"||pose.type==="breachShot";
    const glow=charged?warm:cold;
    const shoulder=first?[-.47,1.31,.27]:[-.52,1.77,.03];
    const elbow=[-.58,1.24+.32*raised,.34+.21*raised];
    const start=[-.53+.20*raised,1.11+.42*raised,.50+.13*raised-.12*recoil];
    const end=[-.53+.20*raised,1.14+.43*raised,.90+.38*raised-.13*recoil];
    start[1]-=.042*gait;end[1]-=.05*gait;start[2]+=.10*gait;end[2]+=.13*gait;
    const flick=pose.type==="barrelShake"&&pose.progress<1&&!cinema;
    if(flick){
      // Draw the left forearm in, snap it down twice and let the joint settle.
      const t=pose.progress,up=smoothStep(t,0,.24)*(1-smoothStep(t,.71,1));
      const snap=(a,b,c)=>smoothStep(t,a,b)*(1-smoothStep(t,b,c));
      const swing=snap(.235,.315,.49)+.86*snap(.515,.59,.79);
      const bounce=snap(.40,.48,.54)+.63*snap(.70,.79,.91);
      elbow[0]-=.12*up;elbow[1]+=.20*up-.08*swing;elbow[2]+=.08*up;
      start[0]+=.21*up-.08*swing;
      start[1]+=.345*up-.155*swing+.04*bounce;
      start[2]+=.093*up+.045*swing;
      // Rotate the rigid barrel about the wrist without stretching its rings.
      const heading=.54*up-.74*swing+.12*bounce;
      const pitch=.27*up-.91*swing+.17*bounce;
      end[0]=start[0]+.402*Math.sin(heading)*Math.cos(pitch);
      end[1]=start[1]+.030+.402*Math.sin(pitch)-.008*gait;
      end[2]=start[2]+(.40+.03*gait)*Math.cos(heading)*Math.cos(pitch);
    }
    if(cinema){
      const lock=cinema.aim;
      start[0]+=.38*lock;start[1]-=.13*lock;start[2]-=.17*cinema.shot;
      end[0]+=.53*lock;end[1]-=.77*lock;end[2]+=.31*lock-.21*cinema.shot;
    }
    limb([shoulder,elbow,start],[.174,.143,.123],rust,0,12,11);
    mesh.oval(world(elbow),[.153,.134,.151],yaw,dark,0,9,11);
    limb([start,end],[.18,.203],dark,0,12,11);
    const along=t=>start.map((value,i)=>value+(end[i]-value)*t);
    for(const ring of [.14,.58,.82])limb([along(ring),along(ring+.07)],[.201,.214],steel,0,12,11);
    limb([[shoulder[0]-.079,shoulder[1],shoulder[2]],[elbow[0]-.139,elbow[1]-.055,elbow[2]],
      [start[0]-.124,start[1]-.063,start[2]+.16]],[.036,.025,.023],steel);
    const barrel=end.map((v,i)=>v+(start[i]-end[i])*.28);
    limb([barrel,end],[.22,.236],rust,0,12,11);
    limb([end,flick?along(1.26):[end[0],end[1],end[2]+.105]],[.16,.145],glow,raised*(charged?1.95:.56)+recoil*.35+(cinema?.aim??0)*.62+(cinema?.shot??0)*1.8);
    const lunge=pose.type==="lunge"?Math.sin(pose.progress**1.46*Math.PI*.78)*pose.amount:0;
    const shake=pose.type==="wipe"&&pose.progress<1?Math.sin(pose.progress*Math.PI*7)*Math.sin(pose.progress*Math.PI):0;
    const wrist=first?[.43,1.13,.37]:[.56,1.18,.13];
    wrist[2]+=.28*work.duck+.12*work.kick-.092*gait;
    const tip=[.54-.71*lunge+shake*.25,1.12+lunge*.37+shake*.30+.06*gait,.82+lunge*.81-.21*gait];
    if(p.pickup){
      const t=p.amount,lift=smoothStep(t,.29,.78),reach=smoothStep(t,0,.27)*(1-smoothStep(t,.8,1));
      wrist[1]+=reach*(-.44+.94*lift);wrist[2]+=.46*reach;
      tip[0]-=.24*reach;tip[1]+=reach*(-.77+1.44*lift);tip[2]+=reach*(.62-.98*lift);
    }
    if(p.board){
      const b=p.board;
      tip[1]+=.74*b.wind-.78*b.strike;tip[2]+=(b.reach-.79)*b.strike;tip[0]-=.36*b.strike;
      wrist[1]+=.39*b.wind-.26*b.strike;wrist[2]+=.18*b.strike;
    }
    mesh.oval(world(along(.997)),[.154,.152,.051],yaw,[.045,.053,.056],0,10,11);

    for(const d of [-1,1])limb([along(.17),along(.61),along(.87)].map(([x,y,z])=>[x+d*.192,y+.045,z]),[.022,.03,.021],steel,0,6,11);
    const joint=[.59,1.27,.20],shoulderRight=first?[.55,1.37,.19]:[.53,1.74,.01];
    limb([shoulderRight,joint,wrist],[.152,.113,.091],rust,0,12,11);
    mesh.oval(world(joint),[.13,.13,.115],yaw,dark,0,9,11);
    limb([[shoulderRight[0]+.10,shoulderRight[1]-.07,shoulderRight[2]],
      [.71,1.34,.26],[wrist[0]+.064,wrist[1]-.045,wrist[2]]],[.027,.023,.016],steel);
    for(let i=0;i<5;i++){
      const offset=(i-2)*.034,twist=Math.sin(time*8+i*1.35)*(.06+lunge*.08);
      limb([[wrist[0]+offset,wrist[1],wrist[2]],[.54+offset-.16*lunge,1.11+offset*.48,.49+lunge*.31],
        [tip[0]+offset*3,tip[1]+twist,tip[2]-.16],[tip[0]+offset*4,tip[1]+twist*.81-.048,tip[2]+offset]],
        [.041,.037,.026,.008],i%3===0?[.68,.22,.11]:i%3===1?[.08,.087,.11]:[.33,.24,.135]);
    }
    if(shake!==0){
      for(let i=0;i<3;i++){
        const point=world([tip[0]+.095*i+shake*.1,tip[1]+.06-i*.044,tip[2]+.14+.11*i]);
        mesh.oval(point,[.024,.018,.036],yaw,[.65,.035,.038],.23,6);
      }
    }
  }
  function prototypeModel(mesh,p,time,round){
    const y=p.cinematicY??(ShiftEngine.floorY(round.terrain,p)+ShiftEngine.skillLift(p)),yaw=p.yaw,cs=Math.cos(yaw),sn=Math.sin(yaw);
    const rust=[.40,.23,.145],oxide=[.275,.306,.283],steel=[.39,.40,.37],coal=[.112,.117,.127],hot=[1,.27,.078];
    const weight=p.gaitBlend??(p.moved?1:0),gait=weight*Math.sin(p.gaitPhase??time*9.15),breath=Math.sin(time*2.15)*.016;
    const vault=p.vault?.duration?Math.sin(p.vault.time/p.vault.duration*Math.PI)*.52:0;
    const offline=p.offline??0,power=p.power??1;
    const work=exertion(p),load=p.cinema?.stomp??0,bodyRock=-.26*work.duck-.12*work.kick-.19*work.stagger+.042*Math.sin((p.gaitPhase??time*9.15)*2)*weight+.035*(p.cinema?.ring??0);
    const world=([x,h,z])=>{
      const upper=Math.max(0,Math.min(1,(h-.44)*1.32));
      const bow=offline*smoothStep(h,.84,2.08);
      h-=.26*bow;z+=.29*bow;
      x+=upper*(.043*gait-.105*load);
      z+=upper*(.086*load-.09*(p.cinema?.shot||0)+.125*vault+.15*work.duck+.12*work.stagger);
      return [p.x+x*cs+z*sn,h+y+vault+upper*bodyRock,p.z+z*cs-x*sn];
    };
    const shell=(x,h,z,rx,ry,rz,color,glow=0)=>mesh.oval(world([x,h,z]),[rx,ry,rz],yaw,color,glow,mesh.detail,glow?5:11);
    const plate=(x,h,z,w,height,d,color,angle=0)=>mesh.box(...world([x,h,z]),w,height,d,color,yaw+angle,0,0,iron);
    const cable=(joint,radius,color)=>mesh.tube(joint.map(world),radius,color);
    shell(0,1.53,.014,.457,.374,.282,rust);
    shell(0,1.55,-.037,.42,.338,.295,coal);
    shell(0,1.705,.055,.429,.229,.258,oxide);
    shell(0,1.29,.041,.308,.181,.227,rust);
    cable([[0,1.02,0],[0,1.28,-.04],[0,1.59,-.14]],[.16,.139,.122],steel);
    shell(0,1.08,-.035,.304,.167,.216,coal);
    shell(0,1.94,.075,.153,.187,.144,coal);
    const head=2.106+breath*power-.12*offline-.074*(p.cinema?.aim||0);
    // Worn protective brow, pressure tank, cooling ribs and high voltage bus.
    for(const d of [-1,1]){
      plate(d*.243,1.66,.248,.199,.269,.09,oxide,d*.43);
      plate(d*.25,1.66,.30,.103,.155,.05,coal,d*.43);
      plate(d*.24,1.65,.33,.043,.095,.03,hot,d*.43);
      plate(d*.493,1.82,.036,.258,.108,.398,oxide,.1*d);
      plate(d*.536,1.783,.046,.169,.049,.4,steel);
      cable([[d*.21,1.205,-.29],[d*.21,1.325,-.29],[d*.21,1.844,-.285],[d*.21,1.93,-.271]],[.071,.124,.124,.067],rust);
      for(let j=0;j<3;j++)plate(d*.21,1.345+j*.214,-.364,.247,.037,.118,steel);
      cable([[d*.228,1.913,-.245],[d*.331,2.079,-.263],[d*.34,2.209,.011],[d*.227,head,.119]],[.035,.037,.034,.026],coal);
      if(mesh.detail>7)for(let i=0;i<4;i++)shell(d*(.14+i*.036),head+.118,.274-.024*i,.018,.019,.016,steel);
    }
    plate(0,head+.11,.303,.44,.049,.121,rust);
    plate(0,head+.111,.367,.33,.016,.018,steel);
    plate(0,1.313,.254,.315,.094,.035,coal);
    for(let i=0;i<6;i++)plate((i-2.5)*.043,1.314,.277,.024,.069,.021,i%2?rust:steel);
    shell(0,head,.091,.273,.241,.234,oxide);
    shell(0,head+.119,.054,.262,.154,.207,rust);
    shell(.005,head-.127,.207,.216,.118,.141,steel);
    shell(0,head-.015,.297,.208,.121,.094,coal);
    shell(.086,head+.011,.374,.077,.063,.045,rust);
    const lens=c=>c.map(x=>x*(.065+.935*power));
    shell(.086,head+.011,.408,.051,.041,.019,lens(hot),1.64*power);
    shell(-.113,head+.017,.360,.031,.026,.023,lens([.71,.56,.27]),.69*power);
    shell(-.061,head+.022,.376,.018,.016,.014,lens([.71,.56,.27]),.66*power);
    for(let i=0;i<5;i++)plate((i-2)*.059,head-.119,.336,.028,.080,.025,coal,-.08);
    for(const i of [0,1,2])plate(.164+i*.023,head+.144-i*.034,.219-i*.009,.046,.017,.041,steel,-.3);
    cable([[-.175,head+.076,.249],[-.230,head+.027,.212],[-.235,head-.12,.237],[-.201,1.897,.182]],
      [.025,.023,.021,.015],rust);
    for(let row=0;row<5;row++)plate(-.015,1.45+row*.046,.303,.36-row*.009,.022,.042,(row%2?steel:oxide),-.04);
    for(const side of [-1,1]){
      const f=side===1?p.cinema:null,b=side===1?p.board:null;
      const up=b?.lift*.62|| (f?.stepUp??(side===1?.26*work.brace+.21*work.kick:0));
      const stomp=b?b.strike*b.reach:f?.stomp??(side===1?.84*work.kick:0),grind=f?.grind??0;
      const stride=gait*side,liftFoot=weight*Math.max(0,side*Math.cos(p.gaitPhase??time*9.15))*.22;
      const shin=-stride*.31+stomp*.83+grind,hip=[side*.202,1.00,-.05];
      const knee=[side*(.226-.038*stomp),.558+up*.62+liftFoot*.54,-stride*.13+.126+stomp*.51+liftFoot*.5];
      const ankle=[side*(.258-.13*stomp),.165+up+stomp*.12+liftFoot,shin];
      shell(side*.435,1.735,-.025,.222,.185,.217,rust);
      shell(side*.501,1.671,.00,.149,.143,.143,coal);
      shell(side*.402,1.748,.113,.148,.108,.166,oxide);
      cable([hip,knee,ankle],[.135,.098,.095],coal);
      shell((hip[0]+knee[0])*.5,(hip[1]+knee[1])*.5,(hip[2]+knee[2])*.5,.146,.235,.141,oxide);
      const piston=[knee[0]+side*.093,knee[1]-.02,knee[2]-.035],socket=[ankle[0]+side*.093,ankle[1]+.067,ankle[2]];
      cable([piston,socket],[.041,.033],steel);
      plate(ankle[0],ankle[1]-.119,shin+.135,.31,.069,.416,coal);
      plate(ankle[0],ankle[1]-.038,shin+.30,.258,.107,.099,oxide);
      shell(knee[0],knee[1],knee[2]+.07,.121,.114,.104,steel);
      shell(ankle[0],ankle[1]+.132,shin+.032,.138,.185,.134,rust);
      shell(ankle[0],ankle[1]-.046,shin+.103,.146,.107,.232,coal);
      shell(ankle[0],ankle[1]-.022,shin+.199,.135,.086,.165,rust);
      const leg=side*.31;
      cable([[leg,.985,-.07],[leg,.685+up*.34,stride*.07+stomp*.29],[leg,.457+up*.69,stride*.06+stomp*.62],[ankle[0],ankle[1]+.031,shin]],
        [.037,.041,.029,.029],steel);
      cable([[side*.18,head-.13,.129],[side*.222,1.979,.085],[side*.246,1.857,-.125]],
        [.038,.037,.023],side===1?coal:rust);
      for(let i=0;i<5;i++){
        const t=time*4.2+side+i*1.10,dx=.23+i*.028,h=1.86-i*.182;
        cable([[side*dx,h,-.22],[side*(.35+i*.065),h-.15,-.366],
          [side*(.52+i*.056+Math.sin(t)*.083),h-.25,-.46+Math.cos(t)*.105],
          [side*(.46+i*.061+Math.sin(t+.5)*.11),h-.36,-.45+Math.cos(t+.18)*.14]],
          [.036,.033,.024,.012],i%3===0?rust:i%3===1?coal:steel);
      }
      if(mesh.detail>7){
        cable([[side*.334,1.615,.235],[side*.425,1.436,.306],[side*.351,1.228,.280],[side*.24,1.12,.236]],
          [.033,.028,.025,.015],side>0?rust:steel);
        cable([[side*.25,1.408,.253],[side*.314,1.284,.277],[side*.212,1.171,.265]],
          [.025,.022,.015],coal);
      }
      if(mesh.detail>7)for(let i=0;i<3;i++)shell(side*(.21+i*.057),1.63+i*.041,.282-i*.022,.022,.022,.016,steel);
    }
    prototypeArms(mesh,p,yaw,y-.2*offline,attackPose(p,p.poseTime??round.time),false,time);
  }
  function drawRockets(mesh,round){
    for(const r of round.rockets??[]){
      const glow=r.breach?[1,.37,.075]:[.64,.88,1];
      const point=distance=>[r.x-r.dx*distance,r.y-r.dy*distance,r.z-r.dz*distance];
      mesh.tube([point(1.05),point(.44),point(.29),point(0)],[.016,.093,.083,.045],glow,1.38);
      mesh.tube([point(.38),point(.19)],[.106,.108],[.35,.36,.41],.34);
    }
    for(const e of round.events){
      const age=round.time-e.time;
      if(age>.39||!["rocketImpact","breach"].includes(e.type))continue;
      const base=e.y??1.4,color=e.breach||e.type==="breach"?[1,.49,.10]:[.76,.86,.94];
      for(let i=0;i<9;i++){
        const angle=i*2.39,distance=age*(3.25+(i%3)*1.25);
        mesh.oval([e.x+Math.sin(angle)*distance,base+Math.cos(angle)*distance*.64,e.z+Math.cos(angle)*distance],
          [.049,.046,.048],0,color,.96-age,6);
      }
    }
  }

  function motherRearing(actor){
    const m=actor.mother;
    const t=m?Math.min(1,m.charge/(m.perch?config.mother.dropPrepare:config.mother.wallPrepare)):0;
    return t*t*(3-2*t);
  }
  function motherClaws(mesh,actor,time,world,first=false){
    const pose=attackPose(actor,actor.poseTime??time),strokes=pose.type==="lunge"?Math.sin(pose.progress*Math.PI*.85):0;
    const drink=pose.type==="wipe"&&pose.progress<1?Math.sin(Math.PI*pose.progress)**.75:0;
    const t=pose.progress;
    const clean=pose.type==="clawWipe"&&!actor.cinema?smoothStep(t,0,.22)*(1-smoothStep(t,.77,1)):0;
    const rub=Math.sin(5*Math.PI*smoothStep(t,.16,.84));
    const rearing=motherRearing(actor);
    const mouth=[0,1.00,.76],bone=[.30,.204,.128],chitin=[.186,.145,.105],blood=[.59,.055,.047];
    for(const side of [-1,1]){
      const twitch=drink*Math.sin(pose.progress*23+side)*.035;
      const shoulder=[side*.31,.91,.39],joint=[side*(.66-.13*drink+.12*strokes),.77+.22*drink+.19*rearing,.77+.15*strokes-.10*rearing];
      const work=exertion(actor),thrust=actor.cinema?.claws??(work.kick+work.duck*.5);
      joint[1]+=.14*thrust+.18*work.brace-.107*work.stagger;joint[2]+=.14*thrust;
      const palm=[side*(.58-.36*drink-.28*strokes-.29*thrust),.67+.34*drink+twitch+.33*rearing-.32*thrust,1.00-.19*drink+.42*strokes-.12*rearing-.18*thrust];
      palm[1]+=.31*work.brace-.085*work.stagger;palm[2]+=.52*work.kick;
      if(actor.pickup){
        const lift=smoothStep(actor.amount,.29,.78),f=smoothStep(actor.amount,.05,.23)*(1-smoothStep(actor.amount,.83,1));
        palm[0]+=f*(.38*lift-side*.28);palm[1]+=f*(-.19+.97*lift);palm[2]-=.68*f*lift;
        joint[1]+=.48*f*lift;
      }
      if(actor.board){
        const b=actor.board;
        palm[0]=palm[0]*(1-b.strike)+side*.22*b.strike;
        palm[1]+=.33*b.wind;
        palm[1]+=(.395-palm[1])*b.strike;
        palm[2]+=(b.reach-.14-palm[2])*b.strike;
        joint[1]+=.14*b.wind;
      }
      if(clean){
        // Draw both pincers together. Offset the two hands in depth as they slide past.
        joint[0]-=side*.19*clean;
        joint[1]+=(.14+.047*side*rub)*clean;
        joint[2]+=(.08-.05*side*rub)*clean;
        palm[0]+=(side*(.205+.021*rub)-palm[0])*clean;
        palm[1]+=(.96+.054*side+.041*rub-palm[1])*clean;
        palm[2]+=(1.03+side*.128*rub-palm[2])*clean;
      }
      const upper=[palm[0]-side*(.14+.056*clean),palm[1]+.036,palm[2]+.29-.17*drink];
      const lower=[palm[0]-side*.20,palm[1]-.12+.08*drink,palm[2]+.23-.13*drink];
      const size=first?1.09:1;
      mesh.tube([shoulder,joint,palm].map(world),[.133*size,.116,.115],chitin,0,10,11);
      mesh.tube([palm,upper,[upper[0]-side*.095,upper[1]-.052,upper[2]+.055]].map(world),[.096,.055,.008],bone,0,10,11);
      mesh.tube([palm,lower,[lower[0]-side*.073,lower[1]+.010,lower[2]+.05]].map(world),[.085,.043,.007],chitin,0,10,11);
      if(drink>.26){
        const thread=[upper.map((v,i)=>v*.61+mouth[i]*.39),mouth].map(world);
        if(Math.hypot(...thread[1].map((v,i)=>v-thread[0][i]))>.017)mesh.tube(thread,[.019,.008],blood,.16,6);
        mesh.oval(world([upper[0],upper[1]-.05,upper[2]]),[.036,.051,.030],actor.yaw,blood,.11,6);
      }
    }
  }
  function motherModel(mesh,p,time,round){
    const m=p.mother,flight=m?.flight,perch=m?.perch??(flight?.end.mode==="climb"?flight.end:null);
    const y=p.cinematicY??(ShiftEngine.floorY(round.terrain,p)+ShiftEngine.skillLift(p)),yaw=p.yaw,cs=Math.cos(yaw),sn=Math.sin(yaw);
    const fraction=perch?(m.perch?1:Math.max(0,flight.elapsed/flight.duration*2-1)):0;
    const fold=p.hanging?.66*p.hanging:p.cinema?.pounce?(p.cinema.pounce*.67):flight?.end.mode==="drop"?.72:flight?.end.mode==="climb"?.48:0;
    const sway=Math.sin(time*3.1)*.028,rearing=motherRearing(p),weight=p.gaitBlend||Number(p.moved||false);
    const effort=exertion(p),rotation=rearing*.45-.103*effort.duck-.076*effort.stagger+.068*effort.brace+.19*(p.cinema?.pounce||0)-.063*(p.cinema?.claws||0),cr=Math.cos(rotation),sr=Math.sin(rotation);
    const transform=([x,h,z])=>{
      const ground=[p.x+x*cs+z*sn,y+h,p.z-x*sn+z*cs];
      if(!perch||!fraction)return ground;
      const vertical=[p.x+perch.nz*x+perch.nx*(h-.51),y+z+.17,p.z-perch.nx*x+perch.nz*(h-.51)];
      return ground.map((v,i)=>v+(vertical[i]-v)*fraction);
    };
    const world=([x,h,z])=>transform([x,h*cr+(z+.83)*sr,(z+.83)*cr-h*sr-.83]);
    const obsidian=[.124,.126,.112],armor=[.233,.232,.174],under=[.123,.092,.071],scar=[.41,.131,.091],eye=[1,.187,.079];
    const oval=(x,h,z,rx,ry,rz,color,glow=0)=>mesh.oval(world([x,h,z]),[rx,ry+(rz-ry)*fraction,rz+(ry-rz)*fraction],
      fraction>0?Math.atan2(perch.nx,perch.nz):yaw,color,glow,mesh.detail,glow?5:chitin);
    const tube=(points,radii,color,glow=0)=>mesh.tube(points.map(world),radii,color,glow,mesh.detail>10?11:8,chitin);
    if(p.anchor&&p.intro<3.36){
      const lift=smoothStep(p.intro,2.8,3.36);
      const top=[p.x-.71*sn,p.anchor,p.z-.71*cs];
      for(const d of [-1,0,1]){
        const a=world([d*.27,1.61,-.71+d*.11]);
        const point=f=>a.map((x,k)=>x+(top[k]-x)*f);
        mesh.tube([point(lift),point(lift+(1-lift)*.24),top],[.015,.009,.006],[.75,.82,.85],.35,6);
      }
    }
    oval(0,1.23+sway,-.71,.66,.63,.95,obsidian);
    oval(0,1.42+sway,-.74,.56,.47,.86,armor);
    for(let i=0;i<5;i++){
      const dz=(i-2)*.296,k=Math.sqrt(1-(dz/.98)**2),h=1.23+sway;
      const rib=[];
      for(let j=-5;j<=5;j++){
        const a=j*.34;
        rib.push([.67*k*Math.sin(a),h+.688*k*Math.cos(a),-.71+dz-.098*Math.cos(a)]);
      }
      tube(rib,rib.map((v,j)=>.019+.026*Math.sin(j*.314)),i%2?under:obsidian);
      for(const d of [-1,1])oval(d*(.25+.045*Math.cos(i)),h+.632*k,-.73+dz,.058,.037,.087,scar,.19);
    }
    oval(0,.84,.21,.484,.336,.59,under);
    oval(0,1.003,.29,.45,.315,.50,armor);
    oval(0,.99,.63,.348,.237,.28,obsidian);
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const phase=(p.cinema?time*10.4:p.gaitPhase??time*10.4)+i*Math.PI*.94+(side>0?0:Math.PI);
        const grounded=flight?.end||perch?0:weight,gait=grounded*Math.sin(phase);
        const spreadStep=.064*Math.cos(phase)*grounded;
        const h=.76+i*.057,jointZ=.46-i*.39,spread=.94+Math.sin((i+1)*.64)*.42;
        const endZ=1.29-i*.885+gait*.36;
        const lift=grounded*Math.max(0,-Math.cos(phase))*.27;
        const thigh=[side*(spread-fold*.36+spreadStep),h+.30+i*.061+lift*.48,jointZ+gait*.15];
        const ankle=[side*(spread+.37-fold*.57),.22+lift+fold*.36,endZ];
        const tip=[side*(spread+.49-fold*.55),.055+lift+fold*.54,endZ+.12];
        if(rearing>.01&&i>=2){
          mesh.tube([world([side*.34,h,jointZ]),world(thigh),transform(ankle),transform(tip)],
            [.132,.101,.048,.009],i%2?obsidian:armor,0,9,chitin);
        }else{
          ankle[1]+=rearing*.23;tip[1]+=rearing*.31;
          tube([[side*.34,h,jointZ],thigh,ankle,tip],[.132,.101,.048,.009],i%2?obsidian:armor);
        }
        oval(thigh[0],thigh[1],thigh[2],.109,.112,.12,under);
        if(mesh.detail>7){
          const spine=thigh.map((v,k)=>v*.61+ankle[k]*.39);
          tube([thigh,spine,[spine[0]+side*.104,spine[1]+.061,spine[2]-.066]],[.094,.067,.004],obsidian);
          tube([thigh,[thigh[0]+side*.071,thigh[1]+.14,thigh[2]-.056]],[.049,.003],under);
        }
        if(mesh.detail>8)tube([thigh,[thigh[0]*.91,thigh[1]+.009,thigh[2]-.16]],[.05,.014],scar);
      }
      for(let i=0;i<3;i++){
        const x=side*(.076+i*.087),h=1.039+(i===1?.067:0),z=.908-i*.028;
        oval(x,h,z,.064-i*.01,.055-i*.006,.038,eye,1.22-i*.17);
      }
      const click=.033*Math.sin(time*5.3+side);
      tube([[side*.137,.99,.805],[side*.173,.884,.951],[side*.082,.734+click,.953],[side*.046,.724+click,.891]],[.076,.071,.032,.006],under);
      tube([[side*.216,1.059,.827],[side*.132,1.149,.865],[side*.038,1.116,.925]],[.06,.044,.011],obsidian);
      tube([[side*.09,1.81+sway,-1.23],[side*.31,1.83+sway,-.82],[side*.18,1.78+sway,-.47]],[.062,.081,.026],scar);
      tube([[side*.35,1.38+sway,-1.39],[side*.56,1.48+sway,-.95],[side*.54,1.42+sway,-.49]],[.051,.083,.023],under);
    }
    motherClaws(mesh,p,round.time,world);
  }
  function motherFirstPerson(mesh,p,time,yaw,pitch,base){
    const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch),eye=config.mother.eye+motherRearing(p)*.37;
    const world=([x,h,z])=>{
      const offset=h-config.mother.eye-.21,forward=z*cp-offset*sp;
      return [p.x+x*cy+forward*sy,base+eye+z*sp+offset*cp,p.z-x*sy+forward*cy];
    };
    motherClaws(mesh,p,time,world,true);
  }
  function webPattern(mesh,x,y,z,radius,glow=.67){
    const color=[.66,.72,.56],height=y+.07;
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,b=(i+1)*Math.PI/4,px=Math.sin(a)*radius,pz=Math.cos(a)*radius;
      mesh.flat([[x,height,z],[x+px,height,z+pz],[x+px+.034,height,z+pz-.036]],color,glow);
      for(const size of [.36,.65,.95]){
        const end=[x+Math.sin(b)*radius*size,height,z+Math.cos(b)*radius*size];
        const start=[x+px*size,height,z+pz*size];
        mesh.flat([start,end,[start[0]+.055,height,start[2]-.032],end,[end[0]+.055,height,end[2]-.032],[start[0]+.055,height,start[2]-.032]],color,glow);
      }
    }
  }

  function fieldCoat(mesh,world,shade,trim,bend,short,phase,weight,style){
    const layers=style===0?[[.234,1.31,.161],[.223,1.12,.170],[.248,.88,.18],[.235,.71,.18]]:
      style===1?[[.231,1.34,.173],[.205,1.17,.155],[.273,.82,.201],[.329,.38,.236]]:
      style===2?[[.225,1.34,.174],[.214,1.16,.172],[.268,.96,.198],[.30,.70,.204]]:
      [[.228,1.32,.161],[.209,1.15,.161],[.227,.98,.168],[.254,.79,.183]];
    const count=Math.max(11,mesh.detail+6),open=style===1?.39:style===2?.18:.12;
    const ring=(row,i)=>{
      const [rx,h,rz]=layers[row],a=open+i/count*(Math.PI*2-open*2);
      const sway=weight*Math.sin(phase+Math.cos(a)-row*.42)*row*.015;
      const flare=row*row*.006*weight;
      const x=Math.sin(a)*(rx+flare+.011*Math.sin(a*7+row*.36)+.004*Math.sin(15*a-row*.31))+sway;
      const z=Math.cos(a)*(rz+flare)+bend-row*.021*weight*(1+.65*Math.sin(phase*2-row*.55));
      const hem=row===3?(Math.sin(a*5)*.021+(style===1?.10*Math.sin(a):0)):0;
      const point=world([x,h-short+hem,z]),u=a*rx,v=h;
      const origin=world([sway,h-short+hem,bend]),normal=norm(point.map((v,k)=>v-origin[k]));
      return {point,normal,u,v};
    };
    for(let i=0;i<count;i++)for(let row=0;row<3;row++){
      const a=ring(row,i),b=ring(row,i+1),c=ring(row+1,i),d=ring(row+1,i+1);
      const tone=tint(shade,.98+.106*Math.sin(i*2.9+row));
      for(const q of [a,b,c,c,b,d])mesh.vertex(q.point,tone,0,...q.normal,0,12,q.u,q.v);
    }
    const edge=(row)=>Array.from({length:count+1},(_,i)=>ring(row,i).point);
    for(const i of [0,count]){
      const points=layers.map((_,row)=>ring(row,i).point);
      mesh.tube(points,[.013,.014,.017,.018],trim,0,6,12);
    }
    if(mesh.detail>6)mesh.tube(edge(3),Array(count+1).fill(.011),trim,0,6,12);
  }

  function survivorMotion(p,clock){
    const vault=p.vault,t=vault?Math.min(1,vault.time/vault.duration):0;
    const air=vault?Math.sin(t*Math.PI):0;
    const landing=Math.max(0,Math.min(1,((p.vaultLandUntil??0)-clock)/.19));
    const dropStart=p.palletGesture?.started??Infinity;
    const dropActive=clock>=dropStart&&clock<p.palletGesture?.until;
    const dropPhase=dropActive?Math.min(1,(clock-dropStart)/config.palletDropTime):0;
    const drop=dropActive?Math.sin(dropPhase*Math.PI):0;
    const action=p.action?.match(/^[a-zA-Z]+/)?.[0]??"";
    const low=action==="repair"?1:(action==="heal"||action==="selfHeal")?.85:action==="rescue"?.36:action==="gate"?.48:0;
    return {vault,t,air,landing,drop,dropActive,dropPhase,low,action,levitation:air*(vault?.kind==="pallet"?.41:.62)};
  }
  function footCycle(theta,walk,weight,injured,side){
    const cycle=((theta/(Math.PI*2))%1+1)%1;
    const support=walk?.61:.42;
    const stride=(walk?.357:.368)*(injured&&side<0?.85:1)*weight;
    if(cycle<support)return {forward:stride*(1-2*cycle/support),lift:0};
    const t=(cycle-support)/(1-support),returning=t*t*(3-2*t);
    const heel=Math.sin(Math.PI*t)*weight;
    return {forward:stride*(2*returning-1)-heel*(walk?.036:.153),lift:heel*(walk?.108:.27)*(1.32-.64*t)};
  }
  function vaultLimbs(body,side){
    const {t,air,vault}=body,lead=side===1,high=vault.kind==="window",fast=vault.fast;
    const ramp=(a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)};
    const plant=ramp(.015,lead?.32:.38)*(1-ramp(lead?.55:.62,.89));
    const tuck=ramp(lead?.04:.13,lead?.38:.47)*(1-ramp(lead?.56:.70,lead?.88:.99));
    const travel=t*t*(3-2*t),span=Math.hypot(vault.tx-vault.x,vault.tz-vault.z);
    const reach=lead?.42:-.34,release=(lead?.18:-.19)*Math.sin(Math.PI*ramp(.55,1));
    const foot=[side*(.129+.075*tuck),.115+tuck*(high?.51:.43),reach*tuck+release];
    const wrist=[side*(.266+.082*air),.94+plant*((high?1.06:.93)-body.levitation-.94),
      .19+plant*(Math.max(-.55,Math.min(.52,(.5-travel)*span))-.19)];
    const elbow=[side*(.28+.17*plant),1.11-.27*plant,.12+.46*(wrist[2]-.16)];
    return {foot,wrist,elbow};
  }
  function survivorRig(mesh,p,ctx){
    const {world,ball,pipe,gait,pace,phase,weight,moving,injured,prone,carried,time,body,yaw}=ctx;
    const style=p.hero??p.id-1,a=heroes[style],coat=a.cloth,deep=tint(coat,.51),boots=[.178,.137,.103],lining=a.accent;
    const low=!carried&&!prone&&!body.vault&&!p.cinemaVictim?p.crouch||0:0;
    const em=p.gesture&&p.status==="up"&&!body.vault&&!body.low&&!body.dropActive&&!p.cinemaVictim&&!p.item?.mode&&!p.webBrushing?p.gesture:null;
    const stamp=p.poseTime??body.clock;
    const age=em?stamp-em.at:0;
    const amount=em?smoothStep(age,0,.20)*(1-smoothStep(stamp,em.until-.23,em.until)):0;
    const dance=em?.kind===4?amount:0,beat=age*9.15;
    const head=(h,z,flat=false)=>{
      const skin=tint(a.skin,.89),shadow=tint(skin,.54),hair=a.hair;
      const delta=(p.cameraYaw??yaw)-yaw,rest=!(carried||p.cinemaVictim);
      const twist=(em?.kind===3?.74*Math.sin(12*age)*amount:0)+(rest?Math.max(-1.18,Math.min(1.18,Math.atan2(Math.sin(delta),Math.cos(delta)))):0);
      const tip=p.cellDeath?-.72*smoothStep(time,.18,1.08):rest?Math.max(-.37,Math.min(.33,(p.cameraPitch??0)*.53-.11*body.low-.05*injured+.021*Math.sin(time*2.35+style))):0;
      const ct=Math.cos(twist),st=Math.sin(twist),cp=Math.cos(tip),sp=Math.sin(tip);
      const turn=([x,dy,dz])=>{
        const vertical=.116+dy,forward=dz*cp-vertical*sp;
        return [x*ct+forward*st,h-.116+vertical*cp+dz*sp,z+forward*ct-x*st];
      };
      const form=(x,dh,dz,rx,ry,rz,color,glow=0,mat=5)=>ball(...turn([x,dh,dz]),rx,ry,rz,color,glow,mat,twist);
      const cord=(points,r,c,m=5)=>pipe(points.map(turn),r,c,m);
      // Cross sections follow the jaw, cheeks, recessed orbits and forehead.
      const contour=[[-.164,.036,.049,.069],[-.148,.075,.082,.043],[-.112,.105,.114,.016],[-.065,.124,.134,.003],
        [-.023,.139,.144,-.002],[.018,.142,.133,.001],[.051,.142,.151,-.006],[.101,.137,.144,-.012],
        [.148,.110,.118,-.017],[.18,.072,.088,-.02],[.194,.012,.014,-.02]];
      const steps=mesh.detail>10?20:mesh.detail>6?14:9;
      let prior;
      for(let j=0;j<contour.length;j++){
        const [dy,rx,rz,off]=contour[j],line=[];
        const base=world(turn([0,dy,off])),top=world(turn([0,dy+1,off]));
        for(let i=0;i<=steps;i++){
          const u=i/steps*Math.PI*2,X=Math.sin(u),Z=Math.cos(u);
          const point=world(turn([rx*X,dy,off+rz*Z]));
          const slope=j<3?-.70+j*.21:j>6?(j-6)*.3:0;
          const normal=norm(point.map((v,k)=>(v-base[k])/rx+(top[k]-base[k])*slope));
          const tone=tint(skin,(j<2?.80:j===5?.84:1)*(.84+.16*Z));
          line.push([point,tone,0,...normal,0,5,i/steps*.91,dy+.17]);
          if(i&&prior)for(const v of [prior[i-1],prior[i],line[i-1],line[i-1],prior[i],line[i]])mesh.vertex(...v);
        }
        prior=line;
      }
      if(style===1||style===3)form(0,.067,-.058,.159,.159,.159,hair);
      else{
        form(0,.092,.008,.141,.113,.137,hair);
        for(let i=-2;i<=2;i++){
          const tx=i*.047;
          cord([[tx,.14,.065],[tx+.01,.115,.112],[tx+.038,.072+.017*Math.cos(i),.138-Math.abs(tx)*.26]],[.034,.029,.003],tint(hair,1.1+i*.06));
        }
      }
      form(0,-.013,.138,.016,.045,.02,skin);
      form(0,-.039,.154,.022,.016,.019,skin);
      cord([[-.036,-.084,.13],[0,-.081,.144],[.036,-.084,.13]],[.003,.008,.003],tint(shadow,.9));
      const blink=p.cellDeath?1-smoothStep(time,.10,.41):Math.min(1,Math.abs((time+style*.87+.3)%4.13-2.6)*11);
      for(const side of [-1,1]){
        const d=side;
        form(d*.137,-.022,-.01,.023,.042,.024,skin);
        form(d*.056,.007,.122,.040,p.cellDeath?.004+.017*blink:.021,.015,shadow);
        if(blink>.12){
          form(d*.056,.006,.134,.027,.010*blink,.009,[.70,.656,.54]);
          form(d*.056,.007,.141,.011,.011*blink,.006,[.11,.12,.099]);
          if(mesh.detail>8)form(d*.053,.012,.146,.003,.003,.003,[.82,.83,.80],.24);
        }
        cord([[d*.023,.034,.144],[d*.061,.046,.133],[d*.098,.035,.108]],[.007,.010,.003],hair);
        cord([[d*.132,.12,-.008],[d*.141,.062,.025],[d*.126,-.034,.061]],[.038,.029,.009],hair);
      }
      if(style===0||style===2){
        const hood=style===0?tint(coat,.85):tint(coat,.92),rim=tint(lining,.82);
        // Open hood with a sewn rim, pleats and lining.
        const count=mesh.detail>7?20:12;
        const loops=[];
        for(const [back,rx,ry] of [[-.24,.016,.02],[-.19,.15,.167],[-.085,.202,.221],[.067,.202,.222],[.153,.171,.19],[.142,.158,.18]]){
          const loop=[];
          for(let k=0;k<=count;k++){
            const t=k/count*Math.PI*2,b=Math.cos(t),a=Math.sin(t),wrinkle=.009*Math.cos(5*t+back*6);
            const pos=world(turn([a*(rx+wrinkle),.012+b*ry,back+.052*b]));
            const origin=world(turn([0,.01,back+.052*b+Math.max(0,-back-.04)]));
            const normal=norm(pos.map((v,i)=>v-origin[i]));
            loop.push([pos,loops.length===5?rim:hood,0,...normal,0,12,1.22*k/count,back]);
          }
          if(loops.length){
            const prev=loops[loops.length-1];
            for(let k=1;k<=count;k++)for(const v of [loop[k-1],prev[k-1],loop[k],loop[k],prev[k-1],prev[k]])mesh.vertex(...v);
          }
          loops.push(loop);
        }
        mesh.tube(loops[4].map(v=>v[0]),Array(count+1).fill(.011),rim,0,5,12);
        if(style===0){
          form(0,.175,.19,.055,.041,.028,boots,0,15);
          form(0,.177,.212,.031,.029,.013,[.93,.75,.45],.69,11);
          cord([[0,.18,.18],[0,.231,.049],[0,.214,-.132],[0,.116,-.242],[0,-.084,-.247]],[.013,.011,.012,.012,.01],lining,15);
        }else for(const d of [-1,1]){
          cord([[d*.112,.072,.07],[d*.127,-.048,.112],[d*.134,-.196,.13]],[.035,.023,.006],hair);
          form(d*.142,-.123,.133,.022,.022,.012,lining,0,11);
        }
      }else if(style===1){
        form(0,.141,-.012,.179,.104,.184,deep,0,12);
        form(.008,.113,.126,.163,.022,.128,deep,0,15);
        form(0,.131,.163,.031,.022,.015,lining,0,11);
        if(mesh.detail>6)for(let l=-1;l<=1;l++)cord([[l*.084,.109,-.168],[l*.077,.20,-.111],[l*.043,.246,0],[l*.075,.207,.10],[l*.084,.134,.144]],[.005,.005,.006,.005,.004],lining,12);
      }else{
        for(let j=-3;j<=3;j++){
          const a=j*.034;
          cord([[a-.042,.142,.012],[a,.165,.082],[a+.042,.122,.121],[a+.057,.046+.016*Math.sin(j),.13-Math.abs(a)*.23]],[.052,.043,.033,.004],tint(hair,1.2+.22*Math.cos(j)));
        }
        form(0,-.112,.094,.147,.072,.086,tint(lining,.74),0,12);
        for(let j=0;j<3;j++)cord([[-.129,-.078-j*.026,.126],[.012,-.09-j*.028,.177],[.139,-.10-j*.023,.12]],[.005,.01,.004],tint(lining,.88),12);
      }
    };
    if(prone){
      const offset=pace==="crawl"?gait*.185:0;
      ball(0,.26,-.23,.214,.155,.30,deep,0,12);
      ball(0,.283+Math.abs(offset)*.12,.18,.242,.170,.36,coat,0,12);
      ball(0,.314,.54,.128,.104,.126,lining,0,12);
      head(.347+Math.abs(offset)*.12,.654+offset*.24,true);
      for(const side of [-1,1]){
        const swing=side*offset,hand=[side*(.235-.27*swing),.09+.057*Math.max(0,side*Math.cos(phase))*weight,.78+swing],foot=[side*(.137+.25*swing),.08,-.80-swing*.7];
        pipe([[side*.19,.28,.40],[side*(.33-.16*swing),.151,.52+swing*.54],hand],[.098,.070,.056],coat,12);
        ball(...hand,.060,.044,.086,a.skin);
        pipe([[side*.135,.22,-.27],[side*.225,.135,-.50-swing*.70],foot],[.095,.079,.065],deep,12);
        ball(...foot,.092,.071,.139,boots,0,leather);
      }
      return;
    }
    const flinch=Math.max(0,Math.min(1,body.hurt??0)),breath=Math.sin(time*(injured?4.7:2.55)+style);
    const short=.47*low+dance*(.059+.05*Math.sin(beat*2))+(injured?.085:0)+body.low*.21+body.landing*.12+body.drop*.085+.068*flinch-.012*breath+.022*weight*Math.cos(phase*2)-body.bob;
    const bend=.117*low+(injured?.148:0)+body.low*.15+body.drop*.15+.05*flinch,walk=pace==="walk";
    const work=body.low>0||body.drop>0,workPhase=time*(body.action==="repair"?9.7:6.8);
    ball(0,.903-short*.35-.23*low,.016-.07*low,.196,.181,.151,deep,0,12);
    ball(0,1.19-short,bend,.205,.27,.146,deep,0,12);
    // Use the animated ribcage transform, including crouch, recoil and vault.
    if(mesh.watchChest===p.id&&p.status==="up")mesh.chest=world([-.022,1.24-short,bend+.015]);
    fieldCoat(mesh,world,coat,lining,bend,short,phase,weight,style);
    ball(0,1.383-short,bend,.165,.072,.149,tint(lining,.67),0,12);
    ball(0,1.46-short,bend+.021,.086,.128,.088,tint(a.skin,.68));
    for(let i=0;i<2;i++)ball(0,1.416-short+i*.031,bend-.018,.153-i*.015,.059,.14,tint(lining,.58+i*.098),0,12);
    head(1.635-short,bend+.039);
    const seam=tint(lining,.69),webbing=tint(boots,1.65),buckle=[.59,.48,.31];
    if(mesh.detail>6){
      for(const d of [-1,1]){
        pipe([[d*.17,1.34-short,bend+.067],[d*.11,1.29-short,bend+.163],[d*.044,1.14-short,bend+.178]],[.048,.036,.007],seam);
        pipe([[d*.158,1.07-short,bend+.145],[d*.098,.94-short,bend+.181]],[.016,.014],seam);
      }
      const belt=Array.from({length:15},(_,j)=>[.252*Math.sin(Math.PI*j/7),.954-short,.191*Math.cos(Math.PI*j/7)+bend]);
      pipe(belt,belt.map(()=>.019),webbing,15);
      ball(0,.955-short,bend+.206,.041,.029,.015,buckle,0,11);
    }
    if(style===0||style===3){
      const zz=bend-.195-.027*weight,mid=1.106-short+.015*Math.sin(phase)*weight;
      const pack=style===0?tint(lining,.66):tint(coat,.71);
      pipe([[0,mid-.208,zz],[0,mid-.15,zz],[0,mid+.121,zz],[0,mid+.193,zz]],[.124,.172,.181,.136],pack,12);
      ball(0,mid+.098,zz-.095,.178,.105,.086,seam,0,15);
      for(const d of [-1,1]){
        pipe([[d*.11,mid-.149,zz-.134],[d*.096,mid+.098,zz-.166],[d*.093,mid+.196,zz-.072],[d*.15,1.353-short,bend],[d*.163,1.224-short,bend+.137],[d*.202,1.013-short,bend+.113]],[.022,.023,.025,.026,.023,.021],webbing,15);
        ball(d*.101,mid-.012,zz-.162,.029,.028,.011,buckle,0,11);
      }
    }else{
      for(const d of [-1,1])pipe([[d*.132,1.31-short,bend-.149],[d*.057,1.16-short,bend-.174],[0,.96-short,bend-.189],[d*.087,.715-short,bend-.185-weight*.05]],[.012,.009,.009,.007],seam);
    }
    for(let i=0;i<4;i++)ball((style===1?.099:.049)+i*.009,1.267-short-i*.117,bend+.183,.024,.022,.017,lining,0,11);
    for(const side of [-1,1]){
      const theta=phase+(side===1?Math.PI:0),stride=footCycle(theta,walk,moving?weight:0,injured,side);
      const d=p.gaitAngle??0,vault=body.vault?vaultLimbs(body,side):null;
      const sideShift=moving?Math.sin(phase)*.034*weight:0;
      const foot=vault?.foot??[side*.126+Math.sin(d)*stride.forward,.115+stride.lift,Math.cos(d)*stride.forward+(work?side*.14:0)];
      if(carried){foot[1]+=.09+.10*Math.sin(time*7+side);foot[2]-=.12;}
      if(low){foot[0]+=side*.039*low;foot[2]=foot[2]*(1-.29*low)+side*.069*low;}
      if(dance&&!moving){
        const lift=Math.max(0,side*Math.sin(beat))*dance;
        foot[0]+=side*lift*.15;foot[1]+=.16*lift;foot[2]+=.24*lift;
      }
      const hip=[side*.107+sideShift,.947-short*.58-.138*low+.014*side*Math.sin(phase)*weight,-.013-.123*low],knee=kneeJoint(hip,foot);
      if(vault){knee[0]+=side*.11*body.air;knee[2]+=.08*body.air;}
      if(p.cinemaVictim){const f=p.cinemaVictim;
        foot[2]+=.19*f.struggle*Math.sin(time*8+side*2);
        foot[0]+=side*(.083+f.struggle*.04);knee[2]+=.17*f.struggle;
      }
      const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
      pipe([hip,lerp(hip,knee,.37),knee,lerp(knee,foot,.35),lerp(knee,foot,.84),foot],[.099,.10,.072,.08,.063,.056],deep,12);
      if(mesh.detail>6)pipe([lerp(knee,foot,.71),lerp(knee,foot,.82)],[.077,.074],boots,15);
      ball(...knee,.078,.092,.081,deep,0,12);
      ball(foot[0],foot[1]+.009,foot[2],.085,.102,.087,tint(boots,1.07),0,leather);
      ball(foot[0],foot[1]-.044,foot[2]+.090,.105,.067,.153,boots,0,leather);
      ball(foot[0],foot[1]-.059,foot[2]+.111,.101,.029,.141,[.111,.095,.082],0,rubber);
      const injuredArm=injured&&side<0;
      const sweeping=p.webBrushing?Math.sin(time*17+side*.64):0;
      const swing=-Math.cos(theta+.19)*weight*(walk?.19:.29);
      const grasp=work?.10*Math.cos(workPhase+side*1.6):0;
      let wrist,elbow;
      if(p.cellDeath){
        const slack=smoothStep(time,.12,1.08),jolt=Math.sin(Math.PI*smoothStep(time,0,.32));
        wrist=[side*(.42+.14*jolt-.15*slack),.82+.21*jolt-.20*slack,.15+.09*slack];
        elbow=[side*(.33+.10*jolt-.05*slack),1.08+.08*jolt-.11*slack,.01+.13*slack];
      }else if(p.cinemaVictim){
        const f=p.cinemaVictim,g=f.struggle;
        wrist=[side*(.36-.21*g),.81+.56*g+.15*g*Math.sin(time*9+side),.08+.17*g];
        elbow=[side*(.335+.054*g),1.07+.07*g,.02+.19*g];
      }else if(vault){wrist=vault.wrist;elbow=vault.elbow;}
      else if(carried){
        wrist=[side*.28,1.12+.09*Math.sin(time*8+side),.31+.12*Math.cos(time*7.7)];
        elbow=[side*.29,1.19,.15];
      }else if(side<0&&p.item?.mode==="flashlight"){
        const pitch=p.cameraPitch??0;
        wrist=[-.305,1.347-.47*(p.crouch||0)+.343*Math.sin(pitch),.343*Math.cos(pitch)];
        elbow=[-.33,1.23-short,bend+.14];
      }else if(p.webBrushing){
        wrist=[side*(.16+.135*sweeping),1.045-short+.18*Math.abs(sweeping),bend+.308];
        elbow=[side*.28,1.10-short,bend+.18];
      }else if(body.dropActive){
        const lift=Math.min(1,body.dropPhase/.38),press=Math.max(0,Math.min(1,(body.dropPhase-.38)/.28)),
          recover=Math.max(0,(body.dropPhase-.70)/.30);
        wrist=[side*.205,1.01+.57*lift-.73*press+.14*recover,bend+.18+.48*lift+.15*press-.57*recover];
        elbow=[side*.31,1.18+.19*lift-.21*press,bend+.09+.33*lift];
      }else if(work){
        const self=body.action==="selfHeal",healing=body.action==="heal",high=body.action==="gate"||body.action==="rescue";
        wrist=[side*(self?.088:healing?.14:.18)+.039*Math.sin(workPhase),1.09-short+grasp*.65+(high?.25:healing?-.15:0),bend+(self?.21:.435)+grasp];
        elbow=[side*.29,1.23-short-.17*body.drop,bend+.21+grasp*.4];
      }else if(injuredArm){
        wrist=[.015,.989,.361];elbow=[side*.292,1.111-short,.33];
      }else{
        wrist=[side*(.264-.055*weight),.792-short+(walk?.076:.276)*weight+Math.max(0,swing)*.49,bend+swing+.095+.127*weight];
        elbow=[side*(.265+.034*weight),1.064-short+swing*.29,bend+swing*.8-.065-.061*weight];
      }
      if(amount){
        let aim,mid;
        if(em.kind===1&&side===1){
          const fold=.5+.5*Math.cos(Math.PI+age*12);
          aim=[.29,1.52-short+.14*fold,bend+.53-.42*fold];
          mid=[.36,1.26-short,bend+.25];
        }else if(em.kind===2&&side===1){
          aim=[.198,1.365-short,bend+.605];mid=[.252,1.306-short,bend+.315];
        }else if(em.kind===3){
          aim=[-side*.164,1.52-short,bend+.325+side*.064];mid=[side*.212,1.126-short,bend+.278+side*.043];
        }else if(dance){
          aim=[side*(.43+.094*Math.sin(beat)),1.55-short+.28*side*Math.sin(beat),bend+.24+.13*Math.cos(beat)];
          mid=[side*.462,1.29-short+.18*side*Math.sin(beat),bend+.063];
        }
        if(aim){wrist=lerp(wrist,aim,amount);elbow=lerp(elbow,mid,amount);}
      }
      const shoulder=[side*.181,1.303-short+side*weight*.024*Math.sin(phase),bend+swing*.18];
      if(!vault&&!work&&!carried&&!p.cinemaVictim&&!injuredArm&&!p.webBrushing&&!amount){
        const axis=norm(wrist.map((v,i)=>v-shoulder[i]));
        const center=lerp(shoulder,wrist,.51),pole=[side*.52,.06,-1],proj=dot(axis,pole);
        const dir=norm(pole.map((v,k)=>v-axis[k]*proj)),l=Math.hypot(...wrist.map((v,i)=>v-shoulder[i]))*.5;
        elbow=center.map((v,i)=>v+dir[i]*Math.sqrt(Math.max(.003,.084-l*l)));
      }
      ball(...shoulder,.106,.112,.105,coat,0,12);
      pipe([shoulder,lerp(shoulder,elbow,.51),elbow,lerp(elbow,wrist,.23),lerp(elbow,wrist,.80),wrist],[.103,.098,.077,.081,.067,.057],coat,12);
      ball(wrist[0],wrist[1]+.024,wrist[2],.073,.048,.067,tint(lining,.80),0,12);
      ball(wrist[0],wrist[1]-.029,wrist[2]+.013,.047,.061,.041,tint(a.skin,.78));
      if(mesh.detail>7){
        const [x,y,z]=wrist;
        for(let j=0;j<4;j++){
          if(em?.kind===2&&side===1&&j===0&&amount>.4){
            pipe([[x,y-.017,z+.033],[x,y-.012,z+.09],[x,y-.009,z+.157]],[.015,.012,.008],a.skin,5);continue;
          }
          const dx=(j-1.5)*.017,curl=work?.031:.013;
          pipe([[x+dx,y-.057,z+.02],[x+dx,y-.098,z+curl],[x+dx-side*.012,y-.113+.004*Math.abs(j-1.5),z+curl+.016]],[.011,.010,.007],tint(a.skin,.76),5);
        }
        pipe([[x-side*.029,y-.013,z+.017],[x-side*.047,y-.046,z+.042],[x-side*.041,y-.073,z+.055]],[.019,.015,.01],tint(a.skin,.8),5);
      }
      if(side<0&&p.item?.mode==="flashlight"){
        const lamp=world([wrist[0],wrist[1]+.01,wrist[2]]);
        const aim=p.cameraYaw??yaw,pitch=p.cameraPitch??0;
        const dx=Math.sin(aim)*Math.cos(pitch),dy=Math.sin(pitch),dz=Math.cos(aim)*Math.cos(pitch);
        const point=t=>[lamp[0]+dx*t,lamp[1]+dy*t,lamp[2]+dz*t];
        mesh.tube([point(-.10),point(.075),point(.13)],[.045,.047,.061],[.25,.27,.25],0,7,10);
        mesh.tube([point(.134),point(.147)],[.052,.052],[1,.87,.55],1.3,7);
      }
      if(p.webbed&&mesh.detail>6)pipe([[side*.184,.931,bend+.144],[side*.278,1.18,bend+.156],
        [side*.136,1.382,bend+.146]],[.010,.012,.008],[.68,.74,.62],5);
    }
    if(p.webbed&&mesh.detail>6){
      pipe([[-.184,1.29,bend+.076],[.015,1.113,bend+.201],[.166,.89,bend+.154]],[.009,.013,.008],[.69,.75,.66],5);
      if(p.webBrushing){
        for(let i=0;i<3;i++){
          const a=time*11+i*2.1,h=1.18+Math.cos(a*.74)*.25;
          const x=Math.sin(a)*.38,z=.33+Math.cos(a)*.18+bend;
          pipe([[x,h,z],[x*.87,h+.06,z+.08],[x*.69,h+.02,z+.13]],[.009,.007,.004],[.78,.82,.71],5);
        }
      }
    }
  }
  // A ridged blade, blackened fuller, paired quillons and a ruby set in the guard.
  function blackthorn(mesh,grip,axis,side,count=0,scale=1){
    const a=norm(axis),n=norm(cross(a,side)),b=cross(n,a);
    const P=(u,v=0,w=0)=>grip.map((x,i)=>x+scale*(a[i]*u+b[i]*v+n[i]*w));
    const soot=[.078,.069,.096],steel=[.36,.34,.405],silver=[.65,.62,.65],vein=[.23+.186*count,.015,.048];
    const glow=count===4?2.45:.12*count;
    const pipe=(pts,rad,col,g=0,k=7)=>mesh.tube(pts,rad.map(v=>v*scale),col,g,k,iron);
    pipe([P(-.35),P(.25)],[.044,.045],soot);
    for(let i=0;i<8;i++)pipe([P(-.29+i*.059),P(-.28+i*.059)],[.05,.05],steel);
    pipe([P(-.46),P(-.36),P(-.29)],[.003,.094,.035],silver,.03,5);
    const steps=[[.19,.079],[.37,.163],[.51,.125],[.74,.116],[1.68,.083],[2.21,.002]];
    for(const sign of [-1,1]){
      pipe([P(.21),P(.27,sign*.15),P(.18,sign*.32),P(.08,sign*.36),P(.018,sign*.45)],[.081,.059,.034,.023,.002],steel,.06,6);
      pipe([P(.29),P(.45,.18*sign),P(.62,.226*sign)],[.07,.041,.002],soot);
      pipe([P(.3),P(.42,.131*sign),P(.61,.195*sign),P(.71,.176*sign)],[.05,.033,.019,.001],silver);
      for(const face of [-1,1]){
        for(let i=1;i<steps.length;i++){
          const [u,r]=steps[i-1],[v,t]=steps[i];
          const A=P(u,0,.052*face),B=P(u,r*sign),C=P(v,0,(i===5?.002:.052)*face),D=P(v,t*sign);
          mesh.flat([A,B,C,B,D,C],sign*face===1?[.115+count*.083,.079,.12]:[.06+count*.063,.044,.065],glow*.42);
          pipe([B,D],[.012,i===5?.001:.011],count===4?vein:steel,glow*.64,4);
        }
        pipe([P(.5,.054*sign,.048*face),P(.61,0,.058*face),P(.77,.03*sign,.05*face),P(1.7,0,.058*face)],[.013,.018,.012,.002],vein,glow,4);
      }
    }
    mesh.oval(P(.26),[.101*scale,.101*scale,.101*scale],0,vein,.48+glow,8);
  }
  // Geometry shared by the captive, the Prince's gauntlet and the first person view.
  function shoulderLift(h,r,first){
    const grab=h.blade?.snatch;
    if(!grab||h.carry!==grab.id)return null;
    const age=Math.max(0,(h.poseTime??r.time)-grab.at);
    const rise=smoothStep(age,.34,1.04),turn=smoothStep(age,1.04,1.82);
    const reach=smoothStep(age,0,.32),gather=smoothStep(age,.12,.76);
    const c=Math.cos(h.yaw),s=Math.sin(h.yaw),base=ShiftEngine.floorY(r.terrain,h);
    const dx=grab.x-h.x,dz=grab.z-h.z,ox=dx*c-dz*s,oz=dx*s+dz*c;
    const arc=Math.sin(turn*Math.PI),angle=(turn+(grab.down?1-rise:0))*Math.PI*.5;
    const side=ox+((first?-.29:-.21)-ox)*gather+(first?.65:.47)*turn+(first?.19:0)*arc;
    const front=oz+((first?1.27:.95)-oz)*gather+.25*arc;
    const lift=(grab.y-base)*(1-rise)+(grab.down?.25:.95)*(1-rise)+(first?1.21:1.55)*rise;
    const anchor=[side+(.55-side)*turn,lift+(1.50-lift)*turn+(first?.07:.31)*arc,front*(1-turn)];
    const yaw=grab.victimYaw-h.yaw;
    const spin=Math.PI+(Math.atan2(Math.sin(yaw-Math.PI),Math.cos(yaw-Math.PI))*(1-gather))-Math.PI*turn;
    const ca=Math.cos(angle),sa=Math.sin(angle),cy=Math.cos(spin),sy=Math.sin(spin);
    const point=(x,y,z)=>{
      const f=z*cy-x*sy,lat=x*cy+z*sy;
      const X=anchor[0]+lat,Y=anchor[1]+(y-.95)*ca+f*sa,Z=anchor[2]+f*ca-(y-.95)*sa;
      return [h.x+c*X+s*Z,base+Y,h.z+c*Z-s*X];
    };
    return {point,age,tilt:sa,clasp:reach*(1-smoothStep(age,1.37,1.86)),
      neck:point(.035,1.428,.116),dip:(grab.down?.58:.19)*reach*(1-rise)};
  }
  const receiveAxis=[.27,.49,.83],wrongAxis=norm([.65,-.16,-.74]),edgeGrab=1.04;
  // The physics socket stays at the palm. On the rare catch, the edge reaches
  // that socket instead of the hilt. Both views use the same release times.
  function awkwardCatch(t,rest,restDir){
    const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
    const hold=smoothStep(t,0,.39),toss=smoothStep(t,.42,.90);
    const arc=Math.sin(toss*Math.PI),jolt=Math.sin(hold*Math.PI);
    const reach=smoothStep(t,.43,.90),transfer=smoothStep(t,1.56,1.94);
    const close=smoothStep(t,1.66,1.98),release=smoothStep(t,1.98,2.25);
    const lower=smoothStep(t,2.03,config.sword.rareTime);
    const flinch=smoothStep(t,.62,.93)*(1-smoothStep(t,1.44,1.71));
    const shake=flinch*Math.sin((t-.76)*29);
    const touch=mix(ShiftEngine.catchGrip,[.39,1.44,.74],hold);
    touch[1]-=.093*jolt;touch[2]-=.075*jolt;
    const edge=norm(mix(wrongAxis,[.96,-.16,-.22],hold));
    const from=touch.map((v,i)=>v-edge[i]*edgeGrab);
    const cradle=[-.339,1.436,.772],pass=[.056,1.445,.75];
    const g=mix(mix(mix(from,cradle,toss),pass,transfer),rest,lower);
    g[1]+=.31*arc-.062*Math.sin(Math.PI*smoothStep(t,.9,1.14));g[2]+=.14*arc;
    const dir=mix(mix(mix(edge,[.63,.515,.62],toss),[-.324,.517,.741],transfer),restDir,lower);
    dir[1]+=.39*arc;dir[2]+=.39*Math.sin(lower*Math.PI);
    const free=[.388+.074*shake,1.44+.084*flinch-.097*shake,.751+.069*shake];
    const right=mix(mix(touch,free,smoothStep(t,.445,.70)),g,close);
    const left=g.map((v,i)=>v-norm(dir)[i]*.145*close);
    return {g,dir,right,left,strength:reach*(1-release),shake,open:smoothStep(t,.47,.68)*(1-close)};
  }
  function bladeFlight(r,h){
    const s=h.blade,pos=[s.x,s.y,s.z],cs=Math.cos(h.yaw),sn=Math.sin(h.yaw);
    const goal=ShiftEngine.returnTarget(r,h);
    const distance=Math.hypot(s.x-goal.x,s.y-goal.y,s.z-goal.z);
    const settle=1-smoothStep(distance,0,Math.min(3.2,s.returnDistance||1));
    const [x,y,z]=s.rare?wrongAxis:receiveAxis,finish=[cs*x+sn*z,y,cs*z-sn*x];
    const start=s.returnAxis??finish;
    const axis=norm(start.map((v,k)=>v*(1-settle)+finish[k]*settle+(k===1?.34:0)*Math.sin(Math.PI*settle)));
    const grip=s.rare?pos.map((v,i)=>v-axis[i]*edgeGrab*settle):pos;
    return {grip,axis,settle,distance};
  }
  function wrathPose(h,t){
    const s=h?.blade;
    if(!s)return {glow:0,smash:0,dip:0,drop:0};
    const age=t-(s.impactAt??-10),drop=smoothStep(t-s.cast,.034,config.sword.fallTime);
    const smash=s.wrath?1-smoothStep(age,.21,.97):0;
    const glow=s.count===4?s.aim:s.wrath?1-smoothStep(age,.035,.68):0;
    return {glow,smash,drop,age,dip:smash*drop};
  }
  function princeModel(mesh,p,time,round,first=false){
    const s=p.blade??{mode:"hand",aim:0,count:0,cast:-6,called:-6,rest:0},film=p.cinema;
    const yaw=p.yaw,cs=Math.cos(yaw),sn=Math.sin(yaw),pitch=first?p.cameraPitch||0:0;
    const base=p.cinematicY??(ShiftEngine.floorY(round.terrain,p)+ShiftEngine.skillLift(p));
    const pt=(x,y,z)=>{
      const a=first?1.77+(y-1.77)*Math.cos(pitch)+z*Math.sin(pitch):y;
      const f=first?z*Math.cos(pitch)-(y-1.77)*Math.sin(pitch):z;
      return [p.x+x*cs+f*sn,base+a,p.z+f*cs-x*sn];
    };
    const vec=(a,b)=>a.map((v,k)=>v-b[k]),mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
    const dusk=[.123,.133,.18],plate=[.234,.23,.294],edge=[.47,.45,.50],coal=[.066,.064,.086],brass=[.64,.47,.228],cloth=[.226,.036,.076];
    const phase=p.gaitPhase??0,move=p.gaitBlend||0,sway=Math.sin(phase)*move;
    const clock=p.poseTime??round.time,pose=attackPose(p,clock),age=clock-s.cast;
    const {smash:cast,drop,dip}=wrathPose(p,clock);
    const wind=s.mode==="wind"?smoothStep(clock-s.windAt,0,config.sword.throwTime):0;
    const lift=shoulderLift(p,round,first),grab=lift?.age??9;
    const tearing=1-smoothStep(grab,.49,.99);
    const recovery=p.recovery,after=clock-(recovery?.ended??-6);
    const wiping=recovery?.type==="wipe"&&after<recovery.duration;
    const miss=recovery?.type==="lunge"&&after<recovery.duration;
    const wipe=wiping?Math.max(0,after/recovery.duration):0;
    // Finish even a point-blank hit from the contact pose, then flick and recover.
    const impact=recovery?.swingAge??0;
    const start=.28*smoothStep(impact,0,.085)+.72*smoothStep(impact/(recovery?.swingStop||config.lungeTime),.29,.97);
    const k=p.attackMode==="lunge"?pose.progress:(miss||wiping)?start+(1-start)*smoothStep(after,0,.135):0;
    const overhead=s.count===4?s.aim||0:cast*(1-drop);
    const both=film?1:Math.max((s.aim||0)*(1-wind),wiping?smoothStep(wipe,.06,.24)*(1-smoothStep(wipe,.55,.81)):0,cast);
    const roll=.036*Math.sin(time*2.35)+.052*sway+.18*dip-.15*Math.sin(Math.PI*wipe);
    const bend=.16+.045*move+.05*k+.23*(p.pickup?p.amount:0)+.33*(p.board?.strike||0)+.38*dip+(lift?.dip??0);
    const bob=.027*Math.cos(phase*2)*move+Math.sin(time*2.31)*.009;
    const W=(x,y,z)=>pt(x,y+bob-(.33*dip+(lift?.dip??0)*.95)*smoothStep(y,.37,1.67),z+bend*Math.max(0,y-.97));
    const tube=(pts,rad,col,g=0,mat=iron,num=8)=>mesh.tube(pts,rad,col,g,num,mat);
    const ball=(q,a,b,c,col,g=0)=>mesh.oval(q,[a,b,c],yaw,col,g,9,iron);
    const spike=(a,b,r,col)=>tube([a,mix(a,b,.41),b],[r,r*.61,.002],col,.015,iron,5);
    if(!first){
      for(const d of [-1,1]){
        const v=d*sway,foot=pt(d*.188,.115+.18*Math.max(0,-d*Math.cos(phase))*move,v*.38);
        const hip=W(d*.164,1.08,-.06),knee=pt(d*.202,.587+.082*Math.abs(v),.125+v*.211);
        tube([hip,knee,foot],[.158,.127,.1],coal);
        tube([mix(foot,knee,.14),mix(foot,knee,.84),knee],[.104,.151,.117],plate);
        ball(knee,.147,.165,.159,dusk);spike(mix(knee,foot,.21),vec(knee,[-sn*.218,-.07,-cs*.218]),.09,edge);
        ball(foot,.145,.116,.237,dusk);
        spike(foot,vec(foot,[-sn*.36,.075,-cs*.36]),.111,plate);
        for(let i=0;i<3;i++)tube([W(d*.19,1.17-i*.094,-.01),W(d*.24,1.01-i*.094,0)],[.143,.176],i===0?plate:dusk);
        for(let j=0;j<4;j++){
          const u=j*.102,trail=-.42-.27*move+.045*Math.sin(time*3+j*.9);
          const A=W(d*u,1.965,-.12),B=W(d*(u+.112),1.965,-.12),C=W(d*(u+.12),.34+.089*(j%3),trail),D=W(d*(u+.246),.34+.089*((j+1)%3),trail-.02);
          mesh.flat([A,B,C,B,D,C],j%2?cloth:[.133,.024,.047],.012);
        }
      }
      tube([W(0,.965,0),W(0,1.27,0),W(0,1.79,0),W(0,1.96,0)],[.26,.224,.348,.172],dusk);
      for(let j=0;j<5;j++){
        const a=1.23+j*.122;
        tube([W(0,a-.054,.023),W(0,a+.075,.021)],[.225+j*.022,.243+j*.023],j===0?coal:plate);
        for(const d of [-1,1])tube([W(0,a-.041,.257+j*.027),W(.18*d,a+.029,.18+j*.027),W(.254*d,a+.097,.113)],[.016,.028,.011],j%2?edge:brass);
      }
      for(const d of [-1,1]){
        ball(W(d*.385,1.822,roll*d),.275,.221,.284,plate);
        for(let j=0;j<3;j++){
          const x=d*(.321+.112*j),h=1.98-.042*j;
          spike(W(x,h,roll*d),W(x+d*(.042+j*.068),h+.34-j*.048,roll*d-.14),.09,dusk);
        }
        tube([W(d*.186,1.97,.148),W(d*.433,1.921,.242),W(d*.656,1.779,.09)],[.043,.056,.008],edge);
      }
      ball(W(0,2.117,.076),.218,.269,.226,coal);
      for(let d of [-1,1]){
        for(let i=0;i<3;i++){
          const x=(.06+i*.074)*d,tip=2.79-i*.136;
          spike(W(x,2.25,.134-i*.09),W(x*(1.55+i*.24),tip,.03-.084*i),.093,plate);
        }
        tube([W(d*.006,2.244,.312),W(d*.156,2.28,.237),W(d*.203,2.19,.034)],[.039,.07,.07],plate);
        spike(W(d*.136,2.094,.216),W(d*.048,1.867,.328),.087,dusk);
        tube([W(.02*d,2.135,.3),W(.148*d,2.135,.245),W(.20*d,2.154,.128)],[.016,.023,.013],edge);
      }
      spike(W(0,2.25,.30),W(0,1.908,.39),.057,edge);
      for(let i=0;i<5;i++)tube([W((i-2)*.034,2.087,.312),W((i-2)*.026,1.958,.347)],[.01,.006],plate);
      ball(W(-.084,2.179,.31),.062,.023,.028,[1,.51,.015],2.65);
      ball(W(-.087,2.179,.335),.013,.035,.01,[1,.92,.45],2.94);
    }
    let g=first?[.507+.022*sway,1.416+.014*move*Math.cos(phase*2),.798]:[.53,1.06+.066*sway,.02-.206*sway],
        dir=first?[.58,-.71,-.26]:[.098,-.456,-.888];
    const rest=g,restDir=dir,ageCaught=clock-s.caught;
    const rare=s.rare&&!film&&!p.pickup&&!p.board&&(s.mode==="catch"||s.mode==="hand")&&ageCaught<config.sword.rareTime
      ?awkwardCatch(Math.max(0,ageCaught),rest,restDir):null;
    if(p.attackMode==="lunge"||wiping||miss){
      const swing=smoothStep(k,.13,.98),weight=smoothStep(k,0,.14)*(miss?1-smoothStep(after,.11,recovery.duration):1);
      const end=[-.377,1.235,.814];
      g=mix(g,mix([.47,1.78,.57],end,swing),weight);
      dir=mix(dir,[.71-1.52*swing,.86-1.46*swing,.13+.74*Math.sin(swing*2.41)],weight);
      if(wiping){
        const lift=smoothStep(wipe,.07,.29),snap=smoothStep(wipe,.31,.47),reset=smoothStep(wipe,.59,1);
        g=mix(mix(g,[-.373+.744*snap,1.44+.082*Math.sin(snap*Math.PI),.825],lift),rest,reset);
        dir=mix(mix(dir,[-.82+1.66*snap,.29,.45],lift),restDir,reset);
      }
    }else if(cast){
      const high=first?[.084,2.197,.908]:[.15,2.68,.37];
      const raised=first?[.71,.067,.93]:[.68,.49,-.47];
      const down=first?[.096,1.05,1.01]:[.083,.98,1.02];
      const arc=Math.sin(drop*Math.PI);
      const path=mix(high,down,drop);path[2]+=.35*arc;
      g=mix(g,path,cast);
      const axis=mix(raised,first?[.036,-.74,.81]:[.01,-.49,1],drop);
      axis[2]+=1.09*arc;
      dir=mix(dir,axis,cast);
    }else if(s.aim){
      const poseUp=smoothStep(overhead,0,1);
      const guard=mix([.176,1.54,.78],first?[.084,2.197,.908]:[.15,2.68,.37],poseUp);
      const forward=mix([0,first?.083:Math.sin(p.cameraPitch),1],first?[.71,.067,.93]:[.68,.49,-.47],poseUp);
      g=mix(g,guard,s.aim);dir=mix(dir,forward,s.aim);
      if(s.mode==="wind"){
        const pull=Math.sin(Math.PI*wind),thrust=smoothStep(wind,.21,1);
        g=mix(g,[.102,1.647,1.13],thrust);g[0]+=.225*pull;g[1]+=.145*pull;g[2]-=.235*pull;
        dir=[.08*pull,.086+.195*pull+(first?0:Math.sin(p.cameraPitch)),1];
      }
    }else if(rare){
      ({g,dir}=rare);
    }else if(s.mode==="catch"){
      const u=(clock-s.caught)/config.sword.inspectTime;
      const inspect=smoothStep(u,.10,.46),lower=smoothStep(u,.61,1);
      const recoil=Math.sin(Math.PI*smoothStep(u,0,.24));
      g=mix(mix(ShiftEngine.catchGrip,[.23,1.43,.68],inspect),rest,lower);
      g[2]-=.16*recoil;g[1]+=.08*recoil;
      dir=mix(mix(receiveAxis,[-.69,.43,.48],inspect),restDir,lower);
      dir[1]+=.18*recoil;dir[2]+=.36*Math.sin(lower*Math.PI);
    }else if(s.mode!=="hand"){
      const call=s.mode==="pull"||s.mode==="back",reach=call?Math.max(smoothStep(clock-s.called,0,.13),
        s.mode==="back"?bladeFlight(round,p).settle:0):1-smoothStep(age,.08,.42);
      g=mix([.509,1.20,.42],call?ShiftEngine.catchGrip:[.102,1.647,1.13],reach);
    }
    if(tearing){
      const ease=smoothStep(grab,.15,.55);
      g=mix(g,mix([.112,1.27,.91],[.54,1.49,.62],ease),tearing);
      dir=mix(dir,[-.17+.59*ease,-.23+.46*ease,.93],tearing);
    }
    if(p.board){
      const b=p.board,point=smoothStep(b.progress,.04,.42)*b.turn;
      if(s.mode==="hand"){
        g=mix(g,first?[.29,1.46,.67]:[.30,1.40,.41],point);
        dir=mix(dir,first?[-.19,.12,1]:[-.17,-.55,1],point);
      }else{
        const slash=smoothStep(b.progress,.51,.80);
        g=mix(g,[.32+.10*slash,1.90-.45*slash,.79+.16*slash],point);
      }
    }
    if(!first&&overhead>0&&!film&&dir[1]>0){
      const room=ShiftEngine.princeLift(round,p);
      if(room<4){
        const clearance=room+2.81-ShiftEngine.skillLift(p)-g[1]-.12;
        dir[1]=Math.min(dir[1],Math.max(0,clearance)*Math.hypot(dir[0],dir[2])/2.3);
      }
    }
    if(p.pickup)g=[.41,1.16+.46*p.amount,.55];
    let grip=pt(...g),axis=norm(vec(pt(...g.map((v,i)=>v+dir[i])),grip)),side=[cs,0,-sn];
    if(film){
      grip=film.blade.grip;axis=film.blade.axis;
    }
    for(const d of [-1,1]){
      const arm=W(d*(first?.395:.405),first?1.34:1.75,first?.092:.01);
      const other=mix(W(-.477,1.04-.048*sway,.166+.192*sway),vec(grip,axis.map(v=>v*.235)),both);
      const hand=rare?(d===1?pt(...rare.right):mix(other,pt(...rare.left),rare.strength)):
        d===1?grip:lift?mix(other,lift.neck,lift.clasp):other;
      if(d<0&&lift&&lift.clasp>0){
        for(let j=0;j<4;j++){
          const finger=(x,y,z)=>[hand[0]+x*cs+z*sn,hand[1]+y,hand[2]+z*cs-x*sn];
          const dy=(j-1.5)*.043;
          tube([finger(-.035,dy,.01),finger(.087,dy,.041),finger(.119,dy,.117*lift.clasp)],[.031,.026,.016],edge);
        }
      }
      const elbow=mix(arm,hand,.49);
      const wide=.179+.259*overhead;
      elbow[0]+=cs*wide*d;elbow[2]-=sn*wide*d;elbow[1]+=-.167+(first?.438:.31)*overhead;
      tube([arm,elbow,hand],[.124,.097,.083],coal);
      ball(elbow,.134,.131,.126,plate);
      for(let j=0;j<3;j++)tube([mix(elbow,hand,.09+j*.232),mix(elbow,hand,.4+j*.232)],[.15-j*.013,.113-j*.01],j===1?dusk:plate);

      // All fingers follow the local forward vector, including vertical mouse look.
      const reaching=s.mode==="pull"||s.mode==="back";
      const open=d===1&&!film?(reaching?1:s.mode==="catch"?1-smoothStep(ageCaught,0,.085):0):0;
      const spread=d===1?Math.max(open,rare?.open||0):0;
      const origin=pt(0,0,0);
      const digit=(x,y,z)=>pt(x,y,z).map((v,i)=>hand[i]+v-origin[i]);
      ball(hand,.103,.119-.052*spread,.122-.028*spread,dusk);
      if(p.board&&s.mode!=="hand"&&d===1){
        const slash=smoothStep(p.board.progress,.51,.8),y=.19-.38*slash;
        tube([digit(-.05,.034,.06),digit(-.123,y*.60,.16),digit(-.202,y,.29)],[.041,.034,.020],edge);
        ball(digit(-.123,y*.60,.16),.036,.036,.034,brass);
        ball(digit(-.202,y,.29),.032,.029,.035,[1,.055,.107]);
        for(let j=0;j<3;j++)ball(digit(0,-j*.047,.083),.068,.022,.042,plate);
      }else if(spread){
        const flex=(rare?.shake??0)*.087;
        for(let j=0;j<4;j++){
          const x=(j-1.5)*.047,run=(.116-.017*Math.abs(j-1))*spread;
          const root=digit(x,.029,.056),joint=digit(x*1.29,.04+.036*spread,.104+run*.50);
          const tip=digit(x*(1.15+.61*spread),.125*spread+flex-.027,.109+run*1.41);
          tube([root,joint,tip],[.031,.028,.018],plate);
          ball(joint,.029,.026,.027,edge);
        }
        tube([digit(-.047,0,.014),digit(-.119,.005,.075),digit(-.135,.015,.142)],[.044,.034,.023],plate);
      }else if(d===1&&rare&&ageCaught<.47){
        for(let j=-1;j<3;j++){
          const x=(j-.5)*.044;
          tube([digit(x,.04,.05),digit(x,.136,.045),digit(x,.117,-.061),digit(x,.064,-.09)],
            [.032,.031,.026,.018],plate);
        }
      }else for(let j=-1;j<3;j++)ball(digit(0,-j*.042,.067),.085,.024,.061,plate);
    }
    if(s.mode==="hand"||s.mode==="wind"||s.mode==="catch"||s.mode==="slam"||s.mode==="landed"||film){
      const full=rare?1-smoothStep(ageCaught,.43,.90):s.mode==="catch"?1-smoothStep(ageCaught,0,.3):0;
      blackthorn(mesh,grip,axis,side,cast?4:s.count,first?.70+.30*full:1);
      const fling=smoothStep(wipe,.34,.47)*(1-smoothStep(wipe,.47,.71));
      if(fling)for(let i=0;i<11;i++){
        const dist=(first?.72:1.04)+.24*Math.sin(i),age=(wipe-.34)*4.8;
        const drop=grip.map((v,k)=>v+axis[k]*dist+side[k]*age*(.52+i*.046));
        drop[1]+=age*(.24*Math.cos(i)-.49*age);
        const size=.026*fling;mesh.oval(drop,[size*1.6,size,size],yaw,[.65,.016,.046],.21,5);
      }
    }
  }
  function looseBlade(mesh,round,first){
    const h=first||round.players[0],s=h.blade;
    if(!s||!["back","land","stuck","fly","pull"].includes(s.mode))return;
    if(s.mode==="back"){
      const flight=bladeFlight(round,h);
      if(first){
        const c=Math.cos(h.yaw),s=Math.sin(h.yaw),a=h.cameraPitch||0;
        const goal=ShiftEngine.returnTarget(round,h);
        const rotate=(v,y)=>{
          const f=v[0]*s+v[2]*c,dy=v[1]-y,d=(Math.cos(a)-1)*f-Math.sin(a)*dy;
          return [v[0]+s*d,v[1]+(Math.cos(a)-1)*dy+f*Math.sin(a),v[2]+c*d];
        };
        const target=rotate([goal.x-h.x,1.52,goal.z-h.z],1.77);
        const bias=[target[0]+h.x-goal.x,target[1]-1.52,target[2]+h.z-goal.z];
        flight.grip=flight.grip.map((v,k)=>v+bias[k]*flight.settle);
        const axis=rotate(flight.axis,0);
        flight.axis=norm(flight.axis.map((v,k)=>v+(axis[k]-v)*flight.settle));
      }
      blackthorn(mesh,flight.grip,flight.axis,[Math.cos(h.yaw),0,-Math.sin(h.yaw)],s.count);
      return;
    }
    const axis=norm(s.mode==="land"&&s.impact==="ground"?[s.vx*.008,-1,s.vz*.008]:
      [s.vx,s.mode==="fly"||s.mode==="land"?s.vy:-3,s.vz]);
    const v=round.players[s.target],pos=v?[v.x,ShiftEngine.floorY(round.terrain,v)+(v.status==="up"?1.07:.23),v.z]:[s.x,s.y,s.z];
    // Blade + pommel span 2.67 m. Sink 40 percent of that span past impact.
    const inset=s.mode==="land"?2.21-2.67*.4:v?1.32:2.13;
    const g=pos.map((q,i)=>q-axis[i]*inset);
    blackthorn(mesh,g,axis,norm([axis[2],0,-axis[0]]),s.count);
  }
  function phantomStrike(mesh,r,camera){
    const h=r.players[0],b=h.board,slot=r.terrain.pallets[b.index];
    if(h.blade.mode==="hand"){wraithHands(mesh,r,camera);return;}
    const alpha=smoothStep(b.progress,.37,.63)*(1-smoothStep(b.age,.025,.27));
    if(!alpha)return;
    const fall=smoothStep(b.progress,.54,1)**1.23,floor=fixtureHeight(r.terrain,slot);
    const y=floor+1.98+1.91*(1-fall)-.24*smoothStep(b.age,0,.15);
    const begin=mesh.length;
    blackthorn(mesh,[slot.x,y,slot.z],[0,-1,0],[Math.cos(b.yaw),0,-Math.sin(b.yaw)],4,.81);
    for(let i=begin;i<mesh.length;i+=vertexSize){
      const a=mesh.buffer,edge=a[i+3]>.3;
      a[i+3]=edge?1:.76;a[i+4]=edge?.155:.005;a[i+5]=edge?.17:.052;a[i+6]=alpha*(edge?.91:.58);a[i+11]=0;
    }
    for(let j=-4;j<=4;j++){
      const x=slot.x+camera.r[0]*j*.077,z=slot.z+camera.r[2]*j*.077;
      mesh.flat([[x,y-.86,z],[x+.026*camera.r[0],y-.6,z+.026*camera.r[2]],[x,y+1.42-.078*j*j,z]],[1,.013,.067],alpha*.66);
    }
  }
  function wraithHands(mesh,r,camera){
    const h=r.players[0],s=h.blade;
    const sword=s.mode==="back"?bladeFlight(r,h):null;
    const board=h.board,slot=board&&r.terrain.pallets[board.index];
    const target=slot||r.players[s.target];
    if(!sword&&!target)return;
    const v=sword?{x:sword.grip[0]+sword.axis[0]*.63,z:sword.grip[2]+sword.axis[2]*.63}:target;
    const age=board?board.progress:(h.poseTime??r.time)-(sword?s.returnAt:s.called),d=ShiftEngine.dist(h,v)||1;
    const fx=(h.x-v.x)/d,fz=(h.z-v.z)/d;
    const level=board?fixtureHeight(r.terrain,slot)+.57:sword?sword.grip[1]+sword.axis[1]*.63:ShiftEngine.floorY(r.terrain,v)+(v.status==="up"?1.14:.34);
    const red=[1,.024,.047],core=[1,.265,.182],maroon=[.47,.007,.08];
    const weight=board?smoothStep(age,.20,.47)*(1-smoothStep(board.age,.028,.24)):sword?smoothStep(age,0,.065)*smoothStep(sword.distance,.04,.68):smoothStep(age,0,.11);
    if(!weight)return;
    for(const sign of [-1,1]){
      const phase=age*8+sign*1.35;
      const at=(u,y,f)=>{
        if(board){
          const crush=smoothStep(age,.73,1),release=smoothStep(board.age,0,.19);
          const lateral=sign*(u*1.42+.41*(1-weight)+.21-.48*crush+.73*release);
          const height=level+y*1.44+.37*(1-crush)+.81*f-.37*crush+.44*release;
          return [v.x+fz*lateral+fx*f,height,v.z-fx*lateral+fz*f];
        }
        if(sword){
          const [a,b,c]=sword.axis,side=norm([c,0,-a]);
          const along=.38*sign-.46*f;
          return [v.x+a*along+side[0]*sign*(u-.21),level+b*along+y*.72,
            v.z+c*along+side[2]*sign*(u-.21)];
        }
        return [v.x+fz*sign*u+fx*f,level+y+.043*Math.sin(phase),v.z-fx*sign*u+fz*f];
      };
      const pull=.1*Math.sin(phase),spread=.18*(1-weight),curl=.04*Math.cos(phase);
      const wrist=at(.49+spread,-.113,.42+pull),palm=at(.395+spread,.04,.055+pull);
      const ribbon=(a,b,ra,rb,col,opacity)=>{
        const along=norm(b.map((v,k)=>v-a[k])),u=norm(cross(along,camera.f)),w=norm(cross(u,along));
        for(const n of [u,w]){
          const A=a.map((v,k)=>v+n[k]*ra),B=a.map((v,k)=>v-n[k]*ra);
          const C=b.map((v,k)=>v+n[k]*rb),D=b.map((v,k)=>v-n[k]*rb);
          mesh.flat([A,B,C,B,D,C],col,weight*opacity);
        }
      };
      for(let j=0;j<5;j++){
        let last=wrist;
        for(let i=1;i<=7;i++){
          const a=i/7,tip=at(.49+.12*Math.sin(j+phase+a*6),-.12+.11*Math.cos(phase+j*7+a*7)+a*.18,.4+pull+a*Math.min(1.43,d*.44));
          ribbon(last,tip,.074*(1.16-a),.071*(1-a),j%2?maroon:red,.45*(1-a*.97));last=tip;
        }
      }
      ribbon(wrist,palm,.085,.164,red,.84);
      for(let j=0;j<4;j++){
        const y=.206-j*.116;
        const knuckle=at(.414+spread,y,.082+pull);
        const mid=at(.335+spread,y+.018,-.133-.043*Math.sin(j));
        const tip=at(.205+spread+curl,y-.054,-.218+.018*j);
        ribbon(wrist,knuckle,.031,.047,maroon,.94);
        ribbon(knuckle,mid,.041,.032,red,.98);ribbon(mid,tip,.031,.012,core,.93);
        ribbon(tip,at(.158+spread,y-.112,-.173),.018,.001,red,.96);
      }
      const thumb=at(.275+spread,-.12,.236+pull);
      ribbon(wrist,thumb,.064,.048,red,.98);ribbon(thumb,at(.207+spread,.006,.173+pull),.049,.011,core,.96);
    }
  }
  function wrathLight(mesh,r,h,camera,power,time){
    const floor=ShiftEngine.floorY(r.terrain,h),mid=floor+h.blade.lift+1.25;
    const red=[1,.018,.063],ember=[1,.34,.19],{glow,age}=power;
    const at=(theta,radius,y)=>[h.x+Math.sin(theta)*radius,y,h.z+Math.cos(theta)*radius];
    // Wisps rise from below the armour and turn outwards on contact.
    for(let i=0;i<42;i++){
      const u=(time*.91+i*.618)%1,a=i*2.39+time*1.04+u*.88;
      const radius=.68+.41*u+.14*Math.sin(i*17)+power.dip*.52;
      const y=mid-1.42+u*2.87;
      const begin=at(a,radius,y),tip=at(a+.23,radius+.078,y+.17+.39*u);
      const side=begin.map((v,k)=>v+camera.r[k]*(.078-.061*u));
      mesh.flat([begin,side,tip],i%4?red:ember,glow*Math.sin(Math.PI*u)*.85);
    }
    if(age<0||age>.58)return;
    const u=age/.58,scale=3.24*Math.sqrt(u);
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24,b=a+Math.PI/24;
      const A=at(a,scale,floor+.09),B=at(b,scale,floor+.09);
      const tail=at(a,.86*scale,floor+.06+.34*Math.sin(Math.PI*u)*(.58+.42*Math.cos(i*13)));
      mesh.flat([A,B,tail],i%3?red:ember,.94*(1-u));
    }
  }
  function riftMarks(mesh,r,camera){
    const deck=r.terrain.house??r.terrain.saloon?.deck,H=config.sword.half;
    const strip=(p,q,v,w,c,alpha)=>mesh.flat([p,q,v,v,q,w],c,alpha);
    const red=[.98,.034,.079],ember=[1,.36,.175],black=[.035,.004,.028];
    for(const a of r.scars??[]){
      if(Math.hypot(a.x-camera.eye[0],a.z-camera.eye[2])>54)continue;
      const at=(theta,r)=>[a.x+Math.sin(theta)*r,a.y+.045,a.z+Math.cos(theta)*r];
      mesh.ring(a.x,a.y+.055,a.z,1.5,1.5,0,red,.65,40);
      for(let j=0;j<24;j++){
        const angle=j*Math.PI/12;
        mesh.flat([at(0,0),at(angle,1.48),at(angle+Math.PI/12,1.48)],black,.55);
        const mid=at(angle+.18,.64);
        mesh.flat([at(0,0),mid,at(angle+.29,.66),mid,at(angle+.29,.66),at(angle,1.42)],j%5?red:ember,.89);
      }
    }
    for(const a of r.rifts??[]){
      const reach=a.length,t=(r.effectTime??r.time)-a.at;
      const at=(d,u,level,y=0)=>[a.x+d*a.dx+u*a.dz,.063+level+y,a.z+d*a.dz-u*a.dx];
      for(const level of deck?[0,deck.lift]:[0]){
        const P=(d,u,y)=>at(d,u,level,y);
        for(let i=0;i<reach;i++){
          const j=Math.min(i+1,reach),[x,,z]=P(i,0);
          if(level&&(x<deck.x0||x>deck.x1||z<deck.z0||z>deck.z1))continue;
          if(Math.hypot(x-camera.eye[0],z-camera.eye[2])>54)continue;
          const q=.39*Math.sin(i*53),w=.39*Math.sin((i+1)*53);
          strip(P(i,-H),P(i,H),P(j,-H),P(j,H),[.265,.019,.116],.41);
          strip(P(i,q),P(i,q+.124),P(j,w),P(j,w+.124),red,.94);
          for(const d of [-1,1]){
            strip(P(i,H*d),P(i,(H-.051)*d),P(j,H*d),P(j,(H-.051)*d),red,.73);
            strip(P(i,q),P(i,q+.042),P(j,d*(H-.17)),P(j,d*(H-.16)),red,.74);
          }
        }
        if(reach>=a.end||!reach)continue;
        const [x,,z]=P(reach,0);
        if(level&&(x<deck.x0-H||x>deck.x1+H||z<deck.z0-H||z>deck.z1+H))continue;
        // A rolling, broken crest. Its leading edge is the damaging plane.
        const crest=u=>2.1+.44*Math.sin(5*u+t*17)+.24*Math.sin(u*11-t*21)-.32*Math.abs(u);
        for(let i=0;i<24;i++){
          const u=H*(i/12-1),v=u+H/12,ha=crest(u),hb=crest(v);
          const A=P(reach,u,0),B=P(reach,v,0);
          const C=P(reach-.29,u,ha*.77),D=P(reach-.29,v,hb*.77);
          const F=P(reach-.09,u,ha),G=P(reach-.09,v,hb);
          strip(A,B,C,D,black,.95);strip(C,D,F,G,[.45,.006,.056],.92);
          strip(F,G,P(reach-.17,u,ha+.129),P(reach-.17,v,hb+.129),red,.97);
          strip(P(reach+.01,u,.012),P(reach+.01,v,.012),P(reach-.035,u,.41),P(reach-.035,v,.41),red,.87);
          const k=.48+.41*Math.sin(t*23+i*43),tail=Math.min(reach,1.08+2.35*k);
          mesh.flat([A,B,P(reach-.19,v,ha*k+.38)],i%2?red:ember,.67);
          mesh.flat([C,D,P(reach-tail,u,hb*.76+.43*k)],i%3?black:red,.87);
          mesh.flat([F,G,P(reach-tail*.5,u,ha+.92*k)],i%2?red:black,.79);
          for(let n=0;n<3;n++){
            const phase=(t*2.7+.13*i+.37*n)%1,b=reach-phase*3.1,y=.26+(n+.64)*k+phase;
            mesh.flat([P(b,u,y),P(b,v,y+.06),P(b-.5,u,y+.21)],n===0?ember:red,.89*(1-phase));
          }
        }
      }
    }
  }
  function princeGuide(mesh,r,p,camera,time){
    const E=ShiftEngine,H=config.sword.half,red=[1,.064,.23],ice=[1,.91,.72],pink=[1,.14,.47];
    const quad=(a,b,c,d,col,alpha)=>mesh.flat([a,b,c,c,b,d],col,alpha);
    const bias=(a,u,v=0)=>a.map((q,i)=>q+u*camera.r[i]+v*camera.u[i]);
    if(p.blade.count===4){
      const a=E.riftAxis(r,p,p.yaw);
      const P=(d,x,lift=0)=>[a.x+d*a.dx+x*a.dz,E.floorY(r.terrain,p)+.11+lift,a.z+d*a.dz-x*a.dx];
      const flow=time*6%4;
      for(let d=0;d<a.end;d+=2){
        const e=Math.min(d+2,a.end);
        quad(P(d,-H),P(d,H),P(e,-H),P(e,H),red,.123);
        for(const s of [-1,1]){
          quad(P(d,s*H),P(d,s*(H-.092)),P(e,s*H),P(e,s*(H-.092)),pink,.98);
          quad(P(d,s*H),P(d,s*(H-.025)),P(e,s*H),P(e,s*(H-.025)),ice,1);
        }
      }
      for(let d=flow;d+.77<a.end;d+=4){
        for(const sign of [-1,1])quad(P(d,.64*sign),P(d+.163,.64*sign),P(d+.61,0),P(d+.77,0),ice,.86);
      }
      quad(P(a.end,-H),P(a.end,H),P(a.end,-H,.5),P(a.end,H,.5),red,.97);
      return;
    }
    // A single low-contrast guide for every surface, including moving targets.
    const {points}=E.swordPath(r,p,p.yaw,p.cameraPitch);
    const tip=points.at(-1),d=Math.hypot(...tip.map((v,k)=>v-camera.eye[k]));
    const rose=[1,.39,.73];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],w=.001+.00094*i;
      quad(bias(a,w),bias(a,-w),bias(b,w),bias(b,-w),rose,i===1?.14:.29);
    }
    const radius=Math.min(.31,Math.max(.024,d*.013));
    const marker=(i,k)=>bias(tip,Math.cos(i*Math.PI/16)*radius*k,Math.sin(i*Math.PI/16)*radius*k);
    for(let i=0;i<32;i++)
      quad(marker(i,.86),marker(i,1),marker(i+1,.86),marker(i+1,1),rose,.38);
  }
  function roseFall(mesh,f,start){
    if(f.t<4.38)return;
    const a=mesh.buffer;
    // Break the silhouette from feet to head. Tint the advancing edge.
    for(let i=start;i<mesh.length;i+=3*vertexSize){
      const along=(a[i]-f.victim[0])*Math.sin(f.yaw)+(a[i+2]-f.victim[2])*Math.cos(f.yaw);
      const at=4.38+.49*Math.max(0,Math.min(1,.5-along*.46))+.09*Math.sin(i*17)**2;
      const k=smoothStep(f.t,at,at+.18);
      if(!k)continue;
      for(let j=i;j<i+3*vertexSize;j+=vertexSize){
        for(let l=0;l<3;l++)a[j+l]+=(a[i+l]-a[j+l])*k;
        a[j+3]+=(1-a[j+3])*k;a[j+4]*=1-k;a[j+5]*=1-.6*k;a[j+6]+=1.62*k;
      }
    }
    // Local origins match the body transform. Curl individual petals as they drift down.
    for(let i=0;i<265;i++){
      const u=(i+.5)/265,phi=i*2.39996,seed=Math.sin(i*83)**2;
      const age=f.t-(4.43+.49*u+.09*seed);
      if(age<=0)continue;
      const radius=.07+.14*Math.sin(Math.PI*u);
      const source=f.victimPoint([radius*Math.sin(phi),.05+u*1.74,radius*Math.cos(phi)]);
      const d=(.5+seed)*Math.min(1.48,age)*1.12;
      const x=source[0]+d*Math.sin(phi+age*.9),z=source[2]+d*Math.cos(phi+age*.9);
      const y=Math.max(f.spot(0,.046,0)[1],source[1]+age*(.28+seed*.57)-age*age*(.94+.34*seed));
      const scale=(.027+.041*seed)*smoothStep(age,0,.115)*(1-smoothStep(age,1.62,2.55));
      const turn=phi+age*(4+seed*3),roll=age*6+phi,sn=Math.sin(turn),cs=Math.cos(turn);
      const P=(u,v,h)=>[x+scale*(u*cs-v*sn),y+scale*(v*Math.sin(roll)+h),z+scale*(u*sn+v*cs*Math.cos(roll))];
      const tip=P(0,-1,.1),mid=P(0,.63,-.26);
      for(const sign of [-1,1]){
        const edge=P(sign*.77,.27,.15),lip=P(sign*.35,1,.43);
        mesh.flat([tip,mid,edge,mid,lip,edge],i%4?[.87,.016,.082]:[1,.12,.27],.33+.36*seed);
      }
    }
  }
  function requiem(mesh,f){
    const amount=smoothStep(f.t,4.76,6.52);
    for(let i=0;i<34;i++){
      const a=i*2.399,r=Math.sqrt(i+1)*.178,g=amount*smoothStep(f.t,4.74+i*.026,5.68+i*.028);
      if(g<.01)continue;
      const h=g*(.24+.18*Math.sin(i*5)**2),P=(x,y,z)=>f.spot(Math.sin(a)*r+x,y,Math.cos(a)*r+z);
      mesh.tube([P(0,0,0),P(0,h,0)],[.016,.009],[.16,.41,.26],.15,4);
      for(let j=0;j<5;j++){
        const angle=j*1.257;
        mesh.oval(P(.05*g*Math.sin(angle),h,.05*g*Math.cos(angle)),[.032*g,.029*g,.063*g],angle,i%3?[.92,.025,.089]:[.59,.015,.07],.61,5);
      }
      mesh.oval(P(0,h+.017,0),[.037,.037,.037],0,[1,.6,.05],.81,5);
    }
  }
  function model(mesh,p,time,round){
    if(["out","escaped"].includes(p.status)&&!p.cellDeath)return;
    const death=p.cellDeath;
    if(death){
      const age=round.deathView?.id===p.id?round.deathView.age:Math.max(0,round.time-death.at);
      time=Math.min(age,1.35);
      p={...p,poseTime:time,yaw:Math.PI,cameraYaw:Math.PI,cameraPitch:-.46*smoothStep(time,.18,1.25),gaitBlend:0};
    }
    const hunter=p.id===0;
    if(hunter&&p.killer==="prince"){princeModel(mesh,p,time,round);return;}
    if(hunter&&p.killer==="prototype"){prototypeModel(mesh,p,time,round);return;}
    if(hunter&&p.killer==="mother"){motherModel(mesh,p,time,round);return;}
    const pose=hunter?attackPose(p,p.poseTime??round.time):null;
    const hurt=p.hitUntil>round.time;
    const lifter=!hunter&&round.players?.[0]?.pickup?.id===p.id?round.players[0]:null;
    const lifting=lifter&&lifter.amount>.16&&p.status==="down";
    const prone=p.status==="down"&&!p.cinemaVictim&&!lifting,carried=p.status==="carried"||lifting,carrier=carried?round.players[0]:null;
    const effort=hunter?exertion(p):null,body=hunter?null:survivorMotion(p,p.poseTime??round.time),pace=p.gaitMode;
    const weight=!hunter&&(body.vault||body.low>0||body.dropActive)?0:p.gaitBlend??(p.moved?1:0);
    const moving=weight>.001&&pace!=="idle",phase=p.gaitPhase??0;
    const gait=hunter?weight*Math.sin(p.gaitPhase??time*9):moving?Math.sin(phase)*weight:0;
    const bob=hunter?.025*Math.abs(gait):0;
    if(body){
      body.clock=p.poseTime??round.time;
      body.hurt=Math.max(0,((p.hitUntil??0)-round.time)/.23);
      body.bob=(pace==="run"?.027:.012)*(1-Math.cos(phase*2-2.36))*weight;
    }
    let yaw=carried?carrier.yaw:p.item?.mode==="flashlight"?p.cameraYaw:body?.vault?.yaw??(body?.dropActive?p.palletGesture.yaw:body?.low?p.actionYaw:p.yaw);
    if(body&&p.gesture&&p.status==="up"&&!body.vault&&!body.low&&!p.item?.mode&&!body.dropActive){
      const e=p.gesture,d=e.yaw-yaw,t=body.clock-e.at,blend=smoothStep(t,0,.20)*(1-smoothStep(body.clock,e.until-.22,e.until));
      if(e.kind===2)yaw+=blend*Math.atan2(Math.sin(d),Math.cos(d));
      if(e.kind===4)body.sway=blend*Math.sin(t*9.15);
    }
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const y=p.cinematicY??(ShiftEngine.floorY(round.terrain,carrier??p)+ShiftEngine.skillLift(p)+(hunter&&p.vault?.duration?Math.sin(p.vault.time/p.vault.duration*Math.PI)*.52:0));
    const motionTilt=body?(body.air*(body.vault?.fast?.44:.26)+body.drop*.22+body.low*.14+
      (moving&&pace==="run"?.22:0)+body.landing*.11):0;
    const injured=!hunter&&p.hp===1;
    const grabPose=carrier?.blade?.snatch?.id===p.id?shoulderLift(carrier,round,p.liftView):null;
    const world=([x,h,z])=>{
      if(p.cinemaVictim)return p.cinemaVictim.victimPoint([x,h,z]);
      if(hunter){
        const upper=Math.max(0,Math.min(1,h-.8));
        h-=upper*(.24*effort.duck+.19*effort.stagger+.08*effort.kick);
        z+=upper*(.28*effort.duck+.22*effort.stagger+.091*effort.kick);
        x+=upper*(.041*gait-.08*effort.kick);
      }
      if(lifting){
        const t=lifter.amount,l=smoothStep(t,.20,.85),pull=smoothStep(t,.17,.80);
        const angle=(1-pull)*(p.yaw-yaw-Math.round((p.yaw-yaw)/(2*Math.PI))*Math.PI*2);
        const a=Math.cos(yaw+angle),b=Math.sin(yaw+angle);
        // Hold the torso forward while the first-person arms gather it, then sweep to the shoulder.
        const space=p.liftView?smoothStep(t,.16,.41)*(1-smoothStep(t,.66,.9)):0;
        const ox=p.x+(lifter.x+cs*.55-p.x)*pull+.49*sn*space,oz=p.z+(lifter.z-sn*.55-p.z)*pull+.49*cs*space;
        const y0=ShiftEngine.floorY(round.terrain,p);
        const rise=y0+.245+(y-y0+1.255)*l+.14*Math.sin(Math.PI*l)-.16*space;
        const roll=.45*Math.sin(Math.PI*l),fwd=.95-h;
        return [ox+a*x+b*(fwd*Math.cos(roll)+z*Math.sin(roll)),rise+z*Math.cos(roll)-fwd*Math.sin(roll),oz+a*(fwd*Math.cos(roll)+z*Math.sin(roll))-b*x];
      }
      if(death){
        const slump=smoothStep(time,.16,1.25),head=smoothStep(h,.91,1.41);
        const recoil=Math.sin(Math.PI*smoothStep(time,0,.34));
        return [p.x-x+.085*head*slump,y+h+.39+.075*recoil-(.13+.057*head)*slump,
          p.z+.28-z+.085*recoil-(.055+.125*head)*slump];
      }
      if(grabPose)return grabPose.point(x,h,z);
      if(carried){[h,z]=[z+1.50+.041*Math.sin(time*9),-h+.95];x+=.55+.035*Math.sin(time*4.5);}
      else if(body&&!prone){
        const upper=Math.max(0,h-.63);
        if(body.sway){x+=.19*upper*body.sway;z-=.32*body.sway*x*upper;}
        if(body.vault?.kind==="window")h-=upper*body.air*.12;
        if(p.item?.mode!=="flashlight"){
        z+=upper*motionTilt;
        x+=upper*weight*Math.sin(phase)*.034;
        z-=x*upper*weight*Math.cos(phase)*.25;
        }
        x+=upper*body.air*(body.vault?.fast?.135:.076);
        if(p.status==="held"){h+=.23+.022*Math.sin(time*3.1);z-=.064*upper;}
      }
      return [p.x+cs*x+sn*z,y+h+(body?.levitation??0)+bob,p.z+cs*z-sn*x];
    };
    const lit=c=>hurt?c.map((v,i)=>Math.min(1,v*.68+[.34,.08,.04][i])):c;
    const ball=(x,h,z,rx,ry,rz,c,shine=0,mat=5,twist=0)=>{
      const tilt=p.cinemaVictim?Math.abs(Math.sin(p.cinemaVictim.tilt)):grabPose?grabPose.tilt:carried?1:0;
      mesh.oval(world([x,h,z]),[rx,ry+(rz-ry)*tilt,rz+(ry-rz)*tilt],yaw+twist,lit(c),shine,mesh.detail,mat);
    };
    const limb=(joints,radii,color,shine=0)=>mesh.tube(joints.map(world),radii,lit(color),shine);
    if(hunter){
      const onyx=[.095,.10,.155],edge=[.22,.21,.33],mask=[.055,.052,.095],red=[1,.085,.15];
      const lean=pose.amount*(pose.type==="wipe"?.07:.32)+.038*Math.sin(time*2.5)+.086*(p.cinema?.grab||0); 
      ball(0,1.28,.04,.39,.48,.32,onyx,0,chitin);
      ball(0,1.73,.12+lean,.497,.455,.338,onyx,0,chitin);
      ball(0,2.24,.19+lean,.35,.42,.29,mask,0,chitin);
      ball(0,2.056,.34+lean,.202,.176,.144,mask,0,chitin);
      const ivory=[.695,.62,.48],jaw=.025*Math.sin(time*3.1)+.07*pose.amount;
      for(let j=-6;j<=6;j++){
        const a=j/6,dx=a*.179,dz=.496+lean-.101*a*a,h=2.111+.071*a*a;
        limb([[dx,h,dz],[dx*.96,h-.04-.024*Math.abs(a),dz+.016]],[.017,.002],ivory);
        limb([[dx,h-.113-jaw,dz-.023],[dx*.966,h-.071-jaw,dz+.002]],[.016,.002],ivory);
      }
      for(const side of [-1,1]){
        ball(side*.459,1.78,-.01,.237,.263,.256,onyx,0,chitin);
        for(let j=0;j<4;j++){
          const y=1.879-j*.133,z=.408+lean-j*.023;
          limb([[side*.024,y-.03,z],[side*(.246-j*.016),y+.036,z+.029],[side*(.457-j*.048),y+.068,z-.153],[side*(.412-j*.048),y-.053,-.067]],[.034,.079,.06,.021],tint(edge,.68+j*.056));
        }
        limb([[side*.24,2.22,.338+lean],[side*.19,2.15,.402+lean],[side*.067,1.957-jaw,.46+lean]],[.072,.061,.014],onyx);
        limb([[side*.057,2.289,.49+lean],[side*.20,2.397,.431+lean],[side*.326,2.473,.21+lean]],[.037,.074,.021],onyx);
        if(mesh.detail>6)for(let j=0;j<3;j++)limb([[side*.37,1.813-j*.094,.213],[side*.508,1.892-j*.072,.104],[side*(.643+.06*j),2.067-j*.078,-.162]],[.084,.055,.003],mask);
        ball(side*.155,2.28,.430+lean,.137,.084,.061,red,1.22);
        ball(side*.167,2.267,.478+lean,.022,.069,.022,[.36,.012,.055]);
        ball(side*.111,2.311,.484+lean,.033,.031,.023,[1,.65,.57],1);
        limb([[side*.20,2.43,.04],[side*.28,2.61,-.06],[side*.33,2.68,-.14]],[.076,.054,.008],edge);
        if(side<0&&p.cinema?.grab>0){
          const grab=p.cinema.grab,home=world([-.57,.96,.15]),neck=p.cinema.neck;
          const wrist=home.map((v,i)=>v+(neck[i]-v)*grab);
          const shoulder=world([-.49,1.72,.05]),elbow=world([-.55,1.17+.28*grab,.37]);
          mesh.tube([shoulder,elbow,wrist],[.216,.149,.112],onyx,0,10,chitin);
          mesh.oval(wrist,[.12,.105,.12],yaw,edge,0,9,chitin);
          for(const j of [-1,1]){
            const finger=wrist.map((v,i)=>v+(i===1?.062*j:0));
            mesh.tube([finger,[finger[0]+cs*.107,finger[1]+.029,finger[2]-sn*.107],
              [finger[0]+sn*.14,finger[1]+.03,finger[2]+cs*.14]],[.035,.028,.011],onyx,0,6,chitin);
          }
        }else if(side<0&&pose.type!=="charge"&&(pose.type!=="wipe"||pose.progress>=1)){
          limb([[side*.48,1.77,.04],[side*.66,1.35,gait*.15],[side*.57,.98,.15-gait*.23]],[.23,.162,.13],onyx);
          ball(side*.57,.96,.15-gait*.23,.14,.15,.13,edge);
        }
        const b=side===1?p.board:null;
        const lift=.255*Math.max(0,Math.cos(p.gaitPhase??time*9)*side)*weight+(b?.lift*.41||(side===1?.23*effort.brace+.29*effort.kick:0));
        const toe=.117-gait*side*.37+(b?b.strike*(b.reach-.16):side===1?.81*effort.kick:0);
        limb([[side*.19,1.12,0],[side*.245,.863,.053],[side*.265,.57+lift*.51,toe*.59+.10],[side*.266,.39+lift*.75,toe-.14],[side*.26,.151+lift,toe-.11]],[.198,.205,.135,.139,.102],onyx);
        ball(side*.26,.12+lift,toe,.139,.12,.229,mask);
        for(let j=-1;j<=1;j++)limb([[side*.26+j*.061,.12+lift,toe+.119],[side*.26+j*.078,.034+lift,toe+.296]],[.055,.005],edge);
        for(let i=0;i<2;i++){
          const growth=p.intro==null?1:smoothStep(p.intro,.19+i*.39+side*.15,2.43+i*.51);
          if(growth<.01)continue;
          const points=[],phase=time*4.2+side*.82+i*1.7;
          for(let t=0;t<=6;t++){
            const u=t/6*growth;
            points.push([side*(.35+u*(.96+i*.32)+Math.sin(phase+u*5)*u*.27),
              1.66+(i?-.85:.83)*u+Math.cos(phase+u*5)*u*.31,-.23-.67*u+Math.sin(phase+u*3)*u*.31]);
          }
          if(i===0&&p.cinema?.tendrils>0){
            const sweep=p.cinema.tendrils;
            const chest=p.cinema.torso;
            const spear=[world([side*.38,1.69,-.27]),world([side*.91,2.38,-.22]),world([side*.89,2.18,.47]),
              [chest[0]+side*cs*.27,chest[1]+.17,chest[2]-side*sn*.27],
              [chest[0]+sn*.22+side*cs*.13,chest[1]-.06,chest[2]+cs*.22-side*sn*.13]];
            const bent=points.map((local,j)=>{
              const a=world(local),step=j*(spear.length-1)/6,index=Math.min(spear.length-2,Math.floor(step));
              const b=spear[index].map((v,k)=>v+(spear[index+1][k]-v)*(step-index));
              return a.map((v,k)=>v+(b[k]-v)*sweep);
            });
            mesh.tube(bent,[.133,.118,.10,.079,.053,.027,.007],edge,0,10,chitin);
          }else limb(points,[.13,.116,.094,.069,.047,.03,.008],i?onyx:edge);
          if(mesh.detail>6&&growth>.46&&!(i===0&&p.cinema?.tendrils>0)){const [x,h,z]=points[3];ball(x,h,z,.089,.057,.063,[.70,.035,.16],.37);}
        }
      }
      actionRig(mesh,p,pose.yaw??yaw,y,pose,false,time);
      return;
    }
    const pipe=(joints,radii,color,mat=12)=>mesh.tube(joints.map(world),radii,lit(color),0,mesh.detail>8?9:7,mat);
    survivorRig(mesh,p,{world,ball,pipe,gait,pace,phase,weight,moving,injured,prone,carried,time,body,yaw});
  }
  function palletModel(mesh,terrain,o,state,m=paletteFor(terrain)){
    mesh.material=wood;
    const y=fixtureHeight(terrain,o),axis=o.axis==="x"?Math.PI/2:0;
    const span=o.axis==="x"?o.d:o.w;
    if(state==="ready"){
      // Lean the rack against one jamb and leave the centre of the passage clear.
      const along=-(span/2-.16);
      const x=o.x+(o.axis==="z"?along:0),z=o.z+(o.axis==="x"?along:0);
      const plank=[.78,.44,.17],paint=[1,.80,.16];
      const slatAngle=axis+Math.PI/2;
      for(let n=0;n<6;n++){
        mesh.box(x,y+.25+n*.285,z,1.08,.22,.11,n===1||n===4?paint:plank,slatAngle,n===1||n===4?.77:.51);
      }
      for(const side of [-1,1]){
        mesh.box(x+(o.axis==="x"?side*.34:0),y+.96,z+(o.axis==="z"?side*.34:0),
          .095,1.87,.17,m.dark,slatAngle);
      }
      for(const side of [-1,1]){
        const end=side*(span*.5+.035);
        mesh.box(o.x+(o.axis==="z"?end:0),y+.95,o.z+(o.axis==="x"?end:0),.13,.18,.84,paint,axis,.55);
      }
    }
    if(state==="fallen"){
      for(let n=0;n<6;n++){
        const along=(n-2.5)*span/6;
        mesh.box(o.x+(o.axis==="z"?along:0),y+.32,o.z+(o.axis==="x"?along:0),span/6-.035,.13,.86,
          n===1||n===4?[1,.72,.16]:[.64,.39,.19],axis,n===1||n===4?.51:.27);
      }
      for(const side of [-1,1])mesh.box(o.x+(o.axis==="x"?side*.27:0),y+.20,
        o.z+(o.axis==="z"?side*.27:0),span,.15,.11,m.dark,axis);
    }
    if(state==="broken"){
      mesh.box(o.x-.27,y+.075,o.z+.15,.68,.13,.28,m.brown,.46);
      mesh.box(o.x+.32,y+.065,o.z-.12,.51,.12,.23,m.signal,-.9);
    }
  }
  function barriers(mesh,round){
    const terrain=round.terrain,m=paletteFor(terrain);
    terrain.pallets.forEach((slot,i)=>palletModel(mesh,terrain,slot,round.pallets[i],m));
    mesh.material=metal;
    terrain.windows.forEach((o,i)=>{
      if(ShiftEngine.windowLockUntil(round,i)<=round.time)return;
      const level=(o.level??0)*(terrain.house?.lift??terrain.saloon?.lift??0),across=o.axis==="z",span=across?o.w:o.d,angle=across?0:Math.PI/2;
      for(let n=0;n<3;n++)mesh.box(o.x,level+1.27+.43*n,o.z,span,.078,.115,[.87,.28,.10],angle,.7);
    });
  }
  function windowAura(mesh,terrain,slot){
    const {x,z,axis,w,d}=slot,y=fixtureHeight(terrain,slot),horizontal=axis==="z",color=[1,.72,.28];
    const span=horizontal?w:d;
    const box=(along,h,width,height)=>mesh.box(x+(horizontal?along:0),y+h,z+(horizontal?0:along),
      horizontal?width:.055,height,horizontal?.055:width,color,0,1.2,0,0);
    box(0,.99,span,.09);box(0,2.52,span,.09);
    for(const side of [-1,1])box(side*(span/2-.06),1.75,.075,1.54);
  }
  function webBadge(mesh,camera,actor,y,time){
    const tint=[.78,.91,.67],center=[actor.x,y+(actor.status==="down"?.96:2.22)+Math.sin(time*3.3+actor.id)*.045,actor.z];
    const vertex=(x,y)=>center.map((value,i)=>value+x*camera.r[i]+y*camera.u[i]);
    function line(x0,y0,x1,y1){
      const dx=x1-x0,dy=y1-y0,n=.012/Math.max(.0001,Math.hypot(dx,dy)),x=-dy*n,y=dx*n;
      const a=vertex(x0+x,y0+y),b=vertex(x0-x,y0-y),c=vertex(x1+x,y1+y),d=vertex(x1-x,y1-y);
      mesh.flat([a,b,c,c,b,d],tint,.94);
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,b=(i+1)*Math.PI/3,r=.225;
      line(0,0,r*Math.sin(a),r*Math.cos(a));
      for(const size of [.48,.91])line(r*size*Math.sin(a),r*size*Math.cos(a),r*size*Math.sin(b),r*size*Math.cos(b));
    }
  }
  function aidGroundLine(mesh,round,player,ally,time){
    let a={x:player.x,y:ShiftEngine.floorY(round.terrain,player),z:player.z};
    let travelled=0;
    for(const b of ShiftEngine.combatAidRoute(round,player,ally)){
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(len<.08)continue;
      const limit=Math.min(len,19-travelled);
      const n=Math.max(1,Math.ceil(limit/.68)),rightX=dz/len*.026,rightZ=-dx/len*.026;
      const edge=(t,sign)=>[a.x+dx*t+rightX*sign,a.y+(b.y-a.y)*t+.059,a.z+dz*t+rightZ*sign];
      for(let i=0;i<n;i++){
        const f0=i/n*limit/len,f1=(i+1)/n*limit/len;
        const distance=travelled+f0*len;
        if(distance<.24)continue;
        const opacity=(.28+.09*Math.sin(distance*3.1-time*4.2))*(1-distance/21);
        mesh.flat([edge(f0,-1),edge(f0,1),edge(f1,-1),edge(f1,-1),edge(f0,1),edge(f1,1)],[.42,.90,.70],opacity);
      }
      travelled+=len;a=b;if(travelled>=19)break;
    }
  }
  function animatedPallet(mesh,terrain,p,drop,clock){
    const t=Math.max(0,Math.min(1,(clock-drop.started)/config.palletImpactTime));
    const turn=t*t*(3-2*t),pitch=(1-turn)*Math.PI*.49,axis=p.axis==="x"?Math.PI/2:0;
    const span=p.axis==="x"?p.d:p.w,y=fixtureHeight(terrain,p);
    const offset=-span*.30*(1-turn);
    const point=(x,h,z)=>[p.x+Math.cos(axis)*x+Math.sin(axis)*z,y+h,p.z-Math.sin(axis)*x+Math.cos(axis)*z];
    const center=.325+.61*Math.sin(pitch);
    for(let i=0;i<6;i++){
      const along=(i-2.5)*span/6+offset,board=i===1||i===4?[1,.72,.16]:[.64,.39,.19];
      mesh.box(...point(along,center,.26*Math.sin(pitch)),span/6-.035,.13,.86,board,axis,i===1||i===4?.51:.27,pitch,wood);
    }
    for(const offset of [-.30,.30]){
      mesh.box(...point(0,center-.095*Math.cos(pitch)-offset*Math.sin(pitch),offset*Math.cos(pitch)),span,.10,.092,[.20,.142,.08],axis,.08,pitch,wood);
    }
  }
  function splinters(mesh,round,camera){
    for(const e of round.events){
      if(e.type!=="break")continue;
      const age=(round.effectTime??round.time)-e.time,o=round.terrain.pallets[e.i];
      if(age<0||age>.76||!o||Math.hypot(o.x-camera.eye[0],o.z-camera.eye[2])>30)continue;
      const axis=o.axis==="x"?Math.PI/2:0,base=fixtureHeight(round.terrain,o),span=o.axis==="x"?o.d:o.w;
      const at=(u,h,v)=>[o.x+Math.cos(axis)*u+Math.sin(axis)*v,base+h,o.z-Math.sin(axis)*u+Math.cos(axis)*v];
      const fade=1-smoothStep(age,.40,.76);
      for(let j=0;j<20;j++){
        const a=j*2.399+e.i*3.1,dx=Math.sin(a),dz=Math.cos(a),v=.68+j%5*.33;
        const u=(j%6-2.5)*span/6+dx*v*age,forward=dz*(.17+age*v);
        const y=.32+age*(1.17+j%7*.42)-5.9*age*age;
        const size=(j<6?.29:.054)*fade;
        const pitch=y>.042?age*(3+j%9)*dx:0;
        mesh.box(...at(u,Math.max(.044,y),forward),size,.043*fade,(j<6?.59:.17)*fade,
          j%3?[.69,.448,.243]:[.97,.70,.162],axis+age*dx*3,.07,pitch,wood);
      }
    }
  }
  function executionModels(mesh,round,f,time){
    const {hunter,victim,yaw,t}=f,source=round.players[0],target=round.players[round.execution.victim];
    mesh.detail=14;
    const actor={...source,x:hunter[0],z:hunter[2],yaw,cameraYaw:yaw,cameraPitch:0,cinematicY:hunter[1],cinema:f,
      recovery:null,attackMode:"",attackTime:0,gaitBlend:0,webbed:false,pulseCharge:0,
      moved:f.kind==="mother"&&t>5.28&&t<6.93,chargeMode:""};
    if(actor.mother)actor.mother={...actor.mother,height:null,perch:null,flight:null,telegraph:null,charge:0};
    model(mesh,actor,time,round);
    const start=mesh.length;
    if(f.kind==="prince"?f.wrap<1:f.wrap<.97)model(mesh,{...target,x:victim[0],z:victim[2],yaw:f.turn,cameraYaw:f.turn,cameraPitch:0,
      cinemaVictim:f,gaitBlend:0,hitUntil:0,webbed:false,palletGesture:null,action:"",vault:null,item:null},time,round);
    if(f.kind==="prince"){
      roseFall(mesh,f,start);
      requiem(mesh,f);
    }
    if(f.kind==="mother"&&f.wrap>0){
      const knots=[];
      for(let k=0;k<=Math.floor(164*f.wrap);k++){
        const u=k/164,a=11*2*Math.PI*u,rad=.20+.18*Math.sin(Math.PI*u);
        knots.push(f.spot(Math.sin(a)*rad,.32+Math.cos(a)*rad*.81,-.95+u*1.88));
      }
      if(knots.length>1)mesh.tube(knots,knots.map(()=>.012),[.85,.86,.75],.32,5,12);
      const size=f.wrap,col=[.67,.67,.55],silk=[.83,.80,.65];
      const length=.10+size*1.03,center=-.62+.62*size;
      mesh.oval(f.spot(0,.27,center),[.26+size*.095,.18+size*.145,length],yaw,col,0,13,12);
      for(let row=0;row<8;row++){
        const points=[];
        for(let i=0;i<=12;i++){
          const a=i/12*Math.PI*2+row*.91;
          const z=center+(row/7-.5)*length*1.74+.044*Math.sin(a);
          const bulge=.61+.37*Math.sin(Math.PI*(row+.4)/8.1);
          points.push(f.spot(Math.sin(a)*(.34+.03*size)*bulge,.275+Math.cos(a)*.305*bulge,z));
        }
        mesh.tube(points,points.map((_,i)=>.011+(i%3)*.002),silk,.29,5,12);
      }
      if(size<.998)for(const side of [-1,1]){
        const tremor=Math.sin(t*23+side)*.06;
        mesh.tube([[hunter[0],hunter[1]+.76,hunter[2]],f.spot(side*.49,.56+tremor,center-.37),f.spot(side*.24,.34,center+.08)],
          [.016,.022,.013],silk,.62,6,12);
      }
    }
    if(f.kind==="prototype"&&f.shot>.008){
      const blue=[.72,.87,1],warm=[1,.64,.26],power=f.shot;
      const muzzle=f.spot(-.12,.66,-.39),burst=f.spot(-.02,.37,.11);
      mesh.tube([muzzle,burst],[.088*power,.064*power],blue,1.35,8);
      mesh.oval(burst,[.30*power,.22*power,.38*power],yaw,warm,1.53,11);
      for(let i=0;i<13;i++){
        const a=i*2.39,r=(1-power)*(.75+(i%5)*.084);
        mesh.oval(f.spot(Math.sin(a)*r,.24+r*(1+i%3)*.32,.08+Math.cos(a)*r),[.025+.021*power,.031,.024],0,i%2?blue:warm,1.12*power,6);
      }
    }
    const age=t-f.cue;
    if(age>=0&&age<.57){
      const burst=f.kind==="thing"||f.kind==="prince"?f.torso:f.spot(0,.17,.13);
      const color=f.kind==="thing"||f.kind==="prince"?[.61,.013,.046]:f.kind==="prototype"?[.91,.54,.30]:[.60,.56,.47];
      for(let i=0;i<24;i++){
        const a=i*2.39,r=age*(1.15+(i%4)*.36),x=burst[0]+Math.sin(a)*r,z=burst[2]+Math.cos(a)*r;
        const y=burst[1]+age*(.68+i%3*.38)-age*age*1.28;
        mesh.oval([x,y,z],[.04+age*.038,.026+age*.032,.035+age*.039],a,color,.45*(1-age/.57),6);
      }
    }
  }
  function escapeHatch(mesh,h,time,now){
    const {x,z,open}=h,metal=[.185,.147,.245],edge=[.47,.40,.52],glow=[1,.085,.54],violet=[.60,.15,1];
    const pulse=.83+.17*Math.sin(time*4);
    mesh.box(x,.042,z,1.88,.078,1.84,metal,0,0,0,rusted);
    mesh.box(x,.087,z,1.61,.023,1.57,[.017,.006,.035]);
    for(const a of [-1,1]){
      mesh.box(x+a*.87,.106,z,.14,.08,1.85,edge,0,0,0,iron);
      mesh.box(x,.106,z+a*.85,1.65,.08,.14,edge,0,0,0,iron);
      mesh.box(x+a*.76,.111,z,.036,.03,1.48,open?violet:metal,0,open?1.4*pulse:0);
      for(let j=-3;j<=3;j++)mesh.box(x+j*.21,.156,z+a*.85,.106,.017,.127,j%2?metal:open?glow:edge,0,open?.52:0);
      for(let i=-2;i<=2;i++)mesh.box(x+a*.87,.155,z+i*.39,.068,.025,.068,metal);
    }
    // Sliding steel cover retracts into the frame.
    const closed=open?1-smoothStep(now-h.at,0,.39):smoothStep(now-h.closedAt,0,.28);
    if(closed>.001)for(const side of [-1,1]){
      const center=x+side*(.8-.4*closed);
      mesh.box(center,.147,z,.8*closed,.085,1.56,edge,0,0,0,rusted);
      for(let i=-2;i<=2;i++)mesh.box(center,.198,z+i*.29,.73*closed,.04,.055,metal);
      mesh.box(center,.213,z,.094*closed,.045,.36,metal);
    }
    if(!open)return;
    for(let j=0;j<4;j++)mesh.ring(x,.101+j*.003,z,.70-j*.11,.69-j*.11,0,[.4-j*.078,.03,.69-j*.14],.72*pulse,28);
    for(let i=0;i<13;i++){
      const a=i*2.4+time*.65,k=(time*.54+i*.317)%1,r=.69-.26*k;
      mesh.box(x+Math.sin(a)*r,.16+k*.93,z+Math.cos(a)*r,.027*(1-k),.08*(1-k),.027,i%2?violet:glow,a,1.2);
    }
  }
  function dynamic(mesh,round,player,time,camera,relayLights,lightStep,film){
    if(round.hatch)escapeHatch(mesh,round.hatch,time,round.time);
    const terrain=round.terrain,m=paletteFor(terrain);
    terrain.relays.forEach((relay,i)=>{
      const state=round.relays[i],level=fixtureHeight(terrain,relay);
      const locked=ShiftEngine.relayBlocked(round,i);
      if(locked){
        const spin=time*.55;
        for(let side=0;side<3;side++){
          const a=spin+side*Math.PI*2/3;
          mesh.box(relay.x+Math.sin(a)*.83,level+.89,relay.z+Math.cos(a)*.83,.1,1.34,.1,[1,.31,.19],a,.9);
        }
      }
      for(let bulb=0;bulb<lampOffsets.length;bulb++){
        const target=state.progress+1e-8>=(bulb+1)/4?1:0;
        const index=i*lampOffsets.length+bulb,current=relayLights[index];
        const alpha=relayLights[index]=current+Math.sign(target-current)*Math.min(lightStep,Math.abs(target-current));
        const lens=[.15+.85*alpha,.073+.38*alpha,.032+.04*alpha];
        mesh.box(relay.x+lampOffsets[bulb],level+1.095,relay.z+.577,.139,.108,.046,lens,0,1.45*alpha,0,0);
      }
      const red=state.online?.43:.77+.15*Math.sin(time*(locked||state.regressing?13:3)+i);
      for(const side of [-1,1])mesh.box(relay.x+side*.24,level+1.455,relay.z+.500,.13,.076,.10,[.62+.36*red,.032,.021],0,red,0,0);
    });
    terrain.gates.forEach((gate,i)=>{
      const state=round.gates[i],side=gate.edge==="west"?-1:1;
      mesh.box(gate.x+side*.72,1.47+state.progress*2.85,gate.z,.34,2.85,3.30,state.open?m.trim:m.dark);
      mesh.box(gate.x+side*.51,2.8,gate.z,.10,.125,.79,round.powered?m.active:m.signal,0,1.10);
    });
    for(const actor of round.players){
      if(film&&(actor.id===0||actor.id===round.execution.victim))continue;
      const p=actor.id===player?.id?player:actor;
      if(player?.id===0&&p.id===0){
        continue;
      }
      const dx=p.x-camera.eye[0],dz=p.z-camera.eye[2];
      const distance=Math.hypot(dx,dz),depth=dx*camera.f[0]+dz*camera.f[2];
      const side=Math.abs(dx*camera.r[0]+dz*camera.r[2]);
      if(p.id!==player?.id&&(distance>60||depth< -2.7||side>Math.max(0,depth)*camera.aspect/camera.s+3.1))continue;
      mesh.detail=distance>24?5:distance>9?7:distance>4?9:11;
      const begin=mesh.length;
      const liftView=player?.id===0&&(player.pickup?.id===p.id||player.blade?.snatch?.id===p.id);
      model(mesh,liftView?{...p,liftView:true}:p,time,round);
      // Mark only the local avatar. Nearby walls and other players remain opaque.
      if(p.id===player?.id&&p.id&&!p.cellDeath&&distance<1.42)
        for(let k=begin+10;k<mesh.length;k+=vertexSize)mesh.buffer[k]=-1;
      if(player&&p.webbed&&distance<23&&["up","down"].includes(p.status))webBadge(mesh,camera,p,ShiftEngine.floorY(terrain,p),time);
    }
    if(film)executionModels(mesh,round,film,time);
    round.palletDrops?.forEach((drop,i)=>{
      if(drop&&round.pallets[i]==="dropping")animatedPallet(mesh,terrain,terrain.pallets[i],drop,round.effectTime??round.time);
    });
    splinters(mesh,round,camera);
    if(player?.id===0&&player.status==="up"){
      if(player.board&&player.killer==="prototype"){
        const b=player.board,co=Math.cos(b.yaw),si=Math.sin(b.yaw),base=ShiftEngine.floorY(terrain,player);
        const point=(x,h,z)=>[player.x+co*x+si*z,base+h,player.z+co*z-si*x];
        const h=.14+.74*b.lift+.28*b.strike,z=.045+.38*b.lift+(b.reach-.18)*b.strike;
        const hip=point(.21,.93,.01),knee=point(.24,.56+.52*b.lift,z*.46+.14),ankle=point(.14,h,z);
        mesh.tube([hip,knee,ankle],[.156,.129,.114],[.235,.219,.20],0,9,11);
        mesh.oval(knee,[.15,.163,.16],b.yaw,[.42,.25,.16],0,9,11);
        mesh.box(...point(.14,h,z+.095),.29,.19,.39,[.24,.19,.14],b.yaw,0,-.32*b.lift,iron);
        mesh.box(...point(.14,h-.073,z+.095),.30,.07,.415,[.105,.107,.099],b.yaw,0,0,rubber);
      }
      const baseY=ShiftEngine.floorY(terrain,player)+ShiftEngine.skillLift(player),pose=attackPose(player,player.poseTime??round.time);
      if(player.killer==="prince")princeModel(mesh,player,time,round,true);
      else if(player.killer==="mother")motherFirstPerson(mesh,player,player.poseTime??round.time,player.yaw,player.board?0:player.cameraPitch??0,baseY);
      else if(player.killer==="prototype")prototypeArms(mesh,player,player.yaw,baseY,pose,true,time);
      else actionRig(mesh,player,player.yaw,baseY,pose,true,time);
    }
    drawRockets(mesh,round);
    if(!film&&round.players[0].blade)looseBlade(mesh,round,player?.id===0?player:null);
    if(terrain.map==="west")rollTumbleweed(mesh,terrain,round.time);
    const h=round.players[0];
    if(h.attackMode){
      const shape=ShiftEngine.attackShape(h.attackMode,h.pulseDistance||undefined),dx=Math.sin(h.attackYaw),dz=Math.cos(h.attackYaw);
      const pulse=h.attackMode.startsWith("pulse"),cyan=h.attackMode==="pulse2"?[.89,.48,1]:[.40,.91,1];
      for(let i=0;i<(pulse?4:2);i++){
        const ahead=shape.reach+.12-i*.18;
        mesh.ring(h.x+dx*ahead,ShiftEngine.floorY(terrain,h)+(pulse?.10+i*.13:1.04+i*.12),h.z+dz*ahead,shape.width+i*.07,pulse?.27:.34,h.attackYaw,pulse?cyan:[1,.79,.51],.8-i*.11);
      }
    }
    for(const hit of round.events){
      const age=round.time-hit.time;
      if(hit.type==="motherImpact"&&age>=0&&age<.72){
        const r=config.mother.radius*Math.min(1,.17+age*3.1);
        webPattern(mesh,hit.x,hit.y,hit.z,r,1.08-age);
      }
      if(hit.type==="skyImpact"&&age>=0&&age<.52){
        const energy=[.69,.55,1],radius=Math.max(.15,Math.min(3.5,age*14));
        mesh.ring(hit.x,hit.y+.12,hit.z,radius,radius,0,energy,.96-age,40);
        mesh.ring(hit.x,hit.y+.19,hit.z,radius*.91,radius*.91,0,[.46,.75,1],.72-age,36);
      }
      if(hit.type!=="hit"||age>.27)continue;
      for(let i=0;i<5;i++){
        const yaw=i*Math.PI*.4,offset=.17+age*1.72;
        mesh.box(hit.x+Math.sin(yaw)*offset,(hit.y??ShiftEngine.surface(terrain,hit.x,hit.z))+1.14+age*(i%3)*1.6,hit.z+Math.cos(yaw)*offset,
          .045,.046,.20,[1,.68,.32],yaw,1.0-age*2.5);
      }
    }
  }
  function rollTumbleweed(mesh,terrain,time){
    const route=terrain.tumbleweed;
    if(!route||!Number.isFinite(route.b))return;
    const length=route.b-route.a,progress=((time*route.speed/length+route.offset)%1+1)%1;
    const bounce=Math.abs(Math.sin(progress*length*6))*.073;
    const x=route.direction>0?route.a+progress*length:route.b-progress*length;
    const radius=.28*Math.min(1,progress/.08,(1-progress)/.09);
    if(radius<.011)return;
    const angle=-(x-route.a)/.29,cs=Math.cos(angle),sn=Math.sin(angle);
    const brown=[.54,.32,.14],straw=[.93,.62,.27];
    for(let twig=0;twig<13;twig++){
      const points=[];
      for(let segment=0;segment<=5;segment++){
        const a=twig*2.39+segment*.77,b=twig*.93+segment*.48;
        const u=Math.cos(a)*Math.sin(b),v=Math.sin(a)*Math.sin(b),w=Math.cos(b);
        points.push([x+(u*cs-v*sn)*radius,.06+bounce+radius+(u*sn+v*cs)*radius,route.z+w*radius]);
      }
      mesh.tube(points,[.009,.013,.012,.010,.008,.003],twig%3?brown:straw);
    }
  }
  // Depth-tested scattering drawn in the existing transparent effects batch.
  const circle=Array.from({length:13},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
  function atmosphere(mesh,round,camera,lamps,time){
    const {eye,r,u,f}=camera,west=round.map==="west",inside=round.map==="house";
    const view=(x,y,z)=>f[0]*(x-eye[0])+f[1]*(y-eye[1])+f[2]*(z-eye[2]);
    function haze(x,y,z,rx,ry,col,intensity,steps=1){
      const center=[x,y,z];
      const at=([a,b])=>[x+a*r[0]*rx+b*u[0]*ry,y+b*u[1]*ry,z+a*r[2]*rx+b*u[2]*ry];
      let prev=at(circle[0]);
      for(let j=steps;j<=12;j+=steps){
        const next=at(circle[j]);
        mesh.vertex(center,col,intensity);mesh.vertex(prev,col,0);mesh.vertex(next,col,0);
        prev=next;
      }
    }
    const knight=round.players[0];
    if(knight.blade&&round.execution==null&&Math.hypot(knight.x-eye[0],knight.z-eye[2])>.44){
      const vx=Math.sin(knight.yaw),vz=Math.cos(knight.yaw),y=ShiftEngine.floorY(round.terrain,knight)+knight.blade.lift+2.084;
      for(let i=0;i<22;i++){
        const t=(i/22+time*.62)%1,drift=.22*Math.sin(5*t+time)*t+(i%2?.07:-.07),f=.525+.49*t;
        haze(knight.x+vx*f+vz*drift,y+.5*t*t-.08*Math.sin(5*t),knight.z+vz*f-vx*drift,.088+.24*t,.081+.18*t,[.65,.66,.72],.24*(1-t),2);
      }
      haze(knight.x+.52*vx-.087*vz,y+.09,knight.z+.52*vz+.087*vx,.21,.08,[1,.63,.055],.83);
    }
    if(knight.blade&&round.execution){
      const ex=round.execution,age=(round.presentationTime??round.time)-ex.at;
      const shine=smoothStep(age,3.91,4.78)*(1-smoothStep(age,5.21,6.34));
      if(shine>0){
        const center=ShiftCinematics.executionFrame(round,ex.at+Math.min(age,5.2)).torso;
        for(let i=0;i<34;i++){
          haze(center[0],ex.y+i*.22,center[2],.80-i*.009,.62,[1,.014,.055],shine*.43);
          haze(center[0],ex.y+i*.22,center[2],.16,.41,[1,.18,.23],shine*.48);
        }
      }
    }
    for(const [x,y,z,color,size] of lamps){
      const depth=view(x,y,z);
      if(depth<.32||depth>32||Math.abs(r[0]*(x-eye[0])+r[2]*(z-eye[2]))>depth*camera.aspect/camera.s+size)continue;
      const k=(.89+.065*Math.sin(time*3.1+x*33+z)+.035*Math.sin(time*11.3+z))*
        smoothStep(depth,.32,1.9)*(1-smoothStep(depth,19,32));
      haze(x,y,z,size*.87,size*.92,color,.185*k);
      haze(x,y,z,size*.51,size*.23,color,.28*k);
      if(size>1){
        haze(x,y-size*.66,z,size*.64,size*1.41,color,.071*k);
        haze(x,y-size*1.51,z,size*1.15,size*1.42,color,.052*k);
      }
    }
    for(let i=0;i<round.terrain.relays.length;i++){
      const o=round.terrain.relays[i],level=fixtureHeight(round.terrain,o);
      const depth=view(o.x,level+1.4,o.z);
      if(depth<.55||depth>22||o.z>eye[2])continue;
      const intensity=(.21+.068*Math.sin(time*3+i))*(1-smoothStep(depth,12,22));
      for(const sign of [-1,1])haze(o.x+sign*.24,level+1.455,o.z+.564,.31,.28,[1,.072,.02],intensity);
    }
    // A wrapping volume follows the camera. Points stay in world coordinates during turns.
    const wrap=v=>v-32*Math.floor(v/32+.5);
    const dust=west?[1,.77,.41]:inside?[1,.86,.61]:[.56,.86,1];
    const count=west?96:198;
    for(let i=0;i<count;i++){
      const x=eye[0]+wrap(i*9.237+Math.sin(i*37.4)*12.7+time*(west?.65:.09)-eye[0]);
      const z=eye[2]+wrap(i*12.761+Math.sin(i*19.7)*6.37+time*.061-eye[2]);
      const y=.18+((i*3.9181+time*(.048+.025*Math.cos(i)))%5.8)+.11*Math.sin(time*.64+i);
      const d=view(x,y,z);
      if(d<1.6||d>15.5||Math.abs(r[0]*(x-eye[0])+r[2]*(z-eye[2]))>d*camera.aspect/camera.s)continue;
      const amount=(.40+.25*Math.sin(i+time*.77))*(1-smoothStep(Math.max(Math.abs(x-eye[0]),Math.abs(z-eye[2])),11,15.5))*smoothStep(d,1.6,3.8);
      const radius=.009+(i%6)*.003;
      haze(x,y,z,radius,radius*1.47,dust,amount,3);
    }
  }
  function blowingSand(mesh,round,camera,time){
    // Wind advances through world coordinates so dust keeps moving when the camera turns.
    const wrap=(v,length)=>v-Math.floor(v/length)*length;
    const offset=round.seed%1543;
    for(let i=0;i<320;i++){
      const z=4+wrap(i*6.488+offset*.116+time*.33,config.depth-8);
      const x=3+wrap(i*8.116+offset*.071+time*(2.7+.058*(i%9)),config.width-6);
      if(Math.hypot(x-camera.eye[0],z-camera.eye[2])>30)continue;
      const amount=.32+.68*(.5+.5*Math.sin(i*1.14+time*.84));
      const y=.12+amount*(.18+(i%11)*.097)+.18*Math.sin(time*1.92+i*3.1);
      const span=.032+(i%5)*.021,decay=1-Math.hypot(x-camera.eye[0],z-camera.eye[2])/33;
      const center=[x,Math.max(.052,y),z],color=i%4?[.98,.75,.49]:[.86,.57,.35];
      const at=(u,v)=>center.map((value,axis)=>value+camera.r[axis]*u+camera.u[axis]*v);
      const edge=[at(-span*2.0,-span*.1),at(span*.33,-span*.59),at(span*.89,span*.05),at(-span*.41,span*.50)];
      for(let j=0;j<4;j++){
        mesh.vertex(center,color,.48*amount*decay);
        mesh.vertex(edge[j],color,0);mesh.vertex(edge[(j+1)%4],color,0);
      }
    }
  }
  function drawCut(mesh,o){
    const c=[.41,1,.65],w=o.w,d=o.d,thin=.040;
    if(o.type==="floor"){
      for(const side of [-1,1]){
        mesh.box(o.x,o.y-.16,o.z+side*d/2,w,thin,thin,c,0,1.8);
        mesh.box(o.x+side*w/2,o.y-.16,o.z,thin,thin,d,c,0,1.8);
      }
    }else{
      for(const face of [-1,1]){
        const x=o.x+(o.horizontal?0:face*(w/2+.033)),z=o.z+(o.horizontal?face*(d/2+.033):0);
        for(const side of [-1,1]){
          mesh.box(x+(o.horizontal?side*w/2:0),o.y+o.h/2,z+(o.horizontal?0:side*d/2),thin,o.h,thin,c,0,1.8);
          mesh.box(x,o.y+(side<0?.035:o.h),z,o.horizontal?w:thin,thin,o.horizontal?thin:d,c,0,1.8);
        }
      }
    }
  }
  function relaySparks(mesh,round,camera){
    const terrain=round.terrain,clock=round.time;
    const kicks=new Map();
    for(const event of round.events){
      if(event.type==="damage"&&clock-event.time<.54)kicks.set(event.i,event.time);
    }
    const hot=[1,.94,.71],amber=[1,.43,.09];
    // Match time drives both the burst cadence and the trajectories on every client.
    function sample(seed){
      const bits=Math.imul(seed^(seed>>>16),0x45d9f3b);
      return ((bits^(bits>>>16))>>>0)/4294967296;
    }
    terrain.relays.forEach((relay,i)=>{
      const state=round.relays[i];
      if(!state?.regressing||state.online||Math.hypot(relay.x-camera.eye[0],relay.z-camera.eye[2])>36)return;
      const kick=kicks.get(i),impact=kick!==undefined;
      if(!impact&&state.progress<=0)return;
      const shifted=clock+i*.47,cycle=Math.floor(shifted/1.49);
      const age=impact?clock-kick:shifted-cycle*1.49;
      if(age<0||age>(impact?.54:.39))return;
      const burst=impact?Math.floor(kick*120):cycle;
      const seed=i*31997+burst*4093+17;
      const side=sample(seed+13)>.5?1:-1;
      const y=fixtureHeight(terrain,relay);
      for(let j=0;j<(impact?15:7);j++){
        const key=seed+j*221+5;
        const t=age-sample(key+7)*(impact?.14:.105);
        const life=(impact?.23:.15)+sample(key+11)*.19;
        if(t<0||t>=life)continue;
        const direction=impact&&j%3===0?-side:side,front=j%3===1;
        const origin=[relay.x+direction*(front?.47:.67),y+.92+sample(key+23)*.39,relay.z+(front?.52:-.235)];
        const angle=(sample(key+29)-.5)*1.8;
        const speed=(impact?1.70:1.04)+sample(key+31)*1.85;
        const vx=front?Math.sin(angle)*speed:Math.cos(angle)*speed*direction;
        const vz=front?Math.cos(angle)*speed:Math.sin(angle)*speed;
        const vy=.74+sample(key+37)*2.09;
        const position=s=>[origin[0]+vx*s,origin[1]+vy*s-5.3*s*s,origin[2]+vz*s];
        const head=position(t),tail=position(Math.max(0,t-.039));
        const trail=head.map((value,axis)=>value-tail[axis]);
        const across=t>.004?norm(cross(camera.f,trail)):camera.r;
        const width=(impact?.021:.014)*(1.12-.69*t/life);
        const left=head.map((value,axis)=>value+across[axis]*width);
        const right=head.map((value,axis)=>value-across[axis]*width);
        const alpha=1-t/life;
        mesh.vertex(tail,amber,alpha*.24);
        mesh.vertex(left,amber,alpha*.94);mesh.vertex(right,hot,alpha);
        const core=head.map((value,axis)=>value+camera.u[axis]*width*.78);
        mesh.flat([left,right,core],hot,alpha);
      }
    });
  }
  function groundMarks(mesh,round,eye){
    const terrain=round.terrain;
    for(const actor of round.players){
      if(["out","escaped","carried"].includes(actor.status)||Math.hypot(actor.x-eye[0],actor.z-eye[2])>24)continue;
      const radius=actor.id?.60:.94,dark=[.031,.020,.030];
      const y=ShiftEngine.floorY(terrain,actor)+.043;
      const center=[actor.x,y,actor.z];
      const west=terrain.map==="west",span=(actor.status==="down"?.26:actor.id?.85:1.26)*(west?1.7:terrain.house?.33:1);
      const dx=terrain.house?-.55:.70,dz=terrain.house?.84:-.714;
      for(let j=1;j<=4;j++){
        const t=j/4,r=radius*(.54+.15*t),xx=center[0]+span*t*dx,zz=center[2]+span*t*dz;
        const arc=n=>[xx+r*Math.sin(n*Math.PI/6),y,zz+r*Math.cos(n*Math.PI/6)];
        for(let n=0;n<12;n++){
          mesh.vertex([xx,y,zz],dark,.28-.11*t);
          mesh.vertex(arc(n),dark,0);mesh.vertex(arc(n+1),dark,0);
        }
      }
      const at=index=>[actor.x+Math.sin(index*Math.PI/9)*radius,y,actor.z+Math.cos(index*Math.PI/9)*radius*.78];
      for(let index=0;index<18;index++){
        mesh.vertex(center,dark,.58);mesh.vertex(at(index),dark,0);mesh.vertex(at(index+1),dark,0);
      }
    }
    for(const [x,z,a,b,y,born] of round.webThreads??[]){
      if((x-eye[0])**2+(z-eye[2])**2>28*28)continue;
      const length=Math.hypot(a-x,b-z)||1,col=[.76,.81,.69];
      const opacity=.73*Math.max(0,Math.min(1,(20-(round.time-born))/5));
      for(const side of [-1,1]){
        const dx=(b-z)/length,dz=(x-a)/length;
        const line=(u,v)=>[x+(a-x)*u+dx*v,y+.055,z+(b-z)*u+dz*v];
        const from=side*.044,end=side*.021;
        mesh.flat([line(0,from),line(0,from+.016),line(1,end),line(1,end),line(0,from+.016),line(1,end+.016)],col,opacity);
      }
    }
    for(const [x,z,yaw,born,kind,elevation] of round.trails){
      if((x-eye[0])**2+(z-eye[2])**2>32*32)continue;
      const life=kind?config.footprintLife:config.bloodLife;
      const opacity=Math.max(0,1-(round.time-born)/life)*(kind?.82:.94);
      const sx=Math.cos(yaw),sz=Math.sin(yaw);
      let y=.047;
      if(terrain.gates.some(g=>Math.abs(x-(g.x+(g.edge==="west"?-.4:.4)))<1.9&&Math.abs(z-g.z)<2.2))y=.226;
      else if(terrain.relays.some(g=>Math.abs(x-g.x)<.925&&Math.abs(z-g.z)<.80))y=.126;
      else if(terrain.posts.some(g=>Math.abs(x-g.x)<.85&&Math.abs(z-g.z)<.85))y=.226;
      y+=elevation??ShiftEngine.surface(terrain,x,z);
      const fill=kind?[.088,.074,.059]:[.36,.026,.023],mark=kind?21:22;
      function patch(cx,cz,rx,rz,ripple){
        const point=n=>{
          const angle=n*Math.PI/6,scale=1+ripple*Math.sin(3*angle+yaw)*Math.cos(2*angle);
          const lx=cx+Math.cos(angle)*rx*scale,lz=cz+Math.sin(angle)*rz*scale;
          return [[x+lx*sx+lz*sz,y,z-lx*sz+lz*sx],.5+.5*Math.cos(angle),.5+.5*Math.sin(angle)];
        };
        const center=[x+cx*sx+cz*sz,y,z-cx*sz+cz*sx];
        for(let n=0;n<12;n++){
          mesh.vertex(center,fill,opacity,0,0,0,0,mark,.5,.5);
          for(const [p,u,v] of [point(n),point(n+1)])mesh.vertex(p,fill,opacity*.72,0,0,0,0,mark,u,v);
        }
      }
      if(kind){
        const side=kind===1?-1:1;
        patch(side*.014,.067,.10,.135,0);patch(-side*.006,-.119,.077,.063,0);
      }else{
        patch(0,0,.226,.173,.24);patch(.16,.103,.071,.058,.15);patch(-.235,.108,.041,.032,.15);
      }
    }
  }
  function make(canvas){
    const gl=canvas.getContext("webgl",{antialias:true,alpha:true,premultipliedAlpha:false})||canvas.getContext("experimental-webgl");
    if(!gl)throw new Error("Для трёхмерной карты включите WebGL в настройках браузера.");
    const program=gl.createProgram();
    const derivatives=gl.getExtension("OES_standard_derivatives");
    const prefix=derivatives?"#extension GL_OES_standard_derivatives : enable\n#define SHIFT_DERIVATIVES\n":"";
    gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,materials.vertex));
    gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,prefix+materials.fragment));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
    const attrs=["aPos","aColor","aGlow","aFace","aMaterial","aTex"].map(name=>gl.getAttribLocation(program,name));
    attrs.forEach(a=>gl.enableVertexAttribArray(a));
    const uniform=Object.fromEntries(["uView","uProj","uEye","uTime","uEnvironment","uDeckHeight","uWorldSize","uExposure","uOpening","uWrath","uStain","uStainRange","uRays","uMaterials","uLighting","uAtlasReady","uMarkPass","uAura","uLightCount","uTorch[0]","uAxis[0]"].map(name=>[name,gl.getUniformLocation(program,name)]));
    let version=0,lastPortrait=null;
    function texture(unit,uniformName,pixel){
      const result=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,result);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(pixel));
      gl.uniform1i(uniform[uniformName],unit);gl.activeTexture(gl.TEXTURE0);
      return result;
    }
    const atlas=texture(1,"uMaterials",[132,132,132,255]);
    const lighting=texture(2,"uLighting",[255,255,0,255]);
    gl.uniform2f(uniform.uWorldSize,config.width,config.depth);gl.uniform1f(uniform.uStainRange,config.stainRange);
    materials.loadAtlas().then(image=>{
      if(!image||gl.isContextLost())return;
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,atlas);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      const filter=gl.getExtension("EXT_texture_filter_anisotropic");
      if(filter)gl.texParameterf(gl.TEXTURE_2D,filter.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(filter.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.activeTexture(gl.TEXTURE0);gl.uniform1f(uniform.uAtlasReady,1);version++;
      if(lastPortrait)portrait(...lastPortrait);
    });
    const skyProgram=gl.createProgram();
    gl.attachShader(skyProgram,shader(gl,gl.VERTEX_SHADER,materials.skyVertex));
    gl.attachShader(skyProgram,shader(gl,gl.FRAGMENT_SHADER,materials.skyFragment));
    gl.bindAttribLocation(skyProgram,0,"aSky");gl.linkProgram(skyProgram);
    if(!gl.getProgramParameter(skyProgram,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(skyProgram));
    const skyUniform=Object.fromEntries(["uSkyAxes","uSkyFov","uSkyMap","uSkyTime","uSkyDisplay"].map(name=>[name,gl.getUniformLocation(skyProgram,name)]));
    const skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    // Resolve the multisampled scene once. No geometry redraw or depth extension required.
    const finish=gl.createProgram(),frameColor=gl.createTexture();
    gl.attachShader(finish,shader(gl,gl.VERTEX_SHADER,materials.skyVertex));
    gl.attachShader(finish,shader(gl,gl.FRAGMENT_SHADER,materials.finishFragment));
    gl.bindAttribLocation(finish,0,"aSky");gl.linkProgram(finish);
    if(!gl.getProgramParameter(finish,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(finish));
    const pixel=gl.getUniformLocation(finish,"uPixel"),ink=gl.getUniformLocation(finish,"uInk");
    gl.useProgram(finish);gl.uniform1i(gl.getUniformLocation(finish,"uFrame"),3);gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,frameColor);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    const eclipse=gl.getUniformLocation(finish,"uEclipse");
    let frameW=0,frameH=0,inkLevel=1;
    function finishScene(w,h,portrait=false,shadow=0){
      if(inkLevel<=0&&shadow<=0)return;
      gl.activeTexture(gl.TEXTURE3);
      if(frameW!==w||frameH!==h){
        frameW=w;frameH=h;
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
      gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(finish);gl.disable(gl.DEPTH_TEST);
      const width=portrait?Math.max(.66,Math.min(1.7,h/425)):Math.min(2.4,Math.max(1.15,h/520));
      gl.uniform1f(eclipse,shadow);gl.uniform1f(ink,inkLevel);gl.uniform2f(pixel,width/w,width/h);
      gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.enable(gl.DEPTH_TEST);gl.useProgram(program);
    }
    const skyAxes=new Float32Array(9);
    function drawSky(view,picture,time,map){
      gl.useProgram(skyProgram);gl.depthMask(false);gl.depthFunc(gl.LEQUAL);
      skyAxes.set(view.r,0);skyAxes.set(view.u,3);skyAxes.set(view.f,6);
      gl.uniformMatrix3fv(skyUniform.uSkyAxes,false,skyAxes);
      gl.uniform2f(skyUniform.uSkyFov,view.aspect/view.s,1/view.s);
      gl.uniform1f(skyUniform.uSkyMap,map);gl.uniform1f(skyUniform.uSkyTime,time%1200);
      gl.uniform2f(skyUniform.uSkyDisplay,picture?.brightness??1,picture?.gamma??1);
      gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.depthFunc(gl.LESS);gl.depthMask(true);gl.useProgram(program);
    }
    const staticBuffer=gl.createBuffer(),dynamicBuffer=gl.createBuffer(),markBuffer=gl.createBuffer(),barrierBuffer=gl.createBuffer();
    const sceneMesh=new Mesh(),markMesh=new Mesh(),portraitMesh=new Mesh();
    let lightTerrain=null,relayLights,lastLightFrame=0;
    let renderedWalls=null,mapCount=0,lastDeck="";
    let mapGrid,barrierGrid,practicalLights=[];
    let barrierKey="",barrierTerrain=null,barrierCount=0;
    function loadBarriers(round){
      const key=round.pallets.join("/")+"|"+round.windowLocks.map((_,i)=>ShiftEngine.windowLockUntil(round,i)>round.time?1:0).join("");
      if(key===barrierKey&&round.terrain===barrierTerrain)return;
      const mesh=new Mesh();barrierGrid=mesh.grid=new CameraGrid();barriers(mesh,round);
      gl.bindBuffer(gl.ARRAY_BUFFER,barrierBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.values,gl.STATIC_DRAW);
      barrierKey=key;barrierTerrain=round.terrain;barrierCount=mesh.length;
    }
    function loadTerrain(round){
      const terrain=round.terrain,geometry=ShiftEngine.wallFragments(round).draw;
      const deck=round.floorHoles?.map(o=>o.x+":"+o.z).join("|")??"";
      if(geometry===renderedWalls&&deck===lastDeck)return;
      const map=new Mesh();map.lights=[];
      mapGrid=map.grid=new CameraGrid();
      floor(map,terrain,geometry,round);practicalLights=map.lights;
      gl.bindBuffer(gl.ARRAY_BUFFER,staticBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,map.values,gl.STATIC_DRAW);
      mapCount=map.length;renderedWalls=geometry;lastDeck=deck;
      const field=materials.contactField(terrain,geometry,config.width,config.depth);
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,lighting);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,field.size,field.size,0,gl.RGBA,gl.UNSIGNED_BYTE,field.bytes);
      gl.activeTexture(gl.TEXTURE0);
    }
    const samples=64,ranges=new Uint8Array(samples);
    const rays=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,rays);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,samples,1,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,ranges);
    gl.uniform1i(uniform.uRays,0);
    function stain(round,h,visible){
      const yaw=h.cameraYaw??h.yaw;
      gl.uniform4f(uniform.uStain,h.x,h.z,yaw,visible?1+ShiftEngine.floorY(round.terrain,h):0);
      if(!visible)return;
      const radius=config.stainRange;
      const nearby=ShiftEngine.obstacles(round,h.level).filter(b=>Math.abs(h.x-b.x)<=b.w/2+radius&&Math.abs(h.z-b.z)<=b.d/2+radius);
      for(let i=0;i<samples;i++){
        const a=yaw+((i+.5)/samples-.5)*1.28,dx=Math.sin(a),dz=Math.cos(a);
        let limit=radius;
        for(const b of nearby){
          const interval=(pos,dir,mid,size)=>Math.abs(dir)<.00001
            ?(Math.abs(pos-mid)<=size/2?[-Infinity,Infinity]:[Infinity,-Infinity])
            :[(mid-size/2-pos)/dir,(mid+size/2-pos)/dir].sort((a,b)=>a-b);
          const ix=interval(h.x,dx,b.x,b.w),iz=interval(h.z,dz,b.z,b.d);
          const t=Math.max(0,ix[0],iz[0]);
          if(t<=Math.min(ix[1],iz[1]))limit=Math.min(limit,t);
        }
        ranges[i]=Math.round(limit*255/radius);
      }
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,samples,1,gl.LUMINANCE,gl.UNSIGNED_BYTE,ranges);
    }
    let camera=null;
    function draw(buffer,count){
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      const stride=vertexSize*Float32Array.BYTES_PER_ELEMENT;
      gl.vertexAttribPointer(attrs[0],3,gl.FLOAT,false,stride,0);
      gl.vertexAttribPointer(attrs[1],3,gl.FLOAT,false,stride,12);
      gl.vertexAttribPointer(attrs[2],1,gl.FLOAT,false,stride,24);
      gl.vertexAttribPointer(attrs[3],4,gl.FLOAT,false,stride,28);
      gl.vertexAttribPointer(attrs[4],1,gl.FLOAT,false,stride,44);
      gl.vertexAttribPointer(attrs[5],2,gl.FLOAT,false,stride,48);
      gl.drawArrays(gl.TRIANGLES,0,count/vertexSize);
    }
    function setDisplay(picture,sky,shadow=0){
      const brightness=picture?.brightness??1,gamma=picture?.gamma??1;
      inkLevel=picture?.ink??1;
      gl.uniform4f(uniform.uExposure,brightness,gamma,picture?.grade??1,Math.max(inkLevel,shadow));
      gl.clearColor(...sky.map(value=>Math.min(1,(value*brightness)**(1/gamma))),1);
    }
    let orbit=null,flashTarget=null;
    const torches=new Float32Array(16),axes=new Float32Array(12);
    function sceneBeams(round,player,film){
      const beams=[];
      if(!film)for(const actor of round.players.slice(1)){
        const p=actor.id===player?.id?player:actor;
        if(p.item?.mode!=="flashlight"||p.status!=="up")continue;
        const beam=ShiftEngine.flashlightBeam(round,p),{start,dx,dy,dz,length}=beam;
        if(length<.025)continue;
        torches.set([start.x,start.y,start.z,length],beams.length*4);
        axes.set([dx,dy,dz],beams.length*3);
        beams.push({...beam,id:p.id});
      }
      gl.uniform1i(uniform.uLightCount,beams.length);
      if(beams.length){
        gl.uniform4fv(uniform["uTorch[0]"],torches);gl.uniform3fv(uniform["uAxis[0]"],axes);
      }
      return beams;
    }
    function render(round,player,look,time,viewerId=null,showShapes=false,picture,scale=1){
      lastPortrait=null;flashTarget=null;
      loadTerrain(round);loadBarriers(round);
      const device=Math.min(1.24,window.devicePixelRatio||1)*scale;
      const w=Math.max(1,Math.floor(canvas.clientWidth*device)),h=Math.max(1,Math.floor(canvas.clientHeight*device));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      const opening=round.time<0&&player?openingShot(round,player.id,look,[mapGrid,barrierGrid],w/h):null;
      if(opening){round=opening.round;time=round.time;player=null;viewerId=null;showShapes=false;}
      const film=ShiftCinematics.executionFrame(round,round.presentationTime??round.time);
      if(film){player=null;viewerId=null;showShapes=false;}
      else{
        const h=player?.id===0?player:round.players[0],board=boardPose(round,h);
        if(board){
          const actor={...h,board,yaw:board.yaw};
          round={...round,players:[actor,...round.players.slice(1)]};
          if(player?.id===0){
            player=actor;
            const aim=-Math.atan2((player.mother?config.mother.eye:1.77)-.36,board.reach+.23);
            look={yaw:board.yaw,pitch:look.pitch+(aim-look.pitch)*board.turn+.082*board.wind-.031*board.thud};
          }
        }
      }
      const aimingMother=viewerId===0&&player?.mother&&player.motherAim&&!player.mother.flight&&
        player.carry===null&&player.mother.readyAt<=round.time;
      const motherPoint=aimingMother?ShiftEngine.motherTarget(round,player,look.yaw,look.pitch):null;
      let eye,target,motherAimCamera=look;
      if(opening){({eye,target}=opening);}
      else if(film){({eye,target}=film.camera);}
      else if(round.deathView&&player){
        const base=ShiftEngine.floorY(round.terrain,player),u=smoothStep(round.deathView.age,0,2.4);
        const origin={x:player.x,y:base+1.34,z:player.z-.81};
        const end={x:player.x+.22,y:origin.y+.10,z:player.z-2.55+.58*u};
        const free=ShiftEngine.cameraClearance(round,origin,end,.12);
        eye=[origin.x+.22*free,origin.y+.10*free,origin.z+(end.z-origin.z)*free];
        target=[player.x,base+1.32-.09*u,player.z+.22];
      }
      else if(player){
        const baseY=ShiftEngine.floorY(round.terrain,player)+ShiftEngine.skillLift(player);
        let yaw=look.yaw,pitch=look.pitch;
        if(!player.id&&player.blade){
          const t=player.poseTime??round.time,lift=shoulderLift(player,round,true),rage=wrathPose(player,t);
          if(lift){
            const down=player.blade.snatch.down;
            pitch-=(down?.68:.22)*smoothStep(lift.age,0,.22)*(1-smoothStep(lift.age,.38,1.02));
            pitch+=.087*smoothStep(lift.age,.64,1.04)*(1-smoothStep(lift.age,1.3,1.94));
          }
          if(ShiftEngine.bladeLocked(player)){
            yaw=player.blade.snatch?.yaw??Math.atan2(player.blade.axis.dx,player.blade.axis.dz);
            player={...player,yaw};
          }
          pitch-=.39*rage.dip;
          if(rage.dip&&rage.age>0)pitch+=.064*Math.sin(rage.age*57)*Math.exp(-rage.age*10);
          player={...player,cameraPitch:pitch};
        }
        if(!player.id&&player.pickup){
          const t=player.amount,lock=smoothStep(t,0,.17)*(1-smoothStep(t,.78,1));
          const delta=player.pickup.yaw-yaw;
          yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*lock;
          pitch+=((-Math.atan2(player.mother?.6:1.19,Math.max(.63,ShiftEngine.dist(player,round.players[player.pickup.id]))))*(1-smoothStep(t,.32,.80))-.09-pitch)*lock;
          player={...player,yaw,cameraYaw:yaw,cameraPitch:pitch};
        }
        const dx=Math.sin(yaw),dz=Math.cos(yaw);
        const incline=player.id===0?Math.tan(pitch):Math.sin(pitch);
        if(player.id===0){
          const motion=exertion(player),pose=attackPose(player,player.poseTime??round.time),rear=motherRearing(player),height=baseY-.122*motion.duck-.073*motion.stagger-.046*motion.kick+(player.mother?config.mother.eye+rear*.37:1.77)+(player.vault?.dash?Math.sin(player.vault.time/player.vault.duration*Math.PI)*.61:0)-pose.amount*(pose.type.startsWith("pulse")?.11:.045);
          eye=[player.x,height,player.z];
          if(player.mother){
            let azimuth=yaw,angle=pitch;
            if(motherPoint?.mode==="climb"){
              const x=motherPoint.hitX-player.x,z=motherPoint.hitZ-player.z;
              const targetYaw=Math.atan2(x,z),targetPitch=Math.atan2(motherPoint.hitY-height,Math.hypot(x,z));
              const difference=targetYaw-yaw;
              azimuth+=Math.atan2(Math.sin(difference),Math.cos(difference))*rear*.85;
              angle+=(targetPitch-pitch)*rear*.93;
            }
            const length=Math.cos(angle)*8;
            target=[player.x+Math.sin(azimuth)*length,height+Math.sin(angle)*8,player.z+Math.cos(azimuth)*length];
            motherAimCamera={yaw:azimuth,pitch:angle};
          }else target=[player.x+dx*8,height+incline*8-pose.amount*.16,player.z+dz*8];
        }else{
          let falling;
          if(round.pallets.includes("dropping")){
            const temp=new Mesh();temp.grid=falling=new CameraGrid();
            round.palletDrops.forEach((drop,i)=>{
              if(drop&&round.pallets[i]==="dropping")animatedPallet(temp,round.terrain,round.terrain.pallets[i],drop,round.effectTime??round.time);
            });
          }
          orbit=followCamera(round,player,yaw,pitch,time,orbit,[mapGrid,barrierGrid,falling],w/h);
          eye=orbit.eye;target=orbit.target;
        }
      }else{
        const drift=Math.sin(time*.13)*2.1;
        eye=[12+drift,15.2,6];target=[39,1.45,42];
      }
      if(!player?.id)orbit=null;
      camera=getCamera(eye,target,w/h);
      gl.viewport(0,0,w,h);
      const wave=round.rifts?.at(-1);
      const shadow=wave&&player&&!round.result?Math.max(Math.min(1,(wave.end-wave.length)/14)*.72,
        Math.max(0,1-(round.time-wave.at)/2)):0;
      setDisplay(picture,round.terrain.map==="west"?[.263,.172,.137]:round.terrain.house?[.123,.157,.147]:[.106,.151,.170],shadow);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(uniform.uView,false,camera.view);
      gl.uniformMatrix4fv(uniform.uProj,false,camera.proj);
      gl.uniform3fv(uniform.uEye,eye);gl.uniform1f(uniform.uTime,time);
      const environment=round.terrain.map==="west"?1:round.terrain.house?2:0;
      gl.uniform1f(uniform.uEnvironment,environment);
      gl.uniform1f(uniform.uDeckHeight,round.terrain.house?.lift??round.terrain.saloon?.lift??0);
      const prince=round.players[0];
      const power=wrathPose(prince,prince.poseTime??round.time);
      gl.uniform4f(uniform.uWrath,prince.x,ShiftEngine.floorY(round.terrain,prince)+ShiftEngine.skillLift(prince)+1.35,
        prince.z,film?0:power.glow*(1+.49*power.dip));
      stain(round,round.players[0],viewerId>0&&player?.id>0&&!ShiftEngine.innerFearActive(round,round.players[viewerId])&&ShiftEngine.dist(player,round.players[0])<50);
      const beams=sceneBeams(round,player,film);
      if(opening){
        const dx=target[0]-eye[0],dz=target[2]-eye[2],d=Math.hypot(dx,dz)||.001;
        gl.uniform3f(uniform.uOpening,dx/d,dz/d,(d-.33)*opening.cut);
      }
      draw(staticBuffer,mapCount);
      if(barrierCount)draw(barrierBuffer,barrierCount);
      if(opening)gl.uniform3f(uniform.uOpening,0,0,0);
      if(lightTerrain!==round.terrain){lightTerrain=round.terrain;relayLights=new Float32Array(round.relays.length*4);lastLightFrame=time;}
      const lightStep=Math.min(.09,Math.max(0,time-lastLightFrame))*2.4;lastLightFrame=time;
      const state=sceneMesh;state.reset();state.chest=null;
      state.watchChest=!film&&viewerId>0&&player?.id===viewerId?viewerId:null;
      dynamic(state,round,player?.mother?{...player,yaw:motherAimCamera.yaw,cameraPitch:motherAimCamera.pitch}:player,time,camera,relayLights,lightStep,film);
      if(showShapes){for(const p of round.players.slice(1))if(p.status==="up")state.ring(p.x,.056,p.z,config.bodyRadius,config.bodyRadius,0,[.45,.97,.60],.80);}
      if(showShapes){
        const hunter=round.players[0];
        if(hunter.attackMode)state.attackOutline(hunter,ShiftEngine.attackShape(hunter.attackMode,hunter.pulseDistance||undefined));
      }
      const targeting=viewerId===0&&player?.killer==="prototype"&&player.chargeMode==="breach"&&player.breachAmmo>0;
      const predictions=targeting?ShiftEngine.breachPreviews(round,player,look.yaw,look.pitch):[];
      const prediction=predictions[Math.floor(predictions.length/2)]??predictions.find(Boolean);
      for(const forecast of predictions){
        if(forecast?.cut)drawCut(state,forecast.cut);
        if(forecast?.next)drawCut(state,forecast.next);
      }
      for(const area of round.webAreas??[]){
        if(Math.hypot(area.x-eye[0],area.z-eye[2])>30)continue;
        const fade=Math.max(0,Math.min(1,(area.until-round.time)/2));
        state.ring(area.x,area.y+.065,area.z,config.mother.radius,config.mother.radius,0,[.61,.68,.46],.62*fade,35);
        if(fade>.08)webPattern(state,area.x,area.y,area.z,config.mother.radius*.91,.38+.39*fade);
      }
      const enemy=viewerId>0&&player?.id===viewerId?round.players[0].mother:null;
      const incoming=enemy?.flight?.end??enemy?.telegraph;
      const danger=incoming?.mode==="drop"?incoming:null;
      if(danger){
        const radius=config.mother.radius;
        state.ring(danger.x,danger.y+.085,danger.z,radius,radius,0,[1,.355,.11],1.29,44);
        state.ring(danger.x,danger.y+.094,danger.z,.34,.34,0,[1,.77,.42],1.10,16);
        webPattern(state,danger.x,danger.y,danger.z,radius*.98,.68);
      }
      if(motherPoint?.mode==="drop"){
        const radius=config.mother.radius;
        state.ring(motherPoint.x,motherPoint.y+.11,motherPoint.z,radius,radius,0,[.72,.87,.49],1.22,38);
        webPattern(state,motherPoint.x,motherPoint.y,motherPoint.z,radius*.98,.72);
      }else if(motherPoint){
        const {hitX,hitY,hitZ,nx,nz}=motherPoint;
        for(const flip of [-1,1]){
          state.box(hitX+nx*.036+nz*flip*.19,hitY,hitZ+nz*.036-nx*flip*.19,nx?.025:.043,.43,nz?.025:.043,[.72,.87,.49],0,1.13);
          state.box(hitX+nx*.036,hitY+flip*.21,hitZ+nz*.036,nx?.025:.41,.041,nz?.025:.41,[.72,.87,.49],0,1.13);
        }
      }
      if(viewerId===0&&player?.perk.aiming){
        const point=ShiftEngine.skillLanding(round,player,look.yaw),y=ShiftEngine.floorY(round.terrain,player);
        state.ring(point.x,y+.12,point.z,3.5,3.5,0,[.74,.61,1],1.2,46);
        state.ring(point.x,y+.15,point.z,.35,.35,0,[.77,.68,1],1.2);
        for(let i=1;i<=5;i++){
          const t=i/6;state.box(player.x+(point.x-player.x)*t,y+.105,player.z+(point.z-player.z)*t,.065,.028,.22,[.70,.57,1],look.yaw,1);
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer);gl.bufferData(gl.ARRAY_BUFFER,state.values,gl.DYNAMIC_DRAW);
      draw(dynamicBuffer,state.length);
      drawSky(camera,picture,time,environment);
      finishScene(w,h,false,shadow);
      if(round.trails.length||round.players.length){
        const marks=markMesh;marks.reset();groundMarks(marks,round,eye);
        relaySparks(marks,round,camera);
        atmosphere(marks,round,camera,practicalLights,time);
        if(prince.board&&prince.blade)phantomStrike(marks,round,camera);
        if(["pull","back"].includes(round.players[0].blade?.mode))wraithHands(marks,round,camera);
        if(power.glow>0&&!film)wrathLight(marks,round,prince,camera,power,time);
        if(round.rifts?.length||round.scars?.length)riftMarks(marks,round,camera);
        if(round.terrain.map==="west")blowingSand(marks,round,camera,time);
        const help=player?.id===viewerId&&ShiftEngine.combatAidTarget(round,player);
        if(help)aidGroundLine(marks,round,player,help,time);
        for(const beam of beams){
          if(beam.id===viewerId)flashTarget=beam.end;
          const {start,dx,dy,dz,length}=beam;
          const c=[1,.94,.71],side=cross([dx,dy,dz],camera.eye.map((v,i)=>v-[start.x,start.y,start.z][i]));
          const ortho=Math.hypot(...side)<.0001?camera.r:norm(side);
          const at=(d,k)=>[start.x+dx*d,start.y+dy*d,start.z+dz*d].map((v,i)=>v+ortho[i]*k*(.043+.052*d));
          // Feathered light shaft. The lit spot itself is projected by the shader.
          for(const sign of [-1,1])for(let i=0;i<6;i++){
            const a=length*i/6,b=length*(i+1)/6;
            for(const [d,k] of [[a,0],[a,sign],[b,0],[b,0],[a,sign],[b,sign]])
              marks.vertex(at(d,k),c,k?0:.48-.21*d/12);
          }
        }
        gl.uniform1f(uniform.uMarkPass,1);gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);gl.depthMask(false);
        gl.bindBuffer(gl.ARRAY_BUFFER,markBuffer);
        gl.bufferData(gl.ARRAY_BUFFER,marks.values,gl.DYNAMIC_DRAW);
        if(marks.length)draw(markBuffer,marks.length);
        if(viewerId===0&&player?.blade?.aim>0&&!film&&player.blindUntil<=round.time){
          marks.reset();princeGuide(marks,round,player,camera,time);
          gl.disable(gl.DEPTH_TEST);
          gl.bufferData(gl.ARRAY_BUFFER,marks.values,gl.DYNAMIC_DRAW);
          draw(markBuffer,marks.length);gl.enable(gl.DEPTH_TEST);
        }
        gl.depthMask(true);gl.disable(gl.BLEND);gl.uniform1f(uniform.uMarkPass,0);
      }
      if(viewerId===0&&player?.id===0&&!film){
        const m=markMesh,terrain=round.terrain,exits=round.powered;
        const frames=exits?terrain.gates:terrain.relays;
        m.reset();
        const blockers=ShiftEngine.visibilityVolumes(round),view={x:eye[0],y:eye[1],z:eye[2]};
        for(const [i,o] of frames.entries()){
          const center={x:o.x,y:fixtureHeight(terrain,o)+(exits?1.57:.8),z:o.z};
          if(!ShiftEngine.auraOccluded(round,view,center,blockers))continue;
          const y=fixtureHeight(terrain,o),color=[1,1,1];
          if(exits){
            for(const d of [-1,1])m.box(o.x,y+1.52,o.z+d*1.82,.38,3.04,.28,color);
            m.box(o.x,y+2.99,o.z,.38,.28,3.92,color);
            m.box(o.x,y+1.18,o.z+1.5,.4,.5,.4,color);
          }else{
            m.box(o.x,y+.69,o.z,1.47,1.38,1.12,color);
            m.box(o.x,y+1.51,o.z,.83,.31,.52,color);
            for(const d of [-1,1])m.box(o.x+d*.78,y+.74,o.z,.13,.95,.53,color);
          }
        }
        // Silhouette through obstacles, marker above the actual machine in clear view.
        gl.uniform1f(uniform.uAura,exits?6:5);
        gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA,gl.ZERO,gl.ONE);
        gl.blendColor(0,0,0,.46);gl.depthMask(false);gl.depthFunc(gl.GREATER);
        gl.bindBuffer(gl.ARRAY_BUFFER,markBuffer);gl.bufferData(gl.ARRAY_BUFFER,m.values,gl.DYNAMIC_DRAW);
        draw(markBuffer,m.length);
        gl.depthFunc(gl.LESS);gl.disable(gl.DEPTH_TEST);m.reset();
        for(const [i,o] of frames.entries()){
          const d=Math.hypot(o.x-eye[0],o.z-eye[2]);
          const size=Math.max(.105,Math.min(.62,d*.009)),y=fixtureHeight(terrain,o)+(exits?3.46:2.08)+size;
          const point=(x,h)=>[o.x+camera.r[0]*size*x,y+size*h,o.z+camera.r[2]*size*x];
          const ring=[point(0,1),point(1,0),point(0,-1),point(-1,0),point(0,1)];
          m.tube(ring,ring.map(()=>size*.18),[1,1,1],0,6);
          if(exits||round.relays[i].online)m.oval(point(0,0),[size*.41,size*.41,size*.41],0,[1,1,1],0,6);
        }
        gl.blendColor(0,0,0,.87);gl.bufferData(gl.ARRAY_BUFFER,m.values,gl.DYNAMIC_DRAW);draw(markBuffer,m.length);
        gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.uniform1f(uniform.uAura,0);
      }
      if(viewerId===0&&player?.id===0&&!film&&(player.carry!=null||player.pickup)){
        const m=markMesh,terrain=round.terrain;
        m.reset();
        for(const post of terrain.posts){
          const {x,z}=post,y=fixtureHeight(terrain,post),white=[1,1,1];
          if(Math.hypot(player.x-x,player.z-z,ShiftEngine.floorY(terrain,player)-y)>20)continue;
          for(const d of [-1,1]){
            m.box(x+d*.69,y+1.23,z,.19,2.24,1.31,white);
            m.box(x,y+1.20+1.12*d,z,1.66,.19,1.53,white);
          }
          for(let i=-2;i<=2;i++)m.box(x+.21*i,y+1.19,z+.55,.045,2.1,.07,white);
        }
        if(m.length){
          gl.uniform1f(uniform.uAura,3);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);
          gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA,gl.ZERO,gl.ONE);
          gl.blendColor(0,0,0,.68);gl.bindBuffer(gl.ARRAY_BUFFER,markBuffer);
          gl.bufferData(gl.ARRAY_BUFFER,m.values,gl.DYNAMIC_DRAW);draw(markBuffer,m.length);
          gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.uniform1f(uniform.uAura,0);
        }
      }
      if(player?.id===viewerId){
        const E=ShiftEngine,aid=viewerId>0&&E.has(player,"aid"),vigilance=viewerId>0&&E.has(player,"vigilance");
        const trapped=viewerId===0&&player.upgrade==="inMyWeb"&&(round.webAreas??[]).length>0;
        const help=viewerId>0&&E.combatAidTarget(round,player);
        const streak=viewerId===0&&(player.perk.streakUntil??0)>round.time;
        const cursed=viewerId===0&&!!player.blade;
        if(aid||vigilance||trapped||help||streak||cursed){
          const auras=markMesh,terrain=round.terrain,walls=E.visibilityVolumes(round);
          const view={x:eye[0],y:eye[1],z:eye[2]},floor=E.floorY(terrain,player);
          const hidden=(p,y,range,ignore=null)=>{
            if(Math.hypot(E.dist(player,p),y-floor)>range)return false;
            if(dot([p.x-view.x,y-view.y,p.z-view.z],camera.f)<=.12)return false;
            const primary={x:p.x,y,z:p.z};
            return E.auraOccluded(round,view,primary,walls,ignore)&&
              E.auraOccluded(round,view,{...primary,y:y+.38},walls,ignore);
          };
          const flush=kind=>{
            if(!auras.length)return;
            gl.uniform1f(uniform.uAura,kind);gl.disable(gl.DEPTH_TEST);
            gl.bindBuffer(gl.ARRAY_BUFFER,markBuffer);gl.bufferData(gl.ARRAY_BUFFER,auras.values,gl.DYNAMIC_DRAW);
            draw(markBuffer,auras.length);gl.enable(gl.DEPTH_TEST);gl.uniform1f(uniform.uAura,0);
          };
          if(aid){
            auras.reset();auras.detail=6;
            for(const ally of round.players.slice(1)){
              if(ally.id===player.id||["out","escaped"].includes(ally.status))continue;
              const height=E.floorY(terrain,ally)+(ally.status==="down"?.26:1.04);
              if(hidden(ally,height,30))model(auras,ally,time,round);
            }
            flush(1);
          }
          if(trapped||streak||cursed){
            auras.reset();auras.detail=6;
            for(const survivor of round.players.slice(1)){
              if(["out","escaped"].includes(survivor.status))continue;
              const caught=trapped&&["up","down"].includes(survivor.status)&&E.webZoneAt(round,survivor);
              if(cursed&&(E.boundVictim(round,survivor)||E.inRift(round,survivor))){model(auras,survivor,time,round);continue;}
              if(!caught&&!streak)continue;
              const height=E.floorY(terrain,survivor)+(survivor.status==="down"?.26:1.04);
              if(hidden(survivor,height,caught?65:40))model(auras,survivor,time,round);
            }
            flush(3);
          }
          if(help){
            auras.reset();auras.detail=7;
            if(hidden(help,E.floorY(terrain,help)+1.08,Infinity))model(auras,help,time,round);
            flush(4);
          }
          if(vigilance){
            auras.reset();
            for(const slot of terrain.windows){
              if(hidden(slot,fixtureHeight(terrain,slot)+1.44,20,slot))windowAura(auras,terrain,slot);
            }
            terrain.pallets.forEach((slot,i)=>{
              const status=round.pallets[i];
              if(status==="broken")return;
              const across=slot.axis==="z",side=status==="ready"?(across?slot.w:slot.d)/2-.16:0;
              const sample={x:slot.x-(across?side:0),z:slot.z-(across?0:side)};
              const height=fixtureHeight(terrain,slot)+(status==="ready"?1.09:.30);
              if(hidden(sample,height,20,slot))palletModel(auras,terrain,slot,status);
            });
            flush(2);
          }
        }
      }
      if(danger&&Math.abs(ShiftEngine.floorY(round.terrain,player)-danger.y)<1.1&&ShiftEngine.dist(player,danger)<config.mother.radius+1)
        return "incomingDrop";
      if(aimingMother)return motherPoint?.mode==="drop"?"motherDrop":motherPoint?"motherWall":"motherAim";
      return targeting?(predictions.some(forecast=>forecast?.cut))?"open":prediction?.protectedRelay?"relay":prediction?"blocked":"none":null;
    }
    function portrait(hero,picture,yaw=.09,stage=false){
      lastPortrait=[hero,picture,yaw,stage];
      const size=canvas.width,height=canvas.height,head=stage==="hud",eye=head?[.09,1.66,.84]:hero===-4?[1.08,1.74,4.11]:hero===-3?[.68,2.65,5.25]:hero<0?[.6,1.65,3.69]:[.43,1.39,stage?2.64:3.02];
      const camera=getCamera(eye,[0,head?1.625:hero===-4?1.375:hero===-3?.98:hero<0?1.23:.86,0],size/height);
      gl.viewport(0,0,size,height);setDisplay(picture,stage?[.086,.034,.144]:[.087,.041,.134]);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(uniform.uView,false,camera.view);
      gl.uniformMatrix4fv(uniform.uProj,false,camera.proj);
      gl.uniform3fv(uniform.uEye,eye);gl.uniform1f(uniform.uTime,0);
      gl.uniform1i(uniform.uLightCount,0);gl.uniform1f(uniform.uEnvironment,3);gl.uniform1f(uniform.uDeckHeight,0);gl.uniform4f(uniform.uStain,0,0,0,0);gl.uniform4f(uniform.uWrath,0,0,0,0);
      const state=portraitMesh;state.reset();state.detail=16;
      const actor={id:hero<0?0:1,killer:hero===-4?"prince":hero===-3?"mother":hero===-2?"prototype":"thing",hero,x:0,z:0,yaw,status:"up",hp:2};
      if(stage&&!head){
        state.oval([0,-.013,.11],[1.08,.015,.68],0,[.043,.045,.043],0,16);
        state.oval([0,-.010,.11],[.57,.013,.37],0,[.024,.030,.029],0,14);
      }
      const idle=stage===true?performance.now()*.001:0; model(state,actor,idle,{terrain:{},time:idle});
      gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,state.values,gl.DYNAMIC_DRAW);
      draw(dynamicBuffer,state.length);
      finishScene(size,height,true);
    }
    function project(x,y,z){
      if(!camera)return null;
      const {eye,r,u,f,s,aspect}=camera;
      const delta=[x-eye[0],y-eye[1],z-eye[2]],d=dot(delta,f);
      if(d<.13)return null;
      const nx=dot(delta,r)*s/(d*aspect),ny=dot(delta,u)*s/d;
      if(Math.abs(nx)>.96||Math.abs(ny)>.94)return null;
      return [(nx*.5+.5)*canvas.clientWidth,(.5-ny*.5)*canvas.clientHeight];
    }
    function alertPoint(x,y,z){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const visible=project(x,y,z);
      const left=Math.min(110,w*.22),top=Math.min(68,h*.2);
      const fit=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
      if(visible)return [fit(visible[0],left,w-left),fit(visible[1],top,h-top),""];
      const {eye,r,f,u}=camera,delta=[x-eye[0],y-eye[1],z-eye[2]];
      const side=dot(delta,r),depth=dot(delta,f);
      const dx=side,dy=depth<=0?Math.max(.5,-depth):-dot(delta,u);
      const angle=Math.atan2(dy,dx);
      const reach=Math.min((w/2-left)/Math.max(.001,Math.abs(Math.cos(angle))),(h/2-top)/Math.max(.001,Math.abs(Math.sin(angle))));
      return [w/2+Math.cos(angle)*reach,h/2+Math.sin(angle)*reach,
        ["→","↘","↓","↙","←","↖","↑","↗"][(Math.round(angle*4/Math.PI)+8)%8]];
    }
    function chestPoint(){
      const a=sceneMesh.chest;
      if(!a||!camera)return null;
      const pt=project(...a);
      const depth=dot(a.map((x,i)=>x-camera.eye[i]),camera.f);
      if(!pt||depth<.48)return null;
      return [...pt,Math.min(canvas.clientHeight*.125,canvas.clientHeight*camera.s*.103/depth)];
    }
    return {render,portrait,project,chestPoint,alertPoint,flashlightPoint:()=>flashTarget&&project(flashTarget.x,flashTarget.y,flashTarget.z),assetVersion:()=>version};
  }
  root.ShiftRenderer={make,followCamera,CameraGrid,boardPose};
})(globalThis);






