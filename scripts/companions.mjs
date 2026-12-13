import { MODULE_ID } from './constants.mjs';
import { companionItemsEnabled, bardingRunesEnabled } from './settings.mjs';
import { registerLibWrapper } from './util.mjs';

const SOURCE = MODULE_ID + ':modifier-source';
const COMPANION = MODULE_ID + ':companion-source';
const PHYSICAL = new Set(['armor','weapon','equipment','shield','consumable','backpack','treasure','book']);
const COMPANION_CLASSES = /(?:^|-)companion(?:-|$)/;
const isBarding = item => item?.type === 'armor' && ['light-barding','heavy-barding'].includes(item.system.category);
export function activeCompanionItem(item) {
  return !!(item && PHYSICAL.has(item.type) && item.system?.traits?.value?.includes('companion') &&
    item.isEquipped && item.isInvested !== false);
}

// Use the actual native trait ID rather than a duplicate homebrew label.
export function registerCompanionTraits() {
  if (!game.settings.get(MODULE_ID,'companionItems')) return;
  for (const key of ['weaponTraits','armorTraits','equipmentTraits','shieldTraits','consumableTraits','treasureTraits','backpackTraits','bookTraits']) {
    const dictionary = CONFIG.PF2E[key];
    if (dictionary && !Object.hasOwn(dictionary,'companion')) dictionary.companion = 'PF2E.TraitCompanion';
  }
}

// Attach provenance to each modifier, not to the entire actor or every roll.
export function companionModifierOptions(modifier, options, resolve = uuid => globalThis.fromUuidSync?.(uuid)) {
  if (modifier.type !== 'item') return options;
  let source = modifier.rule?.item ?? null;
  if (!source && modifier.source) {
    try { source = resolve(modifier.source); } catch { /* An unresolved source must not bypass suppression. */ }
  }
  if (!source && !modifier.source && !modifier.rule) return options;
  const result = [...options, SOURCE];
  // A granted action/feat/effect can inherit provenance from its actual granting item.
  const visited = new Set();
  for (let item = source; item && !visited.has(item); item = item.grantedBy) {
    visited.add(item);
    if (activeCompanionItem(item)) { result.push(COMPANION); break; }
  }
  return result;
}

// Only alter the prepared class restrictions, never the stored compendium rules.
export function adjustCompanionRules(item, rules) {
  if (item.type !== 'class' || !COMPANION_CLASSES.test(item.slug ?? item.system?.slug ?? '')) return rules;
  const actor = item.actor;
  if (!actor) return rules;
  const armor = actor.wornArmor;
  const armorSlug = armor?.baseType ?? armor?.slug ?? (armor ? game.pf2e.system.sluggify(armor.name) : null);
  const handwraps = actor.itemTypes?.weapon?.find(w => w.category === 'unarmed' &&
    w.system.traits.otherTags?.includes('handwraps-of-mighty-blows') && w.isEquipped && w.isInvested);
  for (const rule of rules) {
    if (rule.key !== 'AdjustModifier' || !rule.predicate?.includes('bonus:type:item')) continue;
    const selectors = rule.selectors?.length ? rule.selectors : [rule.selector];
    const cap = rule.mode === 'downgrade' && selectors.includes('ac');
    if (!rule.suppress && !cap) continue;
    const exceptions = [COMPANION];
    // Native armor and weapon rune modifiers do not have a source UUID.
    // Restrict these fallbacks to the known native slugs and active equipment.
    if (activeCompanionItem(armor)) {
      if (cap && armorSlug) exceptions.push({and:[{not:SOURCE},'bonus:slug:'+armorSlug]});
      if (selectors.includes('saving-throw')) exceptions.push({and:[{not:SOURCE},'bonus:slug:resilient']});
    }
    if (selectors.includes('attack')) {
      exceptions.push({and:[{not:SOURCE},'bonus:slug:weapon-potency','item:trait:companion']});
      if (activeCompanionItem(handwraps) && handwraps.system.runes.potency > 0)
        exceptions.push({and:[{not:SOURCE},'bonus:slug:weapon-potency','item:category:unarmed',
          'bonus:value:'+handwraps.system.runes.potency]});
    }
    rule.predicate.push({nor:exceptions});
  }
  return rules;
}

