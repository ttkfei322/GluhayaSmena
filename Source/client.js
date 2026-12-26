/* Browser controls, HUD and room client. */
(function(){
  "use strict";
  const E=ShiftEngine,UI=ShiftInterface;
  const desktop=window.chrome?.webview;
  const $=id=>document.getElementById(id);
  const canvas=$("canvas");
  const lobby=$("lobby"),hud=$("hud"),modal=$("modal");
  const keys=new Set();
  const touch=matchMedia("(pointer:coarse)").matches;
  const look={yaw:0,pitch:-.02};
  const preview=E.create([],429178,"station");
  let simulation=preview,playerId=null,watching=null,local=false,paused=false,renderer=null;
  let previous=performance.now()/1000,lastHud=0,lastEvent=0,drag=false,noticeUntil=0;
  let previewDrawn="",lastMarkers=0,drawScale=1,frameMean=1/60,scaleChecked=0;
  let deathStart=null;
  let sound=true,audio=null,soundscape=null,lastHeartbeat=-10,executionSeen=null,resultShown=false;
  const volume={master:1,effects:1,music:1};
  try{
    const saved=JSON.parse(localStorage.getItem("shift.volume"));
    for(const key of Object.keys(volume))if(Number.isFinite(saved?.[key]))volume[key]=Math.max(0,Math.min(1,saved[key]));
  }catch{}
  function enableAudio(){
    if(!sound)return;
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    if(!audio){audio=new Context();soundscape=new ShiftSoundscape(audio);soundscape.volume(volume,true);}
    if(audio.state==="suspended")audio.resume().catch(()=>{});
  }
  let recallPress=0,usePress=0,strikePress=0,confirmPress=0,aimRelease=0,skillPress=0,skillRelease=0,showShapes=false;
  let network=null,onlineReady=false,soloId=1,buildStageRole=null,nativeFullscreen=false;
  const maps={house:"Дом на отшибе",west:"Сухой Ручей",station:"Насосная станция"};
  const powers={prince:{title:"Проклятый меч",lines:[
      "Скорость 4,6 м/с. Радиус террора 40 м. Зажмите ПКМ и нажмите ЛКМ для броска. Дуга показывает полёт меча со скоростью 25 м/с. При ровном прицеле дальность 12 м. Во время прицеливания и секунду после броска скорость ниже на 15%.",
      "Без меча нельзя атаковать. Через 4 с нажмите клавишу приседания (по умолчанию Ctrl). Руки тянут цель 2 с со скоростью 1,5 м/с. При отзыве вы идёте со скоростью 2 м/с. В упор вы поднимаете цель за 2 с с защитой от ослепления. Меч возвращается со скоростью 25 м/с. При подъёме носителя с земли меч сразу возвращается в руку. При осмотре первые 1,5 с скорость 3,8 м/с. Затем можно атаковать, даже если осмотр ещё идёт. Вы видите ауру носителя.",
      "Гнев тьмы. После четырёх попаданий броском ПКМ поднимает Принца на 4 м или до потолка. ЛКМ обрушивает меч на землю. При ударе возникает раскол шириной 3 м со скоростью 35 м/с. Вы неподвижны 1 с, затем разгоняетесь 2 с. Фронт сбивает с ног сквозь стены и этажи. След раскрывает ауры до конца матча."
    ]},thing:{title:"Импульс",lines:["Нечто рывком преодолевает до 13,2 м. Если первый рывок прошёл без попадания, в течение 1,5 с можно подготовить второй рывок на 8 м.","На пути импульса Нечто перескакивает через окно или ломает сброшенную паллету. Попадание завершает серию. Перезарядка 10 с."]},
    prototype:{title:"Ракетница",lines:["Прототип за 0,8 с поднимает ракетницу. Снаряд летит со скоростью 60 м/с и ранит цель. Откат 8 с. При попадании по выжившему Прототип 1,8 с встряхивает ствол и движется на 60% медленнее.","Каждая отправка в изолятор даёт пробивной заряд. Он проделывает проход во внутренней стене или перекрытии. Пол под реле укреплён."]},
    mother:{title:"Паучий прыжок",lines:["Мать цепляется за стену в пределах 15 м. Удерживайте подготовку 1 секунду и подтвердите прыжок. При подготовке скорость 3,8 м/с.","На стене Мать остаётся на месте. Наведитесь на землю в радиусе 18 м, подготовьте спрыгивание за 0,3 с и подтвердите. Полёт длится 0,5 с. Выжившие видят зону приземления. В радиусе 3 м Мать ранит и опутывает паутиной. Откат 6 с. Если прыжок нанёс урон, Мать 1,8 с протирает клешни и движется на 60% медленнее.","Паутина замедляет на 5% и выдаёт тихим стрекотом. Выживший может снять её, удерживая кнопку атаки 5 секунд. При этом скорость составляет 3,7 м/с. Взаимодействия сбрасывают прогресс."]}};
  const portraitFor=kind=>kind==="prince"?-4:kind==="mother"?-3:kind==="prototype"?-2:-1;
  const fallbackMessage="Для игры требуется поддержка WebGL. Управление рассчитано на клавиатуру и мышь.";
  const stateNames={up:"В строю",down:"Сбит",held:"В изоляторе",carried:"Захвачен",out:"Выбыл",escaped:"Эвакуирован"};
  const teamRows=[];
  const pipRows=[];
  for(let i=0;i<E.config.repairGoal;i++){
    const node=document.createElement("i");node.className="pip";$("pips").append(node);pipRows.push(node);
  }
  for(let id=1;id<=4;id++){
    const row=document.createElement("div");row.className="hud-panel member";
    const portrait=document.createElement("img"),frame=document.createElement("div"),chase=document.createElement("i");
    const name=document.createElement("b"),state=document.createElement("small");
    frame.className="member-art";portrait.alt="";chase.className="chase-crosses";chase.setAttribute("aria-hidden","true");
    for(let i=0;i<3;i++)chase.append(document.createElement("i"));
    const bars=document.createElement("div");bars.className="strikes";bars.setAttribute("aria-hidden","true");
    for(let i=0;i<E.config.maxIsolations;i++)bars.append(document.createElement("i"));
    const ident=document.createElement("div");ident.className="identity";ident.append(name,bars);
    frame.append(portrait,chase);row.append(frame,ident,state);$("team").append(row);teamRows.push({row,portrait,name,state,bars});
  }
  const defaultKeys={forward:"KeyW",back:"KeyS",left:"KeyA",right:"KeyD",walk:"ShiftLeft",crouch:"ControlLeft",emotes:"KeyG",use:"KeyE",
    strike:"Mouse0",aim:"Mouse2",breach:"KeyQ",skill:"KeyF",cameraLeft:"ArrowLeft",cameraRight:"ArrowRight",
    cameraUp:"ArrowUp",cameraDown:"ArrowDown",spectate:"KeyC",shapes:"KeyV"};
  const controlNames={forward:"Вперёд",back:"Назад",left:"Влево",right:"Вправо",walk:"Медленный шаг",crouch:"Присесть / вернуть меч",emotes:"Колесо эмоций",use:"Взаимодействие",
    strike:"Удар / подтверждение",aim:"Способность / предмет",breach:"Взвод пробивной ракеты",skill:"Активный навык",cameraLeft:"Камера влево",cameraRight:"Камера вправо",
    cameraUp:"Камера вверх",cameraDown:"Камера вниз",spectate:"Следующий игрок",shapes:"Хитбоксы"};
  const allowedCode=code=>typeof code==="string"&&/^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(?:Left|Right|Up|Down)|Shift(?:Left|Right)|Control(?:Left|Right)|Space|Enter|Mouse[0-4]|Home|End|PageUp|PageDown|Insert|Delete|Backspace|BracketLeft|BracketRight|Comma|Period|Slash|Semicolon|Quote|Minus|Equal)$/.test(code);
  const keysFor={...defaultKeys},picture={brightness:1,gamma:1,ink:1,grade:1};
  const saveSetting=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  try{
    const saved=JSON.parse(localStorage.getItem("shift.bindings"));
    if(saved){
      const allocated=new Set();
      for(const action of Object.keys(defaultKeys)){
        const key=saved[action];
        if(allowedCode(key)&&!allocated.has(key)){keysFor[action]=key;allocated.add(key);}
      }
      for(const action of Object.keys(defaultKeys)){
        if(saved[action]===keysFor[action]&&allocated.has(keysFor[action]))continue;
        if(!allocated.has(keysFor[action])){allocated.add(keysFor[action]);continue;}
        keysFor[action]=["KeyQ","KeyR","KeyX","Digit1","Digit2","Digit3","Digit4","Digit5"].find(code=>!allocated.has(code))??defaultKeys[action];
        allocated.add(keysFor[action]);
      }
    }
    const display=JSON.parse(localStorage.getItem("shift.picture"));
    if(display)for(const key of Object.keys(picture)){
      if(Number.isFinite(display[key])&&display[key]>=(key==="ink"||key==="grade"?0:.60)&&display[key]<=1.70)picture[key]=display[key];
    }
  }catch{}
  let bindTarget=null,updateBindings=null,ignoreContextUntil=0;
  const keyName=code=>({Mouse0:"ЛКМ",Mouse1:"СКМ",Mouse2:"ПКМ",Mouse3:"Мышь 4",Mouse4:"Мышь 5",Space:"Пробел",
    ArrowLeft:"←",ArrowRight:"→",ArrowUp:"↑",ArrowDown:"↓",ShiftLeft:"Shift",ShiftRight:"Shift прав.",ControlLeft:"Ctrl",ControlRight:"Ctrl прав."}[code]||
    code.replace(/^Key|^Digit/,""));
  const labelKey=action=>keyName(keysFor[action]);
  const held=action=>keys.has(keysFor[action]);
  function recordBinding(code,event){
    if(!bindTarget)return false;
    event.preventDefault();event.stopPropagation?.();
    if(code==="Escape"){bindTarget=null;updateBindings();return true;}
    if(code==="Mouse2")ignoreContextUntil=performance.now()+400;
    if(!allowedCode(code)||event.repeat)return true;
    const duplicate=Object.keys(defaultKeys).find(key=>keysFor[key]===code);
    if(duplicate)keysFor[duplicate]=keysFor[bindTarget];
    keysFor[bindTarget]=code;bindTarget=null;
    clearInput();saveSetting("shift.bindings",keysFor);updateBindings();
    return true;
  }
  function showBindings(host){
    const help=document.createElement("p"),reset=document.createElement("button");
    help.textContent="Выберите действие и нажмите новую клавишу. Esc отменяет назначение.";
    reset.className="flat resetKeys";reset.textContent="Сбросить клавиши";
    reset.onclick=()=>{Object.assign(keysFor,defaultKeys);bindTarget=null;clearInput();saveSetting("shift.bindings",keysFor);updateBindings();};
    const grid=document.createElement("div"),buttons={};
    grid.className="bindings-grid";
    for(const [action,title] of Object.entries(controlNames)){
      const button=document.createElement("button"),label=document.createElement("span");
      label.textContent=title;button.className="flat";buttons[action]=button;
      button.onclick=()=>{bindTarget=action;updateBindings();};
      grid.append(label,button);
    }
    updateBindings=()=>{
      for(const [action,button] of Object.entries(buttons)){
        button.textContent=action===bindTarget?"Нажмите…":labelKey(action);
        button.setAttribute("aria-label",controlNames[action]+" · "+button.textContent);
      }
    };
    host.append(help,grid,reset);updateBindings();
  }
  const settingsKey="shift.sensitivity";
  let sensitivity=1,settingsBack=null;
  try{
    const saved=Number(localStorage.getItem(settingsKey));
    if(Number.isFinite(saved)&&saved>=.25&&saved<=3)sensitivity=saved;
  }catch{}
  const heroNames=["Вера","Макс","Лина","Ян"];
  const profileKey="shift.profile";
  let profile=E.profile(),profileCanvas=null,profileRenderer=null,presentationRenderer=null;
  let stageYaw=-.23,stageSignature="",stageX=null;
  try{profile=E.profile(JSON.parse(localStorage.getItem(profileKey)));}catch{}
  function profileButton(){
    const label=profile.nickname?"Профиль · "+profile.nickname:"Выбор персонажа";
    $("profileButton").title=label;$("profileButton").setAttribute("aria-label",label);
  }
  let modePage="home",playingOnline=false,connecting=false,roomReady=false;
  const controllerSelect=()=>$(playingOnline?"roomKiller":"soloKiller");
  function stageCharacter(){
    const self=network?.lobby?.roster.find(player=>player.id===network.id);
    const killer=buildStageRole?buildStageRole==="killer":network?network.id===0:modePage==="stage"&&soloId===0;
    const kind=controllerSelect().value;
    const hero=killer?portraitFor(kind):self?.hero??profile.hero??0;
    return {hero,name:killer?E.hunterName(kind):heroNames[hero],role:killer?"Контроллер":"Выживший"};
  }
  function renderStage(){
    if(!presentationRenderer||lobby.hidden)return;
    const stage=$("stageCanvas"),character=stageCharacter(),scale=Math.min(1.45,devicePixelRatio||1);
    const w=Math.max(2,Math.floor(stage.clientWidth*scale)),h=Math.max(2,Math.floor(stage.clientHeight*scale));
    const signature=[character.hero,w,h,picture.brightness,picture.gamma,picture.ink,picture.grade,stageYaw,Math.floor(performance.now()/66),presentationRenderer.assetVersion()].join("/");
    if(signature===stageSignature)return;
    if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h;}
    $("stageName").textContent=character.name;$("stageRole").textContent=character.role;
    presentationRenderer.portrait(character.hero,picture,stageYaw,true);stageSignature=signature;
  }
  function preparePortrait(){
    if(profileCanvas)return;
    profileCanvas=document.createElement("canvas");
    profileCanvas.width=180;profileCanvas.height=226;
    profileCanvas.setAttribute("aria-label","Трёхмерная модель персонажа");
    try{profileRenderer=ShiftRenderer.make(profileCanvas);}catch{}
  }
  function portraitDrag(hero,stage=false){
    let yaw=.09,x=null;
    const draw=()=>profileRenderer?.portrait(hero(),picture,yaw,stage);
    profileCanvas.onpointerdown=event=>{
      x=event.clientX;profileCanvas.setPointerCapture?.(event.pointerId);event.preventDefault();
    };
    profileCanvas.onpointermove=event=>{
      if(x===null)return;
      yaw+=(event.clientX-x)*.022;x=event.clientX;draw();
    };
    profileCanvas.onpointerup=profileCanvas.onpointercancel=()=>{x=null;};
    return ()=>{yaw=.09;draw();};
  }
  async function saveProfile(next){
    if(network)await api("profile",{code:network.code,token:network.token,profile:next});
    profile=next;saveSetting(profileKey,profile);profileButton();
  }
  const closeDialog=()=>{settingsBack=null;buildStageRole=null;modal.hidden=true;};
  function showSurvivor(member){
    dialog(member.name,[heroNames[member.hero]+(member.bot?" · Бот":" · Выживший")],[["Назад",closeDialog,true]]);
    settingsBack=closeDialog;preparePortrait();
    if(!profileRenderer)return;
    const layout=document.createElement("div");layout.className="roster-preview";
    layout.append(profileCanvas);$("modalText").append(layout);portraitDrag(()=>member.hero)();
  }
  let hudPortraits=[],hudPortraitKey="";
  function updateHudPortraits(){
    preparePortrait();
    if(!profileRenderer||!modal.hidden)return;
    const key=[picture.brightness,picture.gamma,picture.ink,picture.grade,profileRenderer.assetVersion()].join("/");
    if(key===hudPortraitKey)return;
    const w=profileCanvas.width,h=profileCanvas.height;
    profileCanvas.width=96;profileCanvas.height=96;
    hudPortraits=heroNames.map((_,i)=>{
      profileRenderer.portrait(i,picture,-.06,"hud");return profileCanvas.toDataURL();
    });
    profileCanvas.width=w;profileCanvas.height=h;hudPortraitKey=key;
  }
  function choicePicker(heading,choices,current,select,optional=false){
    const wrapper=document.createElement("section"),title=document.createElement("strong"),header=document.createElement("div");
    const options=document.createElement("div"),detail=document.createElement("p");
    wrapper.className="item-picker";options.className="item-options";options.setAttribute("aria-label",heading);
    header.className="loadout-heading";title.textContent=heading;header.append(title);detail.className="item-detail";
    const buttons=new Map(),clear=document.createElement("button");
    const choose=id=>{
      for(const [key,button] of buttons)button.setAttribute("aria-pressed",String(key===id));
      const choice=choices.find(choice=>choice.id===id);
      detail.textContent=choice?.description??"Выберите одно улучшение для этой способности.";
      clear.disabled=!choice;select(id);
    };
    if(optional){
      wrapper.classList.add("upgrade-picker");
      clear.type="button";clear.className="flat";clear.textContent="Снять";clear.onclick=()=>choose(null);header.append(clear);
    }
    for(const choice of choices){
      const button=document.createElement("button"),name=document.createElement("span");
      button.type="button";name.textContent=choice.name;button.append(UI.icon(choice.id),name);
      button.onclick=()=>choose(choice.id);options.append(button);buttons.set(choice.id,button);
    }
    choose(current);wrapper.append(header,options,detail);return wrapper;
  }
  const survivorItems=Object.entries(E.items).map(([id,item])=>({id,...item}));
  const itemPicker=(current,select)=>choicePicker("Предмет на матч",survivorItems,current,select);
  const chosenController=()=>controllerSelect().value;
  function openBuild(lockedRole=null,back=closeDialog){
    const {builds,upgrades}=E.profile(profile),kind=chosenController();
    let role=lockedRole??(stageCharacter().hero<0?"killer":"survivor"),selected=0;
    const exit=()=>{buildStageRole=null;back();};
    let item=profile.item;
    dialog("Билд",[],[["Сохранить",submit,true],["Назад",exit,false]],"build");
    settingsBack=exit;
    const grid=document.createElement("div"),note=document.createElement("p");
    grid.className="skill-editor";grid.id="buildEditor";note.setAttribute("role","status");note.hidden=true;
    function renderSlots(focus){
      buildStageRole=role;
      const choices=E.skills[role],loadout=builds[role];
      const names=new Map(choices.map(skill=>[skill.id,skill.name]));
      grid.replaceChildren();
      if(!lockedRole){
        const tabs=document.createElement("div");tabs.className="role-tabs";tabs.setAttribute("aria-label","Роль");
        for(const [id,title] of [["survivor","Выживший"],["killer","Контроллер"]]){
          const button=document.createElement("button");button.className="flat";button.textContent=title;
          button.id="build-"+id;button.setAttribute("aria-pressed",String(id===role));
          button.onclick=()=>{role=id;selected=0;renderSlots(button.id);};tabs.append(button);
        }
        grid.append(tabs);
      }
      const slots=document.createElement("div");slots.className="skill-slots";slots.setAttribute("aria-label","Слоты билда");
      for(const [i,id] of loadout.entries()){
        const node=UI.tile(id,role,"Слот "+(i+1)+" · "+(names.get(id)??"Пусто"),true);
        node.classList.add("skill-slot");node.id="build-slot-"+i;node.setAttribute("aria-pressed",String(i===selected));
        const tag=document.createElement("span");tag.textContent=i+1;node.append(tag);
        node.onclick=()=>{selected=i;renderSlots(node.id);};slots.append(node);
      }
      const heading=document.createElement("div"),label=document.createElement("span"),clear=document.createElement("button");
      heading.className="picker-header";label.textContent="Слот "+(selected+1);
      clear.className="flat";clear.textContent="Снять";clear.disabled=!loadout[selected];
      clear.onclick=()=>{loadout[selected]=null;renderSlots("build-slot-"+selected);};heading.append(label,clear);
      const picker=document.createElement("div"),details=document.createElement("div");
      picker.className="skill-picker";details.className="skill-readout";
      const describe=skill=>{
        const title=document.createElement("strong"),desc=document.createElement("p");
        title.textContent=skill?.name??"Свободный слот";
        desc.textContent=skill?.description??"Выберите значок навыка, чтобы занять слот.";
        details.replaceChildren(title,desc);
      };
      const current=choices.find(skill=>skill.id===loadout[selected]);describe(current);
      for(const skill of choices){
        const item=document.createElement("div"),caption=document.createElement("small");
        item.className="skill-choice";caption.textContent=skill.name;
        const node=UI.tile(skill.id,role,skill.name,true);node.id="pick-"+skill.id;
        node.setAttribute("aria-pressed",String(skill.id===loadout[selected]));
        node.disabled=loadout.includes(skill.id)&&skill.id!==loadout[selected];
        item.onmouseenter=()=>describe(skill);item.onmouseleave=()=>describe(current);node.onfocus=()=>describe(skill);
        node.onclick=()=>{loadout[selected]=skill.id;renderSlots(node.id);};
        item.append(node,caption);picker.append(item);
      }
      if(role==="killer"&&E.upgrades[kind])grid.append(choicePicker("Улучшение · "+E.hunterName(kind),E.upgrades[kind],upgrades[kind],value=>{upgrades[kind]=value;},true));
      grid.append(slots,heading,picker,details);
      if(role==="survivor")grid.append(itemPicker(item,value=>{item=value;}));
      grid.append(note);
      if(focus)grid.querySelector("#"+focus)?.focus({preventScroll:true});
    }
    $("modalText").append(grid);renderSlots();
    async function submit(){
      const button=$("modalButtons").querySelector("button");button.disabled=true;note.hidden=true;
      try{await saveProfile(E.profile({...profile,builds,item,upgrades}));exit();}
      catch(error){note.hidden=false;note.textContent=error.message;button.disabled=false;}
    }
  }
  function openProfile(){
    const close=closeDialog;
    let submit;
    dialog("Профиль",[],[["Сохранить",()=>submit(),true],["Билд",()=>openBuild(network?(network.id?"survivor":"killer"):null,openProfile),false],["Назад",close,false]]);
    settingsBack=close;
    const layout=document.createElement("div"),fields=document.createElement("div");
    layout.className="profile-layout";
    preparePortrait();
    const hero=document.createElement("select"),name=document.createElement("input"),note=document.createElement("p");
    const field=(title,control)=>{
      const label=document.createElement("label"),caption=document.createElement("span");
      caption.textContent=title;label.append(caption,control);fields.append(label);
    };
    heroNames.forEach((value,i)=>{
      const option=document.createElement("option");option.value=String(i);option.textContent=value;hero.append(option);
    });
    hero.value=String(profile.hero??0);
    let modelMode=0,item=profile.item;
    const modelToggle=document.createElement("button");
    modelToggle.className="flat";modelToggle.type="button";modelToggle.textContent="Посмотреть Нечто";
    const drawPreview=portraitDrag(()=>modelMode===0?Number(hero.value):-modelMode);
    hero.onchange=()=>{modelMode=0;modelToggle.textContent="Посмотреть Нечто";drawPreview();};
    modelToggle.onclick=()=>{
      modelMode=(modelMode+1)%5;
      modelToggle.textContent=["Посмотреть Нечто","Посмотреть Прототипа","Посмотреть Мать","Посмотреть Принца","Вернуться к выжившему"][modelMode];
      drawPreview();
    };
    name.type="text";name.maxLength=40;name.value=profile.nickname;name.placeholder="Имя персонажа";
    note.setAttribute("role","status");
    field("Выживший",hero);field("Ник в матче",name);if(profileRenderer)fields.append(modelToggle);fields.append(note);
    if(profileRenderer)layout.append(profileCanvas);
    layout.append(fields);$("modalText").append(layout,itemPicker(item,value=>{item=value;}));
    hero.onchange();hero.focus();
    submit=async()=>{
      const next=E.profile({...profile,hero:Number(hero.value),nickname:name.value,item});
      const save=$("modalButtons").querySelector("button");
      save.disabled=true;
      try{
        await saveProfile(next);close();
      }catch(error){note.textContent=error.message;save.disabled=false;}
    };
    name.onkeydown=event=>{if(event.key==="Enter"&&!$("modalButtons").querySelector("button").disabled)submit();};
  }
  function refreshFullscreenLabel(){
    const button=$("fullscreenSetting");
    if(button)button.textContent=(desktop?nativeFullscreen:document.fullscreenElement)?"Выйти из полноэкранного режима":"На весь экран";
  }
  document.addEventListener("fullscreenchange",refreshFullscreenLabel);
  if(desktop){
    desktop.addEventListener("message",event=>{
      if(!["shift:fullscreen:on","shift:fullscreen:off"].includes(event.data))return;
      nativeFullscreen=event.data==="shift:fullscreen:on";refreshFullscreenLabel();
    });
    desktop.postMessage("shift:fullscreen:query");
  }
  const comfort={scale:100,heart:true};
  try{
    const c=JSON.parse(localStorage.getItem("ww.comfort"));
    if(Number.isFinite(c?.scale))comfort.scale=Math.max(70,Math.min(140,c.scale));
    if(typeof c?.heart==="boolean")comfort.heart=c.heart;
  }catch{}
  function applyComfort(){
    hud.style.setProperty("--hud-scale",comfort.scale/100);
    hud.classList.toggle("big-hud",comfort.scale>115);
  }
  applyComfort();
  function openSettings(back){
    dialog("Настройки",[],[["Назад",back,true]],"settings");
    settingsBack=back;
    const host=$("modalText"),nav=document.createElement("div"),panels=[];
    nav.className="ww-tabs";nav.setAttribute("role","tablist");nav.setAttribute("aria-label","Разделы настроек");
    host.append(nav);host.scrollTop=0;
    const sections=[
      ["controls","Управление","M2 5h20v14H2z M6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 16h8"],
      ["video","Графика","M2 4h20v13H2z M8 21h8m-4-4v4M5 13l4-4 3 3 3-4 4 5"],
      ["sound","Звук","M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6M19 6q6 6 0 12"],
      ["comfort","Удобство","M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"]
    ];
    function select(i,focus){
      bindTarget=null;updateBindings?.();
      panels.forEach(([b,p],j)=>{
        b.setAttribute("aria-selected",String(j===i));b.tabIndex=j===i?0:-1;p.hidden=i!==j;
      });
      if(focus)panels[i][0].focus({preventScroll:true});
    }
    for(const [i,[key,name,path]] of sections.entries()){
      const tab=document.createElement("button"),pane=document.createElement("section");
      tab.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
      tab.append(name);tab.id="tab-"+key;pane.id="panel-"+key;pane.className="ww-settings";
      tab.setAttribute("role","tab");tab.setAttribute("aria-controls",pane.id);
      pane.setAttribute("role","tabpanel");pane.setAttribute("aria-labelledby",tab.id);
      tab.onclick=()=>select(i,true);tab.onkeydown=e=>{
        const to={ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4,Home:0,End:3}[e.key];
        if(to!==undefined){e.preventDefault();select(to,true);}
      };
      nav.append(tab);host.append(pane);panels.push([tab,pane]);
    }
    const [controls,video,levels,access]=panels.map(a=>a[1]);
    function range(panel,id,title,min,max,step,current,change){
      const row=document.createElement("label"),caption=document.createElement("span");
      const value=document.createElement("output"),input=document.createElement("input");
      row.className="setting-row";caption.textContent=title;
      Object.assign(input,{id,type:"range",min,max,step,value:Math.round(current)});
      input.setAttribute("aria-label",title);
      const sync=()=>{
        value.value=input.value+"%";
        input.style.setProperty("--filled",100*(+input.value-min)/(max-min)+"%");
      };
      input.oninput=()=>{sync();change(+input.value);};
      sync();row.append(caption,value,input);panel.append(row);
    }
    range(controls,"sensitivity","Чувствительность мыши",25,300,5,sensitivity*100,v=>{
      sensitivity=v/100;saveSetting(settingsKey,sensitivity);
    });
    showBindings(controls);
    for(const [id,title,min] of [["brightness","Яркость",60],["gamma","Гамма",60],["ink","Обводка",0],["grade","Цветокоррекция",0]]){
      range(video,"picture-"+id,title,min,170,5,picture[id]*100,v=>{picture[id]=v/100;saveSetting("shift.picture",picture);});
    }
    const display=document.createElement("div"),fullscreen=document.createElement("button"),notice=document.createElement("p");
    display.className="setting-row";fullscreen.className="role";
    fullscreen.id="fullscreenSetting";
    notice.setAttribute("role","status");
    fullscreen.onclick=async()=>{
      try{
        if(desktop){desktop.postMessage("shift:fullscreen:toggle");notice.textContent="";return;}
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
        refreshFullscreenLabel();notice.textContent="";
      }catch{notice.textContent="Не удалось переключить режим экрана.";}
    };
    display.append(fullscreen,notice);
    video.append(display);refreshFullscreenLabel();
    for(const [key,title] of [["master","Общая громкость"],["effects","Эффекты"],["music","Музыка"]]){
      range(levels,"volume-"+key,title,0,100,1,volume[key]*100,v=>{
        volume[key]=v/100;soundscape?.volume(volume);saveSetting("shift.volume",volume);
      });
    }
    range(access,"hudScale","Масштаб интерфейса в матче",70,140,5,comfort.scale,v=>{
      comfort.scale=v;applyComfort();saveSetting("ww.comfort",comfort);preview();
    });
    const toggle=document.createElement("button"),hint=document.createElement("p"),sample=document.createElement("div");
    toggle.id="visualHeartbeat";toggle.setAttribute("role","switch");
    toggle.innerHTML="<span>Визуальное сердцебиение</span><b></b>";
    hint.textContent="Сердце видно только вам. Чем ближе контроллер, тем сильнее пульс. В погоне он максимальный.";
    sample.className="pulse-example";sample.setAttribute("aria-hidden","true");
    const mock=teamRows[0].row.cloneNode(true);
    mock.className="hud-panel member self";mock.querySelector("b").textContent=heroNames[profile.hero]??"Вера";
    const mockImg=mock.querySelector("img");mockImg.removeAttribute("src");
    const icon=UI.icon("profile");mockImg.replaceWith(icon);
    mock.querySelector("small").replaceChildren(UI.icon("healthy"));mock.dataset.condition="healthy";
    mock.querySelectorAll(".used").forEach(i=>i.classList.remove("used"));
    const heart=$("pulseHeart").cloneNode(true);heart.removeAttribute("id");sample.append(mock,heart);
    function preview(){
      toggle.setAttribute("aria-checked",String(comfort.heart));
      toggle.querySelector("b").textContent=comfort.heart?"Вкл":"Выкл";
      sample.style.setProperty("--sample-scale",comfort.scale/100);
      heart.style.visibility=comfort.heart?"visible":"hidden";
    }
    toggle.onclick=()=>{comfort.heart=!comfort.heart;saveSetting("ww.comfort",comfort);preview();};
    access.append(toggle,hint,sample);preview();select(0,true);
  }
  function dialog(title,paragraphs,actions,pane="standard"){
    settingsBack=null;bindTarget=null;modal.dataset.pane=pane;
    $("modalTitle").textContent=title;
    $("modalText").replaceChildren(...paragraphs.map(text=>{
      const p=document.createElement("p");p.textContent=text;return p;
    }));
    $("modalButtons").replaceChildren(...actions.map(([label,execute,main])=>{
      const b=document.createElement("button");b.className=main?"primary":"flat";b.textContent=label;b.onclick=execute;return b;
    }));
    modal.hidden=false;
    $("modalButtons").querySelector("button")?.focus({preventScroll:true});
  }
  const wheel=$("gestureWheel"),choices=Array.from(wheel.querySelectorAll(".gestureChoice"));
  let cursorX=0,cursorY=0,selection=0,gesture=0,gestureSeq=0;
  function steerWheel(dx,dy){
    cursorX+=dx;cursorY+=dy;
    const d=Math.hypot(cursorX,cursorY),r=wheel.clientWidth*.44;
    if(d>r){cursorX*=r/d;cursorY*=r/d;}
    selection=d<r*.22?0:Math.abs(cursorX)>Math.abs(cursorY)?cursorX>0?2:4:cursorY<0?1:3;
    choices.forEach((v,i)=>v.classList.toggle("selected",selection===i+1));
    $("gestureCursor").style.marginLeft=cursorX+"px";
    $("gestureCursor").style.marginTop=cursorY+"px";
    $("gestureCenter").textContent=selection?labelKey("emotes"):"×";
  }
  function closeWheel(commit=false){
    if(wheel.hidden)return;
    wheel.hidden=true;
    if(commit&&selection&&playerId>0&&watching===null&&!paused&&simulation.players[playerId].status==="up"){
      gesture=selection;gestureSeq++;
    }
    selection=cursorX=cursorY=0;
  }
  function clearInput(){closeWheel();if(held("aim")||held("breach"))aimRelease++;keys.clear();drag=false;}
  function releaseMouse(){if(document.pointerLockElement===canvas)document.exitPointerLock();clearInput();}
  function captureMouse(){
    if(touch||document.pointerLockElement||!canvas.requestPointerLock)return;
    try{const attempt=canvas.requestPointerLock();if(attempt?.catch)attempt.catch(()=>{});}catch{}
  }
  function openGuide(){
    dialog("Гайд",[
      "Риски под ником показывают число изоляций. Когда все оставшиеся выжившие заперты, контроллер сразу побеждает.",
      "Когда остаётся один выживший, открывается люк. К нему можно доползти. Нажмите "+labelKey("use")+", чтобы сбежать. Контроллер может удерживать ту же клавишу и закрыть люк, тогда заработают шлюзы.",
      "Выжившие запускают пять реле и открывают шлюзы. По умолчанию WASD — движение, E — действие, Shift — шаг. Tab — состав матча, Esc — сила контроллера и выход.",
      "Короткое нажатие ЛКМ — быстрый удар. Для длинного выпада удерживайте ЛКМ и ведите цель камерой. Отпустите кнопку, чтобы завершить выпад раньше.",
      "Нажмите "+labelKey("use")+" рядом с лежащим выжившим, чтобы поднять его за 2 с. Ослепление фонариком при подъёме или переноске освобождает пленника.",
      "Удерживайте "+labelKey("crouch")+" для приседания. Зажмите "+labelKey("emotes")+", выберите жест мышью и отпустите. Можно продолжать движение.",
      "Радиус террора — 32 м. У Падшего Принца — 40 м. Гул открытого люка слышен в пределах 16 м.",
      "Падший Принц · Проклятый меч",...powers.prince.lines,
      "Нечто. ЛКМ — выпад щупальцем, направление можно менять камерой. Удерживайте ПКМ 0,8 с и подтвердите ЛКМ. Первый импульс проносит Нечто на 13,2 м, повторный — на 8 м. После первого рывка без попадания на повтор даётся 1,5 с. Попадание завершает серию. Откат — 10 с.",
      "Нечто перескакивает через окно и ломает сброшенную паллету на пути импульса. После серии оно замедляется на 20% на 1 с.",
      "Прототип. ЛКМ — выпад проводами. ПКМ поднимает ракетницу за 0,8 с, ЛКМ запускает ракету со скоростью 60 м/с. Откат — 8 с. При взводе и в течение 1 с после выстрела Прототип движется на 20% медленнее. При попадании по выжившему замедление сменяется на 60% на 1,8 с.",
      "После посадки выжившего в изолятор Прототип получает пробивную ракету. Зажмите Q и подтвердите ЛКМ. Она оставляет проход во внутренней стене или перекрытии. Пол под реле укреплён.",
      "Мать. Зажмите ПКМ и наведитесь на стену в пределах 15 м. Когда она готова, подтвердите ЛКМ. На стене снова наведитесь, теперь на точку приземления, и подтвердите ЛКМ после подготовки. Если прыжок ранит выжившего, Мать протирает клешни и движется на 60% медленнее в течение 1,8 с. Выживший стряхивает паутину, удерживая ЛКМ пять секунд.",
      "Когда вас несут, удерживайте E. За 16 секунд вы вырветесь.",
      "В билде контроллера можно выбрать одно улучшение. Доступные варианты зависят от выбранного контроллера.",
      "Выберите предмет в профиле или билде перед матчем. Удерживайте назначенную кнопку предмета (по умолчанию ПКМ). Аптечка лечит раненого рядом или вас, если рядом нет цели."
    ],[["Закрыть",closeDialog,true]]);
  }
  function begin(id,round,isLocal,lock){
    if(!renderer){
      dialog("Сцена недоступна",[fallbackMessage],[["Закрыть",()=>{modal.hidden=true;},true]]);
      return;
    }
    deathStart=null;$("lastLight").hidden=true;resultShown=false;lastHeartbeat=-10;$("pulseAnchor").hidden=true;
    gestureSeq=gesture=0;recallPress=0;usePress=0;strikePress=0;confirmPress=0;aimRelease=0;skillPress=0;skillRelease=0;
    playerId=id;simulation=round;local=isLocal;paused=false;watching=null;lastEvent=0;lastHud=0;lastMarkers=0;
    drawScale=1;frameMean=1/60;scaleChecked=performance.now()/1000;
    $("dispatch").replaceChildren();
    look.yaw=round.players[id].cameraYaw??round.players[id].yaw;look.pitch=id?-.19:round.players[0].blade?0:-.02;noticeUntil=0;
    clearInput();hud.hidden=false;lobby.hidden=true;modal.hidden=true;
    executionSeen=null;if(soundscape)soundscape.executionCue=null;$("executionOverlay").hidden=true;
    message(round.map==="house"?"Дом на отшибе":round.map==="west"?"Сухой Ручей":"Насосная станция · Центральный склад",performance.now()/1000+Math.max(0,-round.time));
    buildStageRole=null;if(lock)captureMouse();
  }
  function startSolo(id){
    enableAudio();
    if(network)leaveRoom(false);
    const choices=Object.keys(E.hunters);
    const killer=id?choices[Math.floor(Math.random()*choices.length)]:$("soloKiller").value;
    begin(id,E.beginMatch([id],undefined,undefined,{[id]:profile},killer),true,true);
  }
  function canIdentifyKiller(){return playerId===0||simulation.killerRevealed===true;}
  function pauseMatch(){
    if(!paused){paused=true;soundscape?.stopWorld();releaseMouse();}
  }
  function menu(){
    if(playerId===null){
      if(!modal.hidden)(settingsBack??closeDialog)();
      else stageBack();
      return;
    }
    if(simulation.execution&&!simulation.result)return;
    if(settingsBack){settingsBack();return;}
    if(!modal.hidden&&modal.dataset.pane==="power"){resume();return;}
    if(!simulation.result)showPower();
  }
  function scoreMenu(){
    if(playerId===null||simulation.result||simulation.execution)return;
    if(!modal.hidden&&modal.dataset.pane==="score"){resume();return;}
    showScore();
  }
  function showPower(){
    pauseMatch();
    dialog("Сила контроллера",[],[
      ["Продолжить",resume,true],["Настройки",()=>openSettings(showPower),false],["Выйти из матча",confirmLeave,false]
    ],"power");
    const contents=document.createElement("div");contents.className="power-grid";contents.id="powerGrid";
    $("modalText").append(contents);refreshPower();
  }
  function confirmLeave(){
    dialog("Покинуть матч?",[],[["Выйти",showLobby,true],["Вернуться",showPower,false]]);
    settingsBack=showPower;
  }
  function refreshPower(){
    const contents=$("powerGrid");if(!contents)return;
    const type=simulation.killer;
    const signature=type+"/"+(playerId===0?simulation.players[0].upgrade:"");
    if(contents.dataset.revealed===signature)return;
    contents.dataset.revealed=signature;
    const copy=document.createElement("div"),art=document.createElement("div");
    copy.className="power-copy";art.className="power-art";contents.replaceChildren(copy,art);
    const title=document.createElement("strong");
    title.textContent=E.hunterName(type)+" · "+powers[type].title;copy.append(title);
    for(const text of powers[type].lines){const paragraph=document.createElement("p");paragraph.textContent=text;copy.append(paragraph);}
    if(playerId===0){
      const upgrade=E.upgradeInfo(type,simulation.players[0].upgrade);
      if(upgrade){
        const name=document.createElement("strong"),description=document.createElement("p");
        name.textContent=upgrade.name;description.textContent=upgrade.description;copy.append(name,description);
      }
      const shortcut=document.createElement("p");
      shortcut.textContent=labelKey("aim")+" · подготовка, "+labelKey("strike")+" · подтверждение"+
        (type==="prototype"?" · "+labelKey("breach")+" · пробивной заряд":"");copy.append(shortcut);
    }
    preparePortrait();if(profileRenderer){art.append(profileCanvas);portraitDrag(()=>portraitFor(type),true)();}
  }
  function showScore(){
    pauseMatch();
    dialog("Состав матча",[],[
      ["Продолжить",resume,true],["Настройки",()=>openSettings(showScore),false]
    ],"score");
    const map=document.createElement("p"),table=document.createElement("table"),body=table.createTBody();
    map.className="match-map";map.textContent=maps[simulation.map];
    table.className="match-table";body.id="matchRows";
    const head=table.createTHead().insertRow();
    for(const label of ["Игрок","Роль","Состояние","Пинг"]){const th=document.createElement("th");th.textContent=label;th.scope="col";head.append(th);}
    $("modalText").append(map,table);refreshScore();
  }
  function refreshScore(){
    const body=$("matchRows");if(!body)return;
    const known=canIdentifyKiller(),pings=network?.pings;
    const rows=simulation.players.map(player=>({
      name:player.id||known?player.name:"В тумане",role:player.id?"Выживший":known?E.hunterName(simulation.killer):"Контроллер",
      status:player.id?(player.status==="up"&&player.hp===1?"Ранен":stateNames[player.status]):"—",
      ping:player.bot?"—":local?"0 мс":Number.isInteger(pings?.[player.id])?pings[player.id]+" мс":"…",bot:player.bot,own:player.id===playerId
    }));
    const signature=JSON.stringify(rows);if(body.dataset.rows===signature)return;
    body.dataset.rows=signature;body.replaceChildren();
    for(const data of rows){
      const row=body.insertRow(),name=row.insertCell();name.className="match-name";name.title=data.name;
      if(data.bot)name.append(UI.icon("bot"));
      name.append(data.name+(data.own?" · вы":""));
      for(const field of ["role","status","ping"])row.insertCell().textContent=data[field];
    }
  }
  function resume(){paused=false;modal.hidden=true;if(!simulation.result)captureMouse();}
  function showLobby(){
    deathStart=null;$("lastLight").hidden=true;
    if(network)leaveRoom(true);
    soundscape?.stopWorld();releaseMouse();playerId=null;watching=null;simulation=preview;paused=false;previewDrawn="";
    showPage("home");lobby.hidden=false;hud.hidden=true;modal.hidden=true;$("blindEffect").hidden=true;$("executionOverlay").hidden=true;executionSeen=null;
  }
  function endGame(){
    soundscape?.stop();releaseMouse();paused=true;
    const winner=simulation.result.escaped;
    const own=simulation.players[playerId];
    resultShown=true;
    const locked=simulation.result.reason==="isolation";
    const title=locked?"Победа контроллера":playerId===0?(winner===0?"Станция под контролем":"Эвакуация завершена"):
      own.status==="escaped"?"Вы эвакуировались":"Матч окончен";
    const time=clock(simulation.result.time);
    dialog(title,[...(locked?["Все оставшиеся выжившие в изоляторах."]:[]),"Эвакуировались "+winner+" из 4. Продолжительность матча — "+time+"."],
      local?[["Новый матч",()=>startSolo(playerId),true],["В меню",showLobby,false]]:
        [["В меню",showLobby,true]]);
  }
  function selectWatcher(){
    const choices=simulation.players.filter(p=>p.id>0&&p.id!==playerId&&!["escaped","out"].includes(p.status));
    if(!choices.length){watching=0;return;}
    const current=choices.findIndex(p=>p.id===watching);
    watching=choices[(current+1)%choices.length].id;
    look.yaw=simulation.players[watching].cameraYaw??simulation.players[watching].yaw;look.pitch=watching?-.19:-.02;
  }
  function clock(value){
    const t=Math.max(0,Math.ceil(value));return Math.floor(t/60)+":"+String(t%60).padStart(2,"0");
  }
  function input(){
    const active=!paused&&modal.hidden&&!simulation.execution&&simulation.time>=0;
    const has=action=>active&&held(action);
    return E.input({yaw:look.yaw,pitch:look.pitch,move:Number(has("forward"))-Number(has("back")),
      strafe:Number(has("right"))-Number(has("left")),use:has("use"),walk:has("walk"),crouch:has("crouch"),recallPress,gesture,gestureSeq,
      aim:playerId===0&&has("aim"),itemHeld:playerId>0&&has("aim"),breachAim:playerId===0&&has("breach"),strikeHeld:playerId===0&&has("strike"),brush:playerId>0&&has("strike"),strikePress,confirmPress,aimRelease,skillHeld:has("skill"),skillPress,skillRelease});
  }
  function message(text,t){
    $("notice").textContent=text;$("notice").hidden=false;noticeUntil=t+3.1;
  }
  function playTone(freq,length=.13,gain=.08,kind="sine"){
    if(!sound||!audio||audio.state!=="running")return;
    const time=audio.currentTime,osc=audio.createOscillator(),level=audio.createGain();
    osc.type=kind;osc.frequency.value=freq;level.gain.setValueAtTime(gain,time);
    level.gain.exponentialRampToValueAtTime(.0001,time+length);
    osc.connect(level);level.connect(soundscape.effectsBus);osc.start(time);osc.stop(time+length);
  }
  const alertNames={repair:"Реле заведено",fastWindow:"Прыжок в окно",pallet:"Доска сброшена",
    fastPallet:"Прыжок через доску",isolate:"Посадка в изолятор"};
  const dispatchIcons={
    hatchOpen:"M3 19h18l-3-7H6z M6 12V4l12-2v10 M12 11V5m-3 3 3-3 3 3",
    hatchClosed:"M2 19h20l-4-7H6z M12 2v8M8 6l4 4 4-4 M9 16h6",
    power:"M14 1 4 14h7l-1 9 10-13h-7z",
    out:"M6 17Q0 14 4 7Q7 1 14 3Q22 4 21 12Q21 15 18 17V21H6Z M9 11a1 1 0 1 0 0 .1 M16 11a1 1 0 1 0 0 .1 M10 18v3m4-3v3",
    steel:"M12 2 9 7v9h6V7z M5 13l4 3h6l4-3 M12 16v6"
  };
  function dispatch(type,label,t){
    const row=document.createElement("div");row.dataset.end=t+4;
    row.innerHTML='<svg viewBox="0 0 24 24"><path d="'+dispatchIcons[type]+'"/></svg>';
    const name=document.createElement("span");name.textContent=label;row.append(name);
    $("dispatch").append(row);
  }
  function events(round,player,t){
    for(const row of Array.from($("dispatch").children))if(t>+row.dataset.end)row.remove();
    for(const entry of round.events){
      if(entry.id<=lastEvent)continue;
      lastEvent=entry.id;
      if(round.time-entry.time>1.8)continue;
      const nameLocal=round.players[entry.a]?.name||"Игрок";
      const names={hatchOpen:"Открылся люк",hatchClosed:"Люк закрыт",steel:"Гнев тьмы заряжен",hatchExit:nameLocal+" сбегает через люк",repair:"Реле настроено",power:"Шлюзы под напряжением",gate:"Один из шлюзов открыт",
        hold:nameLocal+" в изоляторе",rescue:nameLocal+" снова в строю",exit:nameLocal+" покидает станцию",
        out:nameLocal+" погибает",struggle:nameLocal+" вырывается"};
      if(dispatchIcons[entry.type]){
        dispatch(entry.type,names[entry.type],t);
        if(sound&&!paused&&!document.hidden&&audio?.state==="running")soundscape.signal(entry.type);
      }else if(names[entry.type]&&!alertNames[entry.type]&&entry.type!=="hold")message(names[entry.type],t);
      if((entry.type==="wrath"||entry.type==="catchBlade")&&sound&&!paused&&audio?.state==="running")
        soundscape.princeImpact(entry,round.players[watching??player.id],watching===null?look.yaw:round.players[watching].yaw);
      if(entry.type==="power"){playTone(315,.36,.1,"triangle");playTone(474,.62,.06);}
      if(alertNames[entry.type]&&sound&&!paused&&!document.hidden&&audio?.state==="running")soundscape.alert(entry,round.players[watching??player.id],watching===null?look.yaw:round.players[watching].yaw);
      if(entry.type==="hit"&&entry.a===player.id)playTone(78,.21,.18,"triangle");
      if(entry.type==="hit"&&!player.id){playTone(97,.19,.19,"triangle");playTone(564,.11,.08,"square");}
      if(entry.type==="miss"&&!player.id)playTone(191,.12,.035,"triangle");
      if(entry.type==="struggle"&&(entry.a===player.id||!player.id))playTone(155,.27,.11,"triangle");
      if(entry.type==="break"&&sound&&!paused&&audio?.state==="running"){
        const board=round.terrain.pallets[entry.i],gain=board?Math.max(0,1-E.dist(player,board)/16):0;
        if(gain>0){
          playTone(87,.22,.115*gain,"triangle");
          const n=Math.floor(audio.sampleRate*.24),buffer=audio.createBuffer(1,n,audio.sampleRate),wave=buffer.getChannelData(0);
          for(let k=0;k<n;k++){
            const t=k/audio.sampleRate;
            wave[k]=(Math.random()*2-1)*(Math.exp(-t*47)+.56*Math.exp(-Math.abs(t-.052)*92)+.24*Math.exp(-Math.abs(t-.132)*88));
          }
          const crack=audio.createBufferSource(),filter=audio.createBiquadFilter(),level=audio.createGain();
          filter.type="bandpass";filter.frequency.value=1260;filter.Q.value=.74;
          crack.buffer=buffer;level.gain.value=.45*gain;crack.connect(filter);filter.connect(level);
          level.connect(soundscape.effectsBus);crack.start();
        }
      }
      if(entry.type==="rocket")playTone(entry.breach?157:214,.30,.15,"sawtooth");
      if(entry.type==="skyImpact"&&E.dist(entry,player)<25){playTone(53,.33,.15,"triangle");}
      if(entry.type==="motherImpact"&&E.dist(entry,player)<18)playTone(87,.21,.10,"triangle");
      if(entry.type==="bloodRush"){
        if(sound&&!document.hidden&&audio?.state==="running")soundscape.roar(round.killer);
        if(!player.id)message("Кровавый порыв",t);
      }
      if(entry.type==="motherDrop"&&E.dist(entry,player)<12)playTone(182,.12,.036,"triangle");
      if(entry.type==="blind"){
        if(!player.id)playTone(1160,.30,.055,"sine");
        if(entry.a===player.id)message("Контроллер ослеплён",t);
      }
      if(entry.type==="webPoison"&&entry.a===player.id)message("Паучий яд нанёс ранение",t);
      if(entry.type==="webClear"&&entry.a===player.id)message("Паутина снята",t);
      if(entry.type==="blastModule"&&(!player.id||E.dist(round.terrain.relays[entry.i],player)<17)){
        playTone(104,.44,.17,"triangle");playTone(480,.18,.08,"square");
      }
      if(entry.type==="rocketImpact")playTone(66,.24,.14,"triangle");
      if(entry.type==="breachAmmo"&&player.id===0)message("Получена пробивная ракета",t);
      if(entry.type==="pulse2")playTone(188+Math.min(5,(entry.step??2)-2)*24,.31,.095,"triangle");
      if(entry.type==="pulse")playTone(121,.45,.075,"triangle");
    }
    if(t>noticeUntil)$("notice").hidden=true;
  }
  function updatePulse(round,player,t,audible){
    const heart=$("pulseAnchor");
    const level=paused||watching!==null||document.hidden?0:E.heartbeatStrength(round,player);
    if(!level){heart.hidden=true;lastHeartbeat=-10;return;}
    const period=1.16-.74*level;
    if(t-lastHeartbeat>=period){
      lastHeartbeat=t;
      if(audible&&soundscape)soundscape.strongHeartbeat(.08+.92*level*level);
    }
    const point=comfort.heart?renderer.chestPoint():null;
    heart.hidden=!point;
    if(!point)return;
    const age=t-lastHeartbeat;
    const bump=(at,width)=>Math.exp(-(((age-at)/width)**2));
    const beat=bump(.045,.044)+.64*bump(.172,.046);
    heart.style.left=point[0]+"px";heart.style.top=point[1]+"px";
    heart.style.width=point[2]+"px";
    heart.style.opacity=String(Math.min(.96,(.26+.44*level+.26*beat)*Math.min(1,level*8)));
    heart.style.transform="translate(-50%,-50%) scale("+(.90+level*.12+beat*(.21+level*.13))+")";
  }
  function compactIcon(el,name,label,value=""){
    const key=name+"/"+label+"/"+value;
    if(el.dataset.symbol===key)return;
    el.dataset.symbol=key;el.dataset.glyph=name;
    el.setAttribute("aria-label",label);el.title=label;
    el.replaceChildren(UI.icon(name));
    if(value)el.append(document.createTextNode(value));
  }
  function drawHud(round,player,t){
    updateHudPortraits();
    $("isolationCount").textContent=round.isolations??round.players.slice(1).reduce((total,actor)=>total+actor.stages,0);
    const onlineCount=round.relays.filter(it=>it.online).length;
    $("side").textContent=player.id?"ВЫЖИВШИЙ":E.hunterName(round.killer).toUpperCase();
    const objective=round.powered?(player.id?"Откройте шлюзы":"Защитите шлюзы"):"Реле";
    compactIcon($("objective"),round.powered?"gate":"relay",objective,round.powered?objective:onlineCount+" / "+E.config.repairGoal);
    $("hatchStatus").hidden=!round.hatch?.open;
    $("hatchStatus").textContent=player.id?"ЛЮК ОТКРЫТ":"ЗАКРОЙТЕ ЛЮК";
    for(let i=0;i<pipRows.length;i++)pipRows[i].classList.toggle("on",i<onlineCount);
    $("timing").hidden=round.remaining===null;$("timing").textContent=round.remaining===null?"":clock(round.remaining);
    for(let i=0;i<teamRows.length;i++){
      const target=round.players[i+1],item=teamRows[i];
      item.row.style.setProperty("--member",target.color);
      item.row.classList.toggle("self",player.id===target.id);
      const chased=round.chaseTarget===target.id;
      item.row.classList.toggle("chased",chased);
      const portrait=hudPortraits[target.hero];
      if(portrait&&item.portrait.src!==portrait)item.portrait.src=portrait;
      const hurt=target.hp===1&&target.status==="up",web=target.webbed&&target.status==="up";
      const condition=hurt?"Ранен":stateNames[target.status];
      const status=({up:hurt?"hurt":"healthy",held:"isolation",carried:"profile",escaped:"gate",out:"out",down:"down"})[target.status]||"healthy";
      const remaining=target.status==="held"?String(Math.max(0,Math.ceil(target.detention)))+" с":"";
      const summary=condition+(web?" · Паутина":"")+(chased?" · В погоне":"")+" "+remaining;
      item.row.setAttribute("aria-label",target.name+" · "+summary);
      item.row.dataset.condition=status;
      item.name.textContent=target.name;
      for(let j=0;j<item.bars.children.length;j++)item.bars.children[j].classList.toggle("used",j<target.stages);
      compactIcon(item.state,status,summary,remaining);
      if(web&&item.state.childElementCount===1)item.state.prepend(UI.icon("web"));
    }
    const kit=$("kitStatus");
    let title,info;
    if(player.status==="carried"){
      title="Вырывание";info="Удерживайте "+labelKey("use")+" · "+Math.max(1,Math.ceil(E.config.struggleTime-player.struggle))+" с";
    }else if(player.mother){
      const m=player.mother,cfg=E.config.mother,wipe=player.wipeUntil-round.time;
      const charge=m.perch?cfg.dropPrepare:cfg.wallPrepare,cooldown=Math.ceil(m.readyAt-round.time);
      title=m.perch?"Мать · на стене":"Паучий прыжок";
      info=wipe>0?(player.recovery?.type==="clawWipe"?"Протирание клешней · ":"Слизывание крови · ")+wipe.toFixed(1).replace(".",",")+" с":
        player.carry!==null?"Подойдите к изолятору":m.flight?(m.flight.end.mode==="drop"?"Прыжок вниз":"Прыжок на стену"):
        cooldown>0?"Откат · "+cooldown+" с":m.charge>=charge-1e-8?labelKey("strike")+" · подтвердить":m.charge>0?"Подготовка · "+Math.floor(m.charge/charge*100)+"%":
        labelKey("aim")+(m.perch?" · выбрать точку приземления":" · навестись на стену");
    }else if(player.blade){
      const b=player.blade,remaining=Math.max(0,b.ready-round.time),rage=b.count===4;
      title=rage?"Гнев тьмы":"Проклятый меч";
      info=b.snatch?"Захват":b.mode==="slam"?"Удар о землю":b.mode==="landed"?"Оглушение":b.mode==="catch"?"Осмотр меча":b.mode==="wind"?"Бросок":b.mode==="pull"?"Притяжение":b.mode==="back"?"Возвращение":b.mode!=="hand"?
        (remaining>0?"Возврат · "+remaining.toFixed(1)+" с":labelKey("crouch")+" · вернуть"):
        player.carry!==null?"К изолятору":b.aim?labelKey("strike")+(rage?" · раскол":" · бросок"):
        b.rest>round.time?"Восстановление":labelKey("aim")+(rage?" · Гнев тьмы":" · меч");
      info+="  "+b.count*25+"%";
    }else if(!player.id){
      const proto=round.killer==="prototype";
      title=player.carry===null?(proto?"Ракетница":"Импульс"):"Несёте пленника";
      const rest=Math.max(0,Math.ceil((proto?player.rocketReady:player.pulseReady)-round.time));
      const follow=player.followupUntil-round.time,wiping=player.wipeUntil-round.time;
      info=wiping>0?(player.recovery?.type==="barrelShake"?"Встряхивание ствола · ":proto?"Стряхивание · ":"Протирание · ")+wiping.toFixed(1).replace(".",",")+" с":
        player.carry!==null?"Подойдите к изолятору":
        player.attackMode.startsWith("pulse")?"Рывок "+player.pulseStep+" / "+E.pulseLimit(player):
        player.pulseCharge>0?(player.pulseCharge>=E.config.pulseWindup-1e-8?labelKey("strike")+" · подтвердить":
          "Подготовка · "+Math.floor(player.pulseCharge/E.config.pulseWindup*100)+"%"):
        follow>0?labelKey("aim")+" · рывок "+(player.pulseStep+1)+" / "+E.pulseLimit(player)+" · "+follow.toFixed(1).replace(".",",")+" с":
        rest?rest+" с до готовности":labelKey("aim")+" · удерживайте";
      if(proto&&player.breachAmmo)info+=" · "+labelKey("breach")+" пробивных: "+player.breachAmmo;
    }else if(watching!==null){
      title="Наблюдение";info=labelKey("spectate")+" · сменить игрока";
    }else{
      title=player.boostUntil>round.time&&player.status==="up"?"Ускорение ×1,5":player.hp===2?"В строю":player.status==="up"?"Ранение":stateNames[player.status];
      info=player.status==="held"?"Дождитесь спасения":player.status==="down"?
        "Можно ползти · "+Math.max(0,Math.ceil(player.bleed))+" с":"Изоляции "+player.stages+" / "+E.config.maxIsolations;
    }
    if(player.id&&player.perk.sprintUntil>round.time&&player.status==="up")title="Перетяжка ×2,5";
    if(player.webbed&&player.status==="up"&&watching===null){
      title="Паутина";
      info=labelKey("strike")+" · стряхнуть"+(player.webClear>0?" · "+Math.floor(player.webClear/E.config.mother.webTime*100)+"%":" · скорость −5%");
    }
    if(player.id&&player.status==="up"&&watching===null){
      if(player.poisonRemaining!=null)info+=" · Яд "+Math.ceil(player.poisonRemaining)+" с"+(round.chaseTarget===player.id?" · пауза":"");
      if(E.webZoneAt(round,player))info+=" · Ловушка −10%";
    }else if(!player.id){
      if(player.upgrade==="secretTactics")info+=" · "+(player.pulseChain===3?"Сбивание готово":"Тактика "+player.pulseChain+" / 3");
      if(player.upgrade==="thousandHits"&&player.pulseChain>0)info+=" · +"+player.pulseChain+" рывков";
      if(player.upgrade==="thinThread"&&E.onWebThread(round,player))info+=" · Нить +7%";
    }
    const marked=player.id&&E.boundVictim(round,player),exposed=player.id&&E.inRift(round,player);
    if(marked||exposed)info=marked?(round.players[0].blade.mode==="pull"?"Притяжение":"Меч · аура видна"):"Раскол · аура видна";
    const upgrade=E.upgradeInfo(round.killer,player.upgrade);
    if(upgrade)title+=" · "+upgrade.name;
    const role=player.id?"survivor":"killer";
    const skills=player.skills.map(id=>E.skills[role].find(skill=>skill.id===id));
    const skillStatus={
      proximity:E.fearActive(round,player)?"активен":player.perk.fearUntil>round.time?Math.ceil(player.perk.fearUntil-round.time)+" с":"вне радиуса",
      sprint:player.perk.sprintUntil>round.time?Math.ceil(player.perk.sprintUntil-round.time)+" с ускорения":player.perk.sprintCooldown>0?Math.ceil(player.perk.sprintCooldown)+" с":"готова",
      lastChance:player.perk.used?"использован":player.hp===1&&round.chaseTarget===player.id?labelKey("skill")+" · рывок":"ранение и погоня",
      combatAid:(player.perk.combatAidReady??0)>round.time?Math.ceil(player.perk.combatAidReady-round.time)+" с":
        E.combatAidTarget(round,player)?"активен · +15% к цели":"ждёт погони",
      betterAlone:"активен · +3% к бегу",
      killstreak:(player.perk.streakUntil??0)>round.time?"активен · "+Math.ceil(player.perk.streakUntil-round.time)+" с":"сбейте выжившего",
      blastModule:(player.perk.blastUntil??0)>round.time?"активен · "+Math.ceil(player.perk.blastUntil-round.time)+" с":"посадите выжившего",
      aid:"активна", lockdown:round.relays.some((_,i)=>E.relayBlocked(round,i))?Math.ceil(Math.max(...round.relays.map(r=>r.blockedUntil??0))-round.time)+" с":"завершена",
      deny:round.killerWindow?.until>round.time?Math.ceil(round.killerWindow.until-round.time)+" с":"готов",
      sky:player.perk.used?"использован":player.perk.aiming?"отпустите "+labelKey("skill"):E.skyReady(round,player)?"удерживайте "+labelKey("skill"):"нужно одно оставшееся реле",
      tokens:"жетоны "+player.perk.tokens,
      vigilance:"активна",lastRush:E.lastRushActive(player)?"активен · +30%":player.stages+" / 2 изоляции",
      bloodRush:E.bloodRushActive(round,player)?Math.ceil(player.perk.bloodUntil-round.time)+" с ускорения":
        player.perk.bloodReady>round.time?Math.ceil(player.perk.bloodReady-round.time)+" с":"готов",
      innerFear:round.players.some(p=>E.innerFearActive(round,p))?"активен":"при починке реле"
    };
    const statusIcon=player.status==="carried"?"profile":watching!==null?"vigilance":!player.id?round.killer:
      player.webbed?"web":player.status==="held"?"isolation":player.status==="down"?"down":
      player.perk.sprintUntil>round.time||player.boostUntil>round.time?"sprint":player.hp===1?"hurt":"healthy";
    if(kit.dataset.title!==title||kit.dataset.info!==info||kit.dataset.glyph!==statusIcon){
      const quiet=!marked&&!exposed&&player.id&&player.status==="up"&&!player.webbed&&watching===null;
      const concise=quiet?(statusIcon==="sprint"?title+"   ":"")+player.stages+" / "+E.config.maxIsolations+
        (info.includes("Ловушка")?"   −10%":""):info.replace("Удерживайте ","").replace(" · удерживайте","").replace(" с до готовности"," с");
      const label=title+" · "+info;
      compactIcon(kit,statusIcon,label);
      if(quiet)kit.append(UI.icon("isolation"));
      kit.append(document.createTextNode(concise));
      kit.dataset.title=title;kit.dataset.info=info;
    }
    const badges=$("hudSkills"),key=role+"/"+player.skills.join("/"),skillHint=$("skillHudHint");
    if(badges.dataset.skills!==key){
      badges.replaceChildren(...skills.map((skill,i)=>{
        const tile=UI.tile(skill?.id,role,skill?.name??"Свободный слот "+(i+1));tile.append(document.createElement("span"));return tile;
      }));
      badges.dataset.skills=key;
    }
    let activeHint="";
    skills.forEach((skill,i)=>{
      if(!skill)return;
      const tile=badges.children[i],status=skillStatus[skill.id];
      if(tile.dataset.status===status)return;
      tile.dataset.status=status;tile.title=skill.name+" · "+status;
      tile.setAttribute("aria-label",tile.title);
      tile.dataset.state=status.includes("использован")?"used":status.includes("актив")||status.includes("ускорения")?"active":/^\d+ с$/.test(status)?"cooldown":"ready";
      tile.lastElementChild.textContent=skill.id==="lastRush"&&E.lastRushActive(player)?"+30%":status.match(/\d+/)?.[0]??"";
    });
    if(E.has(player,"lastChance")&&!player.perk.used&&player.hp===1&&round.chaseTarget===player.id)activeHint=labelKey("skill")+" · Последний шанс";
    if(E.skyReady(round,player))activeHint=player.perk.aiming?"Отпустите "+labelKey("skill")+" для прыжка":"Удерживайте "+labelKey("skill")+" · Страх с небес";
    skillHint.hidden=!activeHint;if(skillHint.textContent!==activeHint)skillHint.textContent=activeHint;
    const inventory=player.item,showsItem=Boolean(inventory&&watching===null);
    const itemHud=$("itemHud");
    itemHud.hidden=!showsItem;
    const available=showsItem?E.itemContext(round,player):null;
    if(showsItem){
      const def=E.items[inventory.kind],icon=$("itemIcon"),hint=$("itemHint");
      if(icon.dataset.kind!==inventory.kind){icon.dataset.kind=inventory.kind;icon.replaceChildren(UI.icon(inventory.kind));$("itemName").textContent=def.name;}
      const remaining=inventory.charge<=1e-8?"0%":Math.ceil(inventory.charge*100)+"%";
      hint.textContent=(available?labelKey("aim")+"  "+(/Светить/.test(available.label)?"":available.label+"  "):"")+remaining;
      itemHud.setAttribute("aria-label",def.name+" · "+hint.textContent);
      const charge=$("itemCharge");charge.style.transform="scaleX("+inventory.charge+")";
    }
    const pressed=inventory?.mode&&available?.type!=="flashlight"?available:null;
    const execution=watching===null?E.executionTarget(round,player):null;
    const nearby=watching===null?E.context(round,player):null;
    const prompt=nearby?.type==="shutHatch"?nearby:execution?{type:"execute",label:"Казнь",hold:1}:pressed??nearby;
    const captive=player.status==="carried";
    $("context").hidden=(!prompt&&!captive)||paused;
    if(captive){
      $("contextText").textContent="Удерживайте "+labelKey("use")+", чтобы вырваться";
      $("meter").hidden=false;
      $("progress").style.width=(player.struggle/E.config.struggleTime*100)+"%";
    }else if(prompt){
      $("contextText").textContent=player.pickup?"Подъём выжившего":(prompt.hold&&prompt.type!=="carry"?"Удерживайте ":"")+labelKey(prompt.type==="execute"?"strike":pressed?"aim":"use")+" · "+prompt.label;
      $("meter").hidden=!prompt.hold;
      let amount=prompt.type==="execute"?(player.executionCharge??0)/E.config.executionHold:player.amount;
      if(prompt.type==="repair")amount=round.relays[prompt.i].progress;
      if(prompt.type==="gate")amount=round.gates[prompt.i].progress;
      $("progress").style.width=(amount*100)+"%";
    }
    const rocketScope=!player.id&&round.killer==="prototype"&&player.pulseCharge>0;
    const hit=round.events.some(entry=>entry.type==="hit"&&round.time-entry.time<.32);
    $("crosshair").hidden=!!player.id||round.killer==="prototype"&&!rocketScope&&!hit;
    $("crosshair").classList.toggle("rocket-aim",rocketScope&&!hit);
    $("crosshair").classList.toggle("breach",rocketScope&&player.chargeMode==="breach");
    $("crosshair").classList.toggle("hit",!player.id&&hit);
    $("hud").classList.toggle("just-hit",player.id>0&&player.hitUntil>round.time);
    const hints=$("controls"),commands=[["crew","forward"],["repairKit","use"],...(player.id?[["profile","walk"],["profile","crouch"],["crew","emotes"]]:[["thing","strike"],[round.killer,"aim"]])];
    const hintKey=commands.map(([id,key])=>id+labelKey(key)).join();
    if(hints.dataset.key!==hintKey){
      hints.dataset.key=hintKey;hints.replaceChildren();
      for(const [id,key] of commands){
        const tag=document.createElement("kbd");
        compactIcon(tag,id,controlNames[key],key==="forward"?["forward","left","back","right"].map(labelKey).join(" "):labelKey(key));
        hints.append(tag);
      }
    }
    hints.hidden=round.time>12||watching!==null;
    events(round,player,t);
    if(!modal.hidden&&modal.dataset.pane==="score")refreshScore();
    if(!modal.hidden&&modal.dataset.pane==="power")refreshPower();
  }
  const markerPool=[];
  function renderMarkers(round,origin){
    const candidates=[];
    if(round.hatch?.open&&E.dist(origin,round.hatch)<9&&Math.abs(E.floorY(round.terrain,origin))<1.6&&
      E.line(origin,round.hatch,E.obstacles(round,0)))candidates.push({...round.hatch,y:.88,name:"ЛЮК",range:9,kind:"hatch"});
    if(round.powered)round.terrain.gates.forEach((g,i)=>candidates.push({...g,y:3.3,name:round.gates[i].open?"ВЫХОД":"ШЛЮЗ",range:62}));
    else round.terrain.relays.forEach((r,i)=>{
      if(!round.relays[i].online){
        const locked=E.relayBlocked(round,i);
        candidates.push({...r,y:2.07,name:locked?"Реле закрыто · "+Math.ceil(round.relays[i].blockedUntil-round.time)+" с":"РЕЛЕ",range:origin.id?12:26,kind:locked?"lock":undefined});
      }
    });
    if(!origin.id&&origin.carry!==null)round.terrain.posts.forEach((p,i)=>{
      if(!round.players.some(a=>a.status==="held"&&a.post===i))candidates.push({...p,y:2.70,name:"ИЗОЛЯТОР",range:31});
    });
    round.players.forEach(p=>{
      if(!p.id||p.id===origin.id)return;
      if(origin.id&&(p.status==="held"||p.status==="down"))candidates.push({...p,y:p.status==="down"?1.05:2.63,name:p.name,range:59,kind:"warn"});
      if(!origin.id&&p.reveal>0&&p.status==="up")candidates.push({...p,y:2.16,name:"СИГНАЛ",range:41,kind:"enemy"});
    });
    round.terrain.windows.forEach((w,i)=>{
      const left=Math.ceil(E.windowLockUntil(round,i)-round.time);
      if(left>0)candidates.push({...w,y:2.28,name:"Окно закрыто · "+left+" с",range:11,kind:"lock"});
    });
    const recent=new Map();
    for(const entry of round.events){
      if(alertNames[entry.type]&&round.time-entry.time<E.config.alertLife)
        recent.set(entry.type+entry.i,entry);
    }
    for(const entry of recent.values()){
      candidates.push({...entry,y:2.85,name:alertNames[entry.type],range:Infinity,kind:"alarm"});
    }
    let count=0;
    const alertSlots=[];
    for(const target of candidates){
      const range=E.dist(origin,target);
      if(range>target.range)continue;
      const alarm=target.kind==="alarm";
      const height=target.y+((target.level??0)*(round.terrain.house?.lift??round.terrain.saloon?.lift??0));
      const point=alarm?renderer.alertPoint(target.x,height,target.z):renderer.project(target.x,height,target.z);
      if(!point)continue;
      if(alarm){
        const edge=point[1]>canvas.clientHeight/2?-1:1;
        while(alertSlots.some(([x,y])=>Math.abs(x-point[0])<58&&Math.abs(y-point[1])<55))point[1]+=edge*60;
        alertSlots.push([point[0],point[1]]);
      }
      let node=markerPool[count++];
      if(!node){node=document.createElement("div");markerPool.push(node);$("markers").append(node);}
      node.hidden=false;
      node.className="world-marker"+(target.kind?" "+target.kind:"");
      node.style.transform="translate3d("+point[0]+"px,"+point[1]+"px,0) translate(-50%,-50%) scale(var(--hud-scale,1))";
      node.style.opacity=alarm?String(Math.min(1,(E.config.alertLife-(round.time-target.time))/.55)):"1";
      if(alarm){
        if(node.dataset.alarm!==target.type){
          const symbol=target.type==="repair"?
            '<path d="M37 9a11 11 0 0 0-13 13L9 37a5 5 0 1 0 7 7l15-15a11 11 0 0 0 13-13l-8 8-7-7z"/>':
            '<path d="M22 10h11l-5 23h-6z"/><circle cx="24" cy="40" r="4"/>';
          node.innerHTML='<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="21" fill="#291035" stroke="#fef0ff" stroke-width="2"/><g fill="white">'+symbol+'</g></svg>';
          node.dataset.alarm=target.type;node.setAttribute("aria-label",target.name);
        }
      }else{
        delete node.dataset.alarm;node.removeAttribute("aria-label");
        const label=target.name+" · "+Math.round(range)+" м";
        if(node.textContent!==label)node.textContent=label;
      }
    }
    for(let i=count;i<markerPool.length;i++)markerPool[i].hidden=true;
  }
  async function api(endpoint,data,signal){
    const response=await fetch("/api/"+endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"Сервер отклонил запрос.");
    return result;
  }
  function onlineStatus(text,error=false){
    $("onlineStatus").textContent=text;$("onlineStatus").classList.toggle("error",error);
  }
  const chosenLobby=()=>({map:$("roomMap").value,killer:$("roomKiller").value});
  function setRoomSettings(settings,enabled){
    $("roomMap").value=settings.map;if(settings.killer)$("roomKiller").value=settings.killer;
    $("roomMap").disabled=!enabled;$("roomKiller").disabled=!enabled;$("roomKillerField").hidden=!enabled;
  }
  async function changeRoomSettings(){
    if(!network?.host)return;
    try{await api("settings",{code:network.code,token:network.token,settings:chosenLobby()});}
    catch(error){onlineStatus(error.message,true);}
  }
  function leaveRoom(update){
    const old=network;network=null;
    if(old){
      old.stream?.close();
      api("leave",{code:old.code,token:old.token}).catch(()=>{});
    }
    $("startRoom").hidden=true;$("leaveRoom").hidden=true;$("createRoom").disabled=false;$("joinRoom").disabled=false;
    $("roomMap").disabled=false;$("roomKiller").disabled=false;$("roomKillerField").hidden=false;$("roomRoster").hidden=true;$("inviteRow").hidden=true;
    $("roomBuild").hidden=true;$("roomHeading").hidden=true;
    roomReady=false;
    if(update)showPage("roles");else if(modePage==="stage")refreshStage();
  }
  async function room(make){
    enableAudio();
    if(network)return;
    if(!renderer){onlineStatus(fallbackMessage,true);return;}
    const code=$("roomCode").value.trim().toUpperCase();
    if(!make&&!code){onlineStatus("Введите код комнаты.",true);return;}
    connecting=true;refreshStage();onlineStatus("Подключаемся…");$("createRoom").disabled=true;$("joinRoom").disabled=true;
    try{
      const data=await api(make?"create":"join",{code,profile,settings:chosenLobby()});
      const connection={...data,motion:new ShiftNetworkMotion(),lastSend:0,sequence:0,pending:0,sent:""};
      network=connection;soloId=data.host?0:1;playingOnline=true;showPage("stage");
      $("roomKillerField").hidden=!data.host;
      $("roomCode").value=data.code;
      const internet=location.protocol==="https:"&&location.hostname!=="station.invalid";
      const addresses=internet?[location.host]:data.addresses??[];
      $("inviteRow").hidden=!data.host||addresses.length===0;
      if(data.host&&addresses.length){
        const select=$("inviteEndpoint");select.hidden=addresses.length<2;
        select.replaceChildren(...addresses.map(address=>{
          const option=document.createElement("option");option.value=address;option.textContent=address;return option;
        }));
        select.value=addresses[0];
        select.onchange=()=>{$("inviteText").value=internet?location.origin+"/?room="+data.code:data.code+"@"+select.value;};select.onchange();
      }
      $("startRoom").hidden=!data.host;$("leaveRoom").hidden=false;
      const query=new URLSearchParams({code:data.code,token:data.token});
      const stream=new EventSource("/api/stream?"+query);
      connection.stream=stream;
      stream.onmessage=event=>{
        if(network!==connection)return;
        const packet=JSON.parse(event.data);
        if(packet.phase==="ping"){
          api("ping",{code:data.code,token:data.token,nonce:packet.nonce},AbortSignal.timeout(1800)).catch(()=>{});
        }else if(packet.phase==="closed"){
          leaveRoom(false);onlineStatus("Хост закрыл лобби.",true);
        }else if(packet.phase==="lobby"){
          connection.lobby=packet;
          roomReady=packet.roster.find(p=>p.id===connection.id)?.ready||false;
          refreshStage();
          $("startRoom").hidden=!packet.host;
          if(!packet.host)setRoomSettings(packet.settings,false);
          const roster=$("roomRoster");roster.hidden=false;$("roomHeading").hidden=false;$("roomBuild").hidden=false;
          const rosterKey=JSON.stringify(packet.roster);
          if(connection.rosterKey!==rosterKey){
            connection.rosterKey=rosterKey;
            roster.replaceChildren(...packet.roster.map(member=>{
              const row=document.createElement("li");
              if(packet.host&&member.id&&Number.isInteger(member.hero)){
                const show=document.createElement("button");show.className="flat";
                if(member.bot)show.append(UI.icon("bot"));
                show.append(member.name);show.onclick=()=>showSurvivor(member);row.append(show);
              }else{
                if(member.bot)row.append(UI.icon("bot"));
                row.append(member.name+(member.id===data.id?" · вы":""));
              }
              if(member.ready){row.classList.add("ready");row.append(" ✓");}
              return row;
            }));
          }
          onlineStatus("Код "+data.code+" · игроков "+packet.seats+" из 5.");
        }else if(packet.round){
          const round=packet.round;connection.pings=packet.pings;
          if(connection.terrain?.seed!==round.seed||connection.terrain.map!==round.map)connection.terrain=E.generate(round.seed,round.map);
          round.terrain=connection.terrain;
          if(!connection.motion.push(round,performance.now()/1000,packet.acks?.[data.id],packet.pings?.[data.id]))return;
          if(playerId===null)begin(data.id,round,false,false);
          else simulation=round;
        }
      };
      stream.onerror=()=>{
        if(network!==connection)return;
        if(playerId===null)onlineStatus("Связь прервалась. Пытаемся подключиться снова.",true);
        else message("Связь прервалась",performance.now()/1000);
      };
    }catch(error){
      onlineStatus(error.message,true);$("createRoom").disabled=false;$("joinRoom").disabled=false;
    }finally{connecting=false;refreshStage();}
  }
  function sendInput(t,command,edge=false){
    const c=network;
    if(!c||playerId===null||local||watching!==null||simulation.result)return;
    const signature=usePress+"/"+JSON.stringify(command);
    if(signature===c.sent&&t-c.lastSend<.12)return;
    if(!edge&&t-c.lastSend<.014)return;
    // Reserve HTTP connections for the state stream and control messages.
    if(c.pending>=4){c.dirty=true;return;}
    const sequence=++c.sequence;
    c.pending++;c.sent=signature;c.lastSend=t;c.dirty=false;
    c.motion.record(sequence,t,command);
    api("input",{code:c.code,token:c.token,sequence,usePress,input:command},AbortSignal.timeout(700))
      .then(()=>c.motion.measure(performance.now()/1000-t))
      .catch(()=>{if(c.sequence===sequence)c.sent="";})
      .finally(()=>{
        c.pending--;
        if(network===c&&c.dirty)sendInput(performance.now()/1000,input(),true);
      });
  }
  function frame(timestamp){
    const t=timestamp/1000,elapsed=Math.max(0,t-previous),dt=Math.min(.042,elapsed);previous=t;
    const audible=sound&&audio?.state==="running"&&!document.hidden;
    if(audible){
      if(playerId!==null&&!soundscape.tracks?.has(simulation.killer))soundscape.prepareTheme(simulation.killer);
      const target=simulation.chaseTarget;
      const chased=playerId!==null&&watching===null&&!paused&&!simulation.execution&&!simulation.result&&target!=null&&(playerId===0||playerId===target);
      soundscape.music(playerId===null?"lobby":"match",chased?simulation.killer:null,paused||Boolean(simulation.result||simulation.execution));
    }
    if(renderer){
      if(playerId===null){
        renderStage();
        const key=[canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio,picture.brightness,picture.gamma,picture.ink,picture.grade,renderer.assetVersion()].join("/");
        if(key!==previewDrawn){
          renderer.render(preview,null,look,t,null,false,picture);
          previewDrawn=key;
        }
      }else{
        const player=simulation.players[playerId];
        if(!wheel.hidden&&(player.status!=="up"||paused||!modal.hidden||simulation.execution||simulation.result))closeWheel();
        if(E.bladeLocked(player))look.yaw=player.yaw;
        if(!paused&&modal.hidden&&!simulation.execution&&simulation.time>=0&&!E.bladeLocked(player)){
          const limit=player.mother?1.45:.49;
          if(held("cameraLeft"))look.yaw-=dt*1.8;
          if(held("cameraRight"))look.yaw+=dt*1.8;
          if(held("cameraUp"))look.pitch=Math.min(player.mother?1.45:.50,look.pitch+dt*.88);
          if(held("cameraDown"))look.pitch=Math.max(-limit,look.pitch-dt*.88);
        }
        const command=input();
        if(local&&(!paused||simulation.execution&&!simulation.result)){
          player.input=command;E.step(simulation,simulation.execution||simulation.time<0?Math.min(elapsed,.25):dt);
        }else if(!local)sendInput(performance.now()/1000,command);
        if(player.cellDeath&&deathStart===null&&watching===null){
          deathStart=t;settingsBack=null;bindTarget=null;modal.hidden=true;paused=false;
        }
        const age=deathStart===null?Infinity:t-deathStart;
        const dying=age<2.55&&Boolean(player.cellDeath),shade=$("lastLight");
        shade.hidden=!dying&&(age>=2.95||Boolean(simulation.result));
        if(!shade.hidden){
          const alpha=dying?Math.max(0,Math.min(1,(age-.95)/1.4)):Math.max(0,Math.min(1,(2.95-age)/.4));
          shade.style.setProperty("--black",alpha*alpha*(3-2*alpha));
          shade.style.setProperty("--vignette",Math.min(1,age*.82)*Math.min(1,(2.95-age)/.4));
        }
        if(!dying&&watching===null&&["escaped","out"].includes(player.status))selectWatcher();
        if(watching!==null&&watching!==0&&["escaped","out"].includes(simulation.players[watching].status))selectWatcher();
        const sampled=local?simulation:network?.motion.sample(performance.now()/1000,dt,playerId,command,watching!==null)??simulation;
        const scene=dying?{...sampled,deathView:{id:playerId,age}}:sampled;
        const opening=scene.time<0;
        const filming=Boolean(scene.execution&&!scene.result),letterbox=$("executionOverlay");
        if(filming&&executionSeen!==scene.execution.at){
          executionSeen=scene.execution.at;settingsBack=null;bindTarget=null;modal.hidden=true;paused=false;releaseMouse();
        }
        letterbox.hidden=!(filming||opening);hud.hidden=filming||dying||opening;
        if(filming){
          const elapsed=scene.time-scene.execution.at;
          if(!local&&network?.motion)scene.presentationTime=scene.time+Math.min(.05,Math.max(0,t-network.motion.receivedAt));
          if(audible)soundscape.execution(scene.killer,scene.execution.at,elapsed);
        }
        const focus=scene.players[watching??playerId];
        const aimingSky=focus.id===0&&command.skillHeld&&E.skyReady(scene,focus)&&focus.carry===null&&
          !focus.pickup&&!focus.attackMode&&!focus.vault&&!focus.perkTravel&&!focus.stun&&!focus.fall&&!focus.chargeMode&&focus.stair==null&&focus.wipeUntil<=scene.time;
        const renderActor=watching===null?{...focus,yaw:focus.id?focus.yaw:look.yaw,cameraYaw:look.yaw,cameraPitch:look.pitch,motherAim:command.aim,perk:{...focus.perk,aiming:aimingSky}}:focus;
        const renderLook=watching===null?look:{yaw:focus.cameraYaw??focus.yaw,pitch:focus.cameraPitch??-.19};
        // Adapt only after sustained frame pressure. Brief loading or focus changes do not lower resolution.
        if(elapsed<.13)frameMean+=(elapsed-frameMean)*.065;
        if(t-scaleChecked>.85){
          if(frameMean>.020)drawScale=Math.max(.55,drawScale-.11);
          else if(frameMean<.0169)drawScale=Math.min(1,drawScale+.035);
          scaleChecked=t;
        }
        const breach=renderer.render(scene,renderActor,renderLook,t,playerId,showShapes,picture,drawScale);
        if(!opening)updatePulse(simulation,player,t,audible);
        const flash=$("flashlightAim"),point=watching===null&&!paused?renderer.flashlightPoint():null;
        flash.hidden=!point;
        if(point){flash.style.setProperty("--focus",Math.min(100,(player.item?.focus??0)*100)+"%");flash.style.left=point[0]+"px";flash.style.top=point[1]+"px";flash.classList.toggle("focused",player.item?.focus>.20);}
        $("blindEffect").hidden=opening||filming||player.id!==0||!(player.blindUntil>simulation.time);
        const hint=$("breachHint");
        hint.hidden=!breach||paused;
        if(breach&&hint.dataset.state!==breach){
          hint.dataset.state=breach;
          hint.textContent={open:"Поверхность можно пробить",blocked:"Эту поверхность пробить нельзя",relay:"Перекрытие под реле укреплено",motherWall:"Стена в пределах прыжка",motherDrop:"Зона приземления",motherAim:"Наведитесь на доступную поверхность",incomingDrop:"Опасная зона",none:"Наведитесь на стену или перекрытие"}[breach];
        }
        if(audible&&!filming&&!opening&&!paused&&watching===null&&!simulation.result)soundscape.update(scene,focus,look.yaw);
        else soundscape?.stopWorld();
        if(!filming&&!opening&&t-lastMarkers>.035){renderMarkers(scene,focus);lastMarkers=t;}
        if(!filming&&!opening&&t-lastHud>.07){drawHud(simulation,player,t);lastHud=t;}
        if(simulation.result&&!dying&&!resultShown)endGame();
      }
    }
    requestAnimationFrame(frame);
  }
  try{renderer=ShiftRenderer.make(canvas);}
  catch(error){$("soloStart").disabled=true;dialog("Сцена недоступна",[fallbackMessage,error.message],[["Закрыть",()=>{modal.hidden=true;},true]]);}
  function showPage(page){
    modePage=page;lobby.dataset.screen=page;
    const home=page==="home",setup=page==="stage";
    $("homeNav").hidden=!home;$("roleNav").hidden=page!=="roles";$("kitNav").hidden=!setup;
    $("stageBack").hidden=home;$("stageTrail").hidden=home;
    $("deploy").hidden=!setup;$("online").hidden=!setup||!playingOnline;
    $("soloPlay").hidden=true;
    $("stageTrail").textContent=(playingOnline?"Лобби":"Игра с ботами")+(setup?(soloId?"   /   Выживший":"   /   Убийца"):"   /   Выбор роли");
    $("stageBack").textContent=network?"← Выйти из комнаты":"← Назад";
    stageYaw=-.23;stageSignature="";refreshStage();
  }
  function stageBack(){
    if(connecting)return;
    if(network){leaveRoom(true);return;}
    showPage(modePage==="stage"?"roles":"home");
  }
  function refreshStage(){
    if(modePage!=="stage")return;
    const online=playingOnline,host=!soloId,connected=!!network;
    const needServer=online&&!onlineReady;
    $("roomCode").parentElement.hidden=needServer||(!connected&&host);
    $("roomCode").readOnly=connected;
    $("lobbyOptions").hidden=needServer||(!host&&!connected);
    $("roomKillerField").hidden=true;
    $("deploy").disabled=connecting||!renderer;
    const text=!online?"Начать матч":needServer?"Выбрать сервер":!connected?(host?"Создать лобби":"Войти по коду"):host?"Начать матч":roomReady?"Отменить готовность":"Я готов";
    $("deploy").querySelector("span").textContent=text;
    $("deploy").setAttribute("aria-label",text);
    if(online&&!connected&&!connecting)onlineStatus(needServer?(host?"Выберите «Стать ведущим» или укажите сервер.":"Вставьте приглашение в окне подключения."):(host?"Создайте комнату и отправьте код друзьям.":"Введите код комнаты от ведущего."));
  }
  function chooseRole(id){
    soloId=id;
    if(playingOnline)$("roomCode").value="";
    showPage("stage");
    if(playingOnline&&onlineReady&&id)$("roomCode").focus();
  }
  function selectActor(){
    const killer=soloId===0,control=controllerSelect();
    const list=killer?Object.entries(E.hunters):heroNames.map((name,i)=>[i,name]);
    dialog(killer?"Выбор убийцы":"Выбор выжившего",[],[["Назад",closeDialog,false]],"actors");
    settingsBack=closeDialog;
    const grid=document.createElement("div");grid.className="actor-options";
    preparePortrait();
    for(const [value,name] of list){
      const b=document.createElement("button");b.className="actor-card";
      b.setAttribute("aria-pressed",String(killer?control.value===value:profile.hero===value));
      if(profileRenderer){
        profileRenderer.portrait(killer?portraitFor(value):value,picture,.08,true);
        const pic=document.createElement("canvas");pic.width=144;pic.height=181;
        pic.getContext("2d").drawImage(profileCanvas,0,0,144,181);b.append(pic);
      }
      const label=document.createElement("span");label.textContent=name;b.append(label);
      b.onclick=async()=>{
        try{
          if(killer){control.value=value;await changeRoomSettings();}
          else await saveProfile(E.profile({...profile,hero:value}));
          stageSignature="";closeDialog();
        }catch(error){b.title=error.message;onlineStatus(error.message,true);}
      };
      grid.append(b);
    }
    $("modalText").append(grid);
  }
  $("stageBack").onclick=stageBack;
  $("crew").onclick=()=>chooseRole(1);$("hunter").onclick=()=>chooseRole(0);
  $("selectActor").onclick=selectActor;
  $("selectKit").onclick=()=>openBuild(soloId?"survivor":"killer");
  $("deploy").onclick=async()=>{
    if(!playingOnline)return startSolo(soloId);
    if(!onlineReady){
      if(window.chrome?.webview)window.chrome.webview.postMessage("lan");
      else onlineStatus("Запустите сервер и откройте его адрес.",true);
      return;
    }
    if(!network)return room(!soloId);
    if(network.host){$("startRoom").click();return;}
    $("deploy").disabled=true;
    try{await api("ready",{code:network.code,token:network.token,ready:!roomReady});}
    catch(error){onlineStatus(error.message,true);}
    finally{refreshStage();}
  };
  $("roomCode").onkeydown=e=>{if(e.key==="Enter"&&!network&&!connecting)$("deploy").click();};
  for(const [id,icon] of Object.entries({crew:"crew",hunter:"thing",selectActor:"profile",selectKit:"build",deploy:"bots"}))$(id).prepend(UI.icon(icon));
  for(const [id,icon,label,short] of [
    ["scoreButton","online","Состав матча","Tab"],["menuButton","menu","Меню матча","Esc"],
    ["soloBuild","build","Билд",""],["roomBuild","build","Изменить билд",""],
    ["leaveRoom","gate","Покинуть комнату",""],["createRoom","online","Создать за контроллера","Создать"],
    ["joinRoom","gate","Войти по коду","Войти"],["startRoom","bots","Начать матч","Играть"],
    ["soloStart","bots","Начать матч","Играть"]
  ]){compactIcon($(id),icon,label,short);$(id).classList.add("symbol-action");}
  $("soloStart").onclick=()=>startSolo(soloId);
  const stage=$("stageCanvas");
  try{presentationRenderer=ShiftRenderer.make(stage);}catch{$("characterStage").hidden=true;}
  stage.onpointerdown=event=>{stageX=event.clientX;stage.setPointerCapture?.(event.pointerId);};
  stage.onpointermove=event=>{if(stageX!==null){stageYaw+=(event.clientX-stageX)*.022;stageX=event.clientX;}};
  stage.onpointerup=stage.onpointercancel=()=>{stageX=null;};
  $("profileButton").onclick=openProfile;profileButton();
  $("soloBuild").onclick=()=>openBuild(soloId?"survivor":"killer");
  $("roomBuild").onclick=()=>{if(network)openBuild(network.id?"survivor":"killer");};
  $("settingsButton").onclick=()=>openSettings(()=>{settingsBack=null;modal.hidden=true;});
  for(const [id,icon] of Object.entries({botMenu:"bots",onlineToggle:"online",guideButton:"guide",settingsButton:"settings",sound:"sound",desktopLan:"lan",profileButton:"profile",quitButton:"quit",isolationIcon:"isolation"}))$(id).prepend(UI.icon(icon));
  $("guideButton").onclick=openGuide;$("menuButton").onclick=menu;$("scoreButton").onclick=scoreMenu;
  $("quitButton").onclick=()=>{
    dialog("Выйти из игры?",[],[["Выйти",()=>{
      if(desktop)desktop.postMessage("shift:quit");
      else{window.close();dialog("Выход",["Закройте вкладку, чтобы выйти из игры."],[["В меню",closeDialog,true]]);}
    },true],["Отмена",closeDialog,false]]);
  };
  $("sound").onclick=async()=>{
    sound=!sound;
    if(sound)enableAudio();else soundscape?.stop();
    $("sound").replaceChildren(UI.icon(sound?"sound":"muted"));
    $("sound").title=sound?"Звук включён":"Звук выключен";
    $("sound").setAttribute("aria-label",$("sound").title);
    $("sound").setAttribute("aria-pressed",String(sound));
  };
  if(window.chrome?.webview){
    $("desktopLan").hidden=false;
    $("desktopLan").onclick=()=>window.chrome.webview.postMessage("lan");
  }
  $("botMenu").onclick=()=>{playingOnline=false;showPage("roles");};
  $("onlineToggle").onclick=()=>{playingOnline=true;showPage("roles");};
  showPage("home");
  $("inviteCopy").onclick=()=>{
    const text=$("inviteText");text.focus();text.select();
    try{if(document.execCommand("copy"))onlineStatus("Приглашение скопировано.");}
    catch{}
  };
  $("roomMap").onchange=changeRoomSettings;$("roomKiller").onchange=changeRoomSettings;
  $("createRoom").onclick=()=>room(true);$("joinRoom").onclick=()=>room(false);
  $("leaveRoom").onclick=()=>leaveRoom(true);
  $("startRoom").onclick=async()=>{
    if(!network)return;
    $("startRoom").disabled=true;$("deploy").disabled=true;
    try{await api("start",{code:network.code,token:network.token,settings:chosenLobby()});}
    catch(error){onlineStatus(error.message,true);}
    finally{$("startRoom").disabled=false;refreshStage();}
  };
  if(location.protocol==="http:"||location.protocol==="https:"){
    fetch("/api/status").then(r=>r.ok?r.json():null).then(data=>{
      if(data?.game!=="willows-whisper")return;
      onlineReady=true;
      const query=new URLSearchParams(location.search),invite=query.get("room");
      if(query.get("host")==="1"){playingOnline=true;chooseRole(0);}else refreshStage();
      if(/^[A-F0-9]{6}$/.test(invite??"")){
        playingOnline=true;chooseRole(1);$("roomCode").value=invite;room(false);
      }
    }).catch(()=>{});
  }
  if(touch){
    $("crew").title="Нужны клавиатура и мышь";$("hunter").title="Нужны клавиатура и мышь";
  }
  function pressControl(code,event){
    if(playerId===null||paused||!modal.hidden||simulation.execution||simulation.time<0||!Object.values(keysFor).includes(code))return;
    event.preventDefault();
    if(keys.has(code)||event.repeat)return;
    keys.add(code);
    if(code===keysFor.emotes&&playerId>0&&watching===null&&simulation.players[playerId].status==="up"){
      wheel.hidden=false;steerWheel(0,0);
    }
    if(code===keysFor.strike&&playerId===0){
      if(held("aim")||simulation.killer==="prototype"&&held("breach"))confirmPress++;
      else strikePress++;
    }
    if(code===keysFor.crouch&&playerId===0)recallPress++;
    if(code===keysFor.use)usePress++;
    if(code===keysFor.skill)skillPress++;
    if(code===keysFor.spectate&&watching!==null)selectWatcher();
    if(code===keysFor.shapes)showShapes=!showShapes;
    if(network&&!local)sendInput(performance.now()/1000,input(),true);
  }
  function releaseControl(code){
    if(code===keysFor.emotes)closeWheel(true);
    if((code===keysFor.aim||code===keysFor.breach)&&keys.has(code))aimRelease++;
    if(code===keysFor.skill&&keys.has(code))skillRelease++;
    if(keys.delete(code)&&network&&!local)sendInput(performance.now()/1000,input(),true);
  }
  addEventListener("pointerdown",event=>{
    if(event.isTrusted&&playerId===null&&!event.target.closest?.("#sound")&&audio?.state!=="running")enableAudio();
  },true);
  addEventListener("keydown",event=>{
    if(event.isTrusted&&playerId===null&&audio?.state!=="running")enableAudio();
    if(recordBinding(event.code,event))return;
    if(simulation.execution&&!simulation.result&&["Tab","Escape"].includes(event.code)){event.preventDefault();return;}
    if(event.code==="Tab"&&playerId!==null&&!simulation.result&&!event.shiftKey&&!event.altKey&&!event.ctrlKey&&
      (modal.hidden||modal.dataset.pane==="score"||modal.dataset.pane==="power")){
      event.preventDefault();if(!event.repeat)scoreMenu();return;
    }
    if(event.code==="Escape"&&settingsBack){event.preventDefault();if(!event.repeat)settingsBack();return;}
    if(event.code==="Escape"&&playerId===null){event.preventDefault();if(!event.repeat)menu();return;}
    if(event.code==="Escape"){event.preventDefault();if(!event.repeat&&!simulation.result)menu();return;}
    pressControl(event.code,event);
  },true);
  addEventListener("keyup",event=>releaseControl(event.code));
  addEventListener("mousedown",event=>recordBinding("Mouse"+event.button,event),true);
  addEventListener("blur",clearInput);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)soundscape?.stop();});
  let lockedBefore=false;
  document.addEventListener("pointerlockchange",()=>{
    const locked=document.pointerLockElement===canvas;
    if(lockedBefore&&!locked&&playerId!==null&&!paused&&modal.hidden&&!simulation.execution&&!simulation.result)menu();
    lockedBefore=locked;
  });
  canvas.oncontextmenu=event=>event.preventDefault();
  canvas.addEventListener("mousedown",event=>{
    if(playerId===null||paused||!modal.hidden||simulation.execution)return;
    if(event.button===2&&document.pointerLockElement!==canvas)drag=true;
    if(event.button===0&&document.pointerLockElement!==canvas&&!drag){captureMouse();return;}
    pressControl("Mouse"+event.button,event);
  });
  document.addEventListener("contextmenu",event=>{if(bindTarget||performance.now()<ignoreContextUntil)event.preventDefault();});
  addEventListener("mouseup",event=>{releaseControl("Mouse"+event.button);if(event.button===2)drag=false;});
  addEventListener("mousemove",event=>{
    if(!wheel.hidden){steerWheel(event.movementX,event.movementY);return;}
    if(playerId===null||paused||simulation.execution||simulation.time<0||E.bladeLocked(simulation.players[playerId])||!(drag||document.pointerLockElement===canvas))return;
    look.yaw=(look.yaw+event.movementX*.00235*sensitivity)%(Math.PI*2);
    const mother=simulation.players[playerId]?.mother;
    look.pitch=Math.max(mother?-1.45:-.49,Math.min(mother?1.45:.50,look.pitch-event.movementY*.0019*sensitivity));
  });
  addEventListener("pagehide",()=>{
    if(network)navigator.sendBeacon("/api/leave",new Blob([JSON.stringify({code:network.code,token:network.token})],{type:"application/json"}));
  });
  requestAnimationFrame(frame);
})();




