import {MODULE_ID} from './constants.mjs';
import {CORE_SKILLS} from './paragon-rules.mjs';
import {settingActive} from './settings.mjs';

export const courses=[
  ['skillTraining','Skill training','any',40,'Spend 40/80/120/160 days to reach Trained/Expert/Master/Legendary. Expert requires level 3, Master 7 and Legendary 15.'],
  ['languageTraining','Language training','any',30,'Learn one language permanently. Agree on access to a teacher or reference with the GM.'],
  ['featTraining','Feat training','any',80,'80 days at level 1 plus 10 per additional feat level. Each choice requires separate GM approval.'],
  ['specialization','Focused practice','any',12,'Gain +1 circumstance on a selected skill, Perception, initiative or saving throw for 30 days.'],
  ['technique','Temporary ability','any',20,'Choose movement, senses, resistance or a matching magic item ability for 30 days.']
];
export const isCourse=id=>courses.some(c=>c[0]===id);
const esc=s=>foundry.utils.escapeHTML(String(s));
const ranks=['Untrained','Trained','Expert','Master','Legendary'];
const techniques=[
  ['climb','Climb Speed 10 feet',{key:'BaseSpeed',selector:'climb',value:10}],
  ['swim','Swim Speed 10 feet',{key:'BaseSpeed',selector:'swim',value:10}],
  ['night','Low-light vision',{key:'Sense',selector:'low-light-vision'}],
  ['scent','Imprecise scent 30 feet',{key:'Sense',selector:'scent',acuity:'imprecise',range:30}],
  ['dark','Darkvision',{key:'Sense',selector:'darkvision'}],
  ['stride','Land Speed +5 feet',{key:'FlatModifier',selector:['land-speed'],type:'status',value:5}],
  ...['cold','fire','electricity','acid','sonic','poison','mental','force'].map(type=>[type,type+' resistance 3',{key:'Resistance',type,value:3}])
];
const existing=actor=>actor.itemTypes.effect.filter(e=>!e.isExpired&&!e.system.expired&&e.flags?.[MODULE_ID]?.training);
const known=(actor,uuid)=>actor.itemTypes.feat.some(i=>[i.sourceId,i._stats?.compendiumSource,i.flags?.[MODULE_ID]?.training?.uuid].includes(uuid));
const skillLabel=slug=>game.i18n.localize(CONFIG.PF2E.skills[slug]?.label??slug);
export function choices(actor,id){
  if(id==='skillTraining')return CORE_SKILLS.flatMap(skill=>{
    const rank=actor.system.skills[skill]?.rank??0;
    return rank<4&&actor.level>=[1,3,7,15][rank]?[[skill+'-'+(rank+1),skillLabel(skill)+' · '+ranks[rank+1],
      {key:'ActiveEffectLike',mode:'upgrade',path:'system.skills.'+skill+'.rank',value:rank+1}]]:[];
  });
  if(id==='languageTraining')return Object.entries(CONFIG.PF2E.languages)
    .filter(([slug])=>!actor.system.details.languages.value.includes(slug))
    .map(([slug,key])=>[slug,game.i18n.localize(key),{key:'ActiveEffectLike',mode:'add',path:'system.build.languages.granted',value:{slug,source:'Downtime'}}]);
  if(id==='specialization')return [...CORE_SKILLS,'perception','initiative','fortitude','reflex','will'].map(slug=>
    [slug,CORE_SKILLS.includes(slug)?skillLabel(slug):slug,{key:'FlatModifier',selector:[slug],type:'circumstance',value:1}]);
  if(id==='technique')return techniques;
  return [];
}
export function courseEffect(actor,id,key,ticket){
  const entry=choices(actor,id).find(row=>row[0]===key);
  if(!entry)throw Error('Training eligibility changed. Choose another target.');
  const timed=['specialization','technique'].includes(id);
  if(existing(actor).some(e=>e.flags[MODULE_ID].training.id===id&&(timed||e.flags[MODULE_ID].training.key===key)))throw Error('That training is still active. Keep your completed course for later.');
  return {type:'effect',name:'Downtime · '+entry[1],img:'icons/sundries/books/book-open-brown.webp',
    flags:{[MODULE_ID]:{training:{id,key,ticket}}},
    system:{level:{value:1},description:{value:'<p>'+esc(entry[1])+' · '+(timed?'30 days of world time':'Permanent training')+'</p>'},
      duration:{unit:timed?'days':'unlimited',value:timed?30:-1,expiry:timed?'turn-start':null,sustained:false},tokenIcon:{show:false},rules:[entry[2]]}};
}
const prefix='Compendium.pf2e.feats-srd.Item.';
export async function featSource(actor,uuid){
  if(typeof uuid!=='string'||!uuid.startsWith(prefix)||!/^\w{16}$/.test(uuid.slice(prefix.length)))throw Error('Select a PF2e feat.');
  const feat=await fromUuid(uuid);
  if(feat?.type!=='feat'||feat.uuid!==uuid||!(feat.system.level.value<=actor.level)||known(actor,uuid))throw Error('Feat unavailable, already known or above your level.');
  return feat;
}
export async function featChoices(actor){
  const pack=game.packs.get('pf2e.feats-srd');
  if(!pack)throw Error('PF2e Feats compendium unavailable.');
  const index=await pack.getIndex({fields:['system.level.value','system.category']});
  return Array.from(index).filter(f=>f.system.level.value<=actor.level&&!known(actor,prefix+f._id))
    .map(f=>[prefix+f._id,f.name+' · '+f.system.category+' '+f.system.level.value,f.system.level.value]);
}
export function choiceMenu(list,preferred){
  if(!list.length)throw Error('No eligible training targets are available.');
  return '<label>Training target <select name="training">'+list.sort((a,b)=>a[1].localeCompare(b[1])).map(([key,name])=>'<option value="'+esc(key)+'"'+(preferred===key?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
}
const reviewing=new Set();
const requestOf=m=>m.getFlag(MODULE_ID,'trainingRequest');
const reviewer=()=>settingActive('expandedDowntime')&&game.user.isGM&&game.users.activeGM?.id===game.user.id;
export async function requestFeat(actor,uuid,ticket){
  const feat=await featSource(actor,uuid);
  const gms=game.users.filter(u=>u.isGM).map(u=>u.id);
  if(!gms.length)throw Error('No GM available.');
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:[...new Set([...gms,game.user.id])],
    content:'<p><strong>Feat training · '+esc(actor.name)+'</strong> requests '+esc(feat.name)+'.</p>',
    flags:{[MODULE_ID]:{trainingRequest:{actor:actor.uuid,uuid,ticket}}}});
}
export async function reviewTraining(message,grant){
  if(!reviewer()||reviewing.has(message.id)||message.getFlag(MODULE_ID,'trainingDecision'))return;
  const req=requestOf(message);
  if(!req)return;
  reviewing.add(message.id);
  try{
    const actor=await fromUuid(req.actor);
    const valid=()=>reviewer()&&actor?.type==='character'&&message.author&&actor.testUserPermission(message.author,'OWNER')&&
      Number.isSafeInteger(req.ticket)&&actor.getFlag(MODULE_ID,'downtime')?.ready?.featTraining?.ticket===req.ticket&&
      !message.getFlag(MODULE_ID,'trainingDecision');
    if(!valid())throw Error('Training request expired or ownership changed.');
    const feat=await featSource(actor,req.uuid);
    const prerequisites=feat.system.prerequisites?.value?.map(r=>r.value).join(', ')||'None listed';
    const decision=await foundry.applications.api.DialogV2.wait({window:{title:'Approve individual feat'},rejectClose:false,
      content:'<p>'+esc(actor.name)+' · level '+actor.level+'</p><h3>'+esc(feat.name)+'</h3><p>'+esc(feat.system.category)+' · level '+feat.system.level.value+' · '+esc(feat.system.traits?.rarity??'common')+'</p><p>Prerequisites · '+esc(prerequisites)+'</p><p>Verify access, prerequisites and any choices before granting this bonus feat.</p>',
      buttons:[{action:'view',label:'Inspect feat',callback:()=>{feat.sheet.render(true);return 'later';}},
        {action:'later',label:'Later',callback:()=>'later'},{action:'deny',label:'Decline',callback:()=>'deny'},{action:'approve',label:'Approve this feat',callback:()=>'approve'}]});
    if(!valid()||!['approve','deny'].includes(decision))return;
    if(decision==='approve')await grant(actor,req.uuid,req.ticket);
    await message.setFlag(MODULE_ID,'trainingDecision',decision==='approve'?'Approved':'Declined · choose another feat');
  }finally{reviewing.delete(message.id);}
}
export function registerApprovals(grant){
  const review=m=>reviewTraining(m,grant).catch(e=>ui.notifications.error(e.message));
  Hooks.on('createChatMessage',m=>{if(reviewer()&&requestOf(m))void review(m);});
  Hooks.on('renderChatMessageHTML',(m,root)=>{
    if(!requestOf(m)||root.querySelector('.hbr-training'))return;
    const decision=m.getFlag(MODULE_ID,'trainingDecision');
    if(!decision&&!reviewer())return;
    const el=document.createElement(decision?'p':'button');
    el.className='hbr-training';el.textContent=decision||'Review feat request';
    if(!decision){el.type='button';el.onclick=()=>review(m);}
    (root.querySelector('.message-content')??root).append(el);
  });
}

export const featCost=level=>80+10*Math.max(0,level-1);
export const scaled=id=>id==='skillTraining'||id==='featTraining';
export async function coursePlan(actor,id,key){
  if(id==='featTraining'){
    const feat=await featSource(actor,key);
    return {key,cost:featCost(feat.system.level.value),target:feat.name};
  }
  const choice=choices(actor,id).find(c=>c[0]===key);
  if(!choice)throw Error('Choose an eligible skill rank.');
  return {key,cost:40*choice[2].value,target:choice[1]};
}
export async function trainingList(actor,id,ready){
  const list=id==='featTraining'?await featChoices(actor):choices(actor,id);
  if(!scaled(id))return list;
  return list.map(([key,name,data])=>{
    const cost=id==='featTraining'?featCost(data):40*data.value;
    return [key,name+' · '+cost+' days',cost];
  }).filter(row=>!ready?.cost||row[2]<=ready.cost);
}
