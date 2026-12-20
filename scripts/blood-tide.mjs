import {MOD,role,kind,flags,isWounded,hits,eligibleSize,reactionDamage,attacks,feet,pulledPosition,isTeleport,turnKey,scheduleBell,bellStage} from './tide-engine.mjs';
import {esc} from './village-view.mjs';

const gm=()=>game.user.isGM&&game.users.activeGM?.id===game.user.id;
const list=scene=>scene?.tokens?.filter(t=>t.actor)??[];
const targets=()=>Array.from(game.user.targets,t=>t.document??t);
const active=(actor,key)=>actor?.effects?.filter(e=>!e.disabled&&kind(e)===key)??[];
const here=(actor,key,t)=>active(actor,key).filter(e=>!e.flags[MOD].token||e.flags[MOD].token===t.uuid);
const one=xs=>xs.length===1?xs[0]:null;
const findToken=actor=>actor?.token??one(list(canvas.scene).filter(t=>t.actor?.uuid===actor?.uuid&&t.object?.controlled))
 ??one(list(canvas.scene).filter(t=>t.actor?.uuid===actor?.uuid));
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const fail=err=>{console.error('Кровавый прилив',err);ui.notifications.warn(err.message);};
const chat=(t,text,privateGM=false)=>ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:t.actor,token:t}),content:'<p>'+esc(text)+'</p>',
 ...(privateGM?{whisper:ChatMessage.getWhisperRecipients('GM').map(u=>u.id)}:{})});
const img=key=>'modules/'+MOD+'/assets/blood-tide/'+key+'.svg';
const marker=(name,key,icon,props)=>({name,type:'base',img:img(icon),transfer:false,disabled:false,system:{changes:[]},flags:{...flags(key,props),dnd5e:{isTemporary:true}}});
const add=(actor,effect)=>actor.createEmbeddedDocuments('ActiveEffect',[effect]);
const flagged=(actor,key)=>actor?.items?.find(i=>kind(i)===key);
const activity=(actor,key)=>flagged(actor,key)?.system.activities?.find(a=>kind(a)===key);
const links=t=>here(t.actor,'line',t);
const tether=t=>list(t.parent).flatMap(v=>links(v).filter(e=>e.flags[MOD].source===t.uuid).map(e=>({v,e})));
const onScene=t=>check(t&&t.parent?.id===canvas.scene?.id,'Откройте лист нужного токена на текущей сцене.');
const lock=new Set();
async function exclusive(key,fn){
 if(lock.has(key))return;
 lock.add(key);
 try{return await fn();}finally{lock.delete(key);}
}
async function ask(title,content,ok='Применить'){
 return foundry.applications.api.DialogV2.wait({window:{title},classes:['ortes-dialog'],rejectClose:false,
  content:'<div class="ortes-form">'+content+'</div>',buttons:[
   {action:'apply',label:ok,callback:(_,b)=>Object.fromEntries(new FormData(b.form))},
   {action:'cancel',label:'Отмена',callback:()=>null}]});
}
const option=(value,text)=>'<option value="'+esc(value)+'">'+esc(text)+'</option>';
const choices=(ts,chosen)=>ts.slice().sort((a,b)=>Number(b===chosen)-Number(a===chosen)).map(t=>option(t.id,t.name)).join('');
const take=(ts,id)=>ts.find(t=>t.id===id);
const awake=t=>t.actor.system.attributes.hp.value>0&&!['dead','unconscious','incapacitated','stunned','paralyzed','petrified'].some(k=>t.actor.statuses?.has(k));
async function test(t,what,dc){
 const config={target:dc};
 const rolls=what==='thief'?await t.actor.rollToolCheck({...config,ability:'dex',tool:'thief'}):
  ['ath','slt','ste'].includes(what)?await t.actor.rollSkill({...config,skill:what}):
  await t.actor.rollSavingThrow({...config,ability:what});
 const r=rolls?.[0];
 if(!r)return null;
 return r.total>=dc;
}

