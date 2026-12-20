export const MOD='bagrovoe-bleeding';
export const role=a=>a?.flags?.[MOD]?.tideRole;
export const kind=d=>d?.flags?.[MOD]?.tide;
export const flags=(tide,props={})=>({[MOD]:{tide,...props}});
export const units=scene=>/^(m|meters?|м|метр[ыов]*)$/i.test(scene.grid.units??'')?3.28084:1;
export const isWounded=a=>{
 const hp=a?.system?.attributes?.hp;
 return Number.isFinite(hp?.value)&&hp.value<(hp.effectiveMax??(hp.max+(hp.tempmax??0)));
};
export const hits=(roll,ac)=>!!roll&&Number.isFinite(ac)&&!roll.isFumble&&(roll.isCritical||roll.total>=ac);
export const eligibleSize=a=>['tiny','sm','med','lg'].includes(a.system.traits.size);
export const reactionDamage=parts=>parts.some(d=>['piercing','slashing'].includes(d.type)&&d.value>0);
export const attacks={baron:['trident',3],warrior:['claw',2],harpooner:['spear',2],white:['bite',2]};
export const roster=[
 ['saira',0,0,5],['baron',5,-3,15],['warrior',-4,4,10],['warrior',2,-6,20],
 ['harpooner',-8,-4,30],['harpooner',8,4,25],['hunter',-10,3,15],['hunter',10,-6,35],['white',0,-10,40]
];
export function interval(a,b,n){
 // Distance between nearest occupied cell centres, including vertical separation.
 return Math.max(0,a.x-b.x-(b.width-1)*n,b.x-a.x-(a.width-1)*n);
}
export function feet(a,b,scene=a.parent){
 if(a.parent&&b.parent&&a.parent.id!==b.parent.id)return Infinity;
 const {size,distance}=scene.grid;
 const x=interval(a,b,size),y=interval({x:a.y,width:a.height},{x:b.y,width:b.height},size);
 return Math.hypot(x*distance/size,y*distance/size,(a.elevation??0)-(b.elevation??0))*units(scene);
}
export function pulledPosition(target,source,scene=target.parent){
 const {size,distance}=scene.grid;
 const x=(source.x-target.x)/size+(source.width-target.width)/2;
 const y=(source.y-target.y)/size+(source.height-target.height)/2;
 const z=(source.elevation-target.elevation)/distance;
 const span=Math.hypot(x,y,z);
 if(!span)return null;
 // Stop at the near face, including when one creature is above the other.
 const stop=Math.min(...[x,y,z].map((v,i)=>v?1-([source.width,source.height,source.depth??source.width][i]+[target.width,target.height,target.depth??target.width][i])/(2*Math.abs(v)):1));
 const f=Math.min(stop,15/(span*distance*units(scene)));
 if(f<=0)return null;
 return {x:Math.round(target.x+x*f*size),y:Math.round(target.y+y*f*size),elevation:target.elevation+z*f*distance};
}
export function isTeleport(movement){
 return movement?.passed?.waypoints?.some(w=>w.teleport||['blink','displace'].includes(w.action))??false;
}
export function turnKey(combat,token){
 if(!combat?.started)return null;
 const pos=combat.turns.findIndex(c=>c.tokenId===token.id);
 return combat.id+'-'+(combat.round-(pos>combat.turn?1:0));
}
export function scheduleBell(bell,round){
 if(bell?.disabled||bell?.hp===0)throw Error('Колокол выведен из строя.');
 if(bell?.due)throw Error('Сигнал уже был подан.');
 return {...bell,hp:bell?.hp??15,due:round+2};
}
export function bellStage(bell,round){
 if(!bell?.due||bell.arrived)return null;
 if(round>=bell.due)return 'arrive';
 if(round===bell.due-1&&!bell.warned)return 'warn';
 return null;
}
