// A single indexed, vertex-coloured skinned kit. Metres, +Y up, -Z forward.
// Rest-space cross sections let us tailor the silhouette without model loaders.
function makeAthlete(kit={}){
    const {shirt=0xec4936,trim=0xff8751,shorts=0x222e43,skin=0xc78766,hair=0x302427,shoe=0x1bbcae}=kit;
    const ink=0x131e30,white=0xe8eae1,blue=0x485872;
    const bones=[],xyz=[],rgb=[],indices=[],ids=[],weights=[];
    function joint(name,parent,x,y,z=0){
        const b=new T.Bone();b.name=name;b.position.set(x,y,z);parent?.add(b);b.slot=bones.length;bones.push(b);return b;
    }
    const hip=joint('hips',null,0,.96),spine=joint('chest',hip,0,.065),head=joint('head',spine,0,.509);
    function vertex(b,x,y,z,c,other=b,w=0,light=1){
        const color=linearColor(c);xyz.push(x,y,z);rgb.push(color.r*light,color.g*light,color.b*light);
        ids.push(b.slot,other.slot,0,0);weights.push(1-w,w,0,0);
    }
    // Rows: height, lateral radius, depth radius, Z shift, outward shift, joint blend.
    function form(b,c,x,rows,n=12,other=b,tailor=null){
        const start=xyz.length/3;
        rows.forEach(([y,rx,rz=rx,z=0,shift=0,w=0,occlusion=1],j)=>{
            for(let i=0;i<n;i++){
                const a=TAU*i/n,k=start+j*n+i,h=start+j*n+(i+1)%n;
                const u=Math.sin(a),v=Math.cos(a),[dx,dy,dz,dye,light]=tailor?tailor(u,v,j,y):[0,0,0,c,1];
                vertex(b,x+Math.sign(x)*shift+rx*u+dx,y+dy,z+rz*v+dz,dye,other,w,occlusion*light);
                if(j)indices.push(k-n,h-n,k,k,h-n,h);
            }
        });
        const top=start+n*(rows.length-1);
        for(let i=1;i<n-1;i++)indices.push(start,start+i+1,start+i,top,top+i,top+i+1);
    }
    function badge(b,c,x,y,z,w,h,tilt=0){
        const k=xyz.length/3;
        for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]])vertex(b,x+u*w,y+v*h+u*tilt,z,c);
        indices.push(k,k+1,k+2,k,k+2,k+3);
    }
    // Occlusion and cloth ridges live in bind space: no texture fetch or per-frame CPU work.
    const shadeIn=(u,v)=>1-.22*Math.abs(u)**4;
    function jersey(u,v,j,y){
        const side=Math.abs(u),back=Math.max(0,v),chest=Math.max(0,-v);
        const seam=side>.91&&j<10,raglan=j>8&&side>.72;
        const fold=Math.sin(15*u+28*y)*Math.sin(37*y-2*u)*(.48+.52*v*v);
        const wrinkle=j>0&&j<8?fold:0;
        const blade=Math.exp(-((y-1.397)**2)/.005)*back*(1.9*Math.abs(u)-.32);
        const cloth=.95+wrinkle*.22+.15*blade-.16*back**32-.14*side**6;
        return [u*wrinkle*.005,(j<3?-.013*back+.004*u:j===9?.024*side:0),v*wrinkle*.007+.023*blade-.013*chest**3*(j===8?1:0),
            seam||raglan?ink:j===0?trim:shirt,cloth];
    }
    form(hip,shorts,0,[[.878,.116,.087,.014,0,0,.62],[.923,.163,.119,.018],[.974,.167,.119,.012],[1.038,.15,.101,0,0,0,.58]],16);
    form(spine,shirt,0,[[1.001,.167,.129,.004,0,.91,.72],[1.013,.17,.13,.004,0,.89],[1.042,.164,.122,0,0,.76,.76],[1.063,.17,.124,0,0,.61],[1.088,.159,.112,0,0,.47,.77],[1.12,.154,.111,0,0,.32],[1.166,.152,.106,0,0,.16],[1.234,.163,.107],[1.322,.187,.119,-.007],[1.393,.202,.125,-.009],[1.445,.206,.113,-.009],[1.477,.19,.102,-.007],[1.502,.148,.085,-.004],[1.521,.084,.071]],24,hip,jersey);
    // Set-in rear yoke, shaped around the shoulder blades. Raised piping follows its hem.
    form(spine,ink,0,[[1.407,.205,.135,-.007],[1.42,.211,.135,-.007],[1.46,.21,.122,-.005],[1.481,.19,.109,-.004],[1.507,.136,.092,-.005],[1.526,.083,.074]],20,spine,
        (u,v,j)=>[0,j<2?.029*Math.abs(u):0,.008*v*Math.abs(u),j===0?shirt:ink,.86+.48*Math.abs(u)]);
    form(spine,skin,0,[[1.49,.082,.073,0,0,0,.65],[1.553,.059,.063,-.009],[1.607,.058,.066,-.022,0,.44,.67],[1.63,.068,.07,-.018,0,.8,.58]],14,head);
    form(spine,ink,0,[[1.512,.096,.088,-.005],[1.54,.077,.079,-.004]],16);
    // Jaw, cheekbones, brow and tapered nape; slightly uneven short hair.
    form(head,skin,0,[[1.568,.032,.034,-.088,0,0,.62],[1.591,.057,.072,-.056],[1.623,.073,.089,-.038],[1.653,.079,.101,-.026],[1.676,.077,.098,-.025,0,0,.76],[1.693,.08,.102,-.026],[1.732,.08,.097,-.022],[1.777,.049,.067,-.023]],16,head,
        (u,v,j)=>[0,j<2?.03*(1+v):0,0,skin,shadeIn(u,v)]);
    form(head,skin,0,[[1.639,.013,.012,-.123,0,0,.64],[1.648,.014,.017,-.127],[1.687,.009,.009,-.121]],8);
    form(head,hair,0,[[1.603,.052,.026,.043,0,0,.51],[1.638,.075,.05,.028,0,0,.79],[1.69,.084,.102,-.018],[1.728,.088,.111,-.024],[1.758,.081,.11,-.03],[1.784,.061,.092,-.036],[1.799,.033,.052,-.04]],18,head,
        (u,v,j)=>[.006*u*v,j===2?.025*Math.max(0,-v):.005*Math.sin(13*u+v*8),.003*Math.cos(23*u+j),hair,.78+.26*Math.sin(23*u+4*v)+.12*j]);
    const sides=[-1,1].map(s=>{
        badge(spine,white,s*.025,1.45,.126,.021,.005,s*.013);
        badge(spine,trim,s*.016,1.433,.132,.012,.003,s*.007);
        form(head,skin,s*.078,[[1.626,.005,.009],[1.648,.012,.018],[1.674,.01,.016]],8);
        form(head,hair,s*.032,[[1.665,.009,.004,-.12],[1.67,.009,.005,-.12],[1.672,.009,.004,-.12]],6);
        form(head,hair,s*.032,[[1.68,.019,.005,-.12],[1.686,.019,.006,-.12]],6);
        const x=s*.093,a=s*.204,side=s>0?'R':'L';
        const thigh=joint('thigh'+side,hip,x,0),shin=joint('calf'+side,thigh,0,-.445),foot=joint('shoe'+side,shin,0,-.435);
        const arm=joint('arm'+side,spine,a,.419),fore=joint('elbow'+side,arm,0,-.306);
        const muscle=(u,v,j)=>[0,0,0,skin,1+.11*u*s-.12*Math.cos(6*u+j*.4)];
        form(thigh,skin,x,[[.465,.044,.047,0,0,.84],[.505,.054,.062,-.01,0,.52],[.537,.057,.065,-.01,0,.29],[.587,.057,.066,-.003,-.003,.08],[.661,.071,.085,-.004,.003],[.722,.08,.098,-.004,.003,0,.83],[.802,.083,.098,0,0,0,.47]],12,shin,muscle);
        form(thigh,shorts,x,[[.717,.088,.109,0,0,0,.67],[.757,.091,.114],[.813,.094,.116,.004,0,.06],[.885,.092,.125,.011,-.006,.25],[.936,.088,.125,.012,-.013,.64],[.984,.081,.107,.008,-.014,.91]],16,hip,
            (u,v,j)=>[0,j<2?.03*(s*u)**3:0,v*.004*Math.sin(8*u+j),s*u>.85?(j===1?trim:blue):shorts,1+.21*Math.sin(10*u+1.6*j)]);
        form(shin,skin,x,[[.081,.031,.034],[.172,.028,.036,.004],[.241,.035,.043,.012],[.306,.046,.054,.018],[.355,.056,.067,.018,.004],[.395,.056,.066,.013,.003],[.445,.047,.051,.003,0,.09,.79],[.502,.049,.056,-.005,0,.39],[.536,.047,.055,-.01,0,.74]],12,thigh,muscle);
        form(shin,white,x,[[.077,.038,.051],[.137,.034,.045,.004],[.18,.035,.043,.006]],12);
        form(shin,ink,x,[[.159,.036,.044,.005],[.17,.036,.045,.006]],12);
        const rocker=(u,v)=>[0,.021*Math.max(0,-v)**6,0,ink,.88];
        form(foot,ink,x,[[0,.047,.122,-.061],[.012,.055,.138,-.063]],14,foot,rocker);
        form(foot,white,x,[[.011,.056,.14,-.063],[.04,.056,.144,-.062],[.057,.05,.129,-.054]],14,foot,
            (u,v,j)=>[0,.019*Math.max(0,-v)**5+.011*v*j/2,0,j===2?ink:white,1]);
        form(foot,shoe,x,[[.052,.053,.139,-.064],[.081,.054,.124,-.054],[.096,.046,.076,-.016],[.122,.044,.058,.003]],14,foot,
            (u,v,j)=>[0,-.004*v*v,0,j===3||j===1&&s*u>.8?ink:shoe,.87+.19*v]);
        badge(foot,white,x,.08,.069,.015,.006);
        form(arm,skin,a,[[1.096,.035,.04,0,0,.86],[1.136,.041,.045,.003,0,.45],[1.184,.041,.049,.003,0,.12],[1.241,.054,.063,0,.002],[1.284,.057,.066,0,0,0,.8],[1.368,.055,.063,0,0,0,.53]],12,fore,muscle);
        form(arm,shirt,a,[[1.286,.06,.073],[1.305,.062,.075],[1.36,.066,.078],[1.409,.071,.088,0,-.006,.06],[1.451,.066,.085,0,-.015,.15],[1.481,.051,.073,0,-.03,.39],[1.498,.031,.059,0,-.047,.72]],14,spine,
            (u,v,j)=>[0,j<2?.014*s*u:0,0,j===0||j>=4?ink:shirt,.9+.2*s*u]);
        form(fore,skin,a,[[.877,.026,.032],[.948,.031,.036],[1.022,.043,.049],[1.081,.046,.052,.004],[1.134,.041,.043,.006,0,.43],[1.167,.036,.037,0,0,.81]],10,arm,muscle);
        form(fore,skin,a,[[.776,.017,.024,-.027],[.793,.031,.041,-.021],[.851,.032,.044,-.008],[.894,.027,.032]],10);
        form(fore,skin,a-s*.024,[[.806,.009,.012,-.046],[.833,.016,.018,-.042],[.861,.011,.014,-.023]],7);
        if(s<0)form(fore,ink,a,[[.889,.034,.039],[.919,.035,.04]],10);
        return {s,thigh,shin,foot,arm,fore};
    });
    const g=new T.BufferGeometry();g.setIndex(indices);
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));g.computeVertexNormals();
    const mesh=new T.SkinnedMesh(g,new T.MeshPhongMaterial({vertexColors:true,skinning:true,specular:0x040505,shininess:8}));
    mesh.name='V120 athlete';mesh.add(hip);mesh.bind(new T.Skeleton(bones));mesh.frustumCulled=false;mesh.receiveShadow=true;
    // Moving contact stays out of the frozen scenery shadow map.
    const pixels=new Uint8Array(32*32*4);
    for(let i=0;i<1024;i++)pixels[i*4+3]=Math.round(115*Math.max(0,1-((i%32-15.5)**2+((i>>5)-15.5)**2)/245)**2);
    const map=new T.DataTexture(pixels,32,32,T.RGBAFormat);map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
    const shade=new T.Mesh(new T.PlaneGeometry(1.02,1.35),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-5}));
    shade.renderOrder=5;shade.rotation.x=-Math.PI/2;mesh.add(shade);
    return {mesh,hip,spine,head,sides,shade};
}
