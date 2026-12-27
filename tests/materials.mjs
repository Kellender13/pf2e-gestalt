import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog,GENERIC,portions,requirement,grantStock,sources} from '../scripts/materials.mjs';
import {reviewLoss,balanceOf,payCard,purchasePlan,awardCredit,registerCreditHooks} from '../scripts/credit.mjs';
import {registerSalvageHooks,recipeFor,salvage,salvagePreview,reviewRequest} from '../scripts/salvage.mjs';
import {reviewStudy,learnFormula,cancelProject,completeProject} from '../scripts/advanced-crafting.mjs';
const mod='pf2e-gestalt';
const data={type:'armor',name:'Full Plate',system:{quantity:1,slug:'full-plate',price:{value:{gp:20}}}};
function world(){
  const flags={craftProjects:{credit:0,projects:[],designs:[]},activeWorkshop:'shop:1'};
  const settings={craftSalvage:true,requireMaterials:true,salvageEnabled:true,advancedCrafting:true,
    salvageRecipes:{entries:[]},workshopBoardsEnabled:true,workshopBoards:{rooms:[{key:'shop:1',tier:2,layout:['salvage','tools']}]}};
  const items=new Map(),packs=new Map();
  items.some=fn=>Array.from(items.values()).some(fn);
  let seq=0;
  function doc(source){
    const s=structuredClone(source);
    return {id:s._id??String(++seq),...s,level:1,quantity:s.system.quantity,price:s.system.price,
      getFlag:(m,k)=>s.flags?.[m]?.[k],toObject:()=>structuredClone(s),
      update(update){this.quantity=s.system.quantity=update['system.quantity'];},
      delete(){items.delete(this.id);}};
  }
  const runes=[
    ['DKWuJb2rSgiotOG7','Weapon Potency (+1)','weapon-potency-1',35],
    ['DxCuJKynlnMQZHgp','Striking','striking',65],
    ['flaming123456789','Flaming','flaming',500],
    ['RSZwUlCzUX7Nb4UA','Flaming (Greater)','flaming-greater',6500]
  ].map(([_id,name,slug,gp])=>({_id,name,img:slug+'.webp',type:'equipment',
    system:{quantity:1,slug,usage:{value:'etched-onto-a-weapon'},price:{value:{gp}},description:{value:name}}}));
  packs.set('pf2e.equipment-srd',{getIndex:()=>runes,getDocument:id=>Object.assign(doc(runes.find(i=>i._id===id)),{uuid:'Compendium.pf2e.equipment-srd.Item.'+id})});
  packs.set(mod+'.crafting-materials',{getIndex:()=>Object.keys(catalog).map(name=>({name,_id:name})),
    getDocument:name=>doc({name,type:'treasure',flags:{[mod]:{materialCP:catalog[name]}},system:{quantity:1,description:{},price:{value:{cp:catalog[name]}}}})});
  const player={id:'p',isGM:false},gm={isGM:true,id:'gm'};
  globalThis.game={user:player,users:Object.assign([gm,player],{activeGM:gm}),settings:{get:(_,k)=>settings[k]},packs,modules:new Map(),
    pf2e:{Modifier:class{constructor(d){Object.assign(this,d);}}}};
  globalThis.foundry={utils:{escapeHTML:String},applications:{api:{DialogV2:{confirm:async()=>true}}}};
  globalThis.ChatMessage={getSpeaker:()=>({}),create:async()=>true};
  globalThis.ui={notifications:{info:()=>{}}};
  class Coins{static fromPrice(p,n){const copperValue=p.value.gp*100*n;const coin=v=>({copperValue:v,scale:k=>coin(Math.floor(v*k))});return coin(copperValue);}}
  const value=c=>(c.cp??0)+10*(c.sp??0)+100*(c.gp??0);
  const actor={uuid:'a',type:'character',isOwner:true,testUserPermission:()=>true,level:5,items,skills:{crafting:{rank:2,roll:()=>({degreeOfSuccess:2})}},
    getFlag:(_,k)=>flags[k],setFlag:(_,k,v)=>flags[k]=structuredClone(v),cash:3000,
    createEmbeddedDocuments:async(_,rows)=>rows.map(r=>{const i=doc(r);items.set(i.id,i);return i;}),
    deleteEmbeddedDocuments:async(_,ids)=>ids.forEach(id=>items.delete(id)),
    inventory:{get currency(){return {copperValue:actor.cash};},coins:new Coins(),removeCoins:async c=>{actor.cash-=value(c);return true;},addCoins:async c=>actor.cash+=value(c)}};
  globalThis.fromUuid=async()=>actor;
  return {actor,flags,settings,player,gm,armor:doc(data),doc};
}
test('variable recipes preserve copper on every split and respect GM ratios',()=>{
  const {settings,armor}=world();
  assert.deepEqual(portions(recipeFor(armor),100).map(x=>x.cp),[80,15,5]);
  for(const n of [0,1,17,101,559,100000])assert.equal(portions(recipeFor(armor),n).reduce((a,b)=>a+b.cp,0),n);
  assert.equal(requirement(2000,450),450);
  settings.salvageRecipes.entries=[{key:'armor:full-plate',mix:[['Steel Billet',60],['Tanned Leather',40]]}];
  assert.equal(portions(recipeFor(armor),100)[0].cp,60);
  assert.equal(portions(recipeFor({type:'equipment',name:'Unknown',system:{}}),100)[0].name,GENERIC);
});
test('player salvages with Reclamation Station, creates physical stock once and crafts without double charging',async()=>{
  const {actor,armor,flags}=world();
  actor.items.set(armor.id,armor);
  const p=salvagePreview(actor,armor.id,1,'shop:1');
  assert.equal(p.bonus,2);
  assert.equal(await salvage(actor,armor.id,1,p),1550);
  assert.equal(flags.craftProjects.credit,0);
  assert.equal(balanceOf(actor),1550);
  assert.equal(actor.items.has(armor.id),false);
  await payCard(actor,armor,1,false,2000,0);
  assert.equal(actor.cash,2000);
  assert.equal(balanceOf(actor),550);
  await assert.rejects(payCard(actor,armor,1,false,2000,0),/Missing/);
});
test('item-backed awards fill a shortfall and optional credit pays only the remainder',async()=>{
  const {actor,gm,flags,armor}=world();game.user=gm;
  await awardCredit(actor,1300,'Foraging');
  await awardCredit(actor,600,'Found materials','Steel Billet');
  assert.equal(flags.craftProjects.credit,0);
  const bill=purchasePlan(actor,flags.craftProjects,armor,2000,2000,300);
  assert.equal(bill.coins,700);
  assert.equal(bill.plan.rows.find(r=>r.item.name===GENERIC).take,700);
  await payCard(actor,armor,1,false,2000,300,bill.plan.key);
  assert.equal(balanceOf(actor),600);assert.equal(actor.cash,2300);
});
test('failed creation restores physical stock, partial change and coins',async()=>{
  const {actor,armor}=world();
  await grantStock(actor,await sources([{name:'Steel Billet',cp:900},{name:'Tanned Leather',cp:150},{name:'Felt Padding',cp:100}]));
  const make=actor.createEmbeddedDocuments;
  actor.createEmbeddedDocuments=async(t,r)=>r[0].type==='armor'?[]:make(t,r);
  await assert.rejects(payCard(actor,armor,1,false,2000,0),/creation failed/);
  assert.equal(balanceOf(actor),1150);assert.equal(actor.cash,3000);
});
test('approval gates destruction and repeated approval cannot salvage twice',async()=>{
  const {actor,armor,gm,player,settings}=world();
  actor.items.set(armor.id,armor);settings.salvageApproval=true;
  const req={actor:actor.uuid,quote:salvagePreview(actor,armor.id,1)};
  await assert.rejects(salvage(actor,armor.id,1),/approval/);
  const state={salvageRequest:req},msg={author:player,getFlag:(_,k)=>state[k],setFlag:(_,k,v)=>state[k]=v};
  game.user=gm;
  await reviewRequest(msg,true);await reviewRequest(msg,true);
  assert.equal(state.reviewed,'Completed');assert.equal(balanceOf(actor),1550);
});
test('advanced project requires matching stock even when credit is disabled',async()=>{
  const {actor,flags,settings,gm}=world();game.user=gm;settings.craftSalvage=false;
  flags.craftProjects.projects=[{id:'p',phase:'payment',retail:2000,rank:1,days:0,loss:0,quantity:1,source:data,complexity:-1}];
  await assert.rejects(completeProject(actor,'p'),/Missing/);
  await grantStock(actor,await sources([{name:GENERIC,cp:1000}]));
  await completeProject(actor,'p');assert.equal(actor.cash,2500);assert.equal(balanceOf(actor),0);
});
test('Kris source retains artwork, funds its recipe and returns the exact excess',async()=>{
  const {actor,settings,doc,armor,flags}=world();settings.krisTradeGoods=true;
  game.modules.set('kctg-2e',{active:true});
  const id='1234567890123456',img='modules/kctg-2e/images/ore-metals/Steel.webp';
  const steel=doc({_id:id,img,name:'Steel',type:'treasure',system:{quantity:1,price:{value:{gp:1}}}});
  steel.uuid='Compendium.kctg-2e.kctg-2e.Item.'+id;
  game.packs.set('kctg-2e.kctg-2e',{getIndex:()=>[steel],getDocument:()=>steel});
  await grantStock(actor,await sources([{name:'Steel Billet',cp:825},{name:GENERIC,cp:200}],true));
  assert.ok(Array.from(actor.items.values()).some(i=>i.img===img));
  assert.equal(balanceOf(actor),1025);
  const {plan}=purchasePlan(actor,flags.craftProjects,armor,2000,1000);
  assert.ok(plan.rows.some(r=>r.item.name==='Steel'));
  await payCard(actor,armor,1,true,1000,0);
  assert.equal(balanceOf(actor),25);
});
test('confirmed material payments skip an unchanged stored balance with either recipe setting',async()=>{
  for(const requireMaterials of [true,false]){
    const {actor,armor,settings}=world();
    settings.requireMaterials=requireMaterials;
    await grantStock(actor,await sources([{name:GENERIC,cp:1000}]));
    let writes=0;
    actor.setFlag=async()=>{writes++;return undefined;};
    await payCard(actor,armor,1,true,1000,requireMaterials?0:1000);
    assert.equal(writes,0);
    assert.equal(actor.cash,3000);
    assert.equal(balanceOf(actor),0);
    assert.equal([...actor.items.values()].filter(i=>i.type==='armor').length,1);
  }
});
test('stored credit must actually change before charging coins, regardless of the update return value',async()=>{
  const {actor,armor,settings,flags}=world();
  settings.requireMaterials=false;
  flags.craftProjects.credit=500;
  actor.setFlag=async()=>true;
  await assert.rejects(payCard(actor,armor,1,true,1000,500),/could not be saved/);
  assert.equal(actor.cash,3000);
  assert.equal(actor.items.size,0);
  actor.setFlag=async(_,key,value)=>{flags[key]=structuredClone(value);};
  await payCard(actor,armor,1,true,1000,500);
  assert.equal(actor.cash,2500);
  assert.equal(flags.craftProjects.credit,0);
  assert.equal(actor.items.size,1);
});
test('optional payment prefers matching stacks inside a backpack over generic and unrelated goods',async()=>{
  const {actor,armor,flags,settings}=world();
  settings.requireMaterials=false;
  const [bag]=await actor.createEmbeddedDocuments('Item',[{name:'Pack',type:'backpack',system:{quantity:1}}]);
  const supplies=await sources([{name:'Steel Billet',cp:800},{name:'Tanned Leather',cp:150},{name:'Felt Padding',cp:100},{name:GENERIC,cp:1000},{name:'Dry Tinder',cp:300}]);
  for(const row of supplies.slice(0,3))row.system.containerId=bag.id;
  await grantStock(actor,supplies);
  const bill=purchasePlan(actor,flags.craftProjects,armor,2000,2000,1000);
  assert.deepEqual(bill.plan.rows.map(r=>r.item.name),['Steel Billet','Tanned Leather','Felt Padding']);
  assert.ok(bill.plan.rows.every(r=>r.item.system.containerId===bag.id));
  await payCard(actor,armor,1,false,2000,1000,bill.plan.key);
  assert.equal(actor.cash,2000);
  assert.equal(balanceOf(actor),1350);
  const change=[...actor.items.values()].filter(i=>i.type==='treasure'&&i.system.containerId===bag.id);
  assert.equal(change.length,1);
  assert.equal(change[0].getFlag(mod,'materialCP'),50);
});
test('optional payment leaves unrelated inventory untouched and charges coins for missing ingredients',async()=>{
  const {actor,settings,flags,armor}=world();
  settings.requireMaterials=false;
  await grantStock(actor,await sources([{name:'Steel Billet',cp:800},{name:'Glass Blank',cp:200}]));
  const bill=purchasePlan(actor,flags.craftProjects,armor,2000,2000,1000);
  assert.equal(bill.credit,800);assert.equal(bill.coins,1200);
  await payCard(actor,armor,1,false,2000,1000,bill.plan.key);
  assert.equal(actor.cash,1800);assert.equal(balanceOf(actor),200);
});
test('gold-only project ignores required ingredients and leaves existing balances untouched',async()=>{
  const {actor,flags,gm}=world();game.user=gm;
  flags.craftProjects.credit=50;
  flags.craftProjects.projects=[{id:'p',phase:'payment',retail:2000,rank:1,days:0,loss:0,quantity:1,source:data,complexity:-1}];
  await completeProject(actor,'p',{coinsOnly:true});
  assert.equal(actor.cash,1500);assert.equal(balanceOf(actor),50);
});
test('untrained characters cannot start salvage or finish a pending request',async()=>{
  const {actor,armor,player,gm}=world();actor.items.set(armor.id,armor);
  const quote=salvagePreview(actor,armor.id,1);
  actor.skills.crafting.rank=0;
  assert.throws(()=>salvagePreview(actor,armor.id,1),/Trained/);
  await assert.rejects(salvage(actor,armor.id,1,quote),/Trained/);
  game.user=gm;
  await assert.rejects(reviewRequest({author:player,getFlag:(_,k)=>k==='salvageRequest'?{actor:actor.uuid,quote}:null},true),/Trained/);
  assert.ok(actor.items.has(armor.id));
});
test('strict Craft cards verify half and full coin payments alongside both material options',async()=>{
  const {actor,settings,armor}=world();
  globalThis.fromUuid=async()=>({...armor,isOfType:()=>true});
  settings.craftSalvage=false;
  const hooks={};
  globalThis.Hooks={on:(key,fn)=>{hooks[key]=fn;}};
  globalThis.document={createElement:()=>({})};
  registerCreditHooks();
  let paid=0;
  const buttons=[true,false].map(half=>({classList:{contains:()=>half},textContent:half?'10 gp':'20 gp',
    addEventListener(_,fn){this.click=fn;},after(button){this.material=button;}}));
  const card={dataset:{itemUuid:'armor'},querySelector:()=>null,querySelectorAll:()=>buttons};
  hooks.renderChatMessageHTML({actor,flags:{pf2e:{context:{options:['action:craft'],outcome:'success'}}}},{querySelectorAll:()=>[card]});
  for(const button of buttons){
    assert.match(button.textContent,/Pay with coins/);
    assert.match(button.material.textContent,/Use materials/);
    await button.click({preventDefault(){},stopImmediatePropagation(){paid++;}});
  }
  assert.equal(paid,2);
  assert.equal(actor.cash,0);
  assert.equal(actor.items.size,2);
});
test('native loss uses credit and coins once without producing an item',async()=>{
  const {actor,armor,flags}=world();
  await grantStock(actor,await sources([{name:GENERIC,cp:60}]));
  let render,buttons;
  globalThis.Hooks={on:(key,fn)=>{if(key==='renderChatMessageHTML')render=fn;}};
  globalThis.document={createElement:()=>({})};
  globalThis.fromUuid=async()=>({...armor,isOfType:()=>true});
  registerCreditHooks();
  const native={replaceWith:(...b)=>buttons=b};
  const card={dataset:{itemUuid:'plate',craftingQuantity:'2'},querySelector:()=>native};
  render({id:'loss',actor,flags:{pf2e:{context:{options:['action:craft'],outcome:'criticalFailure'}}}},{querySelectorAll:()=>[card]});
  const event={preventDefault(){},stopPropagation(){}};
  await buttons[1].onclick(event);
  await buttons[0].onclick(event);
  assert.equal(actor.cash,2860);
  assert.equal(balanceOf(actor),0);
  assert.equal(actor.items.size,0);
  assert.deepEqual(flags.craftProjects.paidLosses,['loss']);
});
test('declining project losses preserves credit, settling prevents a second charge at cancellation',async()=>{
  const {actor,flags,gm}=world();
  game.user=gm;
  flags.craftProjects.credit=100;
  flags.craftProjects.projects=[{id:'p',phase:'fabrication',loss:50,source:data}];
  const settle=()=>reviewLoss(actor,data,50,{projectId:'p'});
  foundry.applications.api.DialogV2.confirm=async()=>false;
  assert.equal(await settle(),false);
  assert.equal(balanceOf(actor),100);
  foundry.applications.api.DialogV2.confirm=async()=>true;
  await settle();
  await cancelProject(actor,'p');
  assert.equal(balanceOf(actor),50);
  assert.equal(actor.cash,3000);
});
test('material efficiency reduces actual recipe debit once on native and advanced payments',async()=>{
  const {actor,settings,armor,flags,gm}=world();
  Object.assign(settings,{workshopMaterials:true,workshopRanks:true,craftWorkshops:true,activeWorkshopChecks:true});
  const room={tier:2,layout:['armor','forge'],grades:{armor:4,forge:2}};
  await grantStock(actor,await sources([{name:GENERIC,cp:1600}]));
  await payCard(actor,armor,1,true,800,0,undefined,room);
  assert.equal(balanceOf(actor),800);
  game.user=gm;
  flags.craftProjects.projects=[{id:'p',phase:'payment',retail:2000,rank:1,days:0,loss:0,quantity:1,source:data,complexity:-1,upgrades:{efficiency:20}}];
  await completeProject(actor,'p');
  assert.equal(actor.cash,2600);
  assert.equal(balanceOf(actor),0);
});