// Use native attack and damage cards. Resolve the harpoon against the original token even if targets change.
const shots=new WeakMap();
export function beforeAttack(config,_dialog,message){
 const act=config.subject,actor=act?.actor??act?.item?.actor;
 const key=kind(act),who=role(actor);
 const victim=one(targets());
 if(!victim?.actor){
  if(key==='harpoon'){ui.notifications.warn('Выберите одну цель гарпуна.');return false;}
  return;
 }
 const aid=here(victim.actor,'distracted',victim)[0];
 if(!who&&!aid)return;
 const t=findToken(actor);
 if(!t)return;
 const validAid=aid&&t.disposition===aid.flags[MOD].side&&t.uuid!==aid.flags[MOD].source;
 if(validAid){
  config.advantage=true;
  if(message?.data){
   message.data.flags??={};
   message.data.flags[MOD]={...message.data.flags[MOD],tideHelp:aid.id};
  }
 }
 if(!key||!who)return;
 if(key==='harpoon'){
  if(tether(t).length){ui.notifications.warn('Гарпун уже застрял в добыче.');return false;}
  if(t===victim||feet(t,victim)>40.01){ui.notifications.warn('Гарпун достаёт до 40 футов.');return false;}
  shots.set(config,{t,victim});
 }
 if(key==='throw'){
  if(feet(t,victim)>20.01){ui.notifications.warn('Под водой трезубец достаёт только до 20 футов.');return false;}
  config.disadvantage=true;
 }
 if(who!=='saira'&&isWounded(victim.actor))config.advantage=true;
}
Hooks.on('dnd5e.preRollAttack',beforeAttack);
Hooks.on('dnd5e.postAttackRollConfiguration',(rolls,config)=>{
 if(rolls[0]&&shots.has(config))shots.set(rolls[0],shots.get(config));
});
Hooks.on('dnd5e.rollAttack',([roll],{subject})=>{
 if(!game.user.isGM||!roll)return;
 if(role(subject?.actor)==='saira')for(const e of active(subject.actor,'concealed'))void e.delete().catch(fail);
 if(kind(subject)!=='harpoon')return;
 const {t,victim}=shots.get(roll)??{t:findToken(subject.actor),victim:one(targets())};
 if(!t||!victim||!hits(roll,roll.options?.target??victim.actor.system.attributes.ac.value))return;
 void exclusive(t.uuid+'-hit',()=>embed(t,victim)).catch(fail);
});
export async function embed(t,victim){
 if(!eligibleSize(victim.actor)||tether(t).length||feet(t,victim)>40.01)return;
 if(await test(victim,'str',13)!==false)return;
 if(tether(t).length||!victim.parent.tokens.get(victim.id)||feet(t,victim)>40.01)return;
 await add(victim.actor,marker('Зазубренный гарпун · '+t.name,'line','harpooner',{source:t.uuid,token:victim.uuid,length:feet(t,victim),hp:5}));
 await chat(t,victim.name+' на гарпуне. Трос можно перерубить или извлечь гарпун действием.');
}
async function multi(t){
 const [strike,count]=attacks[role(t.actor)];
 const victim=one(targets());
 check(victim?.actor&&victim!==t,'Выберите одну цель серии. Для разных целей используйте отдельные атаки.');
 const range=feet(t,victim);
 const mode=range>5.01?({trident:'throw',spear:'harpoon'})[strike]??strike:strike;
 check(range<=({throw:20.01,harpoon:40.01}[mode]??5.01),'Цель вне досягаемости.');
 const a=activity(t.actor,mode);
 check(a,'На листе отсутствует основная атака.');
 const swings=mode==='harpoon'?1:count;
 for(let i=0;i<swings;i++){
  if(one(targets())?.uuid!==victim.uuid||!awake(t))break;
  const [roll]=await a.rollAttack({}, {configure:false})??[];
  if(!roll)break;
  if(hits(roll,roll.options.target??victim.actor.system.attributes.ac.value)){
   if(one(targets())?.uuid!==victim.uuid)break;
   await a.rollDamage({ability:roll.options.ability,isCritical:roll.isCritical},{configure:false});
  }
 }
}

