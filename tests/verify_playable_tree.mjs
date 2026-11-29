// Run: node tests/verify_playable_tree.mjs
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
function extract(src,a,b){const i=src.indexOf(a),j=src.indexOf(b,i+a.length);if(i<0||j<=i)throw Error("Missing anchor "+a);return src.slice(i,j);}
function check(result,expectedCalls){const {data,randomCalls}=result;const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],colors=new Set();let sloped=0;for(let i=0;i<data.length;i+=10){const v=data.slice(i,i+10);if(v.length!==10||v.some(n=>!Number.isFinite(n)))throw Error("Invalid vertex");for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[k]);max[k]=Math.max(max[k],v[k]);}if(Math.abs(Math.hypot(...v.slice(3,6))-1)>1e-5)throw Error("Degenerate face");if(v.slice(3,6).filter(n=>Math.abs(n)>.12).length>=2)sloped++;colors.add(v.slice(6,9).join(","));}const vertices=data.length/10;if(vertices<900||vertices>1600||colors.size<6||sloped<600||min[1]<-.001||max[1]<4.6||max[1]>6.2||Math.max(Math.abs(min[0]),Math.abs(max[0]),Math.abs(min[2]),Math.abs(max[2]))>2.4||randomCalls!==expectedCalls)throw Error(JSON.stringify({vertices,colors:colors.size,sloped,min,max,randomCalls}));return {vertices,colors:colors.size,sloped,bounds:[min,max],randomCalls};}
const prefix=extract(source,"const clamp","// Deterministic collision volumes");
const tree=extract(source,'// BEGIN playable street tree v1',"\nfunction streetlamp");
const run=()=>new Function(prefix+'\n'+tree+'\n'+"const m=new Mesh();tree(m,0,0,1);return {data:m.data,randomCalls:0};")();
const a=run(),b=run();if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Nondeterministic tree');
console.log(JSON.stringify(check(a,0)));
