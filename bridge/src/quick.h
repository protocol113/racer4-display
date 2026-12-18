#pragma once
#include <esp_partition.h>
// Two alternating, independently verified 64 KiB banks. Commit header last.
namespace quick {
struct Header{uint32_t magic,gen,count,ms,crc,check;};
constexpr uint32_t tag=0x34514c52,bank=65536;
const esp_partition_t* part=nullptr;
Header h={};
int current=-1;
bool saving=false,paused=false;volatile bool playing=false;
uint32_t start=0,next=0,reused=0,firstAckMs=0;
bool valid(Header &v){
 return v.magic==tag&&v.count&&v.count<=122&&v.ms>=100&&v.ms<=600000&&
 v.check==~dan::update(~0u,(uint8_t*)&v,20);
}
bool verify(int b,Header &v){
 uint8_t buf[512];uint32_t crc=~0u;
 for(unsigned off=0;off<v.count*533;){
  int n=min(512ul,v.count*533-off);
  if(esp_partition_read(part,b*bank+sizeof v+off,buf,n))return false;
  crc=dan::update(crc,buf,n);off+=n;
 }
 return v.crc==~crc;
}
void init(){
 part=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,ESP_PARTITION_SUBTYPE_ANY,"loops");
 if(!part||part->size!=2*bank||part->address!=0x3d1000){part=nullptr;return;}
 for(int i=0;i<2;i++){
  Header v;
  if(esp_partition_read(part,i*bank,&v,sizeof v)){part=nullptr;return;}
  if(valid(v)&&verify(i,v)&&(!h.gen||int32_t(v.gen-h.gen)>0)){current=i;h=v;}
  else if(v.magic!=tag&&v.magic!=~0u){part=nullptr;return;}
 }
}
void stop(){
 if(playing)live::stop();
 playing=paused=false;
}
void tick(){
 if(!playing)return;
 uint32_t now=millis();
 if(int32_t(now-next)<0)return;
 uint32_t elapsed=(now-start)%h.ms;
 unsigned i=uint64_t(elapsed)*h.count/h.ms;
 next+=40;
 if(int32_t(now-next)>-23)next=now+36;
 uint32_t frame[134]={};
 if(esp_partition_read(part,current*bank+sizeof h+i*533,frame,533)){stop();return;}
 uint32_t adjacent[134]={};
 if(esp_partition_read(part,current*bank+sizeof h+((i+1)%h.count)*533,adjacent,533)){stop();return;}
 unsigned alpha=uint64_t(elapsed*h.count-i*h.ms)*256/h.ms;
 for(unsigned k=0;k<533;k++){
   unsigned a=((uint8_t*)frame)[k],b=((uint8_t*)adjacent)[k];
   unsigned inv=256-alpha;
   ((uint8_t*)frame)[k]=((((a&224)*inv+(b&224)*alpha+4096)>>8)&224)|((((a&28)*inv+(b&28)*alpha+512)>>8)&28)|(((a&3)*inv+(b&3)*alpha+128)>>8);
 }
 live::submit(frame,++live::received);
}
bool run(){
 if(!part||probe::active||current<0||!link4.level)return false;
 bool entering=!live::running;uint32_t requestAt=millis();
 if(!live::running&&!live::begin())return false;
 if(playing&&live::haveFrame){
  live::transition();start=millis();
  uint32_t previous=live::seq;
  for(unsigned k=0;k<100;k++){
   tick();if(live::seq!=previous)break;delay(1);
  }
 }else{
 live::transition();
 cycling=paused=false;playing=true;start=next=millis();tick();
 }
 for(int k=0;k<120;k++){
  delay(1);
  struct Fast{Fast(){probe::burst=true;}~Fast(){probe::burst=false;}} fast;
  j3::Session s;uint32_t ack;
  if(s.attach()&&j3::read(live::mem+4,ack)&&ack&&ack==live::seq&&ack==live::received){
    if(entering)firstAckMs=millis()-requestAt;
    // The first frame may have waited for the native decoder. Pace from its ACK.
    if(int32_t(next-millis())<10)next=millis()+12;
    return true;
  }
  if(k%15==14&&live::seq==0){tick();}
 }
 stop();return false;
}
bool save(Request*r,Guard&g){
 if(!part||probe::active||!link4.level||link4.mode!=3||r->content_len<541||r->content_len>8+122*533)return false;
 if(live::running&&!playing)return false;
 // Stage the inactive bank while the higher priority player owns the active one.
 uint32_t head[2]={};
 int b=current==0?1:0;
 g.drop();
 bool ok=recvAll(r,(uint8_t*)head,8)&&head[0]>0&&head[0]<=122&&head[1]>=100&&head[1]<=600000&&r->content_len==8+head[0]*533;
 Header v={tag,h.gen+1,head[0],head[1],0,0};
 uint8_t buf[4096];uint32_t crc=~0u;
 bool match=ok&&current>=0&&v.count==h.count&&v.ms==h.ms;
 unsigned written=0;
 for(unsigned off=0;ok&&off<v.count*533;){
  unsigned a=sizeof v+off;
  int n=min(4096ul-a%4096,v.count*533-off);
  ok=recvAll(r,buf,n);
  if(!ok)break;
  // Avoid erasing either bank for byte-identical sends. Copy a matching prefix
  // from the committed bank only when the first difference is encountered.
  if(match){
   uint8_t cmp[256];
   for(int j=0;j<n&&match;j+=256){
    int len=min(256,n-j);
    match=!esp_partition_read(part,current*bank+a+j,cmp,len)&&!memcmp(cmp,buf+j,len);
   }
  }
  while(!match&&ok&&written<=off){
   unsigned addr=sizeof v+written;
   if(playing){
    uint32_t waitAt=millis();
    while(millis()-live::stamp>5&&millis()-waitAt<50)delay(1);
   }
   ok=!esp_partition_erase_range(part,b*bank+addr-addr%4096,4096);
   delay(1);
   if(written==off){
    ok=ok&&!esp_partition_write(part,b*bank+a,buf,n);
    written+=n;
   }else{
    unsigned amt=4096-addr%4096;
    uint8_t tmp[512];
    while(amt&&ok){
     unsigned len=min(amt,512u);
     ok=!esp_partition_read(part,current*bank+sizeof v+written,tmp,len)&&!esp_partition_write(part,b*bank+sizeof v+written,tmp,len);
     written+=len;amt-=len;
    }
   }
  }
  crc=dan::update(crc,buf,n);off+=n;
 }
 if(ok&&match&&h.crc==~crc){g.take();reused++;return playing||run();}
 v.crc=~crc;v.check=~dan::update(~0u,(uint8_t*)&v,20);
 ok=ok&&verify(b,v)&&!esp_partition_write(part,b*bank,&v,sizeof v);
 g.take();
 if(!ok)return false;
 current=b;h=v;
 return run();
}
}
