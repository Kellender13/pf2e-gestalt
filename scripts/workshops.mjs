import {MODULE_ID} from './constants.mjs';
import {settingActive as enabled} from './settings.mjs';
import {GRADES,ART,COLS,SLOTS,TIERS,UPGRADES,install,upgrade,effects} from './workshop-rules.mjs';

// Read-only adapter for Kingdom Building, Camping & Weather 6.4.1.
// No imports, hooks or document writes in the external module.
export function cityWorkshops(){
  const km='pf2e-kingmaker-tools';
  if(!game.user?.isGM||!game.modules?.get(km)?.active||!enabled('craftCityWorkshops'))return [];
  const result=[];
  for(const scene of game.scenes?.contents??[]){
    const blocks=(scene.tiles?.contents??[]).filter(b=>!b.hidden&&b.flags?.[km]?.settlementBlockDrawing!=null);
    if(!blocks.length)continue;
    for(const t of scene.tokens?.contents??[]){
      if(t.hidden)continue;
      const actor=t.actor, tier=actor?.flags?.[MODULE_ID]?.workshopTier;
      const rules=actor?.flags?.[km]?.structureData;
      if(actor?.type!=='npc'||!Number.isInteger(tier)||tier<1||tier>5||!rules?.id?.startsWith('homebrew-workshop-'))continue;
      const hp=actor.system?.attributes?.hp;
      if(!(hp?.max>0&&hp.value>=hp.max)||actor.itemTypes?.condition?.some(c=>c.slug==='slowed'))continue;
      const size=scene.grid.size;
      if(!blocks.some(b=>t.x>=b.x&&t.y>=b.y&&t.x+t.width*size<=b.x+b.width&&t.y+t.height*size<=b.y+b.height))continue;
      result.push({key:'city:'+t.uuid,label:scene.name+' / '+(t.name||actor.name)+' ('+t.x+', '+t.y+')',tier});
    }
  }
  return result.sort((a,b)=>a.label.localeCompare(b.label));
}

