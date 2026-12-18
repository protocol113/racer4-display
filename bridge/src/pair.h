// Only called under gate, via HTTPS or the physically attached USB console.
String invite;
uint32_t expiresAt;
int guesses=0;
bool trustedBrowser(Request*r){
 if(!r->web)return false;
 String cookie=header(r,"Cookie"),key=prefs.getString("browser","");
 return key.length()==48 && ("; "+cookie+";").indexOf("; __Host-r4="+key+";")>=0;
}
esp_err_t pairing(Request*r,bool admin){
 if(r->method!=HTTP_POST)return send4(r,"Forbidden","403 Forbidden");
 if(r->uri=="/api/invite"&&admin){
  invite=String(100000+esp_random()%900000);
  guesses=5;expiresAt=millis()+300000;
  return send4(r,invite,"200 OK","text/plain");
 }
 if(r->uri=="/api/forget"&&admin){
  prefs.remove("browser");guesses=0;
  return send4(r,"{}");
 }
 if(r->uri=="/api/pair"&&r->web&&r->content_len==6&&guesses>0&&int32_t(expiresAt-millis())>0){
  uint8_t pin[7]={};
  guesses--;
  if(recvAll(r,pin,6)&&!memcmp(pin,invite.c_str(),6)){
   guesses=0;invite="";
   char key[49];
   for(int i=0;i<6;i++)snprintf(key+8*i,9,"%08x",unsigned(esp_random()));
   if(prefs.putString("browser",key)!=48)return send4(r,"Storage error","500 Internal Server Error");
   String cookie=String("__Host-r4=")+key+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=31536000";
   httpd_resp_set_hdr(r->web,"Set-Cookie",cookie.c_str());
   return send4(r,"{}");
  }
 }
 return send4(r,"Pairing failed","403 Forbidden");
}