function study(outcome,qty=1){
  const w=world(),{actor,flags,gm,settings,doc}=w;
  game.user=gm;
  Object.assign(settings,{craftResearch:true,craftReverseEngineering:true,salvageEnabled:false});
  const uuid='Compendium.pf2e.equipment-srd.Item.abcdefghijklmnop';
  const item=doc({...data,system:{...data.system,quantity:qty}});
  item.sourceId=uuid;
  actor.items.set(item.id,item);
  globalThis.fromUuid=async id=>id===uuid?{uuid,type:'armor',name:data.name}:null;
  actor.system={crafting:{formulas:[{uuid:'Item.old',batchSize:3}]}};
  actor.update=async changes=>{
    if(changes['system.crafting.formulas'])actor.system.crafting.formulas=changes['system.crafting.formulas'];
    if(changes['flags.'+mod+'.craftProjects'])flags.craftProjects=changes['flags.'+mod+'.craftProjects'];
    return actor;
  };
  actor.skills.crafting.roll=()=>outcome===null?null:{degreeOfSuccess:outcome};
  return {...w,item,uuid,run:()=>learnFormula(actor,item.id)};
}
for(const degree of [0,1,2,3])test('Reverse Engineering degree '+degree+' updates inventory and native formulas',async()=>{
  const {actor,flags,item,uuid,run}=study(degree);
  assert.equal(await run(),degree);
  assert.equal(actor.items.has(item.id),degree===3);
  assert.deepEqual(actor.system.crafting.formulas,[{uuid:'Item.old',batchSize:3},...(degree?[{uuid}]:[])]);
  assert.deepEqual(flags.craftProjects.designs,degree?[uuid]:[]);
  assert.equal(balanceOf(actor),[1000,0,2000,0][degree]);
  const names=new Set([...actor.items.values()].map(i=>i.getFlag(mod,'materialName')));
  if(degree===0)assert.deepEqual([...names],[GENERIC]);
  if(degree===2)assert.ok(names.has('Steel Billet')&&names.has('Tanned Leather'));
  assert.equal(actor.cash,3000);
});
test('study cancels safely, consumes one unit per roll and preserves existing formulas',async()=>{
  const {actor,item,uuid,run}=study(null,3);
  assert.equal(await run(),null);
  assert.equal(item.quantity,3);
  actor.skills.crafting.roll=()=>({degreeOfSuccess:1});
  await run();await run();
  assert.equal(item.quantity,1);
  assert.equal(actor.system.crafting.formulas.filter(f=>f.uuid===uuid).length,1);
});
test('cancelled formula update restores studied item and removes returned materials',async()=>{
  const {actor,item,run}=study(2);
  actor.update=()=>false;
  await assert.rejects(run(),/save cancelled/);
  assert.ok(actor.items.has(item.id));
  assert.equal(balanceOf(actor),0);
});
test('a custom item retains a durable world formula after destruction',async()=>{
  const {item,actor,run}=study(1);
  delete item.sourceId;
  globalThis.Item={create:async d=>({...d,uuid:'Item.template'})};
  await run();
  assert.equal(actor.items.has(item.id),false);
  assert.equal(actor.system.crafting.formulas.at(-1).uuid,'Item.template');
});

