'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const fs=require('node:fs'),vm=require('node:vm');
const read=n=>fs.readFileSync(`${__dirname}/${n}`,'utf8');
const source=['controls.js','concept-live.js'].map(read);
const prod=read('generated/index.html');
for(const js of source) assert(prod.includes(js.trim()));
function fixture(program,minutes,route=false){
 const c=vm.createContext({MAP_PROFILES:{routes:{Fixture:{points:[[0,0],[2,1]]}}}});
 vm.runInContext(source.join('\n')+'\nconst controls=new TreadmillControls({}); const api=ConceptLive.api({controls,t:k=>k});',c);
 const ev=(id,value)=>{c.packet={id:id.replace('/','-'),value};vm.runInContext('controls.ingest(packet)',c);};
 const state=s=>ev('text_sensor/ui_control_state',s+'|manual'),status=s=>ev('text_sensor/status',s),time=t=>ev('sensor/treadmill_time',t);
 const check=(phase,prem)=>{const s=vm.runInContext('api.snapshot()',c);assert.equal(s.phase,phase);assert.equal(s.prem,prem);};
 ev('select/workout_program',program);ev('select/map',route?'Fixture':'None');ev('number/set_warm-up_time',minutes);ev('select/warm-up_mode','Time');ev('number/set_run_time',20);ev('number/set_cool-down_time',2);time(0);state('stopped');status('Idle');check(null,null);
 return {ev,state,status,time,check};
}
for(const m of [0,1,2,3,5]) for(const order of ['state first','status first']) test(`manual ${m} min warm-up, ${order}`,()=>{
 const {state,status,time,check}=fixture('None',m);
 const warm=`Warm-up: (${m}:00)`;
 if(order==='status first') status(m?warm:'Manual Mode');
 state('running');check(m?'warm':'run',m?60*m:1200);
 if(order==='state first'){
  status('Manual Mode');check(m?'warm':'run',m?60*m:1200);
  time(1);check(m?'warm':'run',m?60*m-1:1199);
  if(m)status(`Warm-up: (${m-1}:59)`);
  check(m?'warm':'run',m?60*m-1:1199);
 }
 const left=m?(order==='state first'?60*m-1:60*m):(order==='state first'?1199:1200);
 status('Pause');check(m?'warm':'run',left);state('paused');check(m?'warm':'run',left);state('running');check(m?'warm':'run',left);
 if(m){status('Warm-up: Done');check('run',null);}
 status('Manual Mode (19:59)');check('run',1199);
 status('Cool-down: (2:00)');check('cool',120);status('Cool-down: (1:59)');check('cool',119);
 state('stopped');check(null,null);time(0);state('running');check(m?'warm':'run',m?60*m:1200);
});
for(const [name,program,route,main,phase,seconds] of [
 ['pulse','Pulse Zone',false,'Z2: 114-133 bpm (19:59)','run',1199],
 ['HIIT','HIIT',false,'HIIT High 8 km/h, C:4 (0:29)','work',29],
 ['Fartlek','Fartlek',false,'Fartlek 1/5 Fast 8.0 (0:29)','work',29],
 ['AI preset','Fartlek',false,'Fartlek 1/5 Easy 6.0 (0:19)','rest',19],
 ['manual route','None',true,'Route · 1.75 km left','run',null],
 ['pulse route','Pulse Zone',true,'Z2 114-133 · 1.75 km left','run',null],
]) test(`${name}: phase and countdown through pause and restart`,()=>{
 const {state,status,time,check}=fixture(program,2,route);
 state('running');check('warm',120);time(1);check('warm',119);status('Warm-up: (1:59)');check('warm',119);
 status('Warm-up: Wait pulse');check('warm',null);status('Pause');state('paused');check('warm',null);
 state('running');status(main);check(phase,seconds);status('Pause');check(phase,seconds);
 state('paused');check(phase,seconds);state('running');status(main);check(phase,seconds);
 status('Cool-down: (2:00)');check('cool',120);status('Cool-down: Done');check('done',null);
 state('stopped');check(null,null);time(0);state('running');check('warm',120);
});
