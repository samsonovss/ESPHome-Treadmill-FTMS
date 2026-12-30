// Sport Scenic World V120 · vegetation
function* createVegetation(
    cx,cz,local,painter,batch
){
    const eco=quality==="eco";
    const limit=eco?185:CONFIG.maxTrees;
    const maxRadius=eco?150:215;
    const treeLocations=[];
    const occupied=new Set();
    const roadAt=makeRoadIndex(local.roads);
    const colors=[
        0x4d9146,
        0x69a747,
        0x7eaf46,
        0x579a45,
        0x75b14a,
        0x458445
    ];
    function inWater(x,z){
        return local.water.some(
            p=>insidePolygon(x,z,p)
        );
    }
    function inBuilding(x,z){
        return local.buildings.some(
            p=>insidePolygon(x,z,p)
        );
    }
    function allowed(x,z){
        if(
            routeDistanceSquared(
                x,z,
                local.routeSegments
            )<9
        ) return false;
        if(roadAt(x,z)) return false;
        if(inWater(x,z)) return false;
        if(inBuilding(x,z)) return false;
        return true;
    }
    function candidate(x,z,real=false){
        if(
            Math.abs(x-cx)>maxRadius||
            Math.abs(z-cz)>maxRadius
        ) return;
        const key=
            Math.round(x/3)+":"+
            Math.round(z/3);
        if(occupied.has(key)) return;
        if(!allowed(x,z)) return;
        occupied.add(key);
        treeLocations.push({
            x,z,real,
            d:(x-cx)**2+(z-cz)**2
        });
    }
    // Precisely mapped OSM trees.
    for(const p of local.trees){
        candidate(p.x,p.z,true);
    }
    // Additional decorative vegetation is restricted
    // to actual OSM green polygons.
    const spacing=eco?13:9;
    const xStart=Math.floor((cx-maxRadius)/spacing);
    const zStart=Math.floor((cz-maxRadius)/spacing);
    const xEnd=Math.ceil((cx+maxRadius)/spacing);
    const zEnd=Math.ceil((cz+maxRadius)/spacing);
    for(let ix=xStart;ix<=xEnd;ix++){
        yield;
        for(let iz=zStart;iz<=zEnd;iz++){
            const random=rndFactory(
                Math.imul(ix,73856093)^
                Math.imul(iz,19349663)
            );
            const x=(ix+random()*.84)*spacing;
            const z=(iz+random()*.84)*spacing;
            const green=local.green.find(
                p=>insidePolygon(x,z,p)
            );
            if(!green){
                continue;
            }
            const forest=
                green.tags.natural==="wood"||
                green.tags.landuse==="forest";
            const meadow=
                green.tags.landuse==="meadow"||
                green.tags.landuse==="grass";
            const probability=
                forest?.96:meadow?.12:.50;
            if(random()>probability) continue;
            candidate(x,z);
        }
    }
    function emit(p,batch,painter){
        const seed=
            Math.imul(Math.round(p.x*10),17389)^
            Math.imul(Math.round(p.z*10),9871);
        const random=rndFactory(seed);
        const y=surfaceHeight(p.x,p.z);
        const h=3.8+random()*4.3;
        const pine=random()<.22;
        const color=colors[
            Math.floor(random()*colors.length)
        ];
        painter.shadow(
            p.x,p.z,
            h*.95,
            h*.74
        );
        if(!batch)return;
        batch.add(
            "trunk",
            p.x,y+h*.25,p.z,
            .17,h*.54,.17,
            0x795339
        );
        if(p.d>(eco?63:115)**2){
            batch.add(pine?'pine':'leaf',p.x,y+h*.68,p.z,h*.30,h*(pine?.82:.35),h*.30,color);
            return;
        }
        if(pine){
            batch.add(
                "pine",
                p.x,y+h*.51,p.z,
                h*.29,h*.66,h*.29,
                0x34754d
            );
            batch.add(
                "pine",
                p.x,y+h*.75,p.z,
                h*.23,h*.61,h*.23,
                0x4b9055
            );
            if(!eco){
                batch.add(
                    "pine",
                    p.x,y+h*.91,p.z,
                    h*.16,h*.42,h*.16,
                    0x6aa25a
                );
            }
        }else{
            batch.add(
                "round",
                p.x,y+h*.70,p.z,
                h*.31,h*.34,h*.30,
                color,
                random()*TAU
            );
            if(!eco&&p.d<140*140){
                batch.add(
                    "leaf",
                    p.x+h*.17,
                    y+h*.77,
                    p.z-h*.08,
                    h*.23,h*.25,h*.23,
                    0x85bb51,
                    random()*TAU
                );
                batch.add(
                    "leaf",
                    p.x-h*.16,
                    y+h*.59,
                    p.z+h*.07,
                    h*.2,h*.23,h*.22,
                    color,
                    random()*TAU
                );
            }
        }
    }
    local.canopy={points:treeLocations,cap:limit,standard:limit,emit};
    if(!eco)yield* treeContacts(local.canopy,painter);
    // Low vegetation and flowers close to the selected GPS track.
    if(!eco){
        const first=Math.max(
            0,
            Math.floor((visualDistance-85)/4)
        );
        const last=Math.ceil(
            Math.min(route.length,visualDistance+220)/4
        );
        for(let i=first;i<=last;i++){
            const s=i*4;
            const random=rndFactory(i*6137+945);
            const p=route.at(s);
            const a=route.at(s-1);
            const b=route.at(s+1);
            const dx=b.x-a.x;
            const dz=b.z-a.z;
            const length=Math.hypot(dx,dz)||1;
            const side=random()>.5?1:-1;
            const offset=side*(3.2+random()*2);
            const x=p.x-dz/length*offset;
            const z=p.z+dx/length*offset;
            if(
                environment?.real&&
                !local.green.some(
                    poly=>insidePolygon(x,z,poly)
                )
            ) continue;
            if(!allowed(x,z)) continue;
            const y=surfaceHeight(x,z);
            const size=.36+random()*.56;
            batch.add(
                "leaf",
                x,y+size*.39,z,
                size,size*.73,size*.84,
                random()>.5?0x6aa33f:0x83b149,
                random()*TAU
            );
            if(random()>.45){
                for(let j=0;j<4;j++){
                    const fx=x+random()*.65-.32;
                    const fz=z+random()*.65-.32;
                    const fy=surfaceHeight(fx,fz);
                    batch.add(
                        "leaf",
                        fx,fy+.21,fz,
                        .09,.07,.09,
                        [
                            0xffda4e,
                            0xff96ad,
                            0xfff0c6
                        ][Math.floor(random()*3)]
                    );
                }
            }
        }
    }
    return Math.min(limit,treeLocations.length);
}