import {pay} from '../scripts/coin-payment.mjs';
test('physical coins from multiple stacks are debited and platinum change returned exactly',async()=>{
  const {actor}=world();
  const rates={gp:100,sp:10,pp:1000,cp:1};
  function add(unit,quantity){
    const id=String(actor.items.size)+unit;
    actor.items.set(id,{id,unit,quantity,isCurrency:true,system:{containerId:'bag'},
      update(d){this.quantity=d['system.quantity'];},delete(){actor.items.delete(id);}});
  }
  actor.itemTypes={get treasure(){return [...actor.items.values()];}};
  actor.inventory={get currency(){return {copperValue:actor.itemTypes.treasure.reduce((n,i)=>n+rates[i.unit]*i.quantity,0)};},
    addCurrency:c=>{for(const key in c)if(c[key])add(key,c[key]);}};
  add('sp',3);add('gp',2);add('pp',2);
  await pay(actor,245);
  assert.equal(actor.inventory.currency.copperValue,1985);
  assert.equal(actor.items.get('2pp').quantity,1);
  await assert.rejects(pay(actor,1986),/Insufficient/);
  assert.equal(actor.inventory.currency.copperValue,1985);
});
test('an unchanged balance blocks the product and restores stored credit even on reported success',async()=>{
  const {actor,armor,settings,flags}=world();
  settings.requireMaterials=false;
  flags.craftProjects.credit=400;
  actor.inventory.removeCurrency=async()=>true;
  await assert.rejects(payCard(actor,armor,1,true,1000,400),/balance did not decrease/);
  assert.equal(actor.items.size,0);
  assert.equal(flags.craftProjects.credit,400);
  assert.equal(actor.cash,3000);
});
test('cancelled physical coin updates stop crafting without awarding a refund for an unpaid amount',async()=>{
  const {actor,armor}=world();
  const stack={id:'coin',unit:'gp',quantity:30,isCurrency:true,update:async()=>false};
  actor.itemTypes={treasure:[stack]};
  actor.items.set(stack.id,stack);
  await assert.rejects(payCard(actor,armor,1,true,1000,0,null,null,true),/cancelled/);
  assert.equal(actor.items.size,1);
  assert.equal(actor.cash,3000);
});

