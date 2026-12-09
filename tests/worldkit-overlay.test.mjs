import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
function fixture(){const overlays={journal:true,pause:true};const state={started:true,paused:false};let resets=0;const keys=new Set(['w']);const $=id=>({classList:{contains:()=>overlays[id],add:()=>{overlays[id]=true;},remove:()=>{overlays[id]=false;},toggle:()=>{overlays[id]=!overlays[id];}}});const c=vm.createContext({state,$,keys,resetPointerInputs:()=>resets++});const section=source.slice(source.indexOf('function openJournal('),source.indexOf('function start(withAudio)'));const helper=source.match(/function syncOverlayPause\(\)\{[^\n]+\}/)?.[0]??'';vm.runInContext(helper+'\n'+section,c);return {state,overlays,keys,c,resets:()=>resets};}
test('journal clears held input and pauses',()=>{const f=fixture();f.c.openJournal();assert.equal(f.state.paused,true);assert.equal(f.keys.size,0);assert.equal(f.resets(),1);});
test('closing one overlay cannot resume through another',()=>{const f=fixture();f.c.openJournal();f.c.pause();f.c.closeJournal();assert.equal(f.state.paused,true);assert.equal(f.overlays.pause,false);f.c.pause();assert.equal(f.state.paused,false);});
test('opening journal from pause preserves pause on journal close',()=>{const f=fixture();f.c.pause();f.c.openJournal();f.c.closeJournal();assert.equal(f.state.paused,true);f.c.pause();assert.equal(f.state.paused,false);});
