import {GifWriter} from '../web/encoder.js';
import {writeFile} from 'node:fs/promises';
const data=new Uint8Array(65536),w=new GifWriter(data,42,13,{palette:[0,0x900008,0x009020,0x141450,0x401040,0x383838,0x080808,0x101010]});
// A violet reference frame, then samples zero through twelve from root to tip.
for(let i=-1;i<13;i++){
 const frame=new Uint8Array(546);
 for(let y=0;y<13;y++){
 for(let x=0;x<39;x++) frame[42*y+x]=i<0?4:Math.abs(x-3*i)<2?3:0;
 if(i<0||12-y===i){frame[42*y+39]=i<0?4:1;frame[42*y+40]=i<0?4:2;}
 }
 for(let j=0;j<5;j++)w.addFrame(0,0,42,13,frame,{delay:20});
}
await writeFile("web/build/ArmScan.gif",data.slice(0,w.end()));
