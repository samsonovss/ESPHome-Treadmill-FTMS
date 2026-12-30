const fs=require('fs'),assert=require('node:assert/strict');const root=__dirname+'/scenic/';
const {test}=require('node:test');
test('Retina targets fit the screen budget; unsupported MSAA falls back without changing texture tier',()=>{
const plan=Function(fs.readFileSync(root+'display.js','utf8')+';return planDisplay')();const caps={hdr:true,hdrMS:4,ldrMS:4,limit:4096,aniso:16};let n=0;
for(const [w,h] of [[320,568],[768,1024],[1180,820],[1366,1024],[1920,1080],[3840,2160]])for(const dpr of [1,2,3])for(const aa of ['off','edge','msaa'])for(const adaptive of [1,.86,.72])for(const bloom of [true,false]){let last=0;for(let resolution=0;resolution<4;resolution++){
 const s={resolution,aa,bloom,ultra:true,aces:bloom};const a=plan(w,h,dpr,s,adaptive,caps),b=plan(w,h,dpr,s,adaptive,{...caps,ldrMS:0,hdrMS:0});assert(a.width>=last);last=a.width;assert(a.width*a.height*a.bpp<=112*1048576);assert(a.width<=w*dpr);assert.equal(b.ms,0);assert.equal(b.edge,aa!=='off');assert.equal(a.ms,aa==='msaa'?4:0);for(const textures of [0,1,2])assert.deepEqual(a,plan(w,h,dpr,{...s,textures},adaptive,caps));n++}}
assert.equal(n,1296);
});
