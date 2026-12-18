import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync('scripts/salvage.mjs','utf8').replace(/^import .*$/gm,'');
let entries=[],state,result=2,fail=false;
globalThis.game={user:{isGM:true},settings:{get:()=>({entries})}};
const {salvagePreview:preview,salvage}=await import('data:text/javascript;base64,'+Buffer.from("const MODULE_ID='test',enabled=k=>k==='salvageEnabled';\n"+code).toString('base64'));
const item={name:'Bolt',type:'weapon',level:1,quantity:4,price:{gp:1},getFlag:(_,k)=>k==='crafted'?{paid:200,quantity:4}:null,
 toObject:()=>({}),update:d=>item.quantity=d['system.quantity'],delete:()=>items.delete('id')};
const items=new Map([['id',item]]);
items.some=f=>[...items.values()].some(f);
const actor={items,type:'character',level:2,isOwner:true,skills:{crafting:{rank:1,roll:()=>result===null?null:{degreeOfSuccess:result}}},
 getFlag:()=>state,setFlag:(_,k,v)=>{if(fail)throw Error('write');state=v}};
const args=[actor,'id',2];
assert.deepEqual(preview(...args).values,[10,25,50,60]);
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
