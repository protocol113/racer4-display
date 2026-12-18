import { getQuickJS } from "quickjs-emscripten";
import { layer, frames } from "../web/engine.js";
export const guide = `Write JavaScript defining function pixel(x,y,t,ctx) returning [r,g,b] in 0..255, #rrggbb or null for transparent. Optional function frame(t,index) runs once before each frame; use global variables for state. t is loop phase [0,1), x=0..38 spine from tail to nose, x=39 and 40 are paired arms A/B. y=0..12. ctx={u,v,arm,group,index,seconds}, u=x/38 or 1-y/12 for arms, v=y/12. params contains your JSON controls. Helpers: TAU, sin(turns), cos(turns), clamp(value,min=0,max=1), mix(a,b,f), blend(rgb,rgb,f), hsv(h,s=1,v=1) with hue in turns, noise(integer), pulse(distance,width). JavaScript supports loops, functions, state and Math. No IO, network or timers. Use deterministic math. Budget 3 seconds, 32 MiB. Bakes editable Paint frames; use script again to modify source. Example: function pixel(x,y,t,c){return hsv(c.u-t,1,0.1+0.9*pulse(c.u-0.5-0.4*sin(t),0.12))}`;
export async function bake(p, source, params = {}, seed = 1) {
  if (typeof source !== "string" || source.length > 24000)
    throw Error("Provide up to 24000 characters of JavaScript");
  if (
    !Number.isSafeInteger(seed) ||
    !Number.isFinite(p.seconds) ||
    !Number.isInteger(p.fps)
  )
    throw Error("Invalid seed or timing");
  const vm = (await getQuickJS()).newContext();
  const until = Date.now() + 3000;
  vm.runtime.setMemoryLimit(32 * 1024 * 1024);
  vm.runtime.setMaxStackSize(512 * 1024);
  vm.runtime.setInterruptHandler(() => Date.now() > until);
  const count = frames(p);
  const script = `"use strict";
const params=${JSON.stringify(params)}, TAU=2*Math.PI,sin=v=>Math.sin(v*TAU),cos=v=>Math.cos(v*TAU),
clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,f)=>a+(b-a)*clamp(f),
blend=(a,b,f)=>a.map((v,i)=>mix(v,b[i],f)),pulse=(d,w)=>Math.exp(-((d/w)**2)),
noise=i=>{let n=Math.imul(i^(${seed}),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296},
hsv=(h,s=1,v=1)=>[0,4,2].map(i=>255*v*mix(1,clamp(Math.abs(((h-Math.floor(h))*6+i)%6-3)-1),s));
let randomIndex=0;Math.random=()=>noise(++randomIndex);
${source}
function draw(index){
const t=index/${count};
if(typeof frame==='function')frame(t,index);
let result={};
for(let y=0;y<13;y++)for(let x=0;x<41;x++){
const arm=x>=39;
let c=pixel(x,y,t,{arm,group:arm?(x===39?'A':'B'):'spine',u:arm?1-y/12:x/38,v:y/12,index,seconds:t*${p.seconds}});
if(c==null)continue;
if(Array.isArray(c)&&c.length===3&&c.every(Number.isFinite))c='#'+c.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
if(typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))throw Error('Bad pixel at '+[index,x,y]);
result[42*y+x]=c;
}return JSON.stringify(result)}
`;
  function run(code) {
    const r = vm.evalCode(code);
    if (r.error) {
      const info = vm.dump(r.error);
      r.error.dispose();
      throw Error("Script: " + (info?.message || info));
    }
    try {
      return vm.getString(r.value);
    } finally {
      r.value.dispose();
    }
  }
  try {
    run(script + '\n;""');
    const l = layer("Paint", {
      name: "Script",
      cells: {},
      cels: {},
      script: { source, params, seed },
    });
    for (let i = 0; i < count; i++) {
      const cells = JSON.parse(run("draw(" + i + ")"));
      if (i === 0) l.cells = cells;
      else l.cels[Math.round((i * 10000) / count)] = cells;
    }
    return l;
  } finally {
    vm.dispose();
  }
}
