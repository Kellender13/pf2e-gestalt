import {MODULE_ID} from './constants.mjs';
import {settingActive} from './settings.mjs';
import {paymentLocks} from './credit.mjs';

const raw=i=>i._source?.system??i.system;
const title=s=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase());
const ranks=['','', 'Greater','Major','Mythic'];
const shieldRanks=['','Minor','Lesser','Moderate','Greater','Major','Supreme'];
const keys={weapon:['potency','striking'],armor:['potency','resilient'],shield:['reinforcing']};
const tagged=i=>i.getFlag?.(MODULE_ID,'attachment');
const same=(a,b)=>a?.kind===b?.kind&&a?.host===b?.host&&a?.value===b?.value&&a?.grade===b?.grade;
export function componentName({kind,host,value,grade}){
  if(kind==='ingot')return title(value)+' Ingot ('+title(grade)+' Grade)';
  const label=kind==='property'?title(value):kind==='potency'?'+'+value+' Potency':
    [(kind==='reinforcing'?shieldRanks:ranks)[value],title(kind)].filter(Boolean).join(' ');
  return label+' Rune ('+title(host)+')';
}
export function installed(item){
  const s=raw(item)??{},parts=[];
  function read(host,runes){
    if(!runes||!keys[host])return;
    for(const kind of keys[host])if(runes[kind])parts.push({host,kind,value:runes[kind]});
    for(const value of runes.property??[])if(value)parts.push({host,kind:'property',value});
  }
  read(item.type,s.runes);
  if(item.type==='shield')read('weapon',s.traits?.integrated?.runes);
  if(s.material?.type)parts.push({kind:'ingot',value:s.material.type,grade:s.material.grade||'standard'});
  return parts;
}
export function componentItems(parts,quantity){
  const rows=[];
  for(const part of parts){
    const prior=rows.find(i=>same(i.flags[MODULE_ID].attachment,part));
    if(prior){prior.system.quantity+=quantity;continue;}
    const ingot=part.kind==='ingot';
    rows.push({type:'equipment',name:componentName(part),img:ingot?'icons/commodities/metal/ingot-steel.webp':'systems/pf2e/icons/equipment/runes/weapon-property-runes/weapon-property-runes.webp',
      flags:{[MODULE_ID]:{attachment:part}},system:{quantity,usage:{value:'held-in-one-hand'},price:{value:{},per:1},bulk:{value:0},
        description:{value:'<p>Recovered component. Open a compatible item’s Details tab, select this component and click Attach. One unit is consumed.</p>'}}});
  }
  return rows;
}
export const sameComponent=(item,row)=>item.type==='equipment'&&!item.system.temporary&&same(tagged(item),row.flags[MODULE_ID].attachment);
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function readPart(item,host,data){
  if(tagged(item))return tagged(item);
  const slug=norm(item.slug||item.system.slug||item.name);
  if(slug.includes('ingot')){
    for(const m of data.preciousMaterials?.materials??[]){
      const {type,grade}=JSON.parse(m.value);
      if(type&&[type+'ingot'+grade+'grade',grade+'grade'+type+'ingot',type+'ingot'+grade,
        ...(grade==='standard'?[type+'ingot']:[])].some(x=>norm(x)===slug))return {kind:'ingot',value:type,grade};
    }
  }
  const usage=item.system.usage?.value??'';
  if(!usage.startsWith('etched-')&&!item.system.traits?.value?.includes('rune')&&!slug.includes('rune'))return null;
  if(['armor','weapon','shield'].some(k=>usage.includes(k)&&k!==host))return null;
  const id=slug.replace('rune','');
  for(const kind of keys[host]){
    for(let value=1;value<=(kind==='reinforcing'?6:4);value++){
      const rank=norm((kind==='reinforcing'?shieldRanks:ranks)[value]);
      const variants=kind==='potency'?[value+host+kind,host+kind+value,host+value+kind]:[rank+kind,kind+rank];
      if(variants.includes(id))return {kind,host,value};
    }
  }
  for(const r of Object.values((data.runeTypes??data.weaponRunes)?.property??{})){
    if(id===norm(r.slug)||id===norm(r.slug).replace(/^(greater|major|lesser|minor)(.+)$/,'$2$1')||id===norm(game.i18n.localize(r.name)))return {kind:'property',host,value:r.slug};
  }
  return null;
}
export function planAttachment(h,item,data){
  const s=raw(h);
  if(!keys[h.type]||h.quantity!==1||h.isSpecific||s.specific||s.grade||h.isIdentified===false||
    item===h||item.parentItem||item.isIdentified===false||item.system.temporary||item.isHeld||item.contents?.size||item.subitems?.size||
    !Number.isSafeInteger(item.quantity)||item.quantity<1||!['equipment','treasure','consumable'].includes(item.type))return null;
  const integrated=h.type==='shield'&&s.traits?.integrated?.runes;
  const part=readPart(item,integrated?'weapon':h.type,data)??(integrated?readPart(item,'shield',data):null);
  if(!part)return null;
  const {host,kind,value,grade}=part;
  if(kind==='ingot'){
    if(s.material?.type||!data.preciousMaterials?.materials?.some(m=>{
      const v=JSON.parse(m.value);return v.type===value&&v.grade===grade;
    }))return null;
    return {path:'system.material',before:{type:null,grade:null},after:{type:value,grade}};
  }
  const weapon=integrated&&host==='weapon';
  if(!weapon&&host!==h.type)return null;
  const runes=weapon?integrated:s.runes,types=weapon?data.weaponRunes:data.runeTypes;
  if(!runes)return null;
  const path=(weapon?'system.traits.integrated.runes.':'system.runes.')+kind;
  if(kind==='property'){
    const current=runes.property??[];
    if(!Object.values(types?.property??{}).some(r=>r.slug===value)||current.length>=(data.propertyRuneSlots?.length??0)||
      current.some(x=>norm(x).replace(/^(greater|major|lesser|minor)/,'')===norm(value).replace(/^(greater|major|lesser|minor)/,'')))return null;
    return {path,before:[...current],after:[...current,value]};
  }
  if(!keys[host]?.includes(kind)||!Number.isInteger(value)||value<1||runes[kind]||
    (kind==='reinforcing'?!data.reinforcing?.[value]:data.abpEnabled||!types?.[kind]?.[value]))return null;
  return {path,before:0,after:value};
}
function applied(h,plan){
  const v=plan.path.split('.').slice(1).reduce((o,k)=>o?.[k],raw(h));
  return plan.path==='system.material'?v?.type===plan.after.type&&v.grade===plan.after.grade:
    Array.isArray(v)?v.length===plan.after.length&&plan.after.every(x=>v.includes(x)):v===plan.after;
}
export async function attach(h,id,sheet){
  const a=h.actor;
  if(!a?.isOwner||!h.isOwner||!settingActive('attachComponents')||paymentLocks.has(a.uuid))throw Error('Attachment unavailable.');
  paymentLocks.add(a.uuid);
  try{
    const data=await sheet.getData(),item=a.items.get(id);
    const plan=item&&a.items.get(h.id)===h&&planAttachment(h,item,data);
    if(!plan)throw Error('Check the selected component and target again.');
    const n=item.quantity;
    try{
      await h.update({[plan.path]:plan.after});
      if(!applied(h,plan))throw Error('The item did not accept this component.');
      if(a.items.get(id)!==item||item.quantity!==n)throw Error('Component stack changed.');
      if(n===1)await item.delete();
      else await item.update({'system.quantity':n-1});
      if(n===1?a.items.has(id):a.items.get(id)?.quantity!==n-1)throw Error('Component use cancelled.');
    }catch(error){
      if(applied(h,plan))await h.update({[plan.path]:plan.before});
      throw error;
    }
  }finally{paymentLocks.delete(a.uuid);}
}
