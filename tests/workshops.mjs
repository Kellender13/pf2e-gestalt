import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {effects,install,UPGRADES} from '../scripts/workshop-rules.mjs';
import {desiredTiles,workshopScene,facilities} from '../scripts/workshops.mjs';
import {startProject,workProject,checkProject} from '../scripts/advanced-crafting.mjs';
import {salvagePreview} from '../scripts/salvage.mjs';
const base={key:'shop:1',label:'River Forge',layout:[],tier:3};
const items={type:'weapon',name:'Sword',system:{}};
function sandbox(room){
  const toggles=new Set(['workshopBoardsEnabled','advancedCrafting','craftWorkshops','craftWorkshopCheck','craftWorkshopTime','craftFormulaSpeed','salvageEnabled']);
  globalThis.game={user:{isGM:true},modules:new Map(),settings:{get:(_,key)=>key==='workshopBoards'?{rooms:[room]}:key==='salvageRecipes'?{entries:[]}:toggles.has(key)},scenes:{contents:[]},
    pf2e:{Modifier:class{constructor(opts){Object.assign(this,opts);}}}};
  globalThis.foundry={applications:{api:{DialogV2:{confirm:async()=>true}}},utils:{randomID:()=> 'job',escapeHTML:String}};
  return toggles;
}
test('upgrades enforce tier, capacity, occupied lots and move without duplication',()=>{
  const board=install(base,0,'forge');
  assert.throws(()=>install(board,0,'anvil'));
  assert.throws(()=>install(board,6,'tools'));
  assert.throws(()=>install(board,1,'core'));
  assert.throws(()=>install(board,1,'unknown'));
  const moved=install(board,1,'forge');
  assert.equal(moved.layout[0],null);
  assert.equal(moved.layout[1],'forge');
  assert.equal(install(moved,1,null).layout.filter(Boolean).length,0);
  assert.equal(new Set(UPGRADES.map(u=>u.id)).size,16);
  for(const u of UPGRADES)assert(existsSync(u.img.replace('modules/pf2e-gestalt/','')));
});
test('edge adjacency, category restrictions, research and salvage',()=>{
  const board={...base,layout:['tools','forge','anvil','salvage','library',null]};
  assert.equal(effects(board,items).time,30);
  assert.equal(effects(board,items).check,1);
  assert.equal(effects(board,{type:'consumable'}).time,0);
  assert.equal(effects(board).salvage,2);
  assert.equal(effects({...base,layout:[null,null,'forge','anvil']},items).time,10);
  assert.equal(effects({...base,tier:4,layout:['library','core']}).rp,1);
  sandbox(board);
  const i={...items,getFlag:()=>null,level:1,quantity:1,price:{gp:1}};
  const actor={type:'character',level:1,isOwner:true,skills:{crafting:{rank:1}},items:{get:()=>i,some:()=>false}};
  assert.equal(salvagePreview(actor,'i',1,base.key).bonus,2);
  assert.equal(salvagePreview(actor,'i',1).bonus,0);
});
test('project approval snapshots the facility. Checks use a single capped circumstance modifier',async()=>{
  const board={...base,layout:['forge','anvil','blades']};
  sandbox(board);
  assert.equal(facilities().length,1);
  let state,mod;
  const actor={uuid:'Actor.test',type:'character',isOwner:true,level:1,getFlag:()=>state,setFlag:async(_,k,s)=>{state=structuredClone(s);},
    skills:{crafting:{rank:1,roll:async opts=>{mod=opts.modifiers;return {degreeOfSuccess:1};}}}};
  globalThis.fromUuid=async()=>({...items,level:1,price:{gp:10},toObject:()=>structuredClone(items)});
  const p=await startProject(actor,{uuid:'Item.sword',workshop:board.key,formula:true});
  assert.equal(p.hours,4.2);
  board.layout=[];
  await workProject(actor,p.id,5);
  await checkProject(actor,p.id);
  assert.equal(mod.length,1);assert.equal(mod[0].type,'circumstance');assert.equal(mod[0].modifier,3);
});
test('sync only touches managed tiles and keeps scenes isolated',async()=>{
  sandbox(base);
  let next=0;
  foundry.documents={Scene:{create:async data=>{
    const scene={...data,tiles:{contents:[{id:'decor',name:'GM rug'}]},levels:{contents:[{id:'level'}]},
      createEmbeddedDocuments:async(_,rows)=>scene.tiles.contents.push(...rows.map(r=>({...r,id:String(++next)}))),
      updateEmbeddedDocuments:async(_,rows)=>rows.forEach(r=>Object.assign(scene.tiles.contents.find(t=>t.id===r._id),r)),
      deleteEmbeddedDocuments:async(_,ids)=>{scene.tiles.contents=scene.tiles.contents.filter(t=>!ids.includes(t.id));}};
    game.scenes.contents.push(scene);return scene;
  }}};
  let room=install(base,0,'forge');
  const scene=await workshopScene(room,true);
  const tile=scene.tiles.contents.find(t=>t.name==='Smith’s Forge');
  const floor=scene.tiles.contents.find(t=>t.name==='Workshop floor');
  assert.deepEqual([floor.x,floor.y,floor.anchorX,floor.anchorY],[800,600,.5,.5]);
  Object.assign(floor,{x:0,y:0,anchorX:0,anchorY:0});
  await workshopScene(room,true);
  assert.deepEqual([floor.x,floor.y,floor.anchorX,floor.anchorY],[800,600,.5,.5]);
  const before=tile.x;
  room=install(room,1,'forge');
  await workshopScene(room,true);
  assert.notEqual(tile.x,before);
  assert.equal(game.scenes.contents.length,1);
  assert.equal(scene.tiles.contents.length,3);
  await workshopScene({...room,key:'shop:2'},true);
  await workshopScene(install(room,1,null));
  assert.equal(scene.tiles.contents.length,2);
  assert.equal(scene.tiles.contents[0].name,'GM rug');
  assert.equal(game.scenes.contents[1].tiles.contents.length,3);
  game.user.isGM=false;
  await assert.rejects(workshopScene(base,true),/GM/);
});

