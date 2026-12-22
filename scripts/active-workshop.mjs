import {MODULE_ID} from './constants.mjs';
import {settingActive} from './settings.mjs';
import {registerLibWrapper} from './util.mjs';
import {TIERS} from './workshop-rules.mjs';
import {WORKSHOPS} from './advanced-crafting.mjs';
import {stationSummary,stationEffects,facilities} from './workshops.mjs';

const slug='hbr-active-workshop';
const enabled=()=>settingActive('activeWorkshopChecks');
const selected=actor=>actor.getFlag(MODULE_ID,'activeWorkshop');
function rooms(){
  // City detection reads GM-only settlement data. Players only see standalone boards.
  if(game.user.isGM)return facilities();
  return (game.settings.get(MODULE_ID,'workshopBoards')?.rooms??[]).filter(r=>r.key.startsWith('shop:'));
}
function current(actor){
  if(!enabled()||actor?.type!=='character'||!actor.isOwner)return null;
  const key=selected(actor);
  return key?rooms().find(r=>r.key===key):null;
}
export function bonus(room,item){
  if(!room||!WORKSHOPS[room.tier])return 0;
  return Math.min(3,WORKSHOPS[room.tier][0]+stationEffects({...room,layout:room.layout??[]},item??{}).check);
}
function modifier(room,amount){
  return new game.pf2e.Modifier({slug,label:'Workshop · '+foundry.utils.escapeHTML(room.label),modifier:amount,type:'circumstance'});
}
export function applyWorkshop(check,context){
  if(check?.slug!=='crafting'||!context||context.isReroll||context.type!=='skill-check')return;
  const options=new Set(context.options??[]);
  if(options.has('hbr:project')||check.modifiers.some(m=>m.slug===slug))return;
  if(!options.has('action:craft')&&(context.action||[...options].some(o=>o.startsWith('action:'))))return;
  const room=current(context.actor??context.origin?.actor);
  const amount=bonus(room,options.has('action:craft')?context.item:null);
  if(amount)check.push(modifier(room,amount));
}

