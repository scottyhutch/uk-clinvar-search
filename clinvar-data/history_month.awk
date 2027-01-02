# submission number, VariationID, class, the lab's own review date (yyyymmdd, 0 if none), version
BEGIN{FS="\t";OFS="\t";split("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec",m," ");for(i in m)M[m[i]]=sprintf("%02d",i)}
/^#VariationID\t/{for(i=1;i<=NF;i++){h=$i;sub(/^#/,"",h);c[h]=i};next} /^#/{next}
{s=$(c["SCV"]);ver=s;sub(/^[^.]*\.?/,"",ver);sub(/\..*/,"",s);sub(/^SCV0*/,"",s);x=tolower($(c["ClinicalSignificance"]));
 k=(x=="pathogenic")?"P":(x=="likely pathogenic")?"LP":(x=="pathogenic/likely pathogenic"||x=="pathogenic, low penetrance")?"P":(x=="likely pathogenic, low penetrance")?"LP":(x=="uncertain significance"||x=="vus-low"||x=="vus-mid"||x=="vus-high")?"VUS":(x=="likely benign")?"LB":(x=="benign")?"B":(x=="benign/likely benign")?"B":(x=="not provided"||x=="-"||x=="")?"NP":(x ~ /^pathogenic|^likely pathogenic|^uncertain/)?"~":"O";
 d=$(c["DateLastEvaluated"]);e=0;if(split(d,a,/[ ,]+/)==3&&(a[1] in M))e=a[3] M[a[1]] sprintf("%02d",a[2]); print s,$1,k,e,ver+0}
