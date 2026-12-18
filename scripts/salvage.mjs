import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

// Store amounts as integer copper pieces; no intermediate rounding.
const DC = [14,15,16,18,19,20,22,23,24,26,27,28,30,31,32,34,35,36,38,39,40,42,44,46,48,50];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));
const locks=new Set();
const physicalTypes=['armor','weapon','equipment','consumable','shield','treasure','backpack'];
const rankOf=a=>Number(a.skills?.crafting?.rank??a.system?.skills?.crafting?.rank??0);
const input=(name,label,type='text',value='')=>'<label>'+esc(label)+' <input name="'+name+'" type="'+type+'" value="'+esc(value)+'"></label>';
const checkbox=(name,label)=>'<label><input type="checkbox" name="'+name+'"> '+esc(label)+'</label>';
const getState=a=>clone(a.getFlag(MODULE_ID,'salvageLedger')??{credit:0,materials:[]});
const save=(a,s)=>a.setFlag(MODULE_ID,'salvageLedger',s);
function requireGM(actor) {
  if(!enabled('salvageEnabled')||!game.user.isGM||!actor?.isOwner||actor.type!=='character')throw Error('Salvage requires an enabled world setting and an authorized GM.');
}
async function locked(actor,fn) {
  requireGM(actor);
  if(locks.has(actor.uuid))throw Error('A salvage operation is already running.');
  locks.add(actor.uuid);try{return await fn(getState(actor));}finally{locks.delete(actor.uuid);}
}
function priceCP(item,quantity=1) {
  const price=item.price??item.system.price;
  const v=price?.value??price;
  const per=Number(price?.per??1);
  const cp=Number(v?.pp??0)*1000+Number(v?.gp??0)*100+Number(v?.sp??0)*10+Number(v?.cp??0);
  if(!Number.isFinite(cp)||cp<0||!Number.isFinite(per)||per<=0)throw Error('Invalid item price');
  return Math.ceil(cp*quantity/per);
}
function checkItem(actor,item) {
  const rank=rankOf(actor),level=Number(item.level??item.system?.level?.value);
  if(!physicalTypes.includes(item.type)||!Number.isInteger(level)||level<0||level>actor.level||rank<1)throw Error('Item level or crafting proficiency is not eligible.');
  if(item.isCurrency||item.system?.stackGroup==='coins'||item.system?.temporary)throw Error('Currency and temporary items cannot be salvaged.');
  if(rank<(level>=16?4:level>=9?3:1))throw Error('Crafting proficiency is too low for the item level.');
  return {rank,level};
}
async function roll(actor,dc,label) {
  const stat=actor.skills?.crafting;
  const check=stat?.check??stat;
  if(!check?.roll)throw Error('Native Crafting statistic unavailable.');
  const result=await check.roll({dc:{value:dc},label,extraRollOptions:['action:salvage']});
  if(!result)return null;
  if(![0,1,2,3].includes(result.degreeOfSuccess))throw Error('Crafting check did not return a degree of success.');
  return result.degreeOfSuccess;
}
const outcomes=['Critical failure','Failure','Success','Critical success'];
const recipes=()=>game.settings.get(MODULE_ID,'salvageRecipes').entries;
function recipeFor(item){
  const key=item.sourceId||item._stats?.compendiumSource||item.type+':'+(item.slug||item.name.toLowerCase());
  return recipes().find(r=>r.key===key)??{key,name:item.name,material:'Mixed parts',rates:[10,25,50,60]};
}
function validateRates(rates){
  if(rates.length!==4||rates.some((n,i)=>!Number.isInteger(n)||n<0||n>100||(i&&n<rates[i-1])))
    throw Error('Enter four whole percentages from 0 to 100 in ascending order.');
}
async function database(actor){
  requireGM(actor);
  const list=clone(recipes());
  const items=actor.items.filter(i=>physicalTypes.includes(i.type)&&!i.isCurrency);
  const history=(getState(actor).salvageHistory??[]).slice().reverse().map(h=>
    '<li>'+esc(h.date)+' · '+h.q+' × '+esc(h.name)+' → '+esc(h.material)+' · '+outcomes[h.outcome]+' · '+h.value+' cp</li>').join('');
  const a=await ask('Salvage database',
    '<p>World recipes override mixed parts (10 / 25 / 50 / 60%). Each material has its own salvage balance.</p>'+
    select('key','Recipe',[['','Choose a recipe'],...list.map(r=>[r.key,r.name+' — '+r.material+' ('+r.rates.join('/')+'%)'])])+
    select('source','Inventory template',items.map(i=>[i.id,i.name]))+
    '<details><summary>Last 100 salvages · '+esc(actor.name)+'</summary><ol>'+history+'</ol></details>',
    [['close','Close'],['edit','Edit recipe'],['add','Use template']]);
  if(!['edit','add'].includes(a?.action))return;
  const item=actor.items.get(a.source);
  const r=a.action==='edit'?list.find(e=>e.key===a.key):item&&recipeFor(item);
  if(!r)throw Error('Select a recipe or inventory template first.');
  const exists=list.some(e=>e.key===r.key);
  const b=await ask('World recipe · '+r.name,
    '<p>Matches '+esc(r.key)+'</p>'+input('material','Recovered material','text',r.material)+
    outcomes.map((label,i)=>input('rate'+i,label+' %','number',r.rates[i])).join(''),
    [['cancel','Cancel'],['save','Save'],...(exists?[['remove','Restore defaults']]:[])]);
  if(!['save','remove'].includes(b?.action))return;
  const entries=list.filter(e=>e.key!==r.key);
  if(b.action==='save'){
    const rates=outcomes.map((_,i)=>Number(b['rate'+i]?.trim()||NaN));
    validateRates(rates);
    const material=b.material.trim();
    if(!material||material.length>80)throw Error('Use a material name of 1–80 characters.');
    entries.push({...r,material,rates});
  }
  if(JSON.stringify(list)!==JSON.stringify(recipes()))throw Error('Recipes changed. Reopen the database.');
  await game.settings.set(MODULE_ID,'salvageRecipes',{entries});
}