function standalone(){
  const w=study(2);
  game.user=w.player;
  Object.assign(w.settings,{advancedCrafting:false,craftResearch:false,salvageEnabled:false,craftSalvage:false,requireMaterials:false});
  delete w.flags.craftProjects;
  const resolve=globalThis.fromUuid;
  globalThis.fromUuid=id=>id===w.actor.uuid?w.actor:resolve(id);
  return w;
}
test('standalone player study learns a native formula without any project, salvage or credit settings',async()=>{
  const {actor,run,flags,uuid,item}=standalone();
  game.users=[game.user];
  ChatMessage.create=async data=>{assert.equal(data.flags?.[mod]?.reverseRequest,undefined);};
  assert.equal(await run(),2);
  assert.equal(actor.items.has(item.id),false);
  assert.equal(actor.system.crafting.formulas.at(-1).uuid,uuid);
  assert.equal(flags.craftProjects,undefined);
  assert.equal(balanceOf(actor),2000);
});
test('standalone reverse engineering enforces setting, identification, ownership and training',async()=>{
  const {actor,item,settings,run}=standalone();
  settings.craftReverseEngineering=false;
  await assert.rejects(run(),/Enable Reverse/);
  settings.craftReverseEngineering=true;
  actor.isOwner=false;
  await assert.rejects(run(),/own/);
  actor.isOwner=true;
  item.isIdentified=false;
  await assert.rejects(run(),/identified/);
  item.isIdentified=true;
  actor.skills.crafting.rank=0;
  await assert.rejects(run(),/Trained/);
  assert.ok(actor.items.has(item.id));
});
async function studyRequest(){
  const w=standalone();
  delete w.item.sourceId;
  let flags;
  ChatMessage.create=async data=>{if(data.flags)flags=data.flags[mod];};
  await w.run();
  assert.ok(w.actor.items.has(w.item.id));
  assert.ok(flags.reverseRequest);
  game.user=w.gm;
  globalThis.Item={create:async data=>({...data,uuid:'Item.custom'})};
  const msg={author:w.player,getFlag:(_,k)=>flags[k],setFlag:(_,k,v)=>flags[k]=v};
  return {...w,msg};
}
test('GM approves one request only and rechecks stale inventory and ownership',async()=>{
  const {actor,item,msg}=await studyRequest();
  actor.testUserPermission=()=>false;
  await assert.rejects(reviewStudy(msg,true),/permission/);
  actor.testUserPermission=()=>true;
  item.quantity=2;
  await assert.rejects(reviewStudy(msg,true),/changed/);
  item.quantity=1;
  assert.equal(await reviewStudy(msg,true),2);
  assert.equal(await reviewStudy(msg,true),undefined);
  assert.equal(balanceOf(actor),2000);
});
test('custom template requires GM assistance when the owner lacks world Item creation',async()=>{
  const {actor,item,msg}=await studyRequest();
  await reviewStudy(msg,false);
  assert.equal(msg.getFlag(mod,'reviewed'),'Declined');
  assert.ok(actor.items.has(item.id));
});
test('standalone Crafting tab and right-click work with Salvage disabled',async()=>{
  const {actor,item}=standalone();
  const hooks={},children=[];
  globalThis.Hooks={on:(k,f)=>{hooks[k]=f;}};
  globalThis.HTMLElement=class{};
  globalThis.document={createElement:()=>({dataset:{},append:b=>children.push(b)})};
  const root=new HTMLElement();
  const pane={querySelector:()=>null,prepend:()=>{}};
  root.querySelector=q=>q.startsWith('.crafting-pane')?pane:null;
  let wrapper,selected;
  const rendered=[];
  game.modules.set('lib-wrapper',{active:true});
  globalThis.libWrapper={register:(_,path,fn)=>{wrapper=fn;}};
  foundry.applications.ux={ContextMenu:class{
    constructor(root,selector,entries){this.menuItems=entries;}
    async render(){rendered.push(this.menuItems.map(i=>i.label));}
  }};
  root.addEventListener=(key,fn,capture)=>{root[capture===true?'capture':'bubble']=fn;};
  registerSalvageHooks({learnFormula:(a,id)=>{selected=id;},reviewStudy});
  hooks.renderCharacterSheetPF2e({actor},root);
  assert.deepEqual(children.map(b=>b.textContent),['Reverse engineer']);
  const row={isConnected:true,dataset:{itemId:item.id},closest:q=>q.startsWith('ul')?row:null};
  const event=()=>({target:row,preventDefault(){this.defaultPrevented=true;}});
  const e=event();
  root.capture(e);
  assert.ok(!e.defaultPrevented);
  let actions=[];
  foundry.applications.api.DialogV2.wait=async opts=>{
    actions=opts.buttons.map(b=>b.action);
    return {action:'study'};
  };
  const native={menuItems:[{label:'Edit'},{label:'Delete'}]};
  wrapper.call(native,()=>{},row);
  root.bubble(e);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(rendered,[]);
  assert.deepEqual(native.menuItems.map(i=>i.label),['Edit','Delete','Crafting…']);
  assert.deepEqual(actions,[]);
  await native.menuItems[2].onClick();
  assert.deepEqual(actions,['close','view','study']);
  assert.equal(selected,item.id);
  wrapper.call(native,()=>{},row);
  assert.equal(native.menuItems.length,2);
  const claimed=event();
  root.capture(claimed);claimed.preventDefault();root.bubble(claimed);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(rendered,[['Open item','Crafting…']]);
  // A sheet listener stops propagation before the window listener runs.
  const stopped=event();
  stopped.preventDefault();root.capture(stopped);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(rendered.length,2);
  let visible=[];
  root.ownerDocument={querySelectorAll:()=>visible};
  root.capture(event());
  visible=[{getClientRects:()=>[{}],childElementCount:2}];
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(rendered.length,2);
  visible=[];
  const next=event();
  root.capture(next);root.bubble(next);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(rendered.length,3);
  assert.ok(next.defaultPrevented);
  const backup=[];
  root.ownerDocument={
    querySelectorAll:()=>[],addEventListener(){},documentElement:{clientWidth:800,clientHeight:600},
    body:{append:menu=>backup.push(menu)},
    createElement:()=>({style:{},children:[],setAttribute(){},append(b){this.children.push(b);},focus(){},
      get firstElementChild(){return this.children[0];}})
  };
  root.capture(event());
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(backup[0].children.map(b=>b.textContent),['Open item','Crafting…']);
  delete globalThis.libWrapper;
});

