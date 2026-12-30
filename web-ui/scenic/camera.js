// Sport Scenic World V120 · camera
function updateCamera(dt){
    const p=roadPoint(visualDistance);
    const a=roadPoint(visualDistance-2);
    const b=roadPoint(visualDistance+9);
    const desired=Math.atan2(
        -(b.x-a.x),
        -(b.z-a.z)
    );
    if(heading===null){
        heading=desired;
    }
    const delta=Math.atan2(
        Math.sin(desired-heading),
        Math.cos(desired-heading)
    );
    heading+=delta*(1-Math.exp(-dt*5.7));
    const dx=-Math.sin(heading);
    const dz=-Math.cos(heading);
    const y=surfaceHeight(p.x,p.z);
    const target=roadPoint(visualDistance+12);
    const targetY=surfaceHeight(
        target.x,
        target.z
    );
    const moving=bobbing&&running&&speed>.2;
    const bob=moving
        ?Math.sin(visualDistance*6.1)*.024
        :0;
    const sway=moving
        ?Math.sin(visualDistance*3.05)*.014
        :0;
    const chase=cameraMode==='third';
    const fov=chase?62:72;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    if(!athlete&&cameraMode!=='first'){
        athlete=athleteMotion(makeAthlete());scene.add(athlete.mesh);
    }
    if(athlete){
        const body=athlete.mesh;body.visible=cameraMode!=='first';
        body.position.set(p.x,y+.006,p.z);body.rotation.y=heading;
        const sample=(along,across)=>surfaceHeight(p.x+dx*along-dz*across,p.z+dz*along+dx*across);
        const grade=clamp(sample(.5,0)-sample(-.5,0),-.5,.5);
        const bank=clamp((sample(0,.25)-sample(0,-.25))*2,-.4,.4);
        athlete.step(dt,visualDistance,running?speed:0,grade,bank,reduceMotion);
    }
    if(cameraMode==="first"){
        const x=p.x-dz*sway;
        const z=p.z+dx*sway;
        const eyeY=surfaceHeight(x,z)+1.7+bob;
        camera.position.set(x,eyeY,z);
        camera.lookAt(
            p.x+dx*12,
            targetY+1.17+bob*.35,
            p.z+dz*12
        );
    }else if(cameraMode==="drone"){
        const x=p.x-dx*10;
        const z=p.z-dz*10;
        camera.position.set(
            x,
            Math.max(
                surfaceHeight(x,z)+5.5,
                y+7
            ),
            z
        );
        camera.lookAt(
            p.x+dx*12,
            targetY+1,
            p.z+dz*12
        );
    }else{
        // Keep the full stride, not just the torso, inside the HUD safe area.
        // On hills use a fixed subject anchor rather than aiming at the horizon.
        const back=camera.aspect<.8?4.6:4.08;
        const x=p.x-dx*back,z=p.z-dz*back;
        const floor=surfaceHeight(x,z);
        const eye=Math.max(floor+1.55,y+2.32+clamp(floor-y,-1,1));
        camera.position.set(x,eye,z);
        const pitch=Math.atan2(eye-y-.93,back)-.215;
        camera.lookAt(p.x,eye-back*Math.tan(pitch),p.z);
    }
    sky.position.copy(camera.position);
    clouds.position.x=camera.position.x;
    clouds.position.z=camera.position.z;
    clouds.position.y=y;
}
