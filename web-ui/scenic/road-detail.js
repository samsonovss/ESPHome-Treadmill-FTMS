// A single strip atlas for all nearby OSM ways. Each column spans the road
// across, repeats every six metres along it, and includes its own edge treatment.
function roadStyle(t){
    const w=roadWidth(t),kind=pavement(t),hard=['paved','asphalt','concrete'].includes(kind);
    const divided=hard&&isWalking(t)&&t.segregated==='yes'&&w>=2.6;
    const street=hard&&!isWalking(t)&&t.lane_markings!=='no'&&t.markings!=='no'&&
        /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$/.test(t.highway);
    const lanes=street&&w>=5.4?clamp((/^[1-8]$/.test(t.lanes)?Number(t.lanes):0)||
        (w>=6.5&&t.oneway!=='yes'&&t.highway!=='residential'?2:1),1,8):1;
    const edge=street&&w>=6.5&&/^(motorway|trunk|primary|secondary)$/.test(t.highway);
    return {kind,w,divided,lanes,edge,loose:looseSurface(t),color:paving(t),
        key:[kind,Math.round(w*10),divided,lanes,edge].join(':')};
}
// Retain only CPU pixels, not previous worlds or WebGL resources. Bounded
// to 16 strips (8 MiB max); generated once per style and quality, not per frame.
const roadPixels=new Map();
function roadAtlas(eco){
    const tier=typeof textureLevel==='number'?textureLevel:0;
    const cols=16,W=tier===2&&renderer.capabilities.maxTextureSize>=4096?256:eco&&!tier?64:128,H=tier?512:eco?128:256,slots=new Map();
    const canvas=workerMode?new OffscreenCanvas(W*cols,H):document.createElement('canvas');
    canvas.width=W*cols;canvas.height=H;
    const ctx=canvas.getContext('2d',{alpha:false});
    function slot(style){
        if(slots.has(style.key))return slots.get(style.key);
        if(slots.size===cols)return null; // retain the base footprint, never substitute another material
        const i=slots.size;slots.set(style.key,i);
        const id=W+'x'+H+':'+style.key,hit=roadPixels.get(id);
        if(hit){ctx.putImageData(hit,i*W,0);return i;}
        const {kind,w,divided,edge,lanes,loose,color}=style;
        const rgb=[1,3,5].map(j=>parseInt(color.slice(j,j+2),16));
        const random=rndFactory(9931+kind.charCodeAt(0)*17+kind.length),pixels=ctx.createImageData(W,H),data=pixels.data;
        const grain={asphalt:30,paved:23,concrete:15,tiles:14,stone:26,wood:12,metal:8,gravel:59,fine:40,dirt:29,sand:18,grass:36}[kind];
        const curb=loose?0:Math.min(w*.06,.135);
        const rock=kind==='gravel'||kind==='fine',rugged=kind==='stone',blocks=rugged||kind==='tiles';
        const hash=(a,b)=>{let v=Math.imul(a+173,1597334677)^Math.imul(b,3812015801);v=Math.imul(v^(v>>>16),2246822519);return ((v^(v>>>13))>>>0)/4294967296-.5;};
        for(let y=0;y<H;y++){
            const z=y*6/H,shift=Math.sin(z*Math.PI/3)*.035+Math.sin(z*Math.PI)*.014;
            for(let x=0;x<W;x++){
                const u=clamp((x-3)/(W-7),0,1),across=u*w,d=Math.min(u,1-u)*w,k=(y*W+x)*4;
                const noise=random()-.5;let light=noise*grain+Math.sin(u*29+shift*16)*2.3+Math.sin(u*11+z*Math.PI/3)*2.6;
                let r=rgb[0],g=rgb[1],b=rgb[2];
                if(blocks){
                    const rows=rugged?38:22,row=Math.floor(z/6*rows),a=across/(rugged ? .205 : .39)+(row%2)*.5;
                    light+=hash(Math.floor(a),row)*(rugged?38:24);
                    if(a%1<.06||(z/6*rows)%1<.07)light-=29;
                    else if(a%1<.12||(z/6*rows)%1<.14)light+=10;
                }else if(kind==='wood'){
                    light+=hash(1,Math.floor(z*6))*36+Math.sin(z*180+Math.sin(u*6))*5;
                    if(z*6%1<.085)light-=50;
                }else if(kind==='concrete'){
                    if(z%3<.023||Math.abs(across-w/2)<.01&&w>4)light-=30;
                }else if(rock){
                    light+=hash(Math.floor(across*19),Math.floor(z*19))*23;
                    if(random()<.055)light+=random()>.5?37:-39;
                }else if(kind==='dirt'||kind==='sand'){
                    light+=Math.sin(u*39+shift*22)*5+hash(x>>2,y>>3)*5;
                    if(random()<.017)light-=32;
                }else if(kind==='asphalt'||kind==='paved'){
                    const wheel=Math.abs((u*lanes)%1-.5);
                    light-=Math.max(0,1-Math.abs(wheel-.25+shift*.2)*9)*5;
                    if(random()<.032)light+=random()*27;
                }
                if(divided&&u<.395){r+=17;g-=17;b-=24;light*=.8;}
                if(loose){
                    light-=Math.max(0,1-d/.32)*27;
                    if(d<.13+noise*.17+shift){r=138;g=125;b=81;light+=noise*27;}
                }else if(d<curb){
                    r=171;g=166;b=150;
                    light=light*.5+hash(Math.floor(z*1.5),0)*13;
                    if(z*1.5%1<.037)light-=48;
                    if(d<.024)light-=39;else if(d<.052)light+=24;
                }else if(d<curb+.055)light-=23;
                else{
                    light-=Math.max(0,1-(d-curb)/.25)*12;
                    // Area coverage for sub-texel paint, before building mip levels.
                    const lane=u*lanes,idx=Math.round(lane),px=w/(W-7);
                    const stripe=divided ? .046-Math.abs(u-.395)*w:-w;
                    const dash=idx>0&&idx<lanes&&z<2.6 ? .065-Math.abs(lane-idx)*w/lanes:-w;
                    const mark=Math.max(stripe,dash,edge ? .062-Math.abs(d-.33):-w);
                    if(mark>-.5*px){
                        const opacity=(.82+noise*.23)*Math.min(1,.5+mark/px);
                        r=mix(r,236,opacity);g=mix(g,231,opacity);b=mix(b,207,opacity);light*=.45;
                    }
                }
                data[k]=r+light;data[k+1]=g+light;data[k+2]=b+light;data[k+3]=255;
            }
        }
        if(roadPixels.size>=16)roadPixels.delete(roadPixels.keys().next().value);
        roadPixels.set(id,pixels);
        ctx.putImageData(pixels,i*W,0);
        return i;
    }
    function texture(){
        const tex=new T.CanvasTexture(canvas);tex.encoding=T.sRGBEncoding;tex.wrapT=T.RepeatWrapping;
        filterMap(tex);
        return tex;
    }
    return {slot,texture,u:(i,v)=>(i+(3.5+v*(W-7))/W)/cols};
}

