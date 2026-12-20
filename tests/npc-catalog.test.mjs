import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
globalThis.Hooks={on(){},once(){}};
globalThis.foundry={applications:{api:{ApplicationV2:class{}}}};
const {catalogRows,NpcCatalog}=await import('../scripts/npc-catalog.mjs');
const {cleanupNpcFolders}=await import('../scripts/npc-directory.mjs');
const json=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const manifest=json('module.json');

test('one catalog entry per name, both variants open their own original compendium UUIDs',async()=>{
 const packs=new Map();
 for(const {name} of manifest.packs.filter(p=>p.type==='Actor')){
  const ds=json('packs-src/'+name+'.json');
  if(name==='key-npcs')ds.push(json('exports/majima.json'));
  const key=manifest.id+'.'+name;
  packs.set(key,{getIndex:async()=>ds,getUuid:id=>'Compendium.'+key+'.Actor.'+id});
 }
 const rows=await catalogRows(packs);
 assert.equal(rows.flat().length,77);
 assert.equal(rows.length,75);
 assert.equal(new Set(rows.flat().map(d=>d.uuid)).size,77);
 const variants=name=>rows.find(a=>a[0].name===name);
 assert.deepEqual(variants('Альдевальд Моркант').map(x=>x.subtitle).sort(),['истинный облик','человеческий облик']);
 assert.deepEqual(variants('Сайлас Вейн').map(x=>x.cr).sort(),[2,3]);
 assert.ok(variants('Сайлас Вейн').some(x=>x.search.includes('раэсса')));
 assert.equal(rows.flat().filter(d=>d.search.includes('кровавый прилив')).length,6);
 assert.equal(variants('Маджима')[0].cr,'1/2');
 globalThis.game={user:{isGM:false},packs};
 const app=new NpcCatalog();
 assert.equal(await app._renderHTML(),'');
 game.user.isGM=true;
 const html=await app._renderHTML();
 assert.equal((html.match(/<article /g)||[]).length,75);
 assert.equal((html.match(/<strong>Альдевальд Моркант/g)||[]).length,1);
 assert.equal((html.match(/data-uuid=/g)||[]).length,77);
});

test('remove only empty named sidebar folders below Мир Ортес, preserve subfolders, foreign packs and Actor folders',async()=>{
 const removed=[];
 const f=(id,name,folder='root',type='Compendium')=>({id,name,folder,type,delete:async opts=>{
  assert.equal(opts.deleteContents,false);assert.equal(opts.deleteSubfolders,false);removed.push(id);
 }});
 const root=f('root','Мир Ортес',null);
 const folders=[root,f('n','NPC'),f('s','Суйгу'),f('h','Железные Гончие',{id:'n'}),f('p','Суйгу'),f('q','Железные гончие'),f('child','Моё','q'),f('other','Суйгу',null),f('a','Суйгу','root','Actor'),f('b','Другое')];
 globalThis.game={folders,packs:new Map([['foreign',{folder:{id:'p'}}]])};
 await cleanupNpcFolders(root);
 assert.deepEqual(removed,['s','h']);
});
