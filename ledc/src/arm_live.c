// Optional Studio live extension for V8 A/B. Linked separately to preserve
// mixer entry addresses. No changes to the GIF decoder or stored loops.
#include <stdint.h>
#include "ledc_abi.h"
#define FRAME ((volatile uint8_t*)0x20013d08)
#define PIXEL ((void(*)(uint32_t,unsigned,unsigned,unsigned,unsigned))(LED_SET_PIXEL|1))
#define ORIGINAL ((void(*)(int,int,unsigned,unsigned,unsigned))0x52adb)
static const uint32_t objects[]={LED_ARM_OBJECT_0,LED_ARM_OBJECT_1,LED_ARM_OBJECT_2,LED_ARM_OBJECT_3};
static const uint8_t lanes[]={7,9,12,15,18,20,23,26};
void livePixel(int x,int y,unsigned r,unsigned g,unsigned b){
 if(FRAME[1]!=0xa7||FRAME[4]!=0x3d||FRAME[42]!=0x59||FRAME[45]!=0xe2||
    (FRAME[83]!=0x4c&&FRAME[83]!=0x4d)){
   ORIGINAL(x,y,r,g,b);return;
 }
 const int raw=FRAME[83]==0x4d;
 if(x<39)ORIGINAL(x,y,raw?0:r,raw?0:g,raw?0:b);
 if(x!=40||y!=12)return;
 unsigned level=*(volatile uint8_t*)LED_BRIGHTNESS;
 for(unsigned j=0;j<4;j++){
  uint32_t obj=objects[j];
  unsigned n=*(volatile uint16_t*)(obj+2);
  if(n!=52&&n!=60)continue;
  for(unsigned i=0;i<n;i++){
   unsigned h=n/2, pos=i%h;
   unsigned row=(pos*12+(h-1)/2)/(h-1);
   unsigned color=FRAME[raw?123+60*j+i:41*row+lanes[2*j+(i>=h)]];
   PIXEL(obj,i,(color>>5)*level/7,((color>>2)&7)*level/7,(color&3)*level/3);
  }
 }
}
