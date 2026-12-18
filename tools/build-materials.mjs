// Run with Node 24 and @foundryvtt/foundryvtt-cli 3.0.5 installed.
import {compilePack,extractPack} from '@foundryvtt/foundryvtt-cli';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {catalog as expected} from '../scripts/materials.mjs';
const icons=JSON.parse(readFileSync('tools/material-icons.json','utf8'));
const catalog=`
# Universal Stock
1|Generic Crafting Material|Sorted offcuts, fasteners and reusable supplies. Each unit can replace one copper piece of any required ingredient. Specific materials are consumed first.
# Metals and Alloys
10|Copper Wire|A coil of soft drawn copper bends around a narrow mandrel without snapping. Use it for clasps, winding coils or binding a cracked haft.
50|Iron Rivets|A paper twist holds square shanks and broad heads. Hammer them cold through leather or heat them for plate repairs.
100|Steel Billet|A compact bar bears a smith’s punch mark. Its even grain takes an edge and holds a spring temper.
250|Brass Sheet|Thin rolled brass takes crisp engraved markings. Cut it into dial faces, hinges or decorative armor fittings.
500|Silver Filament|Hair-fine silver lies wound around a bone spindle. Inlay it in a focus or weave it through ritual embroidery.
1000|Cold Iron Stock|A dark bar wrapped in oiled canvas retains its forge scale. A smith can shape it into a guard, buckle or blade core.
# Wood and Natural Fibers
1|Dry Tinder|Teased bark curls catch a spark even in a sheltered camp. Pack a pinch into a fire starter or smoke charge.
5|Flax Tow|Short combed fibers absorb oil readily. Twist them into wicks or pack them into seams before sealing.
10|Cordage|A hank of waxed hemp resists fraying. Lash tool heads, bind grips or replace a frayed pack strap.
25|Seasoned Wood|Straight-grained offcuts have dried slowly under cover. Split them into arrow shafts, dowels or tool handles.
100|Yew Stave|Pale sapwood and darker heartwood flex together. Shape the stave into a bow limb or spring trap.
500|Heartwood Burl|Tight swirling grain resists splitting around small fittings. Turn it into a wand grip or a keepsake box.
# Hides and Textiles
5|Waxed Thread|Beeswax coats this linen cord so stitches stay tight. Use it for leather seams or a stitched book spine.
20|Canvas Roll|A densely woven strip sheds a light rain. Patch tents and sails or line a traveling case.
50|Tanned Leather|A supple hide square has a clean flesh side. Cut straps, wrap handles or reinforce an armor joint.
100|Felt Padding|Layers of pressed wool soften impacts and muffle rattling. Fit them beneath plates or around fragile glassware.
250|Spidersilk Skein|A fine strand stretches under tension and springs back. Braid a snare line or sew a concealed pocket.
1000|Drake Hide|Overlapping scales remain attached to a flexible backing. Trim them into a bracer facing or a heat shield.
# Stone and Glass
1|Mineral Dust|A packet of sifted abrasive grit removes burrs. Mix with water to lap a blade or polish a lens.
10|Clay Block|Fine damp clay holds a sharp impression. Press it into a casting mold or sculpt a seal.
25|Slate Tile|This flat blue stone splits into smooth leaves. Score a marking tablet or cut a heatproof work surface.
50|Glass Blank|A bubble-free disc awaits grinding. Polish it into a gauge window or a small mirror.
100|Obsidian Flake|A glossy fracture leaves a razor edge. Knapp it into a surgical blade or scraping tool.
500|Quartz Prism|Clear facets break light into narrow bands. Align it in a sight, lantern shutter or optical instrument.
# Alchemy and Foraging
5|Bitterroot|Dried roots release a sharp scent when crushed. Steep them as a bitter base for a field preparation.
10|Pine Resin|Amber beads soften over a low flame. Seal a flask stopper or blend the resin into adhesive.
25|Charcoal Powder|Finely milled charcoal binds impurities. Layer it in a filter or add it to black pigment.
50|Distilled Solvent|A stoppered vial holds a clear volatile liquid. Use a few drops to clean residue or extract plant oils.
100|Alchemical Reagents|Paired packets of dried salts and stabilizer stay separate until mixed. Prepare a reactive base for a bomb or elixir.
500|Mooncap Spores|A waxed envelope protects pale luminous spores from daylight. Suspend them in oil for glow ink or a tracer dye.
# Mechanical Components
10|Metal Fittings|Small brass collars and ferrules prevent wood from splitting. Seat one at the end of a shaft or tool handle.
25|Tension Spring|This tempered coil stores a short burst of force. Fit a latch, trigger or retracting catch.
50|Gear Pair|Matched brass wheels mesh with little play. Install them together to change the speed of a winding mechanism.
100|Mechanical Parts|A tin holds pivots, washers and tiny pinions. Rebuild a lock or replace a worn construct joint.
250|Precision Bearing|Polished rollers turn smoothly inside a hardened ring. Mount a rotating platform or stabilize a drill spindle.
1000|Clockwork Escapement|A jeweled lever releases one tooth at a time. Regulate a timer or a construct’s repeating motion.
# Arcane and Inscription
10|Parchment|A scraped vellum leaf accepts fine lettering on either face. Cut it into scroll strips or bind it into a formula book.
25|Ink Concentrate|A dark cake dissolves on a wet brush. Copy a diagram or mark the boundaries of a binding circle.
100|Etching Supplies|A ceramic stylus and acid resist allow fine grooves in metal. Lay out a rune or inscribe a maker’s mark.
250|Arcane Residue|Violet motes cling to the inside of a sealed vial. Mix them into ink or prime an enchantment channel.
500|Elemental Essence|A restless shimmer moves inside a crystal ampoule. Use it to tune a focus or stabilize an elemental inscription.
2500|Resonant Core|Nested crystal shells ring at a steady pitch. Seat one in a construct or a complex magical instrument.
# Gems and Precious Stock
50|Gem Fragments|Tiny colored chips reflect bright points of light. Set them into mosaic work or crush them for a polishing paste.
100|Pearl Dust|An iridescent powder floats on the surface of oil. Stir it into lacquer for a luminous finish.
500|Garnet Cabochon|A domed red stone fits a shallow bezel. Mount it in a pommel or use it as a focus marker.
1000|Gold Leaf|Fine sheets lie between protective papers. Gild a small icon or trace a conductive pattern.
2500|Sapphire Lens|A polished blue disc resists scratching. Fit it in a precision sight or an arcane viewing device.
5000|Diamond Shard|A hard clear point bears a natural cutting edge. Mount it in an engraving bit or a fine glass cutter.
`;
const source=mkdtempSync(join(tmpdir(),'materials-'));
const check=mkdtempSync(join(tmpdir(),'verify-'));
const id=name=>createHash('sha256').update('pf2e-gestalt:'+name).digest('hex').slice(0,16);
const docs=new Map();
function add(doc,collection){
  assert(!docs.has(doc._id));
  doc._key='!'+collection+'!'+doc._id;
  docs.set(doc._id,doc);
  writeFileSync(join(source,doc._id+'.json'),JSON.stringify(doc));
}
let folder;
for(const line of catalog.trim().split('\n')){
  if(line.startsWith('# ')){
    const name=line.slice(2);
    folder=id(name);
    add({_id:folder,name,type:'Item',folder:null,sorting:'a',sort:docs.size*100000,color:'#78603b',flags:{}},'folders');
    continue;
  }
  const [value,name,description]=line.split('|'),cp=Number(value),gp=(cp/100).toFixed(2);
  assert(icons[name]?.startsWith('icons/')&&description&&Number.isSafeInteger(cp)&&cp>0);
  const price=cp%100===0?{gp:cp/100}:cp%10===0?{sp:cp/10}:{cp};
  add({_id:id(name),name,type:'treasure',folder,img:icons[name],effects:[],
    flags:{'pf2e-gestalt':{materialCP:cp}},
    system:{category:null,quantity:1,price:{value:price,per:1},bulk:{value:0},level:{value:0},
      traits:{value:[],rarity:'common'},rules:[],publication:{title:'PF2E Homebrew Rules',license:'ORC',remaster:true},
      description:{value:'<p>'+description+'</p><table><tr><th>Market value</th><th>Crafting Credit</th></tr><tr><td>'+gp+' GP</td><td>'+gp+' GP equivalent</td></tr></table><p>Values are per unit. While held, this stack counts toward Crafting Credit when enabled. Spending it consumes units. Selling it replaces its credit with the sale proceeds.</p><p>Crafting stock only. This grants no special material effects or formula access.</p>'}}
  },'items');
}
const dest='dist/crafting-materials';
rmSync(dest,{recursive:true,force:true});
await compilePack(source,dest);
await extractPack(dest,check);
const extracted=readdirSync(check).map(f=>JSON.parse(readFileSync(join(check,f))));
assert.equal(extracted.length,58);
assert.deepEqual(Object.fromEntries(extracted.filter(d=>d.type==='treasure').map(d=>[d.name,d.flags['pf2e-gestalt'].materialCP])),expected);
for(const doc of extracted)assert.deepEqual(doc,docs.get(doc._id));
console.log('Verified 49 materials and 9 folders');
for(const d of [source,check])rmSync(d,{recursive:true});
