import * as book from '../scripts/westerholm-quests.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {progress,changeQuest,quests} from '../scripts/westerholm-quests.mjs';
import {freshVillage} from '../scripts/village-model.mjs';
import {advanceDevelopment,migrateDevelopment,publicDevelopment} from '../scripts/village-development.mjs';
globalThis.Hooks={on(){},once(){}};
globalThis.foundry={applications:{api:{ApplicationV2:class{},DialogV2:{}}}};
const {questHTML,questWindow}=await import('../scripts/westerholm-quest-ui.mjs');
test('19 quests, gated road, four weeks and reversible city charter',()=>{
 let s=migrateDevelopment(freshVillage('Вестерхольм'));
 const act=(cmd,id)=>changeQuest(s,cmd,id);
 assert.equal(new Set(quests.map(q=>q[0])).size,9);
 assert.throws(()=>act('path','port'));
 for(let i=0;i<19;i++){
  assert.equal(progress(s).level,i+1);
  assert.ok(questHTML(s,book).includes(quests[i][1]));
  if(i===4)assert.throws(()=>act('start',7));
  if(i===9)act('path','port');
  act('start',i);
  if(i===7){
   const money=s.economy.treasury;
   s=advanceDevelopment(s,27,0,()=>1,true);
   assert.throws(()=>act('done',7));
   s=advanceDevelopment(s,1,27,()=>1,true);
   assert.equal(s.economy.treasury,money);
   assert.equal(progress(s).remaining,0);
  }
  act('done',i);
  assert.throws(()=>act('done',i));
 }
 assert.match(questHTML(s,book),/Вольный город/);
 assert.equal(progress(s).level,20);
 assert.equal(progress(s).path,'port');
 assert.ok(!('questBook' in publicDevelopment(s,'v')));
 act('undo');
 assert.deepEqual(progress(s).active,[18]);
});
test('player cannot render or mutate the quest journal',async()=>{
 globalThis.game={user:{isGM:false}};
 const App=questWindow(()=>assert.fail());
 const app=new App();
 assert.equal(await app._renderHTML(),'');
 await app.command('start','0');
});
