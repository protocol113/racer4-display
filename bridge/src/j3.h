#pragma once
#include "swd.h"
#include "dan.h"
namespace j3 {
constexpr uint32_t base=0x20013c00,magic=0x34434c52;
bool tr(unsigned r,uint32_t &v){return probe::transfer(r,v)==1;}
bool wr(unsigned r,uint32_t value){return tr(r,value);}
bool read(uint32_t a,uint32_t&v){
 return wr(5,a)&&tr(15,v)&&tr(14,v);
}
bool write(uint32_t a,const uint32_t*p,unsigned count){
 if(!wr(5,a))return false;
 for(unsigned i=0;i<count;i++)if(!wr(13,p[i]))return false;
 uint32_t v;
 return tr(14,v)&&tr(6,v)&&!(v&0xb2);
}
struct Session{
 unsigned half=probe::halfUs, idle=probe::idle,retries=probe::retries;
 ~Session(){probe::release();probe::halfUs=half;probe::idle=idle;probe::retries=retries;}
 bool attach(){
  uint8_t connect[]={2,1},ack[4];
  probe::halfUs=1;probe::idle=4;probe::retries=24;
  probe::packet(connect,2,ack);
  using probe::out;
  out(~0u,32);out(~0u,24);out(0xe79e,16);out(~0u,32);out(~0u,24);out(0,8);
  uint32_t v;
  if(!tr(2,v)||v!=0x2ba01477||!wr(0,0x1e)||!wr(8,0)||!wr(4,0x50000000))return false;
  for(unsigned i=0;i<10;i++){
   if(!tr(6,v))return false;
   if((v>>28)==15)break;
   delay(1);
  }
  return (v>>28)==15 && wr(1,0x23000052) && read(0x41002118,v) && v==0x60060305 &&
         read(base,v)&&v==magic;
 }
};
bool exchange(uint8_t type,const uint8_t*p,int n,uint8_t*reply,uint32_t timeout){
 if(probe::active||n<4||n>141)return false;
 Session s;
 if(!s.attach())return false;
 uint32_t req,done;
 if(!read(base+4,req)||!read(base+8,done)||req!=done)return false;
 uint32_t words[39]={};
 auto data=(uint8_t*)(words+2);
 data[1]=n;data[2]=type;data[3]=0x50;data[4]=0x1f;
 memcpy(data+5,p,n);words[0]=n+5;words[1]=~dan::update(~0u,data,n+5);
 if(!++req)req=1;
 if(!write(base+12,words,2+(n+8)/4)||!write(base+4,&req,1))return false;
 uint32_t start=millis();
 do{
  delay(2);
  if(!read(base+8,done))return false;
  if(done==req){
   uint32_t len;
   if(!read(base+200,len)||len!=(type==0xe2?12:16))return false;
   for(unsigned i=0;i<len;i+=4){
    uint32_t v;
    if(!read(base+168+i,v))return false;
    memcpy(reply+i,&v,4);
   }
   return !memcmp(reply,p,4)&&(type!=0xe0||reply[4]==p[4]);
  }
 }while(millis()-start<timeout);
 return false;
}
}
