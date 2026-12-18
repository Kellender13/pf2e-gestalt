import {settingActive} from './settings.mjs';
export const tradePack='kctg-2e.kctg-2e';
export const useTrade=()=>game.modules?.get('kctg-2e')?.active&&settingActive('krisTradeGoods');
const preferred={
  'Steel Billet':'Steel','Tanned Leather':'Tannin Leather','Felt Padding':'Wool','Seasoned Wood':'Oak Plank',
  'Canvas Roll':'Linen','Waxed Thread':'Waxed Thread','Glass Blank':'Glass','Spidersilk Skein':'Spider Silk',
  'Cold Iron Stock':'Cold Iron','Copper Wire':'Copper Ingot','Silver Filament':'Silver Ingot','Clay Block':'Clay Brick',
  'Slate Tile':'Slate','Charcoal Powder':'Coal','Bitterroot':'Bitterroot','Flax Tow':'Flax','Pine Resin':'Pine Tar',
  'Metal Fittings':'Buckle','Gold Leaf':'Gold Ingot','Brass Sheet':'Brass','Obsidian Flake':'Obsidian'
};
const exact=new Map(Object.entries(preferred).map(([key,name])=>[name.toLowerCase(),key]));
export function tradeKind(item){
  const name=item.name.trim().toLowerCase();
  const group=item.img?.split('/').at(-2);
  if(exact.has(name))return exact.get(name);
  if(group==='ore-metals'){
    if(/silver/.test(name))return 'Silver Filament';
    if(/gold/.test(name))return 'Gold Leaf';
    if(/copper/.test(name))return 'Copper Wire';
    if(/brass|bronze/.test(name))return 'Brass Sheet';
    if(/powder|slag/.test(name))return 'Mineral Dust';
    return 'Steel Billet';
  }
  if(group==='timber-lumber')return 'Seasoned Wood';
  if(group==='bone-hides'&&/leather|hide|pelt|skin|chitin/.test(name))return 'Tanned Leather';
  if(group==='fibres-textiles')return /wool/.test(name)?'Felt Padding':'Canvas Roll';
  if(group==='gemstones')return 'Gem Fragments';
  if(group==='stone-masonry')return /sand|powder|chalk|gravel/.test(name)?'Mineral Dust':'Slate Tile';
  if(group==='herbalist-supplies'||group==='potions-tinctures')return 'Alchemical Reagents';
  return null;
}
export function unitCP(price){
  const v=price?.value,per=price?.per??1;
  if(!v||!Number.isSafeInteger(per)||per<1)return 0;
  const cp=v.copperValue??((v.pp??0)*1000+(v.gp??0)*100+(v.sp??0)*10+Number(v.cp??0));
  return Number.isSafeInteger(cp)&&cp>0?Math.floor(cp/per):0;
}
export async function tradeIndex(){
  const pack=useTrade()&&game.packs?.get(tradePack);
  if(!pack)return [];
  const index=await pack.getIndex({fields:['system.price','system.stackGroup','system.temporary']});
  return Array.from(index.values()).filter(i=>i.type==='treasure'&&!i.system?.temporary&&i.system?.stackGroup!=='coins'&&
    !i.img?.includes('/coinage-currency/')&&unitCP(i.system?.price)>0).map(i=>({id:i._id,name:i.name,img:i.img,kind:tradeKind(i),cp:unitCP(i.system.price)}));
}
export async function tradeSource(index,name,cp){
  const row=index.find(i=>i.kind===name&&i.name===preferred[name]&&i.cp<=cp);
  if(!row)return null;
  const doc=await game.packs.get(tradePack).getDocument(row.id);
  if(!doc||doc.type!=='treasure'||doc.isCurrency||unitCP(doc.price)!==row.cp)return null;
  const data=doc.toObject();delete data._id;delete data.folder;
  data._stats={...data._stats,compendiumSource:doc.uuid};
  data.system.quantity=Math.floor(cp/row.cp);
  return {data,spent:data.system.quantity*row.cp};
}
