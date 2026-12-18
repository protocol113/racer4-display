#include "j3.h"
#include "dan.h"
#include <driver/uart.h>
using dan::le;
struct Link {
 int mode=0,rx=4,tx=5,baud=115200,dst=0x50,src=0x1f;
 uint32_t bytes=0,frames=0,last=0,errors=0,bitmap=0;
 int slot=-1,level=-1,kind=0,seq=0;
 bool ext=false;
 dan::Parser parser;
 uint8_t reply[32]={};
 void begin(){
  if(!mode||mode==3)return;
  Serial1.setRxBufferSize(2048);
  // In monitor mode bypass Arduino defaults so that no TX pad is routed.
  if(mode==1){
   uart_config_t c={};c.baud_rate=baud;c.data_bits=UART_DATA_8_BITS;c.parity=UART_PARITY_DISABLE;
   c.stop_bits=UART_STOP_BITS_1;c.source_clk=UART_SCLK_APB;
   if(uart_param_config(UART_NUM_1,&c)!=ESP_OK||uart_set_pin(UART_NUM_1,-1,rx,-1,-1)!=ESP_OK||
     uart_driver_install(UART_NUM_1,2048,0,0,nullptr,0)!=ESP_OK)mode=0;
  }else Serial1.begin(baud,SERIAL_8N1,rx,tx);
 }
 bool incoming(){
  uint8_t b;
  if(!mode||mode==3)return false;
  while(uart_read_bytes(UART_NUM_1,&b,1,0)==1){
   bytes++;if(parser.feed(b)){frames++;return true;}
  }return false;
 }
 bool exchange(uint8_t type,uint8_t*p,int n,uint32_t timeout=700){
  if(mode==3){
   le(p+1,++seq,2);
   if(!j3::exchange(type,p,n,reply,timeout)){errors++;return false;}
   last=millis();frames++;bytes+=type==0xe2?12:16;
   return reply[type==0xe2?4:5]==0;
  }
  if(mode!=2)return false;
  le(p+1,++seq,2);uint8_t wire[297];size_t len=dan::encode(wire,type,dst,src,p,n);
  Serial1.write(wire,len);
  uint32_t start=millis();
  do{
   while(incoming()){
    auto b=parser.buf;
    if(b[2]!=type+1||b[3]!=src||(b[4]&0xf0)!=0x50||b[1]!=(type==0xe2?12:16)||
       memcmp(b+5,p,4)||(type==0xe0&&b[9]!=p[4]))continue;
    memcpy(reply,b+5,b[1]);last=millis();return reply[type==0xe2?4:5]==0;
   }delay(1);
  }while(millis()-start<timeout);
  errors++;return false;
 }
 bool rpc(int op,int a=0,int b=0){
  uint8_t p[]={2,0,0,(uint8_t)op,(uint8_t)a,(uint8_t)b};
  return exchange(0xe2,p,op==133?4:op==130?5:6);
 }
 bool probe(){
  if(!rpc(137,4))return false;
  bitmap=dan::read(reply+5,4);
  if(!rpc(137,3))return false;
  kind=reply[5];slot=reply[6]==255?-1:reply[6];level=reply[7];
  ext=rpc(138,0)&&reply[11]==0xa4;
  return true;
 }
 bool file(int op,int s,int offset,uint8_t*data,int n,unsigned sum){
  uint8_t p[141]={1,0,0,(uint8_t)op,(uint8_t)s};
  le(p+5,offset,2);le(p+7,n,2);le(p+9,sum,4);if(n)memcpy(p+13,data,n);
  for(int i=0;i<(op==3?1:3);i++){
   if(exchange(0xe0,p,n+13,op==3?46000:1200)&&dan::read(reply+8,2)==(unsigned)offset&&
      dan::read(reply+10,2)==(unsigned)n&&dan::read(reply+12,4)==sum)return true;
   delay(30);
  }return false;
 }
} link4;
