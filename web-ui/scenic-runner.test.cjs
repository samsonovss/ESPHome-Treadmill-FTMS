'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const T=require('./scenic/vendor/three.min.js');
const src=['runner-model','runner-motion'].map(n=>fs.readFileSync(__dirname+'/scenic/'+n+'.js','utf8')).join('\n');
const make=Function('T',`const TAU=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t,clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),linearColor=c=>new T.Color(c).convertSRGBToLinear();${src}
return kit=>{const rig=makeAthlete(kit);return {...rig,...athleteMotion(rig)}}`)(T);
test('one bounded skinned body, normalized weights and independent participants',()=>{
 const a=make(),b=make({shirt:0x001177});assert.notEqual(a.mesh.skeleton,b.mesh.skeleton);assert(a.mesh.geometry.index.count<15000);
 const {skinWeight:w,skinIndex:i,color}=a.mesh.geometry.attributes;
 for(let k=0;k<w.count;k++){assert(Math.abs(w.getX(k)+w.getY(k)-1)<1e-6);assert(Math.max(i.getX(k),i.getY(k))<a.mesh.skeleton.bones.length);}
 assert.notDeepEqual(color.array,b.mesh.geometry.attributes.color.array);
 a.step(.03,40,12,0,0,false);assert.equal(b.hip.position.y,.96);
});
function cycle(kph,hz,grade=0){
 const a=make();let m=0,steps=0,previous=0,peak=0,low=1,support=0;
 for(let i=0;i<10*hz;i++){
  m+=kph/3.6/hz;a.step(1/hz,m,kph,grade,0,false);a.mesh.updateMatrixWorld(true);
  for(const b of a.mesh.skeleton.bones)assert(b.matrixWorld.elements.every(Number.isFinite));
  const leg=a.sides[0],x=leg.arm.rotation.x-a.sides[1].arm.rotation.x;
  if(previous*x<0)steps++;previous=x;
  const foot=leg.foot.getWorldPosition(new T.Vector3()),clearance=foot.y+.0+grade*foot.z-.08;
  peak=Math.max(peak,clearance);low=Math.min(low,clearance);if(clearance<.015)support++;
 }
 return {steps,peak,low,support:support/(10*hz)};
}
test('walk and run differ in cadence, heel lift and ground time; not tied to FPS',()=>{
 const walk=cycle(2.5,30),run=cycle(11,30);console.log({walk,run});assert(walk.steps>=10&&walk.steps<=17);assert(run.steps>=25&&run.steps<=34);assert(run.peak>walk.peak+.18);assert(walk.support>run.support);assert(Math.abs(cycle(11,26).steps-run.steps)<=1);
 for(const grade of [-.25,.25])for(const v of [0,.5,5,7,10,20])assert(cycle(v,26,grade).low>-.035);
});
test('pause, expiry or finish settles both feet; resume and seek stay finite',()=>{
 const a=make();for(let i=0;i<23;i++)a.step(1/30,i*.1,10.8,0,0,false);
 for(let i=0;i<45;i++)a.step(1/30,2.2,0,0,0,false);
 for(const leg of a.sides){assert(Math.abs(leg.foot.getWorldPosition(new T.Vector3()).y-.08)<.004);assert(Math.abs(leg.forward)<.05);}
 const start=a.sides[0].thigh.rotation.x;a.step(1/30,2.2,0,0,0,false);assert.equal(a.sides[0].thigh.rotation.x,start);
 for(const m of [2.21,200,0,0,1]){a.step(.03,m,9,0,0,false);assert(Number.isFinite(a.sides[0].foot.rotation.x));}
});
