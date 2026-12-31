// Hybrid graphics: three light rigs share the same world and a frozen local shadow map.
const lightRigs=[
    // zenith, horizon, haze, key, skylight, bounce, key strength, fill, elevation, clouds
    [0x287eca,0xe3f2fa,0xc0dbed,0xffedcc,0xd7eaff,0xb9c796,1.32,.93,.96,0xfffefa],
    [0x455f9d,0xffb073,0xeeb693,0xff9851,0xffdac7,0xba8d87,2.1,.69,.27,0xffb795],
    [0x091634,0x59689a,0x42547d,0x96baff,0xabc6ff,0x7d89a8,.51,.41,.58,0x8492b9]
];
const haloPower={value:0};
let shadowAnchor=null,extraClouds=null,fineNoise=null;
function initHybrid(){
    geometryLibrary.foliage=new T.IcosahedronGeometry(1,1);
    geometryLibrary.spruce=new T.ConeGeometry(1,1,8);
    geometryLibrary.glow=geometryLibrary.box;
    materials.glow=new T.MeshLambertMaterial({color:0xffffff});
    scene.add(sun.target);
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    Object.assign(sun.shadow.camera,{left:-52,right:52,bottom:-52,top:52,near:1,far:240});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.00032;sun.shadow.normalBias=.045;
    sky.material.uniforms.hySun={value:new T.Color()};
    sky.material.uniforms.hyMode={value:0};
    sky.material.fragmentShader=sky.material.fragmentShader.replace('uniform vec3 upper;',`uniform vec3 upper;
        uniform vec3 hySun;uniform float hyMode;`).replace('gl_FragColor=vec4(color,1.0);',`
        if(hyMode>.5){
            float altitude=pow(max(d.y,0.),.54);
            color=mix(lower,upper,clamp(altitude*1.29,0.,1.));
            color+=hySun*(pow(glow,12.)*.12+pow(glow,98.)*.47+pow(glow,880.)*1.3+smoothstep(.99965,.99979,glow)*1.6);
            if(hyMode>2.5&&d.y>.035){
                vec2 st=floor(d.xz/(d.y+.04)*230.);
                float star=fract(sin(dot(mod(st,512.),vec2(12.9898,78.233)))*43758.54);
                color+=vec3(.28)*step(.99945,star)*smoothstep(.04,.44,d.y);
            }
        }
        gl_FragColor=vec4(color,1.0);`);
    const cloudMat=new T.MeshBasicMaterial({transparent:true,opacity:.43,depthWrite:false,fog:false});
    extraClouds=new T.InstancedMesh(geometryLibrary.foliage,cloudMat,60);
    extraClouds.instanceMatrix.copy(clouds.instanceMatrix);extraClouds.frustumCulled=false;extraClouds.renderOrder=-8;
    scene.add(extraClouds);
}
function syncLight(reset=false){
    selectSky();
    const span=highMode?42:52,cam=sun.shadow.camera;
    if(cam.right!==span){
        Object.assign(cam,{left:-span,right:span,bottom:-span,top:span});cam.updateProjectionMatrix();
        sun.shadow.bias=highMode?-.00036:-.00032;sun.shadow.normalBias=highMode?.052:.045;
    }
    const active=enhanced&&graphics.shadows;
    const size=quality==='eco'?512:1024;
    if(sun.shadow.mapSize.x!==size){sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapSize.set(size,size);reset=true;}
    if(active!==sun.castShadow){
        renderer.shadowMap.enabled=sun.castShadow=active;
        scene.traverse(o=>{if(o.material)o.material.needsUpdate=true;});reset=true;
    }
    if(reset)shadowAnchor=null;
    const u=sky.material.uniforms;
    clouds.visible=!enhanced;extraClouds.visible=enhanced;
    u.hyMode.value=enhanced?graphics.light+1:0;
    if(!enhanced){
        sun.target.position.set(0,0,0);ambient.groundColor.setHex(0xb0bd97);sun.intensity=1.03;
        applyLighting();return;
    }
    const rig=(highMode?highRigs:lightRigs)[graphics.light];
    for(const [color,index] of [[u.upper.value,0],[u.lower.value,1],[scene.fog.color,2],[sun.color,3],[ambient.color,4],[ambient.groundColor,5],[extraClouds.material.color,9]])color.copy(linearColor(rig[index]));
    sun.intensity=rig[6];ambient.intensity=rig[7];
    const dir=u.sunDirection.value.set(-.68,rig[8],-.61).normalize();
    u.hySun.value.copy(linearColor(graphics.light===2?0xaac7ff:rig[3]));
    const h=sceneStats.habitat;
    scene.fog.color.setHex(rig[1]);
    scene.fog.density=h==='mountain'?.00083:quality==='eco'?.009:h==='city'?.0069:.0059;
    if(highMode)tuneHighLight(rig,dir);
    if(graphics.ultra)ultraLight();
    haloPower.value=[0,.35,.92][graphics.light];
    materials.glow.emissive.copy(linearColor(0xffbb60));materials.glow.emissiveIntensity=[.035,.68,1.65][graphics.light];
    if(!facadeEmission.value)facadeEmission.value=new T.Color();
    facadeEmission.value.copy(materials.glow.emissive).multiplyScalar(materials.glow.emissiveIntensity);
    sun.position.copy(dir).multiplyScalar(118).add(sun.target.position);
}
function updateHybridLight(){
    if(!enhanced)return;
    extraClouds.position.copy(clouds.position);
    const p=camera.position;
    if(!shadowAnchor||Math.abs(shadowAnchor.x-p.x)>8||Math.abs(shadowAnchor.z-p.z)>8){
        shadowAnchor=new T.Vector3().copy(p);
        sun.target.position.set(Math.round(p.x/8)*8,surfaceHeight(p.x,p.z),Math.round(p.z/8)*8);
        sun.position.copy(sky.material.uniforms.sunDirection.value).multiplyScalar(118).add(sun.target.position);
        renderer.shadowMap.needsUpdate=sun.castShadow;
    }
}
// Coarse apron beyond the exact 512 m terrain. Missing tiles are clipped, not invented.
function* buildHorizon(group,cx,cz,habitat,coarse=null){
    if(habitat.relief<26&&habitat.altitude<500)return;
    const xyz=[],rgb=[],idx=[],N=quality==='eco'?24:habitat.mountain?80:48;
    const rings=[256,265,280,300,330,375,430,490,560,645,750,870,1000,1160,1340,1540,1750,1960,2220,2450,2670,2950];
    const point=(i,r)=>{const a=i%N*2/N-1;return [[a,-1],[1,a],[-a,1],[-1,-a]][Math.floor(i/N)].map(x=>x*r);};
    let last=null;
    for(const r of rings){
        yield;
        const row=[];
        for(let i=0;i<4*N;i++){
            const [dx,dz]=point(i,r),x=cx+dx,z=cz+dz;
            const [lat,lon]=route.unproject(x,z),p=terrainPixel(lat,lon);
            const tx=Math.floor(p.x),ty=Math.floor(p.y);
            const near=pixelHeight(tx,ty)!==null&&pixelHeight(tx+1,ty+1)!==null&&pixelHeight(tx,ty+1)!==null&&pixelHeight(tx+1,ty)!==null;
            const far=coarse?.(p.x/8,p.y/8);
            if(!near&&!Number.isFinite(far)){row.push(-1);continue;}
            const h=near?rawHeight(x,z):far,y=h-terrainBase;
            const tone=linearColor(h>3400?0xc2cbd0:h>2100||habitat.alpine?0x766d67:0x507655);
            if(highMode){
                const band=Math.sin(h*.093+x*.016+z*.007)+Math.sin(h*.27+z*.017);
                tone.multiplyScalar(.87+.105*band);
            }
            row.push(xyz.length/3);xyz.push(x,y-(r===256?2.5:0),z);rgb.push(tone.r,tone.g,tone.b);
        }
        if(last)for(let i=0;i<row.length;i++){
            const j=(i+1)%row.length,a=last[i],b=last[j],c=row[i],d=row[j];
            if(Math.min(a,b,c,d)>=0)idx.push(a,b,c,b,d,c);
        }
        last=row;
    }
    if(!idx.length)return null;
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
    if(habitat.mountain)mountainMaterial(mesh.material,habitat.mountain,'ridge');
    mesh.userData.ownedGeometry=mesh.userData.ownedMaterial=true;mesh.userData.distant=true;group.add(mesh);return mesh;
}
// A single optional city silhouette batch. Only loaded footprints and DEM
// samples, with no second terrain surface, windows, mirror pass or shadows.
function* cityBackdrop(group,cx,cz,local){
    if(!local.ultraFar||!terrainAvailable||local.mountain||
       !(local.habitat.dense||local.habitat.kind==='city'||local.buildings.length>=24))return;
    const pos=[],rgb=[],index=[],budget=1900;
    const point=(x,y,z,c)=>{pos.push(x,y,z);rgb.push(c.r,c.g,c.b);return pos.length/3-1;};
    function height(x,z){
        const p=terrainPixel(...route.unproject(x,z)),i=Math.floor(p.x),j=Math.floor(p.y);
        if(pixelHeight(i,j)==null||pixelHeight(i+1,j)==null||pixelHeight(i,j+1)==null||pixelHeight(i+1,j+1)==null)return null;
        return rawHeight(x,z)-terrainBase;
    }
    if(!local.preview){
        let prev=null;
        for(const radius of [256,286,350,460]){
            yield;
            const row=[],n=16,tint=linearColor(0x758467);
            for(let i=0;i<4*n;i++){
                const t=i%n*2/n-1,[u,v]=[[t,-1],[1,t],[-t,1],[-1,-t]][Math.floor(i/n)];
                const x=cx+u*radius,z=cz+v*radius,y=height(x,z);
                row.push(y==null?-1:point(x,y-(prev?.4:2.5),z,tint));
            }
            if(prev)for(let i=0;i<row.length;i++){
                const j=(i+1)%row.length,a=prev[i],b=prev[j],c=row[i],d=row[j];
                if(Math.min(a,b,c,d)>=0)index.push(a,b,c,b,d,c);
            }
            prev=row;
        }
    }
    const dist=b=>Math.max(0,b.minX-cx,cx-b.maxX)**2+Math.max(0,b.minZ-cz,cz-b.maxZ)**2;
    const far=[];let iter=0,blocks=0,trees=0;
    for(const w of environment.buildings){
        if((iter++&127)===0)yield;
        const b=w.bounds,t=w.tags,d=dist(b);
        if(d>440**2||d<135**2||local.drawn?.has(w)||w.rings.length!==1||t.location==='underground'||Number(t.layer)<0||
           /^(shed|garages?|carport|roof|hut|construction)$/.test(t.building)||Math.min(b.maxX-b.minX,b.maxZ-b.minZ)<4)continue;
        const h=clamp(parseFloat(t.height)||parseFloat(t['building:levels'])*3.18||(/^(house|detached|bungalow)$/.test(t.building)?6:10),2.3,280);
        far.push({w,h,rank:d/Math.min(38,h)});
    }
    far.sort((a,b)=>a.rank-b.rank);
    const roof=linearColor(0x8c9393),walls=[0xafa79c,0x939fa1,0xccc6b7,0xb7babe].map(linearColor);
    for(const {w,h} of far){
        if((iter++&7)===0)yield;
        if(blocks>=86||index.length/3>=budget-130)break;
        const b=w.bounds,y=height((b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2);
        if(y==null)continue;
        const r=w.rings[0].slice();if(Math.hypot(r[0].x-r.at(-1).x,r[0].z-r.at(-1).z)<.01)r.pop();
        if(r.length<3||r.length>38)continue;
        const faces=T.ShapeUtils.triangulateShape(r.map(p=>new T.Vector2(p.x,p.z)),[]);
        if(!faces.length)continue;
        const top=y+h,low=y+(parseFloat(w.tags.min_height)||-3);if(low>=top)continue;
        for(let i=0;i<r.length;i++){
            const a=r[i],b=r[(i+1)%r.length],t=walls[(Math.round(Math.abs(a.x*.5+a.z))+i)&3];
            const k=point(a.x,low,a.z,t);point(a.x,top,a.z,t);point(b.x,low,b.z,t);point(b.x,top,b.z,t);
            index.push(k,k+1,k+2,k+1,k+3,k+2);
        }
        const k=pos.length/3;for(const p of r)point(p.x,top,p.z,roof);
        for(const [a,b,c] of faces)index.push(k+a,k+b,k+c);
        blocks++;
    }
    const leaf=linearColor(local.habitat.region?.dry?0x838455:0x50724c);
    for(const p of environment.trees){
        if((iter++&63)===0)yield;
        if(trees>=55||index.length/3+4>budget)break;
        const {x,z}=p,d=(x-cx)**2+(z-cz)**2;
        if(d<255**2||d>410**2)continue;
        const y=height(x,z);if(y==null)continue;
        const h=clamp(parseFloat(p.tags?.height)||8,2,34),r=h*.31;
        const k=point(x,y+h,z,leaf);point(x-r,y+h*.38,z,leaf);point(x,y+h*.38,z+r,leaf);point(x+r,y+h*.38,z,leaf);point(x,y+h*.38,z-r,leaf);
        for(let i=0;i<4;i++)index.push(k,k+1+i,k+1+(i+1)%4);
        trees++;
    }
    if(!index.length)return;
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(index);
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    Object.assign(mesh.userData,{ownedGeometry:true,ownedMaterial:true,noMirror:true,distant:true,nearVertices:0});
    if(!graphics.range)g.setDrawRange(0,0);
    group.add(mesh);local.backdrop={blocks,trees,triangles:index.length/3};
}
let farJob=null;
// Optional z10 DEM only for strong relief; local z13 remains authoritative.
function extendHorizon(group,cx,cz,h,preview){
    if((h.kind!=='mountain'&&!h.mountain)||quality==='eco')return;
    const abort=farJob=new AbortController(),timer=setTimeout(()=>abort.abort(),11000);
    const tile=(x,z)=>{const [a,b]=route.unproject(x,z),p=terrainPixel(a,b,10);return [Math.floor(p.x/256),Math.floor(p.y/256)];};
    const [x0,y0]=tile(cx-3350,cz-3350),[x1,y1]=tile(cx+3350,cz+3350);
    const jobs=[];
    if((x1-x0+1)*(y1-y0+1)>6){clearTimeout(timer);return;}
    for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++)jobs.push(dem(i,j,abort.signal,10));
    Promise.all(jobs).then(rows=>{
        if(abort.signal.aborted||world!==group||closed||!enhanced)return;
        const map=new Map(rows);
        const sample=(x,y)=>map.get('10/'+Math.floor(x/256)+':'+Math.floor(y/256))?.[(y&255)*256+(x&255)];
        const coarse=(x,y)=>{const a=Math.floor(x),b=Math.floor(y);
            return mix(mix(sample(a,b),sample(a+1,b),x-a),mix(sample(a,b+1),sample(a+1,b+1),x-a),y-b);};
        const rowsJob=buildHorizon(group,cx,cz,h,coarse);
        let step;
        do{step=rowsJob.next();}while(!step.done);
        const mesh=step.value;
        if(mesh&&preview){group.remove(preview);preview.geometry.dispose();preview.material.dispose();}
    }).catch(()=>{/* Optional skyline: preserve the valid z13 scene. */}).finally(()=>clearTimeout(timer));
}
