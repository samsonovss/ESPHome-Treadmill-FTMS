// Sport Scenic World V120 · terrain
function terrainPixel(lat,lon,zoom=terrainZoom){
    const size=256*2**zoom;
    const sin=Math.sin(
        clamp(lat,-85,85)*DEG
    );
    return {
        x:(lon+180)/360*size,
        y:(
            .5-
            Math.log((1+sin)/(1-sin))/
            (4*Math.PI)
        )*size
    };
}
function pixelHeight(px,py){
    const x=Math.floor(px/256);
    const y=Math.floor(py/256);
    const tile=terrainTiles.get(x+":"+y);
    if(!tile) return null;
    const ix=px-x*256;
    const iy=py-y*256;
    return tile[iy*256+ix];
}

function rawHeight(x,z){
    if(!terrainAvailable||!route) return 0;
    const gps=route.unproject(x,z);
    const p=terrainPixel(
        gps[0],
        gps[1]
    );
    const x0=Math.floor(p.x);
    const y0=Math.floor(p.y);
    const tx=p.x-x0;
    const ty=p.y-y0;
    const a=pixelHeight(x0,y0);
    const b=pixelHeight(x0+1,y0);
    const c=pixelHeight(x0,y0+1);
    const d=pixelHeight(x0+1,y0+1);
    if(a===null||b===null||c===null||d===null)throw Error("DEM margin");
    return mix(
        mix(a,b??a,tx),
        mix(c??a,d??a,tx),
        ty
    );
}
function gridHeight(ix,iz,datumOnly=false){
    if(!terrainAvailable) return 0;
    const key=ix+":"+iz;
    if(heightCache.has(key)){
        return heightCache.get(key);
    }
    const x=ix*CONFIG.terrainStep;
    const z=iz*CONFIG.terrainStep;
    const r=14;
    const center=rawHeight(x,z);
    const surrounding=
        rawHeight(x-r,z)+
        rawHeight(x+r,z)+
        rawHeight(x,z-r)+
        rawHeight(x,z+r);
    const h0=
        (center*4+surrounding)/8-
        terrainBase;
    if(datumOnly)return h0;
    const h=profileHeight(x,z,h0);
    heightCache.set(key,h);
    return h;
}

