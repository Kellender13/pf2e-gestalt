import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balanceOf,planCredit,consumeStock,materialUnit} from '../scripts/credit.mjs';
import {syncGuide} from '../scripts/handbook.mjs';
test('Trade Goods follow source, settings, price, quantity and payment',async()=>{
  const settings={craftSalvage:true,physicalCredit:false,krisTradeGoods:false};
  const mod={active:true};
  globalThis.game={settings:{get:(_,k)=>settings[k]},modules:new Map([['kctg-2e',mod]])};
  const source='Compendium.kctg-2e.kctg-2e.Item.0123456789abcdef';
  const item={id:'iron',name:'Iron',type:'treasure',quantity:3,_stats:{compendiumSource:source},price:{value:{gp:1,sp:2},per:2},
    update:async changes=>{item.quantity=changes['system.quantity'];}};
  const ledger={credit:10},actor={items:new Map([[item.id,item]]),getFlag:()=>ledger};
  assert.equal(balanceOf(actor),10);
  settings.krisTradeGoods=true;
  assert.equal(balanceOf(actor),190);
  assert.equal(materialUnit({...item,getFlag:()=>20}),20);
  for(const changes of [{type:'weapon'},{isCurrency:true},{system:{temporary:true}},{_stats:{}},{_stats:{compendiumSource:source.replace('.Item','-armaments.Item')}}])
    assert.equal(materialUnit({...item,...changes}),0);
  const plan=planCredit(actor,ledger,90);
  assert.equal(plan.change,40);
  mod.active=false;
  assert.equal(balanceOf(actor),10);
  await assert.rejects(consumeStock(actor,plan),/changed/);
  mod.active=true;
  await consumeStock(actor,plan);
  assert.equal(item.quantity,1);
  assert.equal(balanceOf(actor),70);
  settings.craftSalvage=false;
  assert.equal(materialUnit(item),0);
  actor.items.clear();
  assert.equal(balanceOf(actor),10);
});
test('handbook refresh keeps edited pages and skips repeated loads',async()=>{
  const id='pf2e-gestalt',mod={version:'1'},pages=[],contents=[];
  const master={pages:{contents:[{toObject:()=>({name:'Rules',text:{content:mod.version},flags:{[id]:{chapter:'rules'}}})}]}};
  globalThis.game={user:{isGM:true},journal:{contents},settings:{get:()=>true},modules:new Map([[id,mod]]),packs:{get:()=>({getDocument:()=>master})}};
  globalThis.foundry={documents:{JournalEntry:{create:data=>{
    const journal={...data,pages:{contents:pages},setFlag:(_,k,v)=>journal.flags[id][k]=v,
      createEmbeddedDocuments:(_,rows)=>{for(const row of rows)pages.push({...row,id:pages.length,update(){delete this.flags[id].chapter;}});},
      updateEmbeddedDocuments:(_,rows)=>{for(const row of rows)pages[row._id].flags[id].original=row['flags.'+id+'.original'];}};
    contents.push(journal);return journal;
  }}}};
  await syncGuide();await syncGuide();
  assert.equal(pages.length,1);
  pages[0].text.content='GM notes';
  mod.version='2';
  await syncGuide();
  assert.deepEqual(pages.map(p=>p.text.content),['GM notes','2']);
});
