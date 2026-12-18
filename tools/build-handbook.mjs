import {compilePack,extractPack} from '@foundryvtt/foundryvtt-cli';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,readdirSync,cpSync,createWriteStream} from 'node:fs';
import {finished} from 'node:stream/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import {chapters} from './handbook-content.mjs';
const manifest=JSON.parse(readFileSync('module.json'));
const v=manifest.version, mod=manifest.id;
const temp=mkdtempSync(join(tmpdir(),'hbr-guide-'));
const read=async path=>{
  const src=join(temp,path),out=src+'-read';
  cpSync(path,src,{recursive:true});
  await extractPack(src,out);
  return readdirSync(out).map(f=>JSON.parse(readFileSync(join(out,f))));
};
const inventory={},buildings=[];
for(const p of manifest.packs.filter(p=>p.name!=='handbook')){
  const docs=(await read(p.name==='crafting-materials'?'dist/crafting-materials':p.path)).filter(d=>!d._key.startsWith('!folders!'));
  inventory[p.name]=docs.length;
  if(p.name==='city-workshops')for(const d of docs)buildings.push(d.flags['pf2e-kingmaker-tools'].structureData);
}
const notes=readFileSync('RELEASE-NOTES.md','utf8');
const pages=chapters(manifest,notes,buildings,inventory);
const pdfName='PF2E-Homebrew-Rules-v'+v+'.pdf';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const id=k=>createHash('sha256').update('handbook-'+k).digest('hex').slice(0,16);
const number=n=>String(n).padStart(2,'0');
function html(b){
  if(typeof b==='string')return '<p>'+esc(b)+'</p>';
  if(b.heading)return '<h2>'+esc(b.heading)+'</h2>';
  if(b.note)return '<blockquote><p>'+esc(b.note)+'</p></blockquote>';
  return '<table><thead><tr>'+b.head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+b.rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
const journal={_id:'HBRHandbook00001',_key:'!journal!HBRHandbook00001',name:manifest.title+' • v'+v,folder:null,sort:0,flags:{[mod]:{version:v}},categories:[],
 pages:pages.map((p,i)=>({_id:id(p.key),_key:'!journal.pages!HBRHandbook00001.'+id(p.key),name:number(i+1)+' · '+p.title,
   type:'text',title:{show:true,level:1},sort:(i+1)*100000,flags:{[mod]:{chapter:p.key}},
   text:{format:1,content:'<p><strong>'+esc(p.section)+' · v'+v+'</strong> · <a href="modules/'+mod+'/docs/'+pdfName+'">Printable PDF</a></p>'+
     '<img src="modules/'+mod+'/assets/workshops/'+p.art+'.webp" alt="" width="82" height="82">'+p.blocks.map(html).join('')}}))};
assert.equal(new Set(journal.pages.map(p=>p._id)).size,pages.length);
const src=join(temp,'source');mkdirSync(src);
writeFileSync(join(src,'guide.json'),JSON.stringify(journal));
mkdirSync('dist',{recursive:true});
const pack='dist/handbook';
rmSync(pack,{recursive:true,force:true});
await compilePack(src,pack);
const [actual]=await read(pack);
assert.equal(actual.pages.length,pages.length);
for(const p of journal.pages)assert.equal(actual.pages.find(a=>a._id===p._id)?.text.content,p.text.content);
rmSync(temp,{recursive:true,force:true});
const images={};
for(const art of new Set(pages.map(p=>p.art)))images[art]=await sharp('assets/workshops/'+art+'.webp').resize(180).png().toBuffer();
const doc=new PDFDocument({size:'LETTER',margin:0,autoFirstPage:false,info:{Title:manifest.title+' | Handbook v'+v,Author:'Chris Marino'}});
const stream=createWriteStream('dist/'+pdfName);
doc.pipe(stream);
const ink='#1C3035',accent='#176259',gold='#B87A31',paper='#FAF8F2',pale='#E7EFEB';
function rect(x,y,w,h,color){doc.rect(x,y,w,h).fill(color);}
function text(s,x,y,width,font,size,color=ink,options={}){
  doc.fillColor(color).font(font).fontSize(size).text(String(s),x,y,{width,lineGap:1.5,...options});
}
const sans='Helvetica',bold='Helvetica-Bold',serif='Times-Bold';
function frame(page){
  doc.addPage();rect(0,0,612,792,paper);rect(0,0,612,6,gold);
  rect(42,741,528,1,'#D6CBB9');
  text('PF2E  /  HOMEBREW RULES     •     v'+v,42,753,410,bold,9,accent);
  text(number(page)+'   /   '+number(pages.length+1),468,753,102,bold,9,ink,{align:'right'});
}
frame(1);rect(0,6,612,207,ink);
text('FOUNDRY VTT    /    FIELD GUIDE                                      v'+v,42,40,485,bold,10,'#EAC58B');
text('PF2E Homebrew',42,73,437,serif,43,paper);
text('Rules',42,117,385,serif,43,paper);
text('Player instructions and GM reference',44,173,400,sans,13,'#D5E4DB');
doc.image(images.forge,420,43,{fit:[145,145]});
text('Contents',42,237,528,serif,25);
const col=Math.ceil(pages.length/2);
pages.forEach((p,i)=>{
  const x=i<col?42:316,y=277+(i%col)*Math.min(35,Math.floor(418/col));
  if(y>713)throw Error('Extend contents page');
  rect(x,y+25,250,0.55,'#D6CBB9');
  text(number(i+2),x,y,24,bold,10,gold);
  text(p.title,x+28,y-1,222,bold,10.5,ink);
  doc.goTo(x,y-3,249,24,p.key);
});
text('Select a chapter to jump to its page. Select CONTENTS on any page to return.',42,706,530,sans,10,accent);
doc.addNamedDestination('contents','Fit');
for(const [index,p] of pages.entries()){
  frame(index+2);
  doc.addNamedDestination(p.key,'Fit');doc.outline.addItem(p.title);
  text(number(index+1)+'    /    '+p.section.toUpperCase(),42,33,405,bold,9.5,accent);
  text('CONTENTS',476,33,94,bold,9.5,accent,{align:'right',goTo:'contents'});
  text(p.title,42,63,450,serif,p.title.length>30?25:29);
  doc.image(images[p.art],502,51,{fit:[68,68]});
  rect(42,128,528,1,gold);
  function body(sz,paint){
    let y=145;
    const measure=(s,w,font,size)=>doc.font(font).fontSize(size).heightOfString(String(s),{width:w,lineGap:1.5});
    for(const b of p.blocks){
      if(b.head){
        for(const [n,row] of [b.head,...b.rows].entries()){
          const font=n?sans:bold,size=sz-.75;
          const height=12+Math.max(...row.map((s,i)=>measure(s,528*b.widths[i]-14,font,size)));
          if(paint){
            rect(42,y,528,height,n?(n%2?pale:'#F2EEE4'):accent);
            let x=42;
            row.forEach((s,i)=>{const w=528*b.widths[i];text(s,x+7,y+6,w-14,font,size,n?ink:'#FFFFFF');x+=w;});
          }
          y+=height;
        }
        y+=13;continue;
      }
      const s=typeof b==='string'?b:b.heading||b.note;
      const font=b.heading?serif:b.note?bold:sans,size=b.heading?sz+5:b.note?sz-.6:sz;
      const w=b.note?500:528,h=measure(s,w,font,size);
      if(paint){
        if(b.note){rect(42,y,528,h+22,'#F5E6CB');rect(42,y,4,h+22,gold);}
        text(s,b.note?56:42,y+(b.note?11:0),w,font,size,b.heading?accent:ink);
      }
      y+=h+(b.note?33:b.heading?5:12);
    }
    return y-10;
  }
  let size=12.5;
  while(body(size,false)>725&&size>8.75)size-=.25;
  if(body(size,false)>725)throw Error('Page overflow '+p.title);
  body(size,true);
}
doc.end();await finished(stream);
console.log('Verified '+pages.length+' handbook chapters for v'+v+' and wrote dist/'+pdfName);
