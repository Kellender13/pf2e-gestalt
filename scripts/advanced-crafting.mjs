import {pay,refund} from './coin-payment.mjs';
import {GENERIC,portions,describeParts,sources,grantStock} from './materials.mjs';
import {recipeFor,trainedCrafter} from './salvage.mjs';
import {materialPrice,stationEffects,stationSummary,facilities,openWorkshops} from './workshops.mjs';

import { reviewLoss, awardCredit, materialUnit, paymentLocks as locks, receipt, purchasePlan, balanceOf, consumeStock } from './credit.mjs';
import { MODULE_ID } from './constants.mjs';
import { settingActive as enabled } from './settings.mjs';
import { variantControls } from './sheet-controls.mjs';

// Store amounts as integer copper pieces; no intermediate rounding.
const DC = [14,15,16,18,19,20,22,23,24,26,27,28,30,31,32,34,35,36,38,39,40,42,44,46,48,50];
export const COMPLEXITY = [[1,0],[3,2],[5,5],[8,5],[12,10]];
export const WORKSHOPS = [[0,1],[0,1],[1,1],[1,.75],[2,.75],[2,.5]];
export function craftCost(cp, rank, days=0, critical=false, proficiencyPricing=true) {
  if (!Number.isSafeInteger(cp) || cp<0 || !Number.isInteger(rank) || rank<1 || rank>4 || !Number.isInteger(days) || days<0) throw Error('Invalid crafting estimate');
  return Math.ceil(cp * Math.max(50, (proficiencyPricing?[75,70,65,60][rank-1]:100)-5*days) / (critical?200:100));
}
export function craftHours(rank, level, itemLevel, formula, inventor=false, workshop=0, options={}) {
  if (!Number.isInteger(rank)||rank<1||rank>4||!WORKSHOPS[workshop]) throw Error('Invalid crafting requirements');
  const difference=level-itemLevel;
  return Math.max(.5,(options.accelerated===false?8:[8,6,4,2][rank-1])*(formula&&options.formulaSpeed!==false?1:2)*(options.familiarity===false?1:difference>=8?.25:difference>=4?.5:1)*(inventor?(level>=7?.5:.75):1)*(options.workshopTime===false?1:WORKSHOPS[workshop][1]));
}
export function researchProgress(points, outcome, inventor=false) {
  return Math.max(0,points+([ -1,0,1,2 ][outcome]??0)+(inventor&&outcome>=2?1:0));
}
export function salvageValue(cp,outcome,paid=null) {
  if (!Number.isSafeInteger(cp)||cp<0||![0,1,2,3].includes(outcome)) throw Error('Invalid salvage estimate');
  return Math.floor(Math.min(cp,paid===null?cp:Math.max(0,paid))*[0,.5,.75,1][outcome]);
}
export const QUALITY = [
  ['Reinforced',1,'Item HP +20% (where applicable).'],
  ['Precision Machined',1,'+1 circumstance bonus to Repair checks on this item.'],
  ['Ergonomic',1,'+1 circumstance bonus to checks to conceal this item.'],
  ['Weatherproof',1,'Resists ordinary environmental deterioration.'],
  ['Lightweight',2,'Reduce Bulk by one step, minimum light.'],
  ['Hardened',2,'Hardness +1.'],
  ['Quick Maintenance',2,'Half Repair time, minimum one action.'],
  ['Self-Maintaining',3,'Once per day restore 20 item HP during 10 minutes.'],
  ['Efficient Mechanism',3,'Once per day draw or stow as a free action on your turn.'],
  ['Adaptive Construction',3,'Ten minutes to switch between two GM-approved physical damage types.'],
  ['Indestructible Design',4,'Once per day prevent reduction to 0 HP, leaving 1 HP.'],
  ['Perfect Balance',4,'Once per day reroll a failed Athletics maneuver using an existing weapon maneuver trait; fortune.'],
  ['Modular Construction',4,'Once per day reconfigure an approved installed module in ten minutes.']
];
export const CATALOG = [
  ['kinetic-recovery','Kinetic Recovery System',4,80,'Advanced modification (3 RP). Once per day immediately after firing the host weapon, Step as a free action.'],
  ['reactive-harness','Reactive Riding Harness',3,50,'Advanced modification (3 RP). Once per day as a reaction when attempting a save against being forcibly dismounted, gain a +2 circumstance bonus to that save.'],
  ['universal-tools','Universal Tool Assembly',1,15,'Minor modification (1 RP). Deploy as one chosen set of artisan or repair tools; choose the toolkit when creating this item.'],
  ['aether-capacitor','Emergency Aether Capacitor',6,250,'Experimental invention (5 RP). Once per day as a reaction to energy damage, gain resistance equal to half your level (rounded down) against that triggering damage.'],
  ['portable-fabricator','Portable Fabricator',8,500,'Revolutionary invention (8 RP). A portable workshop for GM-approved field projects; does not waive raw materials, feats or other requirements.'],
  ['arcane-core','Arcane Core',0,1,'Harvested component. GM assigns actual material credit and applicable requirements.'],
  ['elemental-essence','Elemental Essence',0,1,'Harvested component. GM assigns actual material credit and applicable requirements.'],
  ['dragonhide','Dragonhide Component',0,1,'Harvested component; does not by itself satisfy precious-material rules.'],
  ['draconic-bone','Draconic Bone',0,1,'Harvested component for reinforced equipment.'],
  ['charged-crystal','Charged Crystal',0,1,'Harvested component for arcane devices.'],
  ['clockwork-assembly','Clockwork Assembly',0,1,'Harvested component for mechanical devices.'],
  ['phase-filament','Phase Filament',0,1,'Harvested component for concealment or teleportation devices.'],
  ['alchemical-gland','Alchemical Gland',0,1,'Harvested component for poison and alchemical projects.'],
  ['field-toolkit','Field Crafting Toolkit',1,10,'Permits appropriate basic field crafting; GM adjudicates suitability.'],
  ['precision-tools','Precision Machinist Tools',3,50,'Specialized workshop tools; workshop bonuses require an approved facility.'],
  ['arcane-test-bench','Arcane Test Bench',5,150,'Stationary testing tools for a specialized or advanced workshop.'],
  ['calibration-kit','Instrument Calibration Kit',4,90,'Tools for calibration and refinement of experimental devices.']
];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gp=cp=>(cp/100).toFixed(2)+' gp';
const clone=value=>JSON.parse(JSON.stringify(value));
const integer=(v,min,max)=>{const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw Error('Invalid number');return n;};

