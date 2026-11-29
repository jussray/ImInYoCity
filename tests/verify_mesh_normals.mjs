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

const hs=source.indexOf('function humanoid('),he=source.indexOf('const skyTrail=',hs);
const {humanoid}=new Function(source.slice(start,end)+source.slice(hs,he)+';return {humanoid};')();
for(const angle of [0,.7,Math.PI]){
 const m=new Mesh();
 assert.equal(typeof m.chamferedBox,'function','rounded near-character geometry must exist');
 m.chamferedBox(2,1,3,2,2,2,angle,C.stone);
 assert.ok(m.count()>36&&m.count()<=192,'bounded chamfered mesh budget');
 for(let i=0;i<m.data.length;i+=10){
  const [x,y,z,nx,ny,nz]=m.data.slice(i,i+6);
  assert.ok(m.data.slice(i,i+10).every(Number.isFinite));
  assert.ok((x-2)*nx+(y-2)*ny+(z-3)*nz>.5,'chamfered normals face outward');
 }
 const close=new Mesh(),far=new Mesh();
 humanoid(close,0,0,0,C.jacket,C.skin,angle,0,1,0);
 humanoid(far,0,0,0,C.jacket,C.skin,angle,0,.65,0);
 assert.ok(close.count()>far.count()&&close.count()<=2000,'hero detail and low-cost crowd');
 assert.equal(far.count(),324,'crowd retains existing geometry budget');
}
console.log('Near-character geometry and crowd budget verified');

const cs=source.indexOf('function trafficCar('),ce=source.indexOf('const skyTrail=',cs);
assert.ok(cs>=0&&ce>cs,'traffic mesh function must exist');
const {trafficCar}=new Function(source.slice(start,end)+source.slice(cs,ce)+';return {trafficCar};')();
const carNear=new Mesh(),carFar=new Mesh();
trafficCar(carNear,0,0,C.blue,true);trafficCar(carFar,0,0,C.blue,false);
assert.ok(carNear.count()>carFar.count()&&carNear.count()<600,'traffic detail stays bounded');
for(let i=0;i<carNear.data.length;i+=10){
 assert.ok(carNear.data.slice(i,i+10).every(Number.isFinite));
 assert.ok(Math.abs(carNear.data[i])<1.8&&carNear.data[i+1]>=0&&carNear.data[i+1]<=1.6&&Math.abs(carNear.data[i+2])<1,'vehicle retains its lane envelope');
}
console.log('Traffic near/far geometry budget verified');

// First 36 vertices are the chassis, next 30 are the five roof/glass faces.
for(let i=36*10;i<66*10;i+=10){const [x,y,z,nx,ny,nz]=carNear.data.slice(i,i+6);assert.ok(x*nx+(y-.96)*ny+z*nz>0,'cabin faces point outward');}

const shadowStart=source.indexOf('function sceneContactShadow('),shadowEnd=source.indexOf('function compile(',shadowStart);
assert.ok(shadowStart>=0&&shadowEnd>shadowStart,'contact shadow data must exist');
const shadow=new Function(source.slice(shadowStart,shadowEnd)+';return sceneContactShadow;')();
assert.equal(shadow(3,0,4,0,true).join(','),'3,0,4,1');
assert.equal(shadow(3,7,4,6,true)[3],1-1/3);
assert.equal(shadow(3,9,4,6,true)[3],0);
assert.equal(shadow(3,0,4,0,false)[3],0);
assert.ok(source.includes('uniform vec4 uContactShadow;')&&source.includes('gl.uniform4fv(shader.contactShadow,sceneContactShadow('));
assert.ok(source.includes('gl.uniform1f(shader.staticScene,1)')&&source.includes('gl.uniform1f(shader.staticScene,0)'));
assert.ok(source.includes('lit*=1.0-contact*0.42;')&&source.includes('lit=mix(lit,wet,roadMask*.68);'));
console.log('Contact shadow, material shader and static/dynamic binding verified');