test('repeat salvage reuses whole units in containers and rolls back on cancelled history',async()=>{
  const {actor,armor}=world();
  await grantStock(actor,await sources([{name:'Tanned Leather',cp:75,containerId:'bag'}]));
  const [leather,partial]=actor.items.values();
  const run=()=>{actor.items.set(armor.id,armor);return salvage(actor,armor.id,1);};
  await run();
  assert.equal(leather.quantity,6);
  assert.equal(leather.system.containerId,'bag');
  assert.equal(partial.quantity,1);
  await run();
  assert.deepEqual([...actor.items.values()].map(i=>i.quantity),[11,1,24,2]);
  actor.setFlag=async()=>false;
  await assert.rejects(run(),/record cancelled/);
  assert.equal(actor.items.some(i=>i.type==='armor'),true);
  assert.deepEqual([...actor.items.values()].filter(i=>i.type==='treasure').map(i=>i.quantity),[11,1,24,2]);
});

test('Kris salvage reuses the same trade good across rolls',async()=>{
  const {actor,settings,doc,armor}=world();settings.krisTradeGoods=true;
  game.modules.set('kctg-2e',{active:true});
  const id='1234567890123456',img='modules/kctg-2e/images/ore-metals/Steel.webp';
  const steel=doc({_id:id,img,name:'Steel',type:'treasure',system:{quantity:1,price:{value:{gp:1}}}});
  steel.uuid='Compendium.kctg-2e.kctg-2e.Item.'+id;
  game.packs.set('kctg-2e.kctg-2e',{getIndex:()=>[steel],getDocument:()=>steel});
  for(let n=1;n<=2;n++){
    actor.items.set(armor.id,armor);
    await salvage(actor,armor.id,1);
    const stacks=[...actor.items.values()].filter(i=>i.name==='Steel');
    assert.equal(stacks.length,1);
    assert.equal(stacks[0].quantity,n*12);
  }
});

