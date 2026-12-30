// Sport Scenic World V120 · projection
function rndFactory(seed){
    seed=Math.abs(Math.floor(seed))%2147483647 || 1;
    return ()=>{
        seed=seed*16807%2147483647;
        return (seed-1)/2147483646;
    };
}

function buildRoute(input,cum){
    const gps=input;
    if(gps.length<2||gps.length!==cum.length||gps.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>84||Math.abs(p[1])>180))throw Error('GPS');
    const lat0=gps[0][0];
    const lon0=gps[0][1];
    const longitudeScale=
        111320*Math.cos(lat0*DEG);
    function project(lat,lon){
        return {
            x:(lon-lon0)*longitudeScale,
            z:-(lat-lat0)*111320
        };
    }
    function unproject(x,z){
        return [
            lat0-z/111320,
            lon0+x/longitudeScale
        ];
    }
    const points=gps.map(
        p=>project(p[0],p[1])
    );
    const segments=[];
    let length=0;
    for(let i=1;i<points.length;i++){
        const a=points[i-1];
        const b=points[i];
        const len=Math.hypot(
            b.x-a.x,
            b.z-a.z
        );
        if(!Number.isFinite(len)||!Number.isFinite(cum[i])) throw Error('GPS');
        if(cum[i]<=cum[i-1]) continue;
        segments.push({
            a,b,
            start:cum[i-1]*1000,
            length:(cum[i]-cum[i-1])*1000,
            index:i-1
        });
        length=cum[i]*1000;
    }
    if(length<2){
        throw new Error("Маршрут слишком короткий");
    }
    function segmentAt(s){
        s=clamp(s,0,length);
        let lo=0;
        let hi=segments.length-1;
        while(lo<hi){
            const m=(lo+hi)>>1;
            const seg=segments[m];
            if(seg.start+seg.length<s){
                lo=m+1;
            }else{
                hi=m;
            }
        }
        return segments[lo];
    }
    function at(s){
        const seg=segmentAt(s);
        const t=clamp(
            (s-seg.start)/seg.length,
            0,1
        );
        return {
            x:mix(seg.a.x,seg.b.x,t),
            z:mix(seg.a.z,seg.b.z,t)
        };
    }
    return {
        gps,
        points,
        segments,
        project,
        unproject,
        length,
        at,
        segmentAt
    };
}
