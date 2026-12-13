import { MODULE_ID } from './constants.mjs';
import { companionItemsEnabled, bardingRunesEnabled } from './settings.mjs';
import { registerLibWrapper } from './util.mjs';

const SOURCE = MODULE_ID + ':modifier-source';
const COMPANION = MODULE_ID + ':companion-source';
const BARDING = MODULE_ID + ':barding-rune-source';
const traitFlag = item => item?.flags?.[MODULE_ID]?.companion === true;
export const hasCompanionTrait = item => !!(item?.system?.traits?.value?.includes('companion') || item?._source?.system?.traits?.value?.includes('companion') || traitFlag(item));
const PHYSICAL = new Set(['armor','weapon','equipment','shield','consumable','backpack','treasure','book']);
const COMPANION_CLASSES = /(?:^|-)companion(?:-|$)/;
const isBarding = item => item?.type === 'armor' && ['light-barding','heavy-barding'].includes(item.system.category);
export function activeCompanionItem(item) {
  return !!(item && PHYSICAL.has(item.type) && hasCompanionTrait(item) &&
    item.isEquipped && item.isInvested !== false);
}

// WeaponPF2e._preUpdate checks weaponTraits, then ItemPF2e._preUpdate and
// prepareBaseData check WeaponPF2e.validTraits (npcAttackTraits). Both must
// contain the same native slug; the header picker alone is insufficient.
export function registerCompanionTraits() {
  if (!game.settings.get(MODULE_ID,'companionItems')) return;
  for (const key of ['weaponTraits','npcAttackTraits','armorTraits','equipmentTraits','shieldTraits','consumableTraits','treasureTraits','backpackTraits','bookTraits']) {
    const dictionary = CONFIG.PF2E[key];
    if (dictionary && !Object.hasOwn(dictionary,'companion')) {
      try { dictionary.companion = 'PF2E.TraitCompanion'; }
      catch (error) { console.warn(MODULE_ID+' | Unable to extend '+key+'; native Companion trait registration failed.',error); }
    }
  }
}

// Attach provenance to each modifier, not to the entire actor or every roll.
export function companionModifierOptions(modifier, options, resolve = uuid => globalThis.fromUuidSync?.(uuid), enabled = {companion:true,barding:false}) {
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
    if (enabled.companion && activeCompanionItem(item)) result.push(COMPANION);
    if (enabled.barding && isBarding(item) && item.isEquipped && item.isInvested !== false &&
      modifier.slug?.startsWith('gestalt-barding-')) result.push(BARDING);
  }
  return result;
}

// Re-evaluate worn armor at statistic/roll time. Item names and investment can change
// during preparation, and native AC/resilient modifiers do not carry a source UUID.
export function bypassCompanionRestriction(actor, options, selectors, cap, enabled) {
  const opts = new Set(options);
  if (enabled.companion && opts.has(COMPANION)) return true;
  if (enabled.barding && opts.has(BARDING)) return true;
  if (opts.has(SOURCE)) return false;
  const armor = actor.wornArmor;
  const barding = enabled.barding && isBarding(armor) && armor.isEquipped && armor.isInvested !== false;
  const taggedArmor = enabled.companion && activeCompanionItem(armor);
  if (barding || taggedArmor) {
    const slug = armor.baseType ?? armor.slug ?? game.pf2e.system.sluggify(armor.name);
    if (cap && opts.has('bonus:slug:'+slug)) return true;
    if (selectors.includes('saving-throw') && opts.has('bonus:slug:resilient')) return true;
  }
  if (enabled.companion && selectors.includes('attack') && opts.has('bonus:slug:weapon-potency')) {
    if (opts.has('item:trait:companion')) return true;
    const handwraps = actor.itemTypes?.weapon?.find(w => w.category === 'unarmed' &&
      w.system.traits.otherTags?.includes('handwraps-of-mighty-blows') && w.isEquipped && w.isInvested);
    if (activeCompanionItem(handwraps) && handwraps.system.runes.potency > 0 &&
      opts.has('item:category:unarmed') && opts.has('bonus:value:'+handwraps.system.runes.potency)) return true;
  }
  return false;
}
const currentOptions = () => ({companion:companionItemsEnabled(),barding:bardingRunesEnabled()});

// Wrap only the adjustments emitted by the companion class, not the actor's other rules.
// The exception runs when each modifier is tested, after native item preparation.
export function adjustCompanionRules(item, rules, enabled = currentOptions) {
  if (item.type !== 'class' || !COMPANION_CLASSES.test(item.slug ?? item.system?.slug ?? '') || !item.actor) return rules;
  const actor = item.actor;
  for (const rule of rules) {
    if (rule.key !== 'AdjustModifier' || !rule.predicate?.includes('bonus:type:item')) continue;
    const selectors = rule.selectors?.length ? rule.selectors : [rule.selector];
    const cap = rule.mode === 'downgrade' && selectors.includes('ac');
    if ((!rule.suppress && !cap) || typeof rule.beforePrepareData !== 'function') continue;
    const original = rule.beforePrepareData.bind(rule);
    rule.beforePrepareData = function(...args) {
      const adjustments = actor.synthetics.modifierAdjustments;
      const before = new Set(selectors.flatMap(key=>adjustments[key]??[]));
      const result = original(...args);
      for (const adjustment of new Set(selectors.flatMap(key=>adjustments[key]??[]))) {
        if (before.has(adjustment)) continue;
        const test = adjustment.test.bind(adjustment);
        adjustment.test = options => test(options) && !bypassCompanionRestriction(actor,options,selectors,cap,enabled());
      }
      return result;
    };
  }
  return rules;
}

