#pragma once
// Single-packet CMSIS-DAP SWD subset. All calls serialized by the portal gate.
#include <driver/gpio.h>
#include <soc/gpio_reg.h>
namespace probe {
constexpr gpio_num_t io=GPIO_NUM_4, clk=GPIO_NUM_5, rst=GPIO_NUM_6;
bool active=false;
uint32_t last=0,halfUs=5;
unsigned retries=8,idle=0;
void release(){
 for(auto p:{io,clk,rst}) pinMode(p,INPUT);
 active=false;
}
void expire(){if(active && millis()-last>=15000)release();}
void drive(bool high){
 gpio_set_level(io,high);
 gpio_set_direction(io,GPIO_MODE_INPUT_OUTPUT);
}
void listen(){gpio_set_direction(io,GPIO_MODE_INPUT);}
// Only speed up the verified RAM frame data phase, never command or flash operations.
bool burst=false;
static inline void settle(){asm volatile(".rept 14; nop; .endr" ::: "memory");}
void IRAM_ATTR out(uint32_t v,int n){
 if(burst){
  while(n--){
   REG_WRITE(GPIO_OUT_W1TC_REG,1u<<clk);
   REG_WRITE(GPIO_OUT_W1TS_REG,(v&1)<<io);
   REG_WRITE(GPIO_OUT_W1TC_REG,((~v)&1)<<io);
   v>>=1;settle();REG_WRITE(GPIO_OUT_W1TS_REG,1u<<clk);settle();
  }
  return;
 }
 while(n--){
  gpio_set_level(clk,0);gpio_set_level(io,v&1);v>>=1;
  delayMicroseconds(halfUs);gpio_set_level(clk,1);delayMicroseconds(halfUs);
 }
}
uint32_t IRAM_ATTR in(int n){
 uint32_t v=0;
 if(burst){
  for(int i=0;i<n;i++){
   REG_WRITE(GPIO_OUT_W1TC_REG,1u<<clk);settle();
   v|=((REG_READ(GPIO_IN_REG)>>io)&1u)<<i;
   REG_WRITE(GPIO_OUT_W1TS_REG,1u<<clk);settle();
  }
  return v;
 }
 for(int i=0;i<n;i++){
  gpio_set_level(clk,0);delayMicroseconds(halfUs);
  v|=uint32_t(gpio_get_level(io))<<i;
  gpio_set_level(clk,1);delayMicroseconds(halfUs);
 }
 return v;
}
int transfer(unsigned req,uint32_t &data){
 for(unsigned attempt=0;;attempt++){
  out(0x81|(req<<1)|(__builtin_parity(req)<<5),8);
  listen();in(1);
  int ack=in(3);
  if(ack==1 && (req&2)){
   data=in(32);
   if(in(1)!=unsigned(__builtin_parity(data)))ack=8;
   in(1);drive(false);
  }else{
   if(ack!=1 && ack!=2 && ack!=4){in(32);in(1);ack=8;}
   in(1);drive(false);
   if(ack==1){out(data,32);out(__builtin_parity(data),1);}
  }
  out(0,idle);gpio_set_level(io,1);
  if(ack!=2 || attempt>=retries)return ack;
  delayMicroseconds(10);
 }
}
uint32_t word(const uint8_t*p){uint32_t x;memcpy(&x,p,4);return x;}
int transfers(const uint8_t*p,int n,uint8_t*q){
 bool block=p[0]==6;
 int pos=block?5:3,len=block?4:3;
 if(n<pos)return 0;
 int count=p[2]+(block?256*p[3]:0);
 if(count>127)return 0;
 int i=pos,expected=len;
 for(int j=0;j<count;j++){
  if(!block && i>=n)return 0;
  int req=block?p[4]:p[i++];
  if(req>15)return 0;
  if(req&2)expected+=4;else i+=4;
 }
 if(i!=n||expected>512)return 0;
 int done=0,ack=1;
 uint32_t start=millis(),v=0;
 bool flush=false;
 for(;done<count;done++){
  if(millis()-start>1500){ack=2;break;}
  int req=block?p[4]:p[pos++];
  if(!(req&2)){v=word(p+pos);pos+=4;}
  ack=transfer(req,v);
  if(ack!=1)break;
  if((req&3)==3){ // AP reads are posted. Drain each through DP RDBUFF.
   ack=transfer(14,v);if(ack!=1)break;
  }
  flush=!(req&2);
  if(!flush){memcpy(q+len,&v,4);len+=4;}
 }
 if(flush && ack==1)ack=transfer(14,v);
 q[1]=done;if(block)q[2]=0;
 q[block?3:2]=ack;return len;
}
int packet(const uint8_t*p,int n,uint8_t*q){
 if(n<1)return 0;
 q[0]=p[0];q[1]=0;
 switch(p[0]){
 case 0:{
  if(n!=2)return 0;
  const char*s=nullptr;
  switch(p[1]){
  case 1:s="Racer4";break;case 2:s="C3 CMSIS-DAP";break;
  case 3:s=device;break;case 4:s="2.0.0";break;
  case 0xf0:case 0xfe:q[1]=1;q[2]=1;return 3;
  case 0xff:q[1]=2;q[2]=0;q[3]=2;return 4;
  default:return 2;
  }
  q[1]=strlen(s)+1;memcpy(q+2,s,q[1]);return q[1]+2;
 }
 case 1:return 2;
 case 2:
  if(n!=2||p[1]>1)return 2;
  if(!active){
   gpio_set_level(clk,1);gpio_set_direction(clk,GPIO_MODE_INPUT_OUTPUT);
   drive(true);active=true;
  }
  q[1]=1;return 2;
 case 3:if(active)release();return 2;
 case 4:if(n!=6)return 0;idle=p[1];retries=min(32,int(p[2])+256*p[3]);return 2;
 case 0x11:{
  if(n!=5||!word(p+1))return 0;
  uint32_t hz=word(p+1);
  if(hz<50000){q[1]=255;return 2;}
  halfUs=1+499999/hz;return 2;
 }
 case 0x13:if(n!=2||p[1])q[1]=255;return 2;
 }
 if(!active)return 0;
 switch(p[0]){
 case 5:case 6:return transfers(p,n,q);
 case 8:{if(n!=6)return 0;uint32_t v=word(p+2);q[1]=transfer(0,v)==1?0:255;return 2;}
 case 10:q[2]=0;return 3;
 case 0x10:{
  if(n!=7)return 0;
  if(p[2]&1)gpio_set_level(clk,p[1]&1);
  if(p[2]&2)drive(p[1]&2);
  if(p[2]&128){
   gpio_set_level(rst,0);
   gpio_set_direction(rst,(p[1]&128)?GPIO_MODE_INPUT:GPIO_MODE_INPUT_OUTPUT_OD);
  }
  delayMicroseconds(min(word(p+3),uint32_t(100000)));
  q[1]=gpio_get_level(clk)|(gpio_get_level(io)<<1)|(gpio_get_level(rst)<<7);return 2;
 }
 case 0x12:{
  if(n<2)return 0;
  int bits=p[1]?p[1]:256;
  if(n!=2+(bits+7)/8)return 0;
  drive(p[2]&1);
  for(int i=2;bits>0;i++,bits-=8)out(p[i],min(bits,8));
  return 2;
 }
 case 0x1d:{
  if(n<2)return 0;
  int len=2;
  for(int pass=0;pass<2;pass++){
   int pos=2;len=2;
   for(int j=0;j<p[1];j++){
    if(pos>=n)return 0;
    int info=p[pos++],bits=info&63;if(!bits)bits=64;
    int size=(bits+7)/8;
    if(info&128){
     if(len+size>512)return 0;
     if(pass){listen();for(int i=0;i<size;i++)q[len+i]=in(min(8,bits-i*8));}
     len+=size;
    }else{
     if(pos+size>n)return 0;
     if(pass){drive(p[pos]&1);for(int i=0;i<size;i++)out(p[pos+i],min(8,bits-i*8));}
     pos+=size;
    }
   }
   if(pos!=n)return 0;
  }
  drive(true);return len;
 }
 default:q[0]=255;return 1;
 }
}
}
