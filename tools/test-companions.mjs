import test from 'node:test';
import assert from 'node:assert/strict';
import {activeCompanionItem,companionModifierOptions,adjustCompanionRules,bardingSlotCount,bypassCompanionRestriction,bardingPropertyRules,hasCompanionTrait,registerCompanionTraits,syncNativeCompanionChange} from '../scripts/companions.mjs';

const tagged=(type='weapon')=>({type,isEquipped:true,isInvested:true,system:{traits:{value:['companion'],otherTags:[]},runes:{potency:2}}});
const rule=()=>({key:'AdjustModifier',predicate:['bonus:type:item'],selectors:['attack','damage','skill-check','saving-throw'],suppress:true});
const cap=()=>({key:'AdjustModifier',predicate:['bonus:type:item'],selectors:['ac'],mode:'downgrade',value:3});
const actorClass=(actor,slug='animal-companion')=>({type:'class',slug,actor});
const mark='pf2e-gestalt:companion-source';
const source='pf2e-gestalt:modifier-source';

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
test('companion restrictions inspect live armor at modifier evaluation time',()=>{
  const armor={...tagged('armor'),slug:'heavy-barding',system:{category:'heavy-barding',traits:{value:[]}}};
  const actor={wornArmor:null,synthetics:{modifierAdjustments:{}}};
  const r={...rule(),beforePrepareData(){const adjustment={test:()=>true};for(const key of this.selectors)actor.synthetics.modifierAdjustments[key]=[adjustment];}};
  const c={...cap(),beforePrepareData(){actor.synthetics.modifierAdjustments.ac=[{test:()=>true}];}};
  adjustCompanionRules(actorClass(actor),[r,c],()=>({companion:false,barding:true}));
  r.beforePrepareData();c.beforePrepareData();
  const save=actor.synthetics.modifierAdjustments['saving-throw'][0],ac=actor.synthetics.modifierAdjustments.ac[0];
  assert.equal(save.test(['bonus:slug:resilient']),true);
  actor.wornArmor=armor;
  assert.equal(save.test(['bonus:slug:resilient']),false);
  assert.equal(ac.test(['bonus:slug:heavy-barding']),false);
  assert.equal(save.test([source,'bonus:slug:resilient']),true);
  assert.equal(save.test(['bonus:slug:other']),true);
  armor.isInvested=false;assert.equal(save.test(['bonus:slug:resilient']),true);
});
test('handwrap potency and source exceptions remain narrow',()=>{
  const wraps={...tagged(),category:'unarmed'};
  wraps.system.traits.otherTags=['handwraps-of-mighty-blows'];
  const actor={itemTypes:{weapon:[wraps]}},enabled={companion:true,barding:false};
  const check=options=>bypassCompanionRestriction(actor,options,['attack'],false,enabled);
  assert.equal(check([source,mark]),true);
  assert.equal(check(['bonus:slug:weapon-potency','item:category:unarmed','bonus:value:2']),true);
  assert.equal(check(['bonus:slug:weapon-potency','item:category:unarmed','bonus:value:3']),false);
  assert.equal(check([source,'bonus:slug:weapon-potency','item:category:unarmed','bonus:value:2']),false);
  assert.equal(check(['bonus:slug:unrelated','item:trait:companion']),false);
  assert.equal(hasCompanionTrait({flags:{'pf2e-gestalt':{companion:true}}}),true);
});
test('barding property automation uses native item bonuses and resistance rules',()=>{
  const rules=bardingPropertyRules(['greaterShadow','slick','greaterFireResistant','fortification']);
  assert.equal(rules.length,3);
  assert.equal(rules[0].value,2);assert.equal(rules[0].type,'item');
  assert.deepEqual(rules[1].predicate,[{or:['action:escape','action:squeeze']}]);
  assert.deepEqual(rules[2],{key:'Resistance',type:'fire',value:10});
});
test('native slot count honors potency, orichalcum and ABP',()=>{
  assert.equal(bardingSlotCount(0,null),0);
  assert.equal(bardingSlotCount(2,null),2);
  assert.equal(bardingSlotCount(3,'orichalcum'),4);
  assert.equal(bardingSlotCount(4,'orichalcum'),4);
  assert.equal(bardingSlotCount(0,null,3),3);
});

test('registers Companion in both weapon validation dictionaries and preserves existing entries',()=>{
  globalThis.game={settings:{get:()=>true}};
  globalThis.CONFIG={PF2E:{weaponTraits:{agile:'Agile'},npcAttackTraits:{reach:'Reach'},equipmentTraits:{companion:'Existing'}}};
  registerCompanionTraits();
  assert.equal(globalThis.CONFIG.PF2E.weaponTraits.companion,'PF2E.TraitCompanion');
  assert.equal(globalThis.CONFIG.PF2E.npcAttackTraits.companion,'PF2E.TraitCompanion');
  assert.equal(globalThis.CONFIG.PF2E.weaponTraits.agile,'Agile');
  assert.equal(globalThis.CONFIG.PF2E.equipmentTraits.companion,'Existing');
  const proposed=['companion','agile'];
  const weapon=proposed.filter(t=>t in globalThis.CONFIG.PF2E.weaponTraits);
  // In PF2e NPC attack traits also contains all weapon traits.
  globalThis.CONFIG.PF2E.npcAttackTraits.agile='Agile';
  assert.deepEqual(weapon.filter(t=>t in globalThis.CONFIG.PF2E.npcAttackTraits),proposed);
});
test('native trait removal clears old checkbox fallback; unrelated updates do not',()=>{
  const item={type:'weapon',flags:{'pf2e-gestalt':{companion:true}}};
  assert.deepEqual(syncNativeCompanionChange(item,{'system.runes.potency':2},true),{'system.runes.potency':2});
  const change=syncNativeCompanionChange(item,{'system.traits.value':['agile']},true);
  assert.equal(change.flags['pf2e-gestalt'].companion,false);
  assert.deepEqual(change['system.traits.value'],['agile']);
  const disabled=syncNativeCompanionChange(item,{'system.traits.value':[]},false);
  assert.equal(disabled.flags,undefined);
});
