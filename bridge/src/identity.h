#pragma once
#ifdef __cplusplus
#include <esp_partition.h>
#include <cJSON.h>
static char certPEM[1800],keyPEM[2000],agent[65],device[32],apPass[40];
static String networkName,rootTopic,available,stateTopic,commandTopic,discoveryTopic;
static bool loadIdentity(){
 auto p=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,ESP_PARTITION_SUBTYPE_DATA_SPIFFS,"spiffs");
 static char data[4097];
 if(!p||p->address!=0x3d0000||esp_partition_read(p,0,data,4096)!=ESP_OK)return false;
 cJSON *j=cJSON_Parse(data);
 auto get=[&](const char*name,char*dest,size_t n){
  const char*s=cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j,name));
  return s&&strlen(s)>0&&strlcpy(dest,s,n)<n;
 };
 bool ok=get("cert",certPEM,sizeof certPEM)&&get("key",keyPEM,sizeof keyPEM)&&get("token",agent,sizeof agent)&&strlen(agent)==64&&get("host",device,sizeof device)&&get("ap",apPass,sizeof apPass)&&strlen(apPass)>=16;
 cJSON_Delete(j);explicit_bzero(data,sizeof data);
 networkName=String(device)+".local";
 rootTopic=String("racer4/")+device;
 available=rootTopic+"/available";stateTopic=rootTopic+"/state";commandTopic=rootTopic+"/set";
 discoveryTopic=String("homeassistant/light/")+device+"/config";
 return ok;
}
#endif
