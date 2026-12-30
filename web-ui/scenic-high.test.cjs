'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const asset=fs.readFileSync(__dirname+'/generated/index.html','utf8').match(/scenic-v120-[0-9a-f]{16}\.js/)[0];
const script=fs.readFileSync(__dirname+'/generated/'+asset,'utf8');
test('packed V120 constructs before a WebGL context, in every style',()=>{
 const ctx={console,performance,document:{},setTimeout,clearTimeout};ctx.self=ctx;
 vm.runInNewContext(script,ctx);
 for(const [plus,high] of [[false,false],[true,false],[true,true]]){
  const engine=ctx.ScenicV120({geom:[[51,8],[51.001,8]],profile:{cum:[0,.111],ele:[0,0]},state:{m:0},host:{},settings:{plus,high}});
  assert.equal(typeof engine.start,'function');assert.equal(typeof engine.configure,'function');
 }
});
test('baked plant maps are deterministic, small, shared by near and far batches',()=>{
 const T=require('./scenic/vendor/three.min.js');const geometryLibrary={};let allocated=[];
 const fakeCanvas=()=>({getContext(){return new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(obj,key)=>obj[key]||(()=>{})});}});
 const source=['projection','high-materials','high-flora'].map(k=>fs.readFileSync(__dirname+'/scenic/'+k+'.js','utf8')).join('\n');
 const api=Function('T','document','geometryLibrary',`const workerMode=false,TAU=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(v,b));${source}\nreturn {initHigh,highMats}`)(T,{createElement(){const c=fakeCanvas();allocated.push(c);return c}},geometryLibrary);
 api.initHigh();api.initHigh();assert.deepEqual(allocated.map(c=>c.width),[256,256,128]);assert.equal(api.highMats.crown,api.highMats.farCrown);assert.equal(api.highMats.firFan,api.highMats.farFir);assert(geometryLibrary.farCrown.index.count<geometryLibrary.crown.index.count);
});
