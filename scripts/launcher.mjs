import {newSchedule} from './downtime.mjs';
import {MODULE_ID} from './constants.mjs';
import {openWorkshops} from './workshops.mjs';
import {openGuide} from './handbook.mjs';
const report=e=>ui.notifications.error(e.message??String(e));
const packs=['workshop-upgrades','city-workshops','crafting-materials','handbook'];
const esc=s=>foundry.utils.escapeHTML(String(s));
export async function openLauncher(){
  const mod=game.modules.get(MODULE_ID);
  const rows=await Promise.all(packs.map(async name=>{
    const pack=game.packs.get(MODULE_ID+'.'+name);
    const label=mod.packs?.find?.(p=>p.name===name)?.label??pack?.metadata?.label??name;
    try{
      const index=await pack?.getIndex();
      return {name,label,count:index?.size??0,status:!pack?'Missing':index.size?index.size+' entries':'Empty'};
    }catch(e){return {name,label,count:0,status:e.message};}
  }));
  const boards=game.settings.get(MODULE_ID,'workshopBoardsEnabled');
  const a=await foundry.applications.api.DialogV2.wait({window:{title:'PF2E Homebrew Rules · '+mod.version},position:{width:620},rejectClose:false,
    content:'<p>Workshop Boards & Scenes · '+(boards?'Enabled':'Disabled')+'</p><table>'+rows.map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.status)+'</td></tr>').join('')+'</table>'+
      (rows.some(r=>!r.count)?'<p>For missing or empty packs, back up the world and reinstall the module from its release manifest in Foundry Setup. Source archives are not installable releases.</p>':'')+
      '<label>Compendium <select name="pack">'+rows.filter(r=>r.count).map(r=>'<option value="'+r.name+'">'+esc(r.label)+'</option>').join('')+'</select></label>',
    buttons:[{action:'close',label:'Close',callback:()=>null},{action:'workshops',label:'Workshops',callback:()=>'workshops'},
      ...(game.settings.get(MODULE_ID,'expandedDowntime')?[{action:'downtime',label:'Downtime',callback:()=>'downtime'}]:[]),
      {action:'guide',label:'Handbook',callback:()=>'guide'},{action:'pack',label:'Browse pack',callback:(_,b)=>b.form.elements.pack.value}]});
  if(!a)return;
  if(a==='workshops')return openWorkshops();
  if(a==='downtime')return newSchedule();
  if(a==='guide')return openGuide();
  if(!packs.includes(a))return;
  const pack=game.packs.get(MODULE_ID+'.'+a);
  const entries=Array.from((await pack.getIndex()).values()).sort((a,b)=>a.name.localeCompare(b.name));
  const choice=await foundry.applications.api.DialogV2.wait({window:{title:pack.metadata.label},rejectClose:false,
    content:'<select name="entry" size="10" style="height:18em;width:100%">'+entries.map(e=>'<option value="'+e._id+'">'+esc(e.name)+'</option>').join('')+'</select>',
    buttons:[{action:'close',label:'Close',callback:()=>null},{action:'view',label:'Open entry',callback:(_,b)=>b.form.elements.entry.value}]});
  if(choice)(await pack.getDocument(choice))?.sheet.render(true);
}
export function registerLauncher(){
  if(!game.settings.registerMenu)return;
  class Launcher extends foundry.applications.api.ApplicationV2 {
    async render(){try{await openLauncher();}catch(e){report(e);}return this;}
  }
  game.settings.registerMenu(MODULE_ID,'openLauncher',{name:'Workshops, Downtime, Compendiums & Handbook',label:'Open module tools',icon:'fas fa-hammer',type:Launcher,restricted:true});
}