const {movementGait}=new Function(source.slice(start,end)+source.slice(hs,he)+';return {movementGait};')();
assert.equal(movementGait(2,1,0,.1,false).walk,2);
assert.ok(movementGait(2,1,0,.1,false).gait<1);
assert.equal(movementGait(2,0,1,.1,true).walk,2);
assert.ok(movementGait(2,0,.6,.1,false).walk>2);
const idlePose=new Mesh(),stridePose=new Mesh();
humanoid(idlePose,0,0,0,C.jacket,C.skin,0,Math.PI/16,1,0);
humanoid(stridePose,0,0,0,C.jacket,C.skin,0,Math.PI/16,1,1);
assert.equal(idlePose.count(),stridePose.count());
assert.ok(stridePose.data.some((v,i)=>i%10>=3&&i%10<=5&&Math.abs(v-idlePose.data[i])>.05),'walking rotates actual limb normals');
for(let i=0;i<stridePose.data.length;i+=10){
 const n=Math.hypot(...stridePose.data.slice(i+3,i+6));
 assert.ok(Math.abs(n-1)<.00001,'articulated normals remain unit length');
}
console.log('Articulated gait and actual-distance motion verified');

const movingCar=new Mesh();
trafficCar(movingCar,0,0,C.blue,true,.37);
assert.equal(movingCar.count(),carNear.count(),'motion does not add geometry');
assert.ok(movingCar.data.some((v,i)=>i%10===1&&Math.abs(v-carNear.data[i])>.005),'suspension moves the chassis');
assert.ok(movingCar.data.slice(660,900).some((v,i)=>Math.abs(v-carNear.data[660+i])>.01),'wheels rotate');
assert.ok(movingCar.data.every(Number.isFinite));
console.log('Vehicle wheel rotation and bounded suspension geometry verified');

const faceStart=source.indexOf('function characterDetails('),faceEnd=source.indexOf('const skyTrail=',faceStart);
assert.ok(faceStart>=0&&faceEnd>faceStart,'face geometry must exist');
const {characterDetails}=new Function(source.slice(start,end)+source.slice(faceStart,faceEnd)+';return {characterDetails};')();
const faceOpen=new Mesh(),faceBlink=new Mesh(),faceTurned=new Mesh(),faceFar=new Mesh();
characterDetails(faceOpen,0,0,0,0,1,C.skin,C.jacket,1);
characterDetails(faceBlink,0,0,0,0,1,C.skin,C.jacket,4.25);
characterDetails(faceTurned,0,0,0,Math.PI/2,1,C.skin,C.jacket,1);
characterDetails(faceFar,0,0,0,0,.65,C.skin,C.jacket,1);
assert.ok(faceOpen.count()>0&&faceOpen.count()<=600);
assert.equal(faceOpen.count(),faceBlink.count());
assert.equal(faceFar.count(),0);
assert.ok(faceOpen.data.some((v,i)=>i%10===1&&Math.abs(v-faceBlink.data[i])>.01),'blink moves eyelid geometry');
for(let i=0;i<faceOpen.data.length;i+=10){
 assert.ok(faceOpen.data.slice(i,i+10).every(Number.isFinite));
 assert.ok(Math.abs(faceTurned.data[i]+faceOpen.data[i+2])<.00001);
 assert.ok(Math.abs(faceTurned.data[i+2]-faceOpen.data[i])<.00001);
}
assert.ok(source.includes('characterDetails(m,player.x,player.y,player.z,player.heading'));
console.log('Near-character facial and clothing details, blink and heading verified');

