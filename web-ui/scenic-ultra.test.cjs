'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=n=>fs.readFileSync(__dirname+'/'+n,'utf8');
const T=require('./scenic/vendor/three.min.js');
const src=['high-materials','ultra-water','ultra-finish','ultra-light','ultra-flora'].map(k=>read('scenic/'+k+'.js')).join('\n');
test('current payload contains all Ultra modules, no extra runtime downloads',()=>{
 const asset=read('generated/index.html').match(/scenic-v120-[0-9a-f]{16}\.js/)[0],script=read('generated/'+asset);
 for(const name of ['water','finish','light','flora']){const part=read('scenic/ultra-'+name+'.js');assert(script.includes(part));assert(!/\b(fetch|XMLHttpRequest|sendBeacon)\b/.test(part));}
 const ctx={console,performance,document:{},setTimeout,clearTimeout};ctx.self=ctx;vm.runInNewContext(script,ctx);
 for(const eco of [true,false])for(const mask of [0,1,2,4,8,16,32,63]){
  const settings={plus:true,high:true,ultra:true};['water','flora','finish','air','sun','range'].forEach((k,i)=>settings[k]=!!(mask&(1<<i)));
  const e=ctx.ScenicV120({geom:[[51,8],[51.001,8]],profile:{cum:[0,.111],ele:[0,0]},state:{m:0},host:{},settings,lite:eco});assert.equal(typeof e.start,'function');
 }
});
test('shore reflection has a bounded work list, skips tiny ponds and Lite, and releases its target',()=>{
 const factory=Function('T',`let quality='lite',graphics={ultra:true},n=0;${src}\n pool.value=new T.Vector2();return {size:(water,eco)=>{quality=eco?'eco':'lite';mapShore({water},0,0);return shore.length},clear(){mirror={dispose(){n++}};quality='eco';clearUltraWorld();clearUltraWorld();return [n,shore.length,mirror]}}`);
 const api=factory(T),square=r=>({bounds:{minX:-r,minZ:-r,maxX:r,maxZ:r},rings:[[{x:-r,z:-r},{x:r,z:-r},{x:r,z:r},{x:-r,z:r}]]});
 assert.equal(api.size([square(3)]),0);assert.equal(api.size([square(35)]),4);assert.equal(api.size([square(35)],true),0);assert.equal(api.size(Array(600).fill(square(35))),1800);assert.deepEqual(api.clear(),[1,0,null]);
});
test('Ultra extends only its own materials and leaves High shader and shared leaf atlas intact',()=>{
 const api=Function('T',src+'\n return {highSurface,coatSurface,dressPlant,ultraU};')(T);
 const compile=m=>{const s={...T.ShaderLib.lambert,uniforms:{}};m.onBeforeCompile(s);return s};
 for(const road of [true,false]){
  const a=new T.MeshLambertMaterial(),b=a.clone();api.highSurface(a,road);api.highSurface(b,road);const orig=compile(a).fragmentShader;api.coatSurface(b,road);const u=compile(b);
  assert.equal(compile(a).fragmentShader,orig);assert(!orig.includes('uWater'));assert.equal(u.uniforms.uAir,api.ultraU.uAir);assert.equal(u.fragmentShader.includes('uMirrorVP'),!road);assert(u.fragmentShader.includes('if(uSoft>.5)'));assert.notEqual(a.customProgramCacheKey(),b.customProgramCacheKey());
 }
 const original=new T.MeshLambertMaterial({map:new T.Texture()}),o={material:original,userData:{}};api.dressPlant(o,'crown');assert.notEqual(o.material,original);assert.equal(o.material.map,original.map);assert.equal(o.userData.ownedTexture,undefined);assert.equal(compile(o.material).uniforms.uFlora,api.ultraU.uFlora);
});
