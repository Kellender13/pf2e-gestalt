import test from 'node:test';
import assert from 'node:assert/strict';
import {activities,budget,allocate,ledger,recordDowntime,newSchedule} from '../scripts/downtime.mjs';
const city={id:'one',area:'city',days:7},field={id:'two',area:'field',days:7};
test('party periods and one income per day, even across bulk bookings',()=>{
  assert.equal(budget(city),28);
  assert.equal(budget(field),21);
  const first=allocate(null,city,{id:'income',count:4});
  const next=allocate(first,city,{id:'income',count:3});
  assert.throws(()=>allocate(next,city,{id:'income',count:1}),/paid/);
  assert.equal(allocate(next,city,{id:'income',count:21},false).used,28);
  assert.equal(next.used,7);
  for(const count of [0,-1,1.1,22,NaN])assert.throws(()=>allocate(next,city,{id:'craft',count}));
  for(const days of [0,-1,366,1.5])assert.throws(()=>budget({...city,days}));
});
test('location, partial projects, locked targets, one benefit and one redemption',()=>{
  assert.throws(()=>allocate(null,city,{id:'trail',note:'x',count:1}),/location/);
  assert.throws(()=>allocate(null,field,{id:'militia',note:'x',count:1}),/location/);
  const first=allocate(null,city,{id:'legacy',count:17,note:'Mentor'});
  assert.throws(()=>allocate(first,field,{id:'legacy',count:4}),/Only 3/);
  const second=allocate(first,field,{id:'legacy',count:3,note:'Changed'});
  assert.equal(second.used,3);
  assert.equal(second.ready.legacy.target,'Mentor');
  assert.throws(()=>allocate(second,field,{id:'legacy',count:1}),/existing/);
  const third=allocate(second,{...city,id:'three'},{id:'legacy',use:true});
  assert.equal(third.used,0);
  assert.throws(()=>allocate(third,field,{id:'legacy',use:true}),/spent/);
  assert.equal(activities.filter(a=>a.cost>0).length,21);
});
test('actor persistence, permission checks, stale sessions and escaped receipts',async()=>{
  const settings={expandedDowntime:true,downtimeSchedule:city,downtimeIncomeLimit:true};
  globalThis.game={user:{isGM:false},users:[],settings:{get:(_,key)=>settings[key]}};
  globalThis.foundry={utils:{escapeHTML:x=>x.replaceAll('<','&lt;')}};
  let saved,chat;
  globalThis.ChatMessage={getSpeaker:()=>({}),create:m=>{chat=m.content;}};
  const actor={uuid:'A',isOwner:true,type:'character',getFlag:()=>saved,setFlag:(_,k,v)=>{saved=v;}};
  const initial=ledger(saved,city),request={id:'care',count:2,note:'<injury>'};
  await assert.rejects(newSchedule(),/GM/);
  await recordDowntime(actor,request,initial);
  assert.ok(chat.includes('&lt;injury>'));
  await assert.rejects(recordDowntime(actor,request,initial),/changed/);
  const before=ledger(saved,city);
  settings.downtimeSchedule=field;
  await assert.rejects(recordDowntime(actor,request,before),/changed/);
  actor.isOwner=false;
  await assert.rejects(recordDowntime(actor,request,before),/owned/);
  actor.isOwner=true;settings.expandedDowntime=false;
  await assert.rejects(recordDowntime(actor,request,before),/owned/);
});

