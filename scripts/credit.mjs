import {pay,refund} from './coin-payment.mjs';
import {materialPrice,stationEffects} from './workshops.mjs';
import {tradeKind,unitCP} from './trade-materials.mjs';
import {recipeFor} from './salvage.mjs';
import {GENERIC,catalog,portions,requirement,describeParts,sources,grantStock} from './materials.mjs';
import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

export const paymentLocks=new Set();
const active=a=>enabled('craftSalvage')&&a?.type==='character'&&a.isOwner;
const read=a=>structuredClone(a.getFlag(MODULE_ID,'craftProjects')??{credit:0,projects:[],designs:[]});
const save=(a,s)=>a.setFlag(MODULE_ID,'craftProjects',s);
const gp=n=>(n/100).toFixed(2)+' gp';
const escapeHtml=s=>foundry.utils.escapeHTML(String(s));
// Use provenance rather than a name match. The separate Armaments pack is excluded.
export function materialUnit(item){
  const own=item.getFlag?.(MODULE_ID,'materialCP');
  if(own!=null)return own;
  if(item.type!=='treasure'||item.isCurrency||item.system?.temporary||item.system?.stackGroup==='coins')return 0;
  if(!game.modules?.get('kctg-2e')?.active||!enabled('krisTradeGoods'))return 0;
  const source=item._stats?.compendiumSource??item.sourceId??item.flags?.core?.sourceId??item.uuid;
  if(!/^Compendium\.kctg-2e\.kctg-2e\.(?:Item\.)?[a-zA-Z0-9]{16}$/.test(source))return 0;
  if(item.img?.includes('/coinage-currency/'))return 0;
  return unitCP(item.price??item.system?.price);
}
// Value follows the actual embedded items. No grant on create or sale hooks.
function stock(actor){
  return Array.from(actor.items?.values?.()??[]).filter(i=>i.type==='treasure'&&!i.isCurrency&&!i.system?.temporary)
    .map(item=>({item,unit:materialUnit(item),qty:item.quantity}))
    .filter(r=>Number.isSafeInteger(r.unit)&&r.unit>0&&Number.isSafeInteger(r.qty)&&r.qty>0)
    .sort((a,b)=>a.unit-b.unit||a.item.id.localeCompare(b.item.id));
}
export function balanceOf(actor,ledger=read(actor)){
  const balance=stock(actor).reduce((sum,r)=>sum+r.unit*r.qty,ledger.credit);
  if(!Number.isSafeInteger(balance)||balance<0)throw Error('Invalid Crafting Credit balance.');
  return balance;
}
export function planCredit(actor,ledger,amount){
  const rows=[];
  let due=amount-ledger.credit;
  for(const r of stock(actor)){
    if(due<=0)break;
    const take=Math.min(r.qty,Math.ceil(due/r.unit));
    rows.push({...r,take});
    due-=take*r.unit;
  }
  if(due>0)throw Error('Materials changed. Review the balance again.');
  const remainder=Math.max(0,-due);
  const returns=rows.length&&remainder&&enabled('physicalCredit')?[{name:GENERIC,cp:remainder}]:[];
  const change=returns.length?0:remainder;
  const detail=rows.length?'Consume '+rows.map(r=>r.take+' × '+r.item.name).join(', ')+'. Change: '+gp(remainder)+(returns.length?' in generic stock':''):'';
  return {rows,change,returns,detail,key:JSON.stringify([ledger.credit,...rows.map(r=>[r.item.id,r.qty,r.unit,r.take])])};
}
export function purchasePlan(actor,ledger,item,retail,total,amount=0,coinsOnly=false,loss=false){
  const strict=!loss&&enabled('requireMaterials');
  if(coinsOnly||(!strict&&!amount)){
    const bill=creditSplit(total,ledger.credit,0);
    return {...bill,plan:{rows:[],change:ledger.credit,detail:'Coins only',key:'coins:'+total},required:0};
  }
  if(amount&&!enabled('craftSalvage'))throw Error('Crafting Credit is disabled.');
  const required=strict?requirement(retail,total):0;
  const available=stock(actor),rows=[],returns=[],missing=[];
  const initial=balanceOf(actor,ledger);
  if(!strict)creditSplit(total,initial,amount);
  const needs=portions(recipeFor(item),strict?required:amount);
  function reserve(row,take){
    const existing=rows.find(r=>r.item.id===row.item.id);
    if(existing)existing.take+=take;
    else rows.push({...row,take});
    row.qty-=take;
  }
  const nameOf=row=>row.item.getFlag?.(MODULE_ID,'materialName')||
    (row.item.getFlag?.(MODULE_ID,'materialCP')?row.item.name:tradeKind(row.item)??row.item.name);
  for(const need of needs){
    let due=need.cp;
    for(const row of available){
      if(!due)break;
      if(!row.qty||nameOf(row).toLowerCase()!==need.name.toLowerCase())continue;
      const take=Math.min(row.qty,Math.ceil(due/row.unit));
      reserve(row,take);
      due-=take*row.unit;
      if(due<0){returns.push({name:need.name,cp:-due,containerId:row.item.system?.containerId??null});due=0;}
    }
    if(due)missing.push({...need,cp:due});
  }
  for(const need of missing){
    for(const row of available){
      if(!need.cp)break;
      if(!row.qty||nameOf(row)!==GENERIC||row.unit!==1)continue;
      const take=Math.min(need.cp,row.qty);
      reserve(row,take);need.cp-=take;
    }
  }
  for(let i=missing.length-1;i>=0;i--)if(!missing[i].cp)missing.splice(i,1);
  if(!strict){
    // Optional credit is a ceiling. Let coins cover missing shares, never unrelated stock.
    const shortage=missing.reduce((sum,r)=>sum+r.cp,0);
    const stored=Math.min(ledger.credit,shortage);
    const spent=amount-shortage+stored;
    if(!spent)throw Error('No matching materials or generic credit. Pay with coins or bring '+describeParts(needs)+'.');
    const bill=creditSplit(total,initial,spent);
    const change=ledger.credit-stored+(enabled('physicalCredit')?0:returns.reduce((sum,r)=>sum+r.cp,0));
    if(!enabled('physicalCredit'))returns.length=0;
    const detail=['Recipe: '+describeParts(needs),rows.length?'Consume '+rows.map(r=>r.take+' × '+r.item.name).join(', '):'',
      stored?'Stored credit '+gp(stored):'',returns.length?'Return '+describeParts(returns):'',
      spent<amount?'Missing shares paid in coins: '+gp(amount-spent):''].filter(Boolean).join('. ');
    const key=JSON.stringify(['optional',needs,returns,spent,ledger.credit,...rows.map(r=>[r.item.id,r.qty,r.unit,r.take])]);
    return {...bill,required:0,plan:{rows,change,detail,key,returns}};
  }
  if(missing.length)throw Error('Required: '+describeParts(needs)+'. Missing: '+describeParts(missing)+'.');
  const balance=ledger.credit+available.reduce((sum,r)=>sum+r.unit*r.qty,0);
  const max=enabled('craftSalvage')?Math.min(balance,total-required):0;
  const bill=creditSplit(total-required,balance,amount);
  let due=amount-ledger.credit;
  for(const row of available){
    if(due<=0)break;
    if(!row.qty)continue;
    const take=Math.min(row.qty,Math.ceil(due/row.unit));
    const prior=rows.find(r=>r.item.id===row.item.id);
    if(prior)prior.take+=take;
    else rows.push({...row,take});
    due-=take*row.unit;
  }
  const excess=Math.max(0,-due);
  const change=amount>ledger.credit&&enabled('physicalCredit')?0:excess;
  const reported=returns.reduce((sum,r)=>sum+r.cp,0);
  if(excess>change)returns.push({name:GENERIC,cp:excess-change});
  const detail='Recipe: '+describeParts(needs)+'. Consume '+rows.map(r=>r.take+' × '+r.item.name).join(', ')+
    (returns.length?'. Return '+describeParts(returns):'');
  const key=JSON.stringify([needs,returns,amount,ledger.credit,...rows.map(r=>[r.item.id,r.qty,r.unit,r.take])]);
  return {...bill,remaining:bill.remaining+reported,max,required,plan:{rows,change,detail,key,returns}};
}
export async function consumeStock(actor,plan){
  const undo=[];
  async function restore(){
    for(const reverse of undo.reverse())await reverse();
  }
  try{
    for(const {item,qty,take,unit} of plan.rows){
      const live=actor.items.get(item.id);
      if(!live||live.quantity!==qty||materialUnit(live)!==unit)throw Error('Material stack changed.');
      if(take===qty){
        const original=live.toObject();
        await live.delete();
        if(actor.items.has(item.id))throw Error('Material removal was cancelled.');
        undo.push(()=>actor.createEmbeddedDocuments('Item',[original],{keepId:true}));
      }else{
        await live.update({'system.quantity':qty-take});
        if(actor.items.get(item.id)?.quantity!==qty-take)throw Error('Material update was cancelled.');
        undo.push(()=>live.update({'system.quantity':qty}));
      }
    }
    if(plan.returns?.length)undo.push(await grantStock(actor,await sources(plan.returns)));
    return restore;
  }catch(error){await restore();throw error;}
}
export function creditSplit(total,balance,amount){
  if(![total,balance,amount].every(n=>Number.isSafeInteger(n)&&n>=0)||amount>Math.min(total,balance))
    throw Error('Check the amount against the current balance and price.');
  return {coins:total-amount,credit:amount,remaining:balance-amount};
}
const handlesCoins=()=>enabled('requireMaterials')||enabled('advancedCrafting')||enabled('criticalCrafting');
async function exclusive(actor,task,materialPayment=false){
  if((!active(actor)&&!(materialPayment&&handlesCoins()&&actor?.isOwner&&actor.type==='character'))||paymentLocks.has(actor.uuid))throw Error('Credit unavailable or payment in progress.');
  paymentLocks.add(actor.uuid);
  try{return await task(read(actor));}finally{paymentLocks.delete(actor.uuid);}
}
export function receipt(actor,label,text){
  const whisper=game.users.filter(u=>u.active&&(u.isGM||actor.testUserPermission(u,'OWNER'))).map(u=>u.id);
  return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper,
    content:'<div class="pf2e chat-card"><strong>'+escapeHtml(label)+'</strong><p>'+escapeHtml(text)+'</p></div>'})
    .catch(()=>ui.notifications.warn('Saved, but the chat receipt could not be posted.'));
}
export function awardCredit(actor,amount,source,material){
  return exclusive(actor,async s=>{
    if(!game.user.isGM||!['Foraging','Found materials','Salvage','Harvesting'].includes(source)||
      !Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(s.credit+amount))throw Error('GM approval and a positive value in whole copper are required.');
    if(enabled('physicalCredit'))await grantStock(actor,await sources([{name:material||GENERIC,cp:amount}]));
    else {s.credit+=amount;await save(actor,s);}
    await receipt(actor,source,'Crafting Credit +'+gp(amount)+' · Balance '+gp(balanceOf(actor,s)));
  });
}
async function openBalance(actor){
  const stored=read(actor).credit;
  const lines=stock(actor).map(r=>'<li>'+r.qty+' × '+escapeHtml(r.item.name)+' · '+gp(r.qty*r.unit)+'</li>').join('');
  const content='<p>Crafting Credit · '+gp(balanceOf(actor))+'</p><p>Stored '+gp(stored)+' · Materials '+gp(balanceOf(actor)-stored)+'</p><ul>'+lines+'</ul><p>Sell All Treasure includes these materials. Transfers and sales remove their credit.</p><p>Choose credit on a Craft chat card to apply it before coins.</p>';
  if(!game.user.isGM)return foundry.applications.api.DialogV2.prompt({window:{title:'Crafting Credit'},content,ok:{label:'Close'}});
  const backed=enabled('physicalCredit');
  const picker=backed?'<label>Material <select name="material">'+Object.keys(catalog).map(name=>'<option>'+escapeHtml(name)+'</option>').join('')+'</select></label>':'';
  const data=await foundry.applications.api.DialogV2.wait({window:{title:'Crafting Credit'},rejectClose:false,
    content:content+picker+'<label>Source <select name="source"><option>Foraging</option><option>Found materials</option><option>Salvage</option><option>Harvesting</option></select></label><label>Value in gp <input name="value" type="number" min="0.01" step="0.01"></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},...(stored&&backed?[{action:'convert',label:'Convert stored credit',callback:()=>({convert:true})}]:[]),{action:'award',label:'Award credit',callback:(_,b)=>({material:b.form.elements.namedItem('material')?.value,value:b.form.elements.namedItem('value').value,source:b.form.elements.namedItem('source').value})}]});
  if(data?.convert)return exclusive(actor,async s=>{
    if(!game.user.isGM||s.credit!==stored)throw Error('Balance changed.');
    const undo=await grantStock(actor,await sources([{name:GENERIC,cp:stored}]));
    try{s.credit=0;if(!await save(actor,s))throw Error('Conversion cancelled.');}catch(e){await undo();throw e;}
  });
  if(data)await awardCredit(actor,Math.round(Number(data.value)*100),data.source,data.material);
}
function priceCoins(actor,item,qty){
  const current=actor.inventory.currency?.constructor;
  const Coins=current?.fromPrice?current:actor.inventory.coins.constructor;
  return Coins.fromPrice(item.price,qty);
}
function craftPrice(actor,item,qty,half,room){
  const price=priceCoins(actor,item,qty);
  const value=(half?price.scale(0.5):price).copperValue;
  return room?.layout&&enabled('activeWorkshopChecks')?materialPrice(value,stationEffects(room,item)):value;
}
export async function payCard(actor,item,qty,half,total,amount,expected,room,coinsOnly=false){
  return exclusive(actor,async s=>{
    if((enabled('requireMaterials')&&total<1)||!Number.isSafeInteger(qty)||qty<1||(!coinsOnly&&!amount&&!enabled('requireMaterials'))||craftPrice(actor,item,qty,half,room)!==total)throw Error('Reopen the card to check the price.');
    if(materialUnit(item))throw Error('Crafting currency cannot be manufactured.');
    const bill=purchasePlan(actor,s,item,craftPrice(actor,item,qty,false,room),total,amount,coinsOnly);
    const plan=bill.plan;
    if(expected&&expected!==plan.key)throw Error('Credit changed. Review payment again.');
    const source=item.toObject();
    delete source._id;
    source.system.quantity=qty;
    source.flags??={};source.flags[MODULE_ID]??={};
    source.flags[MODULE_ID].crafted={paid:total,quantity:qty};
    if(item.uuid?.startsWith('Compendium.'))source._stats={...source._stats,compendiumSource:item.uuid};
    const prior=s.credit;
    // Inventory-only payments need no flag update. A no-op can return no document.
    const changed=prior!==plan.change;
    if(changed){
      s.credit=plan.change;
      await save(actor,s);
      if(read(actor).credit!==plan.change)throw Error('Crafting Credit could not be saved. No coins or materials were taken.');
    }
    let charged=false,restore;
    try{
      if(bill.coins){
        charged=await pay(actor,bill.coins);
        if(!charged)throw Error('Insufficient coins.');
      }
      restore=await consumeStock(actor,plan);
      const created=await actor.createEmbeddedDocuments('Item',[source]);
      if(!created?.length)throw Error('Item creation failed.');
    }catch(error){
      if(restore)await restore();
      if(charged)await refund(actor,bill.coins);
      if(changed){
        const current=read(actor);
        current.credit=prior;
        await save(actor,current);
        if(read(actor).credit!==prior)throw Error('Stored credit refund failed. Ask the GM to check the balance before retrying.',{cause:error});
      }
      throw error;
    }
    await receipt(actor,qty+' × '+item.name,'Paid '+gp(bill.required)+' materials + '+gp(bill.credit)+' credit + '+gp(bill.coins)+' coins'+(enabled('craftSalvage')?' · Credit left '+gp(bill.remaining):''));
  },true);
}
export async function reviewLoss(actor,item,total,{projectId,messageId,coinsOnly=false}){
  if(!Number.isSafeInteger(total)||total<=0||(!projectId&&!messageId))throw Error('No outstanding loss.');
  const ledger=read(actor);
  const amount=coinsOnly?0:Math.min(total,balanceOf(actor,ledger));
  if(!coinsOnly&&!amount)throw Error('No credit available. Choose coins instead.');
  const quote=s=>purchasePlan(actor,s,item,0,total,amount,coinsOnly,true);
  const preview=quote(ledger);
  if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Pay crafting loss'},rejectClose:false,
    content:'<p>'+escapeHtml(item.name)+' · '+gp(total)+'</p><p>'+escapeHtml(preview.plan.detail)+'</p><p>Credit '+gp(preview.credit)+' · Coins '+gp(preview.coins)+'</p>'}))return false;
  return exclusive(actor,async s=>{
    const project=projectId&&s.projects.find(p=>p.id===projectId);
    if(projectId&&(!game.user.isGM||!enabled('advancedCrafting')||project?.loss!==total||['complete','settling'].includes(project.phase)))throw Error('Review the project again.');
    if(messageId&&s.paidLosses?.includes(messageId))throw Error('Loss already paid.');
    const bill=quote(s);
    if(bill.plan.key!==preview.plan.key)throw Error('Credit changed. Review payment again.');
    let charged=false,restore;
    try{
      if(bill.coins){
        charged=await pay(actor,bill.coins);
        if(!charged)throw Error('Insufficient coins.');
      }
      restore=await consumeStock(actor,bill.plan);
      s.credit=bill.plan.change;
      if(project)project.loss=0;
      if(messageId)(s.paidLosses??=[]).push(messageId);
      await save(actor,s);
      const live=read(actor);
      if(live.credit!==s.credit||(project&&live.projects.find(p=>p.id===projectId)?.loss!==0)||(messageId&&!live.paidLosses?.includes(messageId)))throw Error('Loss payment could not be saved.');
    }catch(e){
      if(restore)await restore();
      if(charged)await refund(actor,bill.coins);
      throw e;
    }
    await receipt(actor,item.name,'Crafting loss paid · Credit '+gp(bill.credit)+' · Coins '+gp(bill.coins));
    return true;
  });
}
function lossButtons(actor,card,messageId){
  const native=card.querySelector('button[data-action="lose-materials"]');
  if(!native||native.disabled||!messageId)return;
  const paid=()=>read(actor).paidLosses?.includes(messageId);
  const buttons=[true,false].map(coinsOnly=>{
    const b=document.createElement('button');
    b.type='button';
    b.textContent=coinsOnly?'Pay loss with coins · '+native.textContent:'Pay loss with credit';
    b.onclick=async event=>{
      event.preventDefault();event.stopPropagation();
      if(b.disabled||paid())return;
      buttons.forEach(x=>x.disabled=true);
      try{
        const item=await fromUuid(card.dataset.itemUuid);
        const qty=Number(card.dataset.craftingQuantity||1);
        if(!item?.isOfType?.('physical')||!Number.isSafeInteger(qty)||qty<1)throw Error('Invalid crafting target.');
        // Mirror PF2e's two rounding steps for the native lost-materials action.
        const total=priceCoins(actor,item,qty).scale(.5).scale(.1).copperValue;
        await reviewLoss(actor,item,total,{messageId,coinsOnly});
      }catch(e){report(e);}
      finally{refresh();}
    };
    return b;
  });
  function refresh(){
    for(const b of buttons){b.disabled=!!paid();if(b.disabled)b.textContent='Loss paid';}
    buttons[1].hidden=!!paid();
  }
  refresh();
  native.replaceWith(...buttons);
}
async function checkout(actor,card,half,room){
  const item=await fromUuid(card.dataset.itemUuid);
  const qty=Number(card.dataset.craftingQuantity||1);
  if(!item?.isOfType?.('physical')||!Number.isSafeInteger(qty)||qty<1||item.isCurrency)throw Error('Invalid crafting target.');
  if(['wand','scroll'].includes(item.system.category)&&!item.system.spell)throw Error('Use the coin button for items requiring spell selection.');
  const total=craftPrice(actor,item,qty,half,room), balance=balanceOf(actor);
  if(enabled('requireMaterials')){
    const retail=craftPrice(actor,item,qty,false,room),start=purchasePlan(actor,read(actor),item,retail,total);
    const amount=await foundry.applications.api.DialogV2.wait({window:{title:'Craft '+item.name},rejectClose:false,
      content:'<p>'+escapeHtml(start.plan.detail)+'</p><p>Price '+gp(total)+' · Materials '+gp(start.required)+' · Remaining '+gp(start.coins)+'</p>'+
        (start.max?'<label>Optional credit (cp, up to '+start.max+')<input type="number" name="amount" value="0" min="0" max="'+start.max+'"></label>':''),
      buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'review',label:'Review',callback:(_,b)=>Number(b.form.elements.namedItem('amount')?.value??0)}]});
    if(typeof amount!=='number')return;
    const bill=purchasePlan(actor,read(actor),item,retail,total,amount);
    if(await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm crafting payment'},rejectClose:false,
      content:'<p>'+escapeHtml(bill.plan.detail)+'</p><p>Materials '+gp(bill.required)+' · Credit '+gp(amount)+' · Coins '+gp(bill.coins)+'</p>'}))
      await payCard(actor,item,qty,half,total,amount,bill.plan.key,room);
    return;
  }
  const max=Math.min(total,balance);
  if(!max)throw Error('No credit available for this payment.');
  const result=await foundry.applications.api.DialogV2.wait({window:{title:'Apply Crafting Credit'},rejectClose:false,
    content:'<p>'+qty+' × '+escapeHtml(item.name)+' · '+gp(total)+'</p><p>Available '+gp(balance)+'</p><label>Maximum recipe credit (gp)<input type="number" name="credit" min="0.01" step="0.01" max="'+max/100+'" value="'+max/100+'"></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'review',label:'Review payment',callback:(_,b)=>Math.round(Number(b.form.elements.credit.value)*100)}]});
  if(!result)return;
  const bill=purchasePlan(actor,read(actor),item,craftPrice(actor,item,qty,false,room),total,result),plan=bill.plan;
  if(await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm crafting payment'},content:'<p>Credit '+gp(bill.credit)+' · Coins due '+gp(bill.coins)+' · Credit left '+gp(bill.remaining)+'</p><p>'+escapeHtml(plan.detail)+'</p>',rejectClose:false}))
    await payCard(actor,item,qty,half,total,result,plan.key,room);
}
const report=e=>ui.notifications.error(e.message);
export function mountCraftingCredit(actor,root){
  const pane=root.querySelector('.crafting-pane, .tab[data-tab="crafting"], section[data-tab="crafting"], [role="tabpanel"][data-tab="crafting"]');
  if(!pane)return;
  let panel=pane.querySelector('.hbr-balance');
  if(!active(actor)){panel?.remove();return;}
  const ledger=read(actor),total=balanceOf(actor,ledger);
  if(!panel){
    panel=document.createElement('div');
    panel.className='hbr-credit-panel hbr-balance';
    panel.innerHTML='<div><strong></strong><small></small></div><button type="button"></button>';
    pane.prepend(panel);
  }
  panel.querySelector('strong').textContent='Crafting Credit · '+gp(total);
  panel.querySelector('small').textContent='Stored '+gp(ledger.credit)+' · Materials '+gp(total-ledger.credit);
  const action=panel.querySelector('button');
  action.textContent=game.user.isGM?'Manage credit':'View materials';
  action.onclick=event=>{event.stopPropagation();openBalance(actor).catch(report);};
}
// Capture the ordinary payment once, before PF2e delegates the click to the chat log.
// Spell templates still need PF2e's spell-selection workflow.
const boundCoins=new WeakSet();
function bindCoins(actor,card,native,half){
  if(boundCoins.has(native))return;
  boundCoins.add(native);
  let passthrough=false;
  native.addEventListener?.('click',async event=>{
    if(passthrough)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(native.disabled)return;
    const buttons=[...card.querySelectorAll('button:not(:disabled)')];
    buttons.forEach(b=>b.disabled=true);
    try{
      const item=await fromUuid(card.dataset.itemUuid),qty=Number(card.dataset.craftingQuantity||1);
      if(!item?.isOfType?.('physical')||item.isCurrency||!Number.isSafeInteger(qty)||qty<1)throw Error('Invalid crafting target.');
      if(['wand','scroll'].includes(item.system.category)&&!item.system.spell){
        native.disabled=false;passthrough=true;
        try{native.click();}finally{passthrough=false;}
        return;
      }
      const price=craftPrice(actor,item,qty,half);
      await payCard(actor,item,qty,half,price,0,undefined,undefined,true);
    }catch(e){report(e);}
    finally{buttons.forEach(b=>b.disabled=false);}
  },true);
}
export function registerCreditHooks(){
  for(const hook of ['renderActorSheet','renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    const root=element instanceof HTMLElement?element:element?.[0],actor=sheet.actor??sheet.document;
    if(!root||actor?.type!=='character')return;
    mountCraftingCredit(actor,root);
    if(!active(actor)||root.querySelector('.gestalt-credit'))return;
    const controls=variantControls(root);if(!controls)return;
    const button=document.createElement('button');
    button.type='button';button.className='gestalt-credit';
    button.textContent='Crafting Credit · '+gp(balanceOf(actor));
    button.onclick=()=>openBalance(actor).catch(report);
    controls.append(button);
  });
  Hooks.on('renderChatMessageHTML',(message,root)=>{
    const actor=message.actor,ctx=message.flags?.pf2e?.context;
    if(active(actor)&&ctx?.options?.includes('action:craft')&&['failure','criticalFailure'].includes(ctx.outcome)){
      for(const card of root.querySelectorAll('[data-crafting-result][data-item-uuid]'))lossButtons(actor,card,message.id);
      return;
    }
    if((!active(actor)&&!(handlesCoins()&&actor?.type==='character'&&actor.isOwner))||!ctx?.options?.includes('action:craft')||!['success','criticalSuccess'].includes(ctx.outcome))return;
    for(const card of root.querySelectorAll('[data-crafting-result][data-item-uuid]')){
      if(card.querySelector('.gestalt-credit-pay'))continue;
      for(const native of card.querySelectorAll('button[data-action="pay-crafting-costs"]:is(.full,.materials)')){
        if(native.disabled)continue;
        const half=native.classList.contains('materials');
        bindCoins(actor,card,native,half);
        if(!active(actor)&&!enabled('requireMaterials'))continue;
        const button=document.createElement('button');
        button.className='gestalt-credit-pay';button.type='button';
        button.textContent=(half?'Materials':'Full price')+' · Apply credit';
        button.onclick=async event=>{
          event.preventDefault();event.stopPropagation();
          if(button.disabled)return;
          const buttons=[...card.querySelectorAll('button:not(:disabled)')];
          buttons.forEach(b=>b.disabled=true);
          try{await checkout(actor,card,half,message.flags?.[MODULE_ID]?.craftRoom);}catch(e){report(e);}
          finally{buttons.forEach(b=>b.disabled=false);}
        };
        if(enabled('requireMaterials')){
          button.textContent=(half?'Half price':'Full price')+' · Use materials';
          if(!native.textContent.startsWith('Pay with coins'))native.textContent='Pay with coins · '+native.textContent;
        }
        native.after(button);
      }
    }
  });
}
