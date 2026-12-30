// Per-athlete gait; no route, UI or workout state is stored in the skeleton.
function athleteMotion(rig){
    const {mesh,hip,spine,head,sides,shade}=rig;
    let last=null,phase=0,v=0,active=0,clock=0,run=0;
    function ease(t){t=clamp(t,0,1);return t*t*(3-2*t);}
    function step(dt,metres,kph,grade,bank,quiet){
        const delta=last===null?0:metres-last,requested=clamp(kph/3.6,0,8);
        const reset=last===null||delta<-.001||delta>Math.max(1.7,dt*10);
        last=metres;clock+=dt;
        // Route speed is already in km/h before any motor-board scaling. Smooth
        // only the pose. Use the same travelled metres as the camera for timing.
        const gain=1-Math.exp(-dt*9);
        if(reset){v=requested;active=v>0?1:0;phase=0;}
        v+=gain*(requested-v);active+=gain*((requested>0?1:0)-active);
        if(active<.005){active=0;v=0;}
        const jog=ease(v*3.6-5);
        run=reset?jog:mix(run,jog,1-Math.exp(-dt*6.5));
        if(!active)run=0;
        // Cycles per metre fall gradually with speed. Both v*rate (cycle Hz)
        // and 1/(2*rate) (step length) increase strictly, including at 5–6 km/h.
        const rate=1.5/(v+.75)+.06,pace=v/(v+3);
        const duty=Math.min(mix(.618-.089*pace,.61/(1+.24*v),run),(.74-.055*pace)*rate),span=duty/rate;
        if(!reset&&requested>0&&dt>0)phase=(phase+Math.max(0,delta)*rate)%1;
        const wave=TAU*(phase-duty*.5),swing=Math.sin(wave)*active,load=Math.cos(wave*2),breath=quiet?0:Math.sin(clock*2.7)*(1-active);
        const effort=active*clamp(v/1.35,0,1);
        let pelvis=.95+effort*mix(-.046+.018*load,-.046-(.018+.027*pace)*load,run);
        const yaw=-swing*(.067+.023*run),sway=(.022-.012*run)*active*Math.cos(wave)+.007*(1-active);
        const slope=Math.atan(grade);
        const hipTarget=pelvis;
        for(const limb of sides){
            const {s}=limb,t=(phase+(s<0?.5:0))%1,u=clamp((t-duty)/(1-duty),0,1);
            // Linear support phase (foot planted in world coordinates), heel
            // recovery and knee drive with a smoothly shortened running stance.
            const lift=Math.sin(Math.PI*u)**2;
            const landing=span*(.5-.105*run),reach=landing-t/rate;
            // Store the world contact point on touchdown. When speed or stance
            // duration changes, release the correction only once airborne.
            const touchdown=reset||limb.cycle==null||t<limb.cycle||!requested||!limb.live;
            if(touchdown)limb.anchor=metres+reach;
            limb.cycle=t;limb.live=requested>0;
            const drift=clamp(limb.anchor-metres-reach,-.095,.095);
            const f=reach+ease(u)/rate+drift*(1-ease(u*2))-run*(.105+.116*pace)*lift*Math.sin(TAU*u);
            const rise=lift*effort*mix(.092+.03*Math.cos(Math.PI*u),.162+.30*pace+.164*Math.cos(Math.PI*u),run);
            // Heel strike straddles the phase wrap; ease into it before landing.
            const heel=ease((t-.85)/.15)+1-ease(t/(duty*.23));
            const push=duty*.23+.068*run;
            const toe=effort*((1-.68*run)*.18*heel-(.42+(.48+.30*pace)*run)*Math.sin(Math.PI*clamp((t-duty+push)/(push+(1-duty)*.66),0,1))**2);
            const tilt=slope+toe;
            const pivot=toe<0?.183:-.061;
            const rollOffset=pivot*(1-Math.cos(toe))-.08*Math.sin(toe);
            // Limit only the airborne overshoot, keeping dF/ds = -1 at impact.
            const excess=Math.max(0,f-landing),sweep=excess/Math.hypot(1,excess/.115);
            const planted=mix(s*.041,clamp(f+(sweep-excess)*ease(u*2),-.49,.46),active)+rollOffset;
            const stepWidth=s*(.093-active*(.025+.021*run));
            if(touchdown)limb.cycleStart=stepWidth;
            const width=mix(limb.cycleStart,stepWidth,ease(u));
            const ground=grade*planted+bank*width;
            let ankle=ground+.08*Math.cos(toe)+rise-pivot*Math.sin(toe);
            // Solve in the world sagittal plane, cancelling the hip's yaw and
            // lateral weight transfer instead of dragging a planted shoe sideways.
            const forward=planted-s*.093*Math.sin(yaw),dx=width-sway-s*.093*Math.cos(yaw);
            // A long recovery must not pull the pelvis down before touchdown.
            // Clear the ground with a bent knee and settle into the measured contact.
            const reachY=Math.sqrt(.877**2-forward**2-dx**2);
            const free=effort*ease(u*5)*ease((1-u)*7);
            ankle+=free*Math.max(0,hipTarget+.004-reachY-ankle);
            limb.rise=rise;limb.forward=forward;limb.dx=dx;limb.ankle=ankle;limb.tilt=tilt;
            pelvis=Math.min(pelvis,ankle+reachY);
        }
        hip.position.set(sway,pelvis,0);
        // Pelvis leads the rib cage; keep the gaze level as weight shifts between feet.
        const shift=active*Math.cos(wave),twist=active*Math.sin(wave-.16);
        hip.rotation.y=yaw;
        spine.rotation.set(-.028-effort*(.035+.108*run+.014*load)-breath*.007-clamp(grade,-.15,.15)*effort*.4,twist*(.174+.078*run),shift*(.028+.017*run)+breath*.005);
        head.rotation.set(-spine.rotation.x*.87,-twist*(.094+.062*run),-spine.rotation.z*.68);
        for(const {s,thigh,shin,foot,arm,fore,forward,dx,ankle,tilt} of sides){
            const h=Math.hypot(pelvis-ankle,dx),d=clamp(Math.hypot(h,forward),.13,.8799),a=.445,b=.435;
            const upper=Math.atan2(forward,h)+Math.acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1));
            const bend=-Math.acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1));
            thigh.rotation.set(upper,-yaw,Math.atan2(dx,pelvis-ankle),'YZX');
            shin.rotation.x=bend;
            foot.rotation.set(-upper-bend,0,-thigh.rotation.z,'XZY');
            foot.rotateX(tilt);foot.rotateY(-s*.045);
            // Wrists trail the shoulder, elbows open on the backswing. Smooth handoff at jogging speed.
            const pump=s*active*Math.sin(wave-.085),follow=s*active*Math.sin(wave-.31);
            arm.rotation.set(-.132-effort*(.096+run*.185)+pump*(.093+.263*effort+(.137+.28*pace)*run),s*(.041+.094*effort),s*(.114+.076*effort-.058*pump));
            fore.rotation.set(.26+effort*(.255+run*.89)+follow*(.09+.137*run),s*(.08+.16*run)*effort,-s*(.053+.066*effort+.078*follow));
        }
        // Local forward is -Z. Align the contact plane normal to (-bank,1,grade).
        const roll=Math.atan(bank);
        shade.rotation.set(-Math.PI/2+Math.atan(grade*Math.cos(roll)),0,roll,'ZXY');shade.position.y=.006;
        shade.material.opacity=1-.26*run*(1-load);
    }
    return {mesh,step,rig};
}
