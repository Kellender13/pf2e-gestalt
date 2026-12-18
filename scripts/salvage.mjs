import {facilities} from './workshops.mjs';
import {effects} from './workshop-rules.mjs';
import { paymentLocks as locks, receipt, balanceOf } from './credit.mjs';
import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

// Store amounts as integer copper pieces; no intermediate rounding.
const DC = [14,15,16,18,19,20,22,23,24,26,27,28,30,31,32,34,35,36,38,39,40,42,44,46,48,50];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));

const physicalTypes=['ammo','ammunition','armor','weapon','equipment','consumable','shield','treasure','backpack'];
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
  if(item.getFlag(MODULE_ID,'materialCP'))throw Error('This material is already crafting currency.');
  const rank=rankOf(actor),level=Number(item.level??item.system?.level?.value);
  if(!physicalTypes.includes(item.type)||!Number.isInteger(level)||level<0||level>actor.level||rank<1)throw Error('Item level or crafting proficiency is not eligible.');
  if(item.isCurrency||item.system?.stackGroup==='coins'||item.system?.temporary)throw Error('Currency and temporary items cannot be salvaged.');
  if(rank<(level>=16?4:level>=9?3:1))throw Error('Crafting proficiency is too low for the item level.');
  return {rank,level};
}
async function roll(actor,dc,label,bonus=0) {
  const stat=actor.skills?.crafting;
  const check=stat?.check??stat;
  if(!check?.roll)throw Error('Native Crafting statistic unavailable.');
  const result=await check.roll({dc:{value:dc},label,extraRollOptions:['action:salvage'],modifiers:bonus?[new game.pf2e.Modifier({label:'Reclamation Station',modifier:bonus,type:'circumstance'})]:[]});
  if(!result)return null;
  if(![0,1,2,3].includes(result.degreeOfSuccess))throw Error('Crafting check did not return a degree of success.');
  return result.degreeOfSuccess;
}
const outcomes=['Critical failure','Failure','Success','Critical success'];
const recipes=()=>game.settings.get(MODULE_ID,'salvageRecipes').entries;
const packId='pf2e.equipment-srd';
const eligible=i=>physicalTypes.includes(i.type)&&!i.isCurrency&&!i.getFlag?.(MODULE_ID,"materialCP")&&!i.system?.temporary&&i.system?.stackGroup!=='coins';
const keyFor=i=>i._stats?.compendiumSource||i.sourceId||i.type+':'+(i.slug||i.system?.slug||i.name.toLowerCase());

