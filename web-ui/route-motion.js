// Display only. A compact, serializable motion curve is shared by Leaflet and the
// scenic worker. Their performance.now() epochs differ, so use timeOrigin too.
const RouteMotion=(()=>{
 const clock=()=>performance.timeOrigin+performance.now();
 const tau=.32, horizon=2250;
 function at(s,now=clock()){
  const dt=Math.max(0,Math.min(now,s.until)-s.at)/1000;
  return s.m+s.v*dt+(s.v0-s.v)*tau*(-Math.expm1(-dt/tau));
 }
 function velocity(s,now){return now>=s.until?0:s.v+(s.v0-s.v)*Math.exp(-Math.max(0,now-s.at)/1000/tau);}
 function curve(m,now,v0=0,v=0,until=now){return {m,at:now,v0,v,until,speed:v*3.6,moving:v>0};}
 // Only the page owns the estimator. Do not accumulate distance per frame or
 // copy visual metres into the workout, HUD, history, offset or route controller.
 function create(){
  let geom,lastTick,lastStamp,goal,anchor,raw,fine,snap,paused;
  function reset(){geom=null;snap=null;lastTick=null;fine=false;paused=false;}
  function sample(s,km,end,now=clock()){
   const c=s.sample||{},t=c.t,limit=end*1000;
   if(!s.fresh&&snap){
    if(snap.moving)snap=curve(at(snap,now),now);
    return snap;
   }
   if(s.mode!=='map'||!s.routeGeom||s.state==='stopped'||s.warmUp||s.routeOffsetPending||s.phase==='warm'||s.phase==='cool'||s.phase==='done'){
    reset();return curve(s.phase==='cool'||s.phase==='done'?limit:0,now);
   }
   if(geom!==s.routeGeom||t!=null&&t<lastTick)reset();
   if(!s.fresh||!Number.isFinite(t)||!Number.isFinite(c.dist)||!Number.isFinite(km)){
    if(snap?.moving)snap=curve(at(snap,now),now);
    return snap||curve(0,now);
   }
   // The live adapter always supplies routeKph (Nextion/FTMS, before SETSPD).
   // Legacy snapshots only: accept the old velocity field when no route channel exists.
   const live=s.routeKph!==undefined,kph=live?s.routeKph:c.spd;
   const m=km*1000,run=s.state==='running',belt=Math.max(0,live?kph:(s.beltKph??kph??0))/3.6;
   const step=t-(lastTick??t),newTick=step>0,changed=m!==raw;
   // Distance may be transported in 0.01 km buckets. The firmware counts each
   // elapsed second at the previous goal. Reconstruct only the missing fraction,
   // then re-lock it to measured distance at every bucket edge. If the stream
   // provides precise values, follow those instead. Time and km can arrive apart.
   if(Math.abs(c.dist*100-Math.round(c.dist*100))>1e-6)fine=true;
   let x=snap?at(snap,now):m,prev=snap?velocity(snap,now):belt;
   if(!snap||step>4||Math.abs(m-x)>Math.max(18,6+belt*4)&&run&&belt>0){
    // A cold join may land anywhere inside a rounded bucket. Elapsed
    // phase time gives a better initial estimate for steady-paced runs,
    // but never trust it outside the reported +/-5 m interval. The
    // renderer switch is NOT a join and never reinitializes this curve.
    const elapsed=t-s.phaseStart,estimate=elapsed*kph/3.6;
    const plausible=!fine&&run&&s.phase==='run'&&Number.isFinite(s.phaseStart)&&
      elapsed>=0&&kph>0&&Math.abs(estimate-m)<=5;
    x=anchor=plausible?estimate:m;lastStamp=now;prev=belt;
   }else{
    if(newTick){
     if(!paused)anchor+=goal*step;
     lastStamp=now;
    }
    if(fine){if(changed)anchor=m;}
    else if(changed){
     // A rising rounded reading crosses the midpoint, not the bucket centre.
     const edge=m-5;
     anchor=Math.max(0,Math.min(edge+Math.max(.5,goal*step)+.5,Math.max(edge-.5,anchor)));
    }
   }
   geom=s.routeGeom;raw=m;lastTick=t;goal=Math.max(0,kph??s.beltKph??0)/3.6;
   if(paused&&run)lastStamp=now;
   paused=!run;
   if(!run||!belt||now>=lastStamp+horizon||x>=limit){
    snap=curve(Math.min(x,limit),now);return snap;
   }
   // Phase-lock gently. Keep the real belt velocity between messages, not an
   // ease-out to a fixed target. Ignore small tick jitter; no reverse movement.
   const error=anchor+goal*(now-lastStamp)/1000-x;
   const correction=Math.sign(error)*Math.max(0,Math.abs(error)-.12)/4;
   // Even a perfectly steady belt can cross a 10 m boundary several metres
   // away from the initial estimate. Spread that phase fix over many ticks.
   // Allow a persistent encoder vs. counted-speed bias to be removed as well.
   const budget=belt*(fine ? .10 : .045)+Math.abs(goal-belt);
   const target=Math.max(belt*.1,belt+Math.max(-budget,Math.min(budget,correction)));
   snap=curve(x,now,prev,target,lastStamp+horizon);
   // Phase correction aligns metres only, never the displayed gait speed.
   if(live)snap.speed=kph;
   return snap;
  }
  return {sample,reset};
 }
 return {at,clock,create};
})();
