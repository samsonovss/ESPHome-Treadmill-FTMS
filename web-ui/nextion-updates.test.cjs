const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync(__dirname+'/settings.js','utf8');
const make=vm.runInNewContext(src.slice(0,src.indexOf('const DeviceSettings='))+'\nmakeNextionReleaseCheck;');
const sixHours=6*3600000;
const releases=()=>new Response(JSON.stringify([{tag_name:'fw-v2.0.0'},{tag_name:'display-v1.2.0'},{tag_name:'display-v1.10.0'},{tag_name:'display-v2.0.0',draft:true}]));
function rig(first=releases){
 let clock=1000000,saved=null,reply=first,requests=0,hasNextion=false,state='stopped';
 return {enable:()=>{hasNextion=true;},state:v=>{state=v;},tick:ms=>{clock+=ms;},reply:fn=>{reply=fn;},count:()=>requests,
  make:()=>make({read:()=>saved,write:v=>{saved=JSON.parse(JSON.stringify(v));},request:()=>{requests++;return reply();},allowed:()=>hasNextion&&state==='stopped',now:()=>clock})};
}
test('no display means no requests; defer while moving or paused; resume automatic checks after six hours',async()=>{
 const r=rig(), c=r.make();
 assert.equal(await c.check(),false); assert.equal(await c.check(true),false);
 r.enable(); r.state('running'); assert.equal(await c.check(),false); r.state('paused'); assert.equal(await c.check(true),false);
 r.state('stopped'); assert.equal(await c.check(),true); assert.equal(c.status().latest,'1.10.0'); assert.equal(r.count(),1);
 r.tick(sixHours-1); assert.equal(await r.make().check(),false); r.tick(1);
 r.state('running'); assert.equal(await c.check(),false); r.state('stopped'); assert.equal(await c.check(),true); assert.equal(r.count(),2);
});
test('403 survives reload without minute retries and preserves the last successful release',async()=>{
 const r=rig(); r.enable(); const c=r.make(); await c.check(); r.tick(sixHours);
 r.reply(()=>new Response(null,{status:403})); assert.equal(await c.check(),true); assert.equal(c.status().failed,true);
 r.tick(60000); const reload=r.make(); assert.equal(reload.status().latest,'1.10.0'); assert.equal(await reload.check(),false); assert.equal(await reload.check(true),false);
 r.tick(sixHours-60000); r.reply(releases); assert.equal(await reload.check(),true); assert.equal(reload.status().failed,false); assert.equal(r.count(),3);
});
test('server retry window overrides six hours and prevents manual requests before reset',async()=>{
 const r=rig(()=>new Response(null,{status:429,headers:{'Retry-After':'25200'}})); r.enable(); const c=r.make(); await c.check();
 r.tick(sixHours); assert.equal(await c.check(),false); assert.equal(await c.check(true),false);
 r.tick(3600000); r.reply(releases); assert.equal(await c.check(),true);
});
test('separate tabs share the request budget; explicit manual check remains available',async()=>{
 const r=rig(); r.enable(); const a=r.make(),b=r.make();
 const pair=await Promise.all([a.check(),b.check()]); assert.deepEqual(pair,[true,false]); assert.equal(r.count(),1);
 r.tick(60000); assert.equal(await b.check(true),true);
});
test('optional GitHub error is not a device request error; local HTTP errors still appear',async()=>{
 const ctx={UIStrings:require('./i18n.js').UIStrings,window:{fetch:async()=>new Response(null,{status:403})},localStorage:{getItem:()=>null,setItem(){}},
  setInterval(){},setTimeout(){},clearTimeout(){},addEventListener(){},document:{addEventListener(){}},navigator:{userAgent:'Node test'},performance,location:{origin:'http://mock'}};
 const diag=vm.runInNewContext(fs.readFileSync(__dirname+'/diag.js','utf8')+'\n({diag:TMDiag,url:NEXTION_RELEASES_URL});',ctx);
 diag.diag.clear(); await ctx.window.fetch(diag.url); assert.equal(diag.diag.events().length,0);
 await ctx.window.fetch('http://mock/api/profiles'); assert.match(diag.diag.events()[0].m,/\/api\/profiles.*HTTP 403/);
});