// Homebrew proportions split a single payout. Each pair is primary, secondary.
function components(item){
  const s=item.system??{}, type=item.type;
  const tags=new Set(s.traits?.value??[]);
  const name=[s.slug,item.slug,s.baseItem,s.group,s.category,item.name].join(' ').toLowerCase().replaceAll('-',' ');
  const has=(...keys)=>keys.some(k=>tags.has(k));
  const precious=s.material?.type;
  const magic=has('magical','arcane','primal','divine','occult')||s.runes?.potency>0;
  const wood=has('wood')||/\b(wooden|wood|club|staff|staves|bow|longbow|shortbow|wand|bo staff)\b/.test(name);
  const fabric=/\b(cloth|robe|robes|cloak|cape|padded|silk|clothing|hat|blanket|rope|net)\b/.test(name);
  const hide=/\b(leather|hide|boots|gloves|belt|saddle|pouch)\b/.test(name);
  if(precious)return [String(precious).replaceAll('-',' '),magic?'Arcane residue':'Metal fittings'];
  if(has('clockwork','mechanical')||/clockwork|automaton|mechanism|construct/.test(name))return ['Mechanical parts','Metal fittings'];
  if(has('alchemical')||/\b(elixir|bomb|mutagen|poison|acid)\b/.test(name))return ['Alchemical reagents','Glass'];
  if(s.category==='scroll'||/\b(scroll|book|paper|map|formula|parchment)\b/.test(name))return ['Parchment',magic||s.category==='scroll'?'Arcane residue':'Ink'];
  if(s.category==='potion'||/\b(potion|oil)\b/.test(name))return [magic?'Arcane residue':'Reagents','Glass'];
  if(type==='ammo'||type==='ammunition'||s.category==='ammo'||/\b(arrows?|bolts?|rounds?|bullets?)\b/.test(name))
    return /round|bullet|cartridge/.test(name)?['Metal fittings','Black powder']:['Wood','Metal fittings'];
  if(/\b(rune|talisman|fulu|spellheart)\b/.test(name))return ['Arcane residue','Etching supplies'];
  if(/\b(gem|diamond|ruby|crystal|emerald|sapphire)\b/.test(name))return ['Gem fragments','Mineral dust'];
  if(/\b(ring|necklace|amulet|jewelry|bracelet|crown)\b/.test(name))return ['Jewelry metal',magic?'Arcane residue':'Gem fragments'];
  if(/\b(torch|ladder|pole|barrel|chest|canoe|javelin|spear|quarterstaff|shortbow|longbow)\b/.test(name))return ['Wood',magic?'Arcane residue':'Metal fittings'];
  if(/\b(lantern|spyglass|telescope|magnifying glass|mirror|vial|bottle)\b/.test(name))return ['Glass','Metal fittings'];
  if(/\b(chain|crowbar|hammer|anvil|piton|manacles|lock|grappling hook|shovel|caltrops|iron pot)\b/.test(name)&&type==='equipment')return ['Steel','Metal fittings'];
  if(/\b(tent|bedroll|sack|blanket|canvas|sail|fishing net)\b/.test(name))return ['Textiles','Cordage'];
  if(/\b(firearm|pistol|musket|rifle|crossbow)\b/.test(name))return ['Steel','Mechanical parts'];
  if(/\b(rations|food|meal|fruit)\b/.test(name))return ['Organic matter','Compost'];
  if(has('stone','earth')||/\bstone\b/.test(name))return ['Stone','Mineral dust'];
  const base=wood?'Wood':fabric?'Textiles':hide?'Leather':({
    weapon:'Steel',armor:'Steel',shield:'Steel',backpack:'Leather',treasure:'Decorative materials',
    equipment:magic?'Arcane residue':'Tool components',consumable:magic?'Arcane residue':'Reagents'
  })[type]??'Reusable parts';
  return [base,magic&&base!=='Arcane residue'?'Arcane residue':base==='Steel'?'Leather':base==='Leather'?'Textiles':'Metal fittings'];
}
function recipeFor(item,key=keyFor(item),overrides=null){
  const custom=overrides?overrides.get(key):recipes().find(r=>r.key===key||r.key===item.sourceId);
  if(custom)return custom;
  const [material,secondary]=components(item);
  return {key,name:item.name,material,secondary,rates:[0,50,75,100]};
}
export async function standardCatalog(list=recipes()){
  const pack=game.packs?.get(packId);
  if(!pack)return [];
  const index=await pack.getIndex({fields:['system.slug','system.category','system.group','system.baseItem','system.traits.value','system.material.type','system.runes.potency','system.stackGroup','system.temporary']});
  const overrides=new Map(list.map(r=>[r.key,r]));
  return Array.from(index.values()).filter(eligible).map(i=>
    recipeFor(i,'Compendium.'+packId+'.Item.'+i._id,overrides)).sort((a,b)=>a.name.localeCompare(b.name));
}
function split(recipe,value){
  const extra=recipe.secondary?Math.floor(value/4):0;
  return [{name:recipe.material,cp:value-extra},{name:recipe.secondary,cp:extra}].filter(m=>m.cp);
}
const describe=r=>r.material+(r.secondary?' 75% + '+r.secondary+' 25%':'');
function validateRates(rates){
  if(rates.length!==4||rates.some((n,i)=>!Number.isInteger(n)||n<0||n>100||(i&&n<rates[i-1])))
    throw Error('Enter four whole percentages from 0 to 100 in ascending order.');
}
async function database(actor){
  requireGM(actor);
  const list=clone(recipes());
  const items=actor.items.filter(eligible);
  const catalog=await standardCatalog(list);
  const all=new Map([...catalog,...list].map(r=>[r.key,r]));
  const history=(getState(actor).salvageHistory??[]).slice().reverse().map(h=>
    '<li>'+esc(h.date)+' · '+h.q+' × '+esc(h.name)+' → '+(h.asCredit?'Crafting Credit':esc(describe(h)))+' · '+outcomes[h.outcome]+' · '+h.value+' cp</li>').join('');
  const a=await ask('Salvage database',
    '<p>'+catalog.length+' standard recipes · '+list.length+' world overrides. Search by name or material. Secondary materials receive 25%, rounded down.</p>'+
    (!catalog.length?'<p>Equipment index unavailable. Inventory templates still work.</p>':'')+
    input('search','Search standard recipes')+
    select('key','World overrides',[['','Choose an override'],...list.map(r=>[r.key,r.name+' — '+describe(r)])])+
    select('source','Inventory template',items.map(i=>[i.id,i.name]))+
    '<details><summary>Last 100 salvages · '+esc(actor.name)+'</summary><ol>'+history+'</ol></details>',
    [['close','Close'],['browse','Browse standard'],['edit','Edit override'],['add','Use template']]);
  if(a?.action==='browse'){
    const query=(a.search??'').trim().toLowerCase();
    const matches=catalog.filter(r=>(r.name+' '+describe(r)).toLowerCase().includes(query));
    if(!matches.length)return ui.notifications.warn('No matching standard recipes.');
    const choice=await ask('Standard recipes · '+matches.length,
      select('key','Item',matches.map(r=>[r.key,r.name+' — '+describe(r)])),
      [['cancel','Cancel'],['edit','View or edit']]);
    if(choice?.action!=='edit')return;
    a.action='edit';a.key=choice.key;
  }
  if(!['edit','add'].includes(a?.action))return;
  const item=actor.items.get(a.source);
  const r=a.action==='edit'?all.get(a.key):item&&recipeFor(item);
  if(!r)throw Error('Select a recipe or inventory template first.');
  const exists=list.some(e=>e.key===r.key);
  const b=await ask('World recipe · '+esc(r.name),
    '<p>Matches '+esc(r.key)+'</p>'+input('material','Primary material','text',r.material)+input('secondary','Secondary (25%, optional)','text',r.secondary??'')+
    outcomes.map((label,i)=>input('rate'+i,label+' %','number',r.rates[i])).join(''),
    [['cancel','Cancel'],['save','Save'],...(exists?[['remove','Restore defaults']]:[])]);
  if(!['save','remove'].includes(b?.action))return;
  const entries=list.filter(e=>e.key!==r.key);
  if(b.action==='save'){
    const rates=outcomes.map((_,i)=>Number(b['rate'+i]?.trim()||NaN));
    validateRates(rates);
    const material=b.material.trim();
    if(!material||material.length>80)throw Error('Use a material name of 1–80 characters.');
    const secondary=b.secondary.trim();
    if(secondary.length>80||secondary===material)throw Error('Use a different secondary material of up to 80 characters or leave blank.');
    entries.push({...r,material,secondary,rates});
  }
  if(JSON.stringify(list)!==JSON.stringify(recipes()))throw Error('Recipes changed. Reopen the database.');
  await game.settings.set(MODULE_ID,'salvageRecipes',{entries});
}

