#include <stdint.h>
#include "autoplay.h"
#define U(a) (*(volatile uint32_t*)(a))
#define B(a) (*(volatile uint8_t*)(a))
#define CALL(a) ((void(*)(void))((a)|1u))()
typedef struct {uint8_t flags[2]; uint16_t count,n,pin; uint8_t *pixels;} Strip;
static Strip *const strips[]={(Strip*)0x200025bc,(Strip*)0x20002764,(Strip*)0x200027d8,(Strip*)0x20002834,(Strip*)0x20002850};
enum {MAX=3*(338+224)};
typedef struct {
 unsigned magic,frames,starts,done,blends,black,blocked,step,minSum,peak,errors,delta;
 uint8_t *last,*from,*out;
 unsigned valid,armed,index;
 unsigned studio,enter,leave,prev,firstUs,maxUs,blankOut,clockOK;
 uint8_t *canvas;
 unsigned pending,entryUs,exitUs,loading,loadMax,loadFrames;
} State;
// Above the streaming mailbox (last word 0x20013f20), below heap.
#define S ((State*)0x20013f30)
_Static_assert(sizeof(State)<=0xd0,"overlap");
void initMix(void){
 for(unsigned i=0;i<sizeof(State);i++)B(0x20013f30+i)=0;
 uint8_t *m=((uint8_t*(*)(unsigned))0x156f9)(4*MAX);
 if(m){for(unsigned i=0;i<4*MAX;i++)m[i]=0;S->last=m;S->from=m+MAX;S->out=m+2*MAX;S->canvas=m+3*MAX;
  U(0xe000edfc)|=1u<<24; U(0xe0001000)|=1;
  S->clockOK=U(0xe0001000)&1;
  U(0x20013d00)=U(0x20013d04)=0;
  S->magic=0x58464d32;}
 CALL(0x6090);
}
static void arm(void){
 if(S->valid&&!S->armed){
  uint8_t *t=S->from;S->from=S->last;S->last=t;
  S->armed=1;S->step=0;S->starts++;S->minSum=~0u;S->peak=0;
 }
}
// Decoder abort, repeated renderer selection and post-loop blanking.
// Reset only the decoder canvas. Never send its cleared contents to the strips.
void boundary(void){
 if(B(0x20002700)!=1||!AUTO_STATE->level||AUTO_STATE->transfer||S->magic!=0x58464d32){
  CALL(0x5d18);return;
 }
 if(!S->studio&&(AUTO_STATE->request||AUTO_STATE->pending||AUTO_STATE->applying))arm();
 U(0x20001be4)=0;
 S->blocked++;
 for(unsigned j=0;j<5;j++){
  Strip *s=strips[j];
  for(unsigned k=0;k<s->n;k++)s->pixels[k]=0;
 }
}
void dispose(void){
 if(B(0x20002700)==1&&AUTO_STATE->level)boundary();
 else CALL(0x5d18);
}
static void show(void){((void(*)(int,int))0x5b65)(0,0);}
static void composite(unsigned studio){
 if(!AUTO_STATE->level||AUTO_STATE->transfer){S->loading=0;S->valid=S->armed=0;return;}
 if(!studio&&B(0x20001a54))return;
 if(S->magic!=0x58464d32){show();return;}
 unsigned n=0,sum=0;
 uint8_t *saved[5];
 for(unsigned j=0;j<5;j++){
  Strip *s=strips[j];
  if(!s->pixels||!s->n||n+s->n>MAX){S->errors++;show();return;}
  saved[j]=s->pixels;
  for(unsigned k=0;k<s->n;k++)sum+=saved[j][k];
  n+=s->n;
 }
 unsigned idx=U(0x200026b8);
 if(studio!=S->studio){
  S->studio=studio;S->armed=0;arm();
  if(studio)S->enter++;else S->leave++;
  S->pending=1;S->maxUs=0;
 }else if(!studio&&idx!=S->index){if(S->step)S->armed=0;arm();}
 if(!studio)S->index=idx;
 if(!sum&&S->armed){S->blocked++;return;}
 // For a slow GIF, issue additional blends during its own frame hold.
 // SAMD millis stops for about 10 ms of each physical strip update.
 unsigned ticks=U(0x20002248);
 unsigned parts=ticks>=36?12:(ticks+1)/3;
 if(!parts||!S->armed||studio)parts=1;
 if(parts>12-S->step&&S->armed)parts=12-S->step;
 for(unsigned part=0;part<parts;part++){
 if(part){
  ((void(*)(unsigned))0x52be5)(30);
  if((U(0x20013d00)&&!S->loading)||B(0x20001a54)||!AUTO_STATE->level||AUTO_STATE->transfer)return;
 }
 unsigned a=256;
 if(S->armed){
  unsigned x=++S->step*256/12;
  a=x*x*(768-2*x)>>16;
 }
 unsigned total=0,offset=0,diff=0;
 for(unsigned j=0;j<5;j++){
  Strip *s=strips[j];
  s->pixels=S->out+offset;
  for(unsigned k=0;k<s->n;k++,offset++){
   unsigned b=saved[j][k],v=b;
   if(a<256){
    unsigned f=S->from[offset];
    v=(b*a+f*(256-a)+128)>>8;
    diff+=v!=b&&v!=f;
   }
   S->out[offset]=v;total+=v;
  }
 }
 if(total||!S->armed){
  show();
  unsigned now=U(0xe0001004),us=(now-S->prev)/120;
  if(studio&&S->loading==1){S->loadFrames++;if(us>S->loadMax)S->loadMax=us;}
  if(S->pending){
   S->firstUs=us;S->pending=0;
   if(studio)S->entryUs=us;else S->exitUs=us;
  }else if(S->armed&&us>S->maxUs)S->maxUs=us;
  S->prev=now;
  if(!total)S->blankOut++;
  for(unsigned k=0;k<n;k++)S->last[k]=S->out[k];
  S->valid=total!=0;S->frames++;
  if(S->armed){
   S->blends++;S->delta+=diff;
   if(!total)S->black++;
   if(total<S->minSum)S->minSum=total;
   if(total>S->peak)S->peak=total;
   if(a==256){S->done++;S->armed=0;}
  }
 }else{S->blocked++;S->step--;}
 for(unsigned j=0;j<5;j++)strips[j]->pixels=saved[j];
 if(!S->armed)break;
 }
}

