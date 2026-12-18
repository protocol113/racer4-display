// USB-only single-line DAP transport. Stop-and-wait. A lost reply is
// recoverable without executing the transfer again, even for AP writes.
#include <esp_rom_crc.h>
uint32_t checkLine(const String&s){
 return esp_rom_crc32_le(0,(const uint8_t*)s.c_str(),s.length());
}
// Finish each transfer with a short USB packet even at ring-buffer wrap.
void sendDapFrame(const String&frame){
 Serial.write((const uint8_t*)frame.c_str(),frame.length());
 Serial.flush();
 Serial.write((uint8_t)'\n');
}
void usbDap(const char *line){
 static String prev,answer;
 static uint8_t packet[512],response[512];
 String msg=line;
 int split=msg.lastIndexOf(' ');
 if(split<12||split+9!=int(msg.length()))return;
 String body=msg.substring(0,split);
 char crc[10];snprintf(crc,sizeof crc,"%08lx",checkLine(body));
 if(msg.substring(split+1)!=crc)return;
 // Bind this transport to a per-boot nonce, so replay after restart fails.
 static uint32_t boot=esp_random()|1;
 char nonce[10];snprintf(nonce,sizeof nonce,"%08lx",boot);
 int cut=body.indexOf(' ',6);
 if(cut!=22)return;
 String id=body.substring(6,cut);
 if(body.substring(23,31)!=nonce && body.substring(23)!="hello")return;
 if(body==prev){sendDapFrame(answer);return;}
 Guard g;if(!g.ok)return;
 probe::expire();
 String result;
 if(body.substring(23)=="hello"){result=nonce;}
 else {
  int off=31;
  if(body[off++]!=' ')return;
  int len=int(body.length())-off;
  if(len<=0||len>1024||(len&1))return;
  for(int i=0;i<len;i++){
   char c=body[off+i];
   int v=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;
   if(v<0)return;
   if(i&1)packet[i/2]|=v;else packet[i/2]=v<<4;
  }
  // Give USB exclusive use of J3 before connecting the debugger.
  if(packet[0]==2){
   if(quick::saving)return;
   quick::stop();
   if(live::running)live::stop();
   cycling=false;
  }
  int m=((link4.mode&&link4.mode!=3)||restartAt)?0:probe::packet(packet,len/2,response);
  if(!m)result="error";
  else{
   if(packet[0])probe::last=millis();
   const char*h="0123456789abcdef";result.reserve(2*m);
   for(int i=0;i<m;i++){result+=h[response[i]>>4];result+=h[response[i]&15];}
  }
 }
 String reply="R4ACK "+id+" "+result;
 snprintf(crc,sizeof crc,"%08lx",checkLine(reply));
 String frame="\n"+reply+" "+crc;
 if(body.substring(23)!="hello"){
  prev=body;answer=frame;
 }
 sendDapFrame(frame);
}
