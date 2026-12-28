const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const Controls=require('./controls.js'),source=require('node:fs').readFileSync(require.resolve('./app.js'),'utf8');
const code=source.slice(source.indexOf('// One owner for retries'),source.indexOf('// Time zone:'));
function fixture(){
 let now=1000,seq=0;const tasks=new Map(),listeners={},streams=[],writes=[];
 const controls=new Controls({now:()=>now,send:(...a)=>writes.push(a)});
 class Stream{static CLOSED=2;constructor(){this.handlers={};this.readyState=0;streams.push(this)}addEventListener(k,f){this.handlers[k]=f}close(){this.closed=true;this.readyState=2}emit(k,x){this.handlers[k]({data:JSON.stringify(x)})}}
 const addEventListener=(k,f)=>listeners[k]=f;
 const schedule=(f,ms,repeat=false)=>{tasks.set(++seq,{f,at:now+ms,repeat:repeat?ms:0});return seq};
 vm.runInNewContext(code,{controls,EventSource:Stream,TreadmillControls:Controls,health:'connecting',lastEvent:0,Date:{now:()=>now},renderHealth(){},document:{addEventListener},addEventListener,setTimeout:schedule,clearTimeout:i=>tasks.delete(i),setInterval:(f,t)=>schedule(f,t,true)});
 function advance(ms){const end=now+ms;while(true){const next=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;const [k,v]=next;now=v.at;if(v.repeat)v.at+=v.repeat;else tasks.delete(k);v.f()}now=end}
 function ready(s){s.emit('open');s.emit('state',{id:'button/Stop Treadmill'});s.emit('state',{id:'text_sensor/UI Control State',value:'running|manual'});assert(controls.allowed('stop'))}
 return {streams,controls,advance,listeners,ready,writes};
}
test('CONNECTING error: close once, reject late events and require fresh board state',()=>{
 const {streams,controls,advance,ready,writes}=fixture(),old=streams[0];ready(old);old.emit('error');old.emit('error');assert(old.closed);assert(!controls.allowed('stop'));advance(2000);assert.equal(streams.length,2);const s=streams[1];s.emit('open');s.emit('ping');s.emit('state',{id:'button/Stop Treadmill'});old.emit('state',{id:'text_sensor/UI Control State',value:'running|manual'});assert(!controls.fresh());assert(!controls.allowed('stop'));ready(s);assert.deepEqual(writes,[]);
});
test('silent start, ping-only stream and stalled live connection expire',()=>{
 for(const kind of ['silent','ping','live']){const {streams,advance,controls,ready}=fixture(),s=streams[0];if(kind==='live')ready(s);advance(10000);if(kind==='ping')s.emit('ping');advance(5000);assert(s.closed);assert(!controls.fresh());advance(2000);assert.equal(streams.length,2)}
});
test('page restoration and online do not duplicate streams or revive cached commands',()=>{
 const {streams,advance,listeners,controls,ready}=fixture();ready(streams[0]);listeners.pagehide();advance(30000);assert.equal(streams.length,1);listeners.pageshow();listeners.online();listeners.visibilitychange();assert.equal(streams.length,2);assert(!controls.fresh());ready(streams[1]);streams[1].emit('error');listeners.pagehide();advance(5000);assert.equal(streams.length,2);
});
