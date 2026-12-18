// USB uses the same handlers as HTTPS. Host sends a JSON header then only sends
// a body chunk when the C3 requests it. No application data goes to the logs.
struct Request{
 httpd_req_t *web;
 String uri;
 int method;
 size_t content_len;
 Json *meta;
 bool replied=false;
 Request(httpd_req_t*r):web(r),uri(r->uri),method(r->method),content_len(r->content_len),meta(nullptr){}
 Request(Json&j):web(nullptr),uri(j.str("path")),method(j.str("method")=="GET"?HTTP_GET:HTTP_POST),content_len(j.num("len")),meta(&j){}
};
bool usbRead(uint8_t*p,size_t n){
 while(n){
  size_t want=min(n,(size_t)384);
  // Finish each request with a short packet, including at HWCDC ring wrap.
  Serial.printf("R4READ %u",want);
  Serial.flush();
  Serial.write((uint8_t)'\n');
  if(Serial.readBytes((char*)p,want)!=want)return false;
  p+=want;n-=want;
 }
 return true;
}
void usbReply(int code,const String&s,const char*type){
 Serial.printf("R4HTTP %d %u %s\n",code,s.length(),type);
 Serial.write((const uint8_t*)s.c_str(),s.length());
 Serial.flush();
 Serial.println();
}
