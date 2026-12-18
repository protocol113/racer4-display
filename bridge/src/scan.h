#pragma once
#include <esp_wifi.h>

// Keep Wi-Fi scans off the playback task. The gate serializes clients.
// Publish the completed list through a single-element queue.
namespace nearby {
struct Results {
 int count;
 char names[32][33];
};
static QueueHandle_t results;
static bool running;
static void worker(void*){
 Results out={};
 // Use the Arduino event handler's result cache. It consumes the IDF list.
 int n=WiFi.scanNetworks(false,false,false,300);
 if(n<0)out.count=-1;
 else for(int i=0;i<n&&i<256&&out.count<32;i++){
  String name=WiFi.SSID(i);
  if(name.isEmpty())continue;
  bool seen=false;
  for(int k=0;k<out.count;k++)if(name==out.names[k]){seen=true;break;}
  if(!seen)strlcpy(out.names[out.count++],name.c_str(),33);
 }
 WiFi.scanDelete();
 xQueueSend(results,&out,0);
 vTaskDelete(nullptr);
}
}
static esp_err_t scanNetworks4(Request *r){
 using namespace nearby;
 if(trial||probe::active||quick::saving)return send4(r,"Controller busy","409 Conflict","text/plain");
 if(!results)results=xQueueCreate(1,sizeof(Results));
 if(!running&&results)running=xTaskCreate(worker,"wifi-scan",5120,nullptr,1,nullptr)==pdPASS;
 if(!running)return send4(r,"Scan unavailable","503 Service Unavailable","text/plain");
 Results out;
 if(!xQueueReceive(results,&out,0))return send4(r,"{\"scanning\":true}");
 running=false;
 if(out.count<0)return send4(r,"Scan failed. Retry or type the network name.","503 Service Unavailable","text/plain");
 Json result("{}");
 auto list=cJSON_AddArrayToObject(result.j,"networks");
 for(int i=0;list&&i<out.count;i++){
  auto value=cJSON_CreateString(out.names[i]);
  if(value)cJSON_AddItemToArray(list,value);
 }
 char *json=list?cJSON_PrintUnformatted(result.j):nullptr;
 if(!json)return ESP_FAIL;
 String reply=json;cJSON_free(json);
 return send4(r,reply);
}
