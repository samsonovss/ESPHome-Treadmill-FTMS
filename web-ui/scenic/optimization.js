// Sport Scenic World V120 · optimization
function resizeEngine(){
    if(!renderer) return;
    const w=host.clientWidth;
    const h=host.clientHeight;
    if(!w||!h) return;
    if(!displayCaps)displayCaps=detectDisplay();
    const plan=planDisplay(w,h,workerMode?host.dpr:window.devicePixelRatio,graphics,highScale,displayCaps);
    if(displayPlan?.ms!==plan.ms||displayPlan?.hdr!==plan.hdr)releaseFilm();
    displayPlan=plan;foliageCoverage.value=plan.ms?1:0;
    renderer.setPixelRatio(plan.scale);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
}
// Do not drop the last GPU program reference between two adjacent patches.
// Retire the old resources after the incoming materials have rendered once.
let retired=null;
function releaseRetired(){
    if(!retired)return;
    freeGroup(retired.group);
    if(retired.canvas)retired.canvas.width=retired.canvas.height=1;
    retired=null;
}
function disposeWorld(defer=false){
    releaseRetired();
    clearUltraWorld();
    if(!world) return;
    farJob?.abort();farJob=null;
    if(scene) scene.remove(world);
    retired={group:world,canvas:groundCanvas};
    if(!defer)releaseRetired();
    groundCanvas=groundTexture=world=worldCenter=null;
    worldDirty=true;
}
function freeGroup(group){
    group.traverse(obj=>{
        if(obj.userData.ownedTexture){
            obj.material.map?.dispose();
        }
        if(obj.userData.ownedMaterial){
            obj.material.dispose();
        }
        if(obj.userData.ownedGeometry){
            obj.geometry.dispose();
        }
        if(obj.isInstancedMesh){
            if(typeof obj.dispose==="function"){
                obj.dispose();
            }
        }
    });
 }

