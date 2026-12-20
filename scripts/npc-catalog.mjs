import {deploy} from './tide-deployment.mjs';
import {esc} from './village-view.mjs';

const MOD='bagrovoe-bleeding';
const sources={
 'actors':'Багровое Причастие',
 'blood-tide':'Кровавый прилив',
 'iron-hounds':'Железные Гончие',
 'suigu-residents':'Суйгу',
 'westerholm-residents':'Вестерхольм',
 'key-npcs':'Личности и организации'
};
const normalize=text=>text.toLowerCase().replaceAll('ё','е').trim();
const crLabel=cr=>({0.125:'1/8',0.25:'1/4',0.5:'1/2'}[cr]??cr);

export async function catalogRows(packs){
 const lists=await Promise.all(Object.entries(sources).map(async ([key,label])=>{
  const collection=MOD+'.'+key,pack=packs.get(collection);
  if(!pack)return [];
  const index=await pack.getIndex({fields:['flags.'+MOD+'.category','system.details.cr','system.details.type.subtype']});
  return Array.from(index.values(),d=>{
   const category=d.flags?.[MOD]?.category||pack.folders?.get(d.folder)?.name||'';
   const detail=category.startsWith(d.name+' — ')?category.slice(d.name.length+3):category;
   const subtitle=key==='key-npcs'&&detail?detail:[...new Set([label,detail].filter(Boolean))].join(' · ');
   const search=normalize([d.name,label,detail,key==='blood-tide'?'Три удара в глубине Нерисса Зелёная Завеса':'',d.system?.details?.type?.subtype].join(' '));
   return {collection,id:d._id,uuid:d.uuid??pack.getUuid(d._id),name:d.name,img:d.img,subtitle,search,cr:crLabel(d.system?.details?.cr)};
  });
 }));
 const groups=new Map();
 for(const d of lists.flat()){
  const name=normalize(d.name);
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(d);
 }
 return [...groups.values()].sort((a,b)=>a[0].name.localeCompare(b[0].name,'ru'));
}

function entry(variants){
 const d=variants[0];
 const actions=variants.map(v=>`<button type="button" draggable="true" data-uuid="${esc(v.uuid)}" data-collection="${esc(v.collection)}" data-id="${esc(v.id)}" data-search="${esc(v.search)}" title="Открыть лист или перетащить в раздел актёров">
   <span>${esc(v.subtitle)}</span><b>${v.cr!=null?'ПО '+esc(v.cr):'Лист'}</b><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`).join('');
 return `<article draggable="${variants.length===1}"><img loading="lazy" src="${esc(d.img||'icons/svg/mystery-man.svg')}" alt="" draggable="false"><div><strong>${esc(d.name)}</strong>${actions}</div></article>`;
}

export class NpcCatalog extends foundry.applications.api.ApplicationV2{
 static DEFAULT_OPTIONS={id:'ortes-npc-catalog',classes:['ortes-villages'],position:{width:620,height:700},window:{title:'Мир Ортес — Все NPC',resizable:true}};
 async _renderHTML(){
  if(!game.user.isGM)return '';
  const rows=await catalogRows(game.packs);
  return `<div class="ortes-body ortes-catalog"><header><input type="search" aria-label="Поиск NPC" placeholder="Имя, поселение или организация"><output></output></header><div data-tide-tools class="ortes-actions"><button type="button" data-tide-filter>Кровавый прилив</button><button type="button" data-tide-place hidden>Расставить засаду · 9 токенов</button></div>
   ${rows.map(entry).join('')}<p hidden>Ничего не найдено. Попробуйте другое имя или место.</p></div>`;
 }
 _replaceHTML(html,content){
  content.innerHTML=html;
  const input=content.querySelector('input[type=search]');
  if(!input)return;
  const list=Array.from(content.querySelectorAll('article'));
  const filter=content.querySelector('[data-tide-filter]'),place=content.querySelector('[data-tide-place]');
  filter.onclick=()=>{input.value=normalize(input.value)==='кровавый прилив'?'':'Кровавый прилив';input.oninput();input.focus();};
  place.onclick=()=>void deploy().catch(e=>ui.notifications.error(e.message));
  input.oninput=()=>{
   const tide=normalize(input.value)==='кровавый прилив';
   filter.textContent=tide?'Все NPC':'Кровавый прилив';
   place.hidden=!tide;
   const words=normalize(input.value).split(/\s+/);
   let count=0;
   for(const row of list){
    const variants=row.querySelectorAll('button');
    for(const b of variants)b.hidden=!words.every(w=>b.dataset.search.includes(w));
    row.hidden=Array.from(variants).every(b=>b.hidden);
    if(!row.hidden)count++;
   }
   content.querySelector('output').textContent=count+' / '+list.length;
   content.querySelector('p').hidden=count>0;
  };
  input.oninput();
  input.focus();
  const action=e=>{
   const row=e.target.closest('article');
   if(!row)return;
   const choices=row.querySelectorAll('button:not([hidden])');
   return e.target.closest('button[data-uuid]')??(choices.length===1?choices[0]:null);
  };
  content.ondragstart=e=>{
   const b=action(e);
   if(b)e.dataTransfer.setData('text/plain',JSON.stringify({type:'Actor',uuid:b.dataset.uuid}));
  };
  content.onclick=async e=>{
   const b=action(e);
   if(!b||!game.user.isGM)return;
   try{
    const actor=await game.packs.get(b.dataset.collection).getDocument(b.dataset.id);
    if(!actor)throw Error('Не удалось найти лист NPC.');
    await actor.sheet.render({force:true});
   }catch(error){ui.notifications.error(error.message);}
  };
 }
}

let catalog;
Hooks.on('renderCompendiumDirectory',(app,html)=>{
 if(!game.user?.isGM)return;
 const root=html?.querySelector?html:html?.[0];
 if(!root)return;
 const cards=Object.keys(sources).map(key=>root.querySelector('li.compendium[data-pack="'+MOD+'.'+key+'"]')).filter(e=>e&&!e.hidden);
 if(!cards.length)return;
 const first=cards[0],list=first.parentElement;
 if(list.querySelector(':scope > .ortes-catalog-link'))return;
 const group=cards.filter(e=>e.parentElement===list);
 const li=document.createElement('li');
 li.className='ortes-catalog-link';
 li.innerHTML='<button type="button"><i class="fa-solid fa-users" aria-hidden="true"></i> Все NPC · Поиск</button><button type="button" aria-label="Исходные библиотеки" title="Исходные библиотеки" aria-expanded="false"><i class="fa-solid fa-folder-tree" aria-hidden="true"></i></button>';
 const [open,toggle]=li.querySelectorAll('button');
 open.onclick=async()=>{
  try{catalog??=new NpcCatalog();await catalog.render({force:true});}
  catch(error){showPacks(true);ui.notifications.error('Не удалось открыть каталог NPC. '+error.message);}
 };
 function showPacks(show){
  toggle.setAttribute('aria-expanded',String(show));
  for(const card of group)card.classList.toggle('ortes-hidden-pack',!show);
 }
 toggle.onclick=()=>showPacks(toggle.getAttribute('aria-expanded')!=='true');
 first.before(li);
 showPacks(false);
});