import {attach,installed,planAttachment,componentItems,repairRunes,oldRune} from '../scripts/attachments.mjs';
const runeData={runeTypes:{potency:{1:{}},striking:{1:{}},property:[{slug:'flaming',name:'Flaming'}]},
  propertyRuneSlots:[{}],preciousMaterials:{materials:[{value:'{"type":"silver","grade":"high"}'}]}};
test('salvage preserves actual components even on critical failure, excludes inflated price and transient runes',async()=>{
  const {actor,doc}=world();
  const item=doc({type:'weapon',name:'Sword',system:{quantity:2,price:{value:{gp:2}},
    runes:{potency:1,striking:1,property:['flaming']},material:{type:'silver',grade:'high'}}});
  item._source=item.toObject();
  item.price={value:{gp:3000}};
  item.system.runes.property.push('frost');
  actor.items.set(item.id,item);
  actor.skills.crafting.roll=()=>({degreeOfSuccess:0});
  assert.deepEqual(salvagePreview(actor,item.id,1).values,[0,100,150,200]);
  for(let i=1;i<=2;i++){
    assert.equal(await salvage(actor,item.id,1),0);
    const goods=[...actor.items.values()].filter(i=>i.type==='equipment');
    assert.equal(goods.length,4);
    assert.deepEqual(goods.slice(0,3).map(i=>i.name),['Weapon Potency (+1)','Striking','Flaming']);
    assert.equal(goods[1].img,'striking.webp');
    assert.equal(goods[1].system.price.value.gp,65);
    assert.equal(goods[1]._stats.compendiumSource,'Compendium.pf2e.equipment-srd.Item.DxCuJKynlnMQZHgp');
    assert.ok(goods.every(g=>g.quantity===i));
    assert.ok(goods.some(g=>g.name==='Silver Ingot (High Grade)'));
    assert.equal(balanceOf(actor),0);
  }
});
test('attach recovered components, preserve occupied slots, undo rejected payment',async()=>{
  const {actor,doc}=world();
  const h=doc({type:'weapon',name:'Axe',system:{quantity:1,runes:{potency:0,striking:0,property:[]},material:{type:null,grade:null}}});
  h.actor=actor;h.isOwner=true;actor.items.set(h.id,h);
  h.update=changes=>{
    for(const [path,v] of Object.entries(changes)){
      const keys=path.split('.'),last=keys.pop();
      keys.reduce((o,k)=>o[k],h)[last]=v;
    }
  };
  const sheet={getData:()=>runeData};
  const [potency,prop,ingot]=await actor.createEmbeddedDocuments('Item',await componentItems([
    {kind:'potency',host:'weapon',value:1},{kind:'property',host:'weapon',value:'flaming'},
    {kind:'ingot',value:'silver',grade:'high'}],2));
  assert.equal(planAttachment(h,prop,{...runeData,propertyRuneSlots:[]}),null);
  const update=potency.update;potency.update=()=>false;
  await assert.rejects(attach(h,potency.id,sheet),/cancelled/);
  assert.equal(h.system.runes.potency,0);
  potency.update=update;
  for(const i of [potency,prop,ingot]){
    await attach(h,i.id,sheet);
    assert.equal(i.quantity,1);
    assert.equal(planAttachment(h,i,runeData),null);
  }
  assert.equal(h.system.material.grade,'high');
  assert.deepEqual(h.system.runes.property,['flaming']);
  assert.equal(installed(h).length,3);
});
test('native etched runes, ingots and integrated shield weapon',()=>{
  const {doc}=world();
  const h=doc({type:'weapon',system:{quantity:1,runes:{potency:0,property:[]}}});
  const rune=doc({type:'equipment',name:'Flaming',system:{usage:{value:'etched-onto-a-weapon'},quantity:1}});
  assert.deepEqual(planAttachment(h,rune,runeData).after,['flaming']);
  rune.name='Weapon Potency (+1)';
  assert.equal(planAttachment(h,rune,runeData).after,1);
  rune.name='Silver Ingot (High Grade)';
  assert.equal(planAttachment(h,rune,runeData).after.grade,'high');
  const shield={type:'shield',system:{runes:{reinforcing:2},traits:{integrated:{runes:{potency:1,property:['flaming']}}}}};
  assert.deepEqual(installed(shield).map(p=>p.kind),['reinforcing','potency','property']);
});

