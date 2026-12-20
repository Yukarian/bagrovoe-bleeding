export const MOD='bagrovoe-bleeding';
export const denominations={pp:'Платина',gp:'Золото',sp:'Серебро',cp:'Медь'};
export const inventoryTypes=['equipment','loot','weapon','consumable','tool','container'];
const amount=n=>{
 if(!Number.isSafeInteger(n)||n<1||n>1e9)throw Error('Укажите целое количество от 1 до миллиарда.');
 return n;
};

const defaults=['август флорентин','заак буревестник','кассиан рикотисс','фауст гезельшафт','элиас кровен'];
const normalized=s=>String(s).toLowerCase().replace(/ё/g,'е').trim().replace(/\s+/g,' ');
export function members(actors,ids){
 const chars=actors.filter(a=>a.type==='character');
 if(Array.isArray(ids))return chars.filter(a=>ids.includes(a.id));
 return defaults.flatMap(name=>{
  const matches=chars.filter(a=>normalized(a.name)===name);
  const chosen=matches.length===1?matches:matches.filter(a=>a.hasPlayerOwner);
  return chosen.length===1?chosen:[];
 });
}
export function roster(users,actors,settings,ids){
 const players=users.filter(u=>!u.isGM);
 return members(actors,ids).map(a=>{
  const assigned=players.filter(u=>u.character?.id===a.id);
  const owners=assigned.length?assigned:players.filter(u=>a.testUserPermission(u,'OWNER'));
  return {name:owners.map(u=>u.name).join(', ')||'Без игрока',sheets:[{
   id:a.id,name:a.name,available:settings.availableForActor(a),
   bastion:a.system.bastion?.name||'Оплот '+a.name,
   rooms:a.items.filter(i=>i.type==='facility').map(i=>i.name)
  }]};
 });
}
export function transaction(vault,actor,user,request){
 if(!user||vault?.type!=='group')throw Error('Нет доступа к складу.');
 const {kind,withdraw=false}=request;
 if(withdraw&&!user.isGM)throw Error('Выдачу выполняет ведущий.');
 if(kind==='balance'){
  const {key,value,previous}=request;
  if(typeof key!=='string'||!Object.hasOwn(denominations,key)||!Number.isSafeInteger(value)||value<0||value>1e9)
   throw Error('Введите целое число от 0 до миллиарда.');
  if(vault.system.currency[key]!==previous)throw Error('Сумма уже изменилась. Проверьте текущее значение.');
  return {summary:denominations[key]+' '+previous+' → '+value,
   batch:[{action:'update',documentName:'Actor',updates:[{_id:vault.id,['system.currency.'+key]:value}]}]};
 }
 const n=amount(request.quantity);
 if(kind==='manual'&&!withdraw){
  const name=String(request.name??'').trim();
  if(!name||name.length>100||/[<>\[\]{}@]/.test(name))throw Error('Укажите обычное название предмета до 100 символов.');
  return {summary:name+' × '+n+' (вручную)',batch:[{action:'create',documentName:'Item',parent:vault,
   data:[{type:'loot',name,system:{quantity:n},flags:{[MOD]:{manualStock:true}}}]}]};
 }
 if(kind!=='item')throw Error('Неизвестная операция.');
 if(actor?.type!=='character'||!actor.testUserPermission(user,'OWNER'))throw Error('Нужен собственный персонаж.');
 const [from,to]=withdraw?[vault,actor]:[actor,vault];
 const item=from.items.get(request.item),qty=item?.system.quantity;
 if(!item||!inventoryTypes.includes(item.type)||!Number.isSafeInteger(qty)||qty<n)
  throw Error('Предмет или нужное количество недоступны.');
 if(item.system.equipped||item.system.attuned)throw Error('Сначала снимите предмет и завершите настройку на него.');
 if(from.items.some(i=>(i.system.container?.id??i.system.container)===item.id))
  throw Error('Сначала освободите контейнер.');
 if(n<qty&&(item.system.uses?.max||item.effects?.size||item.type==='container'))
  throw Error('Предмет с зарядами, эффектами или контейнер переносится целиком.');
 const data=item.toObject();
 delete data._id;
 delete data.folder;
 delete data.ownership;
 data.system.quantity=n;
 if('container' in data.system)data.system.container=null;
 const remove=n===qty?{action:'delete',ids:[item.id]}:{action:'update',updates:[{_id:item.id,'system.quantity':qty-n}]};
 return {summary:item.name+' × '+n,batch:[
  {action:'create',documentName:'Item',parent:to,data:[data]},
  {...remove,documentName:'Item',parent:from}
 ]};
}
