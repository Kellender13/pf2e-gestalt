import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

export const paymentLocks=new Set();
const active=a=>enabled('craftSalvage')&&a?.type==='character'&&a.isOwner;
const read=a=>structuredClone(a.getFlag(MODULE_ID,'craftProjects')??{credit:0,projects:[],designs:[]});
const save=(a,s)=>a.setFlag(MODULE_ID,'craftProjects',s);
const gp=n=>(n/100).toFixed(2)+' gp';
const escapeHtml=s=>foundry.utils.escapeHTML(String(s));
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
    await receipt(actor,source,'Crafting Credit +'+gp(amount)+' · Balance '+gp(s.credit));
  });
}
async function openBalance(actor){
  const content='<p>Crafting Credit · '+gp(read(actor).credit)+'</p><p>Choose credit on a Craft chat card to apply it before coins.</p>';
  if(!game.user.isGM)return foundry.applications.api.DialogV2.prompt({window:{title:'Crafting Credit'},content,ok:{label:'Close'}});
  const data=await foundry.applications.api.DialogV2.wait({window:{title:'Crafting Credit'},rejectClose:false,
    content:content+'<label>Source <select name="source"><option>Foraging</option><option>Found materials</option><option>Salvage</option><option>Harvesting</option></select></label><label>Value in gp <input name="value" type="number" min="0.01" step="0.01" required></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'award',label:'Award credit',callback:(_,b)=>new FormData(b.form)}]});
  if(data)await awardCredit(actor,Math.round(Number(data.get('value'))*100),data.get('source'));
}
function craftPrice(actor,item,qty,half){
  const price=actor.inventory.coins.constructor.fromPrice(item.price,qty);
  return (half?price.scale(0.5):price).copperValue;
}
export async function payCard(actor,item,qty,half,total,amount){
  return exclusive(actor,async s=>{
    if(!Number.isSafeInteger(qty)||qty<1||!amount||craftPrice(actor,item,qty,half)!==total)throw Error('Reopen the card to check the price.');
    const bill=creditSplit(total,s.credit,amount);
    const source=item.toObject();
    delete source._id;
    source.system.quantity=qty;
    source.flags??={};source.flags[MODULE_ID]??={};
    source.flags[MODULE_ID].crafted={paid:total,quantity:qty};
    const prior=s.credit;
    s.credit=bill.remaining;
    await save(actor,s);
    let charged=false;
    try{
      if(bill.coins){
        charged=await actor.inventory.removeCoins({cp:bill.coins},{byValue:true});
        if(!charged)throw Error('Insufficient coins.');
      }
      const created=await actor.createEmbeddedDocuments('Item',[source]);
      if(!created?.length)throw Error('Item creation failed.');
    }catch(error){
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
  const total=craftPrice(actor,item,qty,half), balance=read(actor).credit;
  const max=Math.min(total,balance);
  if(!max)throw Error('No credit available for this payment.');
  const result=await foundry.applications.api.DialogV2.wait({window:{title:'Apply Crafting Credit'},rejectClose:false,
    content:'<p>'+qty+' × '+escapeHtml(item.name)+' · '+gp(total)+'</p><p>Available '+gp(balance)+'</p><label>Apply credit (gp)<input type="number" name="credit" min="0.01" step="0.01" max="'+max/100+'" value="'+max/100+'"></label>',
    buttons:[{action:'cancel',label:'Cancel',callback:()=>null},{action:'review',label:'Review payment',callback:(_,b)=>Math.round(Number(b.form.elements.credit.value)*100)}]});
  if(!result)return;
  const bill=creditSplit(total,balance,result);
  if(await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm crafting payment'},content:'<p>Credit '+gp(result)+' · Coins due '+gp(bill.coins)+' · Credit left '+gp(bill.remaining)+'</p>',rejectClose:false}))
    await payCard(actor,item,qty,half,total,result);
}
const report=e=>ui.notifications.error(e.message);
export function registerCreditHooks(){
  for(const hook of ['renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    const root=element instanceof HTMLElement?element:element?.[0],actor=sheet.actor;
    if(!active(actor)||!root||root.querySelector('.gestalt-credit'))return;
    const controls=variantControls(root);if(!controls)return;
    const button=document.createElement('button');
    button.type='button';button.className='gestalt-credit';
    button.textContent='Crafting Credit · '+gp(read(actor).credit);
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
