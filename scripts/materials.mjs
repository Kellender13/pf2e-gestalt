import {tradeIndex,tradeSource} from './trade-materials.mjs';
import {MODULE_ID} from './constants.mjs';
// Names and copper values mirror the Crafting Materials compendium.
export const GENERIC='Generic Crafting Material';
export const catalog={
  [GENERIC]:1,
  "Copper Wire": 10,
  "Iron Rivets": 50,
  "Steel Billet": 100,
  "Brass Sheet": 250,
  "Silver Filament": 500,
  "Cold Iron Stock": 1000,
  "Dry Tinder": 1,
  "Flax Tow": 5,
  "Cordage": 10,
  "Seasoned Wood": 25,
  "Yew Stave": 100,
  "Heartwood Burl": 500,
  "Waxed Thread": 5,
  "Canvas Roll": 20,
  "Tanned Leather": 50,
  "Felt Padding": 100,
  "Spidersilk Skein": 250,
  "Drake Hide": 1000,
  "Mineral Dust": 1,
  "Clay Block": 10,
  "Slate Tile": 25,
  "Glass Blank": 50,
  "Obsidian Flake": 100,
  "Quartz Prism": 500,
  "Bitterroot": 5,
  "Pine Resin": 10,
  "Charcoal Powder": 25,
  "Distilled Solvent": 50,
  "Alchemical Reagents": 100,
  "Mooncap Spores": 500,
  "Metal Fittings": 10,
  "Tension Spring": 25,
  "Gear Pair": 50,
  "Mechanical Parts": 100,
  "Precision Bearing": 250,
  "Clockwork Escapement": 1000,
  "Parchment": 10,
  "Ink Concentrate": 25,
  "Etching Supplies": 100,
  "Arcane Residue": 250,
  "Elemental Essence": 500,
  "Resonant Core": 2500,
  "Gem Fragments": 50,
  "Pearl Dust": 100,
  "Garnet Cabochon": 500,
  "Gold Leaf": 1000,
  "Sapphire Lens": 2500,
  "Diamond Shard": 5000
};
const aliases={
  steel:'Steel Billet',wood:'Seasoned Wood',textiles:'Canvas Roll',leather:'Tanned Leather',
  'cold iron':'Cold Iron Stock',silver:'Silver Filament','jewelry metal':'Silver Filament',
  'black powder':'Charcoal Powder',stone:'Slate Tile',glass:'Glass Blank',ink:'Ink Concentrate',
  reagents:'Alchemical Reagents','organic matter':'Bitterroot',compost:'Dry Tinder',
  'tool components':'Metal Fittings','reusable parts':'Metal Fittings','decorative materials':'Gem Fragments'
};
export function canonical(name){
  const key=name?.trim().toLowerCase();
  return Object.keys(catalog).find(n=>n.toLowerCase()===key)??(Object.hasOwn(aliases,key)?aliases[key]:GENERIC);
}
// Homebrew ratios are shares of value, not weight. More specific profiles take precedence.
export function composition(item,recipe){
  const s=item.system??{};
  const words=[s.slug,item.slug,s.baseItem,s.group,s.category,item.name].join(' ').toLowerCase().replaceAll('-',' ');
  const primary=canonical(recipe.material),secondary=canonical(recipe.secondary);
  const magic=secondary==='Arcane Residue'||(s.traits?.value??[]).some(t=>['magical','arcane','occult','divine','primal'].includes(t));
  let mix;
  if(s.material?.type)mix=[[primary,85],['Metal Fittings',15]];
  else if(primary==='Mechanical Parts')mix=[[primary,60],['Gear Pair',25],['Metal Fittings',15]];
  else if(primary==='Alchemical Reagents')mix=[[primary,80],['Glass Blank',20]];
  else if(primary==='Parchment')mix=[[primary,55],['Ink Concentrate',45]];
  else if(/\b(potion|oil)\b/.test(words))mix=[['Alchemical Reagents',70],['Glass Blank',30]];
  else if(item.type==='armor'){
    if(/\b(plate|splint|scale|breastplate)\b/.test(words))mix=[['Steel Billet',80],['Tanned Leather',15],['Felt Padding',5]];
    else if(primary==='Tanned Leather')mix=[[primary,75],['Waxed Thread',10],['Metal Fittings',15]];
    else if(primary==='Canvas Roll'||s.category==='unarmored')mix=[['Canvas Roll',70],['Felt Padding',20],['Waxed Thread',10]];
    else mix=[[primary,75],['Tanned Leather',20],['Metal Fittings',5]];
  }else if(item.type==='shield')mix=[[primary,75],['Metal Fittings',15],['Tanned Leather',10]];
  else if(/\b(crossbow|firearm|rifle|musket|pistol)\b/.test(words))mix=[['Steel Billet',50],['Seasoned Wood',25],['Mechanical Parts',25]];
  else if(/\b(bow|shortbow|longbow)\b/.test(words))mix=[['Seasoned Wood',70],['Cordage',20],['Tanned Leather',10]];
  else if(/\b(axe|hammer|mace|spear|polearm|javelin)\b/.test(words)&&item.type==='weapon')mix=[['Steel Billet',55],['Seasoned Wood',35],['Tanned Leather',10]];
  else if(item.type==='weapon'&&primary==='Steel Billet')mix=[[primary,85],['Tanned Leather',15]];
  else if(primary==='Tool components'||recipe.material==='Tool components'||recipe.material==='Reusable parts')mix=[[GENERIC,100]];
  else if(primary==='Arcane Residue'||primary==='Gem Fragments')mix=[[primary,80],[secondary,20]];
  else mix=[[primary,75],[secondary,25]];
  if(magic&&!mix.some(([name])=>name==='Arcane Residue')){
    // Reserve one fifth for the enchantment while preserving the physical proportions.
    const a=Math.round(mix[0][1]*.8);
    mix=[[mix[0][0],a],[mix[1]?.[0]??'Etching Supplies',80-a],['Arcane Residue',20]];
  }
  return mix.filter(([,share])=>share>0);
}
export function portions(recipe,value){
  const mix=recipe.mix??(recipe.secondary?[[recipe.material,75],[recipe.secondary,25]]:[[recipe.material,100]]);
  const lines=new Map();
  let left=value;
  for(let i=mix.length-1;i>=0;i--){
    const [raw,share]=mix[i],name=canonical(raw);
    const cp=i===0?left:Math.floor(value*share/100);
    left-=cp;
    if(cp)lines.set(name,(lines.get(name)??0)+cp);
  }
  return Array.from(lines,([name,cp])=>({name,cp})).reverse();
}
export function requirement(price,total=price){
  return Math.min(total,price>0?Math.max(1,Math.floor(price/2)):0);
}
export const describeParts=lines=>lines.map(l=>l.name+' '+l.cp+' cp').join(', ')||'None';
export async function sources(lines,preferTrade=false,{whole=false}={}){
  if(!lines.length)return [];
  const pack=game.packs.get(MODULE_ID+'.crafting-materials');
  if(!pack)throw Error('Crafting Materials compendium missing.');
  const index=Array.from((await pack.getIndex()).values());
  const results=[];
  const trades=preferTrade?await tradeIndex():[];
  for(const line of lines){
    const {name}=line;
    let cp=line.cp;
    if(!Number.isSafeInteger(cp)||cp<=0)throw Error('Invalid material value.');
    const trade=await tradeSource(trades,name,cp);
    if(trade){results.push(trade.data);cp-=trade.spent;}
    if(!cp)continue;
    const entry=index.find(i=>i.name===name);
    const doc=entry&&await pack.getDocument(entry._id);
    const unit=doc?.getFlag(MODULE_ID,'materialCP');
    if(!doc||unit!==catalog[name])throw Error('Check the Crafting Materials pack for '+name+'.');
    const batches=whole?[[unit,Math.ceil(cp/unit)]]:[[unit,Math.floor(cp/unit)],[cp%unit,1]];
    for(const [amount,qty] of batches){
      if(!amount||!qty)continue;
      const data=doc.toObject();delete data._id;delete data.folder;
      data.system.quantity=qty;
      if(line.containerId)data.system.containerId=line.containerId;
      data.flags[MODULE_ID].materialName=name;
      if(amount!==unit){
        data.name=name+' (partial · '+amount+' cp)';
        data.system.price={value:{cp:amount},per:1};
        data.system.description.value='<p>Partial '+name+' stock. Worth '+amount+' cp for crafting or trade.</p>';
        data.flags[MODULE_ID].materialCP=amount;
      }
      results.push(data);
    }
  }
  return results;
}
export async function grantStock(actor,data){
  if(!data.length)return async()=>{};
  const made=await actor.createEmbeddedDocuments('Item',data);
  const undo=async()=>{if(made?.length)await actor.deleteEmbeddedDocuments('Item',made.map(i=>i.id));};
  if(made?.length!==data.length){await undo();throw Error('Material creation cancelled.');}
  return undo;
}
