#include "music.h"
#pragma once
#include <WiFiUdp.h>

namespace live {
WiFiUDP udp;
constexpr unsigned mem=0x20013d00,hook=0x20001a50;
volatile uint32_t stamp=0;
uint32_t key[4],seq=0,received=0,shown=0,errors=0;
volatile bool running=false;
bool nativeMix=false,zoneSupport=false;
bool zoneFrame(const uint32_t *data){
 const uint8_t *p=(const uint8_t*)data;
 return p[1]==0xa7&&p[4]==0x3d&&p[42]==0x59&&p[45]==0xe2&&(p[83]==0x4c||p[83]==0x4d);
}
bool waiting=false;uint32_t waitSince=0;
uint32_t wall=0,wallMax=0,wallSum=0,wallN=0,wallLate=0,wallHist[201]={};
uint32_t fades=0,blended=0,blank=0;
uint32_t from[134],lastFrame[134],blendFrame[134],fadeAt=0;
bool haveFrame=false;
void transition(){if(haveFrame){fades++;memcpy(from,lastFrame,536);fadeAt=millis();}}
uint32_t ackCount=0,skipped=0;
uint32_t lastTick=0,num=0,elapsed=0,worst=0,slow=0,txmax=0,hist[201]={},txsum=0,txcount=0;
void resetStats(){fades=blended=blank=0;wall=wallSum=wallMax=wallN=wallLate=0;memset(wallHist,0,sizeof wallHist);ackCount=skipped=lastTick=num=elapsed=worst=slow=txmax=txsum=txcount=0;memset(hist,0,sizeof hist);}
void record(uint32_t now){
 if(lastTick&&now!=lastTick){uint32_t dt=now-lastTick;num++;elapsed+=dt;if(dt>worst)worst=dt;if(dt>65)slow++;hist[dt>200?200:dt]++;}
 lastTick=now;
}
int wallP(int pc){unsigned n=0;for(int i=0;i<=200;i++){n+=wallHist[i];if(n*100>=wallN*pc)return i;}return 201;}
int percentile(int pc){unsigned n=0;for(int i=0;i<=200;i++){n+=hist[i];if(n*100>=num*pc)return i;}return 201;}
String metrics(){
 char b[300];snprintf(b,sizeof b,",\"intervals\":%u,\"elapsedMs\":%u,\"maxMs\":%u,\"over65\":%u,\"p50\":%d,\"p95\":%d,\"p99\":%d,\"txAvgUs\":%u,\"txMaxUs\":%u",num,elapsed,worst,slow,percentile(50),percentile(95),percentile(99),txsum/(txcount?txcount:1),txmax);return String(b)+",\"wallIntervals\":"+wallN+",\"wallMs\":"+wallSum+",\"wallMax\":"+wallMax+",\"wallOver65\":"+wallLate+",\"wallP50\":"+wallP(50)+",\"wallP95\":"+wallP(95)+",\"wallP99\":"+wallP(99);
}
bool match(unsigned a,unsigned v){uint32_t x;return j3::read(a,x)&&x==v;}
bool begin(){
 if(link4.mode!=3||!link4.ext||!link4.level||probe::active||running||link4.slot<0)return false;
 j3::Session s;
 if(!s.attach()||!match(hook,0x5d91)||!match(0x12498,0x20014000)||!match(0x17bfc,0x20014000)||!match(0x66fc,0x52adb)||!match(0x52ad8,0xe92d4770)||!match(0x5b64,0xba7ef04a))return false;
 nativeMix=match(0x20013f30,0x58464d32);
 zoneSupport=nativeMix&&match(0x544b0,0x55001);
 uint32_t zero[2]={};
 if(!nativeMix||!j3::write(mem,zero,2))return false;
 if(!udp.begin(42147))return false;
 for(auto&k:key)k=esp_random();
 haveFrame=false;fadeAt=0;resetStats();seq=received=shown=errors=0;stamp=millis();running=true;
 return true;
}
void stop(){
 music::arm(false);
 if(!running)return;
 waiting=false;running=false;udp.stop();due=millis()+dwell*1000;
 j3::Session s;uint32_t z=0;
 if(s.attach())j3::write(mem,&z,1);
}
void submit(const uint32_t* data,uint32_t id){
 uint32_t beginUs=micros();j3::Session s;uint32_t ack,cb;
 struct Speed{Speed(){probe::burst=true;}~Speed(){probe::burst=false;}} speed;
 if(!s.attach()||!j3::read(mem+4,ack)||!j3::read(hook,cb)){errors++;return;}
 if(cb!=0x5d91){errors++;return;}
 if(seq&&ack!=seq){
  for(int i=0;i<6&&ack!=seq;i++){delay(1);if(!j3::read(mem+4,ack)){errors++;return;}}
  if(ack!=seq){skipped++;return;}
 }
 if(ack&&ack!=shown){ackCount++;uint32_t tick;if(j3::read(mem+544,tick))record(tick);shown=ack;}
 if(fadeAt){
  uint32_t age=millis()-fadeAt;
  if(age>=500)fadeAt=0;
  else{
   unsigned x=age*256/500,a=x*x*(768-2*x)>>16;
   for(int i=0;i<533;i++){
    unsigned c=((const uint8_t*)data)[i],d=((uint8_t*)from)[i];
    unsigned rg=((((c&224)*a+(d&224)*(256-a)+4096)>>8)&224)|(((c&3)*a+(d&3)*(256-a)+128)>>8);
    unsigned g=(((c&28)*a+(d&28)*(256-a)+512)>>8)&28;
    ((uint8_t*)blendFrame)[i]=rg|g;
   }
   if(zoneSupport && zoneFrame(data)){
    const unsigned tags[]={1,4,42,45,83};
    for(unsigned k:tags)((uint8_t*)blendFrame)[k]=((const uint8_t*)data)[k];
   }
   data=blendFrame;blended++;
   bool lit=false;for(int i=0;i<533;i++)lit|=((uint8_t*)data)[i]!=0;
   if(!lit)blank++;
  }
 }
 probe::burst=true;
 data=music::apply(data);
 bool written=j3::write(mem+8,data,134);
 if(!written||!j3::write(mem,&id,1)){errors++;return;}
 memcpy(lastFrame,data,536);haveFrame=true;
 seq=id;stamp=millis();
 if(wall){uint32_t ms=stamp-wall;wallN++;wallSum+=ms;wallHist[ms>200?200:ms]++;if(ms>wallMax)wallMax=ms;if(ms>65)wallLate++;}
 wall=stamp;uint32_t dt=micros()-beginUs;txsum+=dt;txcount++;if(dt>txmax)txmax=dt;
}
// Network IDs restart at 1. Renderer IDs stay monotonic across mode changes.
struct Packet {uint32_t id,pixels[134];};
Packet queue4[8];
uint32_t cursor=0,highest=0,deadline=0,packets=0,played=0,late=0,missed=0,held=0;
bool drained=false;
IPAddress peer;
uint16_t peerPort=0;
void feedback(){
 if(!music::armed||!peerPort)return;
 // Session-scoped timing and envelope only. No samples or session key.
 uint32_t m[]={0x314d3452,seq,millis(),music::onsets,music::lastHit,
    uint32_t(music::level*16),uint32_t(music::body*16),uint32_t(music::air*16),
    uint32_t(music::envelope*1024),music::errors,shown,uint32_t(music::mid*16)};
 if(udp.beginPacket(peer,peerPort)){udp.write((uint8_t*)m,sizeof m);udp.write(music::spectrum,sizeof music::spectrum);udp.endPacket();}
}
void listen(){
 memset(queue4,0,sizeof queue4);
 cursor=highest=deadline=packets=played=late=missed=held=0;drained=false;
}
bool tick(){
 if(!running)return false;
 if(millis()-stamp>3000||probe::active||!link4.level){stop();return false;}
 for(int i=0;i<8;i++){
  int n=udp.parsePacket();if(!n)break;
  uint32_t buf[139]={};
  if(udp.read((uint8_t*)buf,sizeof buf)!=553||n!=553||memcmp(buf,key,16)||!buf[4])continue;
  peer=udp.remoteIP();peerPort=udp.remotePort();
  uint32_t id=buf[4];
  if(!cursor){cursor=id;deadline=millis()+125;}
  if(int32_t(id-cursor)<0){late++;continue;}
  if(id-cursor>=8){missed+=id-cursor-3;cursor=id-3;}
  Packet &slot=queue4[id%8];
  slot.id=id;memcpy(slot.pixels,buf+5,536);packets++;
  if(int32_t(id-highest)>0)highest=id;
 }
 uint32_t now=millis();
 if(!cursor||int32_t(now-deadline)<0||now-stamp<29)return false;
 if(waiting){waiting=false;resetStats();transition();}
 if(cursor>highest){
  // Do not hold a stale preview while waiting for HTTPS teardown.
  if(cursor-highest>1){drained=true;return false;}
  held++;
 }else if(queue4[cursor%8].id!=cursor)missed++;
 else played++;
 auto &slot=queue4[cursor%8];
 submit(slot.id==cursor?slot.pixels:lastFrame,++received);
 feedback();
 cursor++;deadline+=50;
 if(int32_t(now-deadline)>-32)deadline=now+45;
 return true;
}
String status(){
 return String("{\"live\":")+(running?"true":"false")+",\"received\":"+received+",\"sent\":"+seq+",\"shown\":"+shown+",\"errors\":"+errors+",\"fades\":"+fades+",\"blended\":"+blended+",\"blankBlendFrames\":"+blank+",\"acks\":"+ackCount+",\"skips\":"+skipped+metrics()+",\"packets\":"+packets+",\"played\":"+played+",\"late\":"+late+",\"missed\":"+missed+",\"held\":"+held+music::status()+",\"armZones\":"+(zoneSupport?"true":"false")+"}";
}
}