test('missing rune cancels before the check or inventory changes, ranked properties use the correct entry',async()=>{
  const {actor,doc}=world();
  const [greater]=await componentItems([{kind:'property',value:'greaterFlaming',host:'weapon'}],1);
  assert.equal(greater.name,'Flaming (Greater)');
  const sword=doc({type:'weapon',name:'Sword',system:{quantity:1,price:{value:{gp:1}},runes:{property:['customRune']}}});
  actor.items.set(sword.id,sword);
  actor.skills.crafting.roll=()=>assert.fail('rolled without resolving rune');
  await assert.rejects(salvage(actor,sword.id,1),/No unique/);
  assert.equal(actor.items.get(sword.id),sword);
});
test('repair preserves container and quantity and runs only once',async()=>{
  const {actor,doc}=world();
  const legacy=doc({type:'equipment',name:'Striking Rune (Weapon)',system:{quantity:3,containerId:'bag',usage:{value:'held-in-one-hand'}},
    flags:{[mod]:{attachment:{kind:'striking',value:1,host:'weapon'}}}});
  actor.items.set(legacy.id,legacy);
  actor.updateEmbeddedDocuments=(_,updates)=>{
    for(const u of updates)actor.items.set(u._id,doc({...u,system:{...legacy.system,...u.system}}));
  };
  assert.ok(oldRune(legacy));
  assert.equal(await repairRunes(actor),1);
  const fixed=actor.items.get(legacy.id);
  assert.equal(fixed.name,'Striking');
  assert.equal(fixed.quantity,3);
  assert.equal(fixed.system.containerId,'bag');
  assert.equal(await repairRunes(actor),0);
});