// The sheet calls an imported Craft function. Its check context loses the formula item.
// Forward known formula clicks to the same public PF2e action with its original parameters.
const bound=new WeakSet();
function bindFormulas(pane,actor){
  if(bound.has(pane))return;
  bound.add(pane);
  pane.addEventListener('click',event=>{
    const anchor=event.target.closest('[data-action="craft-item"]');
    const row=anchor?.closest('li[data-item-uuid]');
    const craft=game.pf2e.actions?.craft;
    const flags=actor.flags?.pf2e;
    if(!row||row.dataset.ability||flags?.quickAlchemy||flags?.freeCrafting||typeof craft!=='function'||
      !actor.crafting?.getFormulas||!current(actor))return;
    event.preventDefault();event.stopImmediatePropagation();
    const quantity=Number(row.querySelector('input[data-craft-quantity]')?.value)||1;
    const uuid=row.dataset.itemUuid;
    (async()=>{
      const formula=(await actor.crafting.getFormulas()).find(f=>f.uuid===uuid);
      if(!formula)throw Error('Reopen the sheet to refresh the formula list.');
      const room=current(actor),amount=bonus(room,formula.item);
      await craft({actors:actor,event,quantity,item:formula.item,free:anchor.dataset.free==='true',
        difficultyClass:{value:formula.dc,visible:true,scope:'check'},
        modifiers:amount?[modifier(room,amount)]:[]});
    })().catch(err=>ui.notifications.error(err.message));
  },true);
}
export function renderWorkshop(sheet,element){
  const actor=sheet.actor??sheet.document;
  if(!enabled()||actor?.type!=='character'||!actor.isOwner)return;
  const root=element instanceof HTMLElement?element:element?.[0];
  const pane=root?.querySelector('.crafting-pane,.tab[data-tab="crafting"],section[data-tab="crafting"],[role="tabpanel"][data-tab="crafting"]');
  if(!pane)return;
  pane.querySelector('.hbr-workshop')?.remove();
  const panel=document.createElement('div');
  panel.className='hbr-credit-panel hbr-workshop';
  panel.innerHTML='<label>Active Workshop <select aria-label="Active Workshop"></select></label><small></small>';
  const select=panel.querySelector('select');
  const add=(value,textContent)=>select.append(Object.assign(document.createElement('option'),{value,textContent}));
  add('','None');
  const list=rooms(),key=selected(actor);
  for(const r of list)add(r.key,r.label+' · '+TIERS[r.tier]+' (+'+bonus(r)+')');
  if(key&&!list.some(r=>r.key===key))add(key,'Unavailable · no bonus');
  select.value=key||'';
  panel.querySelector('small').textContent=list.length?'Matching stations add to formula checks, up to +3 total.':'No workshop boards available.';
  select.onchange=async event=>{
    event.stopPropagation();
    select.disabled=true;
    try{
      if(select.value)await actor.setFlag(MODULE_ID,'activeWorkshop',select.value);
      else await actor.unsetFlag(MODULE_ID,'activeWorkshop');
    }catch(err){select.value=key||'';ui.notifications.error(err.message);}
    finally{select.disabled=false;}
  };
  pane.prepend(panel);
  bindFormulas(pane,actor);
}
export function registerActiveWorkshop(){
  if(!enabled())return;
  Hooks.on('preCreateChatMessage',captureWorkshop);
  Hooks.on('renderChatMessageHTML',(message,root)=>renderResult(message,root).catch(e=>console.warn('Workshop result skipped',e)));
  if(!registerLibWrapper('game.pf2e.Check.roll',function(wrapped,check,context,...args){
    try{applyWorkshop(check,context);}catch(err){console.warn('Workshop modifier skipped',err);}
    return wrapped(check,context,...args);
  },'WRAPPER'))return;
  for(const hook of ['renderActorSheet','renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,renderWorkshop);
}

// Preserve the board as it was when the check was made, including for later renders.
function captureWorkshop(message){
  const context=message.flags?.pf2e?.context;
  if(!context?.options?.includes('action:craft')||context.options.includes('hbr:project'))return;
  if(!['workshopDetails','workshopNativeTime','workshopMaterials'].some(key=>settingActive(key)))return;
  const room=current(message.actor);
  if(!room?.layout)return;
  const {label,tier,layout,grades={}}=room;
  message.updateSource({['flags.'+MODULE_ID+'.craftRoom']:{label,tier,layout,grades}});
}
export function workshopDays(days,tier,time){
  return Math.ceil(days*WORKSHOPS[tier][1]*(100-time)/100);
}
export async function renderResult(message,root){
  const room=message.flags?.[MODULE_ID]?.craftRoom;
  if(!room?.layout||!WORKSHOPS[room.tier])return;
  const details=settingActive('workshopDetails'),speed=settingActive('workshopNativeTime');
  if(!details&&!speed)return;
  const card=root.querySelector('[data-crafting-result][data-item-uuid]');
  const target=card?.querySelector('.card-content')??root.querySelector('.message-content');
  if(!target||target.dataset.workshopResult)return;
  const item=card?await fromUuid(card.dataset.itemUuid):null;
  if(target.dataset.workshopResult)return;
  target.dataset.workshopResult='true';
  const stats=stationEffects(room,item??{});
  const lines=[];
  const paid=card?.querySelector('button[data-action="pay-crafting-costs"]');
  if(speed&&paid){
    const fields=target.querySelectorAll('p');
    const days=Array.from(fields).find(p=>p.querySelector('strong')?.textContent.trim()===game.i18n.localize('PF2E.Actions.Craft.Details.DaysForNoCost').trim());
    const node=days?.lastChild;
    if(node?.nodeType===3&&/^\s*\d+\s*$/.test(node.textContent)){
      const base=Number(node.textContent),adjusted=workshopDays(base,room.tier,stats.time);
      if(base!==adjusted){
        node.textContent=' '+adjusted;
        lines.push('Workshop extra days '+base+' → '+adjusted+' (before calendar tracking)');
      }
    }
  }
  if(details){
    const [base,mult]=WORKSHOPS[room.tier];
    lines.push(room.label+' · '+TIERS[room.tier]+' +'+base+' · Combined +'+bonus(room,item)+' circumstance (cap +3)');
    if(speed&&paid)lines.push('Time ×'+mult+' then −'+stats.time+'% (cap 75%)');
    lines.push(stationSummary(stats,{time:speed&&!!paid,materials:!!paid&&(settingActive('craftSalvage')||settingActive('requireMaterials'))}));
  }
  for(const text of lines.filter(Boolean)){
    const p=document.createElement('p');
    p.textContent=text;
    target.append(p);
  }
}
