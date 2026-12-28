'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const fs=require('node:fs'),vm=require('node:vm');
const prod=fs.readFileSync(__dirname+'/generated/index.html','utf8');
const line=name=>prod.match(new RegExp('^function '+name+'\\([^\\n]+','m'))?.[0];
function boot(){
 const c=vm.createContext({MAP_PROFILES:{routes:{Fixture:{points:[[0,0],[2,1]]}}}});
 const source=name=>fs.readFileSync(__dirname+'/'+name+'.js','utf8');
 for(const name of ['controls','concept-live']) assert(prod.includes(source(name).trim()),name+' must be in the production build');
 vm.runInContext(source('controls')+source('concept-live')+[line('routeHudDistance'),line('RD')].join('\n')+
  '\nconst controls=new TreadmillControls({}); const API=ConceptLive.api({controls,t:k=>k}); let live,summary=null; const ROUTE=[[0,0],[2,1]];',c);
 const run=js=>vm.runInContext(js,c);
 const event=(id,value)=>{c.packet={id:id.replace('/','-'),value};run('controls.ingest(packet)');};
 const state=s=>event('text_sensor/ui_control_state',s+'|manual');
 const status=s=>event('text_sensor/status',s);
 const dist=d=>event('sensor/treadmill_distance',d);
 const offset=d=>event('sensor/route_km_offset',d);
 const progress=(km,phase)=>{
  run('live=API.snapshot()');
  assert.equal(run('live.phase'),phase);
  for(const expr of ['routeHudDistance(live,2)','RD(live.sample,true)']){
   assert(Math.abs(run(expr)-km)<1e-9,expr+': expected '+km+', got '+run(expr));
  }
 };
 event('select/map','Fixture');event('select/workout_program','Pulse Zone');
 state('stopped');offset(0);run('API.snapshot()');state('running');
 return {state,status,dist,offset,progress,event,run};
}
for(const order of ['offset first','status first','coalesced']) test(order+' during warm-up → route',()=>{
 const f=boot();
 f.status('Warm-up: (0:40)'); f.dist(0.25); f.progress(0,'warm');
 f.status('Warm-up: Need 117 bpm'); f.progress(0,'warm');
 if(order==='offset first'){
  f.offset(0.25); f.progress(0,'warm'); f.status('Warm-up: Done');
 }else if(order==='status first'){
  f.status('Warm-up: Done'); f.progress(0,'run');
  f.dist(0.27); f.progress(0,'run');
  f.status('Z2: 114-133 (4:00)'); f.progress(0,'run');
  f.state('paused'); f.progress(0,'run'); f.state('running');
  f.offset(0.25); f.progress(0.02,'run');
 }else{
  f.status('Warm-up: Done'); f.offset(0.25);
 }
 f.dist(0.75); f.progress(0.5,'run');
 f.dist(2.25); f.status('Cool-down: (1:00)'); f.progress(2,'cool');
 f.state('stopped'); f.run('API.snapshot()');
 f.offset(0); f.dist(0.125); f.status('Route: Running'); f.state('running'); f.progress(0.125,'run');
});
test('late distance sample and legitimate zero offset do not count warm-up',()=>{
 const f=boot();
 f.dist(0); f.status('Warm-up: (0:01)'); f.progress(0,'warm');
 f.status('Warm-up: Done'); f.progress(0,'run');
 f.offset(0); f.progress(0,'run');
 f.dist(0.125); f.progress(0.125,'run');
});
