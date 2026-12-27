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
  assert.equal(activities.filter(a=>!a.standard&&a.cost>0).length,21);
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
  const train=async id=>recordDowntime(actor,{id,training:id==='featTraining'?feat.uuid:'crafting-2',count:id==='featTraining'?90:id==='skillTraining'?80:activities.find(a=>a.id===id).cost,note:'Course'},state);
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

import {coursePlan,featCost} from '../scripts/training.mjs';
import {abilities,grantAbility,hostActive,matches} from '../scripts/borrowed-abilities.mjs';
test('permanent training reserves whole city or field days and protects paid days in either order',()=>{
  const plan={key:'arcana-1',cost:40,target:'Arcana'};
  const train=(s,b,count)=>allocate(s,b,{id:'skillTraining',count,plan});
  const started=train(null,city,5);
  assert.equal(started.used,20);
  assert.equal(started.trainingDays,5);
  assert.throws(()=>allocate(started,city,{id:'income',count:3}),/paid/);
  const paid=allocate(null,city,{id:'income',count:3});
  assert.throws(()=>train(paid,city,5),/full days/);
  assert.equal(train(paid,city,4).used,19);
  const away=train(started,field,7);
  assert.equal(away.used,21);
  assert.equal(away.progress.skillTraining.done,12);
  const legacy=ledger({progress:{skillTraining:{done:17,target:'Course'}}},city);
  assert.equal(train(legacy,city,1).progress.skillTraining.done,6);
  assert.equal(allocate(null,field,{id:'technique',count:20,note:'Course'}).used,20);
});
test('rank and level scale cost, and a cheaper course cannot buy a higher rank',async()=>{
  const {actor,feat}=trainingWorld();
  assert.deepEqual([1,2,5,10,20].map(featCost),[80,90,120,170,270]);
  assert.equal((await coursePlan(actor,'featTraining',feat.uuid)).cost,90);
  actor.level=15;
  for(const rank of [0,1,2,3]){
    actor.system.skills.arcana={rank};
    assert.equal((await coursePlan(actor,'skillTraining','arcana-'+(rank+1))).cost,40*(rank+1));
  }
  const state=await recordDowntime(actor,{id:'skillTraining',count:40,training:'medicine-1'},actor.getFlag());
  await assert.rejects(recordDowntime(actor,{id:'skillTraining',use:true,training:'arcana-4'},state),/more training/);
});
test('matching magic abilities respect item type and equipped state',()=>{
  const sword={uuid:'Item.source',type:'weapon',isMagical:true,system:{runes:{property:['flaming']},rules:[{key:'GrantItem'}]}};
  assert.equal(matches(sword,{type:'armor'}),false);
  assert.equal(matches(sword,{type:'weapon'}),true);
  assert.equal(matches(sword,sword),false);
  assert.equal(matches({...sword,type:'shield'},{type:'character'},true),false);
  const options=abilities(sword,'held');
  assert.equal(options.length,2);
  assert.deepEqual(options[0].rules[0].definition,['item:id:held']);
  assert.equal(options[1].key,'manual');
  const host={isEquipped:false};
  const effect={flags:{'pf2e-gestalt':{training:{host:'held'}}},actor:{items:new Map([['held',host]])}};
  assert.equal(hostActive(effect),false);
  host.isEquipped=true;
  assert.equal(hostActive(effect),true);
  host.isInvested=false;
  assert.equal(hostActive(effect),false);
});
test('linked innovation receives one weapon or armor ability and the inventor gets a tracker',async()=>{
  for(const [type,rune,expected] of [['weapon','flaming','AdjustStrike'],['armor','fireResistant','Resistance']]){
    const {actor,items}=trainingWorld();
    const source={type,uuid:'Item.magic',isMagical:true,system:{runes:{property:[rune]}}};
    globalThis.fromUuid=async()=>source;
    const effects=[];
    const construct={name:'Iron',id:'iron',isOwner:true,itemTypes:{effect:effects},system:{actions:[]},items:[{type:'weapon',id:'slam'}],
      createEmbeddedDocuments:async(_,docs)=>{effects.push(...docs);return docs;}};
    actor.getFlag=()=>construct.id;actor.items=[];
    game.actors=new Map([[construct.id,construct]]);
    const choice={uuid:source.uuid,host:'construct',recipient:'iron',ability:'rune-'+rune,strike:type==='weapon'?'slam':null};
    await grantAbility(actor,choice,1,'key');
    assert.equal(effects[0].system.rules[0].key,expected);
    assert.equal(effects[0].system.duration.value,30);
    assert.deepEqual(items.effect[0].system.rules,[]);
    await assert.rejects(grantAbility(actor,choice,2,'key'),/still active/);
    assert.deepEqual(source.system.runes.property,[rune]);
  }
});