test('centered tile anchors respect scene padding and keep all stations on the floor',()=>{
  const scene={width:1800,height:1400,dimensions:{sceneX:100,sceneY:100,sceneWidth:1600,sceneHeight:1200}};
  const [floor,...parts]=desiredTiles({...base,layout:['forge','anvil']},scene);
  assert.deepEqual([floor.x,floor.y,floor.width,floor.height],[900,700,1600,1200]);
  assert.equal(parts.length,2);
  for(const t of parts){
    assert.deepEqual([t.anchorX,t.anchorY],[.5,.5]);
    assert.ok(t.x-t.width/2>=100&&t.x+t.width/2<=1700);
    assert.ok(t.y-t.height/2>=100&&t.y+t.height/2<=1300);
  }
});

import {stationEffects,materialPrice,stationSummary} from '../scripts/workshops.mjs';
import {qualityOptions} from '../scripts/advanced-crafting.mjs';
import {renderResult} from '../scripts/active-workshop.mjs';
test('station tiers, materials and quality switch independently and follow the parent',()=>{
  const board={...base,layout:['forge','anvil'],grades:{forge:4}};
  const toggles=sandbox(board);
  toggles.add('workshopMaterials');
  assert.equal(materialPrice(1000,stationEffects(board,items)),950);
  toggles.add('workshopRanks');
  const upgrades=stationEffects(board,items);
  assert.equal(upgrades.time,35);
  assert.equal(materialPrice(1000,upgrades),800);
  assert.match(stationSummary(upgrades),/Legendary Smith.*Tempered Anvil/);
  const size=qualityOptions({upgrades}).length;
  toggles.add('workshopQuality');
  toggles.delete('workshopMaterials');
  assert.equal(materialPrice(1000,upgrades),1000);
  assert.equal(qualityOptions({upgrades}).length,size+4);
  toggles.delete('workshopBoardsEnabled');
  assert.equal(qualityOptions({upgrades}).length,size);
  assert.equal(stationEffects(board,items).time,20);
});
test('recovery respects the cap, leaves critical failure alone and needs a station',()=>{
  const board={...base,layout:['salvage'],grades:{salvage:4}};
  const toggles=sandbox(board);
  const i={...items,getFlag:()=>null,level:1,quantity:1,price:{gp:1}};
  const actor={type:'character',level:1,isOwner:true,skills:{crafting:{rank:1}},items:{get:()=>i,some:()=>false}};
  toggles.add('workshopRecovery');
  assert.deepEqual(salvagePreview(actor,'i',1,base.key).values,[0,55,80,100]);
  toggles.add('workshopRanks');
  assert.deepEqual(salvagePreview(actor,'i',1,base.key).values,[0,70,95,100]);
  assert.deepEqual(salvagePreview(actor,'i',1).values,[0,50,75,100]);
});
test('native result adjusts the original days field once, independently from breakdown',async()=>{
  const board={...base,layout:['forge','anvil']};
  const toggles=sandbox(board);
  const msg={flags:{'pf2e-gestalt':{craftRoom:board}}};
  globalThis.document={createElement:()=>({})};
  game.i18n={localize:()=> 'Days'};
  globalThis.fromUuid=async()=>items;
  async function render(){
    const lines=[],node={nodeType:3,textContent:' 10'};
    const target={dataset:{},append:p=>lines.push(p.textContent),querySelectorAll:()=>[{querySelector:()=>({textContent:'Days'}),lastChild:node}]};
    const card={dataset:{itemUuid:'x'},querySelector:()=>target};
    const root={querySelector:()=>card};
    await renderResult(msg,root);
    await renderResult(msg,root);
    return {days:Number(node.textContent),text:lines.join(' ')};
  }
  toggles.add('workshopNativeTime');
  assert.equal((await render()).days,6);
  toggles.delete('workshopNativeTime');
  toggles.add('workshopDetails');
  const result=await render();
  assert.equal(result.days,10);
  assert.match(result.text,/Tempered Anvil/);
  assert.doesNotMatch(result.text,/Smith’s Forge/);
});
