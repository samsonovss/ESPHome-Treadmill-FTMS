// High: packed variations and aggregate in metre coordinates, generated once per context.
let highNoise=null;
const highSun={value:null},highHaze={value:null};
function initHigh(){
    if(highNoise)return;
    highSun.value=new T.Vector3();highHaze.value=new T.Color();
    updateAggregate();
    initHighPlants();
}
function updateAggregate(){
    const tier=typeof textureLevel==='number'?textureLevel:0;
    const n=256<<tier,bytes=new Uint8Array(n*n*4),rnd=rndFactory(174115);
    for(let i=0;i<bytes.length;i+=4){
        const v=rnd();bytes[i]=v<.085?13+rnd()*24:v>.936?196+rnd()*59:65+rnd()*109;
        bytes[i+1]=rnd()*255;bytes[i+2]=rnd()*255;bytes[i+3]=255;
    }
    if(!highNoise)highNoise=new T.DataTexture(bytes,n,n,T.RGBAFormat);
    else{highNoise.dispose();highNoise.image={data:bytes,width:n,height:n};}
    if(typeof filterMap==='function')filterMap(highNoise);
    highNoise.wrapS=highNoise.wrapT=T.RepeatWrapping;
    highNoise.minFilter=T.LinearMipMapLinearFilter;highNoise.magFilter=T.LinearFilter;
    highNoise.generateMipmaps=true;highNoise.needsUpdate=true;

}
function disposeHigh(){
    highNoise?.dispose();highSky?.dispose();if(stableSky&&stableSky!==sky?.material)stableSky.dispose();
    for(const m of new Set(Object.values(highMats))){m.map?.dispose();m.dispose();}
    for(const m of new Set(Object.values(highDepth)))m.dispose();
}
function highSurface(mat,road){
    mat.customProgramCacheKey=()=>road?'high-road-1':'high-ground-1';
    mat.onBeforeCompile=s=>{
        Object.assign(s.uniforms,{aggregate:{value:highNoise},keyDir:highSun,skyTint:highHaze});
        const varying='varying vec3 site; varying vec2 grade;\n';
        s.vertexShader=varying+(road?'attribute vec2 finishType;\n':'')+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          site=position; grade=${road?'finishType':'vec2(1.-abs(normal.y),normal.x*.65+normal.z*.75)'};`);
        s.fragmentShader=varying+`uniform sampler2D aggregate; uniform vec3 keyDir,skyTint;
        `+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 pos=site.xz;
          vec3 grain=texture2D(aggregate,pos*.342).rgb-.5;
          vec3 chips=texture2D(aggregate,pos*.097).rgb-.5;
          vec3 mottling=texture2D(aggregate,pos*.0033).rgb-.5;
          vec3 streaks=texture2D(aggregate,pos*.00054).rgb-.5;
          vec3 baseTint=diffuseColor.rgb;
          ${road?`
          // grade.x is an explicit OSM material mask. Keep curbs, paint and the cycle lane.
          float dark=grade.x*(1.-smoothstep(.20,.39,baseTint.g));
          float across=fract(vUv.x*16.);
          float wheel=abs(fract((across-.02734)*1.05785*grade.y)-.5);
          float track=1.-smoothstep(.025,.146,abs(wheel-.25+.011*mottling.g));
          float fine=grain.r*1.95+chips.r*.57+grain.b*.32;
          float grit=1.+fine+chips.g*.18+streaks.r*.17+mottling.b*.18;
          vec3 binder=mix(vec3(.44,.408,.38),vec3(.69,.66,.61),step(.75,grade.x));
          vec3 tar=baseTint*binder*(grit-track*.145)+vec3(.009,.008,.007);
          tar+=vec3(.084,.073,.062)*smoothstep(.17,.34,grain.r);
          float lip=smoothstep(.37,.45,abs(across-.5)+chips.r*.018);
          tar=mix(tar,tar*vec3(1.13,1.015,.87),lip);
          vec3 eye=normalize(cameraPosition-site);
          float sheen=pow(max(0.,dot(eye,reflect(-keyDir,vec3(0.,1.,0.)))),9.);
          tar+=skyTint*(.006+.026*sheen)*(.92+fine*.45);
          diffuseColor.rgb=mix(baseTint*(1.+grain.r*.65+chips.g*.24+streaks.b*.14),tar,clamp(dark*2.,0.,1.));`
          :`
          float turf=step(baseTint.r*1.25,baseTint.g)*step(baseTint.b*1.2,baseTint.g);
          float water=step(baseTint.r*2.,baseTint.b)*step(baseTint.g*1.05,baseTint.b);
          float ledge=smoothstep(.041,.265,grade.x+.067*mottling.g+.074*streaks.g)*(1.-water);
          vec3 strata=texture2D(aggregate,vec2(pos.x*.00091+pos.y*.0011,site.y*.0035+.002*streaks.r)).rgb-.5;
          vec2 seamUV=vec2(dot(pos,vec2(.0021,.0013)),site.y*.006+streaks.r*.004+mottling.g*.002);
          vec3 fissure=texture2D(aggregate,seamUV).rgb;
          float seam=smoothstep(.04,.18,abs(fissure.g-.36));
          vec3 stone=vec3(.265,.237,.204)*(.88+seam*.23+strata.r*.76+chips.b*.39+streaks.r*.36+mottling.r*.86+grade.y*.31);
          stone*=mix(vec3(.83,.88,.94),vec3(1.13,1.08,.97),fissure.b);
          vec3 sod=baseTint*vec3(.56,.735,.42)*(1.+grain.g*.5+chips.g*.43+mottling.r*.49+streaks.r*.38);
          sod+=vec3(.092,.077,.015)*(streaks.g+.65*mottling.g);
          vec3 land=mix(baseTint*(.88+grain.g*.32+chips.r*.3+streaks.g*.26+mottling.b*.23),sod,turf);
          // Open grass has no canopy to break up a slope. Keep detail anchored
          // in metres, without planting woodland in a mapped meadow.
          float meadowDetail=turf*smoothstep(.19,.35,baseTint.g)*(1.-water);
          land*=1.+meadowDetail*(.40*chips.g+.28*mottling.b+.37*streaks.r);
          diffuseColor.rgb=mix(land,stone,ledge);
          if(water>.5){
            float chop=texture2D(aggregate,pos*vec2(.007,.079)).g-.5;
            vec3 viewDir=normalize(cameraPosition-site);
            float fresnel=pow(1.-abs(viewDir.y),6.);
            diffuseColor.rgb=mix(baseTint*vec3(.41,.6,.7),skyTint*.68,.49*fresnel)+vec3(.075,.12,.15)*(chop+streaks.b*.35);
            diffuseColor.rgb+=vec3(.55)*smoothstep(.30,.5,chop+chips.g*.24);
          }`}
          diffuseColor.rgb=max(diffuseColor.rgb,vec3(.004));`);
    };
}
