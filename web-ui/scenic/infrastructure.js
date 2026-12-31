// A mapped way supplies the centreline. Never extrude an assumed crossing
// from the intersection of two layers, or replace the route/DEM elevations.
function mappedBridge(t){return !!t.bridge&&!['no','culvert','proposed','construction','abandoned'].includes(t.bridge)&&showRoad(t);}
// A boardwalk can be a dry promenade. Require the whole deck width over
// mapped water, not a nearby shore or a guessed buffer around a stream.
function deckOverWater(water,x,z,dx,dz){
    return water.some(p=>insidePolygon(x,z,p)&&insidePolygon(x+dx,z+dz,p)&&insidePolygon(x-dx,z-dz,p));
}
function* mappedStructures(group,cx,cz,local,batch,painter){
    const eco=quality==='eco',range=eco?79:132,positions=[],colors=[],tints=new Map(),placed=new Set();
    const close=(x,z,r=range)=>(x-cx)**2+(z-cz)**2<r*r;
    const face=(a,b,c,d,hex)=>emitFace(positions,colors,a,b,c,d,hex);
    function emitFace(positions,colors,a,b,c,d,hex){
        if(!tints.has(hex))tints.set(hex,linearColor(hex));const k=tints.get(hex);
        for(const v of [a,b,c,a,c,d]){positions.push(...v);colors.push(k.r,k.g,k.b);}
    }
    function once(x,z,key){const id=key+':'+Math.round(x*3)+':'+Math.round(z*3);if(placed.has(id))return false;placed.add(id);return true;}
    const box=(x,y,z,w,h,d,c,a)=>batch.add('box',x,y,z,w,h,d,c,a);
    const paths=local.roads.filter(w=>mappedBridge(w.tags)&&!w.rings);
    let rails=0,posts=0,lights=0,portals=0,signs=0,falls=0;
    // Keep fine rails out of the 384x240 reflection pass. At that resolution
    // subpixel uprights and the underside of a quay alias into a moving stripe.
    // Real geometry and shadows stay in the main view; signs and falls still reflect.
    const railXYZ=[],railRGB=[];
    function rail(way,side,offset,kind,wetOnly=false){
        const face=(a,b,c,d,hex)=>emitFace(railXYZ,railRGB,a,b,c,d,hex);
        const wood=kind==='wood',urban=kind==='city',quay=kind==='quay',fence=kind==='fence';
        const color=wood?0x92633b:urban?0x27616b:quay?0x857867:fence?0x877966:0x84949b;
        const cap=wood?0xc38d51:urban?0x72a59d:0xc2c3ad,pts=way.points;
        const high=quay?.75:fence?1.18:wood?1.02:urban?1.17:.86,gap=fence?3.5:wood?2.45:3.1;
        const unit=(p,q)=>{const x=q.x-p.x,z=q.z-p.z,L=Math.hypot(x,z)||1;return {x:x/L,z:z/L}};
        const at=(p,q,d)=>{
            const f=1/Math.max(.66,1+p.x*q.x+p.z*q.z);
            return {x:-(p.z+q.z)*f*d,z:(p.x+q.x)*f*d};
        };
        let chain=0;
        for(let i=1;i<pts.length&&rails<390;i++){
            const a=pts[i-1],b=pts[i],L=Math.hypot(b.x-a.x,b.z-a.z),u=unit(a,b),start=chain;chain+=L;
            if(L<.1||pointLineDistanceSquared(cx,cz,a,b)>(range+offset+2)**2)continue;
            const left=at(i>1?unit(pts[i-2],a):u,u,offset*side),right=at(u,i+1<pts.length?unit(b,pts[i+1]):u,offset*side);
            function sample(s){const x=a.x+u.x*s+mix(left.x,right.x,s/L),z=a.z+u.z*s+mix(left.z,right.z,s/L);return {x,z,y:surfaceHeight(x,z)};}
            const mid=(cx-a.x)*u.x+(cz-a.z)*u.z,lo=Math.max(0,mid-range-offset),hi=Math.min(L,mid+range+offset);
            const count=Math.ceil(L/4.5),pitch=L/count;
            // Use identical centreline samples for both sides and their posts.
            const wet=wetOnly?new Map():null;
            function overWater(j){
                if(!wet.has(j)){
                    const at=s=>deckOverWater(local.water,a.x+u.x*s,a.z+u.z*s,-u.z*offset,u.x*offset);
                    wet.set(j,at((j+.5)*pitch)&&at(j*pitch)&&at((j+1)*pitch));
                }
                return wet.get(j);
            }
            for(let j=Math.floor(lo/pitch);j<Math.min(count,Math.ceil(hi/pitch));j++){
                if(wetOnly&&!overWater(j))continue;
                const A=sample(j*pitch),B=sample((j+1)*pitch),x=(A.x+B.x)/2,z=(A.z+B.z)/2;
                if(!close(x,z)||!once(x,z,'rail'))continue;
                if(offset>0&&local.structures.some(w=>w.tags.barrier&&visibleBounds(w.bounds,x,z,1)&&w.points.some((v,k)=>k&&pointLineDistanceSquared(x,z,w.points[k-1],v)<.65)))continue;
                const strip=(lo,hi,c)=>face([A.x,A.y+lo,A.z],[B.x,B.y+lo,B.z],[B.x,B.y+hi,B.z],[A.x,A.y+hi,A.z],c);
                strip(high-.103,high,cap);strip(wood?.29:high*.48,wood?.39:high*.48+.079,color);
                if(!fence)strip(quay?-1.35:-.42,.155,wood?0x64472e:urban?0x444e55:color);
                rails++;
            }
            for(let j=Math.ceil((start+lo)/gap);j*gap<start+hi&&posts<560;j++){
                if(wetOnly&&!overWater(Math.min(count-1,Math.floor((j*gap-start)/pitch))))continue;
                const {x,y,z}=sample(j*gap-start);if(!close(x,z)||!once(x,z,'post'))continue;
                const a=Math.atan2(-u.z,u.x),lit=urban&&way.tags.lit==='yes'&&j%7===2&&lights<14&&!local.lamps.some(v=>Math.hypot(v.x-x,v.z-z)<9);
                const h=lit?4.7:high+.045;
                if(lit)batch.add('trunk',x,y+h/2-.06,z,.087,h+.12,.087,color,a);
                else{
                    const side=(w,b)=>[x+w*u.x+.068*u.z,y+b,z+w*u.z-.068*u.x];
                    face(side(-.073,-.1),side(.073,-.1),side(.073,h),side(-.073,h),color);
                    const cross=(w,b)=>[x+w*u.z,y+b,z-w*u.x];
                    face(cross(-.068,-.1),cross(.068,-.1),cross(.068,h),cross(-.068,h),color);
                }
                posts++;
                if(lit){
                    batch.add('glow',x,y+h+.208,z,.32,.416,.32,0xffe6a3,a);
                    batch.add('pine',x,y+h+.55,z,.38,.27,.38,0x243945,a);lights++;
                }
            }
        }
    }
    for(const w of paths){
        yield;const t=w.tags;if(!visibleBounds(w.bounds,cx,cz,range)||t.railing==='no'||t.handrail==='no')continue;
        const k=t.surface==='wood'||t.material==='wood'||t.bridge==='boardwalk'?'wood':t.highway==='motorway'||t.highway==='trunk'||t.lit!=='yes'&&!isWalking(t)?'road':'city';
        if(t.highway==='steps'||t.highway==='busway'&&paths.some(b=>b!==w&&b.tags.name&&b.tags.name===t.name))continue;
        for(const side of [-1,1]){
            const edge=side===1?'right':'left',hand=t['handrail:'+edge],guard=t['railing:'+edge];
            if(hand==='no'||guard==='no')continue;
            const confirmed=hand==='yes'||guard==='yes'||[t.handrail,t.railing].some(v=>v==='yes'||v==='both'||v===edge);
            rail(w,side,roadWidth(t)*.5+.09,k,t.bridge==='boardwalk'&&!confirmed);
        }
    }
    function cascade(p,t){
        if(!close(p.x,p.z)||!visibleStream(t)||t.intermittent==='yes'&&local.habitat.region.dry||!once(p.x,p.z,'falls'))return;
        let drop=.65,high,low,normal;
        for(let i=0;i<8;i++){
            const dx=Math.cos(i*Math.PI/4),dz=Math.sin(i*Math.PI/4),a=surfaceHeight(p.x-dx*3,p.z-dz*3),b=surfaceHeight(p.x+dx*3,p.z+dz*3);
            if(a-b>drop){drop=a-b;high=a;low=b;normal=[dx,dz];}
        }
        if(!normal)return;
        const [dx,dz]=normal,w=clamp(widthMetres(t.width)||1.7,.45,9),n=7;
        const point=(k,s,y)=>[p.x+dx*s-dz*w*(k/n-.5),y,p.z+dz*s+dx*w*(k/n-.5)];
        for(let k=0;k<n;k++){
            const color=[0xb3dedf,0xe8f7ed,0x81bfce][k%3];
            face(point(k,-3,high+.11),point(k+1,-3,high+.11),point(k+1,.32,high+.14),point(k,.32,high+.14),color);
            face(point(k,.32,high+.14),point(k+1,.32,high+.14),point(k+1,3,low+.09),point(k,3,low+.09),color);
        }
        falls++;
    }
    for(const w of local.structures){
        yield;const t=w.tags;if(!visibleBounds(w.bounds,cx,cz,range)||!visibleStream(t))continue;
        if(t.waterway==='waterfall'){cascade(w.points[Math.floor(w.points.length/2)],t);continue;}
        if(t.natural==='cliff'){
            for(const q of waySamples(w.points,cx,cz,range,4))if(local.canPlant(q.x,q.z,1.9,undefined,true)){
                const h=Math.abs(surfaceHeight(q.x-q.dz*2,q.z+q.dx*2)-surfaceHeight(q.x+q.dz*2,q.z-q.dx*2));
                if(h>.72){stoneShape();batch.add('shale',q.x,surfaceHeight(q.x,q.z),q.z,2.14,Math.min(3.2,h*.67),.86,0x897967,Math.atan2(-q.dz,q.dx));}
            }
        }else if(!t.highway&&(['fence','guard_rail','retaining_wall'].includes(t.barrier)||['quay','embankment'].includes(t.man_made)))rail(w,1,0,t.man_made||t.barrier==='retaining_wall'?'quay':t.barrier==='guard_rail'?'road':'fence');
    }
    const tunnels=local.roads.filter(w=>w.tags.tunnel==='yes'&&!w.rings&&!['construction','proposed','abandoned'].includes(w.tags.highway));
    for(const w of tunnels){
        yield;
        for(const i of [0,w.points.length-1]){
            const p=w.points[i],q=w.points[i?i-1:1];if(!close(p.x,p.z)||!q)continue;
            const shared=a=>Math.hypot(p.x-a.x,p.z-a.z)<.48;
            if(tunnels.some(r=>r!==w&&(shared(r.points[0])||shared(r.points.at(-1))))||!local.roads.some(r=>showRoad(r.tags)&&r.points.some(shared)))continue;
            const a=Math.atan2(q.x-p.x,q.z-p.z),span=roadWidth(w.tags)+.94,H=isWalking(w.tags)?3.06:5.18,y=surfaceHeight(p.x,p.z);
            for(const k of [-1,1])box(p.x+k*Math.cos(a)*span/2,y+H/2-.19,p.z-k*Math.sin(a)*span/2,.67,H+.38,1.23,0x817d76,a);
            box(p.x,y+H+.36,p.z,span+.67,.72,1.23,0xbcb7a9,a);portals++;
        }
    }
    for(const p of local.markers){
        if(!close(p.x,p.z,88))continue;const t=p.tags;
        if(t.waterway==='waterfall'){cascade(p,t);continue;}
        if(t.natural==='rock'){
            if(local.canPlant(p.x,p.z,.8,undefined,true)){stoneShape();batch.add('shale',p.x,surfaceHeight(p.x,p.z),p.z,1.18,clamp(parseFloat(t.height)||1,.32,5),.82,0x857e71,0);}continue;
        }
        const crossing=t.railway==='level_crossing'||t.railway==='crossing';
        let best=12*12,unit,width;
        for(const w of local.roads)if(showRoad(w.tags)&&visibleBounds(w.bounds,p.x,p.z,12))for(let i=1;i<w.points.length;i++){
            const a=w.points[i-1],b=w.points[i],d=pointLineDistanceSquared(p.x,p.z,a,b),L=Math.hypot(a.x-b.x,a.z-b.z);
            if(L>.01&&d<best){best=d;unit=[(b.x-a.x)/L,(b.z-a.z)/L];width=roadWidth(w.tags);}
        }
        if(!unit||signs>=38)continue;
        const [dx,dz]=unit,shift=best<(width*.5+.16)**2?width*.5+.54:0;
        const x=p.x-dz*shift,z=p.z+dx*shift;if(!local.canPlant(x,z,.13)||!once(x,z,'sign'))continue;
        const y=surfaceHeight(x,z);batch.add('trunk',x,y+1,z,.05,2.12,.05,0x838886,0);
        const at=(u,h)=>[x-dz*u+dx*.078,y+2.22+h,z+dx*u+dz*.078];
        if(crossing){
            for(const k of [-1,1])for(const j of [-1,1]){
                const corner=(s,v)=>at(j*s,k*s+v);
                face(corner(.09,-.086),corner(.45,-.086),corner(.45,.086),corner(.09,.086),k*j>0?0xd33c30:0xfff9dd);
            }
        }else{
            const sign=t.highway==='stop'||/stop|206/.test(t.traffic_sign||'');
            if(sign||t.highway==='give_way'){
                const n=sign?8:3,verts=Array.from({length:n},(_,i)=>at(Math.sin(TAU*(i+.5)/n)*.41,Math.cos(TAU*(i+.5)/n)*.41));
                for(let i=1;i<n-1;i++){const col=linearColor(0xc53228);for(const v of [verts[0],verts[i],verts[i+1]]){positions.push(...v);colors.push(col.r,col.g,col.b);}}
            }else face(at(-.35,-.24),at(.35,-.24),at(.35,.24),at(-.35,.24),0x34678d);
        }
        signs++;
    }
    Object.assign(local.detailCounts,{rails,posts,lights,portals,signs,falls});
    for(const [xyz,rgb,noMirror] of [[railXYZ,railRGB,true],[positions,colors,false]]){
        if(!xyz.length)continue;
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();
        const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
        m.userData.noMirror=noMirror;m.userData.ownedGeometry=m.userData.ownedMaterial=true;group.add(m);
    }
}