const streetStart=source.indexOf('function addPhillyStreetDetail('),streetEnd=source.indexOf('function makeCity(',streetStart);
assert.ok(streetStart>=0&&streetEnd>streetStart,'street detail geometry is missing');
const streetDetail=new Function(source.slice(start,end)+source.slice(streetStart,streetEnd)+';return addPhillyStreetDetail;')();
const phillyStreet=new Mesh();const streetPieces=streetDetail(phillyStreet);
assert.ok(streetPieces>=100&&streetPieces<=900,'bounded street ornament count');
assert.equal(phillyStreet.count(),streetPieces*6);
for(let i=0;i<phillyStreet.data.length;i+=10){
 const [x,y,z,nx,ny,nz]=phillyStreet.data.slice(i,i+6);
 assert.ok(x>=-43&&x<=43&&z>=-67&&z<=67,'street bounds');
 assert.ok(y>=.025&&y<=.045,'paint height');
 assert.ok(Math.abs(nx)<.00001&&ny>.999&&Math.abs(nz)<.00001,'paint winding');
}
const facadeStart=source.indexOf('function addPhillyFacadeDetail('),facadeEnd=source.indexOf('function building(',facadeStart);
assert.ok(facadeStart>=0&&facadeEnd>facadeStart,'facade function exists');
const facadeDetail=new Function(source.slice(start,end)+source.slice(facadeStart,facadeEnd)+';return addPhillyFacadeDetail;')();
const rowFacade=new Mesh(),towerFacade=new Mesh();
const rowPieces=facadeDetail(rowFacade,0,0,5,5,6,C.brick,'row'),towerPieces=facadeDetail(towerFacade,0,0,5,5,28,C.blue,'tower');
assert.ok(rowPieces>=6&&towerPieces>rowPieces&&towerPieces<=80,'facade budget');
assert.equal(rowFacade.count(),rowPieces*36);
assert.equal(towerFacade.count(),towerPieces*36);
for(let i=0;i<towerFacade.data.length;i+=10){
 assert.ok(towerFacade.data.slice(i,i+10).every(Number.isFinite),'finite cladding');
 assert.ok(Math.abs(towerFacade.data[i])<=2.60&&Math.abs(towerFacade.data[i+2])<=2.60,'cladding stays inside existing camera tolerance');
}
assert.ok(source.includes('addPhillyStreetDetail(m);')&&source.includes('addPhillyFacadeDetail(m,x,z,w,d,h,color,kind);'),'scene binding');
console.log('Philadelphia street markings and facade geometry verified');

const lensStart=source.indexOf('function advanceCameraRig('),lensEnd=source.indexOf('function renderer(',lensStart);
assert.ok(lensStart>=0&&lensEnd>lensStart,'camera rig transition exists');
const advance=new Function(source.slice(start,end)+source.slice(lensStart,lensEnd)+';return advanceCameraRig;')();
const ground={dist:8.2,rise:2.5,aim:2,fov:67},air={dist:13,rise:4.6,aim:2.1,fov:74};
const half=advance(ground,air,.1);
assert.ok(half.dist>ground.dist&&half.dist<air.dist);
const full=advance(ground,air,.2),split=advance(half,air,.1);
for(const k of Object.keys(air))assert.ok(Math.abs(full[k]-split[k])<1e-10,'transition independent of frame splitting');
assert.equal(advance(null,air,.1).fov,74);
assert.equal(advance(ground,air,0).dist,ground.dist);
assert.ok(source.includes('camPos=visibleCamera(aim,smoothed)')&&source.includes('perspective(deg(cameraRigState.fov)'));
console.log('Smooth frame-rate independent camera transitions verified');

const waterStart=source.indexOf('function addPhillyWater('),waterEnd=source.indexOf('function makeCity(',waterStart);
assert.ok(waterStart>=0&&waterEnd>waterStart,'water mesh function exists');
const water=new Function(source.slice(start,end)+source.slice(waterStart,waterEnd)+';return addPhillyWater;')();
const riverMesh=new Mesh();water(riverMesh);
assert.equal(riverMesh.count(),6);
for(let i=0;i<riverMesh.data.length;i+=10){
 const [x,y,z,nx,ny,nz]=riverMesh.data.slice(i,i+6);
 assert.ok(x>=47.5&&x<=72.5&&z>=-120&&z<=120);
 assert.equal(y,-.13);assert.equal(ny,1);assert.equal(riverMesh.data[i+9],-2);
}
assert.ok(source.includes('vWater=step(aGlow,-1.5)')&&source.includes('vGlow=max(aGlow,0.0)'));
assert.ok(source.includes('gl.uniform1f(shader.waterTime,state.time)')&&source.includes('lit=mix(lit,river,waterMask)'));
console.log('Waterfront material tag, footprint and animation binding verified');
