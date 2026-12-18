import { call } from "./tools.js";
export const source = `// Soft twin scanners cross over a violet ribbon.
function pixel(x,y,t,c){
 const phase=c.group==='B'?0.5:0;
 const head=0.5+0.46*sin(t*params.speed+phase);
 const ribbon=0.5+0.29*sin(c.u*1.6-t);
 const glow=pulse(c.u-head,params.width);
 const intensity=c.arm ? 0.13+0.86*glow : pulse(c.v-ribbon,0.21)*(0.3+0.7*glow);
 const tint=blend([56,12,152],params.tint,glow);
 return tint.map(v=>v*intensity);
}`;
export async function demo(run = call) {
  const id = "tidal-crossing";
  await run("create", {
    id,
    seconds: 5,
    level: 85,
    layers: [
      {
        type: "Gradient",
        name: "Midnight",
        colors: ["#09124a", "#261050", "#001833"],
      },
    ],
  });
  await run("script", {
    id,
    revision: 1,
    name: "Twin scanners",
    source,
    params: { speed: 1, width: 0.17, tint: [0, 255, 230] },
  });
  await run("layer", {
    id,
    revision: 2,
    index: 0,
    op: "edit",
    values: { blend: "Screen" },
  });
  await run("keyframes", {
    id,
    revision: 3,
    index: 0,
    property: "opacity",
    points: [
      [0, 90],
      [0.5, 100],
      [1, 90],
    ],
  });
  return run("inspect", { id });
}
