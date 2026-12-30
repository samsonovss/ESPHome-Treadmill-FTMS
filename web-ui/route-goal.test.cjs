const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');const root=__dirname+'/';
const {test}=require('node:test');

function simulate(motor){const c=vm.createContext({MAP_PROFILES:{routes:{Fixture:{points:[[0,0],[2,1]]}}},performance});const run=s=>vm.runInContext(s,c);run(['controls','concept-live','route-motion'].map(k=>fs.readFileSync(root+k+'.js','utf8')).join('\n')+`\nconst controls=new TreadmillControls({});const API=ConceptLive.api({controls,t:k=>k});const clock=RouteMotion.create(),geom=[[0,0],[2,1]];`);function send(id,value){c.packet={id:id.replace('/','-'),value};run('controls.ingest(packet)')}
 send('select/map','Fixture');send('select/workout_program','None');send('text_sensor/ui_control_state','stopped|manual');send('sensor/route_km_offset',0);run('API.snapshot()');send('number/motor_speed_factor',2);let last=0,dist=0,tick=0,trace=[];
 for(const [state,v,secs] of [['running',2.5,14],['running',6,10],['paused',0,5],['running',6,7],['running',9,8],['running',3,6],['stopped',0,1]]){
 send('text_sensor/ui_control_state',state+'|manual');send('sensor/treadmill_speed',v);if(motor!=null)send('sensor/treadmill_speed_motor',motor);
 for(let t=0;t<secs;t++){
 if(state==='running'){dist+=last/3600;tick++}last=v;send('sensor/treadmill_time',tick);send('sensor/treadmill_distance',dist);const s=run('API.snapshot()');assert.equal(s.routeKph,v);assert.equal(s.state,state);const now=trace.length*1000;c.now=now;c.dist=dist;const a=run(`(()=>{const s=API.snapshot();return clock.sample({...s,mode:'map',routeGeom:geom,phase:'run',routeOffsetPending:false,warmUp:false},dist,2,now)})()`);c.a=a;const y=run('RouteMotion.at(a,now+700)');assert.equal(a.speed,v);if(state==='running')assert(y>a.m);else assert.equal(y,a.m);if(state==='stopped')assert.equal(y,0);trace.push([a.speed,a.m,y]);}}
 return trace;}
test('Nextion/FTMS goal drives the shared route clock with a missing, stopped or biased encoder',()=>{
const a=simulate(null);for(const n of [0,1.5,6.5,25])assert.deepEqual(simulate(n),a);
});
