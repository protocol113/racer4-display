#pragma once
#include <stdint.h>

typedef struct {
    uint32_t enabled, pending, started, color_ms, gif_ms;
    uint32_t kind, value, steps, applying, decoder, stop, ready;
    uint32_t hold_until, held;
    uint32_t upload_slot, upload_size, upload_crc, upload_at, upload_active;
    uint32_t level,request,transfer,expires,clear;
} Autoplay;
#define AUTO_STATE ((Autoplay *)0x20013aa0u)
void autoplay_initialize(void);
void autoplay_top(void);
void autoplay_poll_gif(void);
void autoplay_manual(void);
void autoplay_hold(void);
int autoplay_transient(void);
int autoplay_console(void *string);

static inline void playlist_next(unsigned kind, unsigned value, uint32_t bitmap,
                                 unsigned *next_kind, unsigned *next_value)
{
    unsigned start = kind == 1 && value < 32 ? value + 1 : 0;
    for (unsigned i = start; i < 32; ++i)
        if (bitmap & (1u << i)) {
            *next_kind = 1;
            *next_value = i;
            return;
        }
    for (unsigned i=0;i<32;i++)
        if (bitmap & (1u<<i)) {
            *next_kind=1;*next_value=i;return;
        }
    // Static fallback only when every GIF slot is missing or corrupt.
    *next_kind=2;*next_value=3;
}

static inline int playlist_due(uint32_t now, uint32_t started, uint32_t dwell)
{
    return (uint32_t)(now - started) >= dwell;
}