export function salvagePreview(actor,itemId,quantity,location="") {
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
    const {material,secondary,rates}=recipeFor(item);
    validateRates(rates);
    const basis=Math.min(cp,paid??cp);
    if(!Number.isSafeInteger(basis)||basis>Number.MAX_SAFE_INTEGER/100)throw Error('Invalid salvage price.');
    const room=location?facilities().find(r=>r.key===location):null;
    const bonus=room?.layout?effects(room).salvage:0;
    if(location&&!bonus)throw Error('Reclamation Station unavailable.');
    return {location,bonus,asCredit:enabled("craftSalvage"),itemId,name:item.name,stock,q,dc:DC[level],material,secondary,rates,values:rates.map(n=>Math.floor(basis*n/100))};
}

export async function salvage(actor,itemId,quantity,preview) {
  return locked(actor,async s=>{
    const quote=preview??salvagePreview(actor,itemId,quantity);
    function verify(){
      if(JSON.stringify(quote)!==JSON.stringify(salvagePreview(actor,itemId,quantity,quote.location))||
         JSON.stringify(getState(actor))!==JSON.stringify(s))
        throw Error('Inventory or ledger changed. Review salvage again.');
    }
    verify();
    const item=actor.items.get(itemId);
    const outcome=await roll(actor,quote.dc,'Salvage: '+quote.q+' × '+quote.name,quote.bonus);
    if(outcome===null)return;
    verify();
    const value=quote.values[outcome], left=quote.stock-quote.q;
    if(!Number.isSafeInteger(s.credit+value))throw Error('Invalid credit balance.');
    const ledger=quote.asCredit?clone(actor.getFlag(MODULE_ID,'craftProjects')??{credit:0,projects:[],designs:[]}):null;
    if(ledger){
      ledger.credit+=value;
      if(!Number.isSafeInteger(ledger.credit))throw Error('Invalid credit balance.');
    }
    const source=item.toObject();
    if(left)await item.update({'system.quantity':left});
    else await item.delete();
    if(left?actor.items.get(itemId)?.quantity!==left:actor.items.has(itemId))
      throw Error('Inventory change failed. Check the stack before retrying.');
    if(!ledger)s.credit+=value;
    for(const part of ledger?[]:split(quote,value)){
      const existing=s.materials.find(m=>m.name===part.name);
      if(existing)existing.cp+=part.cp;
      else s.materials.push(part);
    }
    s.salvageHistory=[...(s.salvageHistory??[]),{...quote,outcome,value,date:new Date().toISOString()}].slice(-100);
    try {
      if(ledger){
        if(!await actor.update({['flags.'+MODULE_ID+'.craftProjects']:ledger,['flags.'+MODULE_ID+'.salvageLedger']:s}))throw Error('Credit update cancelled.');
      }else await save(actor,s);
    }
    catch(error){
      if(JSON.stringify(getState(actor))!==JSON.stringify(s)){
        if(left)await item.update({'system.quantity':quote.stock});
        else await actor.createEmbeddedDocuments('Item',[source],{keepId:true});
      }
      throw error;
    }
    if(ledger)await receipt(actor,'Salvage · '+quote.name,'Crafting Credit +'+value+' cp · Balance '+balanceOf(actor,ledger)+' cp');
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
      (enabled('craftSalvage')?'<p>New salvage goes to Crafting Credit. Existing materials stay separate.</p>':'')+'<p>Stored materials: '+state.credit+' cp.</p>'+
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
        const choices=actor.items.filter(eligible).map(i=>[i.id,i.name+' × '+(i.quantity??1)]);
        if(!choices.length)throw Error('No physical items in inventory.');
        const stations=enabled('workshopBoardsEnabled')?facilities().filter(r=>r.layout&&effects(r).salvage):[];
        const b=await ask('Salvage equipment',(stations.length?select('location','Station',[['','No station'],...stations.map(r=>[r.key,r.label+' +'+effects(r).salvage])]):'')+select('item','Inventory item',choices)+input('qty','Quantity','number','1'),[['preview','Preview'],['cancel','Cancel']]);
        if(b?.action!=='preview')continue;
        const p=salvagePreview(actor,b.item,Number(b.qty),b.location??'');
        const rows=outcomes.map((label,i)=>
          '<tr><td>'+label+'</td><td>'+p.values[i]+' cp<br>'+(p.asCredit?'Credit':esc(split(p,p.values[i]).map(m=>m.name+' '+m.cp+' cp').join(', ')))+'</td></tr>').join('');
        const c=await ask('Confirm salvage','<p>Crafting DC '+p.dc+' • Station +'+p.bonus+' • '+(p.asCredit?'Crafting Credit only':esc(describe(p))+' • Salvage value only')+'</p><table>'+rows+'</table>'+
          '<p>Every result destroys '+p.q+' × '+esc(p.name)+'. Remaining quantity: '+(p.stock-p.q)+'.</p>'+
          checkbox('confirm','I understand this is permanent'),[['cancel','Cancel'],['salvage','Roll and salvage']]);
        if(c?.action==='salvage'&&c.confirm){
          const earned=await salvage(actor,p.itemId,p.q,p);
          if(earned!==undefined)ui.notifications.info('Recovered '+earned+(p.asCredit?' cp in Crafting Credit.':' cp in salvage value.'));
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
