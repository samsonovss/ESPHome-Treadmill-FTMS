'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const T=require('./scenic/vendor/three.min.js');
const read=n=>fs.readFileSync(__dirname+'/'+n,'utf8'),mod=k=>read('scenic/'+k+'.js');
test('film plan bypasses High, handles both switches and cuts only bloom under pressure',()=>{
 const plan=Function(mod('ultra-film')+'\nreturn filmPlan')();
 for(const a of [false,true])for(const b of [false,true]){
  assert.deepEqual(plan(false,a,b,false,1),{pass:false,glow:false});
  assert.deepEqual(plan(true,a,b,false,1),{pass:a||b,glow:b});
  for(const [eco,s] of [[true,1],[false,.72]])assert.deepEqual(plan(true,a,b,eco,s),{pass:a,glow:false});
 }
 const asset=read('generated/index.html').match(/scenic-v120-[a-f0-9]{16}\.js/)[0];
 for(const name of ['ultra-film','ultra-props'])assert(read('generated/'+asset).includes(mod(name)));
});
test('sole occlusion follows stance without another draw and restores High material',()=>{
 const api=Function('T',`const TAU=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t,clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),linearColor=c=>new T.Color(c).convertSRGBToLinear();
 ${mod('runner-model')}\n${mod('runner-motion')}\n${mod('ultra-props')}
 const athlete=athleteMotion(makeAthlete()),graphics={shadows:true};return {athlete,graphics,updateSoles,resetSoles,get:()=>soles};`)(T);
 const a=api.athlete,o=a.rig.shade.material,len=a.mesh.children.length;
 let min=1,max=0;
 for(let k=0;k<75;k++){
  a.step(1/30,k*.1,10.8,.12,-.07,false);api.updateSoles();
  for(const v of api.get().feet){min=Math.min(min,v.z);max=Math.max(max,v.z);assert(Number.isFinite(v.y));}
 }
 assert(min<.1&&max>.99);assert.equal(a.mesh.children.length,len);assert.equal(a.rig.shade.material.map,o.map);
 api.graphics.shadows=false;api.updateSoles();assert(api.get().feet.every(v=>v.z===0));
 api.resetSoles();assert.equal(a.rig.shade.material,o);assert.equal(api.get(),null);
});
test('stones may use scree but never bypass the path, occupied ground or water',()=>{
 const index=Function(`const insidePolygon=(x,z,p)=>Math.abs(x-p.x)<p.r&&Math.abs(z)<p.r,boundsOf=()=>({minX:-30,maxX:30,minZ:-1,maxZ:1}),pointLineDistanceSquared=(x,z)=>z*z;
 ${mod('hybrid-habitat')}\nreturn indexGround;`)();
 const poly=(x,r,kind)=>({x,r,kind,bounds:{minX:x-r,maxX:x+r,minZ:-r,maxZ:r}});
 const can=index({cover:[poly(0,30,'rock'),poly(12,2,'asphalt')],water:[poly(4,3)],buildings:[poly(-4,3)],roads:[],rivers:[],routeSegments:[{a:{},b:{}}]},0,0);
 const stone=(x,z)=>can(x,z,.4,undefined,true);
 assert.equal(can(0,5),false);assert.equal(stone(0,5),true);
 for(const [x,z] of [[0,0],[4,2],[-4,2],[12,1.5]])assert.equal(stone(x,z),false);
});