// A persistent batch per tree shape. Only the distant fringe changes as the
// runner moves. World cells and the existing model/colour seeds stay fixed.
let treeLayer=null,treeAnchor=null,canopy=null,patches=0;
const treeMeshes=new Map(),silentPainter={shadow(){}};
// Full-size, world-locked trees. Fade coverage, never the trunk/crown transforms.
// A single visibility value for every part of each tree, interpolated between
// the existing 1.5 m pool updates. No transparent sorting or extra passes.
const fringeMix={value:1};
function softenShadow(mat){
    if(!mat.isMeshLambertMaterial||mat.userData.scenicFalloff||!mat.fog)return;
    mat.userData.scenicFalloff=true;
    const base=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'-local-shadow';
    mat.onBeforeCompile=function(s,r){
        base.call(this,s,r);
        s.fragmentShader=s.fragmentShader.replace('getShadowMask()',
            'mix(getShadowMask(),1.,smoothstep(15.,29.,fogDepth))');
    };
}
function treeCoverage(mesh){
    // Geometry is shared with shrubs, so the per-instance data belongs to a private copy.
    const g=mesh.geometry=mesh.geometry.clone();mesh.userData.ownedGeometry=true;
    g.setAttribute('fringe',new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*2),2).setUsage(T.DynamicDrawUsage));
    const src=mesh.material,key=src.customProgramCacheKey(),base=src.onBeforeCompile;
    if(!mesh.userData.ownedMaterial){mesh.material=src.clone();mesh.userData.ownedMaterial=true;}
    const mat=mesh.material;mat.customProgramCacheKey=()=>key+'-fringe';
    mat.onBeforeCompile=function(s,r){
        base.call(this,s,r);s.uniforms.fringeMix=fringeMix;s.uniforms.edgeMS=foliageCoverage;
        s.vertexShader='attribute vec2 fringe; varying float treeOpacity; uniform float fringeMix;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
            treeOpacity=mix(fringe.x,fringe.y,fringeMix);`);
        s.fragmentShader='varying float treeOpacity; uniform float edgeMS;\n'+s.fragmentShader.replace('#include <specularmap_fragment>',`#include <specularmap_fragment>
            if(treeOpacity<.999){
                float screen=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
                if(edgeMS>.5)diffuseColor.a*=clamp(treeOpacity+(screen-.5)*.24,0.,1.);
                else if(screen>=treeOpacity)discard;
            }`);
    };
    mat.alphaToCoverage=true;
    if(enhanced)softenShadow(mat);
}
function clearTrees(){
    if(treeLayer){scene.remove(treeLayer);freeGroup(treeLayer);}
    treeMeshes.clear();treeLayer=treeAnchor=canopy=null;
}
function* treeContacts(c,painter){
    let i=0;
    for(const p of c.points){
        if(p.d<133**2)c.emit(p,null,painter);
        if(++i%64===0)yield;
    }
}
function rankTrees(c,p,m){
    const lead=route.at(m+18),cap=graphics.range?c.cap:Math.min(c.cap,c.standard);
    const list=c.points;
    for(const a of list){
        a.d=(p.x-a.x)**2+(p.z-a.z)**2;
        a.rank=(lead.x-a.x)**2+(lead.z-a.z)**2-(a.real?2700:0);
    }
    list.sort((a,b)=>a.rank-b.rank||a.x-b.x||a.z-b.z);
    return Math.min(cap,list.length);
}
function cacheTree(c,a){
    // Regenerate only a new tree or an actual LOD crossing.
    const lod=highMode?(quality==='eco'?[36,76]:[78,125]):enhanced?(quality==='eco'?[32,61]:[28,55,102]):[quality==='eco'?63:115];
    const level=lod.findIndex(v=>Math.sqrt(a.d)*(highMode&&graphics.ultra&&quality!=='eco'?Math.sqrt(.69):1)<v);
    if(a.parts&&level===a.level)return;
    const parts=[];
    c.emit(a,{add(...part){parts.push(part);}},silentPainter);
    a.parts=parts;a.level=level;
}
// Prepare only the incoming canopy. The active batch still uses the live
// position and rechecks rank/LOD at handoff, even after a jump or setting change.
function* warmTrees(c,m){
    const count=rankTrees(c,route.at(m),m);
    for(let i=0;i<count;i++){
        if(i%16===0)yield;
        cacheTree(c,c.points[i]);
    }
}
function updateTrees(p){
    const c=canopy;
    if(!c)return;
    const travel=treeAnchor?Math.hypot(p.x-treeAnchor.x,p.z-treeAnchor.z):Infinity;
    fringeMix.value=Math.min(1,travel/1.5);
    if(travel<1.5&&treeAnchor.far===graphics.range)return;
    const previous=treeAnchor?.levels,levels=new Map();
    fringeMix.value=previous?0:1;
    treeAnchor={x:p.x,z:p.z,far:graphics.range,levels};
    if(!treeLayer){treeLayer=new T.Group();treeLayer.name='Rolling trees';scene.add(treeLayer);}
    const list=c.points,n=rankTrees(c,p,visualDistance),parts=new Map();
    const edge=n<list.length?Math.sqrt(Math.max(0,list[n].rank)):Infinity;
    for(let i=0;i<n;i++){
        const a=list[i],d=Math.sqrt(a.d);
        cacheTree(c,a);
        const weight=d<38?1:clamp((edge-Math.sqrt(Math.max(0,a.rank)))/15,0,1);
        const k=weight*weight*(3-2*weight),id=a.x+':'+a.z;
        a.prior=previous?(previous.get(id)??0):k;levels.set(id,k);
        for(const part of a.parts){
            const shape=part[0];if(!parts.has(shape))parts.set(shape,[]);
            parts.get(shape).push(part,a,k);
        }
    }
    for(const m of treeMeshes.values())m.count=0;
    let total=0;
    for(const [shape,items] of parts){
        let mesh=treeMeshes.get(shape);const count=items.length/3;
        if(!mesh||mesh.instanceMatrix.count<count){
            if(mesh){treeLayer.remove(mesh);mesh.geometry.dispose();mesh.dispose();if(mesh.userData.ownedMaterial)mesh.material.dispose();}
            mesh=new T.InstancedMesh(geometryLibrary[shape],highMode&&highMats[shape]||materials.object,2**Math.ceil(Math.log2(Math.max(64,count*1.25))));
            if(shape==='palmFan'){mesh.material=materials.object.clone();mesh.material.side=T.DoubleSide;mesh.material.vertexColors=true;mesh.userData.ownedMaterial=true;}
            mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
            // r128 allocates instanceColor on the first write using mesh.count.
            // Match the whole pool, not just the first patch's visible count.
            mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3);
            mesh.instanceColor.setUsage(T.DynamicDrawUsage);
            mesh.receiveShadow=enhanced;mesh.castShadow=enhanced&&shape!=='farCrown'&&shape!=='farFir';
            if(highMode&&highMats[shape]?.alphaTest){mesh.customDepthMaterial=highDepth[shape];if(graphics.ultra)dressPlant(mesh,shape);}
            treeCoverage(mesh);treeMeshes.set(shape,mesh);treeLayer.add(mesh);
        }
        mesh.count=count;total+=count;
        const mat=mesh.instanceMatrix.array,fade=mesh.geometry.attributes.fringe;
        for(let i=0;i<count;i++){
            const part=items[i*3],a=items[i*3+1],k=items[i*3+2];
            const [,x,y,z,w,h,b,color,theta=0]=part,cs=Math.cos(theta),sn=Math.sin(theta),j=i*16;
            mat[j]=cs*w;mat[j+2]=-sn*w;mat[j+5]=h;mat[j+8]=sn*b;mat[j+10]=cs*b;
            mat[j+12]=x;mat[j+13]=y;mat[j+14]=z;mat[j+15]=1;
            fade.setXY(i,a.prior,k);
            mesh.setColorAt(i,part.tint??=linearColor(color));
        }
        fade.needsUpdate=true;
        mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
    sceneStats.trees=n;sceneStats.instances=c.fixed+total;
}

function* buildPatch(cx,cz,group){
    indexProfile(cx,cz);
    const env=environment;
    const half=CONFIG.worldSize/2;
    function localPolygons(items){
        return items.filter(
            item=>visibleBounds(
                item.bounds,
                cx,cz,
                half+8
            )
        );
    }
    function localPoints(items){
        return items.filter(p=>
            Math.abs(p.x-cx)<half&&
            Math.abs(p.z-cz)<half
        );
    }
    const local={
        ultraFar:graphics.ultra&&quality!=='eco',
        water:localPolygons(env.water),
        green:localPolygons(env.green),
        buildings:localPolygons(env.buildings),
        roads:localPolygons(env.roads),
        rivers:localPolygons(env.rivers),
        trees:localPoints(env.trees),
        lamps:localPoints(env.lamps),
        structures:localPolygons(env.structures),markers:localPoints(env.markers),
        benches:localPoints(env.benches),
        routeSegments:visibleRouteSegments(
            cx,cz,
            half+10
        )
    };
    yield;
    yield* gradePavement(local,cx,cz);
    if(enhanced)prepareHabitat(local,cx,cz);
    if(local.ultraFar){
        local.mountain=mountainSite(local.habitat,route.unproject(cx,cz)[0]);
        if(local.mountain)local.habitat.mountain=local.mountain;
    }
    if(highMode)initHigh();
    yield;
    const painter=groundPainter(cx,cz,local);
    const batch=createBatcher();
    if(enhanced)roadView=matchRoads(route,local.roads,cx,cz,half);
    yield;
    const treeCount=yield* (enhanced?createHybridFlora:createVegetation)(
        cx,cz,
        local,
        painter,
        batch
    );
    if(highMode)yield* addHighVerge(cx,cz,local,batch);
    yield;
    const buildings=(enhanced?createHybridBuildings:createBuildings)(
        cx,cz,
        local,
        batch
    );
    if(buildings.mesh){
        if(graphics.ultra)coatBuildings(buildings.mesh);
        if(enhanced)lightFacadePanes(buildings.mesh.material);
        group.add(buildings.mesh);
    }
    const furnitureCount=createFurniture(
        local,
        batch,
        painter
    );
    if(enhanced)yield* landscapeDetails(group,cx,cz,local,batch,painter);
    if(local.ultraFar){
        groundContacts(cx,cz,local,painter);
        if(local.mountain)mountainDetails(cx,cz,local,batch,painter);
        else vergeStones(cx,cz,local,batch,painter);
    }
    yield;
    const ground=yield* createTerrainMesh(
        cx,cz,
        painter,local.mountain
    );
    group.add(ground);
    yield;
    if(world)yield* uploadGround();
    yield;
    if(!enhanced)roadView=matchRoads(route,local.roads,cx,cz,half);
    addRoadDetails(group,local,cx,cz,batch);
    yield;
    const instances=batch.finish(group,cx,cz);
    if(local.mountain)finishMountain(group,local,cx,cz);
    if(graphics.ultra&&grassBlades)group.add(grassBlades);
    if(enhanced){

        group.traverse(o=>{if(o.isMesh&&!o.userData.distant){
            o.receiveShadow=!!o.userData.trail||!o.material.transparent;
            if(o.receiveShadow)softenShadow(o.material);
            o.castShadow=!o.userData.noCast&&!o.userData.flat&&o.material!==materials.glow;
        }});
    }
    // Build the preview incrementally, before this group enters the scene.
    if(enhanced){
        yield;
        local.preview=yield* buildHorizon(group,cx,cz,local.habitat);
        if(local.ultraFar)yield* cityBackdrop(group,cx,cz,local);
        if(world&&local.canopy)yield* warmTrees(local.canopy,Math.max(0,visualDistance-8));
    }
    return {local,info:{
        mountain:!!local.mountain,habitat:local.habitat?.kind||'classic',cover:local.cover?.length||0,kerbs:local.kerbs||0,lights:local.streetLights||0,
        detail:local.detailCounts,backdrop:local.backdrop,trees:treeCount,
        buildings:buildings.count,
        windows:buildings.windows,
        furniture:furnitureCount,
        water:local.water.length,
        roads:local.roads.length,
        instances
    }};
}
// Cooperative preparation: a bounded slice after each motion update. The
// active camera, terrain, shadow map and road matcher keep their own state.
let pendingPatch=null;
function patchState(){return {heightCache,profileBins,roadView,grassBlades,groundCanvas,groundTexture,visualDistance,environment,terrainTiles};}
function usePatch(s){({heightCache,profileBins,roadView,grassBlades,groundCanvas,groundTexture,visualDistance,environment,terrainTiles}=s);}
function cancelPatch(){
    if(!pendingPatch)return;
    const q=pendingPatch;pendingPatch=null;
    q.it.return();freeGroup(q.group);
    if(q.state.groundCanvas)q.state.groundCanvas.width=q.state.groundCanvas.height=1;
}
function preparePatch(m){
    const a=route.at(m),cx=Math.round(a.x/4)*4,cz=Math.round(a.z/4)*4;
    const group=new T.Group(),state={...patchState(),heightCache:new Map(),profileBins:new Map(),roadView:null,grassBlades:null,groundCanvas:null,groundTexture:null,visualDistance:m};
    pendingPatch={m,cx,cz,state,group,it:buildPatch(cx,cz,group),cost:0};
}
function advancePatch(immediate){
    const q=pendingPatch;
    if(q.ready)return;
    const live=patchState(),start=performance.now();usePatch(q.state);
    try{
        do{const step=q.it.next();if(step.done){q.ready=step.value;break;}}
        while(immediate||performance.now()-start<3);
    }finally{q.state=patchState();usePatch(live);q.cost+=performance.now()-start;}
}
function showPatch(reset){
    const {cx,cz,m,group,state,cost,ready:{local,info}}=pendingPatch;
    pendingPatch=null;
    if(reset){clearTrees();builds++;}else patches++;
    // The complete incoming ground is ready before the outgoing one retires.
    scene.add(group);
    disposeWorld(!reset);
    usePatch({...state,visualDistance,environment,terrainTiles});
    world=group;worldCenter={x:cx,z:cz,m};worldDirty=false;
    canopy=local.canopy;canopy.fixed=info.instances;if(treeAnchor)treeAnchor.far=null;
    sceneStats={...info,patches,generationMs:Math.round(cost)};
    if(graphics.ultra)mapShore(local,cx,cz);
    if(enhanced)extendHorizon(group,cx,cz,local.habitat,local.preview);
    verifyShaders=true;
    if(enhanced)syncLight(true);
}
function ensureWorld(p){
    const offset=worldCenter?visualDistance-worldCenter.m:0;
    const reset=worldDirty||!worldCenter||offset< -22||offset>78;
    if(reset){cancelPatch();preparePatch(visualDistance);advancePatch(true);showPatch(true);}
    else{
        if(!pendingPatch&&offset>=20&&route.length-worldCenter.m>45)preparePatch(Math.min(route.length,worldCenter.m+48));
        if(pendingPatch){
            advancePatch(offset>=61);
            if(pendingPatch.ready&&offset>=40)showPatch(false);
        }
    }
    updateTrees(p);
}
