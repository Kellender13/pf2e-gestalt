// Costs are ledger conventions. PF2e remains responsible for rolls and results.
export const standard=[
  ['income','Earn Income','earn-income',false,0,'Reserve one period per paid day. Resolve wages separately with the GM. Outside a city you need an approved job.'],
  ['craft','Craft','craft',false,0,'Reserve two work hours per period. Roll once when ready. Handle price and item creation on the PF2e card.'],
  ['subsist','Subsist','subsist',true,0,'Reserve full days to secure food and shelter. Use Society in a settlement or Survival outside. Roll separately for each day.'],
  ['forgery','Create Forgery','create-forgery',true,0,'Agree on the document and duration with the GM. Reserve the days worked and make a secret Society check when ready.'],
  ['disease','Treat Disease','treat-disease',true,0,'Reserve days caring for a patient. Resolve the Medicine check with the GM for each treatment.'],
  ['rest','Long-Term Rest','long-term-rest',true,0,'Dedicate whole days to recovery. Resolve healing with the GM. Do not also take a second normal rest for the same time.'],
  ['retrainFeat','Retrain a Feat','retrain',true,7,'Name the feat to replace and its eligible replacement. The GM checks prerequisites and supervises the swap. No bonus feat is granted.'],
  ['retrainSkill','Retrain a Skill Increase','retrain',true,7,'Name the increase to reassign. The GM checks dependencies before moving the increase. No additional rank is granted.'],
  ['retrainClass','Retrain a Class Feature','retrain',true,30,'Name the selectable feature to change. This ledger uses a 30-day month. Book additional days for longer GM requirements before swapping.'],
  ['transferRune','Transfer a Rune','transfer-runes',true,0,'Record downtime for a rune transfer. Resolve eligibility, Crafting check, price and rune transfer separately.'],
  ['repair','Repair','repair',false,0,'Group short repair attempts into a two-hour work period. Resolve individual repairs on their PF2e cards.'],
  ['learnSpell','Learn a Spell','learn-a-spell',false,0,'Reserve two-hour study periods. Apply the spell’s requirements, cost and time. Roll the appropriate tradition skill when ready.'],
  ['market','Buy or Sell Goods','buy-or-sell-goods',false,0,'Reserve periods to find a buyer, source equipment or visit merchants. Complete transactions in inventory.']
].map(([id,name,slug,days,cost,reward])=>({id,name,slug,days,cost,reward,standard:true,area:'any'}));

const esc=x=>foundry.utils.escapeHTML(String(x));
const slugOf=i=>i.system?.slug||i.slug||i.name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
const downtime=i=>['action','feat'].includes(i.type)&&i.system?.traits?.value?.includes('downtime');
export async function references(actor){
  const entries=new Map(),extras=[];
  const add=(item,uuid,owned)=>{
    const slug=slugOf(item);
    const known=standard.filter(a=>a.slug===slug);
    const ref={uuid,name:item.name,slug,owned};
    if(known.length){
      for(const a of known)entries.set(a.id,ref);
    }else if(downtime(item)&&uuid){
      const i=extras.findIndex(e=>e.slug===slug);
      if(i<0)extras.push(ref);
      else if(owned)extras[i]=ref;
    }
  };
  const pack=game.packs?.get('pf2e.actionspf2e');
  if(pack){
    try{
      const index=await pack.getIndex({fields:['system.slug','system.traits.value']});
      for(const i of index)add(i,'Compendium.pf2e.actionspf2e.Item.'+i._id,false);
    }catch(error){console.warn('PF2e action references unavailable',error);}
  }
  for(const item of actor.items??[])if(downtime(item))add(item,item.uuid,true);
  return {entries,extras:extras.sort((a,b)=>a.name.localeCompare(b.name))};
}
const macros={craft:'craft',repair:'repair',subsist:'subsist',forgery:'createForgery',disease:'treatDisease'};
const skills={subsist:['society','survival'],learnSpell:['arcana','nature','occultism','religion']};
export function canLaunch(id){
  const actions=game.pf2e?.actions;
  if(id==='learnSpell')return typeof actions?.get?.('learn-a-spell')?.use==='function';
  return !!macros[id]&&typeof actions?.[macros[id]]==='function';
}
export function rollFields(id,block){
  if(!canLaunch(id))return '';
  const options=skills[id]??[];
  const field=options.length?'<label>Skill <select name="skill">'+options.map(s=>'<option value="'+s+'" '+(s==='survival'&&block.area==='field'?'selected':'')+'>'+s+'</option>').join('')+'</select></label>':'';
  return field+'<p>Reserve and roll launches one check. Time stays booked if you cancel the roll. Use the original action to retry without booking again.</p>';
}
export async function launch(actor,id,skill){
  if(!canLaunch(id))throw Error('PF2e action unavailable. Use the character sheet.');
  if(skills[id]&&!skills[id].includes(skill))throw Error('Choose a valid skill.');
  const actions=game.pf2e.actions;
  if(id==='learnSpell')return actions.get('learn-a-spell').use({actors:[actor],statistic:skill});
  return actions[macros[id]]({actors:actor,...(skill?{skill}:{})});
}
export async function showReference(ref){
  const item=await fromUuid(ref.uuid);
  if(!item?.sheet)throw Error('PF2e reference no longer available.');
  item.sheet.render(true);
}
export function extraMenu(extras){
  return '<label>Downtime action <select name="extra">'+extras.map((x,i)=>'<option value="'+i+'">'+esc(x.name)+(x.owned?' · character':' · PF2e')+'</option>').join('')+'</select></label>';
}