export function registerCompanionModifiers() {
  if (!game.settings.get(MODULE_ID,'companionItems') && !game.settings.get(MODULE_ID,'bardingRunes')) return true;
  return registerLibWrapper('game.pf2e.Modifier.prototype.getRollOptions',function(wrapped,...args){
    const options = wrapped(...args);
    return companionModifierOptions(this,options,undefined,currentOptions());
  },'WRAPPER');
}

// PF2e stores armor property runes but its catalog has no automatic modifier data for these.
export function bardingPropertyRules(runes) {
  const rules=[];
  for (const rune of new Set(runes??[])) {
    const skill = /^(?:(greater|major))?(shadow|slick)$/i.exec(rune);
    if (skill) {
      const type=skill[2].toLowerCase(), tier=(skill[1]??'').toLowerCase();
      rules.push({key:'FlatModifier',slug:'gestalt-barding-'+type,label:type==='shadow'?'Shadow Rune':'Slick Rune',
        selector:type==='shadow'?'stealth':'acrobatics',type:'item',value:tier==='major'?3:tier==='greater'?2:1,
        ...(type==='slick'?{predicate:[{or:['action:escape','action:squeeze']}]}:{})});
    }
    const energy=/^(greater)?(acid|cold|electricity|fire)resistant$/i.exec(rune);
    if(energy)rules.push({key:'Resistance',type:energy[2].toLowerCase(),value:energy[1]?10:5});
  }
  return rules;
}
export function addBardingPropertyRules(item,rules,options={}) {
  if (!bardingRunesEnabled() || !isBarding(item) || !item.actor || !item.isEquipped || item.isInvested===false) return rules;
  const constructors=game.pf2e.RuleElements?.builtin;
  for (const source of bardingPropertyRules(item.system.runes.property)) {
    const Constructor=constructors?.[source.key];
    if (!Constructor) continue;
    // A same-slug managed rule already on this item needs no second copy.
    if(source.slug && rules.some(r=>r.slug===source.slug))continue;
    try { rules.push(new Constructor(source,{...options,parent:item})); }
    catch(error){console.warn(MODULE_ID+' | Barding property rune',source,error);}
  }
  return rules;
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
  const investLabel=document.createElement('label');
  const invest=document.createElement('input');invest.type='checkbox';invest.checked=item.system.equipped.invested===true || !!(item.actor && item.isEquipped && item.isInvested===null);
  invest.disabled=!item.actor || !item.isEquipped || item.isSpecific;
  investLabel.append(invest,document.createTextNode(' Invest barding when saving (required for fundamental rune benefits)'));panel.append(investLabel);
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
      if(!invest.disabled)changes['system.equipped.invested']=invest.checked;
      await item.update(changes);sheet.render(false);
    } catch(error){ui.notifications.error('Unable to save barding runes: '+error.message);button.disabled=false;}
  });
}
// An explicit native trait edit supersedes the legacy fallback flag. Other
// edits (including rune changes) leave old saved flags untouched until migration.
export function syncNativeCompanionChange(item, changed, enabled=companionItemsEnabled()) {
  if(!enabled||!PHYSICAL.has(item?.type))return changed;
  const traits=changed.system?.traits?.value??changed['system.traits.value'];
  if(!Array.isArray(traits))return changed;
  if(traitFlag(item)) {
    changed.flags??={};changed.flags[MODULE_ID]??={};
    changed.flags[MODULE_ID].companion=false;
  }
  return changed;
}

// Explicit migration only: preserve the old checkbox benefit until a GM
// migrates or edits the native trait. Verify persistence before clearing it.
export async function migrateCompanionTraits() {
  if(!game.user.isGM||!companionItemsEnabled())throw Error('Enable Enhanced Companion Equipment as GM first.');
  registerCompanionTraits();
  const actors=[...game.actors,...(game.scenes?.contents??[]).flatMap(scene=>scene.tokens.contents.filter(t=>!t.actorLink).map(t=>t.actor).filter(Boolean))];
  const items=[...game.items,...actors.flatMap(a=>[...a.items])];
  let migrated=0;const failed=[];
  for(const item of items){
    if(!PHYSICAL.has(item.type)||!traitFlag(item)||!item.isOwner||item.pack)continue;
    try{
      const traits=[...new Set([...(item._source.system.traits.value??[]),'companion'])];
      await item.update({'system.traits.value':traits});
      if(!item._source.system.traits.value.includes('companion')){
        await item.setFlag(MODULE_ID,'companion',true);
        failed.push(item.uuid);continue;
      }
      await item.setFlag(MODULE_ID,'companion',false);migrated++;
    }catch(error){await item.setFlag(MODULE_ID,'companion',true).catch(()=>{});failed.push(item.uuid);console.warn(MODULE_ID+' | Companion migration',error);}
  }
  ui.notifications.info('Companion traits migrated: '+migrated+'; failed: '+failed.length);
  return {migrated,failed};
}
export function registerCompanionHooks() {
  Hooks.on('preUpdateItem',(item,changed)=>syncNativeCompanionChange(item,changed));
  Hooks.on('renderItemSheetPF2e',(sheet,element)=>renderBardingRunes(sheet,element).catch(error=>{
    console.error(MODULE_ID+' | Barding rune UI',error);
  }));
}
