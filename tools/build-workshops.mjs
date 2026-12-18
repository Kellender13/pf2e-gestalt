// Run from repository root with @foundryvtt/foundryvtt-cli 3.0.5 installed.
import {compilePack,extractPack} from '@foundryvtt/foundryvtt-cli';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const data=[
  ['Standard',1,6,2,0,1,0,15,1,'A covered bench, drying racks and shared hand tools give artisans a permanent place to work. Provides a basic workspace.'],
  ['Specialized',3,10,3,1,2,0,18,1,'A precision bench and calibrated gauges support demanding fabrication. Grants a +1 circumstance bonus to workshop checks.'],
  ['Advanced',6,18,4,2,4,1,22,2,'A powered tool line lets crafters prepare components in parallel. Grants +1 to workshop checks and reduces work time by 25%.'],
  ['Masterwork',10,32,6,4,6,2,27,2,'A finishing room and assay station allow exacting quality checks. Grants +2 to workshop checks and reduces work time by 25%.'],
  ['Legendary',15,54,8,6,10,4,34,3,'Artisans share a precision foundry with an enchanted assembly hall. Grants +2 to workshop checks and halves work time.']
];
const src=mkdtempSync(join(tmpdir(),'workshops-'));
const check=mkdtempSync(join(tmpdir(),'workshops-check-'));
const dest='packs/city-workshops';
const ids=data.map(row=>'homebrew-workshop-'+row[0].toLowerCase());
const docs=data.map(([tier,level,rp,lumber,stone,ore,luxuries,dc,rank,notes],i)=>{
  const name=tier+' Workshop',_id='HBRWorkshop0000'+(i+1);
  const structureData={id:ids[i],name,traits:['building'],lots:1,level,affectsDowntime:true,notes,
    upgradeFrom:i?[ids[i-1]]:[],construction:{rp,lumber,stone,ore,luxuries,dc,skills:[{skill:'industry',proficiencyRank:rank}]}};
  const img='icons/svg/anvil.svg';
  return {_id,_key:'!actors!'+_id,name,type:'npc',img,items:[],effects:[],
    prototypeToken:{name,actorLink:false,width:1,height:1,disposition:0,texture:{src:img},flags:{pf2e:{linkToActorSize:false}}},
    flags:{'pf2e-kingmaker-tools':{structureData},'pf2e-gestalt':{workshopTier:i+1}},
    system:{attributes:{hp:{value:rp,max:rp}},details:{level:{value:level},publicNotes:
      '<p>'+notes+'</p><p>One lot. Industry DC '+dc+'. Construction costs '+rp+' RP, '+lumber+' Lumber, '+stone+' Stone, '+ore+' Ore and '+luxuries+' Luxuries.</p><p>Use Kingmaker Tools to build or upgrade this structure. Crafting benefits require the matching workshop settings and GM approval.</p>'}}};
});
for(const d of docs)writeFileSync(join(src,d._id+'.json'),JSON.stringify(d));
await compilePack(src,dest);
await extractPack(dest,check);
const out=readdirSync(check).map(f=>JSON.parse(readFileSync(join(check,f))));
assert.equal(out.length,docs.length);
for(const d of docs)assert.deepEqual(out.find(o=>o._id===d._id),d);
console.log('Verified five city workshop actors');
for(const d of [src,check])rmSync(d,{recursive:true});
