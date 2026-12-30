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
function gridHeight(ix,iz){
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
    const h=profileHeight(x,z,h0);
    heightCache.set(key,h);
    return h;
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
    for(let i=1;i<km.length;i++){
        const a=route.at(km[i-1]*1000), b=route.at(km[i]*1000);
        if(Math.min(a.x,b.x)>cx+330||Math.max(a.x,b.x)<cx-330||Math.min(a.z,b.z)>cz+330||Math.max(a.z,b.z)<cz-330)continue;
        const steps=Math.max(1,Math.ceil((km[i]-km[i-1])*1000/4));
        for(let j=0;j<=steps;j++){
            const t=j/steps,p=route.at(mix(km[i-1],km[i],t)*1000);
            if(Math.abs(p.x-cx)>312||Math.abs(p.z-cz)>312)continue;
            const key=Math.floor(p.x/24)+':'+Math.floor(p.z/24);
            if(!profileBins.has(key))profileBins.set(key,[]);
            profileBins.get(key).push({...p,h:mix(ele[i-1],ele[i],t)-terrainBase});
        }
    }
}
function profileHeight(x,z,h){
    if(!profileBins.size)return h;
    const ix=Math.floor(x/24),iz=Math.floor(z/24);
    let best=24*24,ref=h;
    for(let i=ix-1;i<=ix+1;i++)for(let j=iz-1;j<=iz+1;j++){
        const bin=profileBins.get(i+':'+j);if(!bin)continue;
        for(const p of bin){const d=(p.x-x)**2+(p.z-z)**2;if(d<best){best=d;ref=p.h;}}
    }
    // Reconcile datum offsets without producing vertical walls alongside a track.
    const t=clamp((Math.sqrt(best)-4)/20,0,1);
    return h+clamp(ref-h,-6,6)*(1-t*t*(3-2*t));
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