export function restrictMove(t,move,options={}){
 const ropes=links(t),chained=active(t.actor,'chains').length;
 if(!(ropes.length||chained)||isTeleport(move)||options[MOD]?.forced||move.method==='undo')return;
 if(chained){ui.notifications.warn('Сайра прикована к якорю.');return false;}
 const path=move.passed?.waypoints??[];
 const points=[...path,move.destination].map(p=>({parent:t.parent,width:t.width,height:t.height,x:p.x??t.x,y:p.y??t.y,elevation:p.elevation??t.elevation}));
 for(const line of ropes){
  const data=line.flags[MOD],source=list(t.parent).find(x=>x.uuid===data.source);
  if(source&&points.some(p=>feet(p,source)>Math.max(data.length,feet(t,source))+.05)){
   ui.notifications.warn('Дальше не пускает трос гарпуна.');return false;
  }
 }
}
Hooks.on('preMoveToken',restrictMove);
async function freeOnTeleport(t){
 const effects=[...links(t),...active(t.actor,'chains')];
 if(effects.length)await t.actor.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));
}
Hooks.on('moveToken',(t,m)=>{
 if(!gm()||!t.actor)return;
 if(isTeleport(m))void freeOnTeleport(t).catch(fail);
});
Hooks.on('deleteToken',t=>{
 if(!gm())return;
 if(role(t.actor)==='harpooner')for(const {e} of tether(t))void e.delete().catch(fail);
});
async function reel(t){
 const line=tether(t)[0];
 check(line,'Сначала пронзите цель гарпуном.');
 const {v,e}=line;
 if(await test(v,'str',13)!==false||!v.actor.effects.get(e.id))return;
 const pos=pulledPosition(v,t);
 if(!pos)return;
 const results=await v.parent.moveTokens({[v.id]:{destination:{...pos,action:'swim',snapped:false},
  constrainOptions:{ignoreCost:true,ignoreWalls:false}}},{[MOD]:{forced:true}});
 const done=results[v.id];
 if(done===false)ui.notifications.info('Перемещение прервано препятствием.');
 if(v.actor.effects.get(e.id))await e.setFlag(MOD,'length',feet(v,t));
}

// The bell stays at the guard's starting location even after he leaves or is killed.
const guardOf=scene=>list(scene).find(t=>t.flags?.[MOD]?.bellGuard);
Hooks.on('combatStart',(c,update)=>{
 const guard=guardOf(c.scene);
 if(!game.user.isGM||!guard)return;
 const {x,y,elevation}=guard;
 foundry.utils.setProperty(update,'flags.'+MOD+'.bellPoint',{x,y,elevation});
});
function bellPoint(c,t){
 const point=c.getFlag(MOD,'bellPoint');
 return point?{...point,parent:t.parent,width:1,height:1}:guardOf(t.parent)??t;
}