import {standard,references,launch} from '../scripts/pf2e-downtime.mjs';
test('PF2e retraining carries full days between schedules without creating training grants',()=>{
  const start=allocate(null,city,{id:'retrainFeat',count:4,note:'Swap feat'});
  assert.equal(start.used,16);
  assert.equal(start.progress.retrainFeat.done,4);
  assert.throws(()=>allocate(start,city,{id:'income',count:4}),/paid/);
  const end=allocate(start,field,{id:'retrainFeat',count:3});
  assert.equal(end.used,9);
  assert.deepEqual(end.ready.retrainFeat,{target:'Swap feat'});
  assert.equal(end.ready.featTraining,undefined);
  const resolved=allocate(end,field,{id:'retrainFeat',use:true});
  assert.equal(resolved.used,9);
  assert.equal(resolved.ready.retrainFeat,null);
});
test('standard, extra and homebrew activities share one remaining budget',()=>{
  let state=allocate(null,city,{id:'income',count:2});
  for(const id of ['subsist','rest','forgery','disease','extraDay'])state=allocate(state,city,{id,count:1});
  assert.equal(state.used,22);
  assert.throws(()=>allocate(state,city,{id:'skillTraining',count:1,plan:{cost:40,target:'Medicine'}}),/full days/);
  for(const id of ['craft','repair','learnSpell','extraPeriod','care'])state=allocate(state,city,{id,count:1,note:'test'});
  assert.equal(state.used,27);
  assert.throws(()=>allocate(state,city,{id:'craft',count:2}),/budget/);
  assert.equal(standard.length,13);
});
test('PF2e action references merge owned and compendium actions without duplicate income',async()=>{
  const action=(name,slug)=>({name,type:'action',_id:slug,system:{slug,traits:{value:['downtime']}}});
  const special=action('Special project','special-project');
  const actor={items:[{...special,type:'feat',uuid:'Actor.X.Item.Y'},action('Earn Income','earn-income')]};
  globalThis.game={packs:new Map([['pf2e.actionspf2e',{getIndex:async()=>[special,action('Earn Income','earn-income'),action('Subsist','subsist'),{...action('Stride','stride'),system:{}}]}]])};
  const refs=await references(actor);
  assert.equal(refs.entries.size,2);
  assert.equal(refs.extras.length,1);
  assert.equal(refs.extras[0].uuid,'Actor.X.Item.Y');
  game.packs.clear();
  assert.equal((await references(actor)).extras.length,1);
});
test('native actions dispatch once with the selected actor and skill',async()=>{
  const actor={id:'test'},calls=[];
  const record=opts=>calls.push(opts);
  globalThis.game={pf2e:{actions:{get:()=>({use:record}),subsist:record,craft:record,repair:record,treatDisease:record,createForgery:record}}};
  await launch(actor,'subsist','society');
  await launch(actor,'learnSpell','nature');
  for(const id of ['craft','repair','disease','forgery'])await launch(actor,id);
  assert.equal(calls.length,6);
  assert.equal(calls[0].actors,actor);
  assert.equal(calls[0].skill,'society');
  assert.equal(calls[1].statistic,'nature');
  await assert.rejects(launch(actor,'subsist','arcana'),/valid skill/);
  await assert.rejects(launch(actor,'income'),/unavailable/);
});

