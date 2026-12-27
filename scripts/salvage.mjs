import {installed,componentItems,componentName,sameComponent} from './attachments.mjs';
import {unitCP,tradeIndex,useTrade,tradePack} from './trade-materials.mjs';
import {catalog as materials,composition,canonical,portions,requirement,describeParts,sources,grantStock} from './materials.mjs';
import {stationEffects,facilities} from './workshops.mjs';
import {effects} from './workshop-rules.mjs';
import { materialUnit, paymentLocks as locks, receipt, balanceOf } from './credit.mjs';
import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

// Store amounts as integer copper pieces; no intermediate rounding.
const DC = [14,15,16,18,19,20,22,23,24,26,27,28,30,31,32,34,35,36,38,39,40,42,44,46,48,50];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));

const physicalTypes=['book','ammo','ammunition','armor','weapon','equipment','consumable','shield','treasure','backpack'];
const rankOf=a=>Number(a.skills?.crafting?.rank??a.system?.skills?.crafting?.rank??0);
export const trainedCrafter=actor=>[1,2,3,4].includes(rankOf(actor));
const input=(name,label,type='text',value='')=>'<label>'+esc(label)+' <input name="'+name+'" type="'+type+'" value="'+esc(value)+'"></label>';
const checkbox=(name,label)=>'<label><input type="checkbox" name="'+name+'"> '+esc(label)+'</label>';
const getState=a=>clone(a.getFlag(MODULE_ID,'salvageLedger')??{credit:0,materials:[]});
const save=(a,s)=>a.setFlag(MODULE_ID,'salvageLedger',s);
function owner(actor){
  if(!enabled('salvageEnabled')||!actor?.isOwner||actor.type!=='character')throw Error('Enable Salvage and use a character you own.');
  if(!trainedCrafter(actor))throw Error('Salvage requires at least Trained proficiency in Crafting.');
}
function requireGM(actor) {
  if(!enabled('salvageEnabled')||!game.user.isGM||!actor?.isOwner||actor.type!=='character')throw Error('Salvage requires an enabled world setting and an authorized GM.');
}
async function locked(actor,fn) {
  owner(actor);
  if(locks.has(actor.uuid))throw Error('A salvage operation is already running.');
  locks.add(actor.uuid);try{return await fn(getState(actor));}finally{locks.delete(actor.uuid);}
}
function baseGear(item){
  const source=item._source??item.toObject();
  const s=source.system;
  return {type:item.type,slug:s.slug,name:source.name,sourceId:item.sourceId,
    system:{...s,price:item.isSpecific||s.specific?{value:{}}:s.price,material:{},runes:{}}};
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
  if(item.getFlag?.(MODULE_ID,'attachment'))throw Error('Attach this recovered component to equipment.');
  if(materialUnit(item))throw Error('This material is already crafting currency.');
  const rank=rankOf(actor),level=Number(item.level??item.system?.level?.value);
  if(item.isIdentified===false&&!game.user.isGM)throw Error('Identify this item before salvaging it.');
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
const eligible=i=>!i.getFlag?.(MODULE_ID,"attachment")&&physicalTypes.includes(i.type)&&!i.isCurrency&&!materialUnit(i)&&!i.system?.temporary&&i.system?.stackGroup!=='coins';
const keyFor=i=>i._stats?.compendiumSource||i.sourceId||(i.uuid?.startsWith('Compendium.')&&i.uuid)||i.type+':'+(i.slug||i.system?.slug||(i.name??'').toLowerCase());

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
export function recipeFor(item,key=keyFor(item),overrides=null){
  const custom=overrides?overrides.get(key):recipes().find(r=>r.key===key||r.key===item.sourceId);
  if(custom)return custom;
  const [material,secondary]=components(item);
  const r={key,name:item.name,material,secondary,rates:[0,50,75,100]};
  if(enabled('inventorySalvage')||enabled('requireMaterials')||enabled('craftSalvage'))r.mix=composition(item,r);
  return r;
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
const describe=r=>enabled('inventorySalvage')||enabled('requireMaterials')||enabled('physicalCredit')?describeParts(portions(r,100)).replaceAll(' cp','%'):r.material+(r.secondary?' 75% + '+r.secondary+' 25%':'');
function materialSelect(key,label,value){
  const options=Object.keys(materials).sort().map(n=>[n,n]);
  if(key==='secondary')options.unshift(['','None']);
  const chosen=value?canonical(value):'';
  return select(key,label,options.sort(([a],[b])=>Number(b===chosen)-Number(a===chosen)));
}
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
    '<p>'+catalog.length+' standard recipes · '+list.length+' world overrides. Search by name or material. Shares apply to both crafting and recovery. Fractions go to the primary material.</p>'+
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
  const parts=portions(r,100);
  const b=await ask('World recipe · '+esc(r.name),
    '<p>Matches '+esc(r.key)+'</p>'+materialSelect('material','Primary (remaining %)',parts[0].name)+materialSelect('secondary','Secondary',parts[1]?.name)+
    input('share','Secondary %','number',parts[1]?.cp??0)+materialSelect('third','Third',parts[2]?.name)+input('share3','Third %','number',parts[2]?.cp??0)+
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
    const two=Number(b.share),three=Number(b.share3);
    const mix=[[material,100-two-three],[secondary,two],[b.third,three]].filter(([name,n])=>name||n!==0);
    if(!mix.every(([name,n])=>Object.hasOwn(materials,name)&&Number.isInteger(n)&&n>0&&n<=100)||new Set(mix.map(([name])=>name)).size!==mix.length)
      throw Error('Choose distinct materials with whole percentages. Leave at least 1% for the primary material.');
    entries.push({...r,material,secondary,rates,mix});
  }
  if(JSON.stringify(list)!==JSON.stringify(recipes()))throw Error('Recipes changed. Reopen the database.');
  await game.settings.set(MODULE_ID,'salvageRecipes',{entries});
}

export function salvagePreview(actor,itemId,quantity,location="") {
    owner(actor);
    const item=actor.items.get(itemId);if(!item)throw Error('Item not found.');
    const {level}=checkItem(actor,item);
    if(item.getFlag(MODULE_ID,'prototypeHost')||actor.items.some(i=>i.getFlag(MODULE_ID,'prototypeHost')===itemId))throw Error('Uninstall prototypes before salvaging.');
    if(item.isEquipped||item.contents?.size||item.contents?.length)throw Error('Unequip the item and empty any container first.');
    if(item.subitems?.size||item.subitems?.length)throw Error('Remove attached subitems before salvaging.');
    const stock=Number(item.quantity??1), q=quantity??stock;
    if(!Number.isSafeInteger(stock)||!Number.isSafeInteger(q)||q<1||q>stock||DC[level]===undefined)
      throw Error('Check the item level and choose a whole quantity within the stack.');
    const recovered=installed(item),base=recovered.length?baseGear(item):item;
    const cp=priceCP(base,q), crafted=item.getFlag(MODULE_ID,'crafted');
    const paid=crafted?Math.floor(crafted.paid*q/crafted.quantity):null;
    if(paid!==null&&(!Number.isSafeInteger(paid)||paid<0))throw Error('Invalid recorded crafting cost.');
    const {material,secondary,rates:baseRates,mix}=recipeFor(base,keyFor(item));
    let rates=baseRates;
    validateRates(rates);
    const basis=Math.min(cp,paid??cp);
    if(!Number.isSafeInteger(basis)||basis>Number.MAX_SAFE_INTEGER/100)throw Error('Invalid salvage price.');
    const room=location?salvageStations().find(r=>r.key===location):null;
    const bonus=room?.layout?effects(room).salvage:0;
    if(bonus&&enabled('workshopRecovery')){
      const extra=stationEffects(room).recovery;
      rates=baseRates.map((rate,i)=>i?Math.min(100,rate+extra):rate);
    }
    if(location&&!bonus)throw Error('Reclamation Station unavailable.');
    const physical=enabled('inventorySalvage')||enabled('physicalCredit');
    return {physical,...(recovered.length?{recovered}:{}),...(mix?{mix}:{}),location,bonus,asCredit:!physical&&enabled("craftSalvage"),itemId,name:item.name,stock,q,dc:DC[level],material,secondary,rates,values:rates.map(n=>Math.floor(basis*n/100))};
}

function recoveredUnit(row){
  return row.flags?.[MODULE_ID]?.materialCP??unitCP(row.system.price);
}
function matchesStock(item,row){
  if(row.flags?.[MODULE_ID]?.attachment)return sameComponent(item,row);
  if(item.type!=='treasure'||item.isCurrency||item.system?.temporary||item.system?.stackGroup==='coins'||
    item.name!==row.name||materialUnit(item)!==recoveredUnit(row))return false;
  if(row.flags?.[MODULE_ID]?.materialCP){
    return item.getFlag(MODULE_ID,'materialCP')===recoveredUnit(row)&&
      (item.getFlag(MODULE_ID,'materialName')??item.name)===row.name;
  }
  return (item._stats?.compendiumSource??item.sourceId??item.flags?.core?.sourceId)===row._stats.compendiumSource;
}
async function grantSalvage(actor,output){
  const fresh=[],changed=[];
  let removeNew;
  const undo=async()=>{
    if(removeNew)await removeNew();
    for(const [item,previous] of changed.reverse())await item.update({'system.quantity':previous});
  };
  try{
    for(const row of output){
      const stack=Array.from(actor.items.values()).find(i=>matchesStock(i,row));
      if(!stack){fresh.push(row);continue;}
      const previous=stack.quantity,next=previous+row.system.quantity;
      if(!Number.isSafeInteger(next))throw Error('Invalid material stack quantity.');
      await stack.update({'system.quantity':next});
      if(actor.items.get(stack.id)?.quantity!==next)throw Error('Material stack update cancelled.');
      changed.push([stack,previous]);
    }
    removeNew=await grantStock(actor,fresh);
    return undo;
  }catch(error){
    await undo();
    throw error;
  }
}
export async function salvage(actor,itemId,quantity,preview) {
  if(!game.user.isGM&&enabled('salvageApproval'))throw Error('GM approval required.');
  return locked(actor,async s=>{
    const quote=preview??salvagePreview(actor,itemId,quantity);
    function verify(){
      if(JSON.stringify(quote)!==JSON.stringify(salvagePreview(actor,itemId,quantity,quote.location))||
         JSON.stringify(getState(actor))!==JSON.stringify(s))
        throw Error('Inventory or ledger changed. Review salvage again.');
    }
    verify();
    const item=actor.items.get(itemId);
    const extras=await componentItems(quote.recovered??[],quote.q);
    verify();
    const outcome=await roll(actor,quote.dc,'Salvage: '+quote.q+' × '+quote.name+(enabled('workshopDetails')&&quote.bonus?' · Reclamation Station'+(quote.bonus===2?' + Organized Tool Rack':'')+' · '+quote.rates.join('/')+'% recovery':''),quote.bonus);
    if(outcome===null)return;
    verify();
    const base=quote.values[outcome],left=quote.stock-quote.q;
    const output=quote.physical?await sources(portions(quote,base),true,{whole:true}):[];
    const value=quote.physical?output.reduce((sum,row)=>sum+recoveredUnit(row)*row.system.quantity,0):base;
    if(!Number.isSafeInteger(s.credit+value))throw Error('Invalid credit balance.');
    const ledger=quote.asCredit?clone(actor.getFlag(MODULE_ID,'craftProjects')??{credit:0,projects:[],designs:[]}):null;
    if(ledger){
      ledger.credit+=value;
      if(!Number.isSafeInteger(ledger.credit))throw Error('Invalid credit balance.');
    }
    verify();
    const source=item.toObject();
    if(left)await item.update({'system.quantity':left});
    else await item.delete();
    if(left?actor.items.get(itemId)?.quantity!==left:actor.items.has(itemId))
      throw Error('Inventory change failed. Check the stack before retrying.');
    if(!ledger&&!quote.physical)s.credit+=value;
    for(const part of ledger||quote.physical?[]:split(quote,value)){
      const existing=s.materials.find(m=>m.name===part.name);
      if(existing)existing.cp+=part.cp;
      else s.materials.push(part);
    }
    s.salvageHistory=[...(s.salvageHistory??[]),{...quote,outcome,value,date:new Date().toISOString()}].slice(-100);
    let undo;
    try {
      if(output.length||extras.length)undo=await grantSalvage(actor,[...output,...extras]);
      if(ledger){
        if(!await actor.update({['flags.'+MODULE_ID+'.craftProjects']:ledger,['flags.'+MODULE_ID+'.salvageLedger']:s}))throw Error('Credit update cancelled.');
      }else if(await save(actor,s)===false)throw Error('Salvage record cancelled.');
    }
    catch(error){
      if(JSON.stringify(getState(actor))!==JSON.stringify(s)){
        if(undo)await undo();
        if(left)await item.update({'system.quantity':quote.stock});
        else await actor.createEmbeddedDocuments('Item',[source],{keepId:true});
      }
      throw error;
    }
    if(extras.length)await receipt(actor,'Recovered intact',extras.map(row=>row.system.quantity+' × '+row.name).join(', '));
    if(quote.physical){
      const goods=output.map(row=>row.system.quantity+' × '+row.name).join(', ')||'None';
      await receipt(actor,'Salvage · '+quote.q+' × '+quote.name,outcomes[outcome]+' · Recovered '+goods+' · '+value+' cp');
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
  owner(actor);
  if(!game.user.isGM)return chooseSalvage(actor);
  while(enabled('salvageEnabled')){
    const state=getState(actor);
    const stock=state.materials.map(m=>[m.name,m.name+' · '+m.cp+' cp']);
    const a=await ask('Salvage · '+actor.name,
      ((enabled('inventorySalvage')||enabled('physicalCredit'))?'<p>Recovered materials go into inventory.</p>':enabled('craftSalvage')?'<p>New salvage goes to Crafting Credit. Existing materials stay separate.</p>':'')+'<p>Stored materials: '+state.credit+' cp.</p>'+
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
      else if(a.action==='salvage')await chooseSalvage(actor);
  }
}
function salvageStations(){
  if(!enabled('workshopBoardsEnabled'))return [];
  const rooms=game.user.isGM?facilities():(game.settings.get(MODULE_ID,'workshopBoards')?.rooms??[]).filter(r=>r.key.startsWith('shop:'));
  return rooms.filter(r=>r.layout&&effects(r).salvage);
}
function resultTable(p){
  const intact=p.recovered?.length?'<p>Returned intact on every result: '+p.recovered.map(r=>p.q+' × '+esc(componentName(r))).join(', ')+'</p>':'';
  return intact+(p.physical?'<p>Base values before rounding each material up to a whole unit.</p>':'')+'<table>'+outcomes.map((label,i)=>{
    const cp=p.values[i];
    const details=p.physical?describeParts(portions(p,cp)):p.asCredit?'Credit':describeParts(split(p,cp));
    return '<tr><td>'+label+(p.rates?' ('+p.rates[i]+'%)':'')+'</td><td>'+cp+' cp · '+esc(details)+'</td></tr>';
  }).join('')+'</table>';
}
async function chooseSalvage(actor,itemId){
  owner(actor);
  const choices=actor.items.filter(i=>eligible(i)&&(!itemId||i.id===itemId)).map(i=>[i.id,i.name+' × '+(i.quantity??1)]);
  if(!choices.length)throw Error('No eligible inventory items.');
  const stations=salvageStations(),active=enabled('activeWorkshopChecks')?actor.getFlag(MODULE_ID,'activeWorkshop'):null;
  const locations=[['','No station'],...stations.map(r=>[r.key,r.label+' +'+effects(r).salvage])];
  locations.sort(([a],[b])=>Number(b===active)-Number(a===active));
  const b=await ask('Salvage equipment',(stations.length?select('location','Station',locations):'')+
    select('item','Inventory item',choices)+input('qty','Quantity','number','1'),[['preview','Preview'],['cancel','Cancel']]);
  if(b?.action!=='preview')return;
  const p=salvagePreview(actor,b.item,Number(b.qty),b.location??'');
  const request=!game.user.isGM&&enabled('salvageApproval');
  const c=await ask('Confirm salvage',previewText(p)+checkbox('confirm','I understand this is permanent'),
    [['cancel','Cancel'],['salvage',request?'Request GM approval':'Roll and salvage']]);
  if(c?.action!=='salvage'||!c.confirm)return;
  if(request){
    const gms=game.users.filter(u=>u.isGM).map(u=>u.id);
    if(!gms.length)throw Error('No GM available.');
    return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:[...gms,game.user.id],
      content:'<div class="pf2e chat-card"><strong>Salvage request · '+esc(actor.name)+'</strong>'+previewText(p)+'</div>',
      flags:{[MODULE_ID]:{salvageRequest:{actor:actor.uuid,quote:p}}}});
  }
  return finish(actor,p);
}
function previewText(p){
  return '<p>Crafting DC '+p.dc+' · Reclamation Station +'+p.bonus+'</p>'+resultTable(p)+
    '<p>Every result destroys '+p.q+' × '+esc(p.name)+'. Remaining quantity: '+(p.stock-p.q)+'.</p>';
}
async function finish(actor,p){
  const earned=await salvage(actor,p.itemId,p.q,p);
  if(earned!==undefined)ui.notifications.info('Recovered '+earned+' cp in '+(p.physical?'inventory materials':p.asCredit?'Crafting Credit':'salvage value')+'.');
  return earned;
}
const report=e=>ui.notifications.error(e.message);
function button(parent,label,fn){
  const el=document.createElement('button');el.type='button';el.textContent=label;
  el.onclick=async e=>{e.stopPropagation();el.disabled=true;try{await fn();}catch(err){report(err);}finally{el.disabled=false;}};
  parent.append(el);return el;
}
export async function reviewRequest(message,approve){
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id||message.getFlag(MODULE_ID,'reviewed'))return;
  const req=message.getFlag(MODULE_ID,'salvageRequest');
  if(!req)return;
  if(!approve)return message.setFlag(MODULE_ID,'reviewed','Declined');
  const actor=await fromUuid(req.actor);
  if(!message.author||!actor?.testUserPermission(message.author,'OWNER'))throw Error('Requester no longer owns this character.');
  const q=req.quote,p=salvagePreview(actor,q.itemId,q.q,q.location);
  if(JSON.stringify(p)!==JSON.stringify(q))throw Error('Salvage details changed. Request a new preview.');
  const ok=await foundry.applications.api.DialogV2.confirm({window:{title:'Approve salvage · '+actor.name},content:previewText(p),rejectClose:false});
  if(!ok||message.getFlag(MODULE_ID,'reviewed'))return;
  if(!await message.setFlag(MODULE_ID,'reviewed','Processing'))return;
  try{
    const value=await finish(actor,p);
    await message.setFlag(MODULE_ID,'reviewed',value===undefined?'Roll cancelled':'Completed');
  }catch(e){await message.setFlag(MODULE_ID,'reviewed','Check inventory before requesting again');throw e;}
}
async function viewRecipe(item,qty=1){
  const recipe=recipeFor(item),price=priceCP(item,qty);
  const paid=item.getFlag?.(MODULE_ID,'crafted');
  const recovered=installed(item),base=recovered.length?baseGear(item):item;
  const basePrice=priceCP(base,qty);
  const basis=paid?Math.min(basePrice,Math.floor(paid.paid*qty/paid.quantity)):basePrice;
  const needs=portions(recipe,requirement(price));
  const index=Array.from((await game.packs.get(MODULE_ID+'.crafting-materials')?.getIndex())?.values()??[]);
  const rows=needs.map(({name,cp})=>{
    const icon=index.find(m=>m.name===name)?.img;
    return '<tr><td>'+(icon?'<img width="30" height="30" src="'+esc(icon)+'" />':'')+'</td><td>'+esc(name)+'</td><td>'+cp+' cp</td></tr>';
  }).join('');
  await ask(item.name+' · '+qty,'<p>Crafting materials · '+requirement(price)+' cp</p><table>'+rows+'</table>'+
    '<p>Salvage by result</p>'+resultTable({...recipeFor(base,keyFor(item)),recovered,q:qty,physical:true,values:recipe.rates.map(n=>Math.floor(basis*n/100))}),[['close','Close']]);
}
async function browse(actor){
  const a=await ask('Material recipes',input('search','Search item or material')+'<p>Leave blank for all standard equipment.</p>',
    [['cancel','Cancel'],['searchItems','Search'],...(useTrade()?[['trade','Kris’s Trade Goods']]:[]),...(game.user.isGM&&enabled('salvageEnabled')?[['edit','Manage recipes']]:[])]);
  if(a?.action==='trade'){
    const query=a.search.trim().toLowerCase();
    const goods=(await tradeIndex()).filter(r=>(r.name+' '+(r.kind??'')).toLowerCase().includes(query));
    if(!goods.length)throw Error('No matching trade goods.');
    const pick=await ask('Kris’s Trade Goods · '+goods.length,select('good','Trade good',goods.map(r=>[r.id,r.name+' · '+(r.kind??'Credit only')+' · '+r.cp+' cp'])),[['close','Close'],['view','Open trade good']]);
    if(pick?.action==='view')(await game.packs.get(tradePack).getDocument(pick.good))?.sheet.render(true);
    return;
  }
  if(a?.action==='edit')return database(actor);
  if(a?.action!=='searchItems')return;
  const query=a.search.trim().toLowerCase();
  const rows=(await standardCatalog()).filter(r=>(r.name+' '+describeParts(portions(r,100))).toLowerCase().includes(query));
  if(!rows.length)throw Error('No matching standard recipes.');
  const b=await ask('Crafting and salvage · '+rows.length,select('uuid','Item',rows.map(r=>[r.key,r.name+' · '+describeParts(portions(r,100)).replaceAll(' cp','%')]))+
    input('qty','Quantity','number','1'),[['cancel','Cancel'],['view','View recipe']]);
  if(b?.action!=='view')return;
  const qty=Number(b.qty);
  if(!Number.isSafeInteger(qty)||qty<1||qty>10000)throw Error('Enter a quantity from 1 to 10,000.');
  const item=await fromUuid(b.uuid);
  if(!item)throw Error('Item unavailable.');
  return viewRecipe(item,qty);
}
const menus=new WeakSet(),pendingMenus=new WeakMap(),fallbackMenus=new WeakSet();
const rowSelector='ul[data-item-list] li[data-item-id], [data-inventory] [data-item-id], .tab[data-tab="inventory"] [data-item-id]';
const injected=new WeakSet();
function extendInventoryMenu(wrapped,target,...options){
  if(!fallbackMenus.has(this)&&Array.isArray(this.menuItems)){
    const row=target?.closest?.(rowSelector);
    const request=row&&pendingMenus.get(row);
    for(let i=this.menuItems.length-1;i>=0;i--){
      if(injected.has(this.menuItems[i]))this.menuItems.splice(i,1);
    }
    if(request){
      request.handled=true;
      for(const entry of request.entries){
        if(this.menuItems.some(i=>i.label===entry.label))continue;
        injected.add(entry);
        this.menuItems.push(entry);
      }
    }
  }
  return wrapped(target,...options);
}
// Last resort for sheets where Foundry cannot render its context menu.
function showInventoryActions(doc,event,options){
  const menu=doc.createElement('div');
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','Inventory actions');
  menu.style.cssText='position:fixed;z-index:2147483647;background:#222;color:white;padding:5px;border:1px solid #888;border-radius:5px;min-width:160px';
  const controller=new globalThis.AbortController(),listeners={capture:true,signal:controller.signal};
  const close=()=>{controller.abort();menu.remove();};
  doc.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))close();},listeners);
  doc.addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='Tab')close();},listeners);
  for(const option of options){
    const b=doc.createElement('button');
    b.type='button';b.textContent=option.label;b.setAttribute('role','menuitem');
    b.style.cssText='display:block;width:100%;color:white;background:#333;padding:6px';
    b.onclick=()=>{close();option.onClick();};
    menu.append(b);
  }
  doc.body.append(menu);
  menu.style.left=Math.max(0,Math.min(event.clientX,doc.documentElement.clientWidth-menu.offsetWidth))+'px';
  menu.style.top=Math.max(0,Math.min(event.clientY,doc.documentElement.clientHeight-menu.offsetHeight))+'px';
  menu.firstElementChild.focus();
}
function inventoryMenu(root,actor,learnFormula){
  const Menu=foundry.applications.ux?.ContextMenu;
  if(menus.has(root))return;
  menus.add(root);
  let fallback,latest;
  // Observe the click without interrupting native or third-party listeners.
  root.addEventListener('contextmenu',e=>{
    if(e.shiftKey||!actor.isOwner||!trainedCrafter(actor)||e.target.closest('input,textarea,button,[data-subitem-id]'))return;
    const row=e.target.closest(rowSelector);
    const item=row&&actor.items.get(row.dataset.itemId);
    if(!item||!eligible(item)||(!game.user.isGM&&item.isIdentified===false))return;
    const entries=[];
    function entry(label,icon,run){
      return {label,icon:'fa-solid '+icon,onClick:()=>Promise.resolve().then(()=>{
        if(!actor.isOwner||actor.items.get(item.id)!==item)throw Error('Inventory changed. Reopen the menu.');
        return run();
      }).catch(report)};
    }
    const salvage=enabled('salvageEnabled'),reverse=enabled('craftReverseEngineering');
    if(!salvage&&!reverse)return;
    entries.push(entry('Crafting…','fa-hammer',async()=>{
      const choice=await ask(item.name,'<p>Crafting actions</p>',[
        ['close','Close'],['view','Open item'],
        ...(salvage?[['recipe','Material recipe'],['salvage','Salvage']]:[]),
        ...(reverse?[['study','Reverse engineer']]:[])
      ]);
      if(!choice||choice.action==='close')return;
      if(!actor.isOwner||actor.items.get(item.id)!==item)throw Error('Inventory changed. Reopen the menu.');
      if(choice.action==='view')return item.sheet.render(true);
      if(choice.action==='recipe')return viewRecipe(item);
      if(choice.action==='salvage')return chooseSalvage(actor,item.id);
      if(choice.action==='study')return learnFormula(actor,item.id);
    }));
    const request={entries,handled:false};
    latest=request;
    pendingMenus.set(row,request);
    // Foundry may suppress the browser menu globally. Only a menu render
    // or a visible menu is evidence that the click was actually handled.
    const visibleMenu=()=>Array.from(root.ownerDocument?.querySelectorAll(
      '#context-menu, nav.context-menu, [role="menu"]'
    )??[]).find(menu=>menu.getClientRects().length&&menu.childElementCount);
    const previous=visibleMenu();
    setTimeout(async()=>{
      if(pendingMenus.get(row)!==request)return;
      pendingMenus.delete(row);
      if(latest!==request||request.handled||!row.isConnected||actor.items.get(item.id)!==item)return;
      const current=visibleMenu();
      if(current&&(current!==previous||row.contains?.(current)))return;
      const options=[entry('Open item','fa-eye',()=>item.sheet.render(true)),...entries];
      try{
        if(!Menu)return showInventoryActions(root.ownerDocument,e,options);
        fallback??=new Menu(root,rowSelector,[...options],{eventName:'hbrInventoryFallback',fixed:true,relative:'target'});
        fallbackMenus.add(fallback);
        fallback.menuItems.splice(0,fallback.menuItems.length,...options);
        await fallback.render(row);
        if(!root.ownerDocument?.body||fallback.element?.isConnected||visibleMenu())return;
      }catch(error){
        console.warn(MODULE_ID+' | Using backup inventory menu.',error);
      }
      if(latest===request&&row.isConnected)showInventoryActions(root.ownerDocument,e,options);
    },0);
  },true);
  // Suppress only the browser default, without stopping other sheet listeners.
  root.addEventListener('contextmenu',e=>{
    if(!e.shiftKey&&pendingMenus.has(e.target.closest(rowSelector)))e.preventDefault();
  });
}