export function salvagePreview(actor,itemId,quantity) {
    requireGM(actor);
    const item=actor.items.get(itemId);if(!item)throw Error('Item not found.');
    const {level}=checkItem(actor,item);
    if(item.getFlag(MODULE_ID,'prototypeHost')||actor.items.some(i=>i.getFlag(MODULE_ID,'prototypeHost')===itemId))throw Error('Uninstall prototypes before salvaging.');
    if(item.isEquipped||item.contents?.size||item.contents?.length)throw Error('Unequip the item and empty any container first.');
    if(item.subitems?.size||item.subitems?.length)throw Error('Remove attached subitems before salvaging.');
    const stock=Number(item.quantity??1), q=quantity??stock;
    if(!Number.isSafeInteger(stock)||!Number.isSafeInteger(q)||q<1||q>stock||DC[level]===undefined)
      throw Error('Check the item level and choose a whole quantity within the stack.');
    const cp=priceCP(item,q), crafted=item.getFlag(MODULE_ID,'crafted');
    const paid=crafted?Math.floor(crafted.paid*q/crafted.quantity):null;
    if(paid!==null&&(!Number.isSafeInteger(paid)||paid<0))throw Error('Invalid recorded crafting cost.');
    const {material,rates}=recipeFor(item);
    validateRates(rates);
    const basis=Math.min(cp,paid??cp);
    if(!Number.isSafeInteger(basis)||basis>Number.MAX_SAFE_INTEGER/100)throw Error('Invalid salvage price.');
    return {itemId,name:item.name,stock,q,dc:DC[level],material,rates,values:rates.map(n=>Math.floor(basis*n/100))};
}

