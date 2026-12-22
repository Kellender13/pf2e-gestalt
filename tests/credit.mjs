import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const load=async(name,header='')=>import('data:text/javascript;base64,'+Buffer.from(
 "const MODULE_ID='test',enabled=k=>['craftSalvage','advancedCrafting','salvageEnabled'].includes(k);"+header+
 readFileSync('scripts/'+name+'.mjs','utf8').replace(/^import .*$/gm,'')).toString('base64'));
globalThis.game={user:{isGM:true},users:[],settings:{get:()=>({entries:[]})}};
globalThis.ChatMessage={getSpeaker:()=>({}),create:async()=>true};
globalThis.foundry={utils:{escapeHTML:String}};
const credit=globalThis.credit=await load('credit');
const shared='const {purchasePlan,materialUnit,paymentLocks:locks,creditSplit,receipt,balanceOf,planCredit,consumeStock}=globalThis.credit;';
const advanced=await load('advanced-crafting',shared);
const salvage=await load('salvage',shared);
const flags={};let coins=100,fail=false;
class Coins{static fromPrice(price,q){return {copperValue:price*q,scale:n=>({copperValue:price*q*n})};}}
const actor={uuid:'a',isOwner:true,type:'character',level:2,skills:{crafting:{rank:1,roll:()=>({degreeOfSuccess:2})}},
 getFlag:(_,key)=>flags[key],setFlag:async(_,key,v)=>flags[key]=structuredClone(v),
 update:async changes=>{for(const [key,v] of Object.entries(changes))flags[key.split('.').at(-1)]=structuredClone(v);return actor;},
 inventory:{coins:new Coins(),removeCoins:async({cp=0,sp=0,gp=0})=>{const n=cp+10*sp+100*gp;if(coins<n)return false;coins-=n;return true;},
 addCoins:async({cp,sp,gp})=>coins+=cp+10*sp+100*gp},
 createEmbeddedDocuments:async()=>fail?[]:[{id:'new'}]};
const item={name:'Sword',price:100,toObject:()=>({system:{}})};
const balance=()=>flags.craftProjects.credit;
await credit.awardCredit(actor,80,'Foraging');
await credit.awardCredit(actor,40,'Found materials');
assert.deepEqual([balance(),coins],[120,100]);
await credit.payCard(actor,item,1,false,100,60);
assert.deepEqual([balance(),coins],[60,60]);
await credit.payCard(actor,item,1,true,50,50);
assert.deepEqual([balance(),coins],[10,60]);
await assert.rejects(credit.payCard(actor,item,1,false,100,10),/Insufficient/);
await assert.rejects(credit.payCard(actor,item,1,false,100,11));
assert.deepEqual([balance(),coins],[10,60]);
fail=true;
await assert.rejects(credit.payCard(actor,item,1,true,50,10),/creation/);
assert.deepEqual([balance(),coins],[10,60]);
fail=false;
actor.items=new Map([['s',{...item,type:'weapon',level:1,quantity:1,price:{gp:1},getFlag:()=>null,delete:()=>actor.items.delete('s')}]]);
actor.items.some=()=>false;
await salvage.salvage(actor,'s',1);
assert.deepEqual([balance(),coins,flags.salvageLedger.credit],[85,60,0]);
const p={phase:'payment',source:{type:'weapon',system:{}},retail:30,loss:0,complexity:-1,quantity:1,rank:1};
flags.craftProjects.projects=[{...p,id:'1'},{...p,id:'2'}];
await advanced.completeProject(actor,'1');
assert.deepEqual([balance(),coins],[85,30]);
await advanced.completeProject(actor,'2',{useCredit:true,amount:20});
assert.deepEqual([balance(),coins],[65,20]);
await assert.rejects(advanced.completeProject(actor,'2'));
game.user.isGM=false;
await assert.rejects(credit.awardCredit(actor,100,'Foraging'));

let render,button;
globalThis.Hooks={on:(hook,fn)=>{if(hook==='renderChatMessageHTML')render=fn;}};
globalThis.document={createElement:()=>({})};
credit.registerCreditHooks();
const native={classList:{contains:()=>false},after:b=>button=b};
const card={dataset:{itemUuid:'weapon',craftingQuantity:'1'},querySelector:()=>null,querySelectorAll:()=>[native]};
const msg={actor,flags:{pf2e:{context:{options:['action:craft'],outcome:'failure'}}}};
const root={querySelectorAll:()=>[card]};
render(msg,root);
assert.equal(button,undefined);
msg.flags.pf2e.context.outcome='success';
render(msg,root);
assert.equal(button.textContent,'Full price · Apply credit');
globalThis.fromUuid=async()=>({...item,price:60,system:{},isOfType:()=>true});
const click=()=>button.onclick({preventDefault(){},stopPropagation(){}});
foundry.applications={api:{DialogV2:{wait:async()=>50,confirm:async()=>false}}};
await click();
assert.deepEqual([balance(),coins],[65,20]);
foundry.applications.api.DialogV2.confirm=async()=>true;
await click();
assert.deepEqual([balance(),coins],[15,10]);

// Actual inventory is the source of truth. Merchants handle the coin side.
function material(id,quantity,unit){
  const row={id,name:'Steel',quantity,type:'treasure',getFlag:(_,k)=>k==='materialCP'?unit:null,
    update:async change=>{row.quantity=change['system.quantity'];},
    delete:async()=>actor.items.delete(id),toObject:()=>({id,quantity:row.quantity,unit})};
  actor.items.set(id,row);
}
actor.createEmbeddedDocuments=async(_,rows,options)=>{
  if(options?.keepId){for(const r of rows)material(r.id,r.quantity,r.unit);return rows;}
  return fail?[]:[{id:'crafted'}];
};
material('stock',3,100);
assert.equal(credit.balanceOf(actor),315);
actor.items.get('stock').quantity=2; // Sale of one unit
assert.equal(credit.balanceOf(actor),215);
assert.equal(coins,10); // No second coin payment from the module
actor.items.delete('stock');
assert.equal(credit.balanceOf(actor),15);
material('stock',2,100);
const stale=credit.planCredit(actor,flags.craftProjects,75);
actor.items.get('stock').quantity=3;
await assert.rejects(credit.payCard(actor,{...item,price:75},1,false,75,75,stale.key),/changed/);
await credit.payCard(actor,{...item,price:75},1,false,75,75);
assert.equal(actor.items.get('stock').quantity,2);
assert.equal(balance(),40);
assert.equal(credit.balanceOf(actor),240);
fail=true;
await assert.rejects(credit.payCard(actor,{...item,price:240},1,false,240,240),/creation/);
assert.equal(credit.balanceOf(actor),240);
assert.equal(actor.items.get('stock').quantity,2);
fail=false;
game.user.isGM=true;
flags.craftProjects.projects.push({...p,id:'3',retail:240});
await advanced.completeProject(actor,'3',{useCredit:true});
assert.equal(credit.balanceOf(actor),0);
assert.equal(actor.items.has('stock'),false);
assert.equal(coins,10);

// Reuse the actual chat-card click handler with only inventory credit and a no-op flag setter.
game.user.isGM=false;
material('only',1,50);
actor.setFlag=async()=>undefined;
foundry.applications.api.DialogV2.confirm=async()=>false;
await click();
assert.equal(credit.balanceOf(actor),50);
assert.equal(coins,10);
foundry.applications.api.DialogV2.confirm=async()=>true;
await click();
assert.equal(credit.balanceOf(actor),0);
assert.equal(coins,0);
