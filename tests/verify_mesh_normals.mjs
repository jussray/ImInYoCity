import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
const start=source.indexOf('const clamp =');
const end=source.indexOf('// Deterministic collision volumes');
assert.ok(start>=0 && end>start);
const {Mesh,C}=new Function(source.slice(start,end)+';return {Mesh,C};')();
for(const angle of [null,0,.7,Math.PI]){
 const m=new Mesh();
 if(angle===null)m.box(0,0,0,2,2,2,C.stone);else m.rotatedBox(0,0,0,2,2,2,angle,C.stone);
 for(let i=0;i<m.data.length;i+=10){
  const [x,y,z,nx,ny,nz]=m.data.slice(i,i+6);
  assert.ok(x*nx+(y-1)*ny+z*nz>.99,'box normals must point outward');
 }
}
console.log('Outward world and avatar normals verified');
