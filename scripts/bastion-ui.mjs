import {MOD,denominations,transaction,roster,members} from './bastion-vault.mjs';
import {esc,button} from './village-view.mjs';
const {ApplicationV2,DialogV2}=foundry.applications.api;
const writer=()=>game.user.isGM&&game.users.activeGM?.id===game.user.id;
const vault=()=>game.actors.get(game.settings.get(MOD,'vaultId'));
const fail=e=>{console.error('Ортес | Оплоты',e);ui.notifications.error(e.message);};
let queue=Promise.resolve(),app,timer;
function serial(fn){const task=queue.catch(()=>{}).then(fn);queue=task;return task;}
function refresh(){if(app?.rendered&&!app.busy)void app.render({force:true});}
async function initialize(){
 if(!writer())return;
 let group=vault();
 if(!group){
  group=game.actors.find(a=>a.type==='group'&&a.getFlag(MOD,'bastionVault'))??
   await CONFIG.Actor.documentClass.create({name:'Оплоты — общая казна и склад',type:'group',ownership:{default:2},flags:{[MOD]:{bastionVault:true}}},{renderSheet:false});
  await game.settings.set(MOD,'vaultId',group.id);
 }
 const rows=roster(game.users,game.actors,game.settings.get('dnd5e','bastionConfiguration'),group.getFlag(MOD,'rosterIds'));
 if(JSON.stringify(rows)!==JSON.stringify(group.getFlag(MOD,'roster')))await group.setFlag(MOD,'roster',rows);
}
function schedule(){
 refresh();
 if(!writer())return;
 clearTimeout(timer);
 timer=setTimeout(()=>serial(initialize).catch(fail),350);
}
Hooks.once('init',()=>game.settings.register(MOD,'vaultId',{scope:'world',type:String,config:false,default:'',onChange:refresh}));
Hooks.once('ready',schedule);
for(const hook of ['createActor','updateActor','deleteActor','createUser','updateUser','deleteUser','createItem','updateItem','deleteItem','userConnected'])
 Hooks.on(hook,schedule);
Hooks.on('updateChatMessage',message=>{
 if(message.getFlag(MOD,'vaultRequest')?.kind==='balance'&&message.getFlag(MOD,'vaultResult'))refresh();
});
Hooks.on('updateSetting',s=>{if(s.key==='dnd5e.bastionConfiguration')schedule();});
Hooks.on('getSceneControlButtons',controls=>{
 if(controls.tokens)controls.tokens.tools.ortesBastion={name:'ortesBastion',title:'Оплоты, казна и склад',icon:'fa-solid fa-chess-rook',order:99,button:true,onChange:()=>{app??=new BastionApp();return app.render({force:true});}};
});

// Only the active GM writes. Resolve the actual sender and item on this client.
Hooks.on('createChatMessage',(message,options,userId)=>{
 const req=message.getFlag(MOD,'vaultRequest');
 if(!req||!writer()||message.author?.id!==userId)return;
 void serial(async()=>{
  if(!writer()||message.getFlag(MOD,'vaultResult'))return;
  const user=game.users.get(userId),actor=req.actor?game.actors.get(req.actor):null;
  let result;
  try{
   const {summary,batch}=transaction(vault(),actor,user,req);
   const direction=req.withdraw?'Выдано':'Принято';
   result=req.kind==='balance'?'Казна · '+summary:direction+' · '+(actor?.name??user.name)+' · '+summary;
   batch.push({action:'update',documentName:'ChatMessage',updates:[{_id:message.id,content:'<p>'+esc(result)+'</p>',['flags.'+MOD+'.vaultResult']:true}]});
   const docs=await foundry.documents.modifyBatch(batch);
   if(!docs?.length||docs.some(group=>!group?.length))throw Error('Операция отменена.');
  }catch(e){
   if(!message.getFlag(MOD,'vaultResult'))await message.update({content:'<p>Операция не выполнена. '+esc(e.message)+'</p>',['flags.'+MOD+'.vaultResult']:true});
  }
 }).catch(fail);
});
async function submit(req){
 const gm=game.users.activeGM;
 if(!gm)throw Error('Нужен подключённый ведущий.');
 transaction(vault(),req.actor?game.actors.get(req.actor):null,game.user,req);
 await ChatMessage.create({content:'<p>Оплоты · ожидается проведение операции.</p>',whisper:[...new Set([gm.id,game.user.id])],flags:{[MOD]:{vaultRequest:req}}});
}
const number=(key,max=1000000000,value=0)=>`<input aria-label="Количество" name="${key}" type="number" min="0" max="${max}" step="1" value="${value}">`;
async function ask(title,content){
 return DialogV2.wait({window:{title},classes:['ortes-dialog'],content:'<div class="ortes-form">'+content+'</div>',rejectClose:false,
  buttons:[{action:'ok',label:'Подтвердить',callback:(_,b)=>Object.fromEntries(new FormData(b.form))},{action:'cancel',label:'Отмена',callback:()=>null}]});
}
export class BastionApp extends ApplicationV2{
 static DEFAULT_OPTIONS={id:'ortes-bastion',window:{title:'Оплоты отряда',resizable:true},classes:['ortes-villages'],position:{width:780,height:720}};

