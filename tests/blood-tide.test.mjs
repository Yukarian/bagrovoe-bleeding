import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MOD,role,kind,roster,feet,pulledPosition,hits,reactionDamage,turnKey,eligibleSize} from '../scripts/tide-engine.mjs';
import {placement,deploy} from '../scripts/tide-deployment.mjs';
const docs=JSON.parse(fs.readFileSync('packs-src/blood-tide.json'));
const byRole=key=>docs.find(a=>role(a)===key);
const hooks={},chat=[],dialogs=[];
const collection=(entries=[])=>Object.assign(entries,{get(id){return this.find(d=>d.id===id)}});
globalThis.Hooks={on:(k,fn)=>hooks[k]=fn};
globalThis.ui={notifications:{warn(m){throw Error(m)},info(){}}};
globalThis.ChatMessage={getSpeaker:({token})=>({token:token.id}),create:async m=>chat.push(m),getWhisperRecipients:()=>[]};
let i=0;
globalThis.foundry={utils:{randomID:()=>String(++i)},applications:{api:{DialogV2:{wait:async()=>dialogs.shift()}}}};
globalThis.Roll=class{async evaluate(){return {total:11,toMessage:async()=>{}}}};
const {advanceBell,runAction,beforeAttack,embed,restrictMove}=await import('../scripts/blood-tide.mjs');
const next=()=>new Promise(resolve=>setImmediate(resolve));
const act=(t,k)=>t.actor.items.find(x=>kind(x)===k).system.activities[0];
const user={id:'master',isGM:true,targets:new Set()};
function fixture(){
 const scene={id:'sea',tokens:collection(),grid:{size:100,distance:5,units:'ft'},dimensions:{sceneRect:{x:0,y:0,width:3200,height:2400}}};
 scene.moveTokens=async instructions=>{
  const [id]=Object.keys(instructions);
  assert.equal(instructions[id].constrainOptions.ignoreWalls,false);
  return {[id]:await scene.tokens.get(id).move(instructions[id].destination)};
 };
 const combat={id:'c',scene,combatants:[],turns:[],turn:0,started:true,round:1,bell:null,
  getFlag:(m,k)=>k==='tideBell'?combat.bell:combat[k],setFlag:async(m,k,v)=>combat.bell=v,
  createEmbeddedDocuments:async(k,[d])=>{const b={id:'cb',...d};combat.combatants.push(b);return [b]},
  rollInitiative:async()=>combat.combatants[0].initiative=17};
 globalThis.game={user,users:{activeGM:user},combat,scenes:new Map([[scene.id,scene]])};
 globalThis.canvas={scene,grid:{size:100,getOffset:()=>({i:0,j:0})}};
 chat.length=dialogs.length=0;user.targets.clear();
 function spawn(key,x=0,elevation=0){
  const actor=structuredClone(byRole(key)),t={actor,parent:scene,name:actor.name,x:x*100,y:0,elevation,id:'t'+ ++i,
   width:actor.prototypeToken.width,height:actor.prototypeToken.height,depth:actor.prototypeToken.depth,disposition:actor.prototypeToken.disposition,
   getFlag:(m,k)=>t[k],setFlag:async(m,k,v)=>t[k]=v,unsetFlag:async(m,k)=>delete t[k],update:async data=>Object.assign(t,data),
   move:async pos=>{Object.assign(t,pos);return true;}};
  t.uuid='Scene.sea.Token.'+t.id;
  actor.token=t;actor.isOwner=true;actor.uuid=t.uuid+'.Actor.a';actor.statuses=new Set();
  actor.system.attributes.ac.value=actor.system.attributes.ac.flat;
  actor.rollSavingThrow=actor.rollSkill=actor.rollToolCheck=async()=>[{total:actor.result??7}];
  actor.applyDamage=async parts=>actor.damage=parts;
  const effects=actor.effects=collection(actor.effects);
  function attach(e){
   e.id=e._id??String(++i);e.setFlag=async(m,k,v)=>e.flags[m][k]=v;
   e.delete=async()=>effects.splice(effects.indexOf(e),1);
  }
  effects.forEach(attach);
  actor.createEmbeddedDocuments=async(k,ds)=>{ds.forEach(attach);effects.push(...ds);return ds;};
  actor.deleteEmbeddedDocuments=async(k,ids)=>{for(const id of ids)await effects.get(id)?.delete();};
  for(const item of actor.items){
   item.actor=actor;
   item.system.activities=Object.values(item.system.activities);
   for(const a of item.system.activities){a.actor=actor;a.item=item;}
  }
  scene.tokens.push(t);return t;
 }
 return {spawn,scene,combat};
}
test('six templates, independent tokens, correct native attacks and 5600 XP with delayed shark',()=>{
 assert.equal(docs.length,6);
 assert.deepEqual([...new Set(roster.map(r=>r[0]))].sort(),docs.map(role).sort());
 const expected={baron:7,warrior:3,harpooner:5,white:9,hunter:6};
 const ids=new Set();
 for(const a of docs){
  assert.equal(a.prototypeToken.actorLink,false);
  assert.ok(fs.existsSync(a.img.replace('modules/'+MOD+'/','')));
  assert.ok(a.system.attributes.movement.speeds.swim);
  for(const doc of [a,...a.items,...a.effects,...a.items.flatMap(i=>Object.values(i.system.activities))]){
   assert.ok(!ids.has(doc._id));ids.add(doc._id);
   assert.match(doc._id,/^[A-Za-z0-9]{16}$/);
   if(doc.type!=='attack')continue;
   assert.equal(doc.attack.ability,'str');
   const mod=Math.floor((a.system.abilities.str.value-10)/2);
   assert.equal(mod+(a.system.details.cr>=5?3:2),expected[role(a)]);
   assert.equal(doc.damage.parts[0].bonus,'@mod');
  }
 }
 assert.equal(roster.reduce((n,[role])=>n+({0.5:100,1:0,2:450,5:1800})[byRole(role).system.details.cr],0),5600);
 assert.equal(byRole('saira').system.attributes.hp.value,7);
 assert.equal(byRole('saira').effects[0].system.type,'restrained');
});
test('deploy imports six once, spawns nine with guard and hidden reinforcement and refuses duplicates',async()=>{
 const {scene}=fixture(),plan=placement(scene,-120);
 assert.equal(plan.length,9);assert.equal(plan[0].elevation,-115);
 assert.equal(plan.filter(t=>t.hidden).length,8);
 assert.equal(plan.filter(t=>t.flags[MOD].bellGuard).length,1);
 game.folders=[{name:'Кровавый прилив',type:'Actor',id:'f'}];
 game.packs=new Map([[MOD+'.blood-tide',{getDocuments:async()=>docs.map(d=>({...d,id:d._id}))}]]);
 game.actors=Object.assign([],{async importFromCompendium(_,id){
  const a=docs.find(a=>a._id===id),actor={...a,getTokenDocument:async data=>({toObject:()=>({...data,actor:a})})};
  game.actors.push(actor);return actor;
 }});
 scene.createEmbeddedDocuments=async(_,tokens)=>{scene.tokens.push(...tokens);return tokens;};
 dialogs.push(null);await deploy();assert.equal(game.actors.length,0);
 dialogs.push(0);await deploy();assert.equal(game.actors.length,6);
 assert.equal(scene.tokens.length,9);assert.equal(new Set(scene.tokens.map(t=>t.name)).size,9);
 await assert.rejects(deploy(),/уже есть/);
});
test('blood frenzy requires lost hp, ignores temp hp, combines with underwater trident disadvantage',()=>{
 const {spawn}=fixture(),t=spawn('baron'),v=spawn('saira',4);
 user.targets.add(v);
 const config={subject:act(t,'throw')};
 beforeAttack(config);assert.ok(config.advantage&&config.disadvantage);
 v.actor.system.attributes.hp.value=38;v.actor.system.attributes.hp.temp=20;
 const normal={subject:act(t,'trident')};beforeAttack(normal);assert.ok(!normal.advantage);
 assert.equal(hits({total:30,isFumble:true},16),false);
 assert.equal(hits({total:5,isCritical:true},22),true);
});
test('native multiattack rolls on target and rolls damage for hits only',async()=>{
 const {spawn}=fixture(),t=spawn('baron'),v=spawn('hunter',2);
 user.targets.add(v);
 const a=act(t,'trident'),results=[18,10,20],damage=[];
 a.rollAttack=async()=>{const total=results.shift();return [{total,options:{target:12,ability:'str'},isCritical:total===20}];};
 a.rollDamage=async c=>damage.push(c);
 await runAction(act(t,'multi'));
 assert.equal(results.length,0);assert.deepEqual(damage.map(d=>d.isCritical),[false,true]);
});
test('harpoons snapshot targets on native rolls, independent tethers, 3D range, failed save, pull, cutting, teleport',async()=>{
 const {spawn}=fixture(),h1=spawn('harpooner'),h2=spawn('harpooner',2),v=spawn('warrior',6);
 const config={subject:act(h1,'harpoon')},roll={total:16,options:{target:12}};
 user.targets.add(v);
 beforeAttack(config);hooks['dnd5e.postAttackRollConfiguration']([roll],config);
 user.targets.clear();hooks['dnd5e.rollAttack']([roll],{subject:config.subject});await next();
 await embed(h2,v);assert.equal(v.actor.effects.length,2);
 assert.equal(v.actor.effects[0].flags[MOD].source,h1.uuid);
 assert.throws(()=>restrictMove(v,{destination:{x:700}}),/трос/);
 assert.equal(restrictMove(v,{destination:{x:1000},passed:{waypoints:[{action:'blink'}]}}),undefined);
 await runAction(act(h1,'reel'));assert.equal(v.x,300);
 assert.equal(v.actor.effects[0].flags[MOD].length,15);
 dialogs.push({action:'damage',damage:'5'});await runAction(act(h2,'rope'));
 assert.equal(v.actor.effects.length,1);
 hooks.moveToken(v,{passed:{waypoints:[{action:'displace'}]}});await next();
 assert.equal(v.actor.effects.length,0);
 v.elevation=20;assert.equal(feet(v,h1),25);
 const p=pulledPosition(v,h1);assert.equal(p.x,120);assert.equal(p.elevation,8);
 v.actor.result=15;await embed(h1,v);assert.equal(v.actor.effects.length,0);
 assert.equal(eligibleSize(byRole('white')),false);
});
test('rest ends the curse, acid applied once, reaction refreshes on own turn only',async()=>{
 const {spawn,combat}=fixture(),t=spawn('baron'),v=spawn('saira',2);
 combat.turns=[{tokenId:v.id},{tokenId:t.id}];
 assert.equal(turnKey(combat,t),'c-0');
 assert.equal(reactionDamage([{type:'slashing',value:0}]),false);
 dialogs.push({[v.id]:'on'});
 const options={};hooks['dnd5e.calculateDamage'](t.actor,[{type:'piercing',value:3}],options);
 hooks['dnd5e.applyDamage'](t.actor,3,options);await next();
 assert.equal(v.actor.damage[0].type,'acid');assert.equal(v.actor.damage[0].value,11);
 assert.equal(v.actor.effects.find(e=>kind(e)==='curse').system.changes.length,2);
 await assert.rejects(runAction(act(t,'blood')),/потрачена/);
 combat.turn=1;assert.equal(turnKey(combat,t),'c-1');
 hooks['dnd5e.restCompleted'](v.actor,{});await next();assert.equal(v.actor.effects.length,1);
});
test('alarm in round 1, warning on 2, White Maw once on 3, sabotage before signal',async()=>{
 const {combat,spawn}=fixture(),t=spawn('warrior'),s=spawn('white');
 s.hidden=true;combat.bellPoint={x:0,y:0,elevation:0};
 const far=spawn('warrior',5); await assert.rejects(runAction(act(far,'alarm')),/больше 5/);
 await runAction(act(t,'alarm'));assert.equal(combat.bell.due,3);
 combat.round=2;await advanceBell(combat);assert.ok(s.hidden&&combat.bell.warned);
 combat.round=3;await advanceBell(combat);await advanceBell(combat);
 assert.equal(s.hidden,false);assert.equal(combat.combatants.length,1);
 combat.bell=null;dialogs.push({action:'damage',damage:'15'});await runAction(act(t,'bell'));
 await assert.rejects(runAction(act(t,'alarm')),/из строя/);
});
test('Saira checks the rescuer stats, helps once and expires on her turn',async()=>{
 const {spawn,combat}=fixture(),s=spawn('saira'),v=spawn('warrior',1),ally=spawn('hunter',-2);
 ally.disposition=1;ally.actor.result=18;
 dialogs.push({helper:ally.id,action:'ath'});await runAction(act(s,'release'));assert.equal(s.actor.effects.length,0);
 user.targets.add(v);await runAction(act(s,'help'));
 const config={subject:act(ally,'bite')},message={data:{}};
 beforeAttack(config,{},message);assert.ok(config.advantage);
 hooks.createChatMessage({...message.data,type:'attack',speaker:{scene:'sea',token:ally.id},system:{targets:[{token:v.uuid}]}});await next();
 assert.equal(v.actor.effects.length,0);
 await runAction(act(s,'help'));combat.combatant={token:s};hooks.updateCombat(combat,{turn:1});await next();assert.equal(v.actor.effects.length,0);
});

