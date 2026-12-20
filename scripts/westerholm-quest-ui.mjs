import {DevelopmentApp} from './development-ui.mjs';
import {settlementEntries} from './village-storage.mjs';
import {button,esc} from './village-view.mjs';
const MOD='bagrovoe-bleeding';
function village(){
 const entries=settlementEntries();
 return entries.find(d=>d.getFlag(MOD,'settlementSeed')==='westerholm')??entries.find(d=>d.name==='Вестерхольм');
}
export function questHTML(s,{chapters,quests,paths,road,progress}){
 const {level,chapter,done,active,remaining,path}=progress(s);
 const card=i=>{
  const [npc,title,task,reward]=quests[i];
  const started=active.includes(i);
  const action=i===road&&level<8?'Сначала завершите три задания этого этапа.':
   !started?button('start',i===road?'Взнос 500 зм внесён · начать стройку':'Выдать задание',i):
   (i===road&&remaining?'До открытия дороги осталось '+remaining+' дн.':button('done','Завершить',i))+button('cancel','Отменить',i);
  return `<article><small>${npc} · ${started?'В работе':'Просьба'}</small><h4>${title}</h4><p>${task}</p><p><b>Итог</b> · ${reward}</p><footer>${action}</footer></article>`;
 };
 let html=`<div class="ortes-body ortes-quests"><header class="ortes-toolbar">${button('calendar','Календарь')}${button('events','События')}</header>
 <h2>Вестерхольм · ${chapters[chapter][0]}</h2><b>Процветание ${level} / 20</b>
 <progress max="20" value="${level}"></progress>
 <p>${level===20?'Вольная грамота получена.':('Следующий этап — '+chapters[chapter+1][0]+'. Осталось заданий — '+(Math.min(19,(chapter+1)*4)-done.length)+'.')}</p>`;
 if(level>=10)html+='<details '+(path?'':'open')+'><summary>Специализация · '+(paths[path]?.[0]??'Выберите направление')+'</summary>'+Object.entries(paths).map(([id,[name,text]])=>`<p>${path===id?'<b>✓ '+name+'</b>':button('path',name,id)} ${text}</p>`).join('')+'</details>';
 if(done.length)html+='<details><summary>Завершено · '+done.length+'</summary>'+button('undo','Вернуть в работу «'+quests[done.at(-1)][1]+'»')+[...done].reverse().map(i=>'<p><b>'+quests[i][1]+'</b> · '+quests[i][3]+'</p>').join('')+'</details>';
 const available=chapters[chapter][1].map((_,j)=>chapter*4+j).filter(i=>!done.includes(i));
 html+=available.sort((a,b)=>Number(active.includes(b))-Number(active.includes(a))).map(card).join('');
 if(level===20)return html+'</div>';
 return html+'<details><summary>Дальнейший путь</summary>'+chapters.slice(chapter+1).map(([name,list])=>'<p><b>'+name+'</b> '+list.map(q=>q[1]).join(' · ')+'</p>').join('')+'</details></div>';
}
export function questWindow(commit,calendar,events,reconcile){
 return class QuestApp extends DevelopmentApp{
  static DEFAULT_OPTIONS={id:'ortes-quests',classes:['ortes-villages'],window:{title:'Вестерхольм — задания мастера',resizable:true},position:{width:720,height:740}};
  async _renderHTML(){
   if(!game.user.isGM)return '';
   const doc=village(),s=doc?.getFlag(MOD,'village');
   if(s?.schema!==3)return '<p>Вестерхольм ещё не загружен.</p>';
   this.rev=s.revision;
   this.selected=doc.id;
   if(s.development.pendingPayment)return button('recover','Сверить прежнюю оплату');
   if(s.syncPending)return button('recoverTurn','Завершить прерванный ход');
   return questHTML(s,await import('./westerholm-quests.mjs'));
  }
  async command(cmd,id){
   if(this.busy||!game.user.isGM)return;
   this.busy=true;
   try{
    if(cmd==='calendar')return await calendar();
    if(cmd==='events')return await events(this.selected);
    if(cmd.startsWith('recover'))return await reconcile(cmd,this.selected);
    const rev=this.rev,doc=village();
    const {road,changeQuest}=await import('./westerholm-quests.mjs');
    if(!doc||doc.id!==this.selected)throw Error('Откройте журнал заново.');
    if(Number(id)===road&&['start','cancel'].includes(cmd)){
     const content=cmd==='start'?'Подтвердите, что 500 зм уже внесены вручную. Через 28 игровых дней можно будет открыть дорогу.':'Отменить стройку и сбросить срок? Возврат денег вручную.';
     if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Дорога к тракту'},content:'<p>'+esc(content)+'</p>',defaultYes:false,rejectClose:false}))return;
    }
    await commit(doc,rev,s=>changeQuest(s,cmd,id));
   }catch(e){ui.notifications.error(e.message);}
   finally{this.busy=false;if(this.rendered)await this.render({force:true});}
  }
 };
}
