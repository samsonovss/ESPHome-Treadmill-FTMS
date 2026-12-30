// Sport Scenic World V120 · furniture
function createFurniture(local,batch,painter){
    let count=0;
    if(!enhanced)for(const p of local.lamps.slice(0,65)){
        if(
            routeDistanceSquared(
                p.x,p.z,
                local.routeSegments
            )<.8
        ) continue;
        const y=surfaceHeight(p.x,p.z);
        batch.add(
            "box",
            p.x,y+1.9,p.z,
            .105,3.8,.105,
            0x354747
        );
        batch.add(
            "box",
            p.x,y+3.94,p.z,
            .43,.48,.43,
            0xffe5a8
        );
        batch.add(
            "box",
            p.x,y+4.22,p.z,
            .56,.09,.56,
            0x394c4d
        );
        painter.shadow(
            p.x,p.z,
            1.5,1.5
        );
        count++;
    }
    for(const p of local.benches.slice(0,50)){
        if(
            routeDistanceSquared(
                p.x,p.z,
                local.routeSegments
            )<1.2
        ) continue;
        const y=surfaceHeight(p.x,p.z);
        batch.add(
            "box",
            p.x,y+.48,p.z,
            1.85,.12,.56,
            0xb97c49
        );
        batch.add(
            "box",
            p.x,y+.84,p.z-.24,
            1.85,.45,.1,
            0xb77c4b
        );
        for(const side of [-1,1]){
            batch.add(
                "box",
                p.x+side*.68,
                y+.22,
                p.z,
                .12,.45,.46,
                0x344a45
            );
        }
        painter.shadow(p.x,p.z,2.6,1.6);
        count++;
    }
    return count;
}
