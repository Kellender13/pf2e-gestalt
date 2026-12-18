import {MODULE_ID} from './constants.mjs';
const title='PF2E Homebrew Rules';
const sourceKey='moduleHandbook';
const getGuide=()=>game.journal?.contents?.find(j=>j.flags?.[MODULE_ID]?.[sourceKey]===true);
const packKey=MODULE_ID+'.handbook';
const signature=p=>JSON.stringify([p.name,p.type,p.text?.content??'',p.title?.show??true]);
function fingerprint(p){
  let n=2166136261;
  for(const ch of signature(p))n=Math.imul(n^ch.codePointAt(0),16777619);
  return (n>>>0).toString(16);
}
async function source(){
  const guide=await game.packs.get(packKey)?.getDocument('HBRHandbook00001');
  if(!guide)throw Error('The module handbook pack is missing. Reinstall from the release manifest.');
  return guide;
}
export async function syncGuide(){
  if(!game.user.isGM||!game.journal||!game.packs||game.users?.activeGM?.id&&game.users.activeGM.id!==game.user.id)return;
  if(!game.settings.get(MODULE_ID,'worldHandbook'))return;
  const version=game.modules.get(MODULE_ID).version;
  let journal=getGuide();
  if(journal?.flags[MODULE_ID].guideVersion===version)return journal;
  const master=await source();
  const pages=master.pages.contents.map(p=>p.toObject());
  if(!journal){
    journal=await foundry.documents.JournalEntry.create({name:title,ownership:{default:2},flags:{[MODULE_ID]:{[sourceKey]:true}},pages:[]});
    if(!journal)throw Error('Handbook creation was cancelled.');
  }
  const existing=new Map(journal.pages.contents.filter(p=>p.flags?.[MODULE_ID]?.chapter).map(p=>[p.flags[MODULE_ID].chapter,p]));
  const add=[],edit=[];
  for(const data of pages){
    const key=data.flags[MODULE_ID].chapter,prior=existing.get(key);
    delete data._id;
    if(!prior){add.push(data);continue;}
    if(prior.flags[MODULE_ID].original&&fingerprint(prior)!==prior.flags[MODULE_ID].original){
      // Retain local content, links and embedded page ID. A fresh managed page replaces it in the guide.
      await prior.update({name:prior.name+' (local copy)',['flags.'+MODULE_ID+'.-=chapter']:null});
      add.push(data);
    }else edit.push({_id:prior.id,name:data.name,sort:data.sort,text:data.text,title:data.title});
  }
  if(edit.length)await journal.updateEmbeddedDocuments('JournalEntryPage',edit);
  if(add.length)await journal.createEmbeddedDocuments('JournalEntryPage',add);
  const stamps=journal.pages.contents.filter(p=>p.flags?.[MODULE_ID]?.chapter).map(p=>({_id:p.id,['flags.'+MODULE_ID+'.original']:fingerprint(p)}));
  if(stamps.length)await journal.updateEmbeddedDocuments('JournalEntryPage',stamps);
  await journal.setFlag(MODULE_ID,'guideVersion',version);
  return journal;
}
export async function openGuide(){
  const journal=getGuide();
  const doc=journal?.visible?journal:await source();
  return doc.sheet.render(true);
}
