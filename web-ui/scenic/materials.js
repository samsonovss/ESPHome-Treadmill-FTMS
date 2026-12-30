// Sport Scenic World V120 · materials
let renderer=null;

let scene=null;

let camera=null;

let sky=null;

let sun=null;

let ambient=null;

let clouds=null;

let world=null;

let groundTexture=null;

let groundCanvas=null;

let worldCenter=null;

let worldDirty=true;



let heading=null;

let lastFrame=0;

let lastFPS=0;

let fps=0;

let frames=0;

let raf=0;



let frameClock=0;

let sceneStats={};

const geometryLibrary={};

const materials={};

function linearColor(hex){
    return new T.Color(hex).convertSRGBToLinear();
}

function initEngine(){
    if(sceneReady) return;
    if(!T){
        throw new Error(
            "Библиотека Three.js не загружена"
        );
    }
    renderer=new T.WebGLRenderer({
        ...(host.canvas?{canvas:host.canvas}:{}),
        antialias:false,
        alpha:false,
        preserveDrawingBuffer:false,
        powerPreference:"default"
    });
    renderer.outputEncoding=T.sRGBEncoding;
    renderer.shadowMap.enabled=false;
    if(!workerMode)host.appendChild(renderer.domElement);
    scene=new T.Scene();
    scene.fog=new T.FogExp2(
        linearColor(0xc7e1ef),
        .008
    );
    camera=new T.PerspectiveCamera(
        72,
        1,
        .15,
        1100
    );
    ambient=new T.HemisphereLight(
        0xfff5df,
        0xb0bd97,
        .90
    );
    scene.add(ambient);
    sun=new T.DirectionalLight(
        0xffedce,
        1.03
    );
    sun.position.set(-90,125,-60);
    scene.add(sun);
    geometryLibrary.box=
        new T.BoxGeometry(1,1,1);
    geometryLibrary.leaf=
        new T.IcosahedronGeometry(1,0);
    geometryLibrary.round=
        new T.DodecahedronGeometry(1,0);
    geometryLibrary.pine=
        new T.ConeGeometry(1,1,7);
    geometryLibrary.trunk=
        new T.CylinderGeometry(.70,1,1,6);
    materials.object=
        new T.MeshLambertMaterial({
            color:0xffffff
        });
    materials.building=
        new T.MeshLambertMaterial({
            vertexColors:true,
            side:T.DoubleSide
        });
    createSky();
    createClouds();
    applyLighting();
    resizeEngine();
    renderer.domElement.addEventListener('webglcontextlost', lost);
    sceneReady=true;
}
function createSky(){
    const geometry=new T.SphereGeometry(
        750,28,14
    );
    const material=new T.ShaderMaterial({
        depthWrite:false,
        side:T.BackSide,
        uniforms:{
            upper:{
                value:linearColor(0x398ed8)
            },
            lower:{
                value:linearColor(0xe1f2fc)
            },
            sunDirection:{
                value:new T.Vector3(
                    .55,.38,-.7
                ).normalize()
            }
        },
        vertexShader:`
            varying vec3 direction;
            void main(){
                direction=position;
                gl_Position=
                    projectionMatrix*
                    modelViewMatrix*
                    vec4(position,1.0);
            }
        `,
        fragmentShader:`
            varying vec3 direction;
            uniform vec3 upper;
            uniform vec3 lower;
            uniform vec3 sunDirection;
            void main(){
                vec3 d=normalize(direction);
                float h=clamp(
                    d.y*1.35,
                    0.0,
                    1.0
                );
                vec3 color=mix(
                    lower,
                    upper,
                    pow(h,.55)
                );
                float glow=max(
                    dot(d,sunDirection),
                    0.0
                );
                color+=vec3(1.0,.82,.50)*
                       pow(glow,25.0)*.27;
                color+=vec3(1.0,.94,.72)*
                       pow(glow,900.0)*.9;
                gl_FragColor=vec4(color,1.0);
                #include <encodings_fragment>
            }
        `
    });
    sky=new T.Mesh(geometry,material);
    sky.renderOrder=-20;
    scene.add(sky);
}

function createClouds(){
    const random=rndFactory(511);
    const geometry=new T.IcosahedronGeometry(1,0);
    const material=new T.MeshBasicMaterial({
        color:0xffffff,
        fog:false
    });
    clouds=new T.InstancedMesh(
        geometry,
        material,
        60
    );
    const dummy=new T.Object3D();
    let i=0;
    for(let c=0;c<12;c++){
        const a=random()*TAU;
        const r=230+random()*200;
        const x=Math.cos(a)*r;
        const z=Math.sin(a)*r;
        const y=60+random()*75;
        for(let j=0;j<5;j++){
            dummy.position.set(
                x+j*11,
                y+random()*6,
                z+random()*10
            );
            dummy.scale.set(
                14+random()*18,
                5+random()*8,
                12+random()*12
            );
            dummy.updateMatrix();
            clouds.setMatrixAt(i++,dummy.matrix);
        }
    }
    clouds.frustumCulled=false;
    scene.add(clouds);
}

function applyLighting(){
    if(!scene) return;
    sun.position.set(
        -90,
        sunset?33:125,
        -60
    );
    sun.color.setHex(
        sunset?0xffb26b:0xffedce
    );
    ambient.color.setHex(
        sunset?0xffd9c1:0xfff5df
    );
    ambient.intensity=sunset?.76:.90;
    scene.fog.color.copy(
        linearColor(
            sunset?0xe1b69f:0xc7e1ef
        )
    );
    scene.fog.density=
        quality==="eco"?.011:.008;
    const uniforms=sky.material.uniforms;
    uniforms.upper.value.copy(
        linearColor(
            sunset?0x786ca5:0x398ed8
        )
    );
    uniforms.lower.value.copy(
        linearColor(
            sunset?0xffc595:0xe1f2fc
        )
    );
    uniforms.sunDirection.value.set(
        .55,
        sunset?.14:.38,
        -.7
    ).normalize();
    clouds.material.color.copy(
        linearColor(
            sunset?0xffd0be:0xfffdf6
        )
    );
}
