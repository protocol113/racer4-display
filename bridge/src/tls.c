#include <esp_https_server.h>
#include <string.h>
httpd_handle_t serve(esp_err_t (*handler)(httpd_req_t *),const char* certPEM,const char* keyPEM){
 httpd_ssl_config_t c=HTTPD_SSL_CONFIG_DEFAULT();
 c.cacert_pem=(const uint8_t*)certPEM; c.cacert_len=strlen(certPEM)+1;
 c.prvtkey_pem=(const uint8_t*)keyPEM; c.prvtkey_len=strlen(keyPEM)+1;
 c.httpd.uri_match_fn=httpd_uri_match_wildcard;
 c.httpd.max_open_sockets=2; c.httpd.stack_size=16384;
 httpd_handle_t h=NULL;
 if(httpd_ssl_start(&h,&c)!=ESP_OK)return NULL;
 httpd_uri_t u={.uri="/*",.method=HTTP_GET,.handler=handler};
 if(httpd_register_uri_handler(h,&u)!=ESP_OK)return NULL;
 u.method=HTTP_POST;
 return httpd_register_uri_handler(h,&u)==ESP_OK?h:NULL;
}

httpd_handle_t serve_lights(esp_err_t (*handler)(httpd_req_t *)){
 httpd_config_t c=HTTPD_DEFAULT_CONFIG();
 c.ctrl_port=32769;
 c.max_open_sockets=2;
 c.stack_size=12288;
 c.lru_purge_enable=true;
 c.uri_match_fn=httpd_uri_match_wildcard;
 httpd_handle_t h=NULL;
 if(httpd_start(&h,&c)!=ESP_OK)return NULL;
 httpd_uri_t u={.uri="/*",.method=HTTP_GET,.handler=handler};
 if(httpd_register_uri_handler(h,&u)!=ESP_OK)return NULL;
 u.method=HTTP_POST;
 return httpd_register_uri_handler(h,&u)==ESP_OK?h:NULL;
}
