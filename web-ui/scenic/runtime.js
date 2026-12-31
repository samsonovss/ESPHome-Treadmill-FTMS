// One scene per open fullscreen view; no workout API in this module.
const workerMode=!!host.canvas;
const T=window.THREE,DEG=Math.PI/180,TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const CONFIG={targetFPS:30,worldSize:512,terrainStep:4,maxTrees:390,maxBuildings:180};
const route=buildRoute(geom,profile.cum),terrainZoom=13;
const hasProfile=profile.ele.every(Number.isFinite)&&profile.ele.some(n=>n!==0);
let heightCache=new Map(), profileBins=new Map();
let terrainAvailable=false, terrainBase=0, terrainTiles, environment, next=null, busy=false, closed=false;
let quality=lite?'eco':'lite',sunset=false,sceneReady=false,cameraMode='third',athlete=null;
let graphics={plus:false,high:false,ultra:false,water:true,finish:true,flora:true,sun:true,air:true,range:true,aces:true,bloom:true,light:0,shadows:true,steps:!reduceMotion,...settings};
let highMode=!!graphics.high,highScale=1,fast=0;
let enhanced=graphics.plus,bobbing=graphics.steps;
textureLevel=graphics.textures||0;
function configure(input){
    const prev=graphics;
    graphics={...prev,...input};
    const style=enhanced!==graphics.plus||highMode!==!!graphics.high||!!prev.ultra!==!!graphics.ultra;
    const textures=textureLevel!==(graphics.textures||0),eco=!!graphics.eco;
    const relight=style||prev.light!==graphics.light||prev.shadows!==graphics.shadows;
    highMode=!!graphics.high;enhanced=graphics.plus;bobbing=graphics.steps;
    if(textures){textureLevel=graphics.textures||0;refreshTextures();}
    if(style||textures)worldDirty=true;
    if(prev.ultra&&!graphics.ultra)resetSoles();
    if(prev.eco!==graphics.eco||graphics.adaptive===false||graphics.preset!=='custom'){
        manual=eco;
        if(eco!==(quality==='eco'))qualityMode(eco,eco);
    }
    if(prev.eco!==graphics.eco||prev.adaptive!==graphics.adaptive||style||prev.resolution!==graphics.resolution||prev.aa!==graphics.aa||prev.aces!==graphics.aces||prev.bloom!==graphics.bloom){
        highScale=1;fast=slow=0;resize=verifyShaders=true;camera.far=enhanced?3200:1100;
    }
    if(relight||graphics.ultra){verifyShaders=true;syncLight(relight);}
}
let visualDistance=state.m,speed=0,running=false,slow=0,builds=0;
function readMotion(){
    const t=RouteMotion.clock();
    visualDistance=clamp(state.at==null?state.m:RouteMotion.at(state,t),0,route.length);
    speed=state.speed;running=state.moving&&t<state.until&&visualDistance<route.length;
}
let verifyShaders=true;
let retryAt=0,job=null,resize=true,shown=false,manual=lite;
function lost(e){e.preventDefault();if(!closed)fail(Error('WebGL context'));}
function onResize(){resize=true;}
function release(){
    if(closed)return;
    closed=true;farJob?.abort();job?.abort();cancelAnimationFrame(raf);
    window.removeEventListener('resize',onResize);
    if(renderer){
        renderer.domElement.removeEventListener('webglcontextlost',lost);
        athlete?.mesh.skeleton.dispose();
        cancelPatch();clearTrees();disposeWorld();releaseUltra();disposeHigh();fineNoise?.dispose();sun?.shadow.map?.dispose();
        scene?.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
        for(const tile of cropTiles.values())tile.dispose();cropTiles.clear();
        Object.values(geometryLibrary).forEach(g=>g.dispose());
        Object.values(materials).forEach(m=>m.dispose());
        if(!renderer.getContext().isContextLost())renderer.forceContextLoss();renderer.dispose();
    }
}
// A north-up cartographic layer for the HUD. Only the current OSM window
// is rasterised, never a second scene or a second set of network requests.
function scenicCartography(env){
    const side=1024,half=side/2,{x,z}=env.center;
    const sheet=workerMode?new OffscreenCanvas(side,side):document.createElement('canvas');
    if(!workerMode)sheet.width=sheet.height=side;
    const pen=sheet.getContext('2d',{alpha:false});
    pen.fillStyle='#e2e4d3';pen.fillRect(0,0,side,side);
    pen.translate(half-x,half-z);pen.lineJoin=pen.lineCap='round';
    function line(points){
        pen.moveTo(points[0].x,points[0].z);
        for(let i=1;i<points.length;i++)pen.lineTo(points[i].x,points[i].z);
    }
    function area(items,color){
        pen.fillStyle=color;
        for(const a of items){
            if(!visibleBounds(a.bounds,x,z,half))continue;
            pen.beginPath();for(const ring of a.rings){line(ring);pen.closePath();}
            pen.fill('evenodd');
        }
    }
    area(env.green,'#a9cf99');area(env.water,'#73bcda');area(env.buildings,'#c4b8aa');
    for(const a of env.rivers){
        if(!visibleBounds(a.bounds,x,z,half))continue;
        pen.beginPath();line(a.points);pen.strokeStyle='#73bcda';pen.lineWidth=4;pen.stroke();
    }
    const streets=[new Path2D(),new Path2D(),new Path2D()];
    for(const a of env.roads){
        if(!visibleBounds(a.bounds,x,z,half))continue;
        const type=a.tags.highway,path=streets[/motorway|trunk|primary|secondary/.test(type)?2:/path|cycleway|footway|steps|track/.test(type)?0:1];
        path.moveTo(a.points[0].x,a.points[0].z);
        for(let i=1;i<a.points.length;i++)path.lineTo(a.points[i].x,a.points[i].z);
    }
    for(let i=0;i<3;i++){
        pen.lineWidth=[4,8,13][i];pen.strokeStyle='#b8bbaa';pen.stroke(streets[i]);
        pen.lineWidth-=2;pen.strokeStyle=i===2?'#ffe9ae':'#fffdf4';pen.stroke(streets[i]);
    }
    return {image:workerMode?sheet.transferToImageBitmap():sheet,x,z};
}
function activate(region){
    terrainTiles=region.heights;terrainAvailable=true;
    environment=parseEnvironment(region.data,region.center,route,region.geo);
    if(!['water','green','roads','buildings','rivers','cover','trees'].some(k=>environment[k].length))throw Error('OSM empty');
    const p=route.at(visualDistance);
    if(!world)terrainBase=rawHeight(p.x,p.z);
    // Missing 2D canvas support must not take down WebGL or the workout.
    if(mini)try{mini(scenicCartography(environment));}catch{ /* route-only inset */ }
    // A coverage handoff supplies the next patch, not a second visible rebuild.
    if(!world)worldDirty=true;
    next=null;
}
async function request(p){
    busy=true;const c=job=new AbortController();const timer=setTimeout(()=>c.abort(),30000);
    try{
        const region=await windowAt(route,p,c.signal);
        if(closed)return;
        if(c.signal.aborted)throw Error('timeout');
        if(!environment)activate(region);
        else{
            region.geo=await convertAhead(region.data,c.signal);
            if(!closed&&!c.signal.aborted)next=region;
        }
    }catch(e){if(!closed)fail(e);}
    finally{clearTimeout(timer);busy=false;}
}
function stream(p){
    const range=q=>Math.max(Math.abs(q.x-p.x),Math.abs(q.z-p.z));
    const delta=range(environment.center);
    if(next&&delta>195&&(!pendingPatch||delta>239)){
        if(range(next.center)<delta-25)activate(next);
        else {next=null;retryAt=visualDistance+30;}
    }
    if(!busy&&!next&&range(environment.center)>132&&visualDistance>=retryAt){
        const ahead=route.at(visualDistance+155);
        request(range(ahead)<80||range(environment.center)>185?p:ahead);
    }
    if(range(environment.center)>285)throw Error('outside coverage');
}
function qualityMode(eco,locked){
    manual=locked;highScale=1;fast=0;quality=eco?'eco':'lite';resize=worldDirty=true;slow=0;
}
function frame(now){
    if(closed)return;
    try{
        if(!host.isConnected||!host.closest('.v89-immersive')){fail(Error('closed'));return;}
        raf=requestAnimationFrame(frame);
        const period=1000/CONFIG.targetFPS;
        if((!workerMode&&document.hidden)||now-frameClock<period-1)return;
        const dt=clamp((now-lastFrame)/1000,0,.2);lastFrame=now;
        frameClock=now-frameClock>period*2?now:frameClock+period;
        readMotion();
        const p=route.at(visualDistance);
        stream(p);
        if(resize){resizeEngine();resize=false;}
        ensureWorld(p);updateCamera(dt);updateHybridLight();
        if(graphics.ultra){ultraFrame(now);updateSoles();}
        renderUltra();
        releaseRetired();
        if(renderer.getContext().isContextLost())throw Error('WebGL');
        if(verifyShaders){
            verifyShaders=false;
            if(renderer.info.programs?.some(p=>p.diagnostics?.runnable===false))throw Error('shader');
        }
        if(!shown){
            shown=true;lastFPS=now;ready();}
        frames++;
        if(now-lastFPS>=1000){
            fps=Math.round(1000*frames/(now-lastFPS));lastFPS=now;frames=0;
            // Do not rebuild geometry to react to a single slow upload or mode switch.
            if(graphics.adaptive!==false){
                fast=fps>=29?fast+1:0;
                slow=fps<26?slow+1:0;
                if(slow>=2&&highScale>.73){highScale=Math.max(.72,highScale-.14);resize=true;slow=0;}
                if(fast>=12&&highScale<1){highScale=Math.min(1,highScale+.07);resize=true;fast=0;}
            }else slow=0;
            if(!manual&&quality!=='eco'&&slow>=3&&graphics.adaptive!==false){
                // Dropping geometry must not jump back up to full Retina resolution.
                quality='eco';worldDirty=true;slow=fast=0;
            }
            stats({fps,busy,quality,builds,pixels:displayPlan.width+'×'+displayPlan.height,aa:displayPlan.aa,aniso:Math.min(displayCaps.aniso,[2,4,8][textureLevel]),speed:running?speed:0,m:visualDistance,tiles:terrainTiles.size,...sceneStats});
        }
    }catch(e){fail(e);}
}
function update(s){
    state=s;readMotion();
}
return {release,update,configure,resize:onResize,qualityMode,camera(mode){if(['first','third','drone'].includes(mode))cameraMode=mode;return cameraMode;},
    async start(){
        update(state);initEngine();initHybrid();camera.far=enhanced?3200:1100;resize=true;syncLight(true);
        
        window.addEventListener('resize',onResize);
        await request(route.at(visualDistance));
        if(!closed)raf=requestAnimationFrame(frame);
    }};
