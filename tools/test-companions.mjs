import test from 'node:test';
import assert from 'node:assert/strict';
import {activeCompanionItem,companionModifierOptions,adjustCompanionRules,bardingSlotCount} from '../scripts/companions.mjs';

const tagged=(type='weapon')=>({type,isEquipped:true,isInvested:true,system:{traits:{value:['companion'],otherTags:[]},runes:{potency:2}}});
const rule=()=>({key:'AdjustModifier',predicate:['bonus:type:item'],selectors:['attack','damage','skill-check','saving-throw'],suppress:true});
const cap=()=>({key:'AdjustModifier',predicate:['bonus:type:item'],selectors:['ac'],mode:'downgrade',value:3});
const actorClass=(actor,slug='animal-companion')=>({type:'class',slug,actor});
const mark='pf2e-gestalt:companion-source';
const source='pf2e-gestalt:modifier-source';

function matches(p,opts) {
  if(typeof p==='string')return opts.includes(p);
  if(p.and)return p.and.every(x=>matches(x,opts));
  if(p.nor)return !p.nor.some(x=>matches(x,opts));
  if(p.not)return !matches(p.not,opts);
  throw Error('Unexpected predicate');
}
const applies=(r,options)=>r.predicate.every(p=>matches(p,['bonus:type:item',...options]));

test('companion item requires equipped and invested where applicable',()=>{
  const item=tagged();assert.equal(activeCompanionItem(item),true);
  item.isEquipped=false;assert.equal(activeCompanionItem(item),false);
  item.isEquipped=true;item.isInvested=false;assert.equal(activeCompanionItem(item),false);
  item.isInvested=null;assert.equal(activeCompanionItem(item),true);
  item.system.traits.value=[];assert.equal(activeCompanionItem(item),false);
});
test('source attribution is per modifier and preserves item type',()=>{
  const item=tagged(), ordinary={...item,system:{traits:{value:[]}}};
  const base=['bonus:type:item'];
  assert.deepEqual(companionModifierOptions({type:'item',rule:{item}},base),[...base,source,mark]);
  assert.deepEqual(companionModifierOptions({type:'item',rule:{item:ordinary}},base),[...base,source]);
  assert.deepEqual(companionModifierOptions({type:'status',rule:{item}},base),base);
  assert.deepEqual(companionModifierOptions({type:'item',source:'missing'},base,()=>null),[...base,source]);
  assert.deepEqual(companionModifierOptions({type:'item',rule:{item:{type:'effect',grantedBy:item}}},base),[...base,source,mark]);
});
test('only qualifying companion class restrictions bypass source-tagged bonuses',()=>{
  const r=rule(),other={...rule(),predicate:['bonus:type:status']};
  adjustCompanionRules(actorClass({}),[r,other]);
  assert.equal(applies(r,[source,mark]),false);
  assert.equal(applies(r,[source]),true);
  assert.equal(applies(r,[]),true);
  assert.equal(other.predicate.length,1);
  const ordinary=rule();adjustCompanionRules(actorClass({},'fighter'),[ordinary]);assert.equal(ordinary.predicate.length,1);
});
test('native handwrap potency and armor exceptions are narrow',()=>{
  const armor={...tagged('armor'),slug:'heavy-barding'}, wraps={...tagged(),category:'unarmed'};
  wraps.system.traits.otherTags=['handwraps-of-mighty-blows'];
  const r=rule(),c=cap();
  adjustCompanionRules(actorClass({wornArmor:armor,itemTypes:{weapon:[wraps]}}),[r,c]);
  assert.equal(applies(r,['bonus:slug:weapon-potency','item:category:unarmed','bonus:value:2']),false);
  assert.equal(applies(r,['bonus:slug:weapon-potency','item:category:unarmed','bonus:value:3']),true);
  assert.equal(applies(r,[source,'bonus:slug:weapon-potency','item:category:unarmed','bonus:value:2']),true);
  assert.equal(applies(r,['bonus:slug:resilient']),false);
  assert.equal(applies(c,['bonus:slug:heavy-barding']),false);
  assert.equal(applies(c,['bonus:slug:other-armor']),true);
  assert.equal(applies(c,[source,'bonus:slug:heavy-barding']),true);
  assert.equal(applies(r,['bonus:slug:unrelated','item:trait:companion']),true);
});
test('native slot count honors potency, orichalcum and ABP',()=>{
  assert.equal(bardingSlotCount(0,null),0);
  assert.equal(bardingSlotCount(2,null),2);
  assert.equal(bardingSlotCount(3,'orichalcum'),4);
  assert.equal(bardingSlotCount(4,'orichalcum'),4);
  assert.equal(bardingSlotCount(0,null,3),3);
});
