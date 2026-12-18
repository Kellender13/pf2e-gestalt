import {SETTINGS_GROUPS} from '../scripts/settings.mjs';
import {UPGRADES,TIERS,SLOTS} from '../scripts/workshop-rules.mjs';
import {QUALITY,WORKSHOPS,COMPLEXITY} from '../scripts/advanced-crafting.mjs';

export function chapters(manifest,notes,buildings,materials){
  const pages=[];
  const chapter=(key,section,title,art,...blocks)=>pages.push({key,section,title,art,blocks});
  const h=heading=>({heading});
  const table=(head,rows,widths)=>({head,rows,widths});
  const tip=note=>({note});
  const ranks=['Trained','Expert','Master','Legendary'];
  const sys=manifest.relationships.systems[0].compatibility;
  chapter('start','Getting started','Open the module tools','tools',
    'A GM can start a workshop, check the installed packs and open this guide from one place. Players can read the handbook and use the options their GM enables.',
    h('First session'),
    '1. In Foundry Setup, install or update PF2E Homebrew Rules. Back up an existing world before changing its rules. Activate the module and libWrapper in Manage Modules.',
    '2. As the GM, open Game Settings → Configure Settings → PF2E Homebrew Rules → Open module tools. Select Workshops, then New workshop. Enable boards if prompted.',
    '3. For an independent workshop, choose a name and tier. Select Create a workshop scene if you want a map. Adding crafting benefits is a separate choice.',
    table(['Component','Supported configuration'],[['Foundry VTT','Generation '+manifest.compatibility.minimum],['PF2e system',sys.minimum+' through '+sys.maximum],['libWrapper',manifest.relationships.requires[0].compatibility.minimum+' or later'],['Optional modules','Kingmaker Tools, PF2e Relics and Pathmuncher']], [.32,.68]),
    tip('Save changes and reload all clients. Disable Dual Class Items (PF2e) before using this module. Both modify the same system methods.'));
  chapter('release','Getting started','Changes in '+manifest.version,'scribe',
    ...notes.replace(/^# .*$/m,'').trim().split(/\n\s*\n/),
    h('Where to find the guide'),
    'Open the Journal sidebar and look for PF2E Homebrew Rules. A GM can switch off Maintain World Handbook in Integrations. The compendium original remains available in Rules & Instructions.',
    h('Keep campaign notes'),
    'Add your own pages to the world journal. On the next version, edited managed pages are retained as local copies alongside the current rules. A manually imported copy is a separate snapshot.',
    tip('The module ZIP includes the PDF in its docs folder. The GitHub release also carries a versioned PDF for offline use.'));
  chapter('switches','Getting started','Choose a ruleset','library',
    'Use the smallest set of switches your group needs. The last pages list the exact setting names, defaults and parent requirements for this release.',
    table(['Goal','Enable these settings'],[
      ['Create a workshop map','Workshop Boards & Scenes. No kingdom module is required.'],
      ['Use a named facility','Workshop Boards & Scenes and Active Workshop on Crafting Tab.'],
      ['Link a city building','Also enable Kingmaker City Workshops and activate Kingdom Building, Camping & Weather.'],
      ['Dismantle equipment','Enable Salvage. Add Crafting Credit to bank the value.'],
      ['Pay with materials','Enable Crafting Credit. Use the normal Craft action or the project ledger.'],
      ['Quick critical discount','Native Craft: Half Price on Critical Success. Keep the ledger off.'],
      ['Research inventions','Enable Crafting Project Ledger and Research & Invention. Choose individual Inventor benefits separately.'],
      ['Import custom tools','Homebrew Items & Tools makes the catalog available. Use the ledger to reach its import action.']
    ],[.33,.67]),tip('A child setting can be checked while its parent is disabled. The child takes effect only when the parent is active.'));
  chapter('characters','Characters','Classes and advancement','blades',
    h('Dual Class'),
    'Enable Dual Class, then add two different class items to a character. Each class keeps its features and feat groups. Use the higher class HP. Shared skill, general and ancestry schedules use the union of levels. A third class is rejected.',
    'Use 2nd Class Boost when the two classes share a key attribute. Choose a different boost while retaining the original class DC attribute. Use Sync Features if the second class needs reconciliation.',
    h('Ancestry Paragon'),
    'The character receives two ancestry-feat slots at level 1 and one at every later odd level. That gives 11 slots by level 19. This works with a single class too.',
    h('Skill Paragon'),
    'Click Choose skill. If the skill is already trained, choose replacement training. Qualifying common general skill feats appear in a separate group. The skill budget is advisory. Review prerequisites, Lore and increases manually.',
    table(['Level','1','3','7','15'],[['Minimum rank',...ranks]],[.28,.16,.16,.18,.22]),
    tip('After changing classes, check spells, resources and class features. Removing a class does not rebuild the character.'));
  chapter('equipment','Characters','Companions and relics','armor',
    h('Equip a companion'),
    'Enable Enhanced Companion Equipment and reload. Open the owned item, add Companion in its trait selector, save and reopen it. Equip the item and invest it when required. Remove old manual rune adjustments before comparing totals.',
    'For Handwraps of Mighty Blows, compare an unarmed attack and its damage before and after equipping. Review property rune triggers separately. Normal item bonus stacking still applies.',
    h('Add runes to barding'),
    'Enable Allow Runes on Barding. A GM opens light or heavy barding → Details → Barding Runes. Set potency, resilient and legal property slots. Save, equip and invest. Specific magic items are read-only. Check AC, saves and passive effects separately.',
    h('Create a relic'),
    'Enable Relic Manager. On the owned physical item, open Details and check Relic. Choose aspects, then gifts. The GM can delegate each choice separately. Players use Relic choices on the item.',
    table(['Default level','1','5','9','13','17'],[['Gift tier','Minor','Minor','Major','Major','Grand']],[.25,.15,.15,.15,.15,.15]),
    tip('Owned relics follow the bearer’s level. World items use a planning level. Enable PF2e Relics for the full catalog.'));
  chapter('modifications','Characters','Install item modifications','tools',
    'In Companions & Equipment, the GM can enable Equipment Modifications and Inventor Modifications separately. Reload and open an owned single weapon, suit of armor or shield. Split stacked targets first.',
    h('Attach an inventory item'),
    'Drag a compatible part from the same character onto the target inventory row or its Details → Modifications panel. You can also select a part there and press Install. Confirm to move one unit onto the item. View opens its sheet. Remove returns the part to inventory.',
    table(['Part','Target','Result'],[['Armor Latches','Armor without noisy','Adds noisy while installed'],['Weapon Siphon','Melee weapon','Open the part to use bomb effects'],['Shield Boss','Compatible shield','Native attached weapon'],['Bayonet','Compatible firearm or crossbow','Native attached weapon']],[.27,.33,.40]),
    'Allow one adjustment per item. Normally spend 10 minutes with a repair kit to add or remove it. Apply special requirements and activation effects separately.',
    h('Inventor innovations'),
    'Use the weapon or armor linked by the class. Drag a compatible entry from PF2e Class Features onto the panel or choose an open slot. Initial, breakthrough and revolutionary slots require the matching class features at levels 1, 7 and 15. PF2e applies the feature rules.',
    tip('Class grants are shown for reference. Resolve Reconfigure or retraining before removing a module-added feature. Construct companions use a separate actor. This panel does not modify them.'));
  chapter('projects','Crafting','From formula to finished item','anvil',
    'The GM manages projects on the character’s Advanced Crafting sheet. Owners can inspect progress. Use one GM editor per transaction.',
    h('1   Approve the project'),
    'Choose New project. Paste the UUID of a world or compendium item. Select quantity, formula, workshop and project type. Verify feats, tools, access and batch size. The item cannot exceed the crafter’s level. Levels 9–15 require Master and levels 16+ require Legendary.',
    h('2   Log hours and roll'),
    table(['Rank','With formula','Without','Base price'],ranks.map((r,i)=>[r,[8,6,4,2][i]+' h',[16,12,8,4][i]+' h',[75,70,65,60][i]+'%']),[.24,.29,.23,.24]),
    'These times assume accelerated crafting and the formula benefit. Familiarity halves time four levels below the crafter and quarters it eight levels below. Minimum time is 30 minutes.',
    h('3   Complete or continue working'),
    'Roll against the item-level DC. Failure resets fabrication hours. With material loss enabled, critical failure adds 2.5% of retail to the bill, even if abandoned. Success allows completion or optional extra work.',
    tip('Each extra eight hours removes five percentage points, down to 50% before the critical discount. The final price rounds up to a whole copper piece.'));
  chapter('payment','Crafting','Pay with credit or coins','gems',
    'Open the Crafting tab to see your total. Choose View materials for details or Manage credit as GM. Stored credit comes from awards, salvage deposits and change. Inventory credit comes from the material stacks currently on the character.',
    h('On a normal Craft card'),
    'Choose the original payment button for coins only. To use credit, select Apply credit beside the desired price, enter the GP amount, review the stacks and coins, then confirm. Items that require a spell choice still use native payment.',
    h('A 100 GP project'),
    table(['Step','Calculation','Result'],[
      ['Expert pricing','70% of 100 GP','70 GP'],['Extra work','One more 8-hour day','65 GP'],['Critical success','Half the adjusted price','32.50 GP'],['Optional credit','Apply 20 GP','12.50 GP in coins']
    ],[.32,.42,.26]),
    'For advanced projects the GM can also enter credit in copper. In this example, enter 2,000 cp. Damage charges are additional. With the ledger off, the native critical option instead uses half of the listed price.',
    tip('Stored credit is spent first, followed by lower-value material units. If you spend 0.60 GP from a 1 GP billet, the unused 0.40 GP becomes stored credit.'));
  chapter('salvage','Crafting','Salvage and recovery','salvage',
    h('Dismantle a stack'),
    'As GM, open Salvage on the character. Unequip the item, detach subitems and prototypes, and empty containers. Select a quantity, choose an optional station and preview the results. Currency, temporary items and material currency cannot be salvaged.',
    table(['Crafting result','Default recovery','40 GP eligible'],[['Critical success','100%','40 GP'],['Success','75%','30 GP'],['Failure','50%','20 GP'],['Critical failure','0%','0 GP']],[.38,.32,.30]),
    'Eligible value is capped by recorded crafting cost when available. Every resolved roll destroys the selected quantity. A canceled roll consumes nothing.',
    h('Set a recipe'),
    'Choose Database & history. Browse standard recipes by name or material, or use an inventory template. Choose a primary material, optional secondary material and four recovery rates. Saving creates a world override. Restore defaults to remove it.',
    'Without Crafting Credit, the secondary material receives 25% rounded down and the primary receives the rest. With credit enabled, the payout is deposited once in stored credit.',
    tip('The last 100 recoveries are listed per character. Earlier material stock stays separate when Crafting Credit is enabled.'));
  chapter('materials','Crafting','Find, carry and sell materials','leather',
    'Open Crafting Materials and drag a treasure item onto the character. Its description shows the price and credit for one unit. Stack quantity determines the total.',
    table(['Inventory event','Available credit','Money'],[['Receive two Steel Billets','+2 GP','Unchanged'],['Transfer one to an ally','−1 GP','Unchanged'],['Sell the last billet','−1 GP','Agreed sale price']],[.42,.27,.31]),
    h('Foraging and discoveries'),
    'To give sellable loot, award the physical material. To award an abstract resource, the GM opens Crafting Credit on the sheet, selects Foraging, Found materials, Harvesting or Salvage, and enters the value in GP. Use one method per find.',
    h("Kris’s trade goods"),
    "Optional integration with Kris's Compendium of Trade Goods (PF2e) is off by default. Activate kctg-2e, enable Crafting Credit and select Use Kris's Compendium of Trade Goods. Drag priced treasure from Trade Goods into inventory. Credit uses the listed price per unit, rounded down to copper. Armaments and coins are excluded.",
    'Open Crafting Credit to see stored value and carried stacks. A transfer moves the credit with the item. A sale removes the full unit credit even when a merchant pays less. Stored credit cannot be sold.',
    tip('Sell All Treasure includes physical crafting materials. Move stacks you intend to keep before using it. Material items do not waive formula or special-material requirements.'));
  chapter('research','Invention','Research and prototypes','clockwork',
    'Enable Research & Invention. Choose the experimental design when approving a project and log the required research hours before each check. Here RP means research points.',
    table(['Complexity','RP goal','DC adjustment'],COMPLEXITY.map(([rp,dc],i)=>['Stage '+(i+1),rp,'+'+dc]),[.4,.25,.35]),
    'Critical failure loses 1 RP, to a minimum of zero. Failure adds nothing. Success adds 1 RP and critical success adds 2. After research, fabricate the design and complete any required field test or refinement.',
    h('Inventor options'),
    'Engineering Speed saves 25% of the time, increasing to 50% at level 7. Rapid Development adds 1 RP on a successful research check from level 3. Prototype capacity rises from one to two to three at levels 1, 7 and 15.',
    'At level 19, Genius Inventor can upgrade one successful research or refinement roll per world day. Install an eligible fabricated prototype on a GM-approved host. Uninstall it before dismantling either item.',
    tip('Reverse engineering stores the learned design in the project ledger. Review the native formula book separately.'));
  chapter('quality','Invention','Craftsmanship properties','tools',
    'With Equipment Quality enabled, a critical fabrication success may grant properties to a non-consumable. Apply HP, Hardness and Bulk changes where supported. The GM resolves other listed abilities.',
    table(['Property','Rank','Effect'],QUALITY.map(([name,rank,effect])=>[name,ranks[rank-1],effect]),[.29,.18,.53]),
    tip('Trained and Expert select one eligible property. Master may take two Trained properties or one higher choice. Legendary can take two eligible properties, at most one Legendary.'));
  chapter('boards','Workshops','Create a workshop','forge',
    'Enable Workshop Boards & Scenes. The project ledger and Workshop Benefits are only needed for advanced projects.',
    h('Create and equip'),
    '1. Select Actors → Workshops, or open module tools in Configure Settings. Choose New workshop, enter a name, select a tier and optionally create a scene.',
    '2. Select a lot and choose a station, or drop a compatible Workshop Upgrades item on the lot. Click Install / move. Each station occupies one lot. A workshop can hold only one of each station.',
    '3. To move an installed station, choose it again and select an empty lot. To clear an occupied lot, select it and click Remove. The GM handles costs and refunds separately.',
    table(['Tier','Lots','Check bonus','Time saved'],TIERS.slice(1).map((n,i)=>[n,SLOTS[i+1],'+'+WORKSHOPS[i+1][0],(1-WORKSHOPS[i+1][1])*100+'%']),[.35,.15,.25,.25]),
    tip('Choose the named facility when approving a project. A manual tier provides only the base benefit. The approval preview shows the stations that match the project.'));
  chapter('active-workshop','Workshops','Choose an active workshop','anvil',
    'Enable Workshop Boards & Scenes and Active Workshop on Crafting Tab. Open a character you own and select a board under Crafting → Active Workshop. Choose None to clear the saved selection.',
    h('What the bonus covers'),
    'The dropdown shows the general circumstance bonus. A plain Crafting skill roll uses that amount. Craft a known formula on the sheet to include matching stations automatically. PF2e handles stacking and shows the modifier under the workshop name in the roll breakdown.',
    table(['Specialized workshop','Bonus','Reason'],[['Plain Crafting check','+1','Tier only'],['Sword with Tempered Anvil','+2','Tier and anvil'],['Sword with anvil and Weaponsmith’s Bench','+3','Both stations match'],['Book with those stations','+1','Neither station matches']],[.47,.14,.39]),
    'Players can choose standalone workshops. Kingmaker settlement detection remains GM-only. A missing workshop gives no bonus. Reopen the sheet to refresh the list after board changes.',
    tip('The combined bonus caps at +3. Project checks use their approved workshop. Repair and Salvage have separate rules. This selector does not reduce standard crafting time or spend Crafting Credit.'));
  chapter('scenes','Workshops','Place stations and sync a scene','core',
    'Use Create scene on the board at any time. For an older map with the floor shifted into a corner, choose Sync scene to recenter the floor and stations. A 1600 × 1200 workshop map opens through View scene. This lets the GM inspect it before choosing to activate it for players.',
    h('Try this six-lot Advanced layout'),
    table(['Left','Center','Right'],[['Tool Rack','Forge','Anvil'],['Reclamation Station','Library','Open lot']],[.33,.34,.33]),
    'The forge and anvil share an edge. The rack is next to both the forge and the reclamation station. For a weapon, the forge saves 20% including adjacency and the rack saves another 10%. Six hours after tier benefits becomes 4.2 hours. The station grants +2 on a Salvage check.',
    h('Limits and maintenance'),
    'Only shared edges count. Tier and upgrade check bonuses combine into a single circumstance modifier capped at +3. Station time savings apply after the tier reduction and cap at 75%. The 30-minute minimum still applies.',
    'Moving, adding or removing stations updates module-managed tiles. Sync scene repairs missing tiles. Keep custom decorations on separate tiles. Deleting a scene leaves the board intact.',
    tip('Approved projects keep their recorded workshop setup. When you expand a board, check adjacency before starting another job.'));
  for(let i=0;i<UPGRADES.length;i+=8){
    const slice=UPGRADES.slice(i,i+8);
    chapter('stations'+i,'Workshops',i?'Trades and support':'Forge and fine work',slice[0].id,
      'Each station takes one lot. Prices guide GM-approved purchases. Install the station on the board to activate it.',
      table(['Station','Minimum tier','GP','Benefit'],slice.map(u=>[u.name,TIERS[u.tier],u.price,u.description]),[.22,.19,.10,.49]),
      tip('The upgrade menu lists only stations available at the current tier. Carrying the compendium item alone grants no bonus.'));
  }
  chapter('kingmaker','Workshops','Build in a settlement','wood',
    'The optional Kingdom Building, Camping & Weather module provides settlement construction. Enable Kingmaker City Workshops under Workshop Benefits. Each building takes one lot.',
    h('Place a workshop'),
    'Import all five City Workshops NPCs into World Actors once. Leave tokens unlinked. Use the kingdom structure browser to construct the building on a settlement block and pay construction costs there.',
    table(['Workshop','Level','DC','Rank','RP','L','S','O','X'],buildings.sort((a,b)=>a.level-b.level).map(d=>{const c=d.construction;return [d.name.replace(' Workshop',''),d.level,c.dc,ranks[c.skills[0].proficiencyRank-1],c.rp,c.lumber,c.stone,c.ore,c.luxuries];}),[.24,.10,.08,.17,.09,.08,.08,.08,.08]),
    'Rank refers to Industry. RP means kingdom resource points. L, S, O and X stand for Lumber, Stone, Ore and Luxuries. These are homebrew costs.',
    h('Missing city facility'),
    'Check that the block and token are visible, the token fits inside the block, current HP equals maximum HP and Slowed has been removed. The GM approves access and travel. The module never charges kingdom resources itself.',
    tip('The board is linked to the settlement token. Replacing a token with a new document creates a separate workshop. Manual workshop choices remain available.'));
  chapter('help','Support','Troubleshooting','guns',
    h('A workshop or compendium is missing'),
    'Check the installed version in Manage Modules. A GM can open Configure Settings → PF2E Homebrew Rules → Open module tools. Inspect each pack count and use Browse pack to open an entry. A player account cannot manage workshops.',
    table(['Pack','Documents'],manifest.packs.map(pack=>[pack.label,pack.name==='handbook'?'1 journal':String(materials[pack.name])]),[.60,.40]),
    'If a pack shows Missing or Empty, back up the world and reinstall from the release manifest in Setup. Use the release ZIP for manual installation. GitHub source archives do not include the generated handbook.',
    h('A project or sheet fails'),
    'If a project stops during settlement, inspect the item, materials and coin balance before retrying. Use a single GM for settlement. For a sheet error, collect the first exception, module and system versions, and reproduce in a copied world with only required dependencies.',
    tip('Pathmuncher support is gated to 2.0.1. Import into a backup actor first and check features, skills and spells before replacing a live character.'));
  const entries=SETTINGS_GROUPS.flatMap(g=>g.entries);
  for(let i=0;i<entries.length;i+=9){
    const slice=entries.slice(i,i+9);
    chapter('settings'+i,'Settings','Settings '+(i+1)+'–'+(i+slice.length),'tools',
      'Defaults are for a new world. A required parent must also be enabled. A reload applies changed settings.',
      table(['Setting','Default','What it controls'],slice.map(e=>[e.name,typeof e.default==='boolean'?(e.default?'On':'Off'):String(e.default).replaceAll(',',', '),e.hint+(e.parent?' Requires '+entries.find(p=>p.key===e.parent).name+'.':'')]),[.28,.18,.54]));
  }
  return pages;
}
