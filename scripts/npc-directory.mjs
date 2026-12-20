// One-time migration of this module's Actor libraries in the compendium sidebar.
// Uses the V14 public CompendiumCollection.setFolder API; source UUIDs stay unchanged.
const MOD='bagrovoe-bleeding',VERSION=3;
const parentId=f=>f.folder?.id??f.folder;
export async function cleanupNpcFolders(root){
 const folders=game.folders.filter(f=>f.type==='Compendium');
 const byId=new Map(folders.map(f=>[f.id,f]));
 const oldNames=new Set(['суйгу','железные гончие']);
 for(const f of folders){
  if(!oldNames.has(f.name.trim().toLowerCase()))continue;
  let ancestor=byId.get(parentId(f));
  const seen=new Set();
  while(ancestor&&ancestor.id!==root.id&&!seen.has(ancestor.id)){
   seen.add(ancestor.id);
   ancestor=byId.get(parentId(ancestor));
  }
  if(ancestor?.id!==root.id||f.contents?.length||folders.some(c=>parentId(c)===f.id))continue;
  if([...game.packs.values()].some(p=>parentId(p)===f.id))continue;
  await f.delete({deleteSubfolders:false,deleteContents:false});
 }
}
export async function organizeNpcDirectory(){
 if(!game.user.isGM||game.users.activeGM?.id!==game.user.id||game.settings.get(MOD,'npcDirectoryVersion')>=VERSION)return;
 let root=game.folders.find(f=>f.type==='Compendium'&&f.name==='Мир Ортес'&&!f.folder);
 root??=await Folder.create({name:'Мир Ортес',type:'Compendium',sorting:'m',color:'#35564a'});
 let folder=game.folders.find(f=>f.type==='Compendium'&&f.name==='NPC'&&(f.folder?.id??f.folder)===root.id);
 folder??=await Folder.create({name:'NPC',type:'Compendium',folder:root.id,sorting:'m',color:'#35564a'});
 const addingTide=game.settings.get(MOD,'npcDirectoryVersion')===2;
 const packs=[...game.modules.get(MOD).packs].filter(p=>p.type==='Actor'&&(!addingTide||p.name==='blood-tide'));
 for(const metadata of packs){const pack=game.packs.get(`${MOD}.${metadata.name}`);if(!pack)throw Error('Не найдена библиотека NPC: '+metadata.name);if(parentId(pack)!==folder.id)await pack.setFolder(folder);}
 await cleanupNpcFolders(root);
 await game.settings.set(MOD,'npcDirectoryVersion',VERSION);
}
Hooks.once('init',()=>game.settings.register(MOD,'npcDirectoryVersion',{scope:'world',config:false,type:Number,default:0}));
Hooks.once('ortesLibraryReady',()=>organizeNpcDirectory().catch(e=>{console.error('Ortes NPC folders',e);ui.notifications.warn('Мир Ортес: не удалось собрать раздел NPC. '+e.message);}));
