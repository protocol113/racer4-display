#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <esp_http_server.h>
#include <mqtt_client.h>
#include <cJSON.h>
#include <Update.h>
#include "identity.h"
extern "C" httpd_handle_t serve(esp_err_t (*)(httpd_req_t*),const char*,const char*);
#include "link.h"
#include "ui.h"
#include "swd.h"
#include <esp_ota_ops.h>
#include <mbedtls/sha256.h>
#define VERSION "0.1.0-display"
Preferences prefs;
SemaphoreHandle_t gate;
esp_mqtt_client_handle_t mq=nullptr;
volatile bool connected=false;
volatile uint32_t restartAt=0;
String history[24];unsigned cursor=0;
uint32_t due=0;
int dwell=20,index4=0,resumeLevel=64;
bool cycling=false,shuffle4=false;
uint8_t playlist[32];int count4=0;
const char* names[]={"Colours","Nightrider","Aurora","TwinComets","Reactor","PrismHelix","SolarTide","NeonGrid"};
String effect(int i){return i<0?"Idle":i<8?String(names[i]):String("Slot ")+i;}
void log4(String msg){history[cursor++%24]=String(millis()/1000)+"s "+msg;Serial.println(msg);}
struct Guard{
 bool ok;
 Guard():ok(xSemaphoreTake(gate,pdMS_TO_TICKS(500))==pdTRUE){}
 ~Guard(){if(ok)xSemaphoreGive(gate);}
};
struct Json{
 cJSON *j;
 Json(const char*s):j(cJSON_Parse(s)){}
 ~Json(){cJSON_Delete(j);}
 cJSON* item(const char*k){return cJSON_GetObjectItemCaseSensitive(j,k);}
 int num(const char*k,int fallback=-1){auto a=item(k);return cJSON_IsNumber(a)&&a->valuedouble==a->valueint?a->valueint:fallback;}
 String str(const char*k){auto a=item(k);return cJSON_IsString(a)?String(a->valuestring):String();}
};
extern bool trial;
String state(){
 char s[640];auto &l=link4;
 snprintf(s,sizeof s,"{\"version\":\"%s\",\"ip\":\"%s\",\"uptime\":%lu,\"free_heap\":%u,\"rssi\":%d,\"mqtt\":%s,\"mode\":%d,\"rx\":%d,\"tx\":%d,\"baud\":%d,\"dst\":%d,\"src\":%d,\"bytes\":%u,\"frames\":%u,\"timeouts\":%u,\"last_ack_ms_ago\":%ld,\"extended\":%s,\"slots\":%u,\"slot\":%d,\"brightness\":%d,\"seconds\":%d,\"cycling\":%s,\"playlist\":[",
 VERSION,(WiFi.isConnected()?WiFi.localIP():WiFi.softAPIP()).toString().c_str(),millis()/1000,ESP.getFreeHeap(),WiFi.RSSI(),connected?"true":"false",l.mode,l.rx,l.tx,l.baud,l.dst,l.src,l.bytes,l.frames,l.errors,l.last?long(millis()-l.last):-1L,l.ext?"true":"false",l.bitmap,l.slot,l.level,dwell,cycling?"true":"false");
 String v=s;for(int i=0;i<count4;i++){if(i)v+=',';v+=playlist[i];}return v+"],\"shuffle\":"+String(shuffle4?"true":"false")+",\"swd\":"+String(probe::active?"true":"false")+",\"station\":"+String(WiFi.isConnected()?"true":"false")+",\"joining\":"+String(trial?"true":"false")+"}";
}
void publish(const char *topic,String s){if(connected)esp_mqtt_client_publish(mq,topic,s.c_str(),s.length(),1,1);}
void notify(){
 auto &l=link4;
 bool online=l.last && millis()-l.last<45000;
 publish(available.c_str(),online?"online":"offline");
 if(online)publish(stateTopic.c_str(),String("{\"state\":\"")+(l.level>0?"ON":"OFF")+"\",\"brightness\":"+max(l.level,0)+",\"effect\":\""+effect(l.slot)+"\"}");
}
bool play(int i){
 auto &l=link4;
 if(i<0||i>31||!(l.bitmap&(1u<<i)))return false;
 bool ok=l.ext?l.rpc(138,2,i):l.rpc(137,1,i);
 if(ok){l.slot=i;due=millis()+dwell*1000u;}
 return ok;
}
bool brightness(int x){
 if(x<0||x>255||!link4.ext||!link4.rpc(138,1,x))return false;
 link4.level=x;if(x){resumeLevel=x;if(prefs.getInt("level",64)!=x)prefs.putInt("level",x);}return true;
}
int nextIndex(){
 if(count4<=1)return 0;
 if(shuffle4)return (index4+1+esp_random()%(count4-1))%count4;
 return (index4+1)%count4;
}
bool action(Json& j){
 auto &l=link4;
 if(l.mode!=2&&l.mode!=3)return false;
 String cmd=j.str("cmd");
 if(cmd=="probe"||!l.last||millis()-l.last>45000){if(!l.probe())return false;}
 if(cmd=="probe")return true;
 if(cmd=="play"){if(!play(j.num("slot")))return false;cycling=false;return true;}
 if(cmd=="next"||cmd=="cycle"){
  if(!prefs.isKey("order")){count4=0;for(int i=0;i<32;i++)if(l.bitmap&(1u<<i))playlist[count4++]=i;}
  if(!count4||(!l.ext&&cmd=="cycle"))return false;
  if(cmd=="cycle"){
   int secs=j.num("seconds",dwell);
   if(secs<1||secs>3600)return false;
   dwell=secs;shuffle4=cJSON_IsTrue(j.item("shuffle"));
  }else for(int k=0;k<count4;k++)if(playlist[k]==l.slot)index4=k;
  int i=cmd=="cycle"?0:nextIndex();
  if(!play(playlist[i]))return false;
  index4=i;if(cmd=="cycle")cycling=true;return true;
 }
 if(cmd=="resume"){if(!l.ext||!l.rpc(138,3))return false;cycling=false;return true;}
 if(cmd=="brightness")return brightness(j.num("value"));
 if(cmd=="off")return brightness(0);
 if(cmd=="on")return brightness(resumeLevel);
 if(cmd=="light"){
  String fx=j.str("effect"),power=j.str("state");int x=j.num("brightness");
  if(fx.length()){
   int i=0;while(i<32&&effect(i)!=fx)i++;
   if(!play(i))return false;cycling=false;
  }
  if(power=="OFF")return brightness(0);
  if(x>=0)return brightness(x);
  if(power=="ON"&&l.level<=0)return brightness(resumeLevel);
  return fx.length()||power=="ON";
 }
 return false;
}
QueueHandle_t commands;
struct Msg{char data[256];};
void mqttEvent(void*,esp_event_base_t,int32_t id,void*data){
 auto e=(esp_mqtt_event_handle_t)data;
 if(id==MQTT_EVENT_CONNECTED){
  esp_mqtt_client_subscribe(mq,commandTopic.c_str(),1);
  connected=true;
 }else if(id==MQTT_EVENT_DISCONNECTED)connected=false;
 else if(id==MQTT_EVENT_DATA&&!e->retain&&e->total_data_len==e->data_len&&e->data_len>0&&e->data_len<256){
  Msg m={};memcpy(m.data,e->data,e->data_len);xQueueSend(commands,&m,0);
 }
}
void discovery(){
 String s=R"({"name":"Racer4","unique_id":"@id@","schema":"json","command_topic":"racer4/@id@/set","state_topic":"racer4/@id@/state","availability_topic":"racer4/@id@/available","brightness":true,"effect":true,"effect_list":[)";
 s.replace("@id@",device);
 for(int i=0;i<32;i++){if(i)s+=',';s+="\""+effect(i)+"\"";}
 publish(discoveryTopic.c_str(),s+"]}");notify();
}
void startBroker(){
 String host=prefs.getString("broker","");if(!host.length()||mq)return;
 String u=prefs.getString("user",""),pw=prefs.getString("mqpass","");
 esp_mqtt_client_config_t c={};c.host=host.c_str();c.port=prefs.getInt("port",1883);
 c.username=u.length()?u.c_str():nullptr;c.password=pw.length()?pw.c_str():nullptr;
 c.client_id=device;c.lwt_topic=available.c_str();c.lwt_msg="offline";c.lwt_retain=1;c.lwt_qos=1;
 mq=esp_mqtt_client_init(&c);if(!mq)return;
 esp_mqtt_client_register_event(mq,MQTT_EVENT_ANY,mqttEvent,nullptr);
 esp_mqtt_client_start(mq);
}
#include "usb.h"
bool recvAll(Request*r,uint8_t*p,size_t n){
 if(!r->web)return usbRead(p,n);
 while(n){int m=httpd_req_recv(r->web,(char*)p,n);if(m<=0)return false;p+=m;n-=m;}return true;
}
String header(Request*r,const char*k){
 if(!r->web)return r->meta->str(k);
 char val[128]={};if(httpd_req_get_hdr_value_str(r->web,k,val,sizeof val)!=ESP_OK)return "";return String(val);
}
esp_err_t send4(Request*r,String s,const char*status="200 OK",const char*type="application/json"){
 if(!r->web){r->replied=true;usbReply(atoi(status),s,type);return ESP_OK;}
 httpd_resp_set_hdr(r->web,"Cache-Control","no-store");
 httpd_resp_set_hdr(r->web,"X-Content-Type-Options","nosniff");
 httpd_resp_set_hdr(r->web,"X-Frame-Options","DENY");
 httpd_resp_set_type(r->web,type);httpd_resp_set_status(r->web,status);
 return httpd_resp_send(r->web,s.c_str(),s.length());
}
bool ota(Request*r){
 auto expected=header(r,"X-SHA256");
 if(expected.length()!=64||r->content_len<512||r->content_len>0x1e0000)return false;
 uint8_t block[1024],hash[32];size_t n=r->content_len;
 if(!Update.begin(n))return false;
 mbedtls_sha256_context sha;mbedtls_sha256_init(&sha);mbedtls_sha256_starts_ret(&sha,0);
 bool ok=true;
 while(n){
  size_t m=min(n,sizeof block);
  if(!recvAll(r,block,m)||(n==r->content_len&&(block[0]!=0xe9||block[12]!=5||block[13]!=0))||Update.write(block,m)!=m){ok=false;break;}
  mbedtls_sha256_update_ret(&sha,block,m);n-=m;
 }
 mbedtls_sha256_finish_ret(&sha,hash);mbedtls_sha256_free(&sha);
 char hex[65];for(int i=0;i<32;i++)sprintf(hex+2*i,"%02x",hash[i]);
 if(!ok||expected!=hex||!Update.end()){Update.abort();return false;}
 restartAt=millis()+1800;return true;
}
bool gif(Request*r){
 auto &l=link4;String v=header(r,"X-Slot");int s=v.toInt();
 if(String(s)!=v||s<0||s>31||r->content_len<16||r->content_len>65535||!l.probe()||!l.ext)return false;
 if(l.bitmap&(1u<<s)&&header(r,"X-Replace")!="yes")return false;
 uint8_t buf[128];int off=0,total=r->content_len;uint32_t crc=~0u;
 bool ok=false;
 if(!l.rpc(138,4))return false;
 delay(200);
 while(off<total){
  int n=min(total-off,128);
  if(!recvAll(r,buf,n)||(!off&&(memcmp(buf,"GIF8",4)||dan::read(buf+6,2)!=42||dan::read(buf+8,2)!=13)))break;
  if(!l.file(off?2:1,s,off,buf,n,~dan::update(~0u,buf,n)))break;
  crc=dan::update(crc,buf,n);off+=n;
 }
 if(off==total)ok=l.file(3,s,total,nullptr,0,~crc);
 l.rpc(138,3);cycling=false;if(ok)l.bitmap|=1u<<s;
 return ok;
}