import {registerDowntime} from '../scripts/downtime.mjs';
import {choices,courseEffect,reviewTraining} from '../scripts/training.mjs';
function trainingWorld(){
  const gm={id:'gm',isGM:true,active:true},settings={expandedDowntime:true,downtimeSchedule:{...city,days:100}};
  const hooks={};
  globalThis.Hooks={on:(name,fn)=>{hooks[name]=fn;}};
  globalThis.game={user:gm,users:Object.assign([gm],{activeGM:gm}),settings:{get:(_,k)=>settings[k]},i18n:{localize:s=>s}};
  globalThis.CONFIG={PF2E:{skills:{},languages:{common:'Common',elven:'Elven'}}};
  globalThis.foundry={utils:{escapeHTML:String},applications:{api:{DialogV2:{wait:async()=> 'approve'}}}};
  globalThis.ChatMessage={getSpeaker:()=>({}),create:async()=>true};
  const items={feat:[],effect:[]};
  let state=ledger(null,settings.downtimeSchedule);
  const actor={uuid:'Actor.one',name:'Riven',level:5,isOwner:true,type:'character',itemTypes:items,
    system:{skills:{stealth:{rank:2},crafting:{rank:1}},details:{languages:{value:['common']}}},
    testUserPermission:()=>true,getFlag:()=>state,setFlag:(_,k,v)=>{state=v;},
    createEmbeddedDocuments:async(_,rows)=>{for(const i of rows)items[i.type].push(i);return rows;}};
  const feat={type:'feat',uuid:'Compendium.pf2e.feats-srd.Item.1234567890abcdef',system:{category:'skill',level:{value:2}},name:'Test feat',
    toObject(){return {type:this.type,name:this.name,system:structuredClone(this.system)};}};
  globalThis.fromUuid=async uuid=>uuid===actor.uuid?actor:uuid===feat.uuid?feat:null;
  const train=async id=>recordDowntime(actor,{id,count:activities.find(a=>a.id===id).cost,note:'Course'},state);
  return {actor,feat,hooks,train,items};
}
test('permanent training gates skill ranks and avoids known languages',async()=>{
  const {actor,train,items}=trainingWorld();
  assert.equal(choices(actor,'skillTraining').some(([key])=>key==='stealth-3'),false);
  actor.level=7;
  assert.ok(choices(actor,'skillTraining').some(([key])=>key==='stealth-3'));
  assert.deepEqual(choices(actor,'languageTraining').map(row=>row[0]),['elven']);
  for(const [id,training] of [['skillTraining','crafting-2'],['languageTraining','elven']]){
    const state=await train(id);
    await recordDowntime(actor,{id,use:true,training},state);
    assert.equal(items.effect.at(-1).system.duration.unit,'unlimited');
    assert.equal(actor.getFlag().ready[id],null);
  }
  assert.equal(items.effect[0].system.rules[0].path,'system.skills.crafting.rank');
  assert.equal(items.effect[1].system.rules[0].value.slug,'elven');
});
test('monthly benefits grant exactly 30 days with one effect per course',()=>{
  const {actor,items}=trainingWorld();
  const bonus=courseEffect(actor,'specialization','reflex',1);
  assert.equal(bonus.system.duration.unit,'days');
  assert.equal(bonus.system.duration.value,30);
  assert.deepEqual(bonus.system.rules[0].selector,['reflex']);
  items.effect.push(bonus);
  assert.throws(()=>courseEffect(actor,'specialization','will',2),/still active/);
  assert.equal(courseEffect(actor,'technique','swim',3).system.rules[0].key,'BaseSpeed');
  bonus.system.expired=true;
  assert.equal(courseEffect(actor,'specialization','will',2).system.rules[0].value,1);
});
test('feat grants require a per-feat popup, denial preserves training and stale requests fail',async()=>{
  const {actor,train,feat,items,hooks}=trainingWorld();
  const s=await train('featTraining');
  await assert.rejects(recordDowntime(actor,{id:'featTraining',use:true,training:feat.uuid},s),/approval/);
  const req={actor:actor.uuid,uuid:feat.uuid,ticket:s.ready.featTraining.ticket};
  const msg=id=>({id,author:{id:'owner'},getFlag(_,k){return k==='trainingRequest'?req:this.decision;},setFlag(_,k,v){this.decision=v;}});
  const denied=msg('no');
  foundry.applications.api.DialogV2.wait=async()=> 'deny';
  await reviewTraining(denied,()=>assert.fail());
  assert.match(denied.decision,/Declined/);
  assert.ok(actor.getFlag().ready.featTraining);
  feat.system.level.value=8;
  await assert.rejects(reviewTraining(msg('high'),()=>assert.fail()),/above/);
  feat.system.level.value=2;
  registerDowntime();
  const pending=msg('yes');
  let popup;
  foundry.applications.api.DialogV2.wait=async data=>{popup=data.content;return 'approve';};
  hooks.createChatMessage(pending);
  await new Promise(r=>setTimeout(r,0));
  assert.match(popup,/Test feat/);
  assert.equal(pending.decision,'Approved');
  assert.equal(items.feat.length,1);
  assert.equal(items.feat[0].system.location,'bonus');
  assert.equal(actor.getFlag().ready.featTraining,null);
  await assert.rejects(reviewTraining(msg('again'),()=>assert.fail()),/expired/);
});
test('retry after a cancelled ledger save cannot grant a second training effect',async()=>{
  const {actor,train,items}=trainingWorld();
  const state=await train('skillTraining');
  const save=actor.setFlag;
  actor.setFlag=()=>false;
  const claim={id:'skillTraining',use:true,training:'crafting-2'};
  await assert.rejects(recordDowntime(actor,claim,state),/saved/);
  actor.setFlag=save;
  await assert.rejects(recordDowntime(actor,{...claim,training:'arcana-1'},state),/already granted/);
  await recordDowntime(actor,claim,state);
  assert.equal(items.effect.length,1);
  assert.equal(actor.getFlag().ready.skillTraining,null);
});
