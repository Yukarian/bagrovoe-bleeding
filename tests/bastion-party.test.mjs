import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transaction,roster,members,MOD} from '../scripts/bastion-vault.mjs';
import {freshVillage} from '../scripts/village-model.mjs';
import {migrateDevelopment,editEventDefinition,eligible,requestEvent,decideDevelopmentEvent,rollEvent,publicDevelopment} from '../scripts/village-development.mjs';
import {eventAtRoll,eventRange,eventDefinitions,markEvents} from '../scripts/village-event-catalog.mjs';
const user={name:'Игрок',id:'p',character:{id:'c'}},gm={id:'gm',isGM:true};
const party=()=>{
 const items=[{id:'blade',type:'weapon',name:'Сабля',system:{quantity:3},toObject(){return {_id:this.id,system:{...this.system},effects:[],name:this.name,type:this.type}}}];
 items.get=id=>items.find(i=>i.id===id);
 const actor={type:'character',id:'c',name:'А',system:{currency:{pp:2,gp:40,sp:10,cp:8},bastion:{name:'Цитадель'}},items,testUserPermission:u=>u===user||u===gm};
 const vault={type:'group',id:'g',system:{currency:{pp:3,gp:0,sp:0,cp:0}},items:[]};
 return {actor,vault};
};
test('native roster follows sheet, never grants other players permission',()=>{
 const {actor}=party();
 actor.items.push({name:'Кузница',type:'facility'});
 const rows=roster([gm,user,{id:'z'}],[actor],{availableForActor:()=>true},[actor.id]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].sheets[0].bastion,'Цитадель');
 assert.deepEqual(rows[0].sheets[0].rooms,['Кузница']);
 assert.equal(rows[0].name,user.name);
});
test('default party excludes Рав’ка and unrelated owners, explicit IDs and empty choices override it',()=>{
 const chars=['Август Флорентин','Заак Буревестник','Кассиан Рикотисс','Фауст Гезельшафт','Элиас Кровен','Рав’ка','Гриффит'].map((name,id)=>({name,id:String(id),type:'character',hasPlayerOwner:true}));
 const all=[...chars,{name:chars[0].name,id:'npc',type:'npc'}];
 assert.deepEqual(members(all),chars.slice(0,5));
 assert.deepEqual(members(all,['npc','4','6']),[chars[4],chars[6]]);
 assert.deepEqual(members(all,[]),[]);
 assert.deepEqual(members([...all,{...chars[0],id:'copy'}]),chars.slice(1,5));
});
test('everyone sets one vault balance without a character, stale and invalid edits are rejected',()=>{
 const {actor,vault}=party();
 const req={kind:'balance',key:'gp',value:4,previous:0};
 for(const key of ['pp','gp','sp','cp']){
  const value=key==='pp'?0:12;
  const edit={...req,key,value,previous:vault.system.currency[key]};
  for(const who of [gm,user,{id:'unassigned'}]){
   assert.deepEqual(transaction(vault,null,who,edit).batch,[{action:'update',documentName:'Actor',updates:[{_id:vault.id,['system.currency.'+key]:value}]}]);
  }
 }
 assert.throws(()=>transaction(vault,actor,user,{...req,previous:5}),/изменилась/);
 for(const value of [-1,1e9+1,0.5,'1',Infinity])assert.throws(()=>transaction(vault,actor,user,{...req,value}));
 for(const key of ['__proto__','ep','gp.test'])assert.throws(()=>transaction(vault,actor,user,{...req,key}));
 assert.throws(()=>transaction(vault,actor,user,{kind:'coins',coins:{gp:1}}));
});
test('drag transfers a stack or part of it, manual entry cannot set stats',()=>{
 const {actor,vault}=party();
 const req={kind:'item',item:'blade',quantity:1};
 const [create,remove]=transaction(vault,actor,user,req).batch;
 assert.equal(create.parent,vault);
 assert.equal(create.data[0].system.quantity,1);
 assert.equal(remove.updates[0]['system.quantity'],2);
 assert.equal(transaction(vault,actor,user,{...req,quantity:3}).batch[1].action,'delete');
 assert.throws(()=>transaction(vault,actor,user,{...req,quantity:4}));
 actor.items[0].system.equipped=true;
 assert.throws(()=>transaction(vault,actor,user,req));
 const manual=transaction(vault,actor,user,{kind:'manual',quantity:1,name:'Письмо',type:'weapon',system:{damage:999}});
 assert.equal(manual.batch[0].data[0].type,'loot');
 assert.deepEqual(manual.batch[0].data[0].system,{quantity:1});
});
test('1–15 share one flag, no repeat in manual or automatic mode, private reversible marks',()=>{
 let s=migrateDevelopment(freshVillage('Вестерхольм'));
 const e=eventAtRoll(s,1),other=eventAtRoll(s,15);
 s=editEventDefinition(s,e.id,{...e,from:1,to:15,limit:-1,reassign:true});
 assert.deepEqual(eventRange(s,other.id),[0,0]);
 s=markEvents(s,'toggle',e.id);
 for(let i=1;i<=15;i++)assert.equal(eventAtRoll(s,i).marked,true);
 assert.equal(eventAtRoll(s,16).marked,false);
 assert.equal(eligible(s,e),false);
 assert.throws(()=>requestEvent(s,e.id,0));
 assert.equal(rollEvent(s,12,0).developmentEvents.length,0);
 assert.ok(eventDefinitions(markEvents(s,'all')).every(d=>d.marked));
 assert.ok(!JSON.stringify(publicDevelopment(s,'v')).includes('eventMarks'));
 s=markEvents(s,'none');
 assert.ok(eventDefinitions(s).every(d=>!d.marked));
 s=requestEvent(s,e.id,0);
 s=decideDevelopmentEvent(s,s.developmentEvents[0].id,'apply',0);
 assert.equal(eventAtRoll(s,2).marked,true);
 assert.equal(markEvents(s,'none').eventHistory.length,1);
});
globalThis.Hooks={on(){}};
const {upgradePlan}=await import('../scripts/majima.mjs');
test('Majima CR 1/2, native saves, HP and unspent uses survive upgrade',()=>{
 const a=JSON.parse(readFileSync('exports/majima.json'));
 assert.equal(a.system.details.cr,0.5);
 assert.equal(a.system.attributes.hp.max,22);
 assert.equal(a.items[1].effects[0].system.changes[0].key,'system.attributes.movement.speeds.walk');
 assert.equal(Object.values(a.items[1].system.activities)[0].save.dc.formula,'12');
 const old=structuredClone(a);old.system.attributes.hp={max:18,value:11};old.items[1].system.uses.spent=1;
 old.items.get=id=>old.items.find(i=>i._id===id);old.items.forEach(i=>i.id=i._id);
 const plan=upgradePlan(old,a);
 assert.equal(plan[0].updates[0]['system.attributes.hp.value'],15);
 assert.equal(plan[1].updates[1].system.uses.spent,1);
 assert.equal(plan[0].updates[0]['flags.'+MOD+'.majimaRevision'],2);
});