export function registerSalvageHooks({learnFormula,reviewStudy}){
  if(globalThis.foundry?.applications?.ux?.ContextMenu&&game.modules?.get('lib-wrapper')?.active){
    try{
      libWrapper.register(MODULE_ID,'foundry.applications.ux.ContextMenu.prototype.render',extendInventoryMenu,'WRAPPER');
    }catch(error){
      console.warn(MODULE_ID+' | Could not extend existing context menus. Crafting tab actions remain available.',error);
    }
  }
  async function study(actor){
    const choices=actor.items.filter(i=>eligible(i)&&(game.user.isGM||i.isIdentified!==false)).map(i=>[i.id,i.name+' × '+i.quantity+' · '+i.id.slice(-4)]);
    if(!choices.length)throw Error('No eligible inventory items.');
    const b=await ask('Reverse engineer',select('item','Inventory item',choices),[['study','Review outcomes'],['cancel','Cancel']]);
    if(b?.action==='study')return learnFormula(actor,b.item);
  }
  Hooks.on('renderChatMessageHTML',(message,root)=>{
    const review=message.getFlag?.(MODULE_ID,'reverseRequest')?reviewStudy:message.getFlag?.(MODULE_ID,'salvageRequest')?reviewRequest:null;
    if(!review||root.querySelector('.hbr-approval'))return;
    const box=document.createElement('div');box.className='hbr-approval';
    (root.querySelector('.message-content')??root).append(box);
    box.textContent=message.getFlag(MODULE_ID,'reviewed')||'Awaiting GM approval';
    if(game.user.isGM&&game.users.activeGM?.id===game.user.id&&!message.getFlag(MODULE_ID,'reviewed')){
      button(box,'Approve and roll',()=>review(message,true));
      button(box,'Decline',()=>review(message,false));
    }
  });
  for(const hook of ['renderActorSheet','renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    const actor=sheet.actor??sheet.document,root=element instanceof HTMLElement?element:element?.[0];
    if(!root||actor?.type!=='character'||!actor.isOwner)return;
    const trained=trainedCrafter(actor);
    const can=enabled('salvageEnabled')&&trained;
    const reverse=enabled('craftReverseEngineering')&&trained;
    const recipes=enabled('salvageEnabled')||enabled('requireMaterials')||enabled('krisTradeGoods');
    if(!can)root.querySelector('.gestalt-salvage')?.remove();
    if(!reverse)root.querySelector('.gestalt-reverse')?.remove();
    const pane=root.querySelector('.crafting-pane,.tab[data-tab="crafting"],section[data-tab="crafting"],[role="tabpanel"][data-tab="crafting"]');
    const old=pane?.querySelector('.hbr-salvage');
    const mode=[can,reverse,recipes].join('-');
    if(old&&old.dataset.mode!==mode)old.remove();
    if(pane&&(reverse||recipes)&&!pane.querySelector('.hbr-salvage')){
      const panel=document.createElement('div');panel.className='hbr-credit-panel hbr-salvage';panel.dataset.mode=mode;
      if(can)button(panel,'Salvage',()=>chooseSalvage(actor));
      if(reverse)button(panel,'Reverse engineer',()=>study(actor));
      if(recipes)button(panel,'Material recipes',()=>browse(actor));
      pane.prepend(panel);
    }
    if(!can&&!reverse)return;
    if(game.user.isGM){
      const controls=variantControls(root);
      if(controls&&can&&!root.querySelector('.gestalt-salvage'))button(controls,'Salvage',()=>openSalvage(actor)).className='gestalt-salvage';
      if(controls&&reverse&&!root.querySelector('.gestalt-reverse'))button(controls,'Reverse engineer',()=>study(actor)).className='gestalt-reverse';
    }
    inventoryMenu(root,actor,learnFormula);
  });
}