// Publish sequence last. Leave the native GIF canvas intact for delta frames.
#define SEQ U(0x20013d00)
#define ACK U(0x20013d04)
#define NOW() ((unsigned(*)(void))0x124bd)()
static void paint(unsigned id){
  uint8_t *saved[5];unsigned offset=0;
  for(unsigned j=0;j<5;j++){
   Strip *s=strips[j];
   if(!s->pixels||offset+s->n>MAX){S->errors++;SEQ=0;return;}
   saved[j]=s->pixels;offset+=s->n;
  }
  offset=0;
  for(unsigned j=0;j<5;j++){
   strips[j]->pixels=S->canvas+offset;offset+=strips[j]->n;
  }
  for(unsigned i=0;i<533;i++){
   unsigned c=B(0x20013d08+i);
   ((void(*)(int,int,unsigned,unsigned,unsigned))0x52adb)(i%41,i/41,(c>>5)*255/7,((c>>2)&7)*255/7,(c&3)*85);
  }
  composite(1);
  for(unsigned j=0;j<5;j++)strips[j]->pixels=saved[j];
  U(0x20013f20)=NOW();ACK=id;
}
static void stream(void){
 if(!SEQ||S->magic!=0x58464d32||B(0x20001a54))return;
 unsigned last=NOW();
 while(SEQ&&NOW()-last<2400){
  CALL(0x5207c);
  if(B(0x20001a54)||!AUTO_STATE->level||AUTO_STATE->transfer)break;
  unsigned id=SEQ;
  if(!id||id==ACK)continue;
  paint(id);
  last=NOW();
 }
 if(SEQ&&B(0x20001a54)&&AUTO_STATE->level&&(AUTO_STATE->request||AUTO_STATE->pending)){
  S->loading=1;S->loadMax=0;S->loadFrames=0;
 }else SEQ=0;
 U(0x20001be4)=0;
}
static void serviceLoad(void){
 if(S->magic!=0x58464d32||S->loading!=1)return;
 unsigned id=SEQ;
 if(id&&id!=ACK)paint(id);
}
// Yield between external storage transactions, only after chip select is high.
void readEnd(unsigned pin,unsigned value){
 ((void(*)(unsigned,unsigned))0x129a9)(pin,value);
 serviceLoad();
 if(S->magic==0x58464d32&&!S->loading&&SEQ&&!B(0x20001a54)&&!AUTO_STATE->transfer&&!AUTO_STATE->applying&&AUTO_STATE->ready){
  unsigned id=SEQ;if(id&&id!=ACK)paint(id);
 }
}
unsigned clockMix(void){
 if(S->loading==1){serviceLoad();return ~0u;}
 if(S->loading==2){SEQ=0;if(NOW()-U(0x20013f20)>1500)S->loading=0;return ((unsigned(*)(void))0x52bd9)();}
 if(SEQ)stream();
 if(B(0x20001a54))return ~0u;
 return ((unsigned(*)(void))0x52bd9)();
}
void mix(void){
 if(S->loading==1){
  if(B(0x20001a54))return;
  serviceLoad();
  unsigned lit=0;
  for(unsigned j=0;j<5;j++){
   Strip *s=strips[j];
   for(unsigned k=0;k<s->n;k++)lit|=s->pixels[k];
  }
  if(!lit&&SEQ){S->blocked++;return;}
  // Acknowledge on a separate word, immune to an in-flight frame write.
  SEQ=0;S->loading=2;
 }else if(SEQ&&!S->loading)stream();
 if(!B(0x20001a54))composite(0);
}
