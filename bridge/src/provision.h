// Physical USB only. Credentials are never echoed and are committed only after DHCP.
static char input4[1400],ssid4[33],pass4[64];
bool trial=false;
static uint32_t start4=0;
void wipe4(){explicit_bzero(pass4,sizeof pass4);explicit_bzero(ssid4,sizeof ssid4);}
void usbLine(){
 if(!strncmp(input4,"R4DAP ",6)){usbDap(input4);return;}
 if(!strcmp(input4,"R4?")){
  Serial.printf("R4USB " VERSION " sta=%d ip=%s tls=%d uart=%d trial=%d\n",WiFi.isConnected(),WiFi.localIP().toString().c_str(),tested,link4.mode,trial);
  return;
 }
 if(strncmp(input4,"R4WEB ",6))return;
 Json j(input4+6);
 Request req(j);
 if(req.content_len>0x1e0000||req.uri.length()>50){usbReply(400,"Invalid size","text/plain");return;}
 dispatch(&req);
 if(!req.replied)usbReply(400,"Invalid request","text/plain");
}
bool joinTrial(Json&j){
 if(trial)return false;
 const char *s=cJSON_GetStringValue(j.item("ssid")),*p=cJSON_GetStringValue(j.item("password"));
 if(!s||!p||!*s||strlen(s)>32||strlen(p)<8||strlen(p)>63)return false;
 strlcpy(ssid4,s,sizeof ssid4);strlcpy(pass4,p,sizeof pass4);
 WiFi.disconnect(false,false);delay(120);
 trial=true;start4=millis();WiFi.begin(ssid4,pass4);
 return true;
}
void usbPoll(){
 static size_t n=0;static bool overflow=false;static uint32_t last=0;
 if(n&&millis()-last>3000){explicit_bzero(input4,sizeof input4);n=0;overflow=false;}
 for(int i=0;i<512&&Serial.available();i++){
  int ch=Serial.read();last=millis();
  if(ch=='\n'){
   if(!overflow&&n){input4[n]=0;usbLine();}
   explicit_bzero(input4,sizeof input4);n=0;overflow=false;
  }else if(ch!='\r'){
   if(ch<=0||n>=sizeof(input4)-1)overflow=true;
   else input4[n++]=ch;
  }
 }
 Guard guard;if(!guard.ok||!trial)return;
 if(WiFi.isConnected()&&WiFi.SSID()==ssid4&&uint32_t(WiFi.localIP())&&millis()-start4>750){
  bool ok=prefs.putString("pass",pass4)&&prefs.putString("ssid",ssid4);
  Serial.printf("R4USB %s %s\n",ok?"SAVED":"SAVE_FAILED",WiFi.localIP().toString().c_str());
  wipe4();trial=false;
 }else if(millis()-start4>35000){
  WiFi.disconnect(false,false);wipe4();trial=false;Serial.println("R4USB TIMEOUT");
  String s=prefs.getString("ssid","");if(s.length())WiFi.begin(s.c_str(),prefs.getString("pass","").c_str());else hotspot();
 }
}