const saved=()=>game.settings.get(MODULE_ID,'workshopBoards')?.rooms??[];
const esc=s=>foundry.utils.escapeHTML(String(s));
const dialog=()=>foundry.applications.api.DialogV2;
const gm=()=>{if(!game.user.isGM||!enabled('workshopBoardsEnabled'))throw Error('Workshop management requires GM access and Workshop Boards enabled.');};
export function facilities(){
  const cities=cityWorkshops();
  if(!game.user?.isGM||!enabled('workshopBoardsEnabled'))return cities;
  const rooms=saved();
  return [...cities.map(c=>({...rooms.find(r=>r.key===c.key),...c})),...rooms.filter(r=>r.key.startsWith('shop:'))]
    .map(r=>({...r,layout:Array.from({length:SLOTS[r.tier]},(_,i)=>r.layout?.[i]||null)}));
}
const sceneFor=room=>game.scenes.contents.find(s=>s.flags?.[MODULE_ID]?.workshopKey===room.key);
export function desiredTiles(room,scene){
  const cols=COLS[room.tier], rows=SLOTS[room.tier]/cols;
  const d=scene.dimensions;
  const w=d?.sceneWidth??scene.width,h=d?.sceneHeight??scene.height;
  const x=d?.sceneX??0,y=d?.sceneY??0;
  const level=scene.levels?.contents?.[0]?.id;
  const tile=(id,name,src,cx,cy,width,height,sort)=>({
    // V14 positions the tile at its anchor, including when updating a legacy scene.
    name,texture:{src},anchorX:0.5,anchorY:0.5,x:x+cx,y:y+cy,width:Math.round(width),height:Math.round(height),
    sort,elevation:-1,locked:true,...(level?{levels:[level]}:{}),flags:{[MODULE_ID]:{workshopKey:room.key,station:id}}
  });
  const list=[tile('floor','Workshop floor',ART+'floor.webp',w/2,h/2,w,h,-1000)];
  const size=Math.min(w*.72/cols,h*.72/rows,w*.18)*.88;
  room.layout.forEach((id,i)=>{
    const u=upgrade(id);
    if(!u)return;
    const cx=w*(.5+(i%cols-(cols-1)/2)*.20),cy=h*(.5+(Math.floor(i/cols)-(rows-1)/2)*.25);
    list.push(tile(id,u.name,u.img,cx,cy,size,size,-500+i));
  });
  return list;
}
export async function syncTiles(room,scene){
  gm();
  if(scene.flags?.[MODULE_ID]?.workshopKey!==room.key)throw Error('Wrong workshop scene.');
  const pending=new Map(desiredTiles(room,scene).map(d=>[d.flags[MODULE_ID].station,d]));
  const remove=[],updates=[];
  for(const tile of scene.tiles.contents){
    const data=tile.flags?.[MODULE_ID];
    if(data?.workshopKey!==room.key||!data.station)continue;
    const target=pending.get(data.station);
    if(target)updates.push({_id:tile.id,...target});
    else remove.push(tile.id);
    pending.delete(data.station);
  }
  if(pending.size)await scene.createEmbeddedDocuments('Tile',[...pending.values()]);
  if(updates.length)await scene.updateEmbeddedDocuments('Tile',updates);
  if(remove.length)await scene.deleteEmbeddedDocuments('Tile',remove);
}
const busy=new Set();
export async function workshopScene(room,create=false){
  gm();
  if(busy.has(room.key))throw Error('Workshop scene update in progress.');
  busy.add(room.key);
  try{
    let scene=sceneFor(room);
    if(!scene&&create){
      scene=await foundry.documents.Scene.create({name:room.label,width:1600,height:1200,padding:0,
        grid:{type:1,size:100,distance:5,units:'ft'},tokenVision:false,navigation:false,active:false,
        flags:{[MODULE_ID]:{workshopKey:room.key}}});
      if(!scene)throw Error('Scene creation cancelled.');
    }
    if(scene)await syncTiles(room,scene);
    return scene;
  }finally{busy.delete(room.key);}
}
async function save(room,previous){
  gm();
  const rooms=saved();
  const current=facilities().find(r=>r.key===room.key);
  if(JSON.stringify(current)!==JSON.stringify(previous))throw Error('The workshop changed. Reopen it before editing.');
  await game.settings.set(MODULE_ID,'workshopBoards',{rooms:[...rooms.filter(r=>r.key!==room.key),room]});
  if(sceneFor(room))await workshopScene(room);
}
function options(rows){return rows.map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join('');}
// Foundry can disable form controls during submission. FormData omits disabled inputs.
export function workshopFields(button,app){
  const fields={};
  const root=app?.element??button.form;
  for(const input of root.querySelectorAll('input[name], select[name]')){
    if(input.type==='radio'&&!input.checked)continue;
    fields[input.name]=input.type==='checkbox'?input.checked:input.value;
  }
  return fields;
}
function form(action,label){
  return {action,label,callback:(_,button,app)=>({...workshopFields(button,app),action})};
}
const close={action:'close',label:'Close',callback:()=>null};
const tiers=()=>options(TIERS.slice(1).map((name,i)=>[i+1,name+' · '+SLOTS[i+1]+' lots']));
async function newRoom(){
  let draft={workshopName:'',workshopTier:'1',makeScene:false};
  while(true){
    const a=await dialog().wait({window:{title:'New workshop'},rejectClose:false,
      content:'<div class="form-group"><label>Workshop name</label><input name="workshopName" maxlength="70" placeholder="River Forge" required></div>'+
        '<div class="form-group"><label>Tier</label><select name="workshopTier">'+tiers()+'</select></div>'+
        '<label><input name="makeScene" type="checkbox"> Create a workshop scene</label>',
      render:(_,app)=>{
        app.element.querySelector('[name=workshopName]').value=draft.workshopName;
        app.element.querySelector('[name=workshopTier]').value=draft.workshopTier;
        app.element.querySelector('[name=makeScene]').checked=draft.makeScene;
      },buttons:[{...form('create','Create workshop'),default:true},close]});
    if(!a)return;
    if(typeof a.workshopName!=='string'||a.workshopTier==null){
      ui.notifications.error('Foundry could not read the workshop controls. No workshop was created.');return;
    }
    const tier=Number(a.workshopTier);
    if(!a.workshopName.trim()||!Number.isInteger(tier)||!SLOTS[tier]){
      draft={...a,workshopTier:SLOTS[tier]?a.workshopTier:'1'};
      ui.notifications.warn('Give the workshop a name and choose its tier.');continue;
    }
    const room={key:'shop:'+foundry.utils.randomID(),label:a.workshopName.trim(),tier,layout:Array(SLOTS[tier]).fill(null)};
    await save(room,undefined);
    if(a.makeScene)try{await workshopScene(room,true);}catch(e){ui.notifications.error('Workshop saved. Retry Create Scene from its board. '+e.message);}
    return room.key;
  }
}
export async function openWorkshops(){
  if(!game.user.isGM){ui.notifications.warn('Only a GM can create or edit workshops. Ask your GM to open the workshop directory.');return;}
  if(!enabled('workshopBoardsEnabled')){
    const allow=await dialog().confirm({window:{title:'Enable Workshop Boards & Scenes?'},content:'<p>Workshop boards are disabled in this world. Enable them now? This does not enable other crafting rules or require Kingmaker.</p>',rejectClose:false});
    if(!allow)return;
    await game.settings.set(MODULE_ID,'workshopBoardsEnabled',true);
  }
  gm();
  while(true){
    const list=facilities();
    const a=await dialog().wait({window:{title:'Workshop directory'},rejectClose:false,
      content:'<p>Manage individual workshops or a completed building in a Kingmaker settlement.</p>'+
        (list.length?'<select name="room">'+options(list.map(r=>[r.key,r.label+' · '+TIERS[r.tier]]))+'</select>':''),
      buttons:[close,form('new','New workshop'),...(list.length?[form('open','Open board')]:[])]});
    if(!a)return;
    try{
      const key=a.action==='new'?await newRoom():a.room;
      if(key)await board(key);
    }catch(e){ui.notifications.error(e.message);return;}
  }
}
export const stationEffects=(room,item)=>effects(room,item,enabled('workshopRanks'));
export function materialPrice(cp,stats){
  return enabled('workshopMaterials')&&stats?.efficiency?cp-Math.floor(cp*stats.efficiency/100):cp;
}
function boardContent(room){
  const stats=effects(room), count=room.layout.filter(Boolean).length;
  const lots=room.layout.map((id,i)=>{
    const u=upgrade(id);
    return '<label data-lot="'+i+'"><input type="radio" name="lot" value="'+i+'" '+(i===0?'checked':'')+'><span>'+
      (u?'<img src="'+u.img+'" alt="">':'<b>＋</b>')+'<small>'+(i+1)+' · '+(u?u.name+(enabled('workshopRanks')?' · '+GRADES[(room.grades?.[id]||1)-1]:''):'Vacant')+'</small></span></label>';
  }).join('');
  const summaries=room.layout.filter(Boolean).map(id=>'<li><strong>'+upgrade(id).name+'</strong> '+upgrade(id).description+'</li>').join('');
  return '<section class="hbr-board"><header>'+TIERS[room.tier]+' · '+count+'/'+room.layout.length+' lots · '+room.layout.reduce((s,id)=>s+(upgrade(id)?.price??0),0)+' GP installed</header>'+
    '<div class="hbr-grid" style="--cols:'+COLS[room.tier]+';background-image:url('+ART+'floor.webp)">'+lots+'</div>'+
    '<p>Research +'+stats.research+' · Salvage +'+stats.salvage+' · Invention RP saved '+stats.rp+'</p>'+
    '<select name="station">'+options(UPGRADES.filter(u=>u.tier<=room.tier).map(u=>[u.id,u.name+' · '+u.price+' GP'+(room.layout.includes(u.id)?' · move':'')]))+'</select>'+
    (enabled('workshopRanks')?'<label>Installed station tier <select name="grade">'+options(GRADES.map((name,i)=>[i+1,name]))+'</select></label><p>Select an occupied lot and click Set station tier. Each step adds 5 percentage points to station time savings or recovery.</p>':'')+
    '<p data-detail></p><p>Choose a lot or drop an upgrade on it. The GM handles payment separately. Adjacent lots share an edge.</p>'+
    '<details><summary>Installed effects and placement bonuses</summary><ul>'+summaries+'</ul></details></section>';
}
function renderBoard(_,app){
  const root=app.element,select=root.querySelector('[name=station]');
  const describe=()=>{root.querySelector('[data-detail]').textContent=upgrade(select.value).description;};
  select.onchange=describe;describe();
  for(const cell of root.querySelectorAll('[data-lot]')){
    cell.ondragover=e=>e.preventDefault();
    cell.ondrop=async e=>{
      e.preventDefault();e.stopPropagation();
      try{
        const data=JSON.parse(e.dataTransfer.getData('text/plain'));
        if(data.type!=='Item'||!data.uuid)return;
        const id=(await fromUuid(data.uuid))?.flags?.[MODULE_ID]?.upgradeId;
        if(!id||!Array.from(select.options).some(o=>o.value===id))throw Error('Drop a Workshop Upgrade of an eligible tier.');
        select.value=id;cell.querySelector('input').checked=true;describe();
      }catch(error){ui.notifications.warn(error.message);}
    };
  }
}
async function board(key){
  while(true){
    gm();
    const room=facilities().find(r=>r.key===key);
    if(!room)throw Error('Workshop unavailable.');
    const scene=sceneFor(room);
    const a=await dialog().wait({window:{title:esc(room.label)},position:{width:650},content:boardContent(room),render:renderBoard,rejectClose:false,
      buttons:[close,...(enabled('workshopRanks')?[form('grade','Set station tier')]:[]),form('install','Install / move'),form('remove','Remove'),form('scene',scene?'Sync scene':'Create scene'),
        ...(scene?[form('view','View scene')]:[]),...(key.startsWith('shop:')&&room.tier<5?[form('tier','Upgrade tier')]:[])]});
    if(!a)return;
    try{
      if(a.action==='view'){await scene.view();return;}
      if(a.action==='scene'){await workshopScene(room,true);continue;}
      if(a.action==='tier'){
        if(await dialog().confirm({window:{title:'Expand workshop'},content:'<p>Expand to '+TIERS[room.tier+1]+' and keep installed stations? Recheck adjacency after expansion.</p>',rejectClose:false}))
          await save({...room,tier:room.tier+1,layout:room.layout.concat(Array(SLOTS[room.tier+1]-room.layout.length).fill(null))},room);
        continue;
      }
      if(a.action==='grade'&&enabled('workshopRanks')){
        const id=room.layout[Number(a.lot)],grade=Number(a.grade);
        if(!upgrade(id)||!GRADES[grade-1])throw Error('Select an installed station and tier.');
        await save({...room,grades:{...room.grades,[id]:grade}},room);
        continue;
      }
      const next=install(room,Number(a.lot),a.action==='remove'?null:a.station);
      if(a.action==='remove'&&next.grades){
        next.grades={...next.grades};
        delete next.grades[room.layout[Number(a.lot)]];
      }
      await save(next,room);
    }catch(error){ui.notifications.error(error.message);}
  }
}
export function registerWorkshopHooks(){
  const append=(_app,html)=>{
    if(!game.user.isGM)return;
    const root=html instanceof HTMLElement?html:html?.[0];
    const header=root?.querySelector('.directory-header,.header-actions,header,footer');
    if(!header||root.querySelector('.hbr-open'))return;
    const button=document.createElement('button');
    button.type='button';button.className='hbr-open';button.textContent='Workshops';
    button.onclick=()=>openWorkshops().catch(e=>ui.notifications.error(e.message));
    header.append(button);
  };
  for(const hook of ['renderActorDirectory','renderActorDirectoryPF2e','renderActorDirectoryPF2E'])Hooks.on(hook,append);
}

export function stationSummary(stats,{check=true,time=true,materials=true,quality=false}={}){
  if(!stats?.parts)return '';
  const lines=[];
  for(const part of stats.parts){
    const notes=[];
    if(check&&part.check)notes.push('+'+part.check+' check');
    if(time&&part.time)notes.push('−'+part.time+'% time');
    if(materials&&enabled('workshopMaterials')&&part.rank===stats.best&&!['core','tools'].includes(part.id))notes.push('−'+stats.efficiency+'% materials (best only)');
    if(quality&&!['core','tools'].includes(part.id))notes.push('quality access');
    if(notes.length)lines.push((enabled('workshopRanks')?GRADES[part.rank-1]+' ':'')+part.name+' ('+notes.join(', ')+')');
  }
  return lines.join(' · ');
}
