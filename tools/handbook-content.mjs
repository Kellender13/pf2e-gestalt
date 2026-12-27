import {isCourse} from '../scripts/training.mjs';
import {activities} from '../scripts/downtime.mjs';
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
      ['Dismantle equipment','Enable Salvage and Recover Inventory Materials.'],
      ['Pay with materials','Enable Require Crafting Materials. Crafting Credit is optional.'],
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
  chapter('budgets','Expanded downtime','Set character budgets','library',
    h('Open a new schedule'),
    'Enable Expanded Downtime. As GM, choose Open module tools → Downtime. Set the party location and default days, then expand Individual budgets for the new schedule. Player names appear below each character. Set separate totals even when one player controls several characters.',
    'Leave both fields blank for the party default. Enter 0 days to give no time. Allow up to 365 days total per character. A city day has four periods and a field day has three. Extra periods must be less than a day.',
    table(['City example','Days','Extra','Total periods'],[['Party default of 7 days','Blank','Blank','28'],['Short visit','2','1','9'],['Unavailable','0','0','0'],['Extended stay','9','0','36']],[.40,.17,.15,.28]),
    h('Adjust a running schedule'),
    'Choose Character budgets from the GM downtime dialog or a character’s Downtime panel. Used / total shows periods already booked and the current allowance. Edit the base allowance and save. Carried time is added separately. For example, if 5 periods are booked and the GM assigns 9, the character has 4 left.',
    'Bookings and projects remain intact. Allow enough time for existing full days and income bookings. A partial day can support one income period under the daily limit. Full-day training still costs a complete day.',
    tip('Check Carry over on the current schedule to add unused periods to the next one, even if you end the schedule first. Three unused city periods plus one field day give six periods. Select again for each transfer.'));
  chapter('downtime','Expanded downtime','Plan the party’s downtime','library',
    'Enable Expanded Downtime under PF2E Homebrew Rules. The GM opens module tools → Downtime or uses New schedule from a character’s Downtime button. Select one location and 1–365 consecutive days. For mixed travel, finish one block before starting the next.',
    table(['Location','Periods per day','One week','30 days'],[['City','4','28','120'],['Outside a city','3','21','90']],[.34,.25,.20,.21]),
    h('Choose how to spend your time'),
    'On your sheet choose Downtime, review an activity, name the target and commit whole periods. Projects can span schedules. Each character has a separate budget. Unused periods expire unless the GM selects Carry over. Neither action changes the world clock.',
    'Each project holds one benefit. Use benefit spends it and posts a receipt to active owners and GMs. Apply effects manually. Declare before rolling. Use at most one downtime benefit per check. Benefits cannot be traded, sold or converted into credit. Agree on story rewards and unavailable jobs with the GM.',
    h('Income and crafting'),
    'Limit Earn Income defaults on. Each paid day reserves one period. The ledger excludes full days already booked for other activities. Resolve payment once through your normal rules. The ledger neither awards coins nor blocks outside rolls. A Craft or repair period reserves two hours. Log them separately in your crafting project.',
    tip('A city week gives 28 periods. Spend 7 earning income, 8 on a council brief, 6 building a contact, 4 on archives and 3 rehearsing teamwork. All 28 periods are accounted for.'));
  for(const [area,label,art] of [['city','City projects','scribe'],['field','Beyond the city','wood'],['any','Activities in either location','tools']]){
    chapter('downtime-'+area,'Expanded downtime',label,art,
      'A number is the total periods needed. Variable activities reserve time for rules you resolve separately.',
      table(['Activity','Periods','Result'],activities.filter(a=>a.area===area&&!isCourse(a.id)&&!a.standard).map(a=>[a.name,a.id==='additionalDays'?'Full days':String(a.cost||'Variable'),a.reward]),[.25,.14,.61]),
      tip('Record the subject when you begin. The same subject stays with the project until completion. Story and kingdom effects require GM adjudication.'));
  }
  for(const days of [true,false]){
    chapter(days?'pf2e-days':'pf2e-periods','Expanded downtime',days?'PF2e activities by day':'PF2e activities by period',days?'scribe':'tools',
      days?'Full days use four city periods or three outside. They share the calendar with skill training and paid work. A number indicates a tracked project. Variable means enter the agreed days to reserve.':'Periods are the campaign’s scheduling unit. Check the original action for duration and prerequisites. Repair and Learn a Spell are exploration activities that can also be scheduled between adventures.',
      table(['Activity',days?'Days':'Periods','How to resolve'],activities.filter(a=>a.standard&&a.days===days).map(a=>[a.name,String(a.cost||'Variable'),a.reward]),[.25,.15,.60]),
      days?'On completion, find retraining under Ready benefits and mark it resolved after the GM supervises the replacement. A swap does not grant a second choice. For longer class changes, reserve additional full days.':'Use More PF2e downtime actions to browse additional downtime-tagged actions and owned feats when available. Read the source, choose days or periods, then reserve time. The ledger records the activity by name.',
      tip('Reserve and roll launches one supported native action. Cancelling the subsequent PF2e roll leaves the time reserved. Retry directly on the sheet without booking again.'));
  }
  chapter('training','Expanded downtime','Train your character','library',
    'Choose a skill rank or feat before spending whole days. Training can span schedules. In Ready benefits, choose Use benefit. An eligible substitute cannot cost more than the completed training. You may hold one completed course of each type.',
    table(['Course','Cost','Sheet benefit'],activities.filter(a=>isCourse(a.id)).map(a=>[a.name,['skillTraining','featTraining'].includes(a.id)?a.cost+'+ days':a.cost+' periods',a.reward]),[.24,.19,.57]),
    h('Approve a specific feat'),
    'Select a feat from the PF2e Feats compendium and click Request GM approval. The active GM gets a popup showing the character, feat, level, rarity and prerequisites. Inspect feat opens its sheet. Use Review feat request in the whispered chat card to return later. The GM checks access and prerequisites.',
    'Approval adds that exact bonus feat. A declined request leaves the course ready for a new selection. If the GM is offline, review the whispered card after logging in.',
    h('Durations and stacking'),
    'Skills and languages use permanent effects. Removing them removes the training. Focused practice and Temporary ability each allow one active effect for 30 days of Foundry world time from redemption.',
    tip('Opening or ending a downtime schedule does not advance world time. Advance the Foundry calendar for a 30-day kingdom turn. PF2e handles circumstance bonus stacking.'));
  chapter('training-days','Expanded downtime','Reserve full training days','scribe',
    'A full day costs all four city periods or all three outside. You cannot reserve a training day and also book a paid day for that date. The ledger fits other activities into remaining periods. Training progress carries into later schedules, even if the location changes.',
    table(['Target rank','Minimum level','Training days'],[['Trained','1','40'],['Expert','3','80'],['Master','7','120'],['Legendary','15','160']],[.40,.30,.30]),
    'Each purchase advances one rank. An untrained character needs a total of 400 days to reach Legendary, subject to level requirements.',
    table(['Feat level','1','2','5','10','15','20'],[['Full days','80','90','120','170','220','270']],[.22,.13,.13,.13,.13,.13,.13]),
    'Example: after reserving five training days in a city week, eight periods remain and at most two of those are paid periods under the income limit. In the wilderness the same five days leave six periods.',
    tip('Existing completed courses retain their eligibility. Unfinished v1.7 skill and feat courses convert four old periods into one day, rounding up because older records lack location data. Pick a target when resuming.'));
  chapter('borrowed','Expanded downtime','Borrow a magic ability','runes',
    'Finish Temporary ability for 20 periods. Select it under Ready benefits and choose Use benefit. Either apply a built-in technique or choose Borrow magic ability. Both use the same 30-day slot.',
    h('Select a source and recipient'),
    'Search carried items, world items or an accessible Item compendium. A weapon supplies one weapon ability, armor supplies one armor ability, and shields match shields. Other equipment must have matching usage. Choose a different host and keep it equipped and invested when required.',
    'For a Construct Innovation the GM first opens Downtime on the inventor and chooses Link construct. Select the construct’s separate actor. A user with edit access to both sheets can apply armor or weapon abilities to it. Pick a strike for a weapon rune when available. The inventor tracks the assignment while the construct receives the effect.',
    h('Automatic and manual abilities'),
    'The menu labels supported passive rules and property runes. For an activation or unsupported power, name one ability and follow the linked source manually, including frequency, costs and restrictions. The source and permanent item data remain unchanged.',
    tip('Built-in options include Climb or Swim Speed 10 feet, +5 feet land Speed, scent, low-light vision, darkvision and resistance 3 to acid, cold, electricity, fire, force, mental, poison or sonic damage.'));
  chapter('projects','Crafting','From formula to finished item','anvil',
    'The GM manages projects on the character’s Advanced Crafting sheet. Owners can inspect progress. Use one GM editor per transaction.',
    h('1   Approve the project'),
    'Choose New project. Paste the UUID of a world or compendium item. Select quantity, formula, workshop and project type. Verify feats, tools, access and batch size. The item cannot exceed the crafter’s level. Levels 9–15 require Master and levels 16+ require Legendary.',
    h('2   Log hours and roll'),
    table(['Rank','With formula','Without','Base price'],ranks.map((r,i)=>[r,[8,6,4,2][i]+' h',[16,12,8,4][i]+' h',[75,70,65,60][i]+'%']),[.24,.29,.23,.24]),
    'These times assume accelerated crafting and the formula benefit. Familiarity halves time four levels below the crafter and quarters it eight levels below. Minimum time is 30 minutes.',
    h('3   Complete or continue working'),
    'Roll against the item-level DC. Failure resets fabrication hours. With material loss enabled, critical failure adds 2.5% of retail to the bill, even if abandoned. Select Pay loss with credit to settle it early or choose credit when cancelling. Success allows completion or optional extra work.',
    tip('Each extra eight hours removes five percentage points, down to 50% before the critical discount. The final price rounds up to a whole copper piece.'));
  chapter('payment','Crafting','Pay with materials and coins','gems',
    'Pay with coins leaves materials and credit untouched. The module checks the inventory balance after making change and before granting the item. If verification fails, check the coin stacks before retrying. The setting controls the material option on paid Craft cards and advanced projects.',
    h('1   Match inventory goods'),
    'The material requirement is half the listed price, capped at the amount due. Matching goods count toward the price. Generic Crafting Material covers any shortage at 1 cp per unit. The material option stops if required goods are missing. Backpacks and other containers on the character count. Separate actors and party stashes do not.',
    h('2   Review the remaining price'),
    'Choose Use materials on the Craft card. When Crafting Credit is enabled, enter optional additional credit in copper pieces. Leave it at zero to use coins for the remainder. Confirm the exact stacks and total before paying.',
    table(['Example','Full price','Half price'],[['Listed price','20 GP','20 GP'],['Materials required','10 GP','10 GP'],['Optional extra credit','3 GP','0 GP'],['Remaining coins','7 GP','0 GP']],[.45,.28,.27]),
    'With the requirement off, Apply credit uses your GP limit to calculate recipe shares. Matching ingredients come first, then generic material and stored credit. Review the coin cost for any shortage. Use coins for templates needing spell selection.',
    tip('Each unit can pay once. Extra value from a required unit returns as a partial material. Change from optional item-backed credit returns as generic stock.'));
  chapter('salvage','Crafting','Salvage and recovery','salvage',
    h('Prepare the item'),
    'Enable Salvage. Characters must be at least Trained in Crafting. Right-click gear and choose Crafting… → Salvage, or use Crafting → Salvage. If no native menu opens, use Open item or Crafting… in the backup menu. Shift-right-click skips module actions. Unequip the item, empty containers and remove attachments and prototypes.',
    'Choose a quantity. The active workshop’s Reclamation Station is selected when available. It grants +1, or +2 beside an Organized Tool Rack. Review the Crafting DC and returns, then confirm permanent destruction.',
    table(['Result','Recovery','40 GP eligible'],[['Critical success','100%','40 GP'],['Success','75%','30 GP'],['Failure','50%','20 GP'],['Critical failure','0%','0 GP']],[.39,.31,.30]),
    'The basis is capped at recorded crafting cost when available. All resolved results destroy the selected quantity. Canceling the roll consumes nothing.',
    h('Optional GM approval'),
    'Enable Require GM Approval for Salvage. The player sends a whispered request. The active GM checks the item, then chooses Approve and roll or Decline. The roll uses the character’s Crafting statistic. Changed details require a new preview.',
    tip('Recover Inventory Materials adds to matching stacks, including those in bags. Each remainder rounds up to a whole unit. The receipt shows actual returns.'));
  chapter('components','Crafting','Recover and attach runes and ingots','tools',
    h('What survives salvage'),
    'Each resolved Salvage roll returns all installed runes and one ingot for each special-material item, even on a critical failure. The ingot retains the material and grade. Temporary effects are excluded. Canceling the roll returns nothing and keeps the item.',
    'The roll applies to the base item price, capped by recorded crafting cost. Specific magic items with built-in components have no separate base payout. Runes retain PF2e Equipment names, artwork and prices. Unmatched runes stop salvage before rolling. Ingots have no resale value.',
    h('Install a component'),
    'Under Companions & Equipment, Attach Runes and Ingots defaults on. Open one identified weapon, suit of armor or shield. On Details, select a Rune or ingot, click Attach and confirm. This uses one unit. Split target stacks first.',
    'Install potency before adding property runes. Occupied slots, duplicate runes, specific magic targets and incompatible grades are excluded. Recognized PF2e inventory runes and ingots also work. Ungraded standard ingots use standard grade.',
    tip('For v1.12.0 placeholders, open Details on a single weapon, armor or shield and confirm Repair salvaged runes. Quantities and containers stay intact. Renamed placeholders are skipped.'));
  chapter('recipes','Crafting','Read and customize a recipe','tools',
    'Open Crafting → Material recipes. Search by item or ingredient and enter a quantity. The database reads the installed standard equipment pack. Right-click owned gear to check its specific recipe, including its recorded cost.',
    h('Shares of material value'),
    table(['Item','Primary','Other materials'],[['Full plate','80% steel','15% leather, 5% padding'],['Steel sword','85% steel','15% leather'],['Longbow','70% wood','20% cordage, 10% leather'],['Firearm','50% steel','25% wood, 25% mechanical parts'],['Clockwork device','60% parts','25% gears, 15% fittings'],['Unclassified gear','100% generic','No secondary material']],[.30,.27,.43]),
    'For 20 GP of full plate, the crafting requirement is 10 GP. Bring 8 GP of Steel Billets, 1.50 GP of Tanned Leather and 0.50 GP of Felt Padding. Salvaging at 75% of 20 GP yields 12 GP of steel, 2.25 GP of leather and 0.75 GP of padding.',
    h('Change a recipe'),
    'As GM, enable Salvage and choose Manage recipes. Browse the standard list or select an inventory template. Set the second and third percentages. The first material gets the remainder, including rounding. Review all four salvage rates before saving.',
    tip('These are homebrew estimates. They do not confer special material properties or replace formula, feat or proficiency requirements.'));
  chapter('materials','Crafting','Find, carry and sell materials','leather',
    'Drag goods from Crafting Materials into inventory. With Enable Crafting Credit active, their value appears in the Crafting tab. Select View materials to inspect the stacks or Manage credit as GM.',
    table(['Inventory event','Credit','Money'],[['Receive two Steel Billets','+2 GP','Unchanged'],['Transfer one to an ally','−1 GP','Unchanged'],['Sell the last billet','−1 GP','Agreed sale price']],[.44,.24,.32]),
    h('Foraging and discoveries'),
    'With Item-backed Crafting Credit enabled, GMs can award an ingredient or Generic Crafting Material by value. Convert stored credit turns an older balance into inventory stock. The same value is never deposited twice.',
    h('Kris’s Trade Goods'),
    'Activate the optional PF2e edition and enable its Crafting Credit setting. Search Material recipes → Kris’s Trade Goods by name or ingredient. Open the original entry to see its artwork and details. Steel, Tannin Leather and Wool can supply a plate recipe.',
    'Recognized goods use their own prices. Salvage prefers mapped whole trade goods and rounds any leftover value up to whole units of module stock. Other eligible treasure can pay optional credit. Armaments and coinage are excluded.',
    tip('Sell All Treasure includes crafting stock. Move goods you want to keep before selling. Disabling the integration removes Kris’s goods from the balance until re-enabled.'));
  chapter('research','Invention','Research and prototypes','clockwork',
    'Enable Research & Invention. Choose the experimental design when approving a project and log the required research hours before each check. Here RP means research points.',
    table(['Complexity','RP goal','DC adjustment'],COMPLEXITY.map(([rp,dc],i)=>['Stage '+(i+1),rp,'+'+dc]),[.4,.25,.35]),
    'Critical failure loses 1 RP, to a minimum of zero. Failure adds nothing. Success adds 1 RP and critical success adds 2. After research, fabricate the design and complete any required field test or refinement.',
    h('Inventor options'),
    'Engineering Speed saves 25% of the time, increasing to 50% at level 7. Rapid Development adds 1 RP on a successful research check from level 3. Prototype capacity rises from one to two to three at levels 1, 7 and 15.',
    'At level 19, Genius Inventor can upgrade one successful research or refinement roll per world day. Install an eligible fabricated prototype on a GM-approved host. Uninstall it before dismantling either item.',
    tip('Use Reverse engineer to study one item and add a learned formula to the character’s Crafting tab.'));
  chapter('reverse-engineering','Crafting','Reverse engineering','tools',
    'Enable Reverse Engineering in its own settings group. On an owned character trained in Crafting, choose Crafting → Reverse engineer or right-click an identified inventory item and select Crafting… → Reverse engineer. Review the source, DC and outcomes before confirming. This works independently of Salvage, Research and Advanced Crafting.',
    table(['Crafting result','Item','Formula','Recovery'],[
      ['Critical Success','Kept','Learned','None'],
      ['Success','Destroyed','Learned','100% recipe materials'],
      ['Failure','Destroyed','Learned','None'],
      ['Critical Failure','Destroyed','None','50% generic material']
    ],[.29,.20,.17,.34]),
    'Roll directly as the player. Only a custom item without a linked source needs GM assistance when the player cannot create the required world Item template.',
    'A check studies one unit. Unequip it, empty containers and detach modifications or prototypes first. Normal item level and proficiency requirements apply. Cancelling the roll leaves the item untouched.',
    'Learned formulas appear on the Crafting tab. Enabled advanced projects also recognize them. A linked compendium or world Item supplies the formula. When no link exists, learning creates a world Item template readable by current character owners. Retain it so the formula still opens.',
    'The return uses one unit’s value, capped at its recorded crafting cost when available. Success follows the recipe split. Critical failure gives only Generic Crafting Material, rounded down to copper. Neither outcome awards coins or a second credit balance.',
    tip('A 20 gp item with no paid-cost record returns 20 gp in matching materials on success or 10 gp in generic stock on critical failure.'));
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
    tip('The combined bonus caps at +3. Project checks use their approved workshop. Repair and Salvage have separate rules. Enable Standard crafting time integration to adjust extra downtime days. Credit spending remains optional.'));
  chapter('station-options','Workshops','Choose workstation rules','blades',
    'Under Advanced Crafting & Invention → Workshops, enable Workshop Boards & Scenes. The six options below start off. Save and reload. Choose an Active Workshop for native Craft cards or approve a named board with Workshop Benefits for advanced projects.',
    h('Upgrade tiers'),
    'Select an occupied lot, choose its station tier and click Set station tier. Moving keeps the tier. Removing resets it. Without this switch all stations use Basic effects. The GM manages upgrade prices.',
    table(['Station','Materials','Recovery','Extra speed','Quality unlock'],[
      ['Basic','5%','+5 points','0 points','Workshop Fitted'],
      ['Expert','10%','+10 points','5 points','Tempered Finish'],
      ['Master','15%','+15 points','10 points','Service Panels'],
      ['Legendary','20%','+20 points','15 points','Failsafe Assembly']],[.17,.16,.17,.18,.32]),
    'Material efficiency uses the best matching production station once. It reduces material or credit checkout and the advanced project price. Native coin buttons and loss charges keep their normal prices.',
    'Salvage efficiency requires a Reclamation Station. Critical failure stays unchanged. Other results cap at 100%.',
    'Quality improvements adds options on critical equipment projects with Equipment Quality enabled. Both station and crafter rank must qualify. Fitted adds 10% HP and Tempered adds 1 Hardness where applicable. Track Service Panels and Failsafe manually using their item descriptions.',
    'Workshop bonus breakdown lists station contributions on Craft cards. Standard crafting time integration multiplies extra days by the facility factor and then the station reduction, rounding up to whole days. Log calendar time separately.',
    tip('An Advanced workshop with a forge beside an anvil turns 10 extra days into 6. The facility gives a 0.75 multiplier and the forge saves 20%.'));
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
