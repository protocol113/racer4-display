#pragma once
#include <stdint.h>
// Reserved between the autoplay state and patched heap. Request is published
// last, response is published after the renderer has consumed the packet.
typedef struct {
 volatile uint32_t magic, request, complete, length, checksum;
 uint8_t packet[148];
 uint8_t reply[32];
 volatile uint32_t count;
} Mailbox;
#define BOX ((Mailbox*)0x20013c00u)
#define BOX_MAGIC 0x34434c52u
#define FROM_BOX(p) ((const void*)(p)==(const void*)BOX->packet)
void box_poll(void);
void box_reply(const uint8_t*,unsigned);
static inline void box_reset(void){
 BOX->magic=0;BOX->request=0;BOX->complete=0;BOX->count=0;
 __asm volatile("dmb" ::: "memory");
 BOX->magic=BOX_MAGIC;
}