export async function salvage(actor,itemId,quantity,preview) {
  return locked(actor,async s=>{
    const quote=preview??salvagePreview(actor,itemId,quantity);
    function verify(){
      if(JSON.stringify(quote)!==JSON.stringify(salvagePreview(actor,itemId,quantity))||
         JSON.stringify(getState(actor))!==JSON.stringify(s))
        throw Error('Inventory or ledger changed. Review salvage again.');
    }
    verify();
    const item=actor.items.get(itemId);
    const outcome=await roll(actor,quote.dc,'Salvage: '+quote.q+' × '+quote.name);
    if(outcome===null)return;
    verify();
    const value=quote.values[outcome], left=quote.stock-quote.q;
    if(!Number.isSafeInteger(s.credit+value))throw Error('Invalid credit balance.');
    const source=item.toObject();
    if(left)await item.update({'system.quantity':left});
    else await item.delete();
    if(left?actor.items.get(itemId)?.quantity!==left:actor.items.has(itemId))
      throw Error('Inventory change failed. Check the stack before retrying.');
    s.credit+=value;
    const material=s.materials.find(m=>m.name===quote.material);
    if(material)material.cp+=value;
    else if(value)s.materials.push({name:quote.material,cp:value});
    s.salvageHistory=[...(s.salvageHistory??[]),{...quote,outcome,value,date:new Date().toISOString()}].slice(-100);
    try { await save(actor,s); }
    catch(error){
      if(getState(actor).credit!==s.credit){
        if(left)await item.update({'system.quantity':quote.stock});
        else await actor.createEmbeddedDocuments('Item',[source],{keepId:true});
      }
      throw error;
    }
    return value;
  });
}
function select(name,label,choices) {
  return '<label>'+esc(label)+' <select name="'+name+'">'+choices.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('')+'</select></label>';
}
async function ask(title,content,buttons) {
  return foundry.applications.api.DialogV2.wait({window:{title},content,buttons:buttons.map(([action,label])=>({action,label,callback:(_event,button)=>{
    const form=button.form;const data={action};
    for(const field of form.elements)if(field.name)data[field.name]=field.type==='checkbox'?field.checked:field.value;
    return data;
  }})),rejectClose:false});
}

export async function openSalvage(actor){
  requireGM(actor);
  while(enabled('salvageEnabled')){
    const state=getState(actor);
    const stock=state.materials.map(m=>[m.name,m.name+' · '+m.cp+' cp']);
    const a=await ask('Salvage · '+actor.name,
      '<p>Recovered value: '+state.credit+' cp. Record material use here manually.</p>'+
      (stock.length?select('material','Stored materials',stock)+input('amount','Use value (cp)','number','0'):''),
      [['close','Close'],['database','Database & history'],['salvage','Salvage item'],...(stock.length?[['use','Use materials']]:[])]);
    if(!a||a.action==='close')return;
    if(a.action==='use'){
      await locked(actor,async ledger=>{
        const m=ledger.materials.find(e=>e.name===a.material), amount=Number(a.amount);
        if(!m||!Number.isSafeInteger(amount)||amount<=0||amount>m.cp)throw Error('Choose a positive whole amount within the balance.');
        m.cp-=amount;
        ledger.credit-=amount;
        await save(actor,ledger);
      });
    } else if(a.action==='database')await database(actor);
      else if(a.action==='salvage'){
        const choices=actor.items.filter(i=>physicalTypes.includes(i.type)).map(i=>[i.id,i.name+' × '+(i.quantity??1)]);
        if(!choices.length)throw Error('No physical items in inventory.');
        const b=await ask('Salvage equipment',select('item','Inventory item',choices)+input('qty','Quantity','number','1'),[['preview','Preview'],['cancel','Cancel']]);
        if(b?.action!=='preview')continue;
        const p=salvagePreview(actor,b.item,Number(b.qty));
        const rows=outcomes.map((label,i)=>
          '<tr><td>'+label+'</td><td>'+p.values[i]+' cp</td></tr>').join('');
        const c=await ask('Confirm salvage','<p>Crafting DC '+p.dc+' • '+esc(p.material)+' • Salvage value only</p><table>'+rows+'</table>'+
          '<p>Every result destroys '+p.q+' × '+esc(p.name)+'. Remaining quantity: '+(p.stock-p.q)+'.</p>'+
          checkbox('confirm','I understand this is permanent'),[['cancel','Cancel'],['salvage','Roll and salvage']]);
        if(c?.action==='salvage'&&c.confirm){
          const earned=await salvage(actor,p.itemId,p.q,p);
          if(earned!==undefined)ui.notifications.info('Recovered '+earned+' cp in salvage value.');
        }

    }
  }
}
export function registerSalvageHooks() {
  for(const hook of ['renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    if(!game.user.isGM||!enabled('salvageEnabled')||sheet.actor?.type!=='character'||!sheet.actor.isOwner)return;
    const root=element instanceof HTMLElement?element:element?.[0];
    if(!root||root.querySelector('.gestalt-salvage'))return;
    const controls=variantControls(root);if(!controls)return;
    const button=document.createElement('button');button.type='button';button.className='gestalt-salvage';button.textContent='Salvage';
    button.addEventListener('click',()=>openSalvage(sheet.actor).catch(e=>ui.notifications.error(e.message)));controls.append(button);
  });
}