// Work on the shared terrain lattice before placing anything. No second
// road mesh, per-frame filtering or changes to the route elevation series.
function* gradePavement(local,cx,cz){
    if(!terrainAvailable||!local.roads.length)return;
    const step=CONFIG.terrainStep,R=CONFIG.worldSize/2/step-4,N=2*R+1;
    const ox=cx/step-R,oz=cz/step-R,mask=new Float32Array(N*N),keep=new Float32Array(N*N);
    const fade=t=>t<=0?1:t>=1?0:1-t*t*(3-2*t);
    const diagonal=step*Math.SQRT2;
    // Union by maximum rather than adding corrections per way. The protected
    // footprint includes all triangle corners supporting a deck or a junction.
    function mark(a,b,r,protectedWay){
        const field=protectedWay?keep:mask,core=r+(protectedWay?diagonal:step),reach=core+12;
        const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x)-reach)/step)-ox),x1=Math.min(N-1,Math.floor((Math.max(a.x,b.x)+reach)/step)-ox);
        const z0=Math.max(0,Math.ceil((Math.min(a.z,b.z)-reach)/step)-oz),z1=Math.min(N-1,Math.floor((Math.max(a.z,b.z)+reach)/step)-oz);
        for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
            const d=pointLineDistanceSquared((i+ox)*step,(j+oz)*step,a,b);
            if(d<reach*reach){const k=j*N+i;field[k]=Math.max(field[k],fade((Math.sqrt(d)-core)/12));}
        }
    }
    const nodes=new Set();let count=0;
    for(const road of local.roads){
        const t=road.tags,p=road.points;
        if(!p||road.rings||!showRoad(t))continue;
        const deck=(t.bridge&&t.bridge!=='no')||Number(t.layer)>0||t.highway==='steps'||
            (t.tunnel&&t.tunnel!=='no')||['wood','metal'].includes(pavement(t));
        const width=roadWidth(t)/2,hard=!looseSurface(t);
        for(let i=0;i<p.length;i++){
            if(++count%64===0)yield;
            const a=p[i];
            if(Math.abs(a.x-cx)<264&&Math.abs(a.z-cz)<264){
                const key=Math.round(a.x*100)+':'+Math.round(a.z*100);
                if(nodes.has(key))mark(a,a,0,true);else nodes.add(key);
            }
            if(i&&(deck||hard))mark(p[i-1],a,width,deck);
        }
    }
    if(!mask.some(Boolean))return;
    for(const river of local.rivers){
        if(!river.points||!visibleStream(river.tags))continue;
        const r=streamWidth(river.tags)/2;
        for(let i=1;i<river.points.length;i++)mark(river.points[i-1],river.points[i],r,true);
        yield;
    }
    // Smooth only short wavelengths. A symmetric separable kernel reproduces
    // any constant grade (including crossfall); limit cut/fill at steep banks.
    // The four-cell halo stays inside the same DEM footprint as the terrain.
    const stride=N+8,row=new Float64Array(stride*N),datum=new Float64Array(stride*stride);
    const w=[12,10,7,4,1],norm=56;
    row.fill(NaN);datum.fill(NaN);
    function sample(i,j){
        const k=(j+4)*stride+i+4;
        if(Number.isNaN(datum[k]))datum[k]=gridHeight(ox+i,oz+j,true);
        return datum[k];
    }
    for(let j=0;j<N;j++){
        yield;
        for(let i=0;i<N;i++){
            const k=j*N+i,weight=mask[k]*(1-keep[k]);if(!weight)continue;
            const x=ox+i,z=oz+j;
            if(local.water.some(p=>insidePolygon(x*step,z*step,p)))continue;
            const h=sample(i,j);let sum=0;
            for(let d=-4;d<=4;d++){
                const q=(j+d+4)*N+i;
                if(Number.isNaN(row[q])){
                    let a=w[0]*sample(i,j+d);
                    for(let n=1;n<=4;n++)a+=w[n]*(sample(i-n,j+d)+sample(i+n,j+d));
                    row[q]=a/norm;
                }
                sum+=w[Math.abs(d)]*row[q];
            }
            const rim=fade(1-Math.min(i,j,N-1-i,N-1-j)/8);
            const blend=weight*rim,delta=clamp(sum/norm-h,-.32,.32);
            // Every committed site is already in datum. Later taps can only
            // read the original height, never the filtered result.
            heightCache.set(x+':'+z,profileHeight(x*step,z*step,h+blend*delta,blend));
        }
    }
    // Reuse the halo in the terrain mesh instead of sampling the DEM twice.
    for(let j=0;j<stride;j++){
        yield;
        for(let i=0;i<stride;i++){
            const h=datum[j*stride+i];if(Number.isNaN(h))continue;
            const x=ox+i-4,z=oz+j-4,key=x+':'+z;
            if(!heightCache.has(key))heightCache.set(key,profileHeight(x*step,z*step,h));
        }
    }
}

// Triangle interpolation matches the terrain mesh topology.