// Clip road quads on x, z and x+z grid lines: the resulting triangles follow
// exactly the same two height planes as surfaceHeight, including steep crests.
function roadBatch(mountain=false){
    const edges=[];let feather=false;
    const finishes=[];let style=null;
    const xyz=[],uv=[],indices=[],step=CONFIG.terrainStep;
    function cut(points,ax,az,k){
        const lo=[],hi=[];let a=points[points.length-1],da=a.x*ax+a.z*az-k;
        for(const b of points){
            const db=b.x*ax+b.z*az-k;
            if(da*db<0){const t=da/(da-db),p={x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),u:mix(a.u,b.u,t),v:mix(a.v,b.v,t)};lo.push(p);hi.push(p);}
            if(db<=0)lo.push(b);if(db>=0)hi.push(b);a=b;da=db;
        }
        return [lo,hi];
    }
    function emit(poly){
        if(poly.length<3)return;
        const first=xyz.length/3;
        for(const p of poly){xyz.push(p.x,surfaceHeight(p.x,p.z),p.z);uv.push(p.u,p.v);
            if(mountain&&style){
                const dist=p.v*6;
                edges.push(style.loose?style.w:0,dist+style.from,style.to-dist);
                feather=feather||style.loose;
            }
            if(highMode&&style)finishes.push(style.kind==='asphalt'?1:style.kind==='paved'?.5:0,style.lanes);}
        for(let j=2;j<poly.length;j++)indices.push(first,first+j-1,first+j);
    }
    function split(poly,axis){
        if(poly.length<3)return;
        if(axis===3){emit(poly);return;}
        const ax=axis===1?0:1,az=axis===0?0:1;
        let min=Infinity,max=-Infinity;
        for(const p of poly){const v=p.x*ax+p.z*az;min=Math.min(v,min);max=Math.max(v,max);}
        for(let k=(Math.floor(min/step)+1)*step;k<max-1e-6&&poly.length>=3;k+=step){
            const [a,b]=cut(poly,ax,az,k);split(a,axis+1);poly=b;
        }
        split(poly,axis+1);
    }
    function finish(group,map,guide){
        if(!indices.length){map?.dispose();return;}
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
        g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
        const shaded=enhanced&&!guide;
        if(shaded)g.computeVertexNormals();
        const Surface=shaded?T.MeshLambertMaterial:T.MeshBasicMaterial;
        const mat=new Surface({map,side:T.DoubleSide,depthWrite:false,polygonOffset:true,
            polygonOffsetFactor:guide?-2:-1,polygonOffsetUnits:guide?-3:-1,
            transparent:guide,opacity:guide ? .65 : 1,color:linearColor(guide?0x65d4d7:0xffffff)});
        if(shaded&&highMode){g.setAttribute('finishType',new T.Float32BufferAttribute(finishes,2));highSurface(mat,true);if(graphics.ultra)coatSurface(mat,true);}
        else if(shaded)finishSurface(mat);
        if(feather){g.setAttribute('pathEdge',new T.Float32BufferAttribute(edges,3));weatherTrail(mat);}
        const mesh=new T.Mesh(g,mat);mesh.userData.trail=feather;mesh.userData.flat=true;mesh.renderOrder=guide?3:2;
        mesh.userData.ownedGeometry=mesh.userData.ownedMaterial=true;mesh.userData.ownedTexture=!!map;group.add(mesh);
    }
    return {quad:(poly,finish)=>{style=finish;split(poly,0);},finish,full:()=>xyz.length/3>(quality==='eco'?14000:29000)};
}
// Render-only fillets. Shared OSM nodes are junctions, not control points.
// Keep original chainage for UVs; the road matcher and GPS never see this copy.
function roadCurves(roads,cx,cz){
    const curves=new Map(),seen=new Set(),locked=new Set();
    const key=p=>Math.round(p.x*100)+':'+Math.round(p.z*100);
    for(const road of roads){
        if(!visibleBounds(road.bounds,cx,cz,186))continue;
        for(const p of road.points||road.rings?.[0]||[]){
            if(Math.abs(p.x-cx)>174||Math.abs(p.z-cz)>174)continue;
            const k=key(p);if(seen.has(k)||road.rings)locked.add(k);seen.add(k);
        }
    }
    for(const road of roads){
        const t=road.tags,r=road.points;
        if(!r||r.length<3||road.rings||!showRoad(t)||!visibleBounds(road.bounds,cx,cz,172)||
            t.highway==='steps'||t.bridge&&t.bridge!=='no'||looseSurface(t)||['wood','metal'].includes(pavement(t)))continue;
        const w=roadWidth(t),out=[];let chain=0;
        for(let i=0;i<r.length;i++){
            const a=r[i-1],b=r[i],c=r[i+1],A=a?Math.hypot(b.x-a.x,b.z-a.z):0;
            chain+=A;
            if(c&&A>1.3&&(b.x-cx)**2+(b.z-cz)**2<170**2&&!locked.has(key(b))){
                const B=Math.hypot(c.x-b.x,c.z-b.z);
                if(B>1.3){
                    const u=(b.x-a.x)/A,v=(b.z-a.z)/A,x=(c.x-b.x)/B,z=(c.z-b.z)/B;
                    const dot=clamp(u*x+v*z,-1,1);
                    if(dot<.9986&&dot>.68){
                        const sin=Math.sqrt((1-dot)*.5),cos2=(1+dot)*.5;
                        // Maximum displacement at the quadratic midpoint = trim*sin/2.
                        const trim=Math.min(5.5,.4*A,.4*B,Math.min(.5,.14*w)/sin);
                        if(trim*sin>.055&&trim*cos2>(w*.5+1.9)*sin){
                            const n=dot>.967?2:dot>.85?3:4;
                            for(let j=0;j<=n;j++){
                                const f=j/n,l=trim*(1-f)**2,h=trim*f*f;
                                out.push({x:b.x-u*l+x*h,z:b.z-v*l+z*h,station:chain+(2*f-1)*trim});
                            }
                            continue;
                        }
                    }
                }
            }
            out.push({x:b.x,z:b.z,station:chain});
        }
        if(out.length!==r.length)curves.set(road,out);
    }
    return curves;
}
function addRoadDetails(group,local,cx,cz,batch){
    const eco=quality==='eco',range=eco?89:119,atlas=roadAtlas(eco),base=roadBatch(local.mountain),guide=roadBatch();
    const pieces=[];
    function tangent(a,b){const x=b.x-a.x,z=b.z-a.z,n=Math.hypot(x,z)||1;return {x:x/n,z:z/n};}
    function join(a,b){const k=1/Math.max(.66,1+a.x*b.x+a.z*b.z);return {x:-(a.z+b.z)*k,z:(a.x+b.x)*k};}
    for(const road of local.roads){
        if(road.rings||!showRoad(road.tags)||!visibleBounds(road.bounds,cx,cz,range+32))continue;
        const style=roadStyle(road.tags),pts=local.curves?.get(road)||road.points,half=style.w/2;
        let metres=0;
        for(let i=1;i<pts.length;i++){
            const a=pts[i-1],b=pts[i],len=Math.hypot(b.x-a.x,b.z-a.z),start=metres;metres=b.station??(metres+len);
            if(len<.01)continue;
            const d=tangent(a,b),along=(cx-a.x)*d.x+(cz-a.z)*d.z;
            const lo=clamp(along-range-half,0,len),hi=clamp(along+range+half,0,len);
            const dist=pointLineDistanceSquared(cx,cz,a,b);
            if(dist>(range+half)**2||hi-lo<.01)continue;
            const left=join(!lo&&i>1?tangent(pts[i-2],a):d,d);
            const right=join(d,hi===len&&i+1<pts.length?tangent(b,pts[i+1]):d);
            let finish=style;
            if(local.mountain){
                const offset=(start+lo)%6;
                finish={...style,from:i===1?lo-offset:10000,to:i===pts.length-1?len-lo+offset:10000};
            }
            pieces.push({a,d,left,right,start,lo,hi,dist,style:finish,road,uvStep:b.station==null?1:(metres-start)/len});
        }
    }
    // Reserve the texture and triangle budget for the nearest roads first.
    pieces.sort((a,b)=>a.dist-b.dist);
    const visible=[];let estimate=0;
    for(const p of pieces){
        const cost=(p.hi-p.lo)*(1+p.style.w/4);
        if(estimate+cost>(eco?3900:8200))continue;
        const slot=atlas.slot(p.style);if(slot==null)continue;
        estimate+=cost;p.slot=slot;visible.push(p);
    }
    // Draw the through-road over the ends of small side streets, not vice versa.
    visible.sort((a,b)=>a.style.w-b.style.w);
    for(const p of visible){
        const {a,d,left,right,start,lo,hi,style,slot}=p;
        const vert=(t,n,u)=>({x:a.x+d.x*t+n.x*(u-.5)*style.w,z:a.z+d.z*t+n.z*(u-.5)*style.w,
            u:atlas.u(slot,u),v:((start+lo*p.uvStep)%6+(t-lo)*p.uvStep)/6});
        base.quad([vert(lo,left,0),vert(hi,right,0),vert(hi,right,1),vert(lo,left,1)],style);
        if(base.full())break;
    }
    base.finish(group,atlas.texture(),false);
    if(enhanced)addStreetLayer(group,visible,local,batch,cx,cz);
    // One understated, broken 8 cm guide, fixed to absolute chainage. No
    // second stripe in the ground bitmap, no painted road when OSM is absent.
    const interval=3.6,dash=2.2;
    function pair(s){
        const p=roadPoint(s),a=roadPoint(s-.4),b=roadPoint(s+.4),dx=b.x-a.x,dz=b.z-a.z;
        const k=.04/(Math.hypot(dx,dz)||1);
        return [-k,k].map(f=>({x:p.x-f*dz,z:p.z+f*dx,u:0,v:0}));
    }
    let last=-1;
    for(const seg of local.routeSegments){
        const dx=seg.b.x-seg.a.x,dz=seg.b.z-seg.a.z,l=Math.hypot(dx,dz);
        if(!l)continue;
        const along=((cx-seg.a.x)*dx+(cz-seg.a.z)*dz)/l;
        const lo=seg.start+Math.max(0,(along-180)/l)*seg.length;
        const hi=seg.start+Math.min(1,(along+180)/l)*seg.length;
        for(let j=Math.max(last+1,Math.floor(lo/interval));j*interval<=hi;j++){
            last=j;const s=j*interval,p=route.at(s);
            if(Math.hypot(p.x-cx,p.z-cz)>166)continue;
            const [a,b]=pair(s),[c,d]=pair(Math.min(route.length,s+dash));
            guide.quad([a,c,d,b]);if(guide.full())break;
        }
        if(guide.full())break;
    }
    guide.finish(group,null,true);
}
