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
  assert.equal(salvageValue(100000,3,30000),30000);
  assert.equal(salvageValue(100000,2),75000);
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
    inventory:{get currency(){return {copperValue:balance};},removeCoins:async(c)=>{const cost=c.gp*100+c.sp*10+c.cp;if(cost>balance)return false;balance-=cost;return true;}},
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

test('optional city workshops require an active module, GM approval and a completed visible structure',async()=>{
  const {cityWorkshops}=await import('../scripts/workshops.mjs');
  const km='pf2e-kingmaker-tools',mod='pf2e-gestalt';
  const options=new Set(['advancedCrafting','craftWorkshops','craftCityWorkshops','craftWorkshopTime','craftFormulaSpeed']);
  const block={x:0,y:0,width:300,height:300,flags:{[km]:{settlementBlockDrawing:'b'}}};
  const npc={type:'npc',flags:{[km]:{structureData:{id:'homebrew-workshop-advanced'}},[mod]:{workshopTier:3}},
    system:{attributes:{hp:{value:18,max:18}}},itemTypes:{condition:[]}};
  const token={uuid:'Scene.A.Token.B',x:100,y:100,height:1,width:1,name:'Forge',actor:npc};
  const scene={name:'Capital',grid:{size:100},tiles:{contents:[block]},tokens:{contents:[token]}};
  globalThis.game={user:{isGM:true},modules:new Map(),settings:{get:(_,k)=>options.has(k)},scenes:{contents:[scene]}};
  assert.deepEqual(cityWorkshops(),[]);
  game.modules.set(km,{active:true});
  assert.equal(cityWorkshops()[0].tier,3);
  options.delete('craftCityWorkshops');assert.deepEqual(cityWorkshops(),[]);options.add('craftCityWorkshops');
  for(const [obj,key,bad] of [[game.user,'isGM',false],[token,'hidden',true],[block,'hidden',true],[token,'x',301],
    [npc.system.attributes.hp,'value',17],[npc.itemTypes,'condition',[{slug:'slowed'}]]]){
    const original=obj[key];obj[key]=bad;assert.deepEqual(cityWorkshops(),[]);obj[key]=original;
  }
  let ledger;
  const actor={uuid:'Actor.test',type:'character',isOwner:true,level:1,skills:{crafting:{rank:1}},
    getFlag:()=>ledger,setFlag:async(_,key,s)=>{ledger=structuredClone(s);}};
  globalThis.foundry={utils:{randomID:()=> 'workshopProject'}};
  globalThis.fromUuid=async()=>({type:'equipment',name:'Test',level:1,system:{},price:{value:{gp:100}},toObject:()=>({system:{}})});
  const workshop=cityWorkshops()[0].key;
  const project=await startProject(actor,{uuid:'Item.test',workshop,formula:true});
  assert.equal(project.hours,6);assert.equal(project.workshop,3);
  game.modules.delete(km);
  assert.equal(ledger.projects[0].city.key,workshop);
  await assert.rejects(startProject(actor,{uuid:'Item.test',workshop}),/no longer available/);
  assert.equal((await startProject(actor,{uuid:'Item.test',workshop:3,formula:true})).hours,6);
});
