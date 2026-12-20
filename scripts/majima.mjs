const MOD='bagrovoe-bleeding',id='SeogpZvV3otnFOiS';
export function upgradePlan(actor,template){
 const s=template.system,hp=actor.system.attributes.hp;
 const update={_id:actor.id,'system.details.cr':s.details.cr,'system.attributes.ac.flat':s.attributes.ac.flat,
  'system.attributes.hp.max':s.attributes.hp.max,'system.attributes.hp.formula':s.attributes.hp.formula,
  'system.attributes.hp.value':hp.value>0?Math.max(1,s.attributes.hp.max-(hp.max-hp.value)):0,
  'system.attributes.movement.speeds.walk':s.attributes.movement.speeds.walk,
  ['flags.'+MOD+'.majimaRevision']:2};
 for(const key of ['str','dex','con','wis'])update['system.abilities.'+key+'.value']=s.abilities[key].value;
 for(const key of ['prc','ste'])update['system.skills.'+key+'.value']=s.skills[key].value;
 for(const key of ['ideal','bond','flaw'])if(!actor.system.details[key])update['system.details.'+key]=s.details[key];
 if(!actor.system.details.biography.public)update['system.details.biography.public']=s.details.biography.public;
 if(actor.system.details.biography.value?.includes('На этой стадии Маджима')||!actor.system.details.biography.value)
  update['system.details.biography.value']=s.details.biography.value;
 const updates=[],data=[];
 for(const item of template.items){
  const old=actor.items.get(item._id)??actor.items.find(i=>i.type===item.type&&i.name===item.name);
  if(!old){data.push(item);continue;}
  item.system.uses.spent=old.system.uses?.spent??0;
  updates.push({_id:old.id,system:item.system,effects:item.effects,flags:item.flags});
 }
 const ops=[{documentName:'Actor',action:'update',updates:[update]}];
 if(updates.length)ops.push({documentName:'Item',action:'update',parent:actor,updates});
 if(data.length)ops.push({documentName:'Item',action:'create',parent:actor,data});
 return ops;
}
async function upgrade(actor){
 if(!game.user.isGM||actor.pack||actor.system.details.cr>=0.5)return;
 const ok=await foundry.applications.api.DialogV2.confirm({window:{title:'Маджима · ПО 1/2'},content:'<p>Обновить характеристики, защиту, хиты, навыки и три способности Маджимы? Сохранится полученный урон. Настройки этих способностей будут заменены.</p>',defaultYes:false,rejectClose:false});
 if(!ok)return;
 const template=await game.packs.get(MOD+'.key-npcs').getDocument(id);
 const result=await foundry.documents.modifyBatch(upgradePlan(actor,template.toObject()));
 if(!result?.length||result.some(group=>!group?.length))throw Error('Проверьте изменения в листе Маджимы.');
 ui.notifications.info('Маджима обновлён до ПО 1/2.');
}
Hooks.on('getHeaderControlsActorSheetV2',(sheet,controls)=>{
 const a=sheet.actor;
 if(!game.user.isGM||a?.type!=='npc'||a.pack||a.isToken||a.system.details.cr>=0.5)return;
 if(a.id!==id&&!(a.name==='Маджима'&&a.system.details.type.value==='plant')&&!a._stats?.compendiumSource?.endsWith('.key-npcs.Actor.'+id))return;
 controls.push({icon:'fa-solid fa-seedling',label:'Маджима · повысить до ПО 1/2',action:'ortesMajima',onClick:()=>upgrade(a).catch(e=>ui.notifications.error(e.message))});
});