export function registerCompanionModifiers() {
  if (!game.settings.get(MODULE_ID,'companionItems')) return true;
  return registerLibWrapper('game.pf2e.Modifier.prototype.getRollOptions',function(wrapped,...args){
    const options = wrapped(...args);
    return companionItemsEnabled() ? companionModifierOptions(this,options) : options;
  },'WRAPPER');
}

// Use PF2e's own armor rune catalog. The UI edits the real system rune fields.
export function bardingSlotCount(potency, material, abpSlots = null) {
  return Math.max(0,Math.min(4,abpSlots ?? (Number(potency) + (material === 'orichalcum' ? 1 : 0))));
}
function appendSelect(parent,label,choices,value) {
  const row=document.createElement('div');row.className='form-group';
  const caption=document.createElement('label');caption.textContent=label;
  const select=document.createElement('select');
  for(const [key,name] of choices) {
    const option=document.createElement('option');option.value=String(key);option.textContent=name;select.append(option);
  }
  select.value=String(value ?? '');row.append(caption,select);parent.append(row);return select;
}
async function renderBardingRunes(sheet,element) {
  const item=sheet.item;
  if (!bardingRunesEnabled() || !isBarding(item) || !item.isOwner || item.pack || !game.user.isGM || item.system.grade) return;
  const root=element instanceof HTMLElement?element:element?.[0];
  const fieldset=root?.querySelector('.tab[data-tab="details"] .material-runes');
  if(!fieldset || fieldset.querySelector('.gestalt-barding-runes'))return;
  const panel=document.createElement('section');panel.className='gestalt-barding-runes';fieldset.append(panel);
  panel.textContent='Loading barding runes…';
  const data=await sheet.getData();
  if (!data.runeTypes) {panel.textContent='Armor rune catalog unavailable.';return;}
  panel.textContent='';
  const heading=document.createElement('strong');heading.textContent='Barding Runes (Gestalt)';panel.append(heading);
  const runes=item._source.system.runes;
  const fundamental=kind=>[['0','None'],...Object.entries(data.runeTypes[kind]).filter(([k,v])=>k!=='0'&&v).map(([k,v])=>[k,game.i18n.localize(v.name)])];
  const potency=data.abpEnabled?null:appendSelect(panel,'Potency',fundamental('potency'),runes.potency);
  const resilient=data.abpEnabled?null:appendSelect(panel,'Resilient',fundamental('resilient'),runes.resilient);
  const properties=[['','None'],...data.runeTypes.property.map(r=>[r.slug,r.name])];
  const slots=Array.from({length:4},(_,i)=>appendSelect(panel,'Property Rune '+(i+1),properties,runes.property[i]??''));
  const count=()=>bardingSlotCount(potency?.value??runes.potency,item.system.material.type,
    data.abpEnabled?data.propertyRuneSlots.length:null);
  const refresh=()=>slots.forEach((slot,i)=>{slot.disabled=i>=count()||item.isSpecific;});
  potency?.addEventListener('change',refresh);refresh();
  if(item.isSpecific){if(potency)potency.disabled=true;if(resilient)resilient.disabled=true;}
  const button=document.createElement('button');button.type='button';button.textContent='Save Barding Runes';button.disabled=item.isSpecific;panel.append(button);
  panel.addEventListener('change',event=>event.stopPropagation());
  button.addEventListener('click',async event=>{
    event.preventDefault();event.stopPropagation();
    if(!bardingRunesEnabled()||!game.user.isGM||!item.isOwner||item.pack||item.isSpecific||!isBarding(item))return;
    button.disabled=true;
    try {
      const property=[...new Set(slots.slice(0,count()).map(slot=>slot.value).filter(Boolean))];
      const changes={'system.runes.property':property};
      if(potency)changes['system.runes.potency']=Number(potency.value);
      if(resilient)changes['system.runes.resilient']=Number(resilient.value);
      await item.update(changes);sheet.render(false);
    } catch(error){ui.notifications.error('Unable to save barding runes: '+error.message);button.disabled=false;}
  });
}
export function registerCompanionHooks() {
  Hooks.on('renderItemSheetPF2e',(sheet,element)=>renderBardingRunes(sheet,element).catch(error=>{
    console.error(MODULE_ID+' | Barding rune UI',error);
  }));
}
