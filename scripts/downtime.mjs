import {courses,isCourse,choices,choiceMenu,courseEffect,featChoices,featSource,registerApprovals,requestFeat} from './training.mjs';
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
  ['craft','Craft or repair','any',0,'Reserve two work hours per period. Resolve checks, payment and project hours separately in Crafting.'],
  ['other','Other downtime','any',0,'Record retraining, recovery or another GM-approved activity. Resolve the underlying rules separately.'],
  ['income','Earn Income','any',0,'Reserve one period per paid day. Resolve pay separately with the GM. Outside a city you need an approved job.']
].map(([id,name,area,cost,reward])=>({id,name,area,cost,reward}));
const activity=id=>activities.find(a=>a.id===id);
const active=()=>settingActive('expandedDowntime');
const schedule=()=>game.settings.get(MODULE_ID,'downtimeSchedule');
const esc=x=>foundry.utils.escapeHTML(String(x));
const limit=()=>settingActive('downtimeIncomeLimit');
const locks=new Set();
export function budget(block){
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
  if(!block?.id||block.id!==state.block)Object.assign(state,{block:block?.id,used:0,income:0});
  return state;
}
export function allocate(previous,block,{id,count,note='',use=false},limited=true){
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
    if(!Number.isSafeInteger(count)||count<1||s.used+count>total)throw Error('Choose whole periods within the available budget.');
    if(id==='income'){
      if(limited&&s.income+count>block.days)throw Error('Only one paid period per day. Use the remaining time for other activities.');
      s.income+=count;
    }
    if(a.cost){
      if(s.ready[id])throw Error('Use the existing benefit before earning another.');
      const project=s.progress[id]??{done:0,target};
      target=project.target;
      if(!target)throw Error('Enter a subject, location or goal for this project.');
      if(project.done+count>a.cost)throw Error('Only '+(a.cost-project.done)+' periods needed to finish.');
      project.done+=count;
      if(project.done===a.cost){
        s.ready[id]=isCourse(id)?{target,ticket:s.version+1}:{target};
        s.progress[id]=null;
      }else s.progress[id]=project;
    }
    s.used+=count;
  }
  s.history.push({id,count,target,use,block:block?.id,completed:!!s.ready[id]});
  s.history=s.history.slice(-60);
  s.version++;
  return s;
}
function describe(event){
  const a=activity(event.id);
  const title=(event.use?'Used ':event.completed?'Completed ':'')+a.name+(event.target?' · '+event.target:'');
  return title+(event.count?' · '+event.count+' period(s)':'');
}
function authorize(actor){
  if(!active()||actor?.type!=='character'||!actor.isOwner)throw Error('An owned character and Expanded Downtime are required.');
}
const approved=Symbol('individual GM approval');
async function grantFeat(actor,uuid,ticket){
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id)throw Error('The active GM must approve.');
  const s=ledger(actor.getFlag(MODULE_ID,'downtime'),schedule());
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
    const block=schedule(),s=ledger(actor.getFlag(MODULE_ID,'downtime'),block);
    if(!expected||expected.block!==s.block||expected.version!==s.version)throw Error('Schedule or ledger changed. Review again.');
    const next=allocate(s,block,request,limit());
    if(request.use&&isCourse(request.id)){
      await applyCourse(actor,request,s,next.history.at(-1),permission);
      if(actor.getFlag(MODULE_ID,'downtime')?.version!==s.version)throw Error('Ledger changed during training. Ask the GM to reconcile the grant.');
    }
    await actor.setFlag(MODULE_ID,'downtime',next);
    if(actor.getFlag(MODULE_ID,'downtime')?.version!==next.version)throw Error('The downtime record could not be saved.');
    const e=next.history.at(-1),a=activity(e.id);
    const detail=e.use&&isCourse(e.id)?'Applied to character sheet.':e.completed||e.use||!a.cost?a.reward:next.progress[e.id].done+' / '+a.cost+' periods';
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
  const old=schedule();
  const input=await ask('Open downtime for the party','<p>This replaces the current schedule for all characters. Unspent periods expire. Projects and unused benefits carry over. This does not move the world clock.</p>'+
    '<label>Location <select name="area"><option value="city">City · 4 per day</option><option value="field">Outside a city · 3 per day</option></select></label> '+
    '<label>Days <input name="days" type="number" min="1" max="365" step="1" value="1"></label>',[['open','Open schedule'],...(old?.id?[['end','End current schedule']]:[]),['close','Cancel']]);
  if(input?.action==='end'){
    if(await foundry.applications.api.DialogV2.confirm({window:{title:'End party downtime'},content:'<p>End the current schedule for everyone? Unspent periods expire.</p>',rejectClose:false})){
      if(!game.user.isGM||!active()||schedule()?.id!==old.id)throw Error('Schedule changed.');
      await game.settings.set(MODULE_ID,'downtimeSchedule',{id:'',days:0,area:''});
    }
    return;
  }
  if(input?.action!=='open')return;
  const block={id:foundry.utils.randomID(),area:input.area,days:Number(input.days)};
  const total=budget(block);
  if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Confirm party schedule'},content:'<p>'+block.days+' days · '+(block.area==='city'?'City':'Outside a city')+' · '+total+' periods per character. Replace the previous schedule?</p>',rejectClose:false}))return;
  if(!game.user.isGM||!active()||schedule()?.id!==old?.id)throw Error('Schedule changed. Reopen downtime.');
  await game.settings.set(MODULE_ID,'downtimeSchedule',block);
  ui.notifications.info('Downtime opened · '+total+' periods per character.');
}
export async function openDowntime(actor){
  authorize(actor);
  while(active()){
    const block=schedule(),s=ledger(actor.getFlag(MODULE_ID,'downtime'),block);
    const remaining=block?.id?budget(block)-s.used:0;
    const title=block?.id?(block.area==='city'?'City':'Outside a city')+' · '+block.days+' days · '+remaining+' / '+budget(block)+' periods left':'Waiting for the GM to open a schedule';
    const available=activities.filter(a=>block?.id&&(a.area==='any'||a.area===block.area)&&!s.ready[a.id]);
    const ready=activities.filter(a=>s.ready[a.id]);
    const rows=available.map(a=>'<option value="'+a.id+'">'+a.name+(a.cost?' · '+(s.progress[a.id]?.done??0)+'/'+a.cost:'')+'</option>').join('');
    const history=s.history.slice(-8).reverse().map(e=>'<li>'+esc(describe(e))+'</li>').join('');
    const response=await ask('Downtime · '+actor.name,'<h3>'+title+'</h3>'+
      (block?.id?'<p>Income periods booked '+s.income+(limit()?' / '+block.days:'')+'. Resolve income separately.</p>':'')+
      (remaining?'<label>Activity <select name="id">'+rows+'</select></label>':'')+
      (remaining?'<details><summary>Activity costs and rewards</summary><ul>'+available.map(a=>'<li><strong>'+a.name+' · '+(a.cost||'variable')+'</strong> '+a.reward+'</li>').join('')+'</ul></details>':'')+
      (ready.length?'<h4>Ready benefits</h4><select name="benefit">'+ready.map(a=>'<option value="'+a.id+'">'+a.name+' · '+esc(s.ready[a.id].target)+'</option>').join('')+'</select><ul>'+ready.map(a=>'<li>'+a.name+' · '+a.reward+'</li>').join('')+'</ul>':'')+
      '<details><summary>Recent records</summary><ol>'+history+'</ol></details>',
      [...(remaining?[['review','Review activity']]:[]),...(ready.length?[['use','Use benefit']]:[]),...(game.user.isGM?[['schedule','New schedule']]:[]),['close','Close']]);
    if(!response||response.action==='close')return;
    try{
      if(response.action==='schedule'){await newSchedule();continue;}
      const use=response.action==='use',a=activity(use?response.benefit:response.id);
      if(use&&isCourse(a.id)){
        const feat=a.id==='featTraining';
        const list=feat?await featChoices(actor):choices(actor,a.id);
        const pick=await ask(a.name,'<p>'+a.reward+'</p>'+choiceMenu(list)+
          (feat?'<p>The GM reviews the selected feat. You keep the course if declined.</p>':''),
          [['apply',feat?'Request GM approval':'Apply to sheet'],['back','Back']]);
        if(pick?.action==='apply'){
          if(feat)await requestFeat(actor,pick.training,s.ready[a.id].ticket);
          else await recordDowntime(actor,{id:a.id,use:true,training:pick.training},s);
        }
        continue;
      }
      const started=s.progress[a.id],target=use?s.ready[a.id].target:started?.target;
      const max=Math.min(remaining,a.cost?a.cost-(started?.done??0):remaining,a.id==='income'&&limit()?block.days-s.income:remaining);
      if(!use&&max<=0)throw Error('All paid days are reserved. Choose another activity.');
      const choice=await ask(a.name,'<p>'+a.reward+'</p>'+(target?'<p>'+esc(target)+'</p>':'')+
        (use?'<p>Spend this benefit now? Apply its effect at the table.</p>':
          '<label>Periods (up to '+max+') <input name="count" type="number" min="1" max="'+max+'" value="'+(a.cost?max:1)+'"></label>'+
          (started?'':isCourse(a.id)?'<p>Choose the reward when you use the completed course.</p>':'<label>Subject, location or goal <input name="note" maxlength="100"></label>')),
        [['accept',use?'Spend benefit':'Commit periods'],['back','Back']]);
      if(choice?.action==='accept')await recordDowntime(actor,{id:a.id,count:Number(choice.count),note:isCourse(a.id)?'Course':choice.note,use},s);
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
