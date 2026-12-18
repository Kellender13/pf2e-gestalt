// Run with @foundryvtt/foundryvtt-cli 3.0.5 installed.
import {compilePack,extractPack} from '@foundryvtt/foundryvtt-cli';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {TIERS,UPGRADES} from '../scripts/workshop-rules.mjs';
const id=s=>createHash('sha256').update('upgrade:'+s).digest('hex').slice(0,16);
const source=mkdtempSync(join(tmpdir(),'upgrade-')),check=mkdtempSync(join(tmpdir(),'verify-'));
const dest='packs/workshop-upgrades';
const docs=new Map();
function add(doc,collection){
  doc._key='!'+collection+'!'+doc._id;
  docs.set(doc._id,doc);
  writeFileSync(join(source,doc._id+'.json'),JSON.stringify(doc));
}
for(const u of UPGRADES){
  const folder=id(u.group);
  if(!docs.has(folder))add({_id:folder,name:u.group,type:'Item',folder:null,sorting:'a',color:'#896444',flags:{}},'folders');
  add({_id:id(u.id),name:u.name,type:'equipment',folder,img:u.img,effects:[],
    flags:{'pf2e-gestalt':{upgradeId:u.id}},
    system:{quantity:1,price:{value:{gp:u.price},per:1},bulk:{value:0},level:{value:[0,1,3,6,10,15][u.tier]},
    traits:{value:[],rarity:'common'},rules:[],usage:{value:'held-in-two-hands'},
    description:{value:'<p><strong>'+TIERS[u.tier]+' or higher · 1 lot · '+u.price+' GP</strong></p><p>'+u.description+'</p><p>Install through the workshop board. Only one per workshop. Adjacency requires a shared edge. Carrying this item grants no benefits.</p>'}}},'items');
}
await compilePack(source,dest);
await extractPack(dest,check);
const out=readdirSync(check).map(f=>JSON.parse(readFileSync(join(check,f))));
assert.equal(out.length,20);
for(const d of out)assert.deepEqual(d,docs.get(d._id));
console.log('Verified 16 upgrades in four folders');
for(const d of [source,check])rmSync(d,{recursive:true});
