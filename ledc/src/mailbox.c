// Included in service.c. No allocation, interrupts, pin mux or UART changes.
_Static_assert(sizeof(Mailbox)<=0x400,"reserved RAM exceeded");
_Static_assert(sizeof(Autoplay)<=0x160,"autoplay overlap");
void box_reply(const uint8_t *p,unsigned n){
 if(n>32)return;
 for(unsigned i=0;i<n;i++)BOX->reply[i]=p[i];
 BOX->count=n;
}
void box_poll(void){
 if(BOX->magic!=BOX_MAGIC||!AUTO_STATE->ready||AUTO_STATE->applying)return;
 uint32_t seq=BOX->request;
 if(!seq||seq==BOX->complete)return;
 __asm volatile("dmb" ::: "memory");
 uint32_t n=BOX->length;
 uint8_t *p=BOX->packet;
 BOX->count=0;
 if(n>=9 && n<=146 && p[0]==0 && p[1]+5u==n && crc32(p,n)==BOX->checksum &&
   ((p[2]==0xe2 && n==11 && (p[8]==137||p[8]==138)) ||
    (p[2]==0xe0 && n>=18 && AUTO_STATE->transfer && !AUTO_STATE->decoder &&
     p[8]>=1 && p[8]<=3))){
     file_service(0,p);
 }
 __asm volatile("dmb" ::: "memory");
 BOX->complete=seq;
}
