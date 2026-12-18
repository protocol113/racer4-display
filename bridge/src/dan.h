#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
namespace dan {
// Original DRL shift-in remainder (not the usual augmented CCITT).
inline uint16_t crc(const uint8_t *p,size_t n){
 uint16_t r=0;
 while(n--){for(int i=0;i<8;i++)r=(r<<1)^((r&0x8000)?0x1021:0);r^=*p++;}
 return r;
}
inline uint32_t update(uint32_t r,const uint8_t*p,size_t n){
 while(n--){r^=*p++;for(int i=0;i<8;i++)r=(r>>1)^((r&1)?0xedb88320:0);}
 return r;
}
inline void le(uint8_t*p,unsigned x,int n){while(n--){*p++=x;x>>=8;}}
inline unsigned read(const uint8_t*p,int n){unsigned x=0;while(n)x=x*256+p[--n];return x;}
inline size_t encode(uint8_t *out,int type,int dst,int src,const uint8_t*p,unsigned n){
 if(n>141)return 0;
 uint8_t a[148]={0,(uint8_t)n,(uint8_t)type,(uint8_t)dst,(uint8_t)src};
 memcpy(a+5,p,n);auto r=crc(a,n+5);a[n+5]=r>>8;a[n+6]=r;
 size_t j=0;out[j++]=0xba;
 for(unsigned i=0;i<n+7;i++){if(a[i]==0xba||a[i]==0xda)out[j++]=0xda;out[j++]=a[i];}
 return j;
}
struct Parser{
 uint8_t buf[256]; unsigned pos=0; bool active=false,esc=false;
 bool feed(uint8_t b){
  if(!esc&&b==0xba){pos=0;active=true;return false;}
  if(!active)return false;
  if(!esc&&b==0xda){esc=true;return false;}
  if(esc&&b!=0xda&&b!=0xba){active=esc=false;return false;}
  esc=false;buf[pos++]=b;
  if(pos<2)return false;
  unsigned n=256*buf[0]+buf[1]+7;
  if(n>sizeof buf){active=false;return false;}
  if(pos<n)return false;
  active=false;return crc(buf,n-2)==(buf[n-2]*256+buf[n-1]);
 }
};
}
