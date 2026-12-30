'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=['projection','geography','roads','hybrid-habitat'].map(f=>fs.readFileSync(__dirname+'/scenic/'+f+'.js','utf8')).join('\n');
const api=Function('rawHeight',`const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),mix=(a,b,t)=>a+(b-a)*t,DEG=Math.PI/180,visualDistance=0;
${src}
const route=buildRoute([[47,9],[47.01,9]],[0,1.1]);return {coverKind,habitatAt,indexGround,streamWidth,visibleStream,boundsOf};`);
const flat=api(()=>331),local=()=>({water:[],cover:[],green:[],roads:[],buildings:[],lamps:[],trees:[],benches:[],routeSegments:[],rivers:[]});
const square=(r,x=0)=>[{x:x-r,z:-r},{x:x+r,z:-r},{x:x+r,z:r},{x:x-r,z:r}];
const poly=(r,tags={},x=0)=>({tags,kind:flat.coverKind(tags),bounds:flat.boundsOf(square(r,x)),rings:[square(r,x)]});
const way=(x,tags)=>({tags,points:[{x,z:-190},{x,z:190}],bounds:{minX:x,maxX:x,minZ:-190,maxZ:190}});
test('mapped coast, surfaces, climate and leaf tags have priority',()=>{
 for(const [t,k] of [[{natural:'beach'},'sand'],[{natural:'scree'},'gravel'],[{surface:'paving_stones'},'paving'],[{landuse:'forest'},'wood'],[{surface:'ground'},'dirt'],[{natural:'glacier'},'snow'],[{surface:'asphalt'},'asphalt'],[{},null]])assert.equal(flat.coverKind(t),k);
 const l=local();l.cover=[poly(220,{landuse:'forest',leaf_type:'broadleaved',season:'autumn',climate:'temperate'})];const h=flat.habitatAt(l,0,0);assert.equal(h.kind,'forest');assert.equal(h.conifer,0);assert.equal(h.season,'autumn');assert.equal(h.climate,'temperate');
});
test('same GPS origin adapts to park, high-rise city, village, sparse open terrain or mountain',()=>{
 const l=local();assert.equal(flat.habitatAt(l,0,0).kind,'open');assert.equal(flat.habitatAt(l,0,0).season,'neutral');
 assert.equal(api(x=>2100+x*.6).habitatAt(l,0,0).kind,'mountain');
 l.buildings=Array.from({length:12},(_,i)=>poly(5,{building:'house'},14*i));assert.equal(flat.habitatAt(l,0,0).kind,'village');
 l.buildings.forEach(p=>p.tags['building:levels']='8');assert.equal(flat.habitatAt(l,0,0).kind,'city');
 l.green=[poly(180,{leisure:'park'})];assert.equal(flat.habitatAt(l,0,0).kind,'park');
});
test('placement respects islands, house walls, carriageway width, streams, tunnel and path',()=>{
 const l=local();const water=poly(21,{natural:'water'});water.rings.push(square(6));l.water.push(water);l.buildings.push(poly(6,{},40));l.cover=[poly(8,{natural:'sand'},110)];l.roads=[way(60,{highway:'primary',width:'10'}),way(70,{highway:'path',tunnel:'yes'})];l.rivers=[way(80,{waterway:'stream',width:'4'}),way(90,{waterway:'stream',tunnel:'culvert'})];l.routeSegments=[{a:{x:-40,z:-40},b:{x:-40,z:40}}];
 const free=flat.indexGround(l,0,0);for(const x of [0,24,66,70,83,90])assert(free(x,0));for(const x of [12,40,64,81,-40,110])assert(!free(x,0));assert(!free(66,0,1.5));assert(free(64,0,0,l.roads[0]));
});
