import test from 'node:test';
import assert from 'node:assert/strict';
import { criticalCraftingFlavor, registerCraftingHooks } from '../scripts/crafting.mjs';
import { setRuntimeReady } from '../scripts/settings.mjs';

const card = '<div class="pf2e chat-card" data-crafting-result="" data-item-uuid="Item.example" data-crafting-quantity="4"><div class="card-content"><div><img src="example.webp"><span>4 x Item</span></div><hr><p><strong>Discount</strong> 1 gp</p><p><strong>Days</strong> 10</p></div><hr><div class="card-buttons"><button type="button" data-action="pay-crafting-costs" class="materials">Pay materials: 20 gp</button><button type="button" data-action="pay-crafting-costs" class="full">Pay full: 40 gp</button></div></div>';
const critical = {outcome:'criticalSuccess',options:['action:craft']};
test('critical paid Craft uses the original half-price button and batch quantity',()=>{
  const result=criticalCraftingFlavor(card,critical,true);
  assert.match(result,/data-gestalt-half-price="true"/);
  assert.match(result,/data-crafting-quantity="4"/);
  assert.match(result,/data-item-uuid="Item.example"/);
  assert.match(result,/data-action="pay-crafting-costs" class="materials">Complete at half price — Pay materials: 20 gp/);
  assert.doesNotMatch(result,/class="full"|Pay full|<strong>Discount|<strong>Days/);
  assert.equal(criticalCraftingFlavor(result,critical,true),result);
});
test('disabled setting, normal success, failures and unrelated checks remain identical',()=>{
  assert.equal(criticalCraftingFlavor(card,critical,false),card);
  for(const outcome of ['success','failure','criticalFailure',null])
    assert.equal(criticalCraftingFlavor(card,{...critical,outcome},true),card);
  assert.equal(criticalCraftingFlavor(card,{...critical,options:['action:repair']},true),card);
  assert.equal(criticalCraftingFlavor('Other chat',critical,true),'Other chat');
});
test('free crafts and unrecognized card markup are untouched',()=>{
  const free=card.replace(/<button[\s\S]*?<\/button><button[\s\S]*?<\/button>/,'<button data-action="receieve-crafting-item">Receive</button>');
  assert.equal(criticalCraftingFlavor(free,critical,true),free);
  const unknown=card.replace('class="materials"','class="unknown"');
  assert.equal(criticalCraftingFlavor(unknown,critical,true),unknown);
});
test('preCreate modifies only new qualifying messages while the setting is enabled',()=>{
  let handler, enabled=false;
  globalThis.Hooks={on(name,fn){assert.equal(name,'preCreateChatMessage');handler=fn;}};
  globalThis.game={settings:{get:(_id,key)=>key==='criticalCrafting'&&enabled}};
  setRuntimeReady(true);
  registerCraftingHooks();
  const message={flavor:card,flags:{pf2e:{context:critical}},updateSource(changes){this.flavor=changes.flavor;}};
  handler(message,{});assert.equal(message.flavor,card);
  enabled=true;handler(message,{});
  assert.match(message.flavor,/data-gestalt-half-price/);
  setRuntimeReady(false);
});
