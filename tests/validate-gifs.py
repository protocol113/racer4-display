"""Run the companion's own C parser with local file I/O in place of board storage."""
from pathlib import Path
import subprocess,tempfile,sys
source=Path("ledc/src/assets.c").read_text()
body=source[source.index('typedef struct {\n    File file;'):source.index('int custom_gif_count(unsigned storage);',source.index('static int valid_gif'))]
with tempfile.TemporaryDirectory() as tmp:
    c=Path(tmp)/'check.c'
    c.write_text('''#include <stdio.h>
#include <stdint.h>
typedef FILE *File;
#define open_file(f,p,m) ((*(f)=fopen(p,"rb"))!=NULL)
#define close_file(f) do {if(*(f))fclose(*(f));} while(0)
#define read_file(f,b,n) fread(b,1,n,*(f))
'''+body+'''
int main(int argc,char **argv){
 for(int i=1;i<argc;i++){
 FILE *f=fopen(argv[i],"rb"); if(!f)return 2; fseek(f,0,SEEK_END); long n=ftell(f); fclose(f);
 if(n<16||n>65535||!valid_gif(argv[i],n)){fprintf(stderr,"Failed %s\\n",argv[i]);return 1;}
 }
 printf("%d GIFs accepted by LEDC parser\\n",argc-1);
}
''')
    subprocess.run(['cc',str(c),'-o',str(c.with_suffix(''))],check=True)
    if len(sys.argv)<2:sys.exit('Pass exported GIF paths')
    subprocess.run([str(c.with_suffix('')),*sys.argv[1:]],check=True)
