import { MODULE_ID } from "./constants.mjs";
let runtimeReady = false;
export function setRuntimeReady(value) { runtimeReady = value; }

// Existing keys and values remain unchanged. New child switches default on to
// preserve the previous behavior when their existing parent option is enabled.
const b=(key,name,hint,defaultValue=false,parent=null)=>({key,name,hint,type:Boolean,default:defaultValue,parent});
const n=(key,name,hint,type,defaultValue,extra={})=>({key,name,hint,type,default:defaultValue,...extra});
export const SETTINGS_GROUPS=[
  {title:'Character Progression',entries:[
    b('moduleEnabled','Dual Class','Allow two full classes. Test new combinations on a copied character.'),
    b('ancestryParagon','Ancestry Paragon','Two ancestry feats at level 1, then one at every odd level.'),
    b('skillParagon','Skill Paragon','Choose a paragon skill and qualifying common general skill feats.'),
    b('skillCounter','Skill Budget Helper','Display an advisory skill budget on character sheets.',true)
  ]},
  {title:'Companions & Equipment',entries:[
    b('attachComponents','Attach Runes and Ingots','Offer compatible inventory components on the Details tab of weapons, armor and shields.',true),
    b('itemModifications','Equipment Modifications','Install compatible adjustments and attachments from inventory on the Details tab of weapons, armor and shields.'),
    b('inventorModifications','Inventor Modifications','Manage available class modifications on the Details tab of a linked weapon or armor innovation.'),
    b('companionItems','Enhanced Companion Equipment','Allow native Companion traits and eligible equipped items to bypass companion item-bonus suppression.'),
    b('bardingRunes','Runes on Barding','Enable native rune fields and supported passive property rune benefits.')
  ]},
  {title:'Relics',entries:[
    b('relics','Relic Manager','Configure relic aspects and gifts on physical items.'),
    n('relicAspectLimit','Default Aspect Limit','Maximum aspects for new relics; individual items may override.',Number,2,{range:{min:1,max:20,step:1}}),
    n('relicGiftSchedule','Gift Unlock Schedule','Comma-separated level:tier pairs (minor, major, grand).',String,'1:minor,5:minor,9:major,13:major,17:grand')
  ]},
  {title:'Expanded Downtime',entries:[
    b('expandedDowntime','Expanded Downtime','Give each character four periods per city day or three outside. Open a party schedule in module tools or on a character sheet.'),
    b('downtimeIncomeLimit','Limit Earn Income','Reserve at most one paid period per day in the downtime ledger. Payments are resolved separately.',true,'expandedDowntime')
  ]},
  {title:'Crafting Credit',entries:[
    b('craftSalvage','Enable Crafting Credit','Show the balance on the Crafting tab. Count Crafting Materials treasure and stored credit. Selling materials removes their credit. Physical salvage counts once, while carried. GM awards foraging and found materials. Apply credit optionally on Craft cards.'),
    b('physicalCredit','Item-backed Crafting Credit','Award actual inventory materials for found goods, foraging, salvage and change. Existing stored balances can be converted from Manage credit.',true,'craftSalvage'),
    b('krisTradeGoods',"Use Kris's Compendium of Trade Goods","With the PF2e edition active, priced treasure from Trade Goods counts toward Crafting Credit at its listed unit value. Armaments are excluded.",false,'craftSalvage')
  ]},
  {title:'Salvage',entries:[
    b('salvageEnabled','Enable Salvage','Allow owners to dismantle eligible gear when the character is at least Trained in Crafting.'),
    b('salvageApproval','Require GM Approval for Salvage','Send player requests to the GM in chat. The GM reviews and rolls for the character.',false,'salvageEnabled'),
    b('inventorySalvage','Recover Inventory Materials','Create physical Crafting Materials instead of depositing abstract salvage value.',true,'salvageEnabled'),
    b('requireMaterials','Require Crafting Materials','Pay with coins is always available. When using materials, require the full recipe share. When off, matching credit covers as much as possible and coins cover shortages.')
  ]},
  {title:'Reverse Engineering',entries:[
    b('craftReverseEngineering','Enable Reverse Engineering','Trained character owners can study equipment from Crafting or the inventory menu. Only critical success preserves the item.',true),
  ]},
  {title:'Advanced Crafting & Invention',entries:[
    b('advancedCrafting','Enable Crafting Project Ledger','Required for the advanced workflow. Disabling it preserves projects and restores native Craft.'),
    b('criticalCrafting','Native Craft: Half Price on Critical Success','Standalone native Craft option; applies only when the project ledger is disabled.'),
    b('craftProficiencyPricing','Proficiency-Based Pricing','Success costs 75/70/65/60% retail by rank; off uses 100%.',true,'advancedCrafting'),
    b('craftCriticalDiscount','Critical Success Discount','Halve the final calculated crafting price; off keeps the ordinary success price.',true,'advancedCrafting'),
    b('craftExtraWork','Additional Work Discounts','Each additional eight hours reduces base cost by 5 percentage points, to a 50% pre-critical floor.',false,'advancedCrafting'),
    b('craftAccelerated','Accelerated Crafting','Use 8/6/4/2 base hours by rank; off uses eight hours with formula or sixteen without.',true,'advancedCrafting'),
    b('craftFamiliarity','Item-Level Familiarity','Halve time for items four levels below the character, quarter it at eight levels below.',true,'advancedCrafting'),
    b('craftFormulaSpeed','Formula Time Benefit','Known formulas halve setup time; off treats all projects as without formula.',true,'advancedCrafting'),
    b('craftFailureLoss','Critical Failure Material Loss','Accrue 2.5% retail in damaged materials on fabrication critical failure.',true,'advancedCrafting'),
    b('craftQuality','Equipment Quality','Choose craftsmanship properties on critical success.',false,'advancedCrafting'),
    b('craftResearch','Research & Invention','Enable RP, experimental designs and stored formulas.',false,'advancedCrafting'),
    b('craftFieldTesting','Prototype Field Testing','Require GM-approved field testing before an invention is finished.',true,'craftResearch'),
    b('craftRefinement','Prototype Refinement','Require a final refinement check after prototype fabrication/testing.',true,'craftResearch'),
    b('craftInventor','Inventor Benefits','Enable the Inventor-specific rules selected below.',false,'advancedCrafting'),
    b('craftInventorSpeed','Inventor: Engineering Speed','25% time reduction, improving to 50% at level 7.',true,'craftInventor'),
    b('craftInventorResearch','Inventor: Rapid Development','One bonus RP on successful research checks from level 3.',true,'craftInventor'),
    b('craftInventorSlots','Inventor: Prototype Slots','Track one/two/three installed prototypes at levels 1/7/15.',true,'craftInventor'),
    b('craftInventorGenius','Inventor: Genius Inventor','At level 19, upgrade a successful research/refinement check once per world day.',true,'craftInventor'),
    b('craftHarvesting','Creature & Construct Harvesting','Let GMs award harvested material credit.',true,'advancedCrafting'),
    b('workshopBoardsEnabled','Workshop Boards & Scenes','GM controls in the Actors directory. Install upgrades and create scenes independently of Kingmaker. Enable Workshop Benefits for crafting projects.'),
    b('workshopMaterials','Material efficiency','Matching production stations reduce recipe cost on material payments and advanced projects.',false,'workshopBoardsEnabled'),
    b('workshopRanks','Upgrade tiers','Assign Basic, Expert, Master or Legendary to each installed station on its board.',false,'workshopBoardsEnabled'),
    b('workshopQuality','Quality improvements','Unlock extra properties on critical advanced projects with a matching station and Craftsmanship enabled.',false,'workshopBoardsEnabled'),
    b('workshopRecovery','Salvage efficiency','Reclamation Stations improve recovery up to 100%. Critical failure remains unchanged.',false,'workshopBoardsEnabled'),
    b('workshopDetails','Workshop bonus breakdown','List contributing stations and their effects on crafting cards.',false,'workshopBoardsEnabled'),
    b('workshopNativeTime','Standard crafting time integration','Apply tier and station time savings to extra days on native Craft results.',false,'workshopBoardsEnabled'),
    b('activeWorkshopChecks','Active Workshop on Crafting Tab','Allow character owners to select a workshop for standard Crafting checks. Independent of the project ledger.',true,'workshopBoardsEnabled'),
    b('craftWorkshops','Workshop Benefits','Enable selected facility modifiers.',false,'advancedCrafting'),
    b('craftCityWorkshops','Kingmaker City Workshops','Optional. Lists completed City Workshops on settlement blocks when Kingdom Building, Camping & Weather is active. Standalone workshops remain available.',false,'craftWorkshops'),
    b('craftWorkshopCheck','Workshop: Check Bonuses','Apply the facility circumstance bonus to Crafting checks.',true,'craftWorkshops'),
    b('craftWorkshopTime','Workshop: Time Reduction','Apply the facility time multiplier.',true,'craftWorkshops'),
    b('craftResearchInstitute','Workshop: Research Institute','Reduce invention RP requirements by one, minimum one.',true,'craftWorkshops'),
    b('craftCatalog','Homebrew Items & Tools','Allow import of generic inventions, components and tools into World Items.')
  ]},
  {title:'Integrations',entries:[
    b('worldHandbook','Maintain World Handbook','A GM refreshes the world journal on upgrade. New guides are readable by players. Custom pages are preserved.',true),
    b('pathmuncherBridge','Pathmuncher Compatibility (2.0.1)','Preserve managed variant items and choices on reimport. Other versions remain gated.')
  ]}
];
const definitions=new Map(SETTINGS_GROUPS.flatMap(group=>group.entries.map(e=>[e.key,e])));
export function settingActive(key) {
  const def=definitions.get(key);
  // Nullish fallback only supports old test fixtures or pre-registration calls.
  const value=game.settings.get(MODULE_ID,key)??def?.default;
  return value===true && (!def?.parent||settingActive(def.parent));
}
export function registerSettings() {
  game.settings.register(MODULE_ID,'downtimeSchedule',{scope:'world',config:false,type:Object,default:{}});
  game.settings.register(MODULE_ID,'workshopBoards',{scope:'world',config:false,type:Object,default:{rooms:[]}});
  game.settings.register(MODULE_ID,'salvageRecipes',{scope:'world',config:false,type:Object,default:{entries:[]}});
  for(const group of SETTINGS_GROUPS)for(const {key,name,hint,type,default:defaultValue,range} of group.entries) {
    game.settings.register(MODULE_ID,key,{
      name,hint,scope:'world',config:true,type,default:defaultValue,requiresReload:true,...(range?{range}:{})
    });
  }
  Hooks.on('renderSettingsConfig',(_app,html)=>groupSettingsUI(html));
}
export function groupSettingsUI(html) {
  const root=html instanceof HTMLElement?html:html?.[0];
  if(!root?.querySelector)return;
  // Keep Foundry's own inputs and form submission. No parallel settings store.
  for(const old of root.querySelectorAll('[data-gestalt-settings-heading]'))old.remove();
  for(const group of SETTINGS_GROUPS) {
    let first=null;
    for(const entry of group.entries) {
      const input=root.querySelector('[name="'+MODULE_ID+'.'+entry.key+'"]');
      const row=input?.closest('.form-group');
      if(!row)continue;
      first??=row;
      row.classList.toggle('gestalt-setting-child',Boolean(entry.parent));
      if(entry.parent) {
        const parent=definitions.get(entry.parent);
        row.title='Requires '+(parent?.name??entry.parent);
      }
    }
    if(!first)continue;
    const heading=document.createElement('h3');
    heading.className='gestalt-settings-heading';
    heading.dataset.gestaltSettingsHeading='true';
    heading.textContent=group.title;
    first.before(heading);
    if(group.title==='Advanced Crafting & Invention') {
      const subgroups={"craftProficiencyPricing":"Costs & Discounts","craftAccelerated":"Crafting Time & Risk","craftQuality":"Quality & Research","craftInventor":"Inventor Class Benefits","workshopBoardsEnabled":"Workshops","craftCatalog":"Homebrew Catalog"};
      for(const [key,label] of Object.entries(subgroups)) {
        const row=root.querySelector('[name="'+MODULE_ID+'.'+key+'"]')?.closest('.form-group');
        if(!row)continue;
        const sub=document.createElement('h4');sub.className='gestalt-settings-subheading';sub.dataset.gestaltSettingsHeading='true';sub.textContent=label;row.before(sub);
      }
    }
  }
}
export function moduleEnabled() {
  return runtimeReady && game.settings.get(MODULE_ID, "moduleEnabled") === true;
}
export function maxClasses() { return moduleEnabled() ? 2 : 1; }
export function skillCounterEnabled() {
  return runtimeReady && game.settings.get(MODULE_ID, "skillCounter") === true;
}
export function ancestryParagonEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "ancestryParagon") === true; }
export function skillParagonEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "skillParagon") === true; }

export function relicsEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "relics") === true; }

export function companionItemsEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "companionItems") === true; }
export function bardingRunesEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "bardingRunes") === true; }

export function criticalCraftingEnabled() { return runtimeReady && game.settings.get(MODULE_ID, "criticalCrafting") === true; }
