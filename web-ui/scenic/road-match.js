// Visual space only: the route's metre axis, GPS and elevation are immutable.
// Precompute offsets on an absolute metre grid so rebuilding a tile or changing
// detail does not move the camera. Never choose a perpendicular road by proximity.
let roadView=null;
function matchRoads(track,roads,cx,cz,radius){
    const grid=new Map(),cell=12,stride=2,offsets=new Map();
    for(const road of roads){
        const t=road.tags;
        if(road.rings||!showRoad(t)||['motorway','motorway_link','steps'].includes(t.highway)||
           t.foot==='no'||t.access==='no')continue;
        const width=roadWidth(t),reach=Math.min(4,1.5+width*.5);
        for(let i=1;i<road.points.length;i++){
            const a=road.points[i-1],b=road.points[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
            if(len<.05)continue;
            const seg={a,ux:dx/len,uz:dz/len,len,reach,width,road};
            // Subdivide long ways for indexing, not for rendering or GPS.
            const pieces=Math.ceil(len/(cell*.75));
            const start=Math.max(0,Math.floor(((cx-a.x)*seg.ux+(cz-a.z)*seg.uz-radius*1.6-16)*pieces/len));
            const stop=Math.min(pieces,Math.ceil(((cx-a.x)*seg.ux+(cz-a.z)*seg.uz+radius*1.6+16)*pieces/len));
            for(let j=start;j<stop;j++){
                const p=j/pieces,q=(j+1)/pieces;
                const x0=a.x+dx*p,x1=a.x+dx*q,z0=a.z+dz*p,z1=a.z+dz*q;
                if(Math.abs(x0-cx)>radius+24||Math.abs(z0-cz)>radius+24)continue;
                for(let x=Math.floor((Math.min(x0,x1)-reach)/cell);x<=Math.floor((Math.max(x0,x1)+reach)/cell);x++)
                for(let z=Math.floor((Math.min(z0,z1)-reach)/cell);z<=Math.floor((Math.max(z0,z1)+reach)/cell);z++){
                    const key=x+':'+z;let list=grid.get(key);
                    if(!list)grid.set(key,list=[]);
                    if(list[list.length-1]!==seg)list.push(seg);
                }
            }
        }
    }
    const last=Math.ceil(track.length/stride),zero={x:0,z:0,side:0};
    function measure(i){
        const s=Math.min(track.length,i*stride),p=track.at(s),a=track.at(s-3),b=track.at(s+3);
        const list=grid.get(Math.floor(p.x/cell)+':'+Math.floor(p.z/cell));
        const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);
        if(!list||l<.25)return zero;
        let best,second;
        for(const e of list){
            const along=Math.abs((dx*e.ux+dz*e.uz)/l);
            if(along<.85)continue;
            const x=p.x-e.a.x,z=p.z-e.a.z,u=x*e.ux+z*e.uz;
            if(u<-.7||u>e.len+.7)continue;
            const lateral=x*e.uz-z*e.ux,d=Math.abs(lateral);
            if(d>e.reach)continue;
            const score=d+(1-along)*7+Math.max(0,-u,u-e.len);
            const hit={score,x:-e.uz*lateral,z:e.ux*lateral,width:e.width};
            if(!best||score<best.score){second=best;best=hit;}
            else if(!second||score<second.score)second=hit;
        }
        if(!best||second&&second.score-best.score<.4&&Math.hypot(second.x-best.x,second.z-best.z)>.85)return zero;
        // Right-hand running by default. Keep clearance from edges; single-file
        // paths and unconfirmed matches do not gain imaginary extra width.
        return {x:best.x,z:best.z,side:best.width<1.55?0:Math.min(1.05,best.width*.24,best.width/2-.38)};
    }
    function offset(i){
        i=clamp(i,0,last);
        if(!offsets.has(i))offsets.set(i,measure(i));
        return offsets.get(i);
    }
    const smooth=new Map();
    function node(i){
        i=clamp(i,0,last);if(smooth.has(i))return smooth.get(i);
        const n={x:0,z:0,side:0};
        for(let k=-3;k<=3;k++){
            const p=offset(i+k),w=(4-Math.abs(k))/16;
            n.x+=p.x*w;n.z+=p.z*w;n.side+=p.side*w;
        }
        n.side=Math.min(n.side,offset(i).side);
        smooth.set(i,n);return n;
    }
    function at(metres,direction=0){
        const s=clamp(metres,0,track.length),i=Math.min(last-1,Math.floor(s/stride));
        const f=(s-i*stride)/Math.min(stride,track.length-i*stride),a=node(i),b=node(i+1);
        const p=track.at(s);p.x+=mix(a.x,b.x,f);p.z+=mix(a.z,b.z,f);
        if(direction){
            const lo=track.at(s-1.5),hi=track.at(s+1.5),dx=hi.x-lo.x,dz=hi.z-lo.z;
            const side=Math.sign(direction)*mix(a.side,b.side,f)/(Math.hypot(dx,dz)||1);
            p.x-=dz*side;p.z+=dx*side;
        }
        return p;
    }
    return {at};
}
function roadPoint(s,direction=0){return roadView?roadView.at(s,direction):route.at(s);}
