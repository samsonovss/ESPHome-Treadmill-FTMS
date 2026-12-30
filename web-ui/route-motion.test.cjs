'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/route-motion.js','utf8');
const M=Function(src+';return RouteMotion;')();
const make=(geom=[])=>({mode:'map',fresh:true,phase:'run',state:'running',routeGeom:geom,sample:{dist:0,t:0,spd:2.5},beltKph:2.5});
function feed(clock,s,ms){return clock.sample(s,Math.max(0,s.sample.dist-(s.routeOff||0)),10,ms);}
test('constant 2.5 km/h: every frame advances across rounded and precise odometer events',()=>{
 for(const rounded of [false,true]){
  const clock=M.create(),s=make();let snap,x=0;
  for(let i=0;i<60*120;i++){
   const ms=i/60*1000,t=Math.floor(i/60);
   if(i%15===0){s.sample.t=t;s.sample.dist=rounded?+(t*2.5/3600).toFixed(2):t*2.5/3600;snap=feed(clock,s,ms);}
   const y=M.at(snap,ms);if(i)assert(Math.abs(y-x-2.5/216)<1e-7);x=y;
   if(i%37===0)assert.equal(M.at(structuredClone(snap),ms),y);
  }
 }
});
test('one hour, separate messages, warm-up offset, sensor bias and changing speed: bounded error, no reversal',()=>{
 for(const coarse of [true,false]){
  const s=make(),clock=M.create();s.routeOff=.313;let x=0,dist=s.routeOff,prior=2.5;
  for(let i=0;i<3600*4;i++){
   const t=Math.floor(i/4),v=t%120<60?2.5:6.5;
   if(i%4===0){if(t)dist+=prior/3600;s.sample.t=t;s.sample.spd=prior=v;s.beltKph=v+.15;}
   if(i%4===1||!i)s.sample.dist=coarse?+dist.toFixed(2):dist;
   const m=feed(clock,s,250*i);const y=M.at(m,250*i);
   assert(y>=x&&y-x<.65,`step ${y-x}`);assert(Math.abs(y-1000*(dist-s.routeOff))<3,`drift at ${t}s: ${y-1000*(dist-s.routeOff)}`);x=y;
  }
 }
});
test('velocity uses encoder; acceleration is continuous; pause, stale clock, offset, reset and finish',()=>{
 const s=make(),c=M.create();s.beltKph=1.8;
 let a=feed(c,s,0);assert.equal(M.at(a,100),.05);s.beltKph=5;
 let b=feed(c,s,250);assert.equal(M.at(a,250),M.at(b,250));assert(M.at(b,260)-M.at(b,250)<.006);assert(M.at(b,1050)-M.at(b,1040)>.012);
 assert.equal(M.at(b,2500),M.at(b,15000));s.state='paused';let p=feed(c,s,800);assert.equal(M.at(p,12000),M.at(b,800));
 s.state='running';let r=feed(c,s,12000);assert.equal(M.at(r,12000),p.m);assert(M.at(r,12500)>p.m);
 s.fresh=false;const frozen=feed(c,s,12500);assert.equal(M.at(frozen,19000),M.at(r,12500));s.fresh=true;
 s.routeOffsetPending=true;assert.equal(feed(c,s,20000).m,0);s.routeOffsetPending=false;
 s.phase='warm';assert.equal(feed(c,s,20100).m,0);s.phase='cool';assert.equal(feed(c,s,20200).m,10000);
 s.state='stopped';s.phase=null;assert.equal(feed(c,s,20300).m,0);
});
test('new geometry, unavailable sensor and stationary belt',()=>{
 const s=make(),c=M.create();s.beltKph=null;assert(Math.abs(M.at(feed(c,s,0),1000)-2.5/3.6)<1e-6);
 s.routeGeom=[];s.sample.dist=.45;s.beltKph=0;assert.equal(M.at(feed(c,s,1500),2500),450);
});
test('cold join: phase can refine an ambiguous bucket but cannot override precise or incompatible km',()=>{
 const s=make();s.phaseStart=60;s.sample.t=180;s.sample.spd=s.beltKph=3;s.routeOff=.217;
 const start=d=>{s.sample.dist=d;return feed(M.create(),s,0).m};
 assert.equal(start(.32),100);assert(Math.abs(start(.3162)-99.2)<1e-8);assert(Math.abs(start(.35)-133)<1e-8);
 const c=M.create();const a=feed(c,s,0);s.fresh=false;s.state='stopped';assert.equal(feed(c,s,3500).m,M.at(a,2250));
});
