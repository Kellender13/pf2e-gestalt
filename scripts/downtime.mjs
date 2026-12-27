import {standard,references,showReference,extraMenu,canLaunch,launch,rollFields} from './pf2e-downtime.mjs';
import {pickAbility,grantAbility,linkInnovation} from './borrowed-abilities.mjs';
import {courses,isCourse,scaled,trainingList,coursePlan,choiceMenu,courseEffect,featSource,registerApprovals,requestFeat} from './training.mjs';
import {MODULE_ID} from './constants.mjs';
import {settingActive} from './settings.mjs';
import {variantControls} from './sheet-controls.mjs';

export const activities=[
  ...courses,
  ['contacts','Build a contact','city',6,'Name a local trade or faction. Request one introduction or a meeting with a willing NPC.'],
  ['council','Prepare a council brief','city',8,'Give one kingdom leader +1 circumstance on a related kingdom skill check this turn. Declare before rolling.'],
  ['militia','Drill the militia','city',12,'Give one friendly army +1 circumstance on its next initiative roll before the end of the next kingdom turn.'],
  ['archive','Study the archives','city',4,'Ask the GM one question about local history, factions or a settlement. Receive a true clue or a reliable lead.'],
  ['festival','Organize a festival','city',16,'Choose one settlement. Gain +1 circumstance to its next check to address unrest or improve public opinion.'],
  ['works','Sponsor public works','city',40,'Agree on a civic improvement with the GM. Establish a free public amenity such as a reading room, shrine or soup kitchen. It grants no structure, income or kingdom resources.'],
  ['trail','Survey a route','field',6,'Name a scouted route. Give the party navigator +2 circumstance on one Sense Direction check along it.'],
  ['watch','Scout a campsite','field',3,'Choose a campsite. One sentry gains +2 circumstance to one Perception check on watch there.'],
  ['recon','Track a threat','field',8,'Name a local threat. Ask the GM for one sign of its movements, hunting ground or likely approach.'],
  ['cache','Prepare a supply cache','field',5,'Mark a hex. When returning, supply up to four travelers with ordinary food for one day there. No sale value.'],
  ['refuge','Build a trail refuge','field',30,'Establish a simple, mapped shelter in a safe, claimed hex with GM approval. The party can shelter there from ordinary weather. It grants no claim, structure or income.'],
  ['practice','Practice a skill','any',4,'Choose a skill when starting. Gain +1 circumstance on one non-income check with it, declared before rolling.'],
  ['drill','Rehearse teamwork','any',3,'Choose a partner. Gain +2 circumstance on one check to Aid that partner.'],
  ['study','Research a foe','any',5,'Name a creature family. Gain +2 circumstance on one Recall Knowledge check about it.'],
  ['care','Prepare medical supplies','any',2,'Gain +1 circumstance on one Treat Wounds check. Healer’s tools are still required.'],
  ['legacy','Pursue a personal goal','any',20,'Agree on a milestone with the GM before starting. Earn a mentor, noncommercial title or new story opportunity.'],
  ['additionalDays','Additional downtime days','any',0,'Reserve extra whole days when the GM sets a longer duration. Record the related activity in the subject.'],
  ['other','Other downtime','any',0,'Record another GM-approved activity. Resolve the underlying rules separately.']
].map(([id,name,area,cost,reward])=>({id,name,area,cost,reward}));
activities.push(...standard);
const extraBookings=['extraPeriod','extraDay'].map((id,i)=>({id,name:'PF2e activity',days:i===1,standard:true,area:'any',reward:'Resolve using the referenced activity.',cost:0}));
const activity=id=>activities.find(a=>a.id===id)??extraBookings.find(a=>a.id===id);
const active=()=>settingActive('expandedDowntime');
const schedule=()=>game.settings.get(MODULE_ID,'downtimeSchedule');
const esc=x=>foundry.utils.escapeHTML(String(x));
const limit=()=>settingActive('downtimeIncomeLimit');
const locks=new Set();
const rate=block=>block.area==='city'?4:3;
function transfers(actors,block){
  if(!block?.id)return block?.pending??[];
  return actors.flatMap(actor=>{
    if(!block.carry?.includes(actor.id))return [];
    const remaining=budget(characterSchedule(actor,block))-ledger(actor.getFlag(MODULE_ID,'downtime'),block).used;
    return remaining>0?[{actorId:actor.id,periods:remaining}]:[];
  });
}
const carryChoices=(actors,input)=>actors.filter((a,i)=>input['carry'+i]==='on').map(a=>a.id);
export function characterSchedule(actor,block=schedule()){
  const custom=block?.allocations?.find(row=>row.actorId===actor.id);
  const carried=block?.incoming?.find(row=>row.actorId===actor.id)?.periods??0;
  if(!block?.id||(!custom&&!carried))return block;
  const periods=(custom?.periods??budget(block))+carried;
  if(!Number.isSafeInteger(periods)||periods<0||periods>365*rate(block)+carried)throw Error('Check the character budget.');
  return {...block,days:Math.ceil(periods/rate(block)),periods,carried};
}
function roster(){
  return Array.from(game.actors?.values()??[]).filter(a=>a.type==='character')
    .sort((a,b)=>Number(!!b.hasPlayerOwner)-Number(!!a.hasPlayerOwner)||a.name.localeCompare(b.name));
}
function budgetFields(actors,block){
  const rows=actors.map((actor,i)=>{
    const custom=block?.allocations?.find(r=>r.actorId===actor.id);
    const assigned=custom?.periods,unit=rate(block??{area:'city'});
    const used=block?ledger(actor.getFlag(MODULE_ID,'downtime'),block).used:0;
    const owners=Array.from(game.users.values()).filter(u=>!u.isGM&&actor.testUserPermission(u,'OWNER')).map(u=>u.name);
    const label=esc(actor.name),current=block?characterSchedule(actor,block):null;
    return '<tr><td><b>'+label+'</b><br><small>'+esc(owners.join(', ')||actor.id)+'</small></td>'+
      (block?'<td>'+used+' / '+budget(current)+(current.carried?'<br><small>Includes '+current.carried+' carried</small>':'')+'</td>':'')+
      '<td><input aria-label="'+label+' days" type="number" name="days'+i+'" min="0" max="365" step="1" placeholder="Default" value="'+(custom?Math.floor(assigned/unit):'')+'"></td>'+
      '<td><input aria-label="'+label+' extra periods" type="number" name="extra'+i+'" min="0" max="3" step="1" placeholder="0" value="'+(custom?assigned%unit:'')+'"></td>'+
      '<td><input type="checkbox" name="carry'+i+'" aria-label="Carry over for '+label+'" '+(block?.carry?.includes(actor.id)?'checked':'')+'></td></tr>';
  }).join('');
  return '<p>Set base allowances. Leave both fields blank for the default. Carried periods are added separately. Check Carry over to save unused periods from this schedule for the next one.</p>'+
    '<div style="max-height:40vh;overflow:auto"><table><thead><tr><th>Character / player</th>'+(block?'<th>Used / total</th>':'')+
    '<th style="width:17%">Days</th><th style="width:17%">Extra periods</th><th>Carry over</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function readBudgets(actors,block,input){
  const allocations=[];
  actors.forEach((a,i)=>{
    const d=input['days'+i]??'',p=input['extra'+i]??'';
    if(d===''&&p==='')return;
    const days=Number(d),extra=Number(p),periods=days*rate(block)+extra;
    if(!Number.isSafeInteger(days)||days<0||!Number.isSafeInteger(extra)||extra<0||extra>=rate(block)||periods>365*rate(block))
      throw Error(a.name+' needs 0–365 whole days and 0–'+(rate(block)-1)+' extra periods, up to 365 days total.');
    allocations.push({actorId:a.id,periods});
  });
  return allocations;
}
function checkSchedule(old){
  if(!game.user.isGM||!active()||JSON.stringify(schedule())!==JSON.stringify(old))throw Error('Schedule changed. Reopen downtime.');
}
export async function editBudgets(){
  if(!active()||!game.user.isGM)throw Error('Only a GM can change budgets.');
  const old=structuredClone(schedule()),actors=roster();
  if(!old?.id)throw Error('Open a schedule first.');
  const input=await ask('Character budgets','<p>Party default · '+old.days+' days × '+rate(old)+' = '+budget(old)+' periods. Changes preserve time already spent.</p>'+
    budgetFields(actors,old),[['save','Save budgets'],['cancel','Cancel']]);
  if(input?.action!=='save')return;
  checkSchedule(old);
  const updated={...old,carry:carryChoices(actors,input),allocations:readBudgets(actors,old,input)};
  for(const actor of actors){
    const s=ledger(actor.getFlag(MODULE_ID,'downtime'),old),next=characterSchedule(actor,updated);
    if(budget(next)<s.used||next.days<s.trainingDays+(limit()?s.income:0))
      throw Error(actor.name+' has booked more time than this allowance. No budgets changed.');
  }
  await game.settings.set(MODULE_ID,'downtimeSchedule',updated);
  ui.notifications.info('Character budgets saved.');
}
export function budget(block){
  if(block?.id&&block.periods!==undefined&&Number.isSafeInteger(block.periods)&&block.periods>=0&&block.periods<=365*rate(block)+(block.carried??0)&&block.days===Math.ceil(block.periods/rate(block)))return block.periods;
  if(!block?.id||!Number.isInteger(block.days)||block.days<1||block.days>365||!['city','field'].includes(block.area))throw Error('Choose a location and 1–365 whole days.');
  return block.days*(block.area==='city'?4:3);
}
// A block represents consecutive days in one location. Reserve paid days first,
// then distribute other work across the remaining interchangeable periods.
export function ledger(previous,block){
  const state=structuredClone(previous??{});
  state.progress??={};
  state.ready??={};
  state.history??=[];
  state.version??=0;
  state.trainingDays??=0;
  for(const id of ['skillTraining','featTraining']){
    const p=state.progress[id];
    if(p&&!p.cost&&!p.converted){
      // v1.7 recorded periods without a location. Credit partial days in the player's favor.
      p.done=Math.ceil(p.done/4);
      p.converted=true;
    }
  }
  if(!block?.id||block.id!==state.block)Object.assign(state,{block:block?.id,used:0,income:0,trainingDays:0});
  return state;
}
const wholeDay=id=>scaled(id)||id==='additionalDays'||activity(id)?.days;
const unit=id=>wholeDay(id)?'days':'periods';
export function capacity(s,block,id,limited){
  const free=budget(block)-s.used;
  if(wholeDay(id))return Math.max(0,Math.min(Math.floor(free/(block.area==='city'?4:3)),block.days-s.trainingDays-(limited?s.income:0)));
  return id==='income'&&limited?Math.min(free,block.days-s.trainingDays-s.income):free;
}
export function allocate(previous,block,{id,count,note='',use=false,plan},limited=true){
  const s=ledger(previous,block),a=activity(id);
  if(!a)throw Error('Choose an activity.');
  let target=String(note).trim().slice(0,100);
  if(use){
    if(!s.ready[id])throw Error('That benefit has already been spent.');
    target=s.ready[id].target;
    s.ready[id]=null;
    count=0;
  }else{
    const total=budget(block);
    if(a.area!=='any'&&a.area!==block.area)throw Error('Activity unavailable in this location.');
    const days=wholeDay(id),spent=days?count*(block.area==='city'?4:3):count;
    if(!Number.isSafeInteger(count)||count<1||s.used+spent>total)throw Error('Choose whole '+unit(id)+' within the available budget.');
    if(days){
      if(scaled(id)&&!plan&&!s.progress[id]?.cost)throw Error('Select a training target first.');
      if(count>capacity(s,block,id,limited))throw Error('Not enough full days free of income or other work.');
      s.trainingDays+=count;
    }
    if(id==='income'){
      if(limited&&s.income+count>block.days-s.trainingDays)throw Error('Only one paid period per day. Use the remaining time for other activities.');
      s.income+=count;
    }
    if(a.cost){
      if(s.ready[id])throw Error('Use the existing benefit before earning another.');
      const project={done:0,target,...s.progress[id],...(scaled(id)&&!s.progress[id]?.cost?plan:{})};
      const cost=project.cost??a.cost;
      target=project.target;
      if(!target)throw Error('Enter a subject, location or goal for this project.');
      if(project.done+count>cost)throw Error('Only '+(cost-project.done)+' '+unit(id)+' needed to finish.');
      project.done+=count;
      if(project.done===cost){
        s.ready[id]=isCourse(id)?{target,ticket:s.version+1,...(project.cost?{key:project.key,cost}: {})}:{target};
        s.progress[id]=null;
      }else s.progress[id]=project;
    }
    s.used+=spent;
  }
  s.history.push({id,count,target,use,block:block?.id,completed:!!s.ready[id]});
  s.history=s.history.slice(-60);
  s.version++;
  return s;
}
function describe(event){
  const a=activity(event.id);
  const title=(event.use?(a.standard?'Resolved ':'Used '):event.completed?'Completed ':'')+a.name+(event.target?' · '+event.target:'');
  return title+(event.count?' · '+event.count+' '+unit(event.id):'');
}
function authorize(actor){
  if(!active()||actor?.type!=='character'||!actor.isOwner)throw Error('An owned character and Expanded Downtime are required.');
}
const approved=Symbol('individual GM approval');
async function grantFeat(actor,uuid,ticket){
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id)throw Error('The active GM must approve.');
  const s=ledger(actor.getFlag(MODULE_ID,'downtime'),characterSchedule(actor));
  if(s.ready.featTraining?.ticket!==ticket)throw Error('That course has already been used.');
  return recordDowntime(actor,{id:'featTraining',training:uuid,use:true},s,approved);
}
async function applyCourse(actor,request,s,event,permission){
  const {id,training}=request;
  const ticket=s.ready[id].ticket;
  // A sheet grant can succeed even when the following flag write was interrupted.
  // Finish recording that grant without creating another item for the same course.
  const already=[...actor.itemTypes.effect,...actor.itemTypes.feat].find(i=>{
    const marker=i.flags?.[MODULE_ID]?.training;
    return marker?.ticket===ticket&&marker.id===id;
  });
  if(already){
    const marker=already.flags[MODULE_ID].training;
    if((marker.uuid??marker.key)!==training)throw Error('This course already granted '+already.name+'. Ask the GM to reconcile the ledger.');
    event.target=already.name;
    return;
  }
  if(id==='technique'&&request.borrowed){
    event.target=await grantAbility(actor,request.borrowed,ticket,training);
    return;
  }
  if(s.ready[id].cost&&(await coursePlan(actor,id,training)).cost>s.ready[id].cost)throw Error('This reward needs more training.');
  let source;
  if(id==='featTraining'){
    if(permission!==approved||!game.user.isGM)throw Error('Request individual feat approval from the GM.');
    const feat=await featSource(actor,training);
    source=feat.toObject();
    delete source._id;
    source.system.location='bonus';
    source._stats={...source._stats,compendiumSource:training,duplicateSource:null};
    source.flags??={};
    source.flags[MODULE_ID]={training:{id,uuid:training,ticket}};
  }else source=courseEffect(actor,id,training,ticket);
  event.target=source.name;
  const made=await actor.createEmbeddedDocuments('Item',[source]);
  if(!made?.some(i=>i.flags?.[MODULE_ID]?.training?.ticket===ticket))throw Error('Training grant cancelled. Check your sheet before trying again.');
}
export async function recordDowntime(actor,request,expected,permission){
  authorize(actor);
  if(locks.has(actor.uuid))throw Error('Downtime update pending.');
  locks.add(actor.uuid);
  try{
    const block=characterSchedule(actor),s=ledger(actor.getFlag(MODULE_ID,'downtime'),block);
    if(!expected||expected.block!==s.block||expected.version!==s.version)throw Error('Schedule or ledger changed. Review again.');
    const plan=!request.use&&scaled(request.id)&&!s.progress[request.id]?.cost?await coursePlan(actor,request.id,request.training):null;
    if(JSON.stringify(characterSchedule(actor))!==JSON.stringify(block))throw Error("Schedule changed. Review again.");
    const next=allocate(s,block,{...request,plan},limit());
    if(request.use&&isCourse(request.id)){
      await applyCourse(actor,request,s,next.history.at(-1),permission);
      if(actor.getFlag(MODULE_ID,'downtime')?.version!==s.version)throw Error('Ledger changed during training. Ask the GM to reconcile the grant.');
    }
    await actor.setFlag(MODULE_ID,'downtime',next);
    if(actor.getFlag(MODULE_ID,'downtime')?.version!==next.version)throw Error('The downtime record could not be saved.');
    const e=next.history.at(-1),a=activity(e.id);
    const detail=e.use&&isCourse(e.id)?'Applied to character sheet.':e.completed||e.use||!a.cost?a.reward:next.progress[e.id].done+' / '+(next.progress[e.id].cost??a.cost)+' '+unit(e.id);
    const whisper=game.users.filter(u=>u.active&&(u.isGM||actor.testUserPermission(u,'OWNER'))).map(u=>u.id);
    try{
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper,content:'<div class="pf2e chat-card"><strong>'+esc(describe(e))+'</strong><p>'+esc(detail)+'</p></div>'});
    }catch{ui.notifications.warn('Downtime saved. Chat receipt unavailable.');}
    return next;
  }finally{locks.delete(actor.uuid);}
}
function ask(title,content,buttons){
  return foundry.applications.api.DialogV2.wait({window:{title},position:{width:620},rejectClose:false,content,
    buttons:buttons.map(([action,label])=>({action,label,callback:(_,b)=>({action,...Object.fromEntries(new FormData(b.form))})}))});
}
export async function newSchedule(){
  if(!active()||!game.user.isGM)throw Error('A GM must open downtime.');
  const old=structuredClone(schedule()),actors=roster();
  const input=await ask('Open downtime for the party',(old?.id?'<p><strong>Character budgets</strong> edits the active schedule without resetting time.</p>':'')+'<p>Open schedule replaces the current schedule for all characters. Only characters marked Carry over keep unspent periods. Projects and unused benefits carry over. This does not move the world clock.</p>'+
    '<label>Location <select name="area"><option value="city">City · 4 per day</option><option value="field">Outside a city · 3 per day</option></select></label> '+
    '<label>Days <input name="days" type="number" min="1" max="365" step="1" value="1"></label>'+
    '<details><summary>Individual budgets for the new schedule</summary>'+budgetFields(actors,null)+'</details>',
    [...(old?.id?[['edit','Character budgets']]:[]),['open','Open schedule'],...(old?.id?[['end','End current schedule']]:[]),['close','Cancel']]);
  if(input?.action==='edit')return editBudgets();
  if(input?.action==='end'){
    if(await foundry.applications.api.DialogV2.confirm({window:{title:'End party downtime'},content:'<p>End the current schedule for everyone? Only characters marked Carry over keep unspent periods.</p>',rejectClose:false})){
      checkSchedule(old);
      await game.settings.set(MODULE_ID,'downtimeSchedule',{id:'',days:0,area:'',pending:transfers(actors,old),carry:[],incoming:[],allocations:[]});
    }
    return;
  }
  if(input?.action!=='open')return;
  const block={id:foundry.utils.randomID(),area:input.area,days:Number(input.days)};
  const total=budget(block);
  block.allocations=readBudgets(actors,block,input);
  block.carry=carryChoices(actors,input);
  block.incoming=transfers(actors,old);
  block.pending=[];
  const summary=actors.map(actor=>{
    const b=characterSchedule(actor,block);
    return '<li>'+esc(actor.name)+' · '+budget(b)+' periods'+(b.carried?' (includes '+b.carried+' carried)':'')+
      (block.carry.includes(actor.id)?' · carry forward':'')+'</li>';
  }).join('');
  if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm party schedule'},content:'<p>'+block.days+' days · '+(block.area==='city'?'City':'Outside a city')+' · '+total+' periods by default. Replace the previous schedule?</p><ul>'+summary+'</ul>',rejectClose:false}))return;
  checkSchedule(old);
  if(JSON.stringify(transfers(actors,old))!==JSON.stringify(block.incoming))throw Error('Unused periods changed. Review the schedule again.');
  await game.settings.set(MODULE_ID,'downtimeSchedule',block);
  ui.notifications.info('Downtime opened · '+total+' periods by default.');
}
export async function openDowntime(actor){
  authorize(actor);
  const refs=await references(actor);
  while(active()){
    const block=characterSchedule(actor),s=ledger(actor.getFlag(MODULE_ID,'downtime'),block);
    const remaining=block?.id?Math.max(0,budget(block)-s.used):0;
    const title=block?.id?(block.area==='city'?'City':'Outside a city')+' · '+Math.floor(budget(block)/rate(block))+' days'+(budget(block)%rate(block)?' + '+budget(block)%rate(block)+' periods':'')+' · '+remaining+' / '+budget(block)+' periods left'+(block.carried?' · '+block.carried+' carried in':'')+(block.carry?.includes(actor.id)?' · Carry over enabled':''):'Waiting for the GM to open a schedule';
    const available=activities.filter(a=>block?.id&&(a.area==='any'||a.area===block.area)&&!s.ready[a.id]);
    const ready=activities.filter(a=>s.ready[a.id]);
    const option=a=>'<option value="'+a.id+'">'+a.name+(scaled(a.id)&&!s.progress[a.id]?.cost?' · from '+a.cost+' days':a.cost?' · '+(s.progress[a.id]?.done??0)+'/'+(s.progress[a.id]?.cost??a.cost)+' '+unit(a.id):' · '+unit(a.id))+'</option>';
    const rows='<optgroup label="PF2e">'+available.filter(a=>a.standard).map(option).join('')+
      (refs.extras.length?'<option value="extra">More PF2e downtime actions ('+refs.extras.length+')</option>':'')+
      '</optgroup><optgroup label="Character training and homebrew">'+available.filter(a=>!a.standard).map(option).join('')+'</optgroup>';
    const history=s.history.slice(-8).reverse().map(e=>'<li>'+esc(describe(e))+'</li>').join('');
    const response=await ask('Downtime · '+actor.name,'<h3>'+title+'</h3>'+
      (block?.id?'<p>Full days reserved '+s.trainingDays+' · Income periods booked '+s.income+(limit()?' / '+(block.days-s.trainingDays):'')+'. Resolve income separately.</p>':'')+
      (remaining?'<label>Activity <select name="id">'+rows+'</select></label>':'')+
      (remaining?'<details><summary>Activity costs and rewards</summary><ul>'+available.map(a=>'<li><strong>'+a.name+' · '+(a.cost?(scaled(a.id)?'from ':'')+a.cost+' '+unit(a.id):'variable '+unit(a.id))+'</strong> '+a.reward+'</li>').join('')+'</ul></details>':'')+
      (ready.length?'<h4>Ready benefits</h4><select name="benefit">'+ready.map(a=>'<option value="'+a.id+'">'+a.name+' · '+esc(s.ready[a.id].target)+'</option>').join('')+'</select><ul>'+ready.map(a=>'<li>'+a.name+' · '+a.reward+'</li>').join('')+'</ul>':'')+
      '<details><summary>Recent records</summary><ol>'+history+'</ol></details>',
      [...(remaining?[['review','Review activity']]:[]),...(ready.length?[['use','Use benefit']]:[]),...(game.user.isGM&&block?.id?[['budgets','Character budgets']]:[]),...(game.user.isGM?[['link','Link construct'],['schedule','New schedule']]:[]),['close','Close']]);
    if(!response||response.action==='close')return;
    try{
      if(response.action==='link'){await linkInnovation(actor,ask);continue;}
      if(response.action==='budgets'){await editBudgets();continue;}
      if(response.action==='schedule'){await newSchedule();continue;}
      if(response.action==='review'&&response.id==='extra'){
        const pick=await ask('PF2e downtime actions',extraMenu(refs.extras)+'<p>Use the action description to choose the duration. Each full day reserves all slots. A period is two hours.</p>'+
          '<select name="time"><option value="extraDay">Full days</option><option value="extraPeriod">Periods</option></select><input type="number" name="count" value="1" min="1" step="1">',
          [['view','Read action'],['book','Reserve time'],['back','Back']]);
        if(!pick||pick.action==='back')continue;
        const ref=refs.extras[Number(pick.extra)];
        if(pick.action==='view')await showReference(ref);
        else if(pick.action==='book'&&extraBookings.some(a=>a.id===pick.time))await recordDowntime(actor,{id:pick.time,count:Number(pick.count),note:ref.name},s);
        continue;
      }
      const use=response.action==='use',a=activity(use?response.benefit:response.id);
      if(use&&isCourse(a.id)){
        const feat=a.id==='featTraining';
        const list=await trainingList(actor,a.id,s.ready[a.id]);
        const pick=await ask(a.name,'<p>'+a.reward+'</p>'+choiceMenu(list,s.ready[a.id].key)+
          (feat?'<p>The GM reviews the selected feat. You keep the course if declined.</p>':''),
          [...(a.id==='technique'?[['borrow','Borrow magic ability']]:[]),['apply',feat?'Request GM approval':'Apply to sheet'],['back','Back']]);
        if(pick?.action==='borrow'&&a.id==='technique'){
          const borrowed=await pickAbility(actor,ask);
          if(borrowed)await recordDowntime(actor,{id:a.id,use:true,training:JSON.stringify(borrowed),borrowed},s);
        }
        if(pick?.action==='apply'){
          if(feat)await requestFeat(actor,pick.training,s.ready[a.id].ticket);
          else await recordDowntime(actor,{id:a.id,use:true,training:pick.training},s);
        }
        continue;
      }
      const started=s.progress[a.id],target=use?s.ready[a.id].target:started?.target;
      let plan=started;
      if(!use&&!started?.cost&&scaled(a.id)){
        const selected=await ask(a.name,'<p>'+a.reward+'</p>'+choiceMenu(await trainingList(actor,a.id)),[['pick','Review cost'],['back','Back']]);
        if(selected?.action!=='pick')continue;
        plan=await coursePlan(actor,a.id,selected.training);
      }
      const cost=plan?.cost??a.cost;
      const max=use?0:Math.min(capacity(s,block,a.id,limit()),cost?cost-(started?.done??0):remaining);
      if(!use&&max<=0)throw Error('No eligible days remain. Choose another activity.');
      const ref=refs.entries.get(a.id);
      const choice=await ask(a.name,'<p>'+a.reward+'</p>'+(a.standard&&!use?rollFields(a.id,block):'')+(plan?.cost?'<p>'+esc(plan.target)+' · '+(started?.done??0)+' / '+cost+' full days. Each day uses '+(block.area==='city'?4:3)+' periods.</p>':target?'<p>'+esc(target)+'</p>':'')+
        (use?(a.standard?'<p>Confirm you resolved the replacement with the GM. This clears the completed entry.</p>':'<p>Spend this benefit now? Apply its effect at the table.</p>'):
          '<label>'+unit(a.id)+' (up to '+max+') <input name="count" type="number" min="1" max="'+max+'" value="'+(a.cost?max:1)+'"></label>'+
          (started||scaled(a.id)?'':isCourse(a.id)?'<p>Choose the reward when you use the completed course.</p>':'<label>Subject, location or goal <input name="note" maxlength="100"></label>')),
        [['accept',use?(a.standard?'Mark resolved':'Spend benefit'):'Commit '+unit(a.id)],
          ...(ref?[['view','Read PF2e action']]:[]),...(!use&&a.standard&&canLaunch(a.id)?[['roll','Reserve and roll']]:[]),['back','Back']]);
      if(choice?.action==='view'){await showReference(ref);continue;}
      if(['accept','roll'].includes(choice?.action)){
        await recordDowntime(actor,{id:a.id,count:Number(choice.count),training:plan?.key,note:isCourse(a.id)?'Course':choice.note,use},s);
        if(choice.action==='roll'){
          try{await launch(actor,a.id,choice.skill);}
          catch(error){ui.notifications.warn('Time reserved. Retry from the sheet without booking again. '+error.message);}
          return;
        }
      }
    }catch(error){ui.notifications.error(error.message);}
  }
}
export function registerDowntime(){
  if(!active())return;
  registerApprovals(grantFeat);
  for(const hook of ['renderActorSheet','renderActorSheetPF2e','renderCharacterSheetPF2e'])Hooks.on(hook,(sheet,element)=>{
    const actor=sheet.actor??sheet.document;
    if(actor?.type!=='character'||!actor.isOwner)return;
    const root=element instanceof HTMLElement?element:element?.[0];
    if(!root||root.querySelector('.hbr-downtime'))return;
    const bar=variantControls(root)??root.querySelector('.crafting-pane,.tab[data-tab="crafting"]');
    if(!bar)return;
    const button=document.createElement('button');
    button.type='button';button.className='hbr-downtime';button.textContent='Downtime';
    button.onclick=()=>openDowntime(actor).catch(e=>ui.notifications.error(e.message));
    bar.append(button);
  });
}
