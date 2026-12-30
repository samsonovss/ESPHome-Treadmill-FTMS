// Uniforms belong to one scene, never to a user or a workout.
const ultraU={uTime:{value:0},uWater:{value:0},uFinish:{value:0},uSoft:{value:0},uAir:{value:0},uFlora:{value:0},uWarm:{value:null},uBlue:{value:null},uDir:highSun};
let ultraSky=null,grassBlades=null;
const hazeGLSL=`
    if(uAir>.5){
        vec3 ray=site-cameraPosition;
        float distU=length(ray);
        float g=pow(max(0.,dot(ray/max(.001,distU),uDir)),5.);
        float haze=(1.-exp(-distU*.0043))*exp(-max(0.,ray.y)*.038);
        outgoingLight=mix(outgoingLight,uBlue*.45+uWarm*(.27+.54*g),haze*(.21+.28*g));
    }`;
function ultraShader(s){
    Object.assign(s.uniforms,ultraU);
    s.fragmentShader=`uniform float uTime,uWater,uFinish,uSoft,uAir,uFlora;
      uniform vec3 uWarm,uBlue,uDir;\n`+s.fragmentShader;
    // r128 PCFSoft uses a fixed texel footprint. A bounded disk softens the
    // penumbra on oblique surfaces without allocating another shadow map.
    const chunk=T.ShaderChunk.shadowmap_pars_fragment;
    const branch='#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',i=chunk.indexOf(branch),j=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )',i);
    if(i<0||j<0)return;
    const taps=[];
    for(let k=0;k<14;k++){
        const a=k*2.399963,r=2.28*Math.sqrt((k+.5)/14);
        taps.push(`texture2DCompare(shadowMap,shadowCoord.xy+vec2(${(r*Math.cos(a)).toFixed(4)},${(r*Math.sin(a)).toFixed(4)})/shadowMapSize,shadowCoord.z)`);
    }
    const soft=chunk.slice(0,i)+branch+`\n if(uSoft>.5){shadow=(${taps.join('+')})/14.;}else{\n`+chunk.slice(i+branch.length,j)+'\n}\n'+chunk.slice(j);
    s.fragmentShader=s.fragmentShader.replace('#include <shadowmap_pars_fragment>',soft);
}
function initUltra(){
    if(ultraSky)return;
    mirrorVP.value=new T.Matrix4();pool.value=new T.Vector2();reflected.value=highNoise;
    ultraU.uBlue.value=highSky.uniforms.upper.value;
    ultraU.uWarm.value=new T.Color();
    ultraSky=new T.ShaderMaterial({depthWrite:false,side:T.BackSide,uniforms:{...highSky.uniforms,uAir:ultraU.uAir,uTime:ultraU.uTime},vertexShader:highSky.vertexShader,
        fragmentShader:'uniform float uAir,uTime;\n'+highSky.fragmentShader.replace('float v=texture2D',`q+=uAir*vec2(.000019,.000007)*uTime;
          float v=texture2D`).replace('gl_FragColor=vec4(c,1.);',`
          if(uAir>.5){
            float wisps=texture2D(vapour,q*vec2(4.,15.)+v*.002).b;
            float rim=smoothstep(.35,.52,v)*smoothstep(.0,.11,h)*(1.-clouds);
            c=mix(c,cloudTint*(.73+.25*wisps),rim*(.17+.28*wisps));
            c+=hySun*(pow(glow,3.)*.085+pow(glow,34.)*.21)*(.68+.32*wisps)*(1.-.86*clouds);
            c=mix(c,lower,exp(-h*24.)*.21);
          }
          gl_FragColor=vec4(c,1.);`)});
}
function ultraLight(){
    initUltra();sky.material=ultraSky;
    ultraU.uWarm.value.copy(sun.color).multiplyScalar([1,.96,.26][graphics.light]);
    for(const [key,name] of [['uAir','air'],['uWater','water'],['uFinish','finish'],['uFlora','flora'],['uSoft','sun']])ultraU[key].value=Number(graphics[name]!==false);
    if(graphics.sun){
        sun.intensity*=[1.07,1.045,1.02][graphics.light];ambient.intensity*=1.13;
        ambient.groundColor.lerp(linearColor([0xd7b887,0xeca676,0x7f85a6][graphics.light]),.43);
        ambient.color.lerp(linearColor([0xabd5ff,0xaac7f2,0xa4bfff][graphics.light]),.49);
    }
    if(graphics.air)scene.fog.color.lerp(ultraU.uWarm.value,graphics.light===1?.19:.075);
    if(sceneStats.mountain)scene.fog.density=.00066;
    if(graphics.range&&quality!=='eco')scene.fog.density*=.74;
    if(grassBlades)grassBlades.visible=graphics.flora;
    if(world)for(const obj of world.children){
        const {nearCount,nearVertices}=obj.userData;
        if(nearCount!==undefined)obj.count=graphics.range?obj.instanceMatrix.count:nearCount;
        if(nearVertices!==undefined)obj.geometry.setDrawRange(0,graphics.range?Infinity:nearVertices);
    }
    lastMirror=-Infinity;
}
function ultraFrame(now){
    if(!reduceMotion)ultraU.uTime.value=now*.001;
    refreshMirror(now);
}
function clearUltraWorld(){
    grassBlades=null;shore=[];
    if(pool.value)pool.value.y=0;
    if(mirror&&(!graphics.ultra||quality==='eco')){mirror.dispose();mirror=mirrorEye=mirrorSky=mirrorScene=null;reflected.value=highNoise;}
}
function releaseUltra(){strataMap?.dispose();strataMap=null;resetSoles();releaseFilm();mirror?.dispose();ultraSky?.dispose();}
