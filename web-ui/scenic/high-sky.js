// Keep the original material intact when switching styles. Static, direction-locked sky.
let highSky=null,stableSky=null;
const highRigs=[
    [0x1664ac,0xe3f2f2,0xa6c5dc,0xffefcf,0xc0ddff,0xa7ac89,1.49,.68,.77,0xfff9ed],
    [0x364973,0xffbd83,0xd39881,0xffa45b,0xcddeff,0xb68b7c,2.38,.54,.32,0xffcb96],
    [0x061631,0x596c99,0x3a537a,0x9ec2ff,0x9bbbf9,0x6a7590,.55,.39,.61,0x7183aa]
];
function selectSky(){
    if(!stableSky)stableSky=sky.material;
    if(!highMode){sky.material=stableSky;return;}
    initHigh();
    if(!highSky){
        const u=stableSky.uniforms;
        highSky=new T.ShaderMaterial({depthWrite:false,side:T.BackSide,uniforms:{...u,vapour:{value:highNoise},cloudTint:{value:new T.Color()}},
            vertexShader:stableSky.vertexShader,fragmentShader:`
            varying vec3 direction;
            uniform vec3 upper,lower,sunDirection,hySun,cloudTint;
            uniform float hyMode;
            uniform sampler2D vapour;
            void main(){
              vec3 d=normalize(direction);
              float glow=max(dot(d,sunDirection),0.);
              float h=max(d.y,0.);
              vec3 c=mix(lower,upper,1.-exp(-h*4.3));
              vec2 q=d.xz/(h+.063)*vec2(.007,.012);
              float v=texture2D(vapour,q).g*.52+texture2D(vapour,q*2.35).b*.26+texture2D(vapour,q*5.4).g*.15+texture2D(vapour,q*12.).b*.07;
              float clouds=smoothstep(.49,.69,v)*smoothstep(0.,.16,h);
              c=mix(c,cloudTint*(.66+.36*smoothstep(.47,.67,v)),clouds*.82);
              c+=hySun*(pow(glow,9.)*.125+pow(glow,92.)*.43+pow(glow,800.)*.94+smoothstep(.9996,.99982,glow)*1.4)*(1.-clouds*.66);
              if(hyMode>2.5)c+=vec3(.35)*smoothstep(.98,1.,texture2D(vapour,d.xz/(h+.05)*.72).g)*smoothstep(.09,.48,h)*(1.-clouds);
              gl_FragColor=vec4(c,1.);
              #include <encodings_fragment>
            }`});
    }
    sky.material=highSky;
}
function tuneHighLight(rig,dir){
    extraClouds.visible=false;
    highSky.uniforms.cloudTint.value.copy(linearColor(rig[9]));
    highSun.value.copy(dir);highHaze.value.copy(linearColor(rig[1]));
    scene.fog.color.copy(linearColor(rig[2]));
    scene.fog.density=sceneStats.habitat==='mountain'?.00069:quality==='eco'?.008:.00465;
}
