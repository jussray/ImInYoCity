import fs from 'node:fs';
const source=fs.readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
function extract(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<i)throw Error("Missing source anchor "+a);return s.slice(i,j);}
function check(code,pre){return new Function(pre+code+`const road=[],walk=[];streetSurface({plane:(...a)=>road.push(a)});sidewalkJoints({plane:(...a)=>walk.push(a)},0,0);if(road.length<2500||road.length>8000||walk.length!==16||road.some(p=>p.slice(0,5).some(n=>!Number.isFinite(n))||p[2]<=0||p[3]<=0||p[4]<.01||p[4]>.04)||walk.some(p=>p[4]<=.05||p[4]>.06))throw Error(JSON.stringify({road:road.length,walk:walk.length}));return {roadPlanes:road.length,sidewalkPlanes:walk.length,deterministic:JSON.stringify(road)===JSON.stringify((()=>{const a=[];streetSurface({plane:(...p)=>a.push(p)});return a;})())};`)();}
const result=check(extract(source,'// BEGIN playable street surface v1','// END playable street surface v1'),extract(source,'const clamp','class Mesh'));
if(!result.deterministic||!source.includes('streetSurface(m);')||!source.includes('sidewalkJoints(m,x,z);'))throw Error('Street surface not deterministic or wired');
console.log(JSON.stringify(result));
