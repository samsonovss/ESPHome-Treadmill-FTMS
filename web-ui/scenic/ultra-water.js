// A single low-resolution reflected view for the nearest mapped shore. Use a
// sky reflection on small streams, distant slopes and in the reduced budget.
let mirror=null,mirrorEye=null,mirrorScene=null,mirrorSky=null,shore=[],lastMirror=-Infinity;
const reflected={value:null},mirrorVP={value:null},pool={value:null};
function mapShore(local,cx,cz){
    shore=[];lastMirror=-Infinity;pool.value.y=0;
    if(quality==='eco')return;
    for(const lake of local.water){
        const b=lake.bounds;
        if((b.maxX-b.minX)*(b.maxZ-b.minZ)<180)continue;
        const ring=lake.rings[0];
        for(let i=0;i<ring.length;i++){
            const a=ring[i],b=ring[(i+1)%ring.length];
            if(Math.min(a.x,b.x)>cx+240||Math.max(a.x,b.x)<cx-240||Math.min(a.z,b.z)>cz+240||Math.max(a.z,b.z)<cz-240)continue;
            const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
            if(l>.001)shore.push([a.x,a.z,dx,dz,1/l]);
            if(shore.length>=1800)return;
        }
    }
}
function refreshMirror(now){
    if(!graphics.water||!shore.length||quality==='eco'||highScale<.84){pool.value.y=0;return;}
    if(now-lastMirror<(reduceMotion?375:160))return;
    lastMirror=now;
    const eye=camera.position;
    let distance=155**2,x,z;
    for(const [a,b,u,v,k] of shore){
        const t=clamp(((eye.x-a)*u+(eye.z-b)*v)*k,0,1),sx=a+u*t,sz=b+v*t;
        const d=(sx-eye.x)**2+(sz-eye.z)**2;
        if(d<distance){x=sx;z=sz;distance=d;}
    }
    if(x===undefined){pool.value.y=0;return;}
    const level=Math.min(eye.y-.45,surfaceHeight(x,z));
    if(!mirror){
        mirror=new T.WebGLRenderTarget(384,240,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false,stencilBuffer:false});
        mirrorEye=new T.PerspectiveCamera();mirrorEye.name='Ultra shore';
        mirrorScene=new T.Scene();mirrorScene.fog=scene.fog;
        mirrorSky=new T.Mesh(sky.geometry,ultraSky);mirrorSky.renderOrder=sky.renderOrder;
    }
    const c=mirrorEye;
    c.position.copy(eye);c.position.y=2*level-eye.y;
    // Mirror the viewing direction, not the workout camera or its projection.
    const dir=camera.getWorldDirection(new T.Vector3());dir.y*=-1;c.lookAt(dir.add(c.position));
    c.projectionMatrix.copy(camera.projectionMatrix);c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);c.updateMatrixWorld();
    mirrorVP.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
    // A transient read-only render list; reuse world buffers without reparenting
    // them. No athlete, ground, guide, HUD or recursive mirror sampler here.
    const old=renderer.getRenderTarget(),update=renderer.shadowMap.needsUpdate;
    mirrorSky.position.copy(c.position);
    const list=mirrorScene.children;
    list.push(mirrorSky,ambient,sun,sun.target);
    for(const o of [...world.children,...treeLayer.children]){
        if(o.isMesh&&!o.userData.flat&&!o.userData.noMirror&&!o.material.transparent)list.push(o);
    }
    try{
        renderer.shadowMap.needsUpdate=false;renderer.setRenderTarget(mirror);renderer.render(mirrorScene,c);
        reflected.value=mirror.texture;pool.value.set(level,1);
    }finally{
        renderer.setRenderTarget(old);renderer.shadowMap.needsUpdate=update;list.length=0;
    }
}
const waterGLSL=`
    if(uWater>.5 && water>.5){
        vec3 V=normalize(cameraPosition-site);
        vec2 a=texture2D(aggregate,pos*vec2(.004,.027)+vec2(.0016,.0032)*uTime).gb-.5;
        vec2 b=texture2D(aggregate,pos.yx*vec2(.009,.051)+vec2(-.0031,.001)*uTime).rg-.5;
        vec2 rip=a*.105+b*.065;
        vec3 N=normalize(vec3(rip.x,1.,rip.y));
        vec3 R=reflect(-V,N);
        float edge=pow(1.-clamp(dot(N,V),0.,1.),4.);
        vec3 reflectedSky=mix(skyTint,uBlue,clamp(R.y*1.65,0.,1.));
        vec4 clip=uMirrorVP*vec4(site.x,uPool.x,site.z,1.);
        vec2 uvR=clip.xy/max(.01,clip.w)*.5+.5+rip*vec2(.24,.56);
        vec2 rim=smoothstep(vec2(0.),vec2(.055),min(uvR,1.-uvR));
        float valid=step(.01,clip.w)*rim.x*rim.y*uPool.y*(1.-smoothstep(.65,4.,abs(site.y-uPool.x)));
        vec3 reflection=mix(reflectedSky,texture2D(uMirror,clamp(uvR,0.,1.)).rgb,valid*.87);
        float glint=pow(max(0.,dot(R,keyDir)),260.);
        vec3 deep=vec3(.008,.142,.182)*(.22+.89*skyTint.g)*(1.+a.x*.36);
        reflection*=vec3(.49,.76,.88)*(1.+.18*b.y);
        float sparkle=smoothstep(.43,.58,a.x+b.x*.32)*(.25+.75*edge);
        outgoingLight=mix(deep,reflection,.24+.52*edge)+uWarm*(.24*sparkle+glint*1.72+pow(max(0.,dot(R,keyDir)),18.)*.12);
    }`;
