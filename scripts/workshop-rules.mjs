// The builder and runtime use the same IDs, descriptions and prices.
export const TIERS=['Portable','Standard','Specialized','Advanced','Masterwork','Legendary'];
export const SLOTS=[0,2,4,6,8,12];
export const COLS=[0,2,2,3,4,4];
export const ART='modules/pf2e-gestalt/assets/workshops/';
const rows=[
  ['forge','Smith’s Forge',1,75,'A charcoal hearth heats metal stock evenly. Weapons, armor and shields take 10% less fabrication time. An adjacent anvil saves another 10%.'],
  ['anvil','Tempered Anvil',1,25,'A hardened face holds metal steady during shaping. Gain +1 to fabrication checks for weapons, armor and shields.'],
  ['blades','Weaponsmith’s Bench',2,120,'Grinding wheels and blade jigs hold a consistent edge. Gain +1 to weapon fabrication and save 10% of weapon fabrication time.'],
  ['armor','Armorer’s Bench',2,150,'Articulated forms hold plates in position. Gain +1 to armor and shield fabrication and save 10% of fabrication time.'],
  ['alchemy','Alchemy Laboratory',2,150,'A condenser recovers volatile solvents. Alchemical projects gain +1 to fabrication and take 20% less fabrication time.'],
  ['runes','Rune Inscription Table',3,350,'A luminous circle steadies the stylus. Magical items and runes gain +1 to fabrication and take 15% less fabrication time.'],
  ['scribe','Scribe’s Desk',1,40,'A slanted writing surface and fast-drying ink simplify transcription. Scrolls, books and formulas gain +1 to fabrication and take 20% less fabrication time.'],
  ['gems','Lapidary Bench',2,180,'A magnifying lens and fine burrs hold a precise bevel. Jewelry, gems and talismans gain +1 to fabrication and take 15% less fabrication time.'],
  ['clockwork','Clockwork Assembly Station',3,500,'A geared jig aligns mechanisms under tension. Clockwork, constructs and gadgets gain +1 to fabrication and take 20% less fabrication time.'],
  ['guns','Gunsmith’s Bench',2,200,'Bore gauges and a loading press keep parts consistent. Firearms and ammunition gain +1 to fabrication and take 20% less fabrication time.'],
  ['wood','Woodworker’s Bench',1,60,'Clamps hold the grain straight while the wood cures. Wooden items, bows and staves gain +1 to fabrication and take 15% less fabrication time.'],
  ['leather','Leatherworking Frame',1,50,'A tension frame supports long seams. Leather, hides and backpacks gain +1 to fabrication and take 15% less fabrication time.'],
  ['tools','Organized Tool Rack',1,30,'Labeled hooks keep tools at hand. Save 10% of fabrication time when next to any applicable production station.'],
  ['salvage','Reclamation Station',2,175,'Sorting trays protect reusable parts. Gain +1 to Salvage checks here, or +2 next to the Organized Tool Rack. Optional Salvage efficiency increases recovery by 5 to 20 percentage points.'],
  ['library','Research Library',2,250,'Indexed notebooks reveal earlier experiments. Gain +1 to research and refinement checks and reduce research and refinement time by 20%.'],
  ['core','Arcane Power Core',4,1500,'A crystal drives the workshop. Gain +1 to fabrication checks and save 10% of fabrication time. Beside the Research Library it also reduces invention RP by one, minimum one.']
];
export const UPGRADES=rows.map(([id,name,tier,price,description],i)=>({id,name,tier,price,description,img:ART+id+'.webp',group:['Metalworking','Arcana and Fine Work','Specialist Trades','Support and Research'][Math.floor(i/4)]}));
export const upgrade=id=>UPGRADES.find(u=>u.id===id);
export function install(room,index,id){
  if(!Number.isInteger(index)||index<0||index>=SLOTS[room.tier]||!SLOTS[room.tier])throw Error('Choose a valid lot.');
  const layout=Array.from({length:SLOTS[room.tier]},(_,i)=>room.layout[i]||null);
  if(id){
    const u=upgrade(id);
    if(!u||u.tier>room.tier)throw Error('This workshop cannot install that upgrade yet.');
    if(layout[index]&&layout[index]!==id)throw Error('Remove the existing upgrade first.');
    const old=layout.indexOf(id);
    if(old>=0)layout[old]=null;
  }
  layout[index]=id||null;
  return {...room,layout};
}
export const GRADES=['Basic','Expert','Master','Legendary'];
export function effects(room,item={},ranked=false){
  const rank=id=>ranked&&[1,2,3,4].includes(room.grades?.[id])?room.grades[id]:1;
  const cols=COLS[room.tier], cells=room.layout.slice(0,SLOTS[room.tier]);
  const has=id=>cells.includes(id)&&upgrade(id)?.tier<=room.tier;
  function near(a,b){
    const x=cells.indexOf(a),y=cells.indexOf(b);
    return has(a)&&has(b)&&Math.abs(x%cols-y%cols)+Math.abs(Math.floor(x/cols)-Math.floor(y/cols))===1;
  }
  const s=item.system??{},type=item.type;
  const words=[s.slug,item.slug,s.baseItem,s.group,s.category,item.name,s.material?.type,...(s.traits?.value??[])].join(' ').toLowerCase().replaceAll('-',' ');
  const weapon=type==='weapon', armor=['armor','shield'].includes(type),metal=weapon||armor;
  const rules=[
    ['forge',metal,0,near('forge','anvil')?20:10],['anvil',metal,1,0],
    ['blades',weapon,1,10],['armor',armor,1,10],
    ['alchemy',/\balchemical\b/.test(words),1,20],
    ['runes',/\b(magical|rune|arcane|divine|primal|occult)\b/.test(words)||s.runes?.potency>0,1,15],
    ['scribe',/\b(scroll|book|spellbook|formula)\b/.test(words),1,20],
    ['gems',/\b(gem|jewelry|necklace|ring|amulet|talisman|bracelet)\b/.test(words),1,15],
    ['clockwork',/\b(clockwork|construct|gadget)\b/.test(words),1,20],
    ['guns',['ammo','ammunition'].includes(type)||/\b(firearm|ammo|ammunition|musket|pistol)\b/.test(words),1,20],
    ['wood',/\b(wood|wooden|bow|shortbow|longbow|staff|staves)\b/.test(words),1,15],
    ['leather',type==='backpack'||/\b(leather|hide)\b/.test(words),1,15]
  ];
  const matched=rules.filter(([id,match])=>has(id)&&match);
  const production=matched.map(([id])=>id);
  if(matched.some(([id])=>near('tools',id)))matched.push(['tools',true,0,10]);
  if(has('core'))matched.push(['core',true,1,10]);
  const parts=matched.map(([id,,check,time])=>({id,name:upgrade(id).name,rank:rank(id),check,time:time+5*(rank(id)-1)}));
  const best=Math.max(0,...production.map(rank));
  return {parts,best,efficiency:best*5,recovery:has('salvage')?5*rank('salvage'):0,names:matched.map(([id])=>upgrade(id).name),check:matched.reduce((n,r)=>n+r[2],0),
    time:Math.min(75,parts.reduce((n,r)=>n+r.time,0)),researchTime:has('library')?20+5*(rank('library')-1):0,research:has('library')?1:0,
    rp:near('library','core')?1:0,salvage:has('salvage')?(near('salvage','tools')?2:1):0};
}
