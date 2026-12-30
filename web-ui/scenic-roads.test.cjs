'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const code=['projection','geography','roads','road-match','road-detail'].map(f=>fs.readFileSync(__dirname+'/scenic/'+f+'.js','utf8')).join('\n');
const api=Function('const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),mix=(a,b,t)=>a+(b-a)*t,DEG=Math.PI/180;'+code+';return {widthMetres,roadWidth,roadStyle,pavement,matchRoads,buildRoute,parseEnvironment}')();
const track={length:100,at:s=>({x:Math.min(100,Math.max(0,s)),z:0})};
const path=(z,width=3)=>({tags:{highway:'footway',width},points:[{x:0,z},{x:100,z}]});
const match=(...roads)=>api.matchRoads(track,roads,0,0,256);
test('width: OSM units, decimal comma, lane sum, explicit width takes precedence',()=>{
 assert.equal(api.widthMetres('3,5 m'),3.5);assert.equal(api.widthMetres('175 cm'),1.75);assert(Math.abs(api.widthMetres(`6' 6"`)-1.9812)<1e-8);
 assert.equal(api.widthMetres('3;5'),null);assert.equal(api.roadWidth({'width:lanes':'3|3.5'}),6.5);assert.equal(api.roadWidth({highway:'primary',width:'5.25',lanes:3}),5.25);
 assert.equal(api.roadWidth({highway:'footway',width:'.0'}),2.3);assert.equal(api.roadWidth({highway:'path',width:.75}),.75);
});
test('material and markings respect walking, loose surface, one-way and explicit exclusions',()=>{
 const road={highway:'primary',width:8,surface:'asphalt'};
 assert.equal(api.roadStyle(road).lanes,2);assert.equal(api.roadStyle({...road,oneway:'yes'}).lanes,1);
 for(const a of [{highway:'footway'},{lane_markings:'no'},{surface:'gravel'},{highway:'path'}]){const style=api.roadStyle({...road,...a});assert.equal(style.lanes,1);assert(!style.edge)}
 assert(api.roadStyle({highway:'cycleway',surface:'paved',segregated:'yes'}).divided);
 assert.equal(new Set(['asphalt','paving_stones','dirt','gravel','concrete','sett','wood','sand','paved','grass','fine_gravel'].map(surface=>api.pavement({surface}))).size,11);
});
test('near parallel OSM offset aligns visual path only; opposite sides are inside width',()=>{
 const rd=path(1.7);const view=match(rd);assert.deepEqual(view.at(42),{x:42,z:1.7});
 const a=view.at(42,1),b=view.at(42,-1);assert(a.z>1.7&&b.z<1.7&&a.z-b.z>1&&a.z-b.z<3);
 assert.deepEqual(track.at(42),{x:42,z:0});assert.deepEqual(match(path(.3,1)).at(42,1),match(path(.3,1)).at(42,-1));
 assert.deepEqual(api.matchRoads(track,[rd],64,0,256).at(42),view.at(42));
});
test('no guess for crossing, distant/ambiguous roads, tunnels, area or no data',()=>{
 const crossing={...path(0),points:[{x:50,z:-40},{x:50,z:40}]};
 for(const v of [match(),match(crossing),match(path(5)),match(path(-1),path(1)),match({...path(1),rings:[[]]}),match({...path(1),tags:{highway:'path',tunnel:'yes'}})])assert.deepEqual(v.at(50),track.at(50));
 assert.equal(match(path(1),crossing).at(50).z,1);
});
test('3D matching preserves GPS, chainage, elevations and route geometry',()=>{
 const gps=[[54,56,110],[54,56.0002,112],[54,56.0007,116]],cum=[0,.014,.047];const tr=api.buildRoute(gps,cum),before=JSON.stringify([gps,cum,tr]);const view=api.matchRoads(tr,[path(1)],0,0,256);
 for(let s=0;s<47;s+=.2){assert(Math.abs(view.at(s).x-tr.at(s).x)<1e-7);assert(Number.isFinite(view.at(s,-1).z))}
 assert.equal(JSON.stringify([gps,cum,tr]),before);assert.equal(tr.length,47);
});