const physicalTypes=['ammo','ammunition','book','armor','weapon','equipment','consumable','shield','treasure','backpack'];
const rankOf=a=>Number(a.skills?.crafting?.rank??a.system?.skills?.crafting?.rank??0);
const inventor=a=>enabled('craftInventor')&&a.itemTypes.class.some(c=>c.slug==='inventor'||c.system?.slug==='inventor');
const projectPrice=p=>enabled('craftWorkshops')?materialPrice(p.retail,p.upgrades):p.retail;
const projectCost=p=>craftCost(projectPrice(p),p.rank,enabled('craftExtraWork')?p.days:0,p.critical&&enabled('craftCriticalDiscount'),enabled('craftProficiencyPricing'));
const fabricationNext=p=>p.complexity<0?'payment':enabled('craftFieldTesting')?'fieldTest':enabled('craftRefinement')?'refinement':'payment';
const getState=a=>clone(a.getFlag(MODULE_ID,'craftProjects')??{projects:[],credit:0,designs:[]});
const save=(a,s)=>a.setFlag(MODULE_ID,'craftProjects',s);
function requireGM(actor) {
  if(!enabled('advancedCrafting')||!game.user.isGM||!actor?.isOwner||actor.type!=='character')throw Error('Advanced Crafting requires an enabled world setting and an authorized GM.');
}
async function locked(actor,fn,authorize=requireGM) {
  authorize(actor);
  if(locks.has(actor.uuid))throw Error('A crafting operation is already running.');
  locks.add(actor.uuid);try{return await fn(getState(actor));}finally{locks.delete(actor.uuid);}
}
function priceCP(item,quantity=1) {
  const price=item.price??item.system.price;
  const v=price?.value??price;
  const per=Number(price?.per??1);
  const cp=Number(v?.pp??0)*1000+Number(v?.gp??0)*100+Number(v?.sp??0)*10+Number(v?.cp??0);
  if(!Number.isFinite(cp)||cp<0||!Number.isFinite(per)||per<=0)throw Error('Invalid item price');
  return Math.ceil(cp*quantity/per);
}
function checkItem(actor,item) {
  if(materialUnit(item))throw Error('Material currency cannot be manufactured.');
  const rank=rankOf(actor),level=Number(item.level??item.system?.level?.value);
  if(!physicalTypes.includes(item.type)||!Number.isInteger(level)||level<0||level>actor.level||rank<1)throw Error('Item level or crafting proficiency is not eligible.');
  if(item.isCurrency||item.system?.stackGroup==='coins'||item.system?.temporary)throw Error('Currency and temporary items cannot be crafted or salvaged.');
  if(rank<(level>=16?4:level>=9?3:1))throw Error('Crafting proficiency is too low for the item level.');
  return {rank,level};
}
function projectDetails(p,research=false){
  if(!enabled('workshopDetails')||!enabled('craftWorkshops')||!p?.city)return '';
  const check=enabled('craftWorkshopCheck'),time=enabled('craftWorkshopTime');
  const stats=p.upgrades;
  const labels=[esc(p.city.label)];
  const [base,mult]=WORKSHOPS[p.workshop];
  if(check)labels.push('Base +'+base+' · Combined +'+Math.min(3,base+((research?stats?.research:stats?.check)??0))+' circumstance');
  if(time)labels.push('Time ×'+mult);
  if(research){
    if(stats?.research&&(check||time))labels.push('Research Library'+(check?' +1':'')+(time?' −'+(stats.researchTime??20)+'% time':''));
    if(stats?.rpApplied)labels.push('Library and Power Core −1 RP');
  }else labels.push(stationSummary(stats,{check,time,quality:enabled('craftQuality')&&enabled('workshopQuality')&&p.source.type!=='consumable'}));
  return labels.filter(Boolean).join(' · ');
}
async function roll(actor,dc,label,workshop=0,extra=0,project) {
  const details=projectDetails(project,project?.phase!=='fabrication');
  if(details)label+=' · '+details;
  const stat=actor.skills?.crafting;
  const check=stat?.check??stat;
  if(!check?.roll)throw Error('Native Crafting statistic unavailable.');
  const bonus=enabled('craftWorkshopCheck')?Math.min(3,WORKSHOPS[workshop][0]+extra):0;
  // PF2e applies degree adjustments, natural 1/20 and the actor's native modifiers.
  const modifiers=bonus?[new game.pf2e.Modifier({label:'Crafting workshop',modifier:bonus,type:'circumstance'})]:[];
  const result=await check.roll({dc:{value:dc},label,extraRollOptions:['action:craft','hbr:project'],modifiers});
  if(!result)return null;
  if(![0,1,2,3].includes(result.degreeOfSuccess))throw Error('Crafting check did not return a degree of success.');
  return result.degreeOfSuccess;
}
function target(s,id) {
  const p=s.projects.find(x=>x.id===id);
  if(!p)throw Error('Project no longer exists.');
  return p;
}
function assertPhase(p,phase) {if(p.phase!==phase)throw Error('Project is not ready for this operation.');}
export async function startProject(actor,{uuid,quantity=1,formula=false,workshop=0,dcAdjustment=0,complexity=-1,researchInstitute=false}) {
  return locked(actor,async s=>{
    const item=await fromUuid(uuid);
    if(!item||item.actor||!item.system)throw Error('Use a world or compendium item UUID, not an owned item.');
    const {rank,level}=checkItem(actor,item);
    let city=null;
    if(/^(city|shop):/.test(String(workshop))){
      if(!enabled('craftWorkshops'))throw Error('Workshop benefits disabled.');
      city=facilities().find(c=>c.key===workshop);
      if(!city)throw Error('That workshop is no longer available. Reopen the project dialog.');
      workshop=city.tier;
    }
    quantity=integer(quantity,1,1000);workshop=enabled('craftWorkshops')?integer(workshop,0,5):0;
    complexity=integer(complexity,-1,4);
    if(complexity>=0&&!enabled('craftResearch'))throw Error('Research is disabled.');
    const source=item.toObject();delete source._id;
    if(uuid.startsWith('Compendium.'))source._stats={...source._stats,compendiumSource:uuid};
    if(item.contents?.size||item.contents?.length||item.subitems?.length)throw Error('Choose an empty item without attached subitems.');
    source.system.quantity=quantity;
    if(source.system.containerId!==undefined)source.system.containerId=null;
    if(source.system.equipped){source.system.equipped.carryType='worn';source.system.equipped.handsHeld=0;source.system.equipped.invested=null;}
    const known=s.designs.includes(uuid)||formulas(actor).some(f=>f.uuid===uuid);formula=Boolean(formula||known);
    const catalogIndex=CATALOG.slice(0,5).findIndex(row=>row[0]===item.getFlag?.(MODULE_ID,'craftCatalogSlug'));
    if(catalogIndex>=0&&!known&&enabled('craftResearch'))complexity=Math.max(complexity,[1,1,0,2,3][catalogIndex]);
    const eng=inventor(actor), retail=priceCP(item,quantity);
    if(retail<=0)throw Error('Set a positive market price on the source item first.');
    const upgrades=city?.layout?stationEffects(city,item):null;
    const p={upgrades,id:foundry.utils.randomID(),uuid,name:item.name,source,rank,level,quantity,retail,formula,workshop,city,eng,
      hours:craftHours(rank,actor.level,level,formula,eng&&enabled('craftInventorSpeed'),workshop,{accelerated:enabled('craftAccelerated'),familiarity:enabled('craftFamiliarity'),formulaSpeed:enabled('craftFormulaSpeed'),workshopTime:enabled('craftWorkshopTime')}),worked:0,days:0,rp:0,researchWorked:0,complexity,
      researchTime:Math.max(.5,2*(eng&&enabled('craftInventorSpeed')?(actor.level>=7?.5:.75):1)*(enabled('craftWorkshopTime')?WORKSHOPS[workshop][1]:1)),
      rpGoal:complexity<0?0:Math.max(1,COMPLEXITY[complexity][0]-(enabled('craftResearchInstitute')&&researchInstitute?1:0)),
      dc:DC[level]+integer(dcAdjustment,-10,10),phase:complexity<0?'fabrication':'research',loss:0,critical:false};
    if(upgrades){
      if(enabled('craftWorkshopTime')){
        p.hours=Math.max(.5,p.hours*(100-upgrades.time)/100);
        if(upgrades.research)p.researchTime=Math.max(.5,p.researchTime*(100-upgrades.researchTime)/100);
      }
      if(p.rpGoal&&upgrades.rp&&enabled('craftResearchInstitute')&&!researchInstitute&&p.rpGoal>1){p.rpGoal--;upgrades.rpApplied=true;}
      const active=projectDetails(p)||upgrades.names.map(esc).join(', ')||'No matching production stations';
      const bonus=enabled('craftWorkshopCheck')?Math.min(3,WORKSHOPS[workshop][0]+upgrades.check):0;
      if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Approve workshop benefits'},
        content:'<p>'+esc(city.label)+'</p><p>'+active+'</p><p>Fabrication +'+bonus+' · '+p.hours.toFixed(2)+' hours</p>'+
          (p.rpGoal?'<p>Research '+p.rpGoal+' RP · '+p.researchTime.toFixed(2)+' hours per check</p>':''),
        rejectClose:false}))return;
      const current=facilities().find(r=>r.key===city.key);
      if(!current||current.tier!==city.tier||JSON.stringify([current.layout,current.grades])!==JSON.stringify([city.layout,city.grades]))throw Error('Workshop changed. Review it again.');
    }
    s.projects.push(p);await save(actor,s);return p;
  });
}
export async function workProject(actor,id,hours) {
  return locked(actor,async s=>{
    const p=target(s,id);hours=Number(hours);
    if(!Number.isFinite(hours)||hours<=0||hours>24)throw Error('Enter between 0 and 24 work hours.');
    if(p.phase==='research')p.researchWorked=Math.min(p.researchTime,p.researchWorked+hours);
    else if(p.phase==='fabrication'||p.phase==='refinement')p.worked=Math.min(p.phase==='refinement'?p.researchTime:p.hours,p.worked+hours);
    else if(p.phase==='payment'&&enabled('craftExtraWork')) {
      p.extraHours=(p.extraHours??0)+hours;
      p.days=Math.min(10,Math.floor(p.extraHours/8));
    } else throw Error('No work can be logged in this phase.');
    await save(actor,s);
  });
}
export async function checkProject(actor,id,{genius=false}={}) {
  return locked(actor,async s=>{
    const p=target(s,id);
    const promote=outcome=>{
      const day=Math.floor(Number(game.time?.worldTime??0)/86400);
      if(genius&&outcome===2&&p.eng&&enabled('craftInventorGenius')&&actor.level>=19&&s.geniusDay!==day){s.geniusDay=day;ui.notifications.info('Genius Inventor upgrades this success to critical success.');return 3;}
      return outcome;
    };
    if(p.phase==='research') {
      if(p.researchWorked<p.researchTime)throw Error('Complete the research hours first.');
      const outcome=await roll(actor,p.dc+COMPLEXITY[p.complexity][1],'Research: '+p.name,p.workshop,p.upgrades?.research,p);
      if(outcome===null)return;
      p.rp=researchProgress(p.rp,promote(outcome),p.eng&&enabled('craftInventorResearch')&&actor.level>=3);
      p.researchWorked=0;if(p.rp>=p.rpGoal)p.phase='fabrication';
    } else if(p.phase==='fabrication') {
      if(p.worked<p.hours)throw Error('Complete the crafting hours first.');
      const outcome=await roll(actor,p.dc,'Fabricate: '+p.name,p.workshop,p.upgrades?.check,p);
      if(outcome===null)return;
      p.worked=0;
      if(outcome===0&&enabled('craftFailureLoss'))p.loss+=Math.ceil(p.retail*.025);
      if(outcome>=2){p.critical=outcome===3;p.phase=fabricationNext(p);}
    } else if(p.phase==='refinement') {
      if(p.worked<p.researchTime)throw Error('Complete the refinement hours first.');
      const outcome=await roll(actor,p.dc,'Refine: '+p.name,p.workshop,p.upgrades?.research,p);
      if(outcome===null)return;
      p.worked=0;
      if(promote(outcome)>=2)p.phase='payment';
      else if(outcome===0&&enabled('craftFieldTesting'))p.phase='fieldTest';
    } else throw Error('This project is not ready for a check.');
    await save(actor,s);
    await postProject(actor,p);
  });
}
export async function fieldTest(actor,id) {
  return locked(actor,async s=>{const p=target(s,id);assertPhase(p,'fieldTest');p.phase=enabled('craftRefinement')?'refinement':'payment';p.worked=0;await save(actor,s);await postProject(actor,p);});
}
export function qualityOptions(p){
  if(!enabled('workshopQuality')||!enabled('craftWorkshops')||!p.upgrades?.best)return QUALITY;
  return [...QUALITY,...[
    ['Workshop Fitted',1,'Increase maximum item HP by 10% where applicable.'],
    ['Tempered Finish',2,'Increase item Hardness by 1 where applicable.'],
    ['Service Panels',3,'Once per day Repair this item in one minute.'],
    ['Failsafe Assembly',4,'Once per day ignore the broken condition for one minute unless destroyed.']
  ].slice(0,p.upgrades.best)];
}
function qualitySelection(p,keys) {
  if(!enabled('craftQuality')||!p.critical||p.source.type==='consumable')return [];
  const unique=[...new Set(keys??[])], choices=unique.map(name=>qualityOptions(p).find(q=>q[0]===name));
  if(choices.some(q=>!q||q[1]>p.rank)||choices.length>(p.rank>=3?2:1))throw Error('Invalid craftsmanship properties.');
  if(p.rank===3&&choices.length===2&&choices.some(q=>q[1]>1))throw Error('Masterwork: choose two minor or one higher property.');
  if(p.rank===4&&choices.filter(q=>q[1]===4).length>1)throw Error('Only one legendary property allowed.');
  return choices;
}
export async function completeProject(actor,id,{properties=[],useCredit=false,coinsOnly=false,amount,expectedPlan,expectedTotal}={}) {
  return locked(actor,async s=>{
    const p=target(s,id);assertPhase(p,'payment');
    const selections=qualitySelection(p,properties);
    const cost=projectCost(p), total=cost+p.loss;
    if(expectedTotal!==undefined&&expectedTotal!==total)throw Error('Price changed. Review payment again.');
    if(useCredit&&!enabled('craftSalvage'))throw Error('Crafting Credit is disabled.');
    const balance=balanceOf(actor,s);
    const base=!coinsOnly&&useCredit&&amount===undefined?purchasePlan(actor,s,p.source,projectPrice(p),total):null;
    const {credit,coins,plan,required}=purchasePlan(actor,s,p.source,projectPrice(p),total,!coinsOnly&&useCredit?(amount??base.max??Math.min(balance,total)):0,coinsOnly);
    if(expectedPlan&&expectedPlan!==plan.key)throw Error('Credit changed. Review payment again.');
    const source=clone(p.source);
    // Use the module's actual paid cost for provenance; PF2e's ordinary sell action is not intercepted.
    source.flags??={};source.flags[MODULE_ID]??={};
    source.flags[MODULE_ID].crafted={paid:cost,retail:p.retail,quantity:p.quantity,projectId:p.id,quality:selections.map(q=>q[0])};
    // Direct item data changes are safe for applicable ordinary items; derived material statistics may override them.
    if(selections.some(q=>q[0]==='Workshop Fitted')&&source.system.hp?.max>0){const hp=source.system.hp;hp.max=Math.ceil(hp.max*1.1);hp.value=hp.max;}
    if(selections.some(q=>q[0]==='Tempered Finish')&&Number.isFinite(source.system.hardness))source.system.hardness+=1;
    if(selections.some(q=>q[0]==='Reinforced')&&source.system.hp?.max>0){const hp=source.system.hp;hp.max=Math.ceil(hp.max*1.2);hp.value=hp.max;}
    if(selections.some(q=>q[0]==='Hardened')&&Number.isFinite(source.system.hardness))source.system.hardness+=1;
    if(selections.some(q=>q[0]==='Lightweight')&&source.system.bulk?.value>1)source.system.bulk.value=Math.max(1,source.system.bulk.value-10);
    if(selections.length)source.system.description.value=(source.system.description.value??'')+( '<hr><p><strong>Craftsmanship:</strong></p><ul>'+selections.map(q=>'<li>'+esc(q[0])+': '+esc(q[2])+'</li>').join('')+'</ul>');
    // Store pending first. If an interrupted transaction occurs, fail closed for GM reconciliation.
    p.phase='settling';p.settlement={coins,credit,materials:plan.detail};await save(actor,s);
    try{await pay(actor,coins);}catch(e){p.phase='payment';delete p.settlement;await save(actor,s);throw e;}
    let created,restore;
    try{restore=await consumeStock(actor,plan);created=await actor.createEmbeddedDocuments('Item',[source]);if(!created.length)throw Error('Item creation failed.');}
    catch(e){if(restore)await restore();await refund(actor,coins);p.phase='payment';delete p.settlement;await save(actor,s);throw e;}
    s.credit=plan.change;
    p.phase='complete';p.createdId=created[0].id;delete p.settlement;
    if(p.complexity>=0&&!s.designs.includes(p.uuid))s.designs.push(p.uuid);
    await save(actor,s);
    if(enabled('craftSalvage'))await receipt(actor,p.name,'Paid '+gp(required)+' materials + '+gp(credit)+' credit + '+gp(coins)+' coins · Credit left '+gp(balanceOf(actor,s)));
    return created[0];
  });
}
export async function awardMaterials(actor,cp) {
  if(enabled('physicalCredit')&&enabled('craftHarvesting'))return awardCredit(actor,integer(cp,1,100000000),'Harvesting');
  return locked(actor,async s=>{if(!enabled('craftSalvage')||!enabled('craftHarvesting'))throw Error('Harvesting is disabled.');s.credit+=integer(cp,0,100000000);await save(actor,s);});
}
const formulas=actor=>clone(actor._source?.system?.crafting?.formulas??actor.system?.crafting?.formulas??[]);
const degrees=['Critical Failure','Failure','Success','Critical Success'];
function previewStudy(actor,id){
  const item=actor.items.get(id);
  if(!item||(!game.user.isGM&&item.isIdentified===false))throw Error('Select an identified inventory item.');
  const {level}=checkItem(actor,item);
  if(item.isEquipped||item.contents?.size||item.contents?.length||item.subitems?.length||item.subitems?.size)
    throw Error('Unequip the item, empty its contents and remove attached items first.');
  if(item.getFlag(MODULE_ID,'prototypeHost')||actor.items.some(i=>i.getFlag(MODULE_ID,'prototypeHost')===id))
    throw Error('Uninstall prototypes before reverse engineering.');
  const qty=item.quantity??1,paid=item.getFlag(MODULE_ID,'crafted');
  const value=Math.min(priceCP(item),paid?Math.floor(paid.paid/paid.quantity):Infinity);
  if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(value)||value<0||DC[level]===undefined)throw Error('Invalid quantity, value or level.');
  const uuid=[item._stats?.compendiumSource,item.sourceId,item._stats?.duplicateSource].find(u=>u?.startsWith('Compendium.')||u?.startsWith('Item.'));
  return {id,qty,uuid,level,value,name:item.name,full:portions(recipeFor(item),value),half:Math.floor(value/2),original:item.toObject()};
}
async function formulaTemplate(q){
  if(q.uuid){
    const source=await fromUuid(q.uuid);
    if(!source||source.actor||source.type!==q.original.type)throw Error('Formula source missing. Restore the world or compendium item before rolling.');
    return source;
  }
  return null;
}
async function createTemplate(q,actor){
  const data=clone(q.original);
  delete data._id;delete data._stats;delete data.folder;
  delete data.flags?.[MODULE_ID];
  data.system.quantity=1;
  data.system.containerId=null;
  data.ownership={default:0};
  for(const user of game.users)if(!user.isGM&&actor.testUserPermission(user,'OWNER'))data.ownership[user.id]=2;
  const template=await Item.create(data);
  if(!template?.uuid)throw Error('World formula template creation cancelled.');
  return template;
}
function requireStudy(actor){
  if(!enabled('craftReverseEngineering')||!actor?.isOwner||actor.type!=='character')throw Error('Enable Reverse Engineering and use a character you own.');
  if(!trainedCrafter(actor))throw Error('Reverse Engineering requires at least Trained proficiency in Crafting.');
}
function signature(q){
  return JSON.stringify([q.id,q.qty,q.uuid,q.level,q.value,q.name,q.full,q.original._stats?.modifiedTime]);
}
const needsReview=q=>!q.uuid&&!game.user.isGM&&!game.user.can?.('ITEM_CREATE');
export async function reviewStudy(message,approve){
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id||message.getFlag(MODULE_ID,'reviewed'))return;
  const req=message.getFlag(MODULE_ID,'reverseRequest');
  if(!req)return;
  if(!approve)return message.setFlag(MODULE_ID,'reviewed','Declined');
  const actor=await fromUuid(req.actor);
  try{return await learnFormula(actor,req.id,message);}
  catch(error){
    if(message.getFlag(MODULE_ID,'reviewed')==='Processing')await message.setFlag(MODULE_ID,'reviewed','Stopped · check inventory before retrying');
    throw error;
  }
}
export async function learnFormula(actor,id,message=null){
  return locked(actor,async s=>{
    const q=previewStudy(actor,id);
    function reviewAccess(){
      requireStudy(actor);
      if(!message)return;
      const request=message.getFlag(MODULE_ID,'reverseRequest');
      if(!game.user.isGM||game.users.activeGM?.id!==game.user.id||!message.author||!actor.testUserPermission(message.author,'OWNER'))throw Error('Requester or GM permission changed.');
      if(q.uuid||request?.actor!==actor.uuid||request.signature!==signature(q)||(!message.author.isGM&&actor.items.get(id)?.isIdentified===false))throw Error('Study details changed. Request a fresh preview.');
    }
    reviewAccess();
    const request=needsReview(q);
    const source=await formulaTemplate(q);
    const confirm=await foundry.applications.api.DialogV2.confirm({window:{title:'Reverse engineer · '+q.name},rejectClose:false,
      content:'<p>Study one '+esc(q.name)+' (stack of '+q.qty+'). Crafting DC '+DC[q.level]+'.</p>'+
        '<p>'+(source?'Formula source · '+esc(source.name):'No linked source. Learning creates a world Item template readable by character owners. Keep that template for the formula.')+'</p>'+
        '<ul><li>Critical Success · Keep the item and learn the formula.</li><li>Success · Destroy one, learn the formula and recover '+esc(describeParts(q.full)||'no materials')+'.</li>'+
        '<li>Failure · Destroy one and learn the formula only.</li><li>Critical Failure · Destroy one and recover '+q.half+' cp of generic crafting material only.</li></ul>'+
        (request?'<p>This custom item needs a new world Item template. Send the GM a private request to handle this roll?</p>':'<p>Confirm access and research time, then roll?</p>')});
    if(!confirm)return null;
    const verify=()=>{
      reviewAccess();
      if(request!==needsReview(q)||JSON.stringify(q)!==JSON.stringify(previewStudy(actor,id))||JSON.stringify(s)!==JSON.stringify(getState(actor)))throw Error('Inventory or project changed. Review again.');
    };
    verify();
    if(request){
      const gms=game.users.filter(u=>u.isGM).map(u=>u.id);
      if(!gms.length)throw Error('No GM available.');
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:[...gms,game.user.id],
        content:'<div class="pf2e chat-card"><strong>Reverse Engineering · '+esc(actor.name)+'</strong><p>Study one '+esc(q.name)+' · Crafting DC '+DC[q.level]+'</p></div>',
        flags:{[MODULE_ID]:{reverseRequest:{actor:actor.uuid,id,signature:signature(q)}}}});
      ui.notifications.info('Reverse Engineering request sent to the GM.');
      return null;
    }
    if(message){
      if(message.getFlag(MODULE_ID,'reviewed')||!await message.setFlag(MODULE_ID,'reviewed','Processing'))return null;
    }
    const outcome=await roll(actor,DC[q.level],'Reverse Engineer: '+q.name);
    if(outcome===null){
      if(message)await message.setFlag(MODULE_ID,'reviewed','Roll cancelled');
      return null;
    }
    verify();
    const parts=outcome===2?q.full:outcome===0&&q.half?[{name:GENERIC,cp:q.half}]:[];
    const output=await sources(parts,outcome===2);
    let template,undo,removed=false;
    try{
      if(outcome!==0&&!source)template=await createTemplate(q,actor);
      undo=await grantStock(actor,output);
      verify();
      const item=actor.items.get(id);
      if(outcome!==3){
        if(q.qty===1)await item.delete();
        else await item.update({'system.quantity':q.qty-1});
        removed=q.qty===1?!actor.items.has(id):actor.items.get(id)?.quantity===q.qty-1;
        if(!removed)throw Error('Item removal cancelled.');
      }
      if(outcome!==0){
        const uuid=(source??template).uuid;
        const current=formulas(actor);
        const changes={};
        if(!current.some(f=>f.uuid===uuid))changes['system.crafting.formulas']=[...current,{uuid}];
        const ledger=enabled('advancedCrafting');
        if(ledger&&!s.designs.includes(uuid))changes['flags.'+MODULE_ID+'.craftProjects']={...s,designs:[...s.designs,uuid]};
        if(Object.keys(changes).length)await actor.update(changes);
        if(!formulas(actor).some(f=>f.uuid===uuid)||(ledger&&!getState(actor).designs.includes(uuid)))throw Error('Formula save cancelled.');
      }
    }catch(error){
      if(undo)await undo();
      if(removed){
        if(q.qty===1)await actor.createEmbeddedDocuments('Item',[{...q.original,_id:id}],{keepId:true});
        else await actor.items.get(id).update({'system.quantity':q.qty});
      }
      if(template)await template.delete();
      throw error;
    }
    if(message)await message.setFlag(MODULE_ID,'reviewed',degrees[outcome]);
    await receipt(actor,'Reverse Engineer · '+q.name,degrees[outcome]+' · '+(outcome===3?'Item retained':'One item destroyed')+
      (outcome?' · Formula on Crafting tab':' · No formula learned')+(parts.length?' · '+describeParts(parts):''));
    return outcome;
  },requireStudy);
}
export const prototypeSlots=level=>level>=15?3:level>=7?2:1;
const prototypeSlugs=CATALOG.slice(0,5).map(c=>c[0]);
export async function installPrototype(actor,prototypeId,hostId) {
  return locked(actor,async ()=>{
    if(!inventor(actor)||!enabled('craftInventorSlots'))throw Error('Prototype slots are disabled or actor is not an Inventor.');
    const prototype=actor.items.get(prototypeId),host=actor.items.get(hostId);
    if(!prototype||!host||prototypeId===hostId||!physicalTypes.includes(host.type))throw Error('Select a distinct owned equipment host.');
    const slug=prototype.getFlag(MODULE_ID,'craftCatalogSlug');
    if(!prototypeSlugs.includes(slug))throw Error('Select an approved homebrew prototype.');
    if(!prototype.getFlag(MODULE_ID,'crafted')||prototype.quantity!==1)throw Error('Prototype must be individually fabricated.');
    const active=actor.items.filter(i=>i.getFlag(MODULE_ID,'prototypeHost'));
    if(prototype.getFlag(MODULE_ID,'prototypeHost'))throw Error('Prototype is already installed.');
    if(active.length>=prototypeSlots(actor.level))throw Error('No available prototype slots.');
    if(active.some(i=>i.getFlag(MODULE_ID,'prototypeHost')===hostId))throw Error('Host already has an installed prototype.');
    await prototype.setFlag(MODULE_ID,'prototypeHost',hostId);
  });
}
export async function uninstallPrototype(actor,prototypeId) {
  return locked(actor,async ()=>{
    const item=actor.items.get(prototypeId);if(!item?.getFlag(MODULE_ID,'prototypeHost'))throw Error('Prototype is not installed.');
    await item.unsetFlag(MODULE_ID,'prototypeHost');
  });
}
export async function cancelProject(actor,id) {
  return locked(actor,async s=>{
    const p=target(s,id);
    if(['settling','complete'].includes(p.phase))throw Error('Completed or pending-payment projects cannot be cancelled.');
    // Failed material attempts still cost resources even if the project is abandoned.
    await pay(actor,p.loss);
    s.projects=s.projects.filter(x=>x.id!==id);
    await save(actor,s);
  });
}
export async function importHomebrewCatalog() {
  if(!game.user.isGM||!enabled('craftCatalog'))throw Error('Enable the homebrew catalog first.');
  const created=[];
  for(const [slug,name,level,price,description] of CATALOG) {
    if(game.items.some(i=>i.getFlag(MODULE_ID,'craftCatalogSlug')===slug))continue;
    const item=await Item.create({name,type:'equipment',img:'icons/svg/item-bag.svg',
      system:{level:{value:level},price:{value:{gp:price}},bulk:{value:slug==='portable-fabricator'||slug==='arcane-test-bench'?10:1},traits:{value:[],rarity:'uncommon'},
        description:{value:'<p>'+esc(description)+'</p><p>Homebrew: GM approval required. Usage and limited-use activations are tracked manually.</p>'}},
      flags:{[MODULE_ID]:{craftCatalogSlug:slug}}});
    if(item)created.push(item);
  }
  ui.notifications.info('Created '+created.length+' homebrew crafting items in World Items.');
  return created;
}
const input=(name,label,type='text',value='')=>'<label>'+esc(label)+' <input name="'+name+'" type="'+type+'" value="'+esc(value)+'"></label>';
const checkbox=(name,label)=>'<label><input type="checkbox" name="'+name+'"> '+esc(label)+'</label>';
function select(name,label,choices) {
  return '<label>'+esc(label)+' <select name="'+name+'">'+choices.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('')+'</select></label>';
}
async function ask(title,content,buttons) {
  return foundry.applications.api.DialogV2.wait({window:{title},content,buttons:buttons.map(([action,label])=>({action,label,callback:(_event,button)=>{
    const form=button.form;const data={action};
    for(const field of form.elements)if(field.name)data[field.name]=field.type==='checkbox'?field.checked:field.value;
    return data;
  }})),rejectClose:false});
}
export async function openAdvancedCrafting(actor) {
  if(!enabled('advancedCrafting')||!actor?.isOwner||actor.type!=='character')return;
  while(enabled('advancedCrafting')){
    const s=getState(actor), list=s.projects.filter(p=>p.phase!=='complete');
    const rows=list.map(p=>'<li><strong>'+esc(p.name)+'</strong> ×'+p.quantity+' — '+esc(p.phase)+(p.city?' · '+esc(p.city.label):'')+'; '+p.worked+'/'+p.hours+' h; RP '+p.rp+'/'+p.rpGoal+'; research '+p.researchWorked+'/'+p.researchTime+' h; estimate '+gp(projectCost(p)+p.loss)+'</li>').join('');
    const mounted=actor.items.filter(i=>i.getFlag(MODULE_ID,'prototypeHost')).map(i=>esc(i.name)+' → '+esc(actor.items.get(i.getFlag(MODULE_ID,'prototypeHost'))?.name??'missing host')).join('; ');
    const base=(inventor(actor)&&enabled('craftInventorSlots')?'<p>Prototype slots: '+prototypeSlots(actor.level)+'; installed: '+(mounted||'none')+'</p>':'')+'<p>Crafting Credit: '+gp(balanceOf(actor,s))+' | Completed projects: '+s.projects.filter(p=>p.phase==='complete').length+' | Known designs: '+s.designs.length+'</p><ul>'+rows+'</ul>';
    if(!game.user.isGM){await ask('Advanced Crafting — '+actor.name,base+'<p>Ask the GM to approve and advance projects.</p>',[['close','Close']]);return;}
    const buttons=[['start','New project'],['work','Log hours'],['check','Roll check'],['field','Approve field test'],['finish','Complete'],['cancelProject','Cancel project'],['close','Close']];
    if(enabled('craftSalvage')&&list.some(p=>p.loss))buttons.splice(-1,0,['loss','Pay loss with credit']);
    if(enabled('workshopBoardsEnabled'))buttons.splice(-1,0,['workshops','Workshops']);
    if(enabled('craftSalvage')&&enabled('craftHarvesting'))buttons.splice(-1,0,['materials','Award materials']);
    if(enabled('craftReverseEngineering'))buttons.splice(-1,0,['formula','Reverse engineer']);
    if(enabled('craftCatalog'))buttons.splice(-1,0,['catalog','Import homebrew items']);
    if(inventor(actor)&&enabled('craftInventorSlots'))buttons.splice(-1,0,['install','Install prototype']);
    if(mounted)buttons.splice(-1,0,['uninstall','Uninstall prototype']);
    const a=await ask('Advanced Crafting — '+actor.name,base+select('id','Project',list.map(p=>[p.id,p.name+' — '+p.phase]))+input('hours','Work hours','number','2')+(inventor(actor)&&enabled('craftInventorGenius')&&actor.level>=19?checkbox('genius','Use Genius Inventor if this research/refinement succeeds'):'') ,buttons);
    if(!a||a.action==='close')return;
    try{
      if(a.action==='workshops'){await openWorkshops();continue;}
      if(a.action==='start'){
        const b=await ask('Approve crafting project',input('uuid','World / compendium item UUID')+input('quantity','Quantity','number','1')+checkbox('formula','Known formula')+
          select('workshop','Workshop',WORKSHOPS.map((_,i)=>[i,['Portable toolkit','Standard','Specialized','Advanced','Masterwork','Legendary'][i]]).concat(enabled('craftWorkshops')?facilities().map(c=>[c.key,c.label]):[]))+
          input('dcAdjustment','DC adjustment','number','0')+select('complexity','Project type',[[-1,'Fabrication'],...(enabled('craftResearch')?[1,3,5,8,12].map((n,i)=>[i,'Invention — '+n+' RP']):[])])+
          (enabled('craftResearchInstitute')?checkbox('researchInstitute','Research institute'):'')+checkbox('approved','I verified access, feats, tools, batch size and requirements'),[['approve','Start'],['cancel','Cancel']]);
        if(b?.action==='approve'&&b.approved)await startProject(actor,b);
      } else if(a.action==='work')await workProject(actor,a.id,a.hours);
      else if(a.action==='check')await checkProject(actor,a.id,{genius:a.genius});
      else if(a.action==='field')await fieldTest(actor,a.id);
      else if(a.action==='finish'){
        await reviewProject(actor,a.id,null);
      } else if(a.action==='materials'){
        const b=await ask('Award harvested materials',input('cp','Value in copper pieces','number','100'),[['award','Award'],['cancel','Cancel']]);
        if(b?.action==='award')await awardMaterials(actor,b.cp);
      } else if(a.action==='formula'){
        const items=actor.items.filter(i=>physicalTypes.includes(i.type)&&!materialUnit(i)&&!i.isCurrency&&!i.system.temporary);
        if(!items.length)throw Error('No equipment available to study.');
        const b=await ask('Reverse engineer design',select('item','Inventory item',items.map(i=>[i.id,i.name+' × '+i.quantity+' · '+i.id.slice(-4)])),[['study','Review outcomes'],['cancel','Cancel']]);
        if(b?.action==='study')await learnFormula(actor,b.item);
      } else if(a.action==='loss'){
        const p=target(s,a.id);
        await reviewLoss(actor,p.source,p.loss,{projectId:p.id});
      } else if(a.action==='cancelProject'){
        const b=await ask('Cancel project','<p>Outstanding failed-material costs will be charged. Cancel permanently?</p>',[['yes','Cancel project'],['no','Keep']]);
        if(b?.action==='yes'){
          const p=target(s,a.id);
          if(p.loss&&enabled('craftSalvage')){
            const choice=await ask('Pay outstanding loss',gp(p.loss),[['credit','Apply credit'],['coins','Pay with coins'],['back','Keep project']]);
            if(!['credit','coins'].includes(choice?.action)||!await reviewLoss(actor,p.source,p.loss,{projectId:p.id,coinsOnly:choice.action==='coins'}))continue;
          }
          await cancelProject(actor,a.id);
        }
      } else if(a.action==='install'){
        const b=await ask('Install prototype',select('prototype','Prototype',actor.items.filter(i=>prototypeSlugs.includes(i.getFlag(MODULE_ID,'craftCatalogSlug'))).map(i=>[i.id,i.name]))+
          select('host','Host',actor.items.filter(i=>physicalTypes.includes(i.type)).map(i=>[i.id,i.name]))+checkbox('approved','GM approved host compatibility and installation'),[['install','Install'],['cancel','Cancel']]);
        if(b?.action==='install'&&b.approved)await installPrototype(actor,b.prototype,b.host);
      } else if(a.action==='uninstall'){
        const b=await ask('Uninstall prototype',select('prototype','Prototype',actor.items.filter(i=>i.getFlag(MODULE_ID,'prototypeHost')).map(i=>[i.id,i.name])),[['uninstall','Uninstall'],['cancel','Cancel']]);
        if(b?.action==='uninstall')await uninstallPrototype(actor,b.prototype);
      } else if(a.action==='catalog')await importHomebrewCatalog();
    }catch(e){ui.notifications.error(e.message);}
  }
}
async function reviewProject(actor,id,apply){
  requireGM(actor);
  const s=getState(actor);
        const p=target(s,id);assertPhase(p,'payment');
        if(apply===null&&(enabled('requireMaterials')||enabled('craftSalvage'))){
          const choice=await ask('Choose payment','<p>'+esc(p.name)+' · '+gp(projectCost(p)+p.loss)+'</p>',
            [['cancel','Cancel'],['coins','Pay with coins'],['materials','Use materials']]);
          if(!['coins','materials'].includes(choice?.action))return;
          apply=choice.action==='materials';
        }
        const coinsOnly=!apply;
        const preview=purchasePlan(actor,s,p.source,projectPrice(p),projectCost(p)+p.loss,0,coinsOnly);
        const b=await ask('Complete '+p.name,'<p>Total: '+gp(projectCost(p)+p.loss)+'</p>'+(preview.required?'<p>'+esc(preview.plan.detail)+' · Remaining '+gp(preview.coins)+'</p>':'')+
          (apply&&enabled('craftSalvage')?'<p>Balance '+gp(balanceOf(actor,s))+'</p>'+input('amount','Maximum optional credit (cp)','number',String(preview.required?0:Math.min(balanceOf(actor,s),projectCost(p)+p.loss))):'')+
          (p.critical&&enabled('craftQuality')?select('quality1','Property 1',[['','None'],...qualityOptions(p).filter(q=>q[1]<=p.rank).map(q=>[q[0],q[0]])])+select('quality2','Property 2',[['','None'],...qualityOptions(p).filter(q=>q[1]<=p.rank).map(q=>[q[0],q[0]])]):''),
          [['pay','Pay and create item'],['cancel','Cancel']]);
        if(b?.action!=='pay')return;
        const total=projectCost(p)+p.loss, amount=Number(b.amount??0);
        const bill=purchasePlan(actor,s,p.source,projectPrice(p),total,amount,coinsOnly),plan=bill.plan;
        if((amount||bill.required)&&!await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm payment'},content:'<p>Credit '+gp(bill.credit)+' · Coins due '+gp(bill.coins)+' · Credit left '+gp(bill.remaining)+'</p><p>'+esc(plan.detail)+'</p>',rejectClose:false}))return;
        await completeProject(actor,id,{properties:[b.quality1,b.quality2].filter(Boolean),coinsOnly,useCredit:amount>0,amount,expectedPlan:plan.key,expectedTotal:total});

}
async function postProject(actor,p){
  if(!(enabled('craftSalvage')||enabled('requireMaterials'))||p.phase!=='payment')return;
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:ChatMessage.getWhisperRecipients('GM').map(u=>u.id),
    flags:{[MODULE_ID]:{projectPayment:p.id}},
    content:'<div class="pf2e chat-card"><strong>'+esc(p.name)+'</strong><p>Crafting total · '+gp(projectCost(p)+p.loss)+'</p>'+ (projectDetails(p)?'<p>'+projectDetails(p)+'</p>':'')+'<div class="card-buttons"></div></div>'});
}
export function registerAdvancedCraftingHooks() {
  Hooks.on('renderChatMessageHTML',(message,root)=>{
    const id=message.getFlag(MODULE_ID,'projectPayment'), actor=message.actor;
    if(!id||!game.user.isGM||!actor||!enabled('advancedCrafting'))return;
    const controls=root.querySelector('.card-buttons');
    if(!controls||controls.children.length)return;
    if(getState(actor).projects.find(p=>p.id===id)?.phase!=='payment'){controls.textContent='Payment closed';return;}
    for(const apply of (enabled('craftSalvage')||enabled('requireMaterials'))?[false,true]:[false]){
      const button=document.createElement('button');button.type='button';
      button.textContent=apply?'Use materials':'Pay with coins';
      button.onclick=event=>{event.stopPropagation();reviewProject(actor,id,apply).catch(e=>ui.notifications.error(e.message));};
      controls.append(button);
    }
  });
  for(const hook of ['renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    if(!enabled('advancedCrafting')||sheet.actor?.type!=='character'||!sheet.actor.isOwner)return;
    const root=element instanceof HTMLElement?element:element?.[0];
    if(!root||root.querySelector('.gestalt-advanced-craft'))return;
    const controls=variantControls(root);if(!controls)return;
    const button=document.createElement('button');button.type='button';button.className='gestalt-advanced-craft';button.textContent='Advanced Crafting';
    button.addEventListener('click',()=>openAdvancedCrafting(sheet.actor).catch(e=>ui.notifications.error(e.message)));controls.append(button);
  });
}
