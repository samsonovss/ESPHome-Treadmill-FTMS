'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/preview/concept/index.html','utf8');
const prod=fs.readFileSync(__dirname+'/generated/index.html','utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
function boot(){
 const c=vm.createContext({});
 vm.runInContext(`let settings={program:'None',zone:'1',warm:4,cool:2,rwMode:'Time',rcMode:'Pulse',run:0,map:'Fixture',maps:['Fixture'],traits:{run:{},warm:{},cool:{}},keys:{run:'number/set_run_time',warm:'number/set_warm-up_time',cool:'number/set_cool-down_time'}};
 const API={settings:()=>settings};let setup={mode:'map',cur:settings,d:{program:'None',mapPulse:false,zone:'1',map:'Fixture',warm:4,cool:2,wmode:'Time',cmode:'Pulse',run:0},status:''};let summary=null,live={zones:{b:[95,114,133,152,171,190]}},Z=null,Z0=null;
 const CL=k=>k==='concept.phrase.bpm'?'bpm':k;let modal;
 function dialog(title,sub,build,ok,options){modal={title,build,ok,options};}
 ${slice('function graphZoneBounds(){','function graphHRScale(')}
 ${slice('function routeSpeedCommands(','// ---------- replay:')}
 ${slice('function changes(){','function matches(){')}`,c);
 return expr=>JSON.parse(JSON.stringify(vm.runInContext(expr,c)));
}
test('route speed changes only zone when pulse mode is already selected',()=>{
 const run=boot();assert.deepEqual(run("routeSpeedCommands({...settings,program:'Pulse Zone',zone:'2'},true,'4')"),[['select/heart_rate_zone','4']]);
 assert.deepEqual(run("routeSpeedCommands({...settings,program:'Pulse Zone',zone:'4'},true,'4')"),[]);
});
test('manual to pulse restores both phases after the program resets them',()=>{
 const run=boot();assert.deepEqual(run("routeSpeedCommands(settings,true,'3')"),[['select/workout_program','Pulse Zone'],['number/set_run_time',0],['number/set_warm-up_time',4],['number/set_cool-down_time',2],['select/warm-up_mode','Time'],['select/cool-down_mode','Pulse'],['select/heart_rate_zone','3']]);
});
test('pulse to manual preserves phases and does not send a heart-rate target',()=>{
 const run=boot();assert.deepEqual(run("routeSpeedCommands({...settings,program:'Pulse Zone'},false,'3')"),[['select/workout_program','None'],['number/set_warm-up_time',4],['number/set_cool-down_time',2],['select/warm-up_mode','Time'],['select/cool-down_mode','Pulse']]);
});
test('program draft applies phase parameters and zone after firmware resets',()=>{
 const run=boot();assert.deepEqual(run("setup.d={...setup.d,program:'Pulse Zone',mapPulse:true,zone:'3'};setup.cur={...settings,program:'Pulse Zone',run:30,warm:3,cool:3,rwMode:'Pulse',rcMode:'Pulse'};changes()"),[['select/warm-up_mode','Time'],['select/heart_rate_zone','3'],['number/set_run_time',0],['number/set_warm-up_time',4],['number/set_cool-down_time',2]]);
 assert.deepEqual(run("setup.d={...setup.d,program:'None',mapPulse:false};setup.cur={...settings,warm:0,cool:0};changes()"),[['number/set_warm-up_time',4],['number/set_cool-down_time',2]]);
});
test('card shows actual profile zone bounds, not a hardcoded range',()=>{
 const run=boot();assert.equal(run("routeSpeedSubtitle({mapPulse:true,zone:'3'})"),'Z3 · 133–152 bpm');assert.equal(run("live.zones=null;routeSpeedSubtitle({mapPulse:true,zone:'3'})"),'Z3');
});
test('generated UI contains route editor and phase sheet above map controls',()=>{
 assert(prod.includes(slice('function routeSpeedCommands(','// ---------- replay:').trim()));
 assert.match(source,/\.md-ov\.wc-sheet-overlay\.wc-sheet-overlay\{[^}]*z-index:2100/);
 assert.match(source,/if\(wide&&view==='prog'&&live.state==='stopped'\).*editSpeed\(S,true\)/);
});