test('shark commands follow the individual shark and expire out of range',async()=>{
 const {spawn,combat}=fixture(),guard=spawn('warrior'),shark=spawn('hunter',3),prey=spawn('saira',5);
 dialogs.push({[shark.id]:'on',prey:prey.id});
 await runAction(act(guard,'command'));
 assert.equal(shark.tidePrey.target,prey.id);
 combat.combatant={token:shark};hooks.updateCombat(combat,{turn:1});await next();
 assert.match(chat.at(-1).content,/Сайра/);
 shark.x=5000;hooks.updateCombat(combat,{turn:2});await next();
 assert.equal(shark.tidePrey,undefined);
});

test('captivity blocks hiding, stealth result sets detection DC, attacking ends it',async()=>{
 const {spawn}=fixture(),s=spawn('saira');
 await assert.rejects(runAction(act(s,'hide')),/освободите/);
 dialogs.push({action:'key'});await runAction(act(s,'release'));
 s.actor.result=19;await runAction(act(s,'hide'));
 assert.equal(s.actor.effects[0].flags[MOD].dc,19);
 hooks['dnd5e.rollAttack']([{}],{subject:{actor:s.actor}});await next();
 assert.equal(s.actor.effects.length,0);
});
test('descriptions contain game rules only and all actions have matching tags',()=>{
 const scripted=['multi','reel','blood','command','alarm','help','hide','sense','rope','release','bell'];
 for(const d of docs)for(const item of d.items){
  const value=item.system.description.value;
  assert.ok(value.length>30);
  assert.doesNotMatch(value,/нажми|кнопк|ведущ|интерфейс|наш модуль|можно изменить|настройк|скрипт|чат|токен|foundry|техническ|выберит|автоматич/iu);
  const actions=Object.values(item.system.activities);
  if(scripted.includes(kind(item)))assert.equal(actions.length,1);
  for(const a of actions)assert.equal(kind(item),kind(a));
 }
});