bool joinTrial(Json&j);
bool configure(String path,Json &j){
 if(path=="/api/playlist"){
  auto a=j.item("slots");int d=j.num("seconds"),n=cJSON_GetArraySize(a);
  if(!cJSON_IsArray(a)||n<1||n>32||d<1||d>3600)return false;
  for(int i=0;i<n;i++){auto x=cJSON_GetArrayItem(a,i);if(!cJSON_IsNumber(x)||x->valueint!=x->valuedouble||x->valueint<0||x->valueint>31)return false;}
  count4=n;dwell=d;index4=0;for(int i=0;i<n;i++)playlist[i]=cJSON_GetArrayItem(a,i)->valueint;
  return prefs.putBytes("order",playlist,n)==(unsigned)n&&prefs.putInt("seconds",d);
 }
 if(path=="/api/uart")return false;
 if(path=="/api/mqtt"){
  String b=j.str("broker"),u=j.str("user"),p=j.str("password");int port=j.num("port");
  if(!cJSON_IsString(j.item("broker"))||b.length()>120||u.length()>100||p.length()>128||port<1||port>65535)return false;
  prefs.putString("broker",b);prefs.putInt("port",port);prefs.putString("user",u);prefs.putString("mqpass",p);
 }else if(path!="/api/reboot")return false;
 restartAt=millis()+1500;return true;
}
#include "pair.h"
esp_err_t dispatch(Request*r,bool local=false){
 String path=r->uri;
 if(path=="/"&&r->method==HTTP_GET)return send4(r,ui,"200 OK","text/html; charset=utf-8");
 auto auth=header(r,"Authorization");
 bool admin=!r->web;

 Guard g;if(!g.ok)return send4(r,"Busy","503 Service Unavailable","text/plain");
 if(!local){
  if(r->web&&r->method==HTTP_POST){
   String origin=header(r,"Origin");
   if(httpd_req_get_hdr_value_len(r->web,"Origin")&&origin!="https://"+header(r,"Host"))return send4(r,"Forbidden","403 Forbidden");
  }
  admin=admin||trustedBrowser(r);
  if(path=="/api/pair"||path=="/api/invite"||path=="/api/forget")return pairing(r,admin);
  if(!admin&&auth!=String("Bearer ")+agent && (auth.length()||!WiFi.isConnected()||(path!="/api/status"&&!(path=="/api/control"&&r->method==HTTP_POST&&header(r,"Content-Type")=="application/json"))))
   return send4(r,"Pair to continue","401 Unauthorized","text/plain");
 }
 if(r->method==HTTP_GET){
  if(path=="/api/network"&&!r->web){
   Json network("{}");
   cJSON_AddBoolToObject(network.j,"joining",trial);
   cJSON_AddBoolToObject(network.j,"station",WiFi.isConnected());
   cJSON_AddStringToObject(network.j,"connected_ssid",WiFi.SSID().c_str());
   cJSON_AddStringToObject(network.j,"ip",WiFi.localIP().toString().c_str());
   char *json=cJSON_PrintUnformatted(network.j);
   if(!json)return ESP_FAIL;
   String result=json;cJSON_free(json);return send4(r,result);
  }
  if(path=="/api/device"&&!r->web)return send4(r,String("{\"host\":\"")+networkName+"\"}");
  if(path=="/api/admin"&&admin)return send4(r,"{}");
  if(path=="/api/status")return send4(r,state());
  if(path=="/api/logs"){
   String t;for(unsigned i=cursor>24?cursor-24:0;i<cursor;i++)t+=history[i%24]+"\n";
   return send4(r,t,"200 OK","text/plain");
  }
 }
 if(r->method!=HTTP_POST||(!admin&&path!="/api/control"))return send4(r,"Forbidden","403 Forbidden","text/plain");
 probe::expire();
 if(path=="/api/swd"){
  if(r->web)return send4(r,"USB only","403 Forbidden");
  static uint8_t data[1024],reply[512];
  int n=r->content_len;
  if((link4.mode&&link4.mode!=3)||restartAt||n<2||n>1024||(n&1)||!recvAll(r,data,n))
   return send4(r,"SWD unavailable","409 Conflict","text/plain");
  for(int i=0;i<n;i++){
   char c=data[i];
   if(c>='0'&&c<='9')data[i]=c-'0';
   else if(c>='a'&&c<='f')data[i]=c-'a'+10;
   else return send4(r,"Invalid hex","400 Bad Request","text/plain");
  }
  for(int i=0;i<n/2;i++)data[i]=16*data[i*2]+data[i*2+1];
  int m=probe::packet(data,n/2,reply);
  if(!m)return send4(r,"Invalid packet or inactive SWD","409 Conflict","text/plain");
  if(data[0]!=0)probe::last=millis();
  const char*h="0123456789abcdef";String result;result.reserve(2*m);
  for(int i=0;i<m;i++){result+=h[reply[i]>>4];result+=h[reply[i]&15];}
  return send4(r,result,"200 OK","text/plain");
 }
 if(probe::active)return send4(r,"Disconnect SWD first","409 Conflict","text/plain");
 bool ok=false;
 if(path=="/api/ota")ok=ota(r);
 else if(path=="/api/gif")ok=gif(r);
 else{
  char body[1025]={};
  if(!r->content_len||r->content_len>=sizeof body||!recvAll(r,(uint8_t*)body,r->content_len))return ESP_FAIL;
  Json j(body);
  if(cJSON_IsObject(j.j))ok=path=="/api/control"?action(j):path=="/api/wifi"?joinTrial(j):configure(path,j);
 }
 log4(String(path=="/api/ota"||path=="/api/gif"||path=="/api/control"?path:String("configuration"))+(ok?" OK":" rejected or no ACK"));
 if(ok&&path=="/api/control")notify();
 if(ok)return send4(r,"{\"ok\":true}");
 if(r->web)httpd_resp_set_hdr(r->web,"Connection","close");
 send4(r,"Check settings, link, firmware support and slot availability","409 Conflict","text/plain");return ESP_FAIL;
}
esp_err_t handler(httpd_req_t*r){Request req(r);return dispatch(&req);}
extern "C" httpd_handle_t serve_lights(esp_err_t (*)(httpd_req_t*));
esp_err_t lights(httpd_req_t*web){
 Request r(web);
 String host=header(&r,"Host"),origin=header(&r,"Origin");
 String ip=WiFi.localIP().toString();
 bool ok=WiFi.isConnected()&&(host==networkName||host==ip||host==networkName+":80"||host==ip+":80")
  &&(!httpd_req_get_hdr_value_len(web,"Origin")||origin=="http://"+host)
  &&(r.method==HTTP_GET?(r.uri=="/"||r.uri=="/api/status"):
    (r.uri=="/api/control"&&r.method==HTTP_POST&&header(&r,"Content-Type")=="application/json"));
 if(!ok)return send4(&r,"Unavailable","403 Forbidden","text/plain");
 return dispatch(&r,true);
}
bool ap=false;
void hotspot(){
 if(ap)return;
 WiFi.mode(WIFI_AP_STA);ap=WiFi.softAP(device,apPass);
 log4(String("Recovery AP ")+(ap?"ready ":"failed ")+WiFi.softAPIP().toString());
}
extern "C" bool verifyRollbackLater(){return true;}
bool tested=false;
bool selfCheck(IPAddress ip,const char *auth,int expected,const char *path){
 WiFiClientSecure local;
 // Self-test only, restricted to this device's own address.
 local.setInsecure();local.setTimeout(4);
 if(!local.connect(ip,443))return false;
 local.printf("GET %s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nConnection: close\r\n\r\n",path,device,auth);
 String line=local.readStringUntil('\n');while(local.available())local.read();local.stop();return line.startsWith(String("HTTP/1.1 ")+expected);
}

