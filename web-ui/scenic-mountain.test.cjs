'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const T=require('./scenic/vendor/three.min.js');
const code=['projection','geography','roads','road-detail','hybrid-habitat','ultra-mountain'].map(n=>fs.readFileSync(__dirname+'/scenic/'+n+'.js','utf8')).join('\n');
const api=Function('T',`const TAU=Math.PI*2,CONFIG={terrainStep:4},highMode=true,enhanced=true,graphics={ultra:true},geometryLibrary={};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)),mix=(a,b,t)=>a+(b-a)*t,linearColor=x=>new T.Color(x),surfaceHeight=(x,z)=>.4*x-.65*z,highSurface=()=>{},coatSurface=()=>{};
${code}
return {mountainSite,mountainClear,mountainShape,geometryLibrary,indexGround,mountainSlope,rockTile,roadBatch,surfaceHeight,mountainShelves};`)(T);
const h={kind:'mountain',relief:282,altitude:2140,climate:'temperate',season:'summer'};
test('Ultra mountain gate and seasonal limits distinguish dry, cold, alpine and lowland',()=>{
 const at=p=>api.mountainSite({...h,...p},46);for(const kind of ['city','park','village'])assert.equal(at({kind,alpine:true}),null);
 assert.equal(at({kind:'forest',altitude:320,relief:48}),null);assert.equal(at({season:'winter'}).green,0);assert(at({climate:'arid'}).green<at({}).green);assert(at({climate:'cold'}).line<at({}).line);assert(at({season:'autumn'}).tawny);assert.deepEqual(at({}),at({}));
});
test('scree placement respects way, route, water, buildings and snow',()=>{
 const rect=(x,kind)=>({kind,bounds:{minX:x-2,maxX:x+2,minZ:-2,maxZ:2},rings:[[{x:x-2,z:-2},{x:x+2,z:-2},{x:x+2,z:2},{x:x-2,z:2}]]});
 const l={water:[rect(-34)],buildings:[rect(33)],cover:[rect(16,'rock'),rect(-17,'snow')],roads:[{points:[{x:0,z:-22},{x:0,z:22}],tags:{highway:'path',width:'2'}}],rivers:[],routeSegments:[{a:{x:50,z:-22},b:{x:50,z:22}}]};l.canPlant=api.indexGround(l,0,0);
 for(const x of [0,1.3,33,-34,-17,50])assert(!api.mountainClear(l,x,0,.7));assert(api.mountainClear(l,16,0,1));assert(!api.mountainClear(l,5,0,6));assert(!api.mountainClear(l,36,0,2));
});
test('LOD rocks use indexed outward normals and a single cached relief tile',()=>{
 for(const [k,l] of [['outcrop',false],['talus',true]]){api.mountainShape(k,l);const g=api.geometryLibrary[k];api.mountainShape(k,l);assert.equal(g,api.geometryLibrary[k]);assert(g.attributes.normal.array.every(Number.isFinite));assert(g.index.count<=420);assert(g.attributes.normal.getY(0)<0);assert(g.attributes.normal.getY(g.attributes.position.count-1)>0)}
 assert(api.geometryLibrary.talus.index.count<api.geometryLibrary.outcrop.index.count);const t=api.rockTile();assert.equal(t,api.rockTile());assert.equal(t.image.data.length,256*256*4);assert(t.generateMipmaps);
});
test('alpine cuts preserve exact strip vertices, elevations, UVs and terrain topology',()=>{
 function geometry(mountain){const batch=api.roadBatch(mountain),group=new T.Group();batch.quad([{x:-7,z:-1,u:0,v:0},{x:9,z:-1,u:0,v:1},{x:9,z:1,u:1,v:1},{x:-7,z:1,u:1,v:0}],{kind:'dirt',loose:true,lanes:1,w:2,from:0,to:6});batch.finish(group,null,false);return group.children[0].geometry;}
 const a=geometry(false),b=geometry(true);for(const k of ['position','uv','finishType'])assert.deepEqual(a.attributes[k].array,b.attributes[k].array);assert.deepEqual(a.index.array,b.index.array);const v=b.attributes.position;assert.equal(v.count,b.attributes.pathEdge.count);for(let i=0;i<v.count;i++)assert(Math.abs(v.getY(i)-api.surfaceHeight(v.getX(i),v.getZ(i)))<.00001);
});