 busy=false;
 async _renderHTML(){
  const v=vault();
  if(!v)return '<p>Для первого открытия склада нужен активный ведущий.</p>';
  const settings=game.settings.get('dnd5e','bastionConfiguration');
  const notice=settings.enabled?'':'<p>Оплоты выключены в D&D5e. '+(game.user.isGM?button('configure','Настройки Оплотов'):'Включить их может ведущий.')+'</p>';
  const rosterHTML=(v.getFlag(MOD,'roster')??[]).map(u=>u.sheets.length?u.sheets.map(a=>{
   const visible=game.actors.get(a.id)?.testUserPermission(game.user,'OBSERVER');
   return `<article><div><strong>${esc(u.name)}</strong> · ${esc(a.name)}<br>${a.available?esc(a.bastion):'Вкладка Оплота пока недоступна'}<br><small>${a.rooms.map(esc).join(' · ')}</small></div>${visible&&a.available?button('sheet','Открыть Оплот',a.id):''}</article>`;
  }).join(''):'<article>'+esc(u.name)+' · персонаж не назначен</article>').join('');
  return `<div class="ortes-body ortes-party"><h2>Оплоты отряда ${game.user.isGM?button('roster','Выбрать героев'):''}</h2>${notice}${rosterHTML||'Герои не выбраны'}
   <h3>Общая казна</h3><div class="ortes-money">${Object.entries(denominations).map(([k,label])=>
    '<label>'+label+'<input type="number" min="0" max="1000000000" step="1" required data-money="'+k+'" value="'+v.system.currency[k]+'"></label>').join('')}</div>
   <h3>Общий склад ${button('manual','+ Записать вручную')}${game.user.isGM?button('vault','Лист склада'):''}</h3>
   <p class="ortes-drop">Перетащите вещь из своего инвентаря сюда. После подтверждения она перейдёт на склад.</p>
   ${v.items.map(i=>`<article><div>${esc(i.name)} ${i.getFlag(MOD,'manualStock')?'· запись вручную':''} <b>× ${esc(i.system.quantity)}</b></div>${game.user.isGM?button('give','Выдать',i.id):''}</article>`).join('')||'Склад пуст.'}</div>`;
 }
 _replaceHTML(html,content){
  const y=content.scrollTop;
  const active=content.ownerDocument.activeElement;
  const old=active?.matches('[data-money]')&&content.contains(active)?active:null;
  const draft=old&&{key:old.dataset.money,value:old.value,previous:old.defaultValue};
  if(old)old.onblur=old.onchange=null;
  content.innerHTML=html;
  if(draft){
   const input=content.querySelector('[data-money="'+draft.key+'"]');
   if(input){
    if(draft.value!==draft.previous){input.defaultValue=draft.previous;input.value=draft.value;}
    input.focus({preventScroll:true});
   }
  }
  content.scrollTop=y;
  for(const input of content.querySelectorAll('[data-money]')){
   input.onkeydown=e=>{
    if(!['Enter','Escape'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    if(e.key==='Escape')input.value=input.defaultValue;
    if(e.key==='Enter')void input.onchange();
    input.blur();
   };
   input.onblur=()=>{if(input.isConnected)void input.onchange();};
   input.onchange=async()=>{
    if(!input.checkValidity()){input.value=input.defaultValue;ui.notifications.warn('Введите целую сумму от 0 до миллиарда.');return;}
    const value=input.valueAsNumber,previous=Number(input.defaultValue);
    if(value===previous)return;
    input.defaultValue=input.value;
    try{await submit({kind:'balance',key:input.dataset.money,value,previous});}
    catch(e){input.value=input.defaultValue=String(previous);fail(e);refresh();}
   };
  }
  content.onclick=e=>{const b=e.target.closest('[data-cmd]');if(b){e.preventDefault();void this.run(b.dataset.cmd,b.dataset.id);}};
  content.ondragover=e=>e.preventDefault();
  content.ondrop=e=>{
   e.preventDefault();e.stopPropagation();
   const data=foundry.applications.ux.TextEditor.implementation.getDragEventData(e);
   if(data.type==='Item'&&/^Actor\.[^.]+\.Item\.[^.]+$/.test(data.uuid))void this.run('drop',data.uuid);
   else ui.notifications.warn('Перетащите предмет с листа персонажа.');
  };
 }
 async run(cmd,id){
  if(this.busy)return;
  this.busy=true;
  try{
   const v=vault();
   if(cmd==='configure'&&game.user.isGM){const menu=game.settings.menus.get('dnd5e.bastionConfiguration');return await new menu.type().render({force:true});}
   if(cmd==='vault'&&game.user.isGM)return await v.sheet.render({force:true});
   if(cmd==='sheet'){
    const actor=game.actors.get(id);
    if(!actor?.testUserPermission(game.user,'OBSERVER'))throw Error('Нет доступа к листу.');
    const sheet=actor.sheet;
    await sheet.render({force:true});
    return sheet.changeTab('bastion','primary');
   }
   if(cmd==='roster'&&game.user.isGM){
    const ids=members(game.actors,v.getFlag(MOD,'rosterIds')).map(a=>a.id);
    const choices=game.actors.filter(a=>a.type==='character').sort((a,b)=>a.name.localeCompare(b.name,'ru'));
    const fd=await ask('Состав отряда','<div class="ortes-roster-checks">'+choices.map(a=>
     '<label><input type="checkbox" name="'+a.id+'" '+(ids.includes(a.id)?'checked':'')+'>'+esc(a.name)+' · '+esc(a.system.bastion?.name||a.folder?.name||a.id)+'</label>').join('')+'</div>');
    if(fd){
     const selected=choices.filter(a=>Object.hasOwn(fd,a.id)).map(a=>a.id);
     await v.update({['flags.'+MOD+'.rosterIds']:selected,['flags.'+MOD+'.roster']:roster(game.users,game.actors,game.settings.get('dnd5e','bastionConfiguration'),selected)});
    }
    return;
   }
   if(cmd==='manual'){
    const fd=await ask('Записать предмет на склад','<label>Название<input name="name" maxlength="100" required></label><label>Количество'+number('n',1e9,1)+'</label><p>Инвентарь персонажа не изменится.</p>');
    if(fd)await submit({kind:'manual',name:fd.name,quantity:Number(fd.n)});
   }else{
    const withdraw=cmd==='give';
    const src=withdraw?v:game.actors.get(id.split('.')[1]),item=src?.items.get(id.split('.').at(-1));
    if(!item||!src.isOwner)throw Error('Нет доступа к предмету.');
    const recipients=members(game.actors,v.getFlag(MOD,'rosterIds'));
    if(withdraw&&!recipients.length)throw Error('Сначала выберите героев отряда.');
    const target=withdraw?'<label>Получатель<select name="recipient">'+recipients.map(a=>'<option value="'+a.id+'">'+esc(a.name)+'</option>').join('')+'</select></label>':'<p>'+esc(src.name)+' → общий склад</p>';
    const fd=await ask(item.name,target+'<label>Количество '+number('n',item.system.quantity,item.system.quantity)+'</label>');
    if(fd)await submit({actor:withdraw?fd.recipient:src.id,withdraw,kind:'item',item:item.id,quantity:Number(fd.n)});
   }
  }catch(e){fail(e);}finally{this.busy=false;refresh();}
 }
}
