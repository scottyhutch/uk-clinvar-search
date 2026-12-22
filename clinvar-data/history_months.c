// Used by history_seed.sh. Arguments: one file a month, in order, named YYYY-MM.tsv.gz, as history_month.awk writes them.
// Writes events.tsv (every change of class: submission, VariationID, month, month last seen, from, to, review date before, review date now)
// and last.bin (the class last seen for every submission, one byte each, then its review date, four bytes each).
// Class codes: 4 benign, 5 likely benign, 6 uncertain, 7 likely pathogenic, 8 pathogenic. A submission listed twice in one month
// with different classes says nothing about that month.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define N 12000000
static unsigned char last[N], now[N]; static int lastvid[N], lastd[N], nowd[N]; static short lastm[N];
#define MONTH(f) ((f)+strlen(f)-14)
static int code(const char*k){ return !strcmp(k,"B")?4:!strcmp(k,"LB")?5:!strcmp(k,"VUS")?6:!strcmp(k,"LP")?7:!strcmp(k,"P")?8:!strcmp(k,"NP")?1:!strcmp(k,"O")?2:3; }
int main(int c,char**v){ static char line[256], cmd[4200]; FILE*ev=fopen("events.tsv","w"); long big=0;
 for(int m=1;m<c;m++){ snprintf(cmd,sizeof cmd,"gzip -dc '%s'",v[m]); FILE*f=popen(cmd,"r"); if(!f){fprintf(stderr,"can't read %s\n",v[m]);return 1;} const char*mon=MONTH(v[m]); memset(now,0,N); memset(nowd,0,sizeof nowd); long rows=0,ch=0;
  while(fgets(line,256,f)){ char*p=line; long s=strtol(p,&p,10); if(*p!='\t'||s<=0) continue; if(s>=N){big++;continue;} long vid=strtol(p+1,&p,10); if(*p!='\t')continue; char*k=p+1; char*t=strchr(k,'\t'); if(!t)continue; *t=0; int x=code(k); int d=atoi(t+1); rows++;
   if(now[s]){ if(now[s]!=x+1){ if(x>=4&&now[s]>=5)now[s]=255; else if(x>=4&&now[s]!=255){now[s]=x+1;nowd[s]=d;} } continue;} now[s]=x+1; nowd[s]=d; lastvid[s]=vid; }
  for(long s=1;s<N;s++){ int x=now[s]-1; if(x<4||x>8)continue; if(last[s]&&last[s]!=x){ const char*q=MONTH(v[lastm[s]]); fprintf(ev,"%ld\t%d\t%.7s\t%.7s\t%d\t%d\t%d\t%d\n",s,lastvid[s],mon,q,last[s],x,lastd[s],nowd[s]); ch++; } last[s]=x; lastm[s]=m; lastd[s]=nowd[s]; }
  if(pclose(f)){fprintf(stderr,"%s is missing or cut short\n",v[m]);return 1;} printf("%.7s rows %ld changes %ld\n",mon,rows,ch); fflush(stdout); }
 fclose(ev); if(big){ fprintf(stderr,"%ld rows have submission numbers of 12,000,000 or more: raise N here and in history.py\n",big); return 1; } FILE*o=fopen("last.bin","wb"); fwrite(last,1,N,o); fwrite(lastd,4,N,o); fclose(o); return 0; }
