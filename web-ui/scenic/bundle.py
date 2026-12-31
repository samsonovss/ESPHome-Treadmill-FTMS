"""Offline V120 bundle. The versioned payload may also be served as a static JS file."""
from pathlib import Path
import hashlib
root=Path(__file__).parent
parts=['display','projection','geography','terrain','materials','instancing','roads','road-match','road-detail','vegetation','buildings','furniture','hybrid-habitat','region-flora','landscape','infrastructure','hybrid-surfaces','hybrid-light','region-buildings','hybrid-buildings','hybrid-flora','high-materials','high-flora','high-sky','ultra-water','ultra-finish','ultra-light','ultra-flora','ultra-film','ultra-props','ultra-mountain','runner-model','runner-motion','camera','optimization','runtime']
def pack():
    # r128 WebGLAnimation.dispose needs a frame scheduler in a dedicated worker too.
    code='(function(window){\n'
    for name,file,sha in [('three','three.min.js','9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2'),('osmtogeojson','osmtogeojson.js','663bb5bbae47d5d12bff9cf1c87b8f973e85fab4b1f83453810aae99add54592')]:
        blob=(root/'vendor'/file).read_bytes()
        if hashlib.sha256(blob).hexdigest()!=sha:raise ValueError(file)
        code+='/* '+(root/'vendor'/(name+'.LICENSE')).read_text()+' */\n'+blob.decode()+'\n;\n'
    code+='''(()=>{ "use strict"; const window=self;\n'''+(root.parent/'route-motion.js').read_text()+'\n'+(root/'stream.js').read_text()+'''\nwindow.ScenicV120=function({host,geom,profile,state,lite,fail,ready,stats,mini,reduceMotion,settings}){\n'''
    code+='\n'.join((root/(file+'.js')).read_text() for file in parts)
    code+='\n};\n'+(root/'worker.js').read_text()+'\n})();\n}).call(self,self);\n'
    return code.encode()