function surfaceHeight(x,z){
    if(!terrainAvailable) return 0;
    const step=CONFIG.terrainStep;
    const gx=x/step;
    const gz=z/step;
    const ix=Math.floor(gx);
    const iz=Math.floor(gz);
    const fx=gx-ix;
    const fz=gz-iz;
    const a=gridHeight(ix,iz);
    const b=gridHeight(ix+1,iz);
    const c=gridHeight(ix,iz+1);
    const d=gridHeight(ix+1,iz+1);
    if(fx+fz<=1){
        return a+(b-a)*fx+(c-a)*fz;
    }
    return d+
        (c-d)*(1-fx)+
        (b-d)*(1-fz);
}
function* createTerrainMesh(cx,cz,painter,mountain){
    const size=CONFIG.worldSize;
    const step=CONFIG.terrainStep;
    const cells=Math.round(size/step);
    const n=cells+1;
    const positions=[];
    const uv=[];
    const indices=[];
    const x0=cx-size/2;
    const z0=cz-size/2;
    for(let j=0;j<=cells;j++){
        yield;
        for(let i=0;i<=cells;i++){
            const x=x0+i*step;
            const z=z0+j*step;
            const y=gridHeight(
                Math.round(x/step),
                Math.round(z/step)
            );
            positions.push(x,y,z);
            uv.push(
                i/cells,
                1-j/cells
            );
        }
    }
    for(let j=0;j<cells;j++){
        for(let i=0;i<cells;i++){
            const a=j*n+i;
            const b=a+1;
            const c=a+n;
            const d=c+1;
            indices.push(
                a,c,b,
                b,c,d
            );
        }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(
            positions,
            3
        )
    );
    geometry.setAttribute(
        "uv",
        new T.Float32BufferAttribute(
            uv,
            2
        )
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const canvas=painter.canvas;
    const staged=world&&renderer.initTexture&&renderer.copyTextureToTexture;
    const texture=staged?new T.DataTexture(null,canvas.width,canvas.height,T.RGBAFormat):new T.CanvasTexture(canvas);
    texture.flipY=true;
    texture.encoding=T.sRGBEncoding;
    texture.wrapS=T.ClampToEdgeWrapping;
    texture.wrapT=T.ClampToEdgeWrapping;
    // Both terrain atlases are powers of two. Use the complete mip chain.
    filterMap(texture);
    const material=new T.MeshLambertMaterial({
        map:texture
    });
    if(highMode){highSurface(material,false);if(graphics.ultra)coatSurface(material,false);}
    else if(enhanced)finishSurface(material);
    if(mountain)mountainMaterial(material,mountain,'land');
    const mesh=new T.Mesh(
        geometry,
        material
    );
    mesh.userData.flat=true;
    mesh.userData.ownedGeometry=true;
    mesh.userData.ownedMaterial=true;
    mesh.userData.ownedTexture=true;
    groundTexture=texture;
    groundCanvas=painter.canvas;
    return mesh;
}

// Bend DEM vertices towards the selected smoothed profile in a narrow corridor.
// Never feed a height or grade back into RoutesLib or the treadmill.
function indexProfile(cx,cz){
    profileBins.clear();
    const {km,ele}=profile;
    if(!hasProfile)return;
    let last=null;
    for(let i=1;i<km.length;i++){
        const a=route.at(km[i-1]*1000), b=route.at(km[i]*1000);
        if(Math.min(a.x,b.x)>cx+330||Math.max(a.x,b.x)<cx-330||Math.min(a.z,b.z)>cz+330||Math.max(a.z,b.z)<cz-330)continue;
        const steps=Math.max(1,Math.ceil((km[i]-km[i-1])*1000/4));
        for(let j=0;j<=steps;j++){
            const t=j/steps,m=mix(km[i-1],km[i],t)*1000,p=route.at(m);
            if(Math.abs(p.x-cx)>312||Math.abs(p.z-cz)>312)continue;
            const key=Math.floor(p.x/24)+':'+Math.floor(p.z/24);
            if(!profileBins.has(key))profileBins.set(key,[]);
            if(last&&m===last.m)continue;
            p.m=m;p.h=mix(ele[i-1],ele[i],t)-terrainBase;
            if(last&&m>last.m&&m-last.m<4.001){last.next=p;p.prev=last;}
            profileBins.get(key).push(p);last=p;
        }
    }
}
function profileHeight(x,z,h,blend=0){
    if(!profileBins.size)return h;
    const ix=Math.floor(x/24),iz=Math.floor(z/24);
    let best=24*24,ref=null;
    for(let i=ix-1;i<=ix+1;i++)for(let j=iz-1;j<=iz+1;j++){
        const bin=profileBins.get(i+':'+j);if(!bin)continue;
        for(const p of bin){const d=(p.x-x)**2+(p.z-z)**2;if(d<best){best=d;ref=p;}}
    }
    if(!ref)return h;
    const distance=Math.sqrt(best);
    let target=ref.h;
    // The route series is already smoothed. On paved ground interpolate
    // along the adjacent samples instead of snapping to 4 m height steps.
    if(blend){
        for(const p of [ref.prev,ref.next]){
            if(!p)continue;
            const dx=p.x-ref.x,dz=p.z-ref.z,q=dx*dx+dz*dz;
            if(q<1e-6)continue;
            const f=clamp(((x-ref.x)*dx+(z-ref.z)*dz)/q,0,1);
            const d=(x-ref.x-f*dx)**2+(z-ref.z-f*dz)**2;
            if(d<best){best=d;target=ref.h+blend*clamp((p.h-ref.h)*f,-.32,.32);}
        }
    }
    // Reconcile datum offsets without producing vertical walls alongside a track.
    const t=clamp((distance-4)/20,0,1);
    return h+clamp(target-h,-6,6)*(1-t*t*(3-2*t));
}

// The ground canvas is CPU-backed. Upload a few rows per preparation slice,
// generating the full mip chain once, only after the final strip is present.
function* uploadGround(){
    const map=groundTexture;
    if(!map.isDataTexture){renderer.initTexture?.(map);return;}
    const {width,height}=groundCanvas,ctx=groundCanvas.getContext('2d');
    map.generateMipmaps=false;
    renderer.initTexture(map);
    const offset=new T.Vector2(),strip=new T.DataTexture();
    for(let y=0;y<height;y+=128){
        yield;
        const h=Math.min(128,height-y);
        const pixels=ctx.getImageData(0,y,width,h);
        strip.image={width,height:h,data:new Uint8Array(pixels.data.buffer)};
        map.generateMipmaps=y+h===height;
        renderer.copyTextureToTexture(offset.set(0,height-y-h),strip,map);
    }
}