#include "usb_dap.h"
#include "provision.h"
void setup(){
 Serial.setRxBufferSize(4096);Serial.setTxBufferSize(8192);Serial.setTxTimeoutMs(750);Serial.setTimeout(3000);Serial.begin(115200);delay(900);
 probe::release();
 gate=xSemaphoreCreateMutex();commands=xQueueCreate(4,sizeof(Msg));
 if(!loadIdentity()){while(true){Serial.println("R4USB IDENTITY_ERROR");delay(2000);}}
 prefs.begin("r4display",false);auto&l=link4;
 l.mode=prefs.getInt("mode",3);l.rx=prefs.getInt("rx",4);l.tx=prefs.getInt("tx",5);l.baud=prefs.getInt("baud",115200);
 l.src=prefs.getInt("src",31);l.dst=prefs.getInt("dst",80);l.begin();
 dwell=prefs.getInt("seconds",20);count4=prefs.getBytesLength("order");
 if(count4>0&&count4<=32)prefs.getBytes("order",playlist,count4);
 else count4=0;
 WiFi.persistent(false);WiFi.mode(WIFI_STA);WiFi.setHostname(device);
 String s=prefs.getString("ssid","");
 if(s.length()){WiFi.setAutoReconnect(true);WiFi.begin(s.c_str(),prefs.getString("pass","").c_str());}
 else hotspot();
 log4(String("Racer4 " VERSION " UART mode ")+l.mode);
 if(!serve(handler,certPEM,keyPEM)){log4("TLS startup failed");delay(4000);ESP.restart();}
 log4("HTTPS ready");
 if(!serve_lights(lights))log4("HTTP unavailable");
}
void loop(){
 static bool joined=false,announced=false;
 static uint32_t disconnected=0,poll=0,heartbeat=0;
 if(restartAt&&int32_t(millis()-restartAt)>=0)ESP.restart();
 delay(3);
 static uint32_t lastTest=0;
 if(!probe::active&&!tested&&(ap||WiFi.isConnected())&&millis()-lastTest>3500){
  lastTest=millis();
  auto ip=WiFi.isConnected()?WiFi.localIP():WiFi.softAPIP();
  tested=selfCheck(ip,"invalid",401,"/api/status")&&selfCheck(ip,agent,403,"/api/ota")&&selfCheck(ip,agent,200,"/api/status");
  Serial.printf("HTTPS self-test %s\n",tested?"PASS":"retry");
  if(tested)esp_ota_mark_app_valid_cancel_rollback();
 }
 if(!tested&&millis()>115000){esp_ota_img_states_t st;if(esp_ota_get_state_partition(esp_ota_get_running_partition(),&st)==ESP_OK&&st==ESP_OTA_IMG_PENDING_VERIFY)esp_ota_mark_app_invalid_rollback_and_reboot();}
 usbPoll();
 Guard g;if(!g.ok)return;
 probe::expire();
 if(WiFi.isConnected()){
  if(!joined){
   joined=true;log4("LAN "+WiFi.localIP().toString());
   if(ap){WiFi.softAPdisconnect(true);ap=false;}
   MDNS.begin(device);MDNS.addService("http","tcp",80);MDNS.addService("https","tcp",443);startBroker();
  }
 }else{
  if(joined){joined=false;disconnected=millis();MDNS.end();}
  if(millis()-disconnected>45000)hotspot();
 }
 auto &l=link4;
 for(int i=0;i<5&&l.incoming();i++);
 if(connected&&!announced){discovery();announced=true;}
 if(!connected)announced=false;
 Msg m;
 if(!probe::active&&xQueueReceive(commands,&m,0)){Json j(m.data);if(cJSON_IsObject(j.j)&&!j.item("cmd")){cJSON_AddStringToObject(j.j,"cmd","light");log4(action(j)?"MQTT ACK":"MQTT failed");notify();}}
 if(!probe::active&&cycling&&int32_t(millis()-due)>=0){
  int i=nextIndex();
  if(play(playlist[i]))index4=i;else {cycling=false;log4("Playlist stopped, no ACK");}notify();
 }
 if(!probe::active&&!restartAt&&(l.mode==2||l.mode==3)&&millis()-poll>=(l.mode==3?5000:(l.ext?15000:35000))){
  poll=millis();static bool restored=false;if(!l.probe()){l.last=0;l.ext=false;}else if(!restored&&l.ext){restored=brightness(prefs.getInt("level",64));}notify();
 }
 if(!probe::active&&millis()-heartbeat>10000){heartbeat=millis();Serial.printf("R4 " VERSION " HTTPS %s mode=%d heap=%u uptime=%lu test=%d\n",(joined?WiFi.localIP():WiFi.softAPIP()).toString().c_str(),l.mode,ESP.getFreeHeap(),millis()/1000,tested);}
}
