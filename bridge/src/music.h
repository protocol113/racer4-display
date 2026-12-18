#pragma once
// Opt-in preview only. No waveform leaves the C3. PA02 is normally idle.
namespace music {
constexpr uint32_t A=0x43001c00,P=0x41008000;
bool armed=false;
unsigned windows=0,errors=0,onsets=0,lastHit=0,span=0,peak=0;
float level=0,body=0,air=0,envelope=0,roll=0,floor4=22;
float mid=0;
uint8_t spectrum[31];
bool put(uint32_t addr,uint32_t value,int width){
 uint32_t dummy;
 return j3::wr(1,0x23000040+width)&&j3::wr(5,addr)&&j3::wr(13,value<<((addr&3)*8))&&j3::tr(14,dummy);
}
void arm(bool enable){
 armed=enable;
 if(enable){windows=errors=onsets=lastHit=peak=0;roll=envelope=level=body=air=0;floor4=22;}
}
bool sample(){
 uint32_t mux,cfg,a,b,sig,dir;
 if(!j3::read(0x9aa8,sig)||sig!=0x200eb508||!j3::read(P,dir)||(dir&4)||
 !j3::read(P+0x30,mux)||!j3::read(P+0x40,cfg)||!j3::read(A,a)||!j3::read(A+4,b)||
 a!=0x400||b!=0x1800)return false;
 bool ok=put(P+0x31,((mux>>8)&240)|1,0)&&put(P+0x42,1,0)&&put(A+6,2,1)&&put(A,0x402,1);
 delayMicroseconds(10);
 ok=ok&&put(A+20,2,0)&&j3::wr(1,0x23000042)&&j3::wr(5,A+0x40);
 uint32_t t=micros(),x=0;
 float sum=0,sq=0,samples[64];
 for(int i=0;i<68&&ok;i++){
  while(micros()-t<unsigned(i)*125){}
  ok=j3::tr(15,x)&&j3::tr(14,x)&&x<=4095;
  float v=float(x)-1532;
  if(i>=4){samples[i-4]=v;sum+=v;sq+=v*v;}
 }
 span=micros()-t;
 // Restore the ADC, mux, and access-port transfer size even after a failed read.
 bool restored=false;
 for(int i=0;i<2&&!restored;i++){
  bool off=put(A,a,1);delayMicroseconds(10);
  off&=put(A+6,b>>16,1);off&=put(P+0x42,cfg>>16,0);off&=put(P+0x31,mux>>8,0);
  off&=j3::wr(1,0x23000052);
  restored=off;
 }
 if(!restored||!ok)return false;
 windows++;level=sqrtf(fmaxf(0,sq/64-sum*sum/4096));peak=max(peak,unsigned(level));
 // 64 samples at nominal 8 kHz. Hann window, DC removed.
 float power[3]={};
 for(int i=0;i<64;i++)samples[i]=(samples[i]-sum/64)*(.5f-.5f*cosf(.09817477f*i));
 for(int k=1;k<=31;k++){
  float c=2*cosf(.09817477f*k),u=0,v=0;
  for(float x:samples){float z=x+c*u-v;v=u;u=z;}
  float bin=fmaxf(0,u*u+v*v-c*u*v);
  power[k<=2?0:k<=11?1:2]+=bin;
  spectrum[k-1]=uint8_t(fminf(255.f,16.f*sqrtf(sqrtf(bin/768.f))));
 }
 body=sqrtf(power[0]/768);mid=sqrtf(power[1]/768);air=sqrtf(power[2]/768);
 floor4+=(level-floor4)*(level<floor4?.09f:.002f);
 float drive=constrain((level-floor4-7)/max(12.f,floor4*3.f),0.f,1.f);
 if(drive>roll+.18f&&millis()-lastHit>180){onsets++;lastHit=millis();}
 roll+=.21f*(drive-roll);envelope+=(drive-envelope)*(drive>envelope?.72f:.19f);
 return true;
}
const uint32_t* apply(const uint32_t* data){
 if(!armed)return data;
 if(!sample()){if(++errors>=3)armed=false;return data;}
 // The host owns gain and cue placement.
 return data;
}
String status(){
 char buf[340];snprintf(buf,sizeof buf,",\"music\":%s,\"windows\":%u,\"micErrors\":%u,\"rms\":%.1f,\"body\":%.1f,\"air\":%.1f,\"floor\":%.1f,\"envelope\":%.3f,\"peak\":%u,\"onsets\":%u,\"ageMs\":%u,\"sampleUs\":%u",armed?"true":"false",windows,errors,level,body,air,floor4,envelope,peak,onsets,lastHit?millis()-lastHit:0,span);
 return String(buf);
}
}
