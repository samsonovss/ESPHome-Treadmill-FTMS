const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const source=fs.readFileSync(__dirname+'/preview/concept/index.html','utf8');
const take=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const {hint,totals}=vm.runInNewContext(take('dayNum=k=>','// Progress goals').replace(/^dayNum/,'const dayNum')+take('function goalTotals','// Reuse the archive')+take('function goalBadge','function goalScope')+take('function dailyHint','let todayHintKey')+';({hint:dailyHint,totals:goalTotals});');
const today=Date.UTC(2026,10,28,12),tz='Asia/Yekaterinburg',active={mask:31,values:[3000,15000,60000,25,150]};
const recorded=(minutes=[])=>new Map(minutes.map(([d,min,owner='p1',distance_km=1,flags={}],i)=>['w'+i,{start:new Date(today-d*864e5-(d===0?3600000:0)).toISOString(),duration_sec:min*60,profile:{id:owner},distance_km,...flags}]));
function run(rows,goals=active){const m=recorded(rows),ids=[...m.keys()],t=totals(ids,m,'p1',today,tz,true);return hint([...ids,...ids.slice(0,1)],m,'p1',today,tz,goals,t);}
test('few samples, no goals or other users do not become training history',()=>{const h=run([[0,45,'p2'],[0,45,'p1',2,{wall_time_valid:false}],[-1,60]],{...active,mask:0});assert.equal(h.kind,'intro');assert.equal(h.focus,undefined);});
test('saved activity, daily goal, or all enabled goals leave room for rest',()=>{assert.equal(run([[0,6]]).reason,'today');assert.equal(run([[0,2,'p1',3]]).reason,'daily');assert.equal(run([[1,20,'p1',15]],{...active,mask:2}).reason,'goals');});
test('recovery after consecutive days, unusually long yesterday or a busier week',()=>{assert.equal(run([[1,15],[2,15],[3,15]]).reason,'streak');assert.equal(run([[1,40],[8,15],[15,15],[22,15]]).reason,'yesterday');assert.equal(run([[2,20],[4,20],[6,20],[9,20],[16,20],[23,20]]).reason,'week');});
test('easy walk based on usual session, capped by remaining active time, never a catch-up plan',()=>{const rows=[[3,17],[9,17],[16,17],[23,17]];assert.equal(run(rows).upper,15);const h=run(rows,{mask:16,values:[3000,10,10,25,25]});assert.equal(h.upper,8);assert.equal(h.focus,4);assert.equal(h.left,8);const l=run(rows,{mask:4,values:[3000,10,60000,25,25]});assert.equal(l.focus,2);assert.equal(l.upper,15);});
test('goal cards show one decimal for distance and whole active minutes without rounding a goal up to 100%',()=>{
 const amount=vm.runInNewContext(take('function goalAmount','function renderGoals')+';goalAmount');
 const badge=vm.runInNewContext(take('function goalBadge','function goalScope')+';goalBadge');
 assert.equal(amount(2.515,false,'ru'),'2,5');assert.equal(amount(5-2.515,false,'ru',true),'2,5');
 assert.equal(amount(0.012,false,'ru',true),'&lt; 0,1');assert.equal(amount(2.515,false,'en'),'2.5');
 assert.equal(amount(28.917,true,'ru'),'28');assert.equal(amount(50-28.917,true,'ru',true),'22');
 assert.equal(amount(1.000000000000001,true,'ru',true),'1');assert.equal(amount(0.002,true,'ru',true),'1');
 assert.equal(badge(2.515,5).percent,50.3);assert.equal(badge(28.917,50).percent,57.8);
 assert.equal(badge(4.99,5).met,false);assert.equal(badge(6.25,5).percent,125);
});
test('Progress refresh is event-driven; only unfinished reads retry and no reads start while training',async()=>{
 const make=vm.runInNewContext(take('function makeProgressRefresh','const loadStats')+';makeProgressRefresh');
 let allowed=false,history=0,goals=0,awards=0,seq=0;const queued=new Map();
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const refresh=make(()=>allowed,[async()=>++history>=2,async()=>{goals++;return true;},async()=>++awards>=2],fn=>{queued.set(++seq,fn);return seq;},id=>queued.delete(id));
 refresh();await flush();assert.deepEqual([history,goals,awards,queued.size],[0,0,0,0]);
 allowed=true;refresh();await flush();assert.deepEqual([history,goals,awards,queued.size],[1,1,1,1]);
 for(const [id,fn] of [...queued]){queued.delete(id);fn();}await flush();assert.deepEqual([history,goals,awards,queued.size],[2,1,2,0]);
 let attempts=0;const pending=make(()=>allowed,[async()=>{attempts++;return false;}],fn=>{queued.set(++seq,fn);return seq;},id=>queued.delete(id));
 pending();await flush();allowed=false;for(const [id,fn] of [...queued]){queued.delete(id);fn();}await flush();assert.equal(attempts,1);assert.equal(queued.size,0);
});
