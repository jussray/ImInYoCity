import fs from 'node:fs';
const source=fs.readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
function check(src){
 const vertex=src.match(/const vs=`([\s\S]*?)`;/)?.[1]||"",frag=src.match(/const fs=`([\s\S]*?)`;/)?.[1]||"";
 const varying=s=>[...s.matchAll(/varying\s+(\w+)\s+(\w+);/g)].map(m=>m[1]+":"+m[2]).sort();
 if(!vertex.includes("vWorld=aPos")||JSON.stringify(varying(vertex))!==JSON.stringify(varying(frag))||!frag.includes("normalize(vNormal")||!frag.includes("uniform vec3 uCamera")||!frag.includes("float highlight=pow")||!frag.includes("float grazing=pow")||!frag.includes("float fog=clamp")||!frag.includes("max(vEmission,0.0)*.79")||!src.includes("gl.uniform3fv(shader.camera,camPos)")||!src.includes("gl.getUniformLocation(p,'uCamera')"))throw Error("Missing per-fragment lighting or linked interface");
 return {varyings:varying(frag).length,lighting:"directional+sky+bounded highlights+height haze",emissionPreserved:true};
}
console.log(JSON.stringify(check(source)));
