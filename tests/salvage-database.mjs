import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync('scripts/salvage.mjs','utf8').replace(/^import .*$/gm,'');
let entries=[],state,result=2,fail=false;
globalThis.game={user:{isGM:true},settings:{get:()=>({entries})}};
const {salvagePreview:preview,salvage,standardCatalog}=await import('data:text/javascript;base64,'+Buffer.from("const installed=()=>[],componentItems=()=>[],materialUnit=i=>i.getFlag?.('test','materialCP'),locks=new Set(), MODULE_ID='test',enabled=k=>k==='salvageEnabled';\n"+code).toString('base64'));
const item={name:'Bolt',type:'weapon',level:1,quantity:4,price:{gp:1},getFlag:(_,k)=>k==='crafted'?{paid:200,quantity:4}:null,
 toObject:()=>({}),update:d=>item.quantity=d['system.quantity'],delete:()=>items.delete('id')};
const items=new Map([['id',item]]);
items.some=f=>[...items.values()].some(f);
const actor={items,type:'character',level:2,isOwner:true,skills:{crafting:{rank:1,roll:()=>result===null?null:{degreeOfSuccess:result}}},
 getFlag:()=>state,setFlag:(_,k,v)=>{if(fail)throw Error('write');state=v}};
const args=[actor,'id',2];
assert.deepEqual(preview(...args).values,[0,50,75,100]);
for(const n of [0,-1,1.5,5])assert.throws(()=>preview(actor,'id',n));
const old=preview(...args);
entries=[{key:'weapon:bolt',material:'Steel',rates:[0,20,40,80]}];
await assert.rejects(salvage(...args,old),/changed/);
result=null;await salvage(...args);assert.equal(item.quantity,4);
result=2;fail=true;await assert.rejects(salvage(...args),/write/);assert.equal(item.quantity,4);
fail=false;assert.equal(await salvage(...args),40);assert.equal(item.quantity,2);
assert.equal(state.salvageHistory[0].material,'Steel');
await salvage(...args);assert.equal(items.size,0);assert.equal(state.credit,80);
assert.deepEqual(state.materials,[{name:'Steel',cp:80}]);

const fixtures=[
 ['weapon','Longsword','Steel'],['armor','Leather Armor','Leather'],['shield','Wooden Shield','Wood'],
 ['backpack','Satchel','Leather'],['consumable','Healing Potion','Arcane residue',{traits:{value:['magical']}}],
 ['ammo','Arrows','Wood'],['equipment','Clockwork device','Mechanical parts'],['treasure','Ruby','Gem fragments'],
 ['weapon','Dagger','adamantine',{material:{type:'adamantine'}}],['consumable','Scroll','Parchment'],
 ['equipment','Unusual item','Tool components'],['weapon','Musket','Steel']
];
const records=fixtures.map(([type,name,,system],i)=>({type,name,system,_id:String(i)}));
records.push({type:'treasure',system:{stackGroup:'coins'}},{type:'weapon',system:{temporary:true}},{type:'feat'});
game.packs=new Map([['pf2e.equipment-srd',{getIndex:async()=>records}]]);
const catalog=await standardCatalog();
assert.equal(catalog.length,fixtures.length);
for(const [,name,material] of fixtures)assert.equal(catalog.find(r=>r.name===name).material,material);
const sword=catalog.find(r=>r.name==='Longsword');
entries=[{...sword,material:'Iron'}];
assert.equal((await standardCatalog()).find(r=>r.key===sword.key).material,'Iron');
Object.assign(item,{name:sword.name,sourceId:sword.key,quantity:2});
items.set('id',item);
assert.equal(preview(...args).material,'Iron');
entries=[];
assert.equal(await salvage(...args),75);
assert.deepEqual(state.materials,[{name:'Steel',cp:137},{name:'Leather',cp:18}]);
assert.equal(state.materials.reduce((n,m)=>n+m.cp,0),state.credit);

for(const [degree,expected] of [0,50,75,100].entries()){
  result=degree;
  item.quantity=2;
  items.set('id',item);
  const before=state.credit;
  assert.equal(await salvage(...args),expected);
  assert.equal(state.credit-before,expected);
  assert.equal(items.size,0);
  assert.equal(state.materials.reduce((sum,m)=>sum+m.cp,0),state.credit);
}