import {characterSchedule,editBudgets} from '../scripts/downtime.mjs';
test('GM assigns city budgets by character, edits without resetting spending and restores defaults',async()=>{
  const settings={expandedDowntime:true,downtimeSchedule:{},downtimeIncomeLimit:true};
  const player={name:'Player',isGM:false,active:true};
  const actors=['A','B','C'].map(id=>{
    let flag;
    return {id,name:id,uuid:'Actor.'+id,type:'character',isOwner:true,testUserPermission:()=>true,
      getFlag:()=>flag,setFlag:(_,key,v)=>{flag=v;}};
  });
  const [a,b,c]=actors;
  globalThis.game={user:{isGM:true},actors,users:[player],settings:{get:(_,k)=>settings[k],set:(_,k,v)=>{settings[k]=v;}}};
  let input={action:'open',area:'city',days:'7',days0:'1',extra0:'2',days1:'0'};
  let serial=0;
  globalThis.foundry={utils:{randomID:()=>String(++serial),escapeHTML:String},applications:{api:{DialogV2:{
    wait:async options=>{assert.match(options.content,/Player/);return input;},confirm:async()=>true
  }}}};
  globalThis.ui={notifications:{info(){}}};
  globalThis.ChatMessage={getSpeaker:()=>({}),create:async()=>true};
  await newSchedule();
  const totals=()=>actors.map(actor=>budget(characterSchedule(actor)));
  assert.deepEqual(totals(),[6,0,28]);
  const request={id:'craft',count:5,note:'Gear'};
  const state=actor=>ledger(actor.getFlag(),characterSchedule(actor));
  game.user=player;
  await assert.rejects(editBudgets(),/GM/);
  await assert.rejects(recordDowntime(b,request,state(b)),/budget/);
  await recordDowntime(a,request,state(a));
  await assert.rejects(recordDowntime(a,{...request,count:2},state(a)),/budget/);
  game.user={isGM:true};
  input={action:'save',days0:'1',days1:'0'};
  await assert.rejects(editBudgets(),/booked/);
  assert.deepEqual(totals(),[6,0,28]);
  input.days0='9';
  await editBudgets();
  assert.deepEqual(totals(),[36,0,28]);
  assert.equal(state(a).used,5);
  assert.equal(state(c).used,0);
  input={action:'save',days0:'',extra0:'',days1:'0'};
  await editBudgets();
  assert.deepEqual(totals(),[28,0,28]);
  assert.equal(state(a).used,5);
  input={action:'save',days0:'2',carry0:'on'};
  await editBudgets();
  input={action:'open',area:'field',days:'1',carry1:'on'};
  await newSchedule();
  assert.deepEqual(totals(),[6,3,3]);
  assert.equal(characterSchedule(a).carried,3);
  assert.equal(state(a).used,0);
  await recordDowntime(b,{...request,count:1},state(b));
  input={action:'end'};
  await newSchedule();
  assert.deepEqual(settings.downtimeSchedule.pending,[{actorId:'B',periods:2}]);
  input={action:'open',area:'city',days:'1'};
  await newSchedule();
  assert.deepEqual(totals(),[4,6,4]);
  await newSchedule();
  assert.deepEqual(totals(),[4,4,4]);
});
test('field overrides keep daily income limits and full training days separate',()=>{
  const block=characterSchedule({id:'a'},{...field,allocations:[{actorId:'a',periods:5}]});
  assert.equal(budget(block),5);
  assert.throws(()=>allocate(null,block,{id:'income',count:3}),/paid/);
  const state=allocate(null,block,{id:'extraDay',count:1,note:'Study'});
  assert.equal(state.used,3);
  assert.throws(()=>allocate(state,block,{id:'extraDay',count:1}),/budget/);
  assert.equal(allocate(state,block,{id:'income',count:1}).used,4);
});