// Resolve the check on the rescuer's sheet. No actor permissions are handed out.
async function obstacle(t,type){
 const line=type==='rope'?tether(t)[0]:null;
 const v=line?.v??t,e=line?.e??active(t.actor,'chains')[0];
 const bell=type==='bell',rope=type==='rope',combat=game.combat;
 if(bell)check(combat?.started&&combat.scene?.id===t.parent.id,'Начните бой на текущей сцене.');
 else check(e,rope?'На тросе никого нет.':'Сайра уже свободна.');
 const data=bell?combat.getFlag(MOD,'tideBell'):e.flags[MOD];
 if(bell)check(!data?.disabled,'Колокол уже выведен из строя.');
 const hp=data?.hp??(bell?15:10);
 const location=bell?bellPoint(combat,t):v;
 const nearby=list(t.parent).filter(a=>awake(a)&&feet(a,location)<=5.01&&(rope||a!==v||bell));
 const selected=one(targets());
 const actions=bell?[['thief','Воровские инструменты · СЛ 13']]:rope?[['ath','Атлетика · СЛ 13'],['slt','Ловкость рук · СЛ 13']]:
  [['thief','Воровские инструменты · СЛ 14'],['ath','Атлетика · СЛ 17'],['key','Открыть ключом Варраша']];
 actions.push(['damage','Нанести урон предмету'],['release',bell?'Заклинить механизм':'Освободить вручную']);
 const fd=await ask(bell?'Колокол':rope?'Гарпун · '+v.name:'Цепи Сайры',
  '<p>КД '+(bell?15:rope?12:17)+' · Осталось хитов '+hp+'</p><label>Действие<select name="action">'+actions.map(a=>option(...a)).join('')+'</select></label>'+
  '<label>Кто проходит проверку<select name="helper">'+choices(nearby,selected)+'</select></label>'+
  '<label>Урон после попадания<input name="damage" type="number" min="0" step="1" value="0"></label>');
 if(!fd)return;
 let left=0;
 if(fd.action==='damage'){
  const n=Number(fd.damage);
  check(Number.isSafeInteger(n)&&n>0,'Укажите урон по предмету.');
  left=Math.max(0,hp-n);
 }else if(!['key','release'].includes(fd.action)){
  const helper=take(nearby,fd.helper);
  check(helper,'В пределах 5 футов нужен персонаж для проверки.');
  if(!await test(helper,fd.action,bell||rope?13:fd.action==='ath'?17:14))return;
 }
 if(bell)await combat.setFlag(MOD,'tideBell',{...combat.getFlag(MOD,'tideBell'),hp:left,disabled:!left});
 else if(left)await e.setFlag(MOD,'hp',left);
 else await e.delete();
 await chat(t,left?'Осталось хитов у предмета — '+left:bell?'Колокол замолк.':v.name+' больше не удерживается.');
}
// A single damage application can contain multiple types. Keep only its matching operation.
const wounds=new WeakSet();
Hooks.on('dnd5e.calculateDamage',(actor,parts,options)=>{
 if(role(actor)==='baron'&&options&&reactionDamage(parts))wounds.add(options);
});
Hooks.on('dnd5e.applyDamage',(actor,amount,options)=>{
 if(!game.user.isGM||amount<=0||!wounds.has(options)||role(actor)!=='baron')return;
 wounds.delete(options);
 const t=findToken(actor);
 if(t&&awake(t))void exclusive(t.uuid+'-blood',()=>blood(t,true)).catch(fail);
});
function curse(v){
 const e=marker('Проклятие Варраша','curse','baron',{});
 const penalty=/^(m|м)$/i.test(v.actor.system.attributes.movement.units)?'-3':'-10';
 const change=(key,value)=>({_id:foundry.utils.randomID(),key,type:'add',value,priority:20,phase:'initial',conditions:'{}',replacement:''});
 e.system.changes=[change('system.attributes.movement.bonus',penalty),change('system.traits.ci.value','invisible')];
 e.description='<p>Все скорости существа уменьшаются на 10 футов. Оно не получает преимуществ от состояния «Невидимый». Исчадия в пределах 120 футов от него знают его местоположение даже сквозь преграды. Проклятие оканчивается, когда существо завершает короткий или продолжительный отдых.</p>';
 return e;
}
async function blood(t,auto=false){
 const stamp=turnKey(game.combat,t);
 if(stamp&&t.getFlag(MOD,'tideReaction')===stamp){
  if(!auto)ui.notifications.warn('Реакция Варраша уже потрачена.');
  return;
 }
 const near=list(t.parent).filter(v=>v!==t&&feet(t,v)<=5.01);
 if(!near.length){if(!auto)ui.notifications.warn('В радиусе 5 футов нет целей.');return;}
 const chosen=targets();
 const fd=await ask('Кровь исчадия · реакция',near.map(v=>'<label><input type="checkbox" name="'+v.id+'" '+
  ((chosen.length?chosen.includes(v):v.disposition!==t.disposition)?'checked':'')+'>'+esc(v.name)+'</label>').join(''),'Обрызгать');
 if(!fd||!awake(t))return;
 const victims=near.filter(v=>fd[v.id]&&feet(t,v)<=5.01);
 if(!victims.length)return;
 if(stamp)await t.setFlag(MOD,'tideReaction',stamp);
 const die=await new Roll('3d6').evaluate();
 await die.toMessage({speaker:ChatMessage.getSpeaker({actor:t.actor,token:t}),flavor:'Кровь исчадия · кислота'});
 for(const v of victims){
  const passed=await test(v,'con',14);
  if(passed===null){ui.notifications.warn('Проверка для '+v.name+' отменена. Эффект пропущен.');continue;}
  if(passed)continue;
  if(!active(v.actor,'curse').length)await add(v.actor,curse(v));
  await v.actor.applyDamage([{type:'acid',value:die.total,properties:new Set()}]);
  await chat(t,v.name+' поражён кровью. Урон применён, проклятие действует до отдыха.');
 }
}
Hooks.on('dnd5e.restCompleted',(actor,result)=>{
 if(result?.canceled||!actor?.isOwner)return;
 const ids=active(actor,'curse').map(e=>e.id);
 if(ids.length)void actor.deleteEmbeddedDocuments('ActiveEffect',ids).catch(fail);
});
async function sense(t,manual=false){
 const near=list(t.parent).filter(v=>active(v.actor,'curse').length&&feet(t,v)<=120.01);
 if(!near.length&&!manual)return;
 const cells=near.map(v=>{
  const {i,j}=canvas.grid.getOffset({x:v.x+v.width*canvas.grid.size/2,y:v.y+v.height*canvas.grid.size/2});
  return v.name+' · ряд '+(i+1)+', столбец '+(j+1)+', высота '+v.elevation;
 });
 await chat(t,cells.join(' · ')||'Проклятых в пределах 120 футов нет.',true);
}
async function command(t){
 const sharks=list(t.parent).filter(v=>['hunter','white'].includes(role(v.actor))&&!v.hidden&&awake(v)&&feet(t,v)<=120.01);
 check(sharks.length,'В радиусе 120 футов нет доступных акул.');
 const prey=list(t.parent).filter(v=>v!==t&&!v.hidden&&!sharks.includes(v));
 const fd=await ask('Акулья телепатия',sharks.map(v=>'<label><input type="checkbox" name="'+v.id+'" checked>'+esc(v.name)+'</label>').join('')+
  '<label>Приказ<select name="prey">'+choices(prey,one(targets()))+'<option value="">Снять приказ</option></select></label>','Передать');
 if(!fd)return;
 const target=take(prey,fd.prey);
 for(const shark of sharks.filter(v=>fd[v.id])){
  if(target)await shark.setFlag(MOD,'tidePrey',{target:target.id,source:t.id});
  else await shark.unsetFlag(MOD,'tidePrey');
 }
}
async function help(t){
 const v=one(targets());
 check(!active(t.actor,'chains').length,'Сначала освободите Сайру.');
 check(v&&v!==t&&v.disposition!==t.disposition&&feet(t,v)<=5.01,'Выберите противника рядом с Сайрой.');
 await expireHelp(t.parent,t.uuid);
 await add(v.actor,marker('Сайра отвлекает','distracted','saira',{source:t.uuid,token:v.uuid,side:t.disposition}));
}
async function expireHelp(scene,uuid){
 for(const v of list(scene))for(const e of here(v.actor,'distracted',v)){
  if(!uuid||e.flags[MOD].source===uuid)await e.delete();
 }
}
Hooks.on('createChatMessage',m=>{
 const id=m.flags?.[MOD]?.tideHelp;
 if(!id||!gm()||m.type!=='attack')return;
 const scene=game.scenes.get(m.speaker.scene)??canvas.scene;
 const attacker=scene?.tokens.get(m.speaker.token)??one(list(scene).filter(t=>t.actorId&&t.actorId===m.speaker.actor));
 if(!attacker)return;
 for(const target of m.system?.targets??[]){
  const v=list(scene).find(t=>t.uuid===(target.token?.uuid??target.token));
  const e=v&&here(v.actor,'distracted',v).find(x=>x.id===id);
  if(e&&attacker.disposition===e.flags[MOD].side&&attacker.uuid!==e.flags[MOD].source)void e.delete().catch(fail);
 }
});
async function hide(t){
 check(!active(t.actor,'chains').length,'Сначала освободите Сайру.');
 const [roll]=await t.actor.rollSkill({skill:'ste',target:15})??[];
 if(!roll||roll.total<15)return;
 const old=active(t.actor,'concealed');
 if(old.length)await t.actor.deleteEmbeddedDocuments('ActiveEffect',old.map(e=>e.id));
 const hidden=marker('В укрытии · СЛ '+roll.total,'concealed','saira',{dc:roll.total});
 hidden.type='condition';
 hidden.system.type='invisible';
 hidden.statuses=['hiding','invisible'];
 hidden.description='<p>Для обнаружения Сайры требуется успешная проверка Мудрости (Внимательность) СЛ '+roll.total+'.</p>';
 await add(t.actor,hidden);
 await chat(t,'Сайра скрылась. СЛ обнаружения — '+roll.total+'.',true);
}
async function alarm(t){
 const c=game.combat;
 check(c?.started&&c.scene?.id===t.parent.id,'Начните бой на текущей сцене.');
 check(feet(t,bellPoint(c,t))<=5.01,'До колокола больше 5 футов.');
 const bell=scheduleBell(c.getFlag(MOD,'tideBell'),c.round);
 await c.setFlag(MOD,'tideBell',bell);
 await chat(t,'Пять быстрых ударов колокола разносятся по поляне.');
 await chat(t,'Белая Пасть появится в начале раунда '+bell.due+'.',true);
}
export async function advanceBell(c){
 const bell=c.getFlag(MOD,'tideBell'),stage=bellStage(bell,c.round);
 if(stage==='warn'){
  await c.setFlag(MOD,'tideBell',{...bell,warned:true});
  await ChatMessage.create({content:'<p>К северу от поляны сгибаются водоросли. Между стеблями мелькает огромный белёсый силуэт.</p>'});
 }else if(stage==='arrive'){
  const candidates=list(c.scene).filter(t=>role(t.actor)==='white'&&awake(t));
  const t=one(candidates.filter(v=>v.hidden))??one(candidates);
  if(!t){if(!bell.missing){
   await c.setFlag(MOD,'tideBell',{...bell,missing:true});
   ui.notifications.warn('Пришла Белая Пасть. Поставьте одну гигантскую акулу на сцену у северного входа.');
  }return;}
  if(t.hidden)await t.update({hidden:false});
  let cb=c.combatants.find(b=>b.tokenId===t.id);
  if(!cb)[cb]=await c.createEmbeddedDocuments('Combatant',[{tokenId:t.id,actorId:t.actorId,sceneId:c.scene.id,hidden:false}]);
  if(cb.hidden)await cb.update({hidden:false});
  if(cb.initiative==null)await c.rollInitiative([cb.id],{updateTurn:true});
  await c.setFlag(MOD,'tideBell',{...bell,arrived:true});
  await chat(t,'Белая Пасть прорывается на поляну!');
 }
}
async function startTurn(c,change){
 if('round' in change||'turn' in change)await exclusive(c.id+'-arrival',()=>advanceBell(c));
 const t=c.combatant?.token;
 if(!t?.actor)return;
 if(role(t.actor)==='saira')await expireHelp(t.parent,t.uuid);
 if(t.actor.system.details?.type?.value==='fiend'&&c.scene?.id===canvas.scene?.id)await sense(t);
 const order=t.getFlag(MOD,'tidePrey');
 if(!order)return;
 const victim=t.parent.tokens.get(order.target),caller=t.parent.tokens.get(order.source);
 if(!victim||!caller||!awake(caller)||feet(caller,t)>120.01||!awake(victim))await t.unsetFlag(MOD,'tidePrey');
 else await chat(t,'Приказ от '+caller.name+' — атаковать '+victim.name+'.',true);
}
Hooks.on('updateCombat',(c,change)=>{
 if(gm()&&c.started&&('round' in change||'turn' in change))void startTurn(c,change).catch(fail);
});
Hooks.on('deleteCombat',c=>{
 if(!gm())return;
 void expireHelp(c.scene).catch(fail);
 for(const t of list(c.scene))if(t.getFlag(MOD,'tidePrey'))void t.unsetFlag(MOD,'tidePrey').catch(fail);
});
const actions={multi,reel,blood,command,alarm,help,hide,sense:t=>sense(t,true),
 rope:t=>obstacle(t,'rope'),release:t=>obstacle(t,'release'),bell:t=>obstacle(t,'bell')};
export async function runAction(a){
 const key=kind(a),t=findToken(a.actor??a.item.actor);
 onScene(t);
 check(game.user.isGM,'Это действие ведёт мастер.');
 if(!['release','bell','rope'].includes(key))check(awake(t),'Существо не может действовать.');
 return exclusive(t.uuid+'-'+key,()=>actions[key](t));
}
Hooks.on('dnd5e.preUseActivity',a=>{
 if(!role(a.item?.actor)||!Object.hasOwn(actions,kind(a)))return;
 void runAction(a).catch(fail);
 return false;
});
