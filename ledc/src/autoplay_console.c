// Included in service.c to share its validated File and committed-GIF helpers.
static int auto_equal(const char *a, const char *b)
{
    while (*a && *a==*b) { ++a;++b; }
    return *a==*b;
}

static char *auto_token(char **cursor)
{
    char *p=*cursor;
    while (*p==' ' || *p=='\r' || *p=='\n' || *p=='\t') ++p;
    if (!*p) { *cursor=p;return 0; }
    char *start=p;
    while (*p && *p!=' ' && *p!='\r' && *p!='\n' && *p!='\t') ++p;
    if (*p) *p++=0;
    *cursor=p;
    return start;
}

static int auto_number(const char *p, uint32_t *out)
{
    if (!p || !*p) return 0;
    uint32_t n=0;
    while (*p) {
        if (*p<'0' || *p>'9' || n>(0xffffffffu-(unsigned)(*p-'0'))/10) return 0;
        n=n*10+(unsigned)(*p++-'0');
    }
    *out=n;return 1;
}

static int auto_nibble(char c)
{
    if (c>='0' && c<='9') return c-'0';
    if (c>='a' && c<='f') return c-'a'+10;
    if (c>='A' && c<='F') return c-'A'+10;
    return -1;
}

static void auto_reply(const char *text)
{
    ORIGINAL(0x12bb0u,void(*)(void *,const char *))((void *)0x200132f4u,text);
}

static char *auto_decimal(char *p, uint32_t n)
{
    char digits[10];unsigned count=0;
    do { digits[count++]='0'+n%10;n/=10; } while (n);
    while (count) *p++=digits[--count];
    *p=0;return p;
}

static void auto_status(void)
{
    Autoplay *s=AUTO_STATE;
    char line[160],*p=line;
    const char *labels[]={"AUTO enabled="," mode="," value="," steps="," bitmap="," brightness="," color_ms="," gif_ms="};
    uint32_t values[]={s->enabled,s->kind,s->value,s->steps,uploaded_gifs(),BYTE(LED_BRIGHTNESS),s->color_ms,s->gif_ms};
    for (unsigned i=0;i<8;i++) {
        const char *q=labels[i];while (*q) *p++=*q++;
        p=auto_decimal(p,values[i]);
    }
    auto_reply(line);
}

int autoplay_console(void *string)
{
    const uint32_t *object=(const uint32_t *)string;
    const char *input=(const char *)object[0];
    unsigned length=object[2];
    if (length<4 || length>767 || input[0]!='a' || input[1]!='u' || input[2]!='t' || input[3]!='o' || (input[4] && input[4]!=' ' && input[4]!='\n' && input[4]!='\r')) {
        autoplay_manual();
        return -1;
    }
    char line[768];
    for (unsigned i=0;i<length;i++) line[i]=input[i];
    line[length]=0;
    char *cursor=line;
    auto_token(&cursor);
    char *command=auto_token(&cursor),*a=auto_token(&cursor),*b=auto_token(&cursor),*c=auto_token(&cursor);
    Autoplay *s=AUTO_STATE;
    if (!command || auto_token(&cursor)) goto bad;
    if (auto_equal(command,"status") && !a) { auto_status();return 0; }
    if (auto_equal(command,"off") && !a) {
        s->enabled=0;s->pending=0;s->stop=1;BYTE(LED_GIF_ABORT)=1;
        auto_reply("AUTO OK off");return 0;
    }
    if ((auto_equal(command,"on") || auto_equal(command,"gif")) && !a && !s->upload_active) {
        s->enabled=1;s->held=0;s->pending=1;
        if (auto_equal(command,"gif")) { s->kind=2;s->value=69; }
        if (s->decoder) BYTE(LED_GIF_ABORT)=1;
        auto_reply("AUTO OK on");return 0;
    }
    if (auto_equal(command,"next") && !a) {
        s->pending=1;if (s->decoder) BYTE(LED_GIF_ABORT)=1;
        auto_reply("AUTO OK next");return 0;
    }
    uint32_t x,y,z;
    if (auto_equal(command,"timing") && auto_number(a,&x) && auto_number(b,&y) && !c && x>=250 && y>=250 && x<=3600000 && y<=3600000) {
        s->color_ms=x;s->gif_ms=y;autoplay_manual();auto_reply("AUTO OK timing");return 0;
    }
    if (s->enabled || s->decoder) { auto_reply("AUTO ERR pause-first");return 0; }
    if (auto_equal(command,"begin") && auto_number(a,&x) && auto_number(b,&y) && auto_number(c,&z) && x<32 && y && y<=MAX_FILE) {
        char path[]="/BF00.TMP";path[3]='0'+x/10;path[4]='0'+x%10;
        File f;int ok=open_file(&f,path,0x0b);close_file(&f);
        if (!ok) goto io;
        s->upload_slot=x;s->upload_size=y;s->upload_crc=z;s->upload_at=0;s->upload_active=1;
        auto_reply("AUTO OK begin");return 0;
    }
    if (auto_equal(command,"data") && auto_number(a,&x) && b && !c && s->upload_active && x==s->upload_at) {
        uint8_t data[256];unsigned count=0;
        while (*b) {
            int hi=auto_nibble(*b++);
            if (!*b) goto bad;
            int lo=auto_nibble(*b++);
            if (hi<0 || lo<0 || count==sizeof(data)) goto bad;
            data[count++]=(hi<<4)|lo;
        }
        if (!count || count>s->upload_size-x) goto bad;
        char path[]="/BF00.TMP";path[3]='0'+s->upload_slot/10;path[4]='0'+s->upload_slot%10;
        File f;int ok=open_file(&f,path,3);
        if (ok) ok=file_size(&f)==x && ORIGINAL(LED_FILE_SEEK,int(*)(void *,unsigned))(&f,x) && write_file(&f,data,count)==count;
        close_file(&f);
        if (!ok) goto io;
        s->upload_at+=count;
        auto_reply("AUTO OK data");return 0;
    }
    if (auto_equal(command,"commit") && !a && s->upload_active && s->upload_at==s->upload_size) {
        int result=publish_gif(s->upload_slot,s->upload_size,s->upload_crc);
        if (result) { auto_reply("AUTO ERR verify");return 0; }
        s->upload_active=0;auto_reply("AUTO OK commit");return 0;
    }
    if (auto_equal(command,"cancel") && !a) {
        s->upload_active=0;auto_reply("AUTO OK cancel");return 0;
    }
bad:
    auto_reply("AUTO ERR arguments");return 0;
io:
    auto_reply("AUTO ERR storage");return 0;
}
