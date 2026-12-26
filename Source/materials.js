
/* Material atlas, surface lighting and static contact occlusion. */
(function(root){
  "use strict";
  const atlasUrl=/* @ATLAS@ */ "";
  let atlasImage;
  const finishFragment=`
    precision mediump float;
    uniform sampler2D uFrame;
    uniform vec2 uPixel;
    uniform float uInk,uEclipse;
    varying vec2 vScreen;
    void main(){
      vec2 uv=.5+.5*vScreen;
      vec2 x=vec2(uPixel.x,0.),y=vec2(0.,uPixel.y);
      vec4 c=texture2D(uFrame,uv);
      vec4 a=texture2D(uFrame,uv-x),b=texture2D(uFrame,uv+x);
      vec4 d=texture2D(uFrame,uv-y),e=texture2D(uFrame,uv+y);
      // Signed curvature rejects slanting floors and texture noise.
      vec2 curve=vec2(a.a+b.a,d.a+e.a)-2.*c.a;
      float inner=max(curve.x,curve.y),outer=-min(curve.x,curve.y);
      float fade=1.-smoothstep(.54,.79,c.a);
      float line=smoothstep(.009,.041,inner)*fade;
      float nearest=min(min(a.a,b.a),min(d.a,e.a));
      float outside=smoothstep(.017,.069,outer)*(1.-smoothstep(.59,.82,nearest));
      vec3 nearColor=(a.rgb+b.rgb+d.rgb+e.rgb)*.25;
      vec3 col=c.rgb+clamp((c.rgb-nearColor)*.21,vec3(-.028),vec3(.032));
      vec3 bright=max(max(a.rgb,b.rgb),max(d.rgb,e.rgb));
      col+=max(bright-.74,vec3(0.))*.19;
      float brightCue=smoothstep(.60,.95,max(c.r,max(c.g,c.b)));
      float strength=max(.78*line,.41*outside)*(1.-.78*brightCue);
      vec3 normal=mix(col,vec3(.012,.014,.032),min(.965,strength*uInk));
      float luma=dot(col,vec3(.2126,.7152,.0722));
      vec3 dark=vec3(luma)*vec3(.42,.36,.39);
      float scar=smoothstep(.15,.55,col.r-max(col.g,col.b));
      dark=mix(dark,vec3(col.r,.012,.034),scar);
      dark=mix(dark,vec3(1.,.017,.06),smoothstep(.085,.91,max(line,.67*outside)));
      col=mix(normal,dark,uEclipse);
      float vignette=smoothstep(.29,1.78,dot(vScreen,vScreen));
      col*=1.-.26*vignette;
      gl_FragColor=vec4(col,1.);
    }
  `;
  function loadAtlas(){
    if(!atlasImage)atlasImage=new Promise(resolve=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>resolve(null);
      image.src=atlasUrl;
    });
    return atlasImage;
  }

  const vertex=`
    attribute vec3 aPos;
    attribute vec3 aColor;
    attribute float aGlow;
    attribute vec4 aFace;
    attribute float aMaterial;
    attribute vec2 aTex;
    uniform mat4 uView;
    uniform mat4 uProj;
    varying vec3 vPos;
    varying vec3 vColor;
    varying float vGlow;
    varying vec4 vFace;
    varying float vMaterial;
    varying vec2 vTex;

    void main(){
      vPos=aPos;
      vColor=aColor;
      vGlow=aGlow;
      vFace=aFace;
      vMaterial=aMaterial;
      vTex=aTex;
      gl_Position=uProj*uView*vec4(aPos,1.0);
    }
  `;

  const fragment=`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif

    varying vec3 vPos;
    varying vec3 vColor;
    varying float vGlow;
    varying vec4 vFace;
    varying float vMaterial;
    varying vec2 vTex;
    uniform vec3 uEye;
    uniform vec4 uExposure;
    uniform float uTime;
    uniform float uEnvironment;
    uniform float uDeckHeight;
    uniform vec2 uWorldSize;
    uniform vec4 uStain;
    uniform vec4 uWrath;
    uniform vec3 uOpening;
    uniform float uStainRange;
    uniform sampler2D uRays;
    uniform sampler2D uMaterials;
    uniform sampler2D uLighting;
    uniform float uAtlasReady;
    uniform int uLightCount;
    uniform vec4 uTorch[4];
    uniform vec3 uAxis[4];
    uniform float uMarkPass;
    uniform float uAura;

    float luminance(vec3 color){return dot(color,vec3(.2126,.7152,.0722));}

    float hash(vec2 p){
      vec3 a=fract(vec3(p.xyx)*.1031);
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }

    vec3 displayColor(vec3 color){
      // Soft highlight shoulder.
      vec3 excess=max(color-.70,0.);
      color=min(color,.70)+.34*excess/(excess+.34);
      color=max(vec3(.005),color);
      return pow(max(vec3(0.0),color*uExposure.x),vec3(1.0/max(.01,uExposure.y)));
    }

    // Tile index, repeat density, albedo influence and material roughness.
    vec4 surface(float id){
      if(id<1.5)return vec4(0.0,.76,.93,.87);
      if(id<2.5)return vec4(1.0,1.28,.65,.36);
      if(id<3.5)return vec4(2.0,.57,.72,.74);
      if(id<4.5)return vec4(3.0,3.8,.67,.91);
      if(id<5.5)return vec4(15.0,2.45,.21,.56);
      if(id<6.5)return vec4(5.0,.36,.78,.96);
      if(id<7.5)return vec4(4.0,1.2,.83,.76);
      if(id<8.5)return vec4(6.0,.75,.9,.85);
      if(id<9.5)return vec4(7.0,.62,.91,.86);
      if(id<10.5)return vec4(4.0,.93,.73,.47);
      if(id<11.5)return vec4(4.0,1.85,.78,.40);
      if(id<12.5)return vec4(15.0,2.4,.84,.83);
      if(id<13.5)return vec4(8.0,.59,.78,.65);
      if(id<14.5)return vec4(9.0,.48,.83,.94);
      if(id<15.5)return vec4(14.0,2.2,.65,.61);
      if(id<16.5)return vec4(12.0,1.26,.67,.29);
      if(id<17.5)return vec4(10.0,.51,.84,.93);
      if(id<18.5)return vec4(11.0,.58,.72,.87);
      return vec4(13.0,1.42,.64,.67);
    }

    vec3 atlas(float tile,vec2 coord){
      vec2 cell=vec2(mod(tile,4.0),floor(tile*.25));
      vec2 repeatUV=1.0-abs(fract(coord*.5)*2.0-1.0);
      return texture2D(uMaterials,(cell+mix(vec2(.016),vec2(.984),repeatUV))*.25).rgb;
    }

    float slabJoints(vec2 pos){
      vec2 cell=pos/2.65;
      vec2 id=floor(cell);
      vec2 p=fract(cell);
      float edge=min(min(p.x,1.0-p.x),min(p.y,1.0-p.y));
      float warp=.002*sin(pos.x*8.6+pos.y*7.7)+.002*hash(floor(pos*13.0));
      float seam=1.0-smoothstep(.005,.014,edge+warp);
      float bevel=(1.0-smoothstep(.014,.030,edge))*(1.0-seam);
      return .96+.16*hash(id)-.35*seam+.065*bevel;
    }

    float softGrain(vec2 uv){
      vec2 p=floor(uv),f=fract(uv);
      f=f*f*(3.0-2.0*f);
      return mix(mix(hash(p),hash(p+vec2(1.0,0.0)),f.x),
                 mix(hash(p+vec2(0.0,1.0)),hash(p+1.0),f.x),f.y);
    }

    vec3 stoneGrain(float tile,vec2 coord){
      vec3 a=atlas(tile,coord);
      vec3 b=atlas(tile,coord*vec2(1.09,.94)+vec2(.63,.98));
      float patch=softGrain(coord*.45+vec2(.38,.57));
      return mix(a,b,smoothstep(.35,.68,patch));
    }

    vec3 perturbedNormal(vec3 n,float height){
      #ifdef SHIFT_DERIVATIVES
      vec3 dx=dFdx(vPos),dy=dFdy(vPos);
      vec3 right=cross(dy,n),forward=cross(n,dx);
      float determinant=dot(dx,right);
      vec3 gradient=dFdx(height)*right+dFdy(height)*forward;
      if(abs(determinant)>.00000001)return normalize(abs(determinant)*n-sign(determinant)*gradient);
      #endif
      return n;
    }

    float stain(){
      if(uStain.w<=0.0||abs(vPos.y-uStain.w+.99)>.15)return 0.0;
      vec2 off=vPos.xz-uStain.xy;
      float radius=length(off);
      if(radius>.01&&radius<uStainRange){
        vec2 dir=vec2(sin(uStain.z),cos(uStain.z));
        float angle=atan(dot(off,vec2(dir.y,-dir.x)),dot(off,dir));
        if(abs(angle)<.64){
          float reach=texture2D(uRays,vec2(angle/1.28+.5,.5)).r*uStainRange;
          return (1.0-smoothstep(.35,.64,abs(angle)))*(1.0-smoothstep(uStainRange*.56,uStainRange,radius))*
            (1.0-smoothstep(reach-.09,reach,radius))*smoothstep(.01,.26,radius);
        }
      }
      return 0.0;
    }

    void main(){
      float distanceToEye=length(vPos-uEye);
      if(uOpening.z>0. && vPos.y>.07){
        float depth=dot(vPos.xz-uEye.xz,uOpening.xy);
        float coverage=smoothstep(uOpening.z-.42,uOpening.z+.08,depth);
        if(coverage<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
      }
      if(vFace.w<-.5&&distanceToEye<.94){
        float visibility=smoothstep(.32,.94,distanceToEye);
        if(visibility<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
      }
      if(uAura>4.5){
        gl_FragColor=vec4(uAura>5.5?vec3(.32,1.,.86):vec3(1.,.49,.11),1.);
        return;
      }
      if(uAura>.5){
        vec3 aura=uAura>3.5?vec3(.39,1.0,.72):uAura>2.5?vec3(1.0,.27,.39):uAura>1.5?vec3(1.0,.73,.30):mix(vec3(.085,.29,.49),vec3(.48,.95,1.0),.55);
        gl_FragColor=vec4(displayColor(aura),1.0);
        return;
      }
      if(uMarkPass>.5){
        vec3 color=vColor;
        float opacity=vGlow*exp(-.02*distanceToEye);
        if(vMaterial>20.5&&vMaterial<22.5){
          float grain=luminance(atlas(10.0,vPos.xz*4.8));
          if(vMaterial<21.5){
            float track=step(.24,fract(vTex.y*4.1+abs(vTex.x-.5)*.8));
            opacity*=mix(.53+.45*track,.54+.4*track+.11*grain,uAtlasReady);
          }else{
            color*=.67+grain*.59;
            color+=vec3(.11,.022,.018)*smoothstep(.72,.93,grain);
            opacity*=.83+.20*grain;
          }
        }
        gl_FragColor=vec4(displayColor(color),opacity);
        return;
      }
      float id=vMaterial;
      bool smoothMesh=(id>4.5&&id<5.5)||(id>10.5&&id<12.5)||(id>14.5&&id<16.5)||id>18.5;
      vec3 eyeDirection=normalize(uEye-vPos);
      vec3 n=smoothMesh?normalize(vFace.xyz):vec3(0.0,1.0,0.0);
      #ifdef SHIFT_DERIVATIVES
      if(!smoothMesh){
        vec3 face=cross(dFdx(vPos),dFdy(vPos));
        if(length(face)>.0000001)n=normalize(face);
        if(dot(n,eyeDirection)<0.0)n=-n;
      }
      #endif
      bool horizontal=abs(n.y)>.62&&!smoothMesh;
      vec4 material=surface(id);
      float detail=1.0-smoothstep(14.0,47.0,distanceToEye);
      float closeDetail=1.0-smoothstep(3.5,23.0,distanceToEye);
      vec2 uv=smoothMesh?vTex:horizontal?vPos.xz:vFace.xy+vTex;
      if(horizontal&&id>12.5&&id<13.5)uv=vec2(vPos.x*.76,vPos.z*1.35);
      if(id>5.5&&id<6.5)uv=vPos.xz+vec2(vPos.z*.19,0.0);

      vec3 albedo=vec3(1.0);
      float rough=material.w;
      float raisedSurface=0.0;
      if(id>.5&&detail>.002){
        vec2 sampleUV=uv*material.y;
        vec3 photo=id>8.5&&id<9.5?stoneGrain(material.x,sampleUV):atlas(material.x,sampleUV);
        float micro=luminance(photo);
        // Keep the map's material color while using the photographed surface variation.
        float contrast=clamp(.24+1.36*micro,.39,1.48);
        albedo=mix(vec3(1.0),contrast*mix(vec3(1.0),photo/max(.14,micro),.34),detail*material.z*uAtlasReady);
        float relief=id>8.5&&id<9.5?.036:horizontal?.022:.014;
        raisedSurface=(micro-.5)*relief*closeDetail*material.z*uAtlasReady*(smoothMesh?.48:1.);
        rough=clamp(rough+(micro-.5)*.32,.25,.98);
      }
      
      bool west=uEnvironment>.5&&uEnvironment<1.5;
      bool inside=uEnvironment>1.5&&uEnvironment<2.5;
      bool studio=uEnvironment>2.5;
      float wet=0.;
      if(!smoothMesh&&detail>.01&&id>.5){
        vec2 plane=horizontal?vPos.xz:vec2(vPos.x+vPos.z,vPos.y);
        float cloud=softGrain(plane*.63)*.69+softGrain(plane*2.94)*.31;
        if(horizontal&&id>7.5&&id<8.5){
          float joint=slabJoints(plane);
          wet=smoothstep(.56,.68,cloud)*detail;
          albedo*=mix(1.,joint*(.81+.28*cloud-.22*wet),detail);
          rough=mix(rough,.16,wet);
          raisedSurface+=.009*(joint-1.);
          raisedSurface*=1.-wet*.90;
        }else if(id>5.5&&id<6.5){
          float ridge=sin(plane.x*19.+plane.y*3.+21.*cloud+4.*sin(plane.y*2.7));
          raisedSurface+=ridge*.0012*closeDetail;
          albedo*=mix(1.,.84+.31*cloud+ridge*.041,detail);
        }else if(id>12.5&&id<13.5&&horizontal){
          vec2 uvp=plane*vec2(4.,.40);
          uvp.y+=.49*floor(uvp.x);
          vec2 e=abs(fract(uvp)-.5);
          float seam=smoothstep(.45,.497,max(e.x,e.y*.99))*(1.-smoothstep(4.,15.,distanceToEye));
          albedo*=mix(1.,.76+.33*hash(floor(uvp))-.42*seam,detail);
          raisedSurface-=.007*seam*closeDetail;
        }else if(!horizontal){
          float streak=softGrain(plane*vec2(8.,.86));
          float damp=(1.-smoothstep(0.,1.16,vFace.y))*.34;
          if(inside&&id>12.5&&id<13.5&&vFace.y>1.03){
            vec2 floral=plane*vec2(14.,11.);
            float pattern=cos(floral.x)*cos(floral.y)+.41*sin(floral.y*2.+cos(floral.x*2.));
            albedo*=1.-.145*smoothstep(.83,1.15,pattern)*detail;
            albedo*=mix(vec3(1.),vec3(.78,1.12,1.14)*(.86+.085*pattern+.22*cloud),detail);
          }
          if(west&&id>2.5&&id<3.5){
            vec2 grainUV=plane*vec2(4.0,1.0);
            float plank=floor(grainUV.x),grainSeed=hash(vec2(plank,3.8));
            float rings=sin(grainUV.x*49.+grainSeed*17.+3.9*streak+7.*cloud);
            float score=smoothstep(.86,1.,rings)*smoothstep(.26,.65,cloud);
            albedo*=mix(1.,.71+.30*streak+.21*grainSeed-.18*score,detail);
            raisedSurface-=.002*score*closeDetail;
          }else if(!inside&&!west&&(id<1.5||(id>8.5&&id<9.5))){
            vec2 joint=plane*vec2(.55,.88);
            joint.x+=.5*mod(floor(joint.y),2.);
            vec2 lip=abs(fract(joint)-.5);
            float groove=smoothstep(.479,.497,max(lip.x,lip.y));
            albedo*=mix(1.,.91+.18*hash(floor(joint))-.24*groove,detail);
            raisedSurface-=.004*groove*closeDetail;
          }
          albedo*=mix(1.,.76+.32*cloud+.12*streak-damp*cloud,detail);
        }
      }
      if(!smoothMesh&&!horizontal&&id>.5){
        float footDirt=(1.0-smoothstep(.03,.44,vFace.y))*.17;
        albedo*=1.0-footDirt*detail*(.48+.55*softGrain(vPos.xz*3.4+vPos.y*.31));
        vec2 edge=min(vFace.xy,vFace.zw-vFace.xy);
        float edgeInk=1.0-smoothstep(.002,.012,min(edge.x,edge.y));
        albedo*=1.0-edgeInk*.32*detail+.13*(1.-smoothstep(.0,.034,min(edge.x,edge.y)))*detail;
      }
      if(smoothMesh){
        float grazing=1.0-smoothstep(.04,.235,abs(dot(n,eyeDirection)));
        albedo*=1.0-grazing*.52;
      }

      vec3 key=normalize(vec3(-.44,.81,.39));
      if(uEnvironment>.5&&uEnvironment<1.5)key=normalize(vec3(-.58,.46,.66));
      if(uEnvironment>1.5)key=normalize(vec3(.24,.87,-.42));
      if(uEnvironment>2.5)key=normalize(vec3(-.75,.65,.60));
      n=perturbedNormal(n,raisedSurface);

      vec4 contact=texture2D(uLighting,clamp(vPos.xz/uWorldSize,0.0,1.0));
      float upper=step(.24,uDeckHeight)*step(uDeckHeight-.11,vPos.y);
      float floorLevel=upper*uDeckHeight;
      float ambientOcclusion=mix(contact.r,contact.g,upper);
      ambientOcclusion=mix(ambientOcclusion,1.0,smoothstep(.08,1.75,abs(vPos.y-floorLevel)));
      float lamp=contact.b;
      float pool=.5+.24*sin(vPos.x*.44+vPos.z*.27)+.25*sin(vPos.x*.14-vPos.z*.68);
      float reliefLight=smoothstep(.22,.74,pool);
      if(!studio)lamp*=.94+.045*sin(uTime*2.35+pool*31.)+.016*sin(uTime*9.5+pool*45.);
      vec3 geometric=smoothMesh?normalize(vFace.xyz):n;
      float diffuse=max(0.0,dot(n,key));
      float shadow=(1.-contact.a)*(1.-smoothstep(.0,inside?1.6:2.55,abs(vPos.y-floorLevel)));
      diffuse*=1.-shadow*.94;
      float reflected=max(0.0,dot(n,normalize(vec3(.29,.30,-.91))));
      vec3 warm=vec3(1.0,.79,.59);
      vec3 ambient=vec3(.48,.62,.75);
      float metalLike=step(1.5,id)*(1.0-step(2.5,id))+step(9.5,id)*(1.0-step(11.5,id));
      if(id>6.5&&id<7.5)metalLike=.24;
      if(uEnvironment>.5&&uEnvironment<1.5){ambient=vec3(.67,.625,.70);warm=vec3(1.0,.72,.36);}
      if(uEnvironment>1.5){ambient=vec3(.44,.62,.70);warm=vec3(1.0,.68,.29);}
      vec3 sun=west?vec3(1.16,.64,.34):inside?vec3(.35,.38,.42):vec3(.42,.64,.91);
      vec3 light=ambient*(.68+.21*reflected)+diffuse*sun*(.57+.56*reliefLight);
      light*=mix(.72,1.03,reliefLight);
      if(horizontal&&!inside&&!west&&!studio)light*=.79;
      if(!smoothMesh&&!horizontal&&!studio){
        float ground=1.-smoothstep(.04,1.45,vFace.y);
        light*=1.-ground*(.22+.22*pool);
      }
      light+=(west||inside?warm:vec3(.42,.93,1.)) * lamp*(.33+.36*max(0.0,n.y));
      light*=mix(.36,1.0,ambientOcclusion)*(1.-.33*shadow);
      light*=.81+.19*max(0.,n.y);
      if(inside)light=light*.72+vec3(.55,.33,.13)*lamp*lamp;
      if(studio)light=vec3(.43,.50,.57)+vec3(.79,.65,.46)*diffuse;
      if(!west&&!inside&&!studio)light+=vec3(.03,.12,.17)*lamp;
      if(smoothMesh&&!studio)light+=vec3(.253,.254,.251)*(.80+.20*max(0.,n.y));
      vec3 halfway=normalize(key+eyeDirection);
      float specular=pow(max(0.0,dot(n,halfway)),mix(66.0,8.0,rough))*
        (.028+.17*metalLike+.054*(1.0-rough))*(.50+.50*diffuse)*ambientOcclusion;
      vec3 base=vColor*albedo*light+specular*mix(vec3(.75,.83,.91),warm,step(.5,uEnvironment));
      float fresnel=pow(1.-clamp(dot(n,eyeDirection),0.,1.),3.);
      if(smoothMesh){
        float shell=step(15.5,id)*(1.-step(16.5,id));
        float rim=pow(1.-clamp(dot(n,eyeDirection),0.,1.),2.)*max(0.,dot(n,normalize(vec3(.82,.43,-.31))));
        vec3 rimLight=west?vec3(1.,.54,.18):inside?vec3(.98,.65,.29):vec3(.32,.78,1.);
        float edgeView=abs(dot(geometric,eyeDirection));
        float band=smoothstep(.01,.17,edgeView)*(1.-smoothstep(.21,.56,edgeView));
        base+=rimLight*(rim*(studio?.61:.52)*(.53+.45*shell+.27*metalLike)+band*(.115+.16*max(0.,n.y)));
        base*=.53+.47*smoothstep(.01,.16,edgeView);
        base+=vec3(.65,.77,.89)*(.26*shell+.18*metalLike)*(.47+fresnel)*pow(max(0.,dot(n,halfway)),22.);
        base+=vColor*max(0.,n.y)*.055;
      }
      if(wet>.01)base+=vec3(.21,.56,.72)*wet*(.05+.47*fresnel+.51*lamp)*(1.-shadow*.57);
      if(metalLike>.5)base+=vec3(.12,.16,.17)*fresnel*max(0.,n.y+.2);
      base+=vColor*vGlow*(.31+vGlow*.13);
      base+=vec3(.95,.025,.012)*stain();
      if(uWrath.w>0.){
        vec3 delta=vPos-uWrath.xyz;
        float aura=1.-smoothstep(.48,4.7,length(delta));
        float rim=1.-abs(dot(eyeDirection,n));
        float pulse=.91+.09*sin(uTime*14.+delta.y*4.);
        base+=vec3(1.,.017,.041)*pulse*uWrath.w*aura*aura*(.41+1.25*rim*rim+.38*vColor.r);
      }
      // Project a soft core and penumbra on the actual material under each beam.
      for(int i=0;i<4;i++){
        if(i>=uLightCount)break;
        vec3 delta=vPos-uTorch[i].xyz;
        float t=dot(delta,uAxis[i]);
        float end=uTorch[i].w;
        float radial=length(delta-uAxis[i]*t)/(.067+.058*max(.0,t));
        float halo=1.-smoothstep(.41,1.,radial);
        float beam=(.43*halo+.57*(1.-smoothstep(.06,.68,radial)))*smoothstep(.0,.11,t)*(1.-smoothstep(end+.095,end+.275,t));
        base+=(.3+.74*vColor*albedo)*vec3(1.,.905,.65)*beam*(1.65-.068*t);
      }

      // Depth-layered haze with ground-level drifting banks in world space.
      vec3 fog=west?vec3(.60,.348,.219):inside?vec3(.135,.28,.282):vec3(.127,.321,.396);
      float rate=west?.024:inside?.023:.031;
      float layer=1.-smoothstep(.06,1.82,vPos.y-floorLevel);
      vec2 hazeUV=vPos.xz*vec2(.077,.095)+vec2(.026,-.012)*uTime;
      float bank=.51+.248*sin(hazeUV.x*3.1+hazeUV.y*1.7+vPos.y*.89)+.237*sin(hazeUV.y*4.2-hazeUV.x*2.7);
      float density=.74+layer*(.24+.87*bank);
      float path=max(0.,distanceToEye-3.75);
      float amount=1.-exp(-path*rate*density);
      float sunView=pow(max(0.,dot(-eyeDirection,key)),4.);
      fog*=.79+.31*bank+.25*sunView;
      fog+=lamp*(west||inside?vec3(.21,.105,.034):vec3(.04,.15,.19));
      if(!studio){
        base+=layer*bank*bank*smoothstep(3.,10.,distanceToEye)*fog*.24;
        base=mix(base,fog,clamp(amount*(1.-clamp(vGlow*.30,0.,.66)),0.,.94));
      }
      if(studio){
        float rim=pow(1.-clamp(abs(dot(n,eyeDirection)),0.,1.),2.3);
        base+=rim*mix(vec3(.29,.058,.60),vec3(.85,.042,.38),smoothstep(-.4,.4,n.x));
        base*=vec3(1.15,1.01,1.09);
      }
      // Tint the shadows separately from practical lights.
      vec3 neutralColor=base;
      float l=luminance(base);
      vec3 toe=west?vec3(.76,.80,1.12):inside?vec3(.58,.93,1.03):vec3(.63,.94,1.10);
      vec3 highTint=west?vec3(1.14,1.035,.85):inside?vec3(1.10,1.015,.91):vec3(1.035,1.065,1.08);
      base=mix(vec3(l),base,west?1.06:1.13);
      base*=mix(toe,highTint,.15+.85*smoothstep(.058,.414,l));
      base+=vec3(.008,.015,.029)*(1.-smoothstep(.0,.25,l))+.014*smoothstep(.09,.27,l);
      // Pack log view depth into the unused alpha channel for the ink pass.
      float depth=log2(1.+1./gl_FragCoord.w)*.14;
      gl_FragColor=vec4(displayColor(mix(neutralColor,base,uExposure.z)),uExposure.w>0.?clamp(depth,.0,1.):1.);
    }
  `;


  const skyVertex=`
    attribute vec2 aSky;
    varying vec2 vScreen;
    void main(){vScreen=aSky;gl_Position=vec4(aSky,1.0,1.0);}
  `;
  const skyFragment=`
    precision mediump float;
    varying vec2 vScreen;
    uniform mat3 uSkyAxes;
    uniform vec2 uSkyFov;
    uniform vec2 uSkyDisplay;
    uniform float uSkyTime;
    uniform float uSkyMap;

    float hashSky(vec2 p){
      vec3 a=fract(vec3(p.xyx)*.1031);
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float cloudNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.0-2.0*f);
      return mix(mix(hashSky(i),hashSky(i+vec2(1.0,0.0)),f.x),
                 mix(hashSky(i+vec2(0.0,1.0)),hashSky(i+1.0),f.x),f.y);
    }
    void main(){
      vec3 ray=normalize(uSkyAxes*vec3(vScreen*uSkyFov,1.0));
      vec3 horizon=vec3(.124,.318,.389);
      vec3 high=vec3(.014,.028,.082);
      vec3 veil=vec3(.053,.108,.15);
      vec3 disk=normalize(vec3(-.72,.38,.38));
      if(uSkyMap>.5&&uSkyMap<1.5){
        horizon=vec3(.71,.373,.225);high=vec3(.118,.082,.182);
        veil=vec3(.184,.072,.036);disk=normalize(vec3(-.59,.18,.60));
      }
      if(uSkyMap>1.5){
        horizon=vec3(.136,.268,.257);high=vec3(.023,.055,.098);
        veil=vec3(.056,.067,.058);disk=normalize(vec3(.56,.45,-.58));
      }
      float rise=clamp(ray.y,0.0,1.0);
      vec3 sky=mix(horizon,high,smoothstep(-.05,.68,ray.y));
      vec2 p=ray.xz/(.54+rise)*vec2(5.2,3.8)+vec2(uSkyTime*.016,-uSkyTime*.009);
      float cloud=.56*cloudNoise(p)+.25*cloudNoise(p*2.7+vec2(8.7,3.4))+.13*cloudNoise(p*6.1)+.06*cloudNoise(p*14.);
      float shape=smoothstep(.35,.76,cloud)*smoothstep(-.10,.20,ray.y);
      sky*=1.0-.52*shape;sky+=veil*(1.-shape)*.43;
      float scattering=pow(max(0.0,dot(ray,disk)),16.0)*.20;
      sky+=mix(vec3(.20,.24,.28),vec3(.55,.32,.16),step(.5,uSkyMap)*(1.0-step(1.5,uSkyMap)))*scattering;
      float alignment=clamp(dot(ray,disk),0.,1.);
      vec3 tint=(uSkyMap>.5&&uSkyMap<1.5)?vec3(1.,.55,.18):vec3(.67,.83,.94);
      sky+=tint*(.62*smoothstep(.9986,.99895,alignment)+.27*pow(alignment,98.))*(1.-shape*.85);
      sky+=veil*.50*cloudNoise(p*1.6);
      gl_FragColor=vec4(pow(max(vec3(0.0),sky*uSkyDisplay.x),vec3(1.0/max(.01,uSkyDisplay.y))),1.0);
    }
  `;

  function contactField(terrain,geometry,width,depth){
    const size=512,bytes=new Uint8Array(size*size*4);
    for(let i=0;i<bytes.length;i+=4){bytes[i]=255;bytes[i+1]=255;bytes[i+3]=255;}
    function paint(x,z,halfX,halfZ,radius,callback){
      const loX=Math.max(0,Math.floor((x-halfX-radius)*size/width));
      const hiX=Math.min(size-1,Math.ceil((x+halfX+radius)*size/width));
      const loZ=Math.max(0,Math.floor((z-halfZ-radius)*size/depth));
      const hiZ=Math.min(size-1,Math.ceil((z+halfZ+radius)*size/depth));
      for(let zi=loZ;zi<=hiZ;zi++)for(let xi=loX;xi<=hiX;xi++){
        const dx=Math.max(0,Math.abs((xi+.5)*width/size-x)-halfX);
        const dz=Math.max(0,Math.abs((zi+.5)*depth/size-z)-halfZ);
        const value=Math.max(0,1-Math.hypot(dx,dz)/radius);
        if(value)callback((zi*size+xi)*4,value*value);
      }
    }
    const shade=(object,w,d,size,strength)=>{
      const level=object.level??0;
      paint(object.x,object.z,w/2,d/2,size,(i,value)=>{
        const shadow=Math.round(255-strength*value);
        bytes[i+level]=Math.min(bytes[i+level],shadow);
        if(object.level===null&&terrain.house)bytes[i+1]=Math.min(bytes[i+1],shadow);
      });
    };
    // Bake penumbras in the alpha channel once per change to destructible geometry.
    const west=terrain.map==="west", house=!!terrain.house;
    function project(o,w,d,h){
      const vx=west?1.26:house?-.28:.54,vz=west?-1.43:house?.48:-.48;
      const length=Math.hypot(vx,vz)*h, steps=Math.ceil(length/.24);
      for(let j=0;j<=steps;j++){
        const f=j/Math.max(1,steps),r=.19+f*(.36+length*.065);
        paint(o.x+vx*h*f,o.z+vz*h*f,w/2,d/2,r,(i,k)=>{
          bytes[i+3]=Math.min(bytes[i+3],255-Math.round(227*(1-.32*f)*Math.sqrt(k)));
        });
      }
    }
    for(const o of geometry)if(o.kind!=="lintel"&&o.kind!=="houseRail")project(o,o.w,o.d,Math.min(6,o.h));
    for(const o of terrain.posts)project(o,1.18,1.06,2.52);
    for(const o of terrain.relays)project(o,1.42,1.05,1.55);
    for(const o of terrain.lamps)project(o,.14,.14,4.42);
    for(const piece of geometry)shade(piece,piece.w,piece.d,piece.kind==="boundary"?2.45:1.75,155);
    for(const relay of terrain.relays)shade(relay,1.52,1.14,1.64,160);
    for(const post of terrain.posts)shade(post,1.55,1.40,1.7,172);
    for(const source of terrain.lamps){
      paint(source.x,source.z,0,0,7,(i,value)=>{bytes[i+2]=Math.min(255,bytes[i+2]+Math.round(235*value));});
    }
    for(const s of geometry){
      if(!terrain.house||s.kind!=="wall")continue;
      const len=Math.max(s.w,s.d);
      if(len<=4.5||len>78)continue;
      for(const side of [-1,1]){
        const x=s.x+side*(s.w>s.d?len*.36:s.w/2+.1);
        const z=s.z+side*(s.w>s.d?s.d/2+.1:-len*.36);
        paint(x,z,0,0,3.8,(i,k)=>{bytes[i+2]=Math.min(255,bytes[i+2]+Math.round(171*k));});
      }
    }
    if(terrain.house){
      for(const x of [39,51,65])for(const z of [33,52]){
        paint(x,z,0,0,8.15,(i,value)=>{bytes[i+2]=Math.min(255,bytes[i+2]+Math.round(245*value));});
      }
    }
    return {size,bytes};
  }

  root.ShiftMaterials={finishFragment,vertex,fragment,skyVertex,skyFragment,loadAtlas,contactField};
})(globalThis);
