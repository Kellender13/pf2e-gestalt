import test from 'node:test';
import assert from 'node:assert/strict';
import {applyWorkshop,bonus} from '../scripts/active-workshop.mjs';
const room={key:'shop:1',label:'Forge',tier:2,layout:['forge','anvil','blades']};
const settings={workshopBoardsEnabled:true,activeWorkshopChecks:true,advancedCrafting:false,workshopBoards:{rooms:[room]}};
globalThis.game={user:{isGM:false},settings:{get:(_,key)=>settings[key]},pf2e:{Modifier:class{constructor(data){Object.assign(this,data);}}}};
globalThis.foundry={utils:{escapeHTML:x=>x}};
function roll(options=[],overrides={},key=room.key){
  const check={slug:'crafting',modifiers:[],push(m){this.modifiers.push(m);}};
  const actor={type:'character',isOwner:true,getFlag:()=>key};
  const context={type:'skill-check',actor,options:new Set(options),...overrides};
  applyWorkshop(check,context);
  applyWorkshop(check,context);
  return check.modifiers;
}
test('owner uses a selected board once without the ledger',()=>{
  const mods=roll();
  assert.equal(mods.length,1);
  assert.equal(mods[0].modifier,1);
  assert.equal(mods[0].type,'circumstance');
  assert.match(mods[0].label,/Forge/);
  assert.equal(roll([],{},null).length,0);
  assert.equal(roll([],{},'shop:missing').length,0);
});
test('native Craft respects station type and total cap',()=>{
  assert.equal(roll(['action:craft'],{item:{type:'weapon'}})[0].modifier,3);
  assert.equal(roll(['action:craft'],{item:{type:'armor'}})[0].modifier,2);
  assert.equal(roll(['action:craft'],{item:{type:'book'}})[0].modifier,1);
  assert.equal(bonus({...room,tier:5},{type:'weapon'}),3);
  assert.equal(bonus({...room,tier:1,layout:['forge']}),0);
});
test('no duplicate project, unrelated action, disabled or reroll bonus',()=>{
  for(const opts of [['action:craft','hbr:project'],['action:repair'],['action:salvage'],['action:earn-income']])assert.deepEqual(roll(opts),[]);
  assert.deepEqual(roll([],{isReroll:true}),[]);
  assert.deepEqual(roll([],{type:'attack-roll'}),[]);
  for(const key of ['activeWorkshopChecks','workshopBoardsEnabled']){
    settings[key]=false;assert.deepEqual(roll(),[]);settings[key]=true;
  }
});
