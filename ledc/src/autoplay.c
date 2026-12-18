#include "mailbox.h"
#include "autoplay.h"
#include "ledc_abi.h"
#define CALL(a,t) ((t)((a)|1u))
#define BYTE(a) (*(volatile uint8_t *)(a))
#define WORD(a) (*(volatile uint32_t *)(a))
extern int select_color(unsigned), play_gif(unsigned);
extern int active_gif_slot(void);
extern uint32_t uploaded_gifs(void);

static uint32_t now(void) { return CALL(LED_MILLIS,uint32_t(*)(void))(); }

void autoplay_initialize(void)
{
    CALL(0x98c8u,void(*)(void))();
    volatile uint32_t *p=(volatile uint32_t *)AUTO_STATE;
    for (unsigned i=0;i<sizeof(Autoplay)/4;i++) p[i]=0;
    box_reset();
    AUTO_STATE->enabled=1;AUTO_STATE->level=64;
    AUTO_STATE->color_ms=10000;
    AUTO_STATE->gif_ms=20000;
    // Stock Stream::timedRead at 0x133a4 reads timeout at object+8.
    // USB commands arrive in one write; avoid its default 1-second idle wait.
    WORD(0x200132fcu)=20;
}

int autoplay_transient(void) { return AUTO_STATE->applying != 0; }

void autoplay_manual(void)
{
    AUTO_STATE->started=now();
    AUTO_STATE->pending=0;
}

void autoplay_hold(void)
{
    autoplay_manual();
    AUTO_STATE->held=1;
    AUTO_STATE->hold_until=now()+5000;
}

static void poll(void)
{
    Autoplay *s=AUTO_STATE;
    if (!s->enabled || !s->ready || s->applying || s->upload_active) return;
    uint32_t t=now();
    if (s->held) {
        if ((int32_t)(t-s->hold_until)<0) return;
        s->held=0;
        s->started=t;
    }
    if (playlist_due(t,s->started,s->kind==1?s->gif_ms:s->color_ms)) s->pending=1;
    if (s->pending && s->decoder) BYTE(LED_GIF_ABORT)=1;
}

void autoplay_poll_gif(void)
{
    AUTO_STATE->decoder=1;
    box_poll();
    poll();
}

void autoplay_top(void)
{
    Autoplay *s=AUTO_STATE;
    s->decoder=0;
    box_poll();
    if (BYTE(LED_OPERATING)!=1 || !BYTE(LED_FILESYSTEM_MOUNTED)) return;
    if (!s->ready) {
        s->ready=1;
        s->kind=2;
        s->value=2;
        s->pending=1;
    }
    // Both color and GIF renderers read this same global brightness.
    BYTE(LED_BRIGHTNESS)=s->level;
    if(s->clear){
        s->clear=0;
        CALL(LED_CLEAR_OUTPUTS,void(*)(void))();
    }
    if(s->transfer && (int32_t)(now()-s->expires)>=0){
        s->transfer=0;s->enabled=1;s->pending=1;s->stop=0;
    }
    if(s->request){
        unsigned slot=s->request-1;
        s->request=0;s->applying=1;
        int err=play_gif(slot);
        s->applying=0;BYTE(LED_GIF_ABORT)=0;
        if(err){s->enabled=1;s->pending=1;}
        else{s->kind=1;s->value=slot;s->started=now();s->steps++;}
    }
    if (s->stop) {
        s->applying=1;
        unsigned c=WORD(LED_ACTIVE_COLOR);
        select_color(c>=3 && c<=69?c:3);
        s->applying=0;
        s->stop=0;
        s->pending=0;
        s->kind=2;s->value=c>=3 && c<=69?c:3;
    }
    if (!s->pending && !s->applying) {
        unsigned kind=BYTE(LED_RENDERER_STATE);
        int value=kind==1?active_gif_slot():(int)WORD(LED_ACTIVE_COLOR);
        if ((kind==1 || kind==2) && value>=0 && (s->kind!=kind || s->value!=(unsigned)value)) {
            s->kind=kind;s->value=(unsigned)value;s->started=now();
        }
    }
    poll();
    if (!s->enabled || !s->pending || s->upload_active || s->held) return;
    unsigned kind=s->kind,value=s->value;
    uint32_t bitmap=uploaded_gifs();
    s->applying=1;
    for (unsigned tries=0;tries<33;tries++) {
        playlist_next(kind,value,bitmap,&kind,&value);
        int result=kind==1?play_gif(value):select_color(value);
        if (!result) break;
        if (kind==1) bitmap &= ~(1u<<value);
        if (tries==32) { kind=2;value=3;select_color(3); }
    }
    // We are outside the decoder here; do not cancel the new GIF's first frame.
    BYTE(LED_GIF_ABORT)=0;
    s->applying=0;
    s->kind=kind;s->value=value;s->steps++;
    s->started=now();s->pending=0;
}
