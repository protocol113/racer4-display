static const char ui[]=R"WEB(<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#090a0e"><title>Racer4</title>
<style>
*{box-sizing:border-box}body{margin:auto;padding:24px 20px 60px;max-width:680px;background:#090a0e;color:#f6f6f7;font:16px system-ui;color-scheme:dark}header,.row{display:flex;align-items:center;justify-content:space-between;gap:10px}header{margin-bottom:22px}b{font:italic 900 23px system-ui;letter-spacing:-1px}em{color:#ff4655}button,input,select,a{font:inherit;color:inherit;max-width:100%;border:0;border-radius:5px;background:#292c30;padding:12px;cursor:pointer}button:active{transform:scale(.97)}a{display:inline-block;text-decoration:none}button:hover,a:hover{background:#373b40}button[aria-pressed=true],.go{background:#ff4655;color:white;font-weight:700}h1{font-size:clamp(28px,7vw,40px);margin:2px 0 12px;letter-spacing:-1.3px}small,label,summary,p,#msg{color:#b8bec5}#msg{font-size:13px;min-height:20px}#power{width:64px;height:64px;border-radius:50%;font-size:30px}section{background:#1d1f22;border-radius:8px;padding:20px;margin:18px 0}input[type=range]{padding:0;width:100%;accent-color:#ff4655;height:34px}h2{font-size:19px}#grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:10px}#grid button{text-align:left;background:#1e2024;color:white;font-size:14px;font-weight:600;padding:8px 8px 12px;outline-offset:-2px}#grid button[aria-pressed=true]{outline:2px solid #ff4655}#grid span{display:block;margin:0 0 10px;border-radius:7px;height:58px;overflow:hidden;background:#090b0f}canvas{width:100%;height:100%}summary{padding:14px 0;cursor:pointer}details{border-top:1px solid #35383d;margin-top:14px}input,select{margin:5px 0}input[type=number]{width:85px}pre{white-space:pre-wrap;overflow-wrap:anywhere}#notice{position:sticky;bottom:12px;background:#3f3522;padding:12px;border-radius:5px}#notice:empty,[hidden]{display:none!important}#drop{border:1px dashed #888;padding:14px;margin-top:12px;border-radius:5px}#tools button{margin:5px 0}#tools input{max-width:100%}#gear{font-size:14px}#level{font-variant-numeric:tabular-nums}.meta{font-size:13px;color:#ff4655}@media(max-width:440px){section .row button{padding:12px 8px;font-size:14px}section{padding:14px}section .row{gap:5px}}button:disabled{opacity:.55}
header{border-top:3px solid #ff253b;padding-top:16px}header b:before{content:"";display:inline-block;width:12px;height:18px;transform:skew(-20deg);background:#ff253b;margin-right:8px}h1{font-style:italic;font-weight:900}#wifiForm{display:grid;gap:6px}#wifiForm>*{width:100%;min-width:0}#joinButton,.go,button[aria-pressed=true]{background:#ce122b;color:#fff;font-weight:700}
</style>
<header><b>RACER<em>4</em></b><button id=gear onclick="settings()">Settings</button></header>
<div class=row><div><div id=msg>Connecting…</div><h1 id=now>Wall display</h1></div><button id=power aria-label="Power" onclick="act(current.brightness?'off':'on')">⏻</button></div>
<section><div class=row><label for=light>Brightness</label><strong id=level>–</strong></div>
<input type=range id=light min=0 max=255 value=64 oninput="editing=true;percent()" onchange="act('brightness',{value:+this.value});editing=false">
<div class=row><button id=autoBtn onclick="act('cycle',{seconds:+delay4.value,shuffle:mix.checked})">Autoplay</button><button onclick="act('next')">Next →</button><button id=loop onclick="act('resume')">Default loop</button></div>
<details><summary>Autoplay options</summary><input id=delay4 aria-label="Seconds per effect" type=number min=1 max=3600 value=20> seconds &nbsp; <label><input type=checkbox id=mix> Shuffle</label><p>Press Autoplay to start with these settings. Tap an effect to hold it.</p></details></section>
<div class=row><h2>Effects</h2><button onclick="settings(true)">＋ Upload</button></div>
<div id=grid></div>
<div id=tools hidden><h2>Settings</h2>
<div id=pairing hidden><p>Enter the one-time code from the USB installer or a paired browser.</p><input id=pin inputmode=numeric autocomplete=one-time-code maxlength=6 placeholder="6-digit PIN"><button class=go onclick="pair()">Pair</button>
</div><div id=manage hidden>
<details id=gifBox><summary>Upload animation</summary><div id=drop>Drop a 42 × 13 GIF here or choose a file<input id=asset type=file accept="image/gif"></div>Slot <input type=number min=0 max=31 id=slot value=8><label><input type=checkbox id=replace4> Replace occupied slot</label><button onclick="upload(false)">Send GIF</button></details>
<details><summary>Saved playlist</summary>Slot numbers in order<br><input id=order><button onclick="post('playlist',{slots:order.value.split(',').map(Number),seconds:+delay4.value})">Save</button></details>
<details><summary>Device access</summary><p>Pairing a new browser replaces the previous pairing.</p><button onclick="invite()">Show pairing PIN</button> <strong id=code></strong><button onclick="forget()">Forget browser</button></details>
<details id=wifi4><summary>Wi-Fi · join a network</summary><form id=wifiForm><button type=button id=scanButton>Scan networks</button><select id=networks aria-label="Nearby networks" hidden></select><input id=ssid required maxlength=32 placeholder="2.4 GHz SSID"><input id=pw required minlength=8 maxlength=63 autocomplete=new-password type=password placeholder="Wi-Fi password"><button type=submit id=joinButton>Join</button></form></details>
<details><summary>Home Assistant · MQTT on trusted LAN</summary><p>Plain MQTT. Use a dedicated account. Blank broker disables it. Saving restarts the bridge.</p><input id=host4 placeholder="Broker"><input id=port value=1883 size=6><input id=user4 placeholder="Username"><input id=mqp autocomplete=new-password type=password placeholder="Password"><button onclick="post('mqtt',{broker:host4.value,port:+port.value,user:user4.value,password:mqp.value})">Save</button></details>
<details><summary>Update C3 firmware</summary><p>Select the Racer4 Display C3 application binary.</p><input type=file id=fw accept=".bin"><button onclick="upload(true)">Install and restart</button></details>
<details><summary>Diagnostics</summary><button onclick="act('probe')">Probe link</button> <button onclick="logs()">Logs</button><pre id=info></pre></details></div></div>
<div id=notice role=status></div>
<script>
const usb=location.hostname==='127.0.0.1',http=!usb&&location.protocol==='http:',title=i=>'GIF '+i
let current={},editing=false,first=true,busy=false,images=[]
function percent(){level.textContent=Math.round(light.value*100/255)+'%'}
function note(t){notice.textContent=t}
async function call(path,body,h={}){
 const headers={...h}
 let r=await fetch('/api/'+path,{method:body?'POST':'GET',body,headers,cache:'no-store'})
 if(!r.ok)throw Error(r.status==401||r.status==403?'Pair this browser in Settings.':'Request failed • '+r.status+' • '+await r.text())
 return await r.text()
}
async function post(path,j){try{let r=await call(path,JSON.stringify(j),{'Content-Type':'application/json'});note(path=='control'?'':'Saved');return r}catch(e){note(e.message)}}
let pending=[]
async function act(cmd,opts={}){
 if(busy&&uploadingFile)return note('Wait for upload to finish')
 if(cmd==='brightness'&&pending.at(-1)?.cmd==='brightness')pending.pop()
 pending.push({cmd,...opts})
 if(busy)return
 busy=true
 try{while(pending.length){await post('control',pending.shift());if(!pending.length)await refresh()}}finally{busy=false}
}
let uploadingFile=false
function draw(){
 let t=performance.now()/650
 for(let [ctx,i] of images){
  ctx.clearRect(0,0,200,70)
  for(let row=0;row<5;row++)for(let col=0;col<20;col++){
   let x=col/19,y=row/4,p=x*6+t,amp=.75+.25*Math.sin(p+y*4),h=i*43
   switch(i){
    case 0:h=t*70+x*320;break
    case 1:h=355;amp=Math.exp(-7*Math.abs(x-.5-.46*Math.sin(t)));break
    case 2:h=215+58*Math.sin(p+y);break
    case 3:h=x<.5?182:319;amp=Math.exp(-11*Math.abs(Math.abs(x-.5)-.45*Math.abs(Math.sin(t))));break
    case 4:h=14+32*Math.sin(p);amp=.5+.5*Math.cos(Math.hypot(x-.5,y*.45-.225)*18-t*3);break
    case 5:h=x*420+t*60+y*88;amp=.55+.45*Math.sin(p*2-y*4);break
    case 6:h=20+32*Math.cos(p/2+y);break
    default:h=180+115*Math.sin(t+x*3);amp=(row+col+Math.floor(t))%4?.2:1
   }
   ctx.fillStyle='hsl('+h+' 97% '+(5+amp*55)+'%)';ctx.fillRect(col*10+2,row*14+3,7,9)
  }
 }
}
function effects(mask){
 grid.replaceChildren();images=[]
 for(let i=0;i<32;i++)if(mask&(1<<i)){
  let b=document.createElement('button'),s=document.createElement('span'),c=document.createElement('canvas')
  c.width=200;c.height=70;s.append(c);b.append(s,title(i));b.dataset.slot=i
  b.onclick=()=>act('play',{slot:i});grid.append(b);images.push([c.getContext('2d'),i])
 }
 draw()
}
async function refresh(){
 try{
 let j=JSON.parse(await call('status'))
 if(j.slots!==current.slots)effects(j.slots)
 current=j
 msg.textContent=j.last_ack_ms_ago<0||j.last_ack_ms_ago>45000?'Waiting for LED board':j.cycling?'Autoplay'+(j.shuffle?' · Shuffle':''):'Racer4 · Connected'
 now.textContent=j.brightness===0?'Lights off':j.quick?'Studio loop':j.slot>=0?title(j.slot):'Wall display'
 power.setAttribute('aria-pressed',j.brightness>0);autoBtn.setAttribute('aria-pressed',j.cycling)
 if(!editing){light.value=Math.max(0,j.brightness);percent()}
 for(let b of grid.children)b.setAttribute('aria-pressed',!j.quick&&+b.dataset.slot===j.slot)
 if(first){delay4.value=j.seconds;mix.checked=j.shuffle;order.value=j.playlist.join(',');first=false}
 }catch(e){msg.textContent='Offline';note(e.message)}
}
async function settings(uploading=false){
 tools.hidden=false
 if(http){location.href='https://'+location.hostname+'/#'+(uploading?'upload':'settings');return}
 else{
 try{await call('admin');if(first)await refresh();pairing.hidden=true;manage.hidden=false;gifBox.open=uploading;info.textContent=JSON.stringify(current,null,2);note('')}
 catch(e){pairing.hidden=false;manage.hidden=true}
 }
 tools.scrollIntoView()
}
async function pair(){try{await call('pair',pin.value);pin.value='';first=true;await refresh();await settings(location.hash==='#upload')}catch(e){note('Code invalid or expired')}}
async function invite(){code.textContent=await call('invite','{}');setTimeout(()=>code.textContent='',300000)}
async function forget(){await call('forget','{}');await settings()}
async function logs(){info.textContent=await call('logs')}
wifiForm.onsubmit=async e=>{e.preventDefault();if(joinButton.disabled)return;joinButton.disabled=true;try{await joinWifi()}finally{joinButton.disabled=false}}
networks.onchange=()=>{ssid.value=networks.value;(ssid.value?pw:ssid).focus()}
scanButton.onclick=async()=>{
 scanButton.disabled=joinButton.disabled=true;note('Scanning for 2.4 GHz networks…')
 try{
  for(let i=0;i<24;i++){
   const r=JSON.parse(await call('networks'))
   if(r.scanning){await new Promise(resolve=>setTimeout(resolve,400));continue}
   networks.replaceChildren(new Option('Type a name manually',''),...r.networks.map(n=>new Option(n,n)))
   networks.hidden=!r.networks.length
   note(r.networks.length?'Choose a network or type its name.':'No networks found. Type a name or retry.')
   return
  }
  note('Scan timed out. Type the name or retry.')
 }catch(e){note(e.message)}finally{scanButton.disabled=joinButton.disabled=false}
}
async function joinWifi(){if(await post('wifi',{ssid:ssid.value,password:pw.value})){pw.value='';note('Joining Wi-Fi…');setTimeout(async()=>{await refresh();note(current.station?'Connected · '+current.ip:'Check Wi-Fi settings')},16000)}}
drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();asset.files=e.dataTransfer.files}
async function upload(ota){if(busy)return note("Please wait");let f=(ota?fw:asset).files[0];if(!f)return;let h=ota?{'X-SHA256':Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')}:{'X-Slot':slot.value,'X-Replace':replace4.checked?'yes':'no'};busy=uploadingFile=true;note('Uploading…');try{await call(ota?'ota':'gif',f,h);note(ota?'Restarting…':'Uploaded');await refresh()}catch(e){note(e.message)}finally{busy=uploadingFile=false}}
refresh().then(()=>{if(location.hash||!http&&!usb&&!current.station)settings(location.hash==='#upload')})
setInterval(()=>{if(!busy&&!document.hidden)refresh()},5000)
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setInterval(()=>{if(!document.hidden)draw()},100)
</script></html>
)WEB";