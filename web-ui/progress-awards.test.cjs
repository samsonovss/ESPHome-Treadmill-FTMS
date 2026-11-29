const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const html=fs.readFileSync(__dirname+'/demo/mock.js','utf8');
const take=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const count=vm.runInNewContext(take('const demoMilestones','function demoAwards')+';achievementProgress;');
const now=Date.parse('2026-11-28T12:00:00Z'),tz='Asia/Yekaterinburg';
const row=(start,km,sec,id='p1',extra={})=>({start,distance_km:km,duration_sec:sec,elapsed_sec:sec+300,profile:{id},...extra});
test('threshold evidence and active duration exclude duplicates, future, invalid times and other profiles',()=>{const m=new Map([
 ['a',row('2026-11-18T10:00:00Z',2,900)],['b',row('2026-11-21T10:00:00Z',3,900)],['c',row('2026-11-22T10:00:00Z',99,9999,'p2')],['d',row('2026-11-29T10:00:00Z',99,9999)],['e',row('2026-11-22T10:00:00Z',99,9999,'p1',{wall_time_valid:false})]]);
 const x=count(['b','a','a','c','d','e'],m,'p1',now,tz);assert.equal(x.values.distance,5);assert.equal(x.values.time,30);assert.equal(x.found['distance-5'],Date.parse(m.get('b').start));assert.ok(x.found['time-30']);assert.equal(x.found['goals-day'],undefined);});
test('calendar weeks follow selected timezone, at most one per week, best streak survives gaps',()=>{const m=new Map([
 ['a',row('2026-11-01T18:00:00Z',1,60)],['b',row('2026-11-01T20:00:00Z',1,60)],['c',row('2026-11-02T20:00:00Z',1,60)],['d',row('2026-11-23T00:00:00Z',1,60)],['e',row('2026-11-16T00:00:00Z',1,30)]]);
 const x=count([...m.keys()],m,'p1',now,tz);assert.equal(x.values.weeks,2);assert.equal(x.found['weeks-2'],Date.parse(m.get('b').start));});
