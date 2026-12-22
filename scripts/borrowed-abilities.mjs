import {MODULE_ID} from './constants.mjs';
import {bardingPropertyRules} from './companions.mjs';
const esc=x=>foundry.utils.escapeHTML(String(x));
const types=['weapon','armor','shield','equipment'];
const select=(name,options)=>'<select name="'+name+'">'+options.map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('')+'</select>';
export function magical(item){
  const s=item?.system;
  return !!(types.includes(item?.type)&&s&&(item.isMagical||s.traits?.value?.some(t=>['magical','arcane','divine','occult','primal'].includes(t))||s.runes?.potency||s.runes?.property?.length));
}
export function matches(source,target,construct=false){
  if(!magical(source)||!target)return false;
  if(construct)return ['weapon','armor'].includes(source.type);
  return source.type===target.type&&source.uuid!==target.uuid&&
    (source.type!=='equipment'||source.system.usage?.value===target.system.usage?.value);
}
export function hostActive(effect){
  const id=effect.flags?.[MODULE_ID]?.training?.host;
  if(!id)return true;
  const item=effect.actor?.items.get(id);
  return !!item?.isEquipped&&item.isInvested!==false;
}
export function abilities(item,weaponId){
  const rows=[];
  for(const rune of item.system.runes?.property??[]){
    const rules=item.type==='weapon'&&weaponId?[{key:'AdjustStrike',mode:'add',property:'property-runes',value:rune,definition:['item:id:'+weaponId]}]:
      item.type==='armor'?bardingPropertyRules([rune]):[];
    rows.push({key:'rune-'+rune,label:'Rune · '+rune,rules});
  }
  for(const [index,r] of (item.system.rules??[]).entries()){
    // Only self-contained rules may be transferred. Never copy grant chains or scripts.
    if(!['FlatModifier','Resistance','Sense','BaseSpeed','DamageDice'].includes(r.key)||r.ignored||
      /@|\{(?:item|actor|rule)\||"selection"|roll-option/.test(JSON.stringify(r))||r.predicate?.length)continue;
    if(['Resistance','BaseSpeed','FlatModifier'].includes(r.key)&&typeof r.value!=='number')continue;
    const rule=structuredClone(r);
    if(item.type==='weapon'&&['DamageDice','FlatModifier'].includes(rule.key)){
      if(!weaponId)continue;
      rule.predicate=['item:id:'+weaponId];
    }
    const label=[rule.key,rule.label,rule.selector,rule.type,rule.value,rule.dieSize].filter(Boolean).join(' · ');
    rows.push({key:'rule-'+index,label,rules:[rule]});
  }
  rows.push({key:'manual',label:'Named activation or other ability',rules:[]});
  return rows;
}
const link=actor=>game.actors.get(actor.getFlag(MODULE_ID,'innovationActor'));
export async function linkInnovation(actor,ask){
  if(!game.user.isGM)throw Error('Only a GM can link an innovation.');
  const choices=game.actors.filter(a=>a.id!==actor.id&&['character','npc'].includes(a.type)).map(a=>[a.id,a.name]);
  const pick=await ask('Link Construct Innovation','<p>Choose the separate Construct Innovation actor for '+esc(actor.name)+'. Its owner needs permission to edit both sheets. Current link · '+esc(link(actor)?.name??'None')+'</p>'+select('actor',[['','Unlink'],...choices]),[['save','Save link'],['back','Back']]);
  if(pick?.action==='save'&&game.user.isGM)await actor.setFlag(MODULE_ID,'innovationActor',pick.actor);
}
const live=e=>!e.isExpired&&!e.system.expired&&e.flags?.[MODULE_ID]?.training?.id==='technique';
function targets(actor,item){
  if(!magical(item))return [];
  const choices=actor.items.filter(i=>matches(item,i)).map(i=>[i.id,i.name]);
  const construct=link(actor);
  if(construct?.isOwner&&matches(item,construct,true))choices.push(['construct','Construct Innovation · '+construct.name]);
  return choices;
}
async function sourceDialog(actor,ask){
  const packs=game.packs.filter(p=>p.documentName==='Item'&&p.visible!==false);
  const pick=await ask('Find a magical source','<p>Choose an item pack or search carried and world items. Leave the name blank to browse.</p>'+
    select('pack',[['','Inventory and world items'],...packs.map(p=>[p.collection,p.metadata.label])])+
    '<label>Item name <input name="query"></label>',[['search','Search'],['back','Back']]);
  if(pick?.action!=='search')return;
  const pack=packs.find(p=>p.collection===pick.pack);
  const items=pack?Array.from(await pack.getIndex({fields:['system.traits.value','system.runes','system.usage.value']})):
    [...actor.items,...game.items.filter(i=>i.visible!==false)];
  const options=items.filter(i=>magical(i)&&i.name.toLowerCase().includes(pick.query.trim().toLowerCase()))
    .map(i=>[pack?'Compendium.'+pack.collection+'.Item.'+i._id:i.uuid,i.name+' · '+i.type]).sort((a,b)=>a[1].localeCompare(b[1]));
  if(!options.length)throw Error('No matching magic items. Try another name or pack.');
  const src=await ask('Source item',select('source',options),[['pick','Choose source'],['back','Back']]);
  if(src?.action==='pick')return fromUuid(src.source);
}
function strikes(actor){
  const ids=new Map();
  for(const a of actor.system.actions??[])if(a.item?.id)ids.set(a.item.id,a.label??a.item.name);
  for(const i of actor.items)if(['weapon','melee'].includes(i.type))ids.set(i.id,i.name);
  return [...ids];
}
export async function pickAbility(actor,ask){
  const item=await sourceDialog(actor,ask);
  if(!item)return;
  if(!magical(item))throw Error('Magic source unavailable.');
  const options=targets(actor,item);
  if(!options.length)throw Error('No matching host. Choose a matching item or have the GM link your Construct Innovation.');
  const host=await ask(item.name,'<p>Choose the recipient. A carried item must be equipped to use its ability.</p>'+select('host',options),[['pick','Choose host'],['back','Back']]);
  if(host?.action!=='pick')return;
  const construct=host.host==='construct'?link(actor):null;
  let strike=construct?null:host.host;
  if(construct&&item.type==='weapon'){
    const list=strikes(construct);
    if(list.length){
      const choice=await ask('Construct strike',select('strike',list),[['pick','Choose strike'],['back','Back']]);
      if(choice?.action!=='pick')return;
      strike=choice.strike;
    }
  }
  const list=abilities(item,strike);
  const pick=await ask('Borrow one ability','<p>'+esc(item.name)+' · 30 days. Preserve activation costs, frequency and restrictions. Resolve manual effects at the table.</p>'+
    select('ability',list.map(r=>[r.key,r.label+(r.rules.length?' · automatic':' · manual')]))+
    '<label>Name of ability if choosing a named activation <input name="name" maxlength="100"></label>',
    [['apply','Apply for 30 days'],['view','Inspect source'],['back','Back']]);
  if(pick?.action==='view')item.sheet.render(true);
  if(pick?.action!=='apply')return;
  return {uuid:item.uuid,host:host.host,recipient:construct?.id??actor.id,strike,ability:pick.ability,name:pick.name};
}
export async function grantAbility(actor,choice,ticket,training){
  const item=await fromUuid(choice.uuid);
  const construct=choice.host==='construct',recipient=construct?link(actor):actor;
  if(!recipient?.isOwner||recipient.id!==choice.recipient||!targets(actor,item).some(([id])=>id===choice.host))throw Error('Source, owner or target changed. Review the ability again.');
  if(actor.itemTypes.effect.some(live)||recipient.itemTypes.effect.some(live))throw Error('A temporary ability is still active.');
  const strike=construct?choice.strike:choice.host;
  if(construct&&strike&&!strikes(recipient).some(([id])=>id===strike))throw Error('Choose a current construct strike.');
  const row=abilities(item,strike).find(a=>a.key===choice.ability);
  const label=row?.key==='manual'?choice.name?.trim().slice(0,100):row?.label;
  if(!label)throw Error('Choose one ability and name any manual activation.');
  const host=construct?recipient.name:actor.items.get(choice.host).name;
  const marker={id:'technique',ticket,key:training,source:item.uuid,host:construct?null:choice.host,recipient:recipient.id};
  const source={name:'Borrowed · '+label+' · '+host,type:'effect',img:item.img,flags:{[MODULE_ID]:{training:marker}},
    system:{level:{value:1},duration:{value:30,unit:'days',expiry:'turn-start',sustained:false},tokenIcon:{show:false},
      description:{value:'<p>'+esc(host)+' · '+esc(label)+' · '+(row.rules.length?'Automatic':'Manual')+'</p><p>Source @UUID['+item.uuid+'] · Respect its limits and costs.</p>'},rules:row.rules}};
  const made=await recipient.createEmbeddedDocuments('Item',[source]);
  const effect=made?.find(i=>i.flags?.[MODULE_ID]?.training?.ticket===ticket);
  if(!effect)throw Error('Ability application cancelled.');
  if(construct){
    try{
      const tracker=structuredClone(source);
      tracker.system.rules=[];
      tracker.name='Training assigned · '+recipient.name;
      const created=await actor.createEmbeddedDocuments('Item',[tracker]);
      if(!created?.length)throw Error('Could not record the construct assignment.');
    }catch(e){await effect.delete();throw e;}
  }
  return source.name;
}
