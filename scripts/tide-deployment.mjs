import {MOD,roster,role,units} from './tide-engine.mjs';
import {esc} from './village-view.mjs';

export function placement(scene,origin){
 const n=scene.grid.size,rect=scene.dimensions.sceneRect;
 if(rect.width<24*n||rect.height<20*n)throw Error('Для засады нужно не менее 24 × 20 клеток.');
 const cx=Math.floor((rect.x+rect.width/2)/n)*n,cy=Math.floor((rect.y+rect.height/2)/n)*n;
 const counters={};
 return roster.map(([key,dx,dy,h])=>{
  const i=counters[key]=(counters[key]??0)+1;
  return {key,i,x:cx+dx*n,y:cy+dy*n,elevation:origin+h/units(scene),hidden:!['saira'].includes(key),
   actorLink:false,flags:{[MOD]:{ambush:true,bellGuard:key==='warrior'&&i===2}}};
 });
}
let deploying=false;
export async function deploy(){
 if(deploying||!game.user.isGM)return;
 deploying=true;
 try{
  const scene=canvas.scene;
  if(!scene)throw Error('Откройте сцену для засады.');
  const existing=()=>scene.tokens.some(t=>t.flags?.[MOD]?.ambush||role(t.actor));
  if(existing())throw Error('Участники засады уже есть на этой сцене. Недостающих можно перетащить из каталога.');
  const origin=await foundry.applications.api.DialogV2.wait({window:{title:'Три удара в глубине'},rejectClose:false,classes:['ortes-dialog'],
   content:'<div class="ortes-form"><p>В центре сцены «'+esc(scene.name)+'» появятся Сайра и 8 скрытых врагов. Листы, которых ещё нет в мире, попадут в папку «Кровавый прилив».</p><label>Высота дна в единицах сцены<input name="base" type="number" value="0" step="any"></label><p>Север наверху карты. Оставьте Белую Пасть скрытой и вне боя до сигнала.</p></div>',
   buttons:[{action:'place',label:'Расставить',callback:(_,b)=>b.form.elements.base.valueAsNumber},{action:'cancel',label:'Отмена',callback:()=>null}]});
  if(typeof origin!=='number'||!Number.isFinite(origin)||canvas.scene!==scene||existing())return;
  const plan=placement(scene,origin);
  const pack=game.packs.get(MOD+'.blood-tide');
  const docs=await pack.getDocuments();
  const actors=new Map();
  let folder=game.folders.find(f=>f.type==='Actor'&&f.name==='Кровавый прилив'&&!f.folder);
  for(const key of new Set(plan.map(p=>p.key))){
   const source=docs.find(d=>role(d)===key);
   if(!source)throw Error('Не найден шаблон '+key);
   let actor=game.actors.find(a=>role(a)===key&&a._stats?.compendiumSource===source.uuid)
    ??game.actors.find(a=>role(a)===key&&a.name===source.name);
   if(!actor){
    folder??=await Folder.create({type:'Actor',name:'Кровавый прилив',color:'#185965'});
    actor=await game.actors.importFromCompendium(pack,source.id,{folder:folder.id},{renderSheet:false});
   }
   actors.set(key,actor);
  }
  const tokens=[];
  for(const {key,i,...pos} of plan){
   const a=actors.get(key);
   const name=a.name+(['hunter','warrior','harpooner'].includes(key)?' ('+i+')':'');
   const doc=await a.getTokenDocument({...pos,name,appendNumber:false,...(canvas.level?.id?{level:canvas.level.id}:{})},{parent:scene});
   tokens.push(doc.toObject());
  }
  if(canvas.scene!==scene||existing())return;
  const created=await scene.createEmbeddedDocuments('Token',tokens);
  if(created.length!==9)throw Error('Поставлено токенов — '+created.length+'. Проверьте ограничения сцены.');
  ui.notifications.info('Сайра и 8 врагов на сцене. Противники скрыты.');
 }finally{deploying=false;}
}
