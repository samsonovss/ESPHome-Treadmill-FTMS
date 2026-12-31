// Sport Scenic World V120 · instancing
function createBatcher(){
    const batches={};
    let far=false;
    const dummy=new T.Object3D();
    const colors=new Map();
    function add(
        shape,
        x,y,z,
        sx,sy,sz,
        color,
        angle=0,blade=false,rise=0
    ){
        if(!batches[shape]){
            batches[shape]=[];
        }
        dummy.position.set(x,y,z);
        dummy.rotation.set(0,angle,0);
        dummy.scale.set(sx,sy,sz);
        dummy.updateMatrix();
        if(rise)dummy.matrix.elements[1]=rise; // row follows the sampled grade
        batches[shape].push({
            matrix:dummy.matrix.clone(),
            color,far,blade
        });
    }
    function finish(group,cx,cz){
        let total=0;
        for(const shape of Object.keys(batches)){
            const list=batches[shape];
            // Store outlying instances at the end so changing the distance is
            // a draw-count update, not another terrain bake or GPU upload.
            const extra=list.reduce((n,item)=>n+Number(item.far),0);
            if(extra)list.sort((a,b)=>a.far-b.far);
            const mesh=new T.InstancedMesh(
                geometryLibrary[shape],
                highMode&&highMats[shape]|| (shape==='glow'?materials.glow:materials.object),
                list.length
            );
            for(let i=0;i<list.length;i++){
                const item=list[i];
                mesh.setMatrixAt(
                    i,
                    item.matrix
                );
                if(!colors.has(item.color)){
                    colors.set(
                        item.color,
                        linearColor(item.color)
                    );
                }
                mesh.setColorAt(
                    i,
                    colors.get(item.color)
                );
            }
            mesh.instanceMatrix.needsUpdate=true;
            if(mesh.instanceColor){
                mesh.instanceColor.needsUpdate=true;
            }
            mesh.frustumCulled=false;
            if(extra)mesh.userData.nearCount=list.length-extra;
            if(highMode&&highMats[shape]){
                if(highMats[shape].alphaTest){
                    mesh.customDepthMaterial=highDepth[shape];
                    if(graphics.ultra)dressPlant(mesh,shape,cx,cz,list);
                }
                mesh.userData.noCast=shape==='grassTuft'||shape==='farCrown'||shape==='farFir';
            }
            const rosette=shape==='fern'||shape==='sedge';
            const row=cropTiles.has(shape);
            if(rosette||row){
                mesh.material=materials.object.clone();mesh.material.side=T.DoubleSide;
                if(row){mesh.material.map=cropTiles.get(shape);mesh.material.alphaTest=.39;}
                mesh.userData.ownedMaterial=mesh.userData.noMirror=mesh.userData.noCast=true;
            }
            if(enhanced&&(rosette||row||shape==='crown'||shape==='grassTuft'||shape==='leaf'))fadeUnderstorey(mesh,shape==='grassTuft');
            group.add(mesh);
            total+=list.length;
        }
        return total;
    }
    return {add,finish,outer(value){far=value;}};
}
