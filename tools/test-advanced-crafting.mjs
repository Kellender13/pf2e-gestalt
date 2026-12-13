import test from 'node:test';
import assert from 'node:assert/strict';
import {craftCost,craftHours,researchProgress,salvageValue,prototypeSlots,startProject,workProject,checkProject,completeProject,CATALOG} from '../scripts/advanced-crafting.mjs';

test('critical success halves the proficiency and extra-work adjusted final cost',()=>{
  for(const [rank,success,critical] of [[1,75000,37500],[2,70000,35000],[3,65000,32500],[4,60000,30000]]){
    assert.equal(craftCost(100000,rank),success);assert.equal(craftCost(100000,rank,0,true),critical);
    assert.equal(craftCost(100000,rank,10,true),25000);
    assert.equal(craftCost(100000,rank,10,false),50000);
  }
  assert.equal(craftCost(1,4,0,true),1);
  assert.throws(()=>craftCost(100,0));
});
test('craft time combines formula, familiarity, workshop, and inventor',()=>{
  assert.equal(craftHours(1,1,1,true),8);
  assert.equal(craftHours(2,5,1,false),6);
  assert.equal(craftHours(3,9,1,true,true,5),.5);
  assert.equal(craftHours(4,15,15,true),2);
  assert.equal(craftHours(1,1,1,true,true),6);
});
test('research, slots and salvage cannot return more material value than invested',()=>{
  assert.equal(researchProgress(0,0),0);assert.equal(researchProgress(1,3,true),4);
  assert.equal(prototypeSlots(1),1);assert.equal(prototypeSlots(7),2);assert.equal(prototypeSlots(15),3);
  assert.equal(salvageValue(100000,3,30000),18000);
  assert.equal(salvageValue(100000,2),50000);
  assert.ok(CATALOG.every(c=>!/cassian|arkwright/i.test(c[1])));
});
test('complete paid project through native roll, persistent hours and coin debit; no double completion',async()=>{
  let state;let balance=100000;let creations=0;
  globalThis.game={user:{isGM:true},settings:{get:(_id,key)=>['advancedCrafting','craftExtraWork'].includes(key)?true:undefined}};
  globalThis.foundry={utils:{randomID:()=> 'project1'}};
  const source={type:'equipment',name:'Test',system:{quantity:1,description:{value:'Test'}}};
  globalThis.fromUuid=async()=>({type:'equipment',name:'Test',level:1,system:source.system,price:{value:{gp:1000}},toObject:()=>JSON.parse(JSON.stringify(source))});
  const actor={uuid:'Actor.test',type:'character',isOwner:true,level:1,itemTypes:{class:[]},skills:{crafting:{rank:1,check:{roll:async()=>({degreeOfSuccess:3})}}},
    getFlag:()=>state,setFlag:async(_id,_key,s)=>{state=JSON.parse(JSON.stringify(s));},
    inventory:{removeCoins:async(c)=>{const cost=c.gp*100+c.sp*10+c.cp;if(cost>balance)return false;balance-=cost;return true;}},
    createEmbeddedDocuments:async(_type,items)=>{creations++;assert.equal(items[0].flags['pf2e-gestalt'].crafted.paid,35000);return [{id:'created'}];}};
  const p=await startProject(actor,{uuid:'Item.source',formula:true});
  await assert.rejects(checkProject(actor,p.id),/hours/);
  await workProject(actor,p.id,8);await checkProject(actor,p.id);
  assert.equal(state.projects[0].phase,'payment');
  await workProject(actor,p.id,8);
  await completeProject(actor,p.id);
  assert.equal(balance,65000);assert.equal(creations,1);assert.equal(state.projects[0].phase,'complete');
  await assert.rejects(completeProject(actor,p.id),/not ready/);
});

test('pricing, critical discount and time reductions are independently selectable',()=>{
  assert.equal(craftCost(10000,4,0,false,false),10000);
  assert.equal(craftCost(10000,4,0,true,false),5000);
  assert.equal(craftCost(10000,4,1,false,false),9500);
  assert.equal(craftCost(10000,4,10,true,false),2500);
  assert.equal(craftHours(4,15,7,true,false,0,{accelerated:false,familiarity:false}),8);
  assert.equal(craftHours(4,15,7,true,false,0,{familiarity:false}),2);
  assert.equal(craftHours(4,15,7,true,false,0,{formulaSpeed:false}),1);
  assert.equal(craftHours(4,15,15,true,false,5,{workshopTime:false}),2);
});
