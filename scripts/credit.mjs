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
  const price=item.price??item.system?.price;
  const value=price?.value,per=price?.per??1;
  if(!value||!Number.isSafeInteger(per)||per<1)return 0;
  const cp=value.copperValue??((value.pp??0)*1000+(value.gp??0)*100+(value.sp??0)*10+Number(value.cp??0));
  return Number.isSafeInteger(cp)&&cp>0?Math.floor(cp/per):0;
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
  const change=Math.max(0,-due);
  const detail=rows.length?'Consume '+rows.map(r=>r.take+' × '+r.item.name).join(', ')+'. Change to credit: '+gp(change):'';
  return {rows,change,detail,key:JSON.stringify([ledger.credit,...rows.map(r=>[r.item.id,r.qty,r.unit,r.take])])};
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
    return restore;
  }catch(error){await restore();throw error;}
}
export function creditSplit(total,balance,amount){
  if(![total,balance,amount].every(n=>Number.isSafeInteger(n)&&n>=0)||amount>Math.min(total,balance))
    throw Error('Check the amount against the current balance and price.');
  return {coins:total-amount,credit:amount,remaining:balance-amount};
}
async function exclusive(actor,task){
  if(!active(actor)||paymentLocks.has(actor.uuid))throw Error('Credit unavailable or payment in progress.');
  paymentLocks.add(actor.uuid);
  try{return await task(read(actor));}finally{paymentLocks.delete(actor.uuid);}
}
export function receipt(actor,label,text){
  const whisper=game.users.filter(u=>u.active&&(u.isGM||actor.testUserPermission(u,'OWNER'))).map(u=>u.id);
  return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper,
    content:'<div class="pf2e chat-card"><strong>'+escapeHtml(label)+'</strong><p>'+escapeHtml(text)+'</p></div>'})
    .catch(()=>ui.notifications.warn('Saved, but the chat receipt could not be posted.'));
}
export function awardCredit(actor,amount,source){
  return exclusive(actor,async s=>{
    if(!game.user.isGM||!['Foraging','Found materials','Salvage','Harvesting'].includes(source)||
      !Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(s.credit+amount))throw Error('GM approval and a positive value in whole copper are required.');
    s.credit+=amount;
    await save(actor,s);
    await receipt(actor,source,'Crafting Credit +'+gp(amount)+' · Balance '+gp(balanceOf(actor,s)));
  });
}
async function openBalance(actor){
  const stored=read(actor).credit;
  const lines=stock(actor).map(r=>'<li>'+r.qty+' × '+escapeHtml(r.item.name)+' · '+gp(r.qty*r.unit)+'</li>').join('');
  const content='<p>Crafting Credit · '+gp(balanceOf(actor))+'</p><p>Stored '+gp(stored)+' · Materials '+gp(balanceOf(actor)-stored)+'</p><ul>'+lines+'</ul><p>Sell All Treasure includes these materials. Transfers and sales remove their credit.</p><p>Choose credit on a Craft chat card to apply it before coins.</p>';
  if(!game.user.isGM)return foundry.applications.api.DialogV2.prompt({window:{title:'Crafting Credit'},content,ok:{label:'Close'}});
  const data=await foundry.applications.api.DialogV2.wait({window:{title:'Crafting Credit'},rejectClose:false,
    content:content+'<label>Source <select name="source"><option>Foraging</option><option>Found materials</option><option>Salvage</option><option>Harvesting</option></select></label><label>Value in gp <input name="value" type="number" min="0.01" step="0.01" required></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'award',label:'Award credit',callback:(_,b)=>({value:b.form.elements.namedItem('value').value,source:b.form.elements.namedItem('source').value})}]});
  if(data)await awardCredit(actor,Math.round(Number(data.value)*100),data.source);
}
function craftPrice(actor,item,qty,half){
  const price=actor.inventory.coins.constructor.fromPrice(item.price,qty);
  return (half?price.scale(0.5):price).copperValue;
}
export async function payCard(actor,item,qty,half,total,amount,expected){
  return exclusive(actor,async s=>{
    if(!Number.isSafeInteger(qty)||qty<1||!amount||craftPrice(actor,item,qty,half)!==total)throw Error('Reopen the card to check the price.');
    if(materialUnit(item))throw Error('Crafting currency cannot be manufactured.');
    const bill=creditSplit(total,balanceOf(actor,s),amount);
    const plan=planCredit(actor,s,amount);
    if(expected&&expected!==plan.key)throw Error('Credit changed. Review payment again.');
    const source=item.toObject();
    delete source._id;
    source.system.quantity=qty;
    source.flags??={};source.flags[MODULE_ID]??={};
    source.flags[MODULE_ID].crafted={paid:total,quantity:qty};
    const prior=s.credit;
    s.credit=plan.change;
    await save(actor,s);
    let charged=false,restore;
    try{
      if(bill.coins){
        charged=await actor.inventory.removeCoins({cp:bill.coins},{byValue:true});
        if(!charged)throw Error('Insufficient coins.');
      }
      restore=await consumeStock(actor,plan);
      const created=await actor.createEmbeddedDocuments('Item',[source]);
      if(!created?.length)throw Error('Item creation failed.');
    }catch(error){
      if(restore)await restore();
      s.credit=prior;
      await save(actor,s);
      if(charged)await actor.inventory.addCoins({gp:Math.floor(bill.coins/100),sp:Math.floor(bill.coins%100/10),cp:bill.coins%10});
      throw error;
    }
    await receipt(actor,qty+' × '+item.name,'Paid '+gp(amount)+' credit + '+gp(bill.coins)+' coins · Credit left '+gp(bill.remaining));
  });
}
async function checkout(actor,card,half){
  const item=await fromUuid(card.dataset.itemUuid);
  const qty=Number(card.dataset.craftingQuantity||1);
  if(!item?.isOfType?.('physical')||!Number.isSafeInteger(qty)||qty<1||item.isCurrency)throw Error('Invalid crafting target.');
  if(['wand','scroll'].includes(item.system.category)&&!item.system.spell)throw Error('Use standard payment for items requiring spell selection.');
  const total=craftPrice(actor,item,qty,half), balance=balanceOf(actor);
  const max=Math.min(total,balance);
  if(!max)throw Error('No credit available for this payment.');
  const result=await foundry.applications.api.DialogV2.wait({window:{title:'Apply Crafting Credit'},rejectClose:false,
    content:'<p>'+qty+' × '+escapeHtml(item.name)+' · '+gp(total)+'</p><p>Available '+gp(balance)+'</p><label>Apply credit (gp)<input type="number" name="credit" min="0.01" step="0.01" max="'+max/100+'" value="'+max/100+'"></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'review',label:'Review payment',callback:(_,b)=>Math.round(Number(b.form.elements.credit.value)*100)}]});
  if(!result)return;
  const bill=creditSplit(total,balance,result);
  const plan=planCredit(actor,read(actor),result);
  if(await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm crafting payment'},content:'<p>Credit '+gp(result)+' · Coins due '+gp(bill.coins)+' · Credit left '+gp(bill.remaining)+'</p><p>'+escapeHtml(plan.detail)+'</p>',rejectClose:false}))
    await payCard(actor,item,qty,half,total,result,plan.key);
}
const report=e=>ui.notifications.error(e.message);
export function mountCraftingCredit(actor,root){
  const pane=root.querySelector('.crafting-pane, .tab[data-tab="crafting"], section[data-tab="crafting"], [role="tabpanel"][data-tab="crafting"]');
  if(!pane)return;
  let panel=pane.querySelector('.hbr-credit-panel');
  if(!active(actor)){panel?.remove();return;}
  const ledger=read(actor),total=balanceOf(actor,ledger);
  if(!panel){
    panel=document.createElement('div');
    panel.className='hbr-credit-panel';
    panel.innerHTML='<div><strong></strong><small></small></div><button type="button"></button>';
    pane.prepend(panel);
  }
  panel.querySelector('strong').textContent='Crafting Credit · '+gp(total);
  panel.querySelector('small').textContent='Stored '+gp(ledger.credit)+' · Materials '+gp(total-ledger.credit);
  const action=panel.querySelector('button');
  action.textContent=game.user.isGM?'Manage credit':'View materials';
  action.onclick=event=>{event.stopPropagation();openBalance(actor).catch(report);};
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
    if(!active(actor)||!ctx?.options?.includes('action:craft')||!['success','criticalSuccess'].includes(ctx.outcome))return;
    for(const card of root.querySelectorAll('[data-crafting-result][data-item-uuid]')){
      if(card.querySelector('.gestalt-credit-pay'))continue;
      for(const native of card.querySelectorAll('button[data-action="pay-crafting-costs"]:is(.full,.materials)')){
        if(native.disabled)continue;
        const half=native.classList.contains('materials');
        const button=document.createElement('button');
        button.className='gestalt-credit-pay';button.type='button';
        button.textContent=(half?'Materials':'Full price')+' · Apply credit';
        button.onclick=async event=>{
          event.preventDefault();event.stopPropagation();
          if(button.disabled)return;
          const buttons=[...card.querySelectorAll('button:not(:disabled)')];
          buttons.forEach(b=>b.disabled=true);
          try{await checkout(actor,card,half);}catch(e){report(e);}
          finally{buttons.forEach(b=>b.disabled=false);}
        };
        native.after(button);
      }
    }
  });
}
