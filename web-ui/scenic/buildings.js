// Sport Scenic World V120 · buildings
function createBuildings(cx,cz,local,batch){
    const positions=[];
    const colors=[];
    const eco=quality==="eco";
    const palette=[
        0xe7d4b2,
        0xe7c6b2,
        0xe9dfc9,
        0xc8d4d7,
        0xdad6c2,
        0xd4dfc7,
        0xe2b69b
    ];
    const colorCache=new Map();
    function color(hex){
        if(!colorCache.has(hex)){
            colorCache.set(hex,linearColor(hex));
        }
        return colorCache.get(hex);
    }
    function triangle(a,b,c,hex){
        const col=color(hex);
        positions.push(
            a.x,a.y,a.z,
            b.x,b.y,b.z,
            c.x,c.y,c.z
        );
        for(let i=0;i<3;i++){
            colors.push(col.r,col.g,col.b);
        }
    }
    function quad(a,b,c,d,hex){
        triangle(a,b,c,hex);
        triangle(a,c,d,hex);
    }
    function centerDistance(poly){
        const b=poly.bounds;
        const x=(b.minX+b.maxX)/2;
        const z=(b.minZ+b.maxZ)/2;
        return (x-cx)**2+(z-cz)**2;
    }
    const candidates=local.buildings
        .slice()
        .sort((a,b)=>centerDistance(a)-centerDistance(b))
        .slice(0,eco?90:CONFIG.maxBuildings);
    let buildingCount=0;
    let windowCount=0;
    for(const building of candidates){
        const tags=building.tags;
        const rings=building.rings.map(r=>{
            const next=r.slice();
            if(next.length>2){
                const a=next[0];
                const b=next[next.length-1];
                if(
                    Math.hypot(
                        a.x-b.x,
                        a.z-b.z
                    )<.01
                ) next.pop();
            }
            return next;
        }).filter(r=>r.length>=3);
        if(!rings.length) continue;
        const outer=rings[0];
        if(outer.length>350) continue;
        const b=building.bounds;
        if(b.maxX>cx+325||b.minX<cx-325||b.maxZ>cz+325||b.minZ<cz-325)continue;
        const idSeed=String(building.id)
            .split("")
            .reduce(
                (v,ch)=>(v*31+ch.charCodeAt(0))|0,
                37
            );
        const random=rndFactory(idSeed);
        const specified=parseFloat(tags.height);
        const floors=parseFloat(tags["building:levels"]);
        const buildingHeight=
            Number.isFinite(specified)
                ?clamp(specified,2.5,100)
                :Number.isFinite(floors)
                    ?clamp(floors*3.1,2.8,100)
                    :["house","detached","garage"].includes(
                        tags.building
                    )
                        ?4.5
                        :7+random()*6;
        let base=0;
        let minHeight=Infinity;
        for(const p of outer){
            const h=surfaceHeight(p.x,p.z);
            base+=h;
            minHeight=Math.min(minHeight,h);
        }
        base/=outer.length;
        const top=base+buildingHeight;
        const wall=palette[
            Math.floor(random()*palette.length)
        ];
        const roof=buildingHeight<9
            ?0xaa6049
            :0x7e8d99;
        const near=centerDistance(building)<105**2;
        // Reject obvious track/building conflicts in the
        // demonstration freehand route.
        const middleX=(b.minX+b.maxX)/2;
        const middleZ=(b.minZ+b.maxZ)/2;
        if(
            routeDistanceSquared(
                middleX,middleZ,
                local.routeSegments
            )<4
        ) continue;
        for(const ring of rings){
            for(let i=0;i<ring.length;i++){
                const a=ring[i];
                const b=ring[(i+1)%ring.length];
                const dx=b.x-a.x;
                const dz=b.z-a.z;
                const len=Math.hypot(dx,dz);
                if(len<.1) continue;
                const bottom=minHeight-.35;
                quad(
                    {x:a.x,y:bottom,z:a.z},
                    {x:b.x,y:bottom,z:b.z},
                    {x:b.x,y:top,z:b.z},
                    {x:a.x,y:top,z:a.z},
                    wall
                );
                // Batched facade windows near the runner.
                if(
                    near&&
                    len>3&&
                    len<130&&
                    windowCount<(eco?300:1050)
                ){
                    const columns=Math.min(
                        14,
                        Math.floor(len/3.5)
                    );
                    const rows=Math.min(
                        eco?3:7,
                        Math.floor(buildingHeight/3.2)
                    );
                    const nx=-dz/len;
                    const nz=dx/len;
                    const angle=Math.atan2(-dz,dx);
                    for(let r=0;r<rows;r++){
                        for(let col=0;col<columns;col++){
                            const t=(col+.5)/columns;
                            const wx=mix(a.x,b.x,t);
                            const wz=mix(a.z,b.z,t);
                            const wy=base+1.9+r*3.1;
                            if(wy+.65>top) continue;
                            // Thin window boxes intersect both
                            // sides of the facade plane.
                            batch.add(
                                "box",
                                wx+nx*.025,
                                wy,
                                wz+nz*.025,
                                1.38,
                                1.37,
                                .14,
                                random()>.22
                                    ?0x64849a
                                    :0x98bdc9,
                                angle
                            );
                            windowCount++;
                            if(windowCount>=
                                (eco?300:1050)
                            ) break;
                        }
                    }
                }
            }
        }
        const outer2=outer.map(
            p=>new T.Vector2(p.x,p.z)
        );
        const holes=rings.slice(1).map(
            ring=>ring.map(
                p=>new T.Vector2(p.x,p.z)
            )
        );
        try{
            const faces=T.ShapeUtils.triangulateShape(
                outer2,
                holes
            );
            const all=outer2.concat(...holes);
            for(const face of faces){
                const a=all[face[0]];
                const b=all[face[1]];
                const c=all[face[2]];
                triangle(
                    {x:a.x,y:top,z:a.y},
                    {x:c.x,y:top,z:c.y},
                    {x:b.x,y:top,z:b.y},
                    roof
                );
            }
        }catch{
            // A malformed geographic polygon must not stop
            // the entire training session.
        }
        buildingCount++;
    }
    if(!positions.length){
        return {
            mesh:null,
            count:0,
            windows:0
        };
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
        "color",
        new T.Float32BufferAttribute(
            colors,
            3
        )
    );
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(
        geometry,
        materials.building
    );
    mesh.userData.ownedGeometry=true;
    return {
        mesh,
        count:buildingCount,
        windows:windowCount
    };
}
