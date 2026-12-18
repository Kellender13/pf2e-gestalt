import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fits,innovation,choices,occupied,registerMods} from '../scripts/modifications.mjs';

const actor={type:'character',items:new Map(),flags:{system:{innovationId:'main'}},level:1,getRollOptions:()=>['class:inventor']};
const host={actor,id:'main',type:'weapon',isMelee:true,system:{traits:{value:[]}},getRollOptions:()=>['weapon-innovation:melee']};
const part={type:'equipment',actor,quantity:2,isOwner:true,system:{traits:{value:['adjustment']},usage:{value:'attached-to-melee-weapon'}}};
test('only one adjustment, from the owner, on the right equipment',()=>{
  assert.equal(fits(host,part),true);
  assert.equal(fits({...host,subitems:[part]},part),false);
  assert.equal(fits(host,{...part,actor:{}}),false);
  assert.equal(fits({...host,isMelee:false},part),false);
  assert.equal(fits(host,{...part,isOwner:false}),false);
});
test('armor latches add noisy during preparation and cannot stack with noisy armor',()=>{
  let prepare;
  globalThis.game={settings:{get:()=>true}};
  globalThis.Hooks={on:()=>{}};
  globalThis.libWrapper={register:(_,target,fn)=>{prepare=fn;}};
  registerMods();
  const armor={...host,type:'armor',system:{traits:{value:[]}},_source:{system:{subitems:[{system:{slug:'armor-latches'}}]}}};
  const latch={...part,slug:'armor-latches',system:{...part.system,usage:{value:'applied-to-armor'}}};
  assert.ok(fits(armor,latch));
  prepare.call(armor,()=>true);
  assert.deepEqual(armor.system.traits.value,['noisy']);
  assert.equal(fits(armor,latch),false);
  armor._source.system.subitems=[];
  prepare.call(armor,()=>{armor.system.traits.value=[];});
  assert.deepEqual(armor.system.traits.value,[]);
});
test('shield attachments use native compatibility and exclude augmented shields',()=>{
  const shield={...host,type:'shield',acceptsSubitem:()=>true};
  const boss={...part,type:'weapon',system:{traits:{value:['attached-to-shield']}}};
  assert.ok(fits(shield,boss));
  assert.equal(fits({...shield,subitems:[part]},boss),false);
  assert.equal(fits({...shield,acceptsSubitem:()=>false},boss),false);
});
test('linked innovation filters choices and respects existing grants',async()=>{
  const feat={type:'feat',slug:'weapon-innovation',system:{rules:[{key:'ChoiceSet',flag:'initialModification',choices:[
    {value:'Compendium.pf2e.classfeatures.Item.mod',predicate:['weapon-innovation:melee']}
  ]}]}};
  const mod={_id:'mod',name:'Entangling Form',system:{level:{value:1},slug:'entangling-form',traits:{otherTags:['weapon-innovation-modification']}}};
  actor.items.set('feat',feat);
  globalThis.game={pf2e:{Predicate:class{constructor(...args){this.args=args;}test(options){return this.args.every(x=>options.has(x));}}},
    packs:{get:()=>({getIndex:()=>[mod]})}};
  assert.ok(innovation(host));
  assert.equal(innovation({...host,id:'other'}),false);
  assert.deepEqual(await choices(host,'initial'),[mod]);
  assert.deepEqual(await choices({...host,getRollOptions:()=>[]},'initial'),[]);
  assert.deepEqual(await choices(host,'breakthrough'),[]);
  feat.flags={system:{itemGrants:{initialModification:{id:'granted'}}}};
  assert.ok(occupied(host,'initial'));
  assert.deepEqual(await choices(host,'initial'),[]);
});
