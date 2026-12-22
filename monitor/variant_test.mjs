// Tests for public/shared/variant.js, the variant check both pages use. Run: node monitor/variant_test.mjs
import { createRequire } from "module"; import fs from "fs"; import vm from "vm";
const src = fs.readFileSync(new URL("../public/shared/variant.js", import.meta.url), "utf8");
const V = vm.runInNewContext(src + ";VariantName", {});
const N = {
  CHAMP1: ["NM_032436.4(CHAMP1):c.1192C>T (p.Arg398Ter)", "NM_032436.4(CHAMP1):c.1193G>A (p.Arg398Gln)", "NM_032436.4(CHAMP1):c.119G>A (p.Arg40Gln)", "NM_032436.4(CHAMP1):c.1866_1867del (p.Ser622fs)", "GRCh38/hg38 13q34(chr13:114000000-114300000)x1"],
  BRCA1: ["NM_007294.4(BRCA1):c.68_69del (p.Glu23fs)", "NM_007294.4(BRCA1):c.66dup (p.Glu23fs)", "NM_007294.4(BRCA1):c.68A>T (p.Glu23Val)", "NM_007294.4(BRCA1):c.5266dup (p.Gln1756fs)", "NM_007294.4(BRCA1):c.5267A>C (p.Gln1756Pro)", "NM_007294.4(BRCA1):c.135-1G>T", "NM_007294.4(BRCA1):c.4096+3A>G", "NM_007294.4(BRCA1):c.*36C>G", "NM_007294.4(BRCA1):c.-19-2A>G", "NM_007294.4(BRCA1):c.4327C>T (p.Arg1443Ter)", "NM_007294.4(BRCA1):c.4327C>G (p.Arg1443Gly)", "NM_007294.4(BRCA1):c.4308T>C (p.Ser1436=)"],
  CFTR: ["NM_000492.4(CFTR):c.1521_1523del (p.Phe508del)", "NM_000492.4(CFTR):c.1522_1524del (p.Phe508del)", "NM_000492.4(CFTR):c.1624G>T (p.Gly542Ter)", "NM_000492.4(CFTR):c.1652G>A (p.Gly551Asp)", "NM_000492.4(CFTR):c.2051_2052delinsG (p.Lys684fs)", "NM_000492.4(CFTR):c.1210-34TG[11]T[5]", "NM_000492.3(CFTR):c.(1341+1_1342-1)_(4095+1_4096-1)dup", "NM_000492.3(CFTR):c.744-?_1584+?dup", "NM_000492.4(CFTR):c.674G>A (p.Cys225Tyr)", "NM_000492.4(CFTR):c.225C>T (p.Asp75=)", "NM_004992.3:c.(?_27)_(1021_?)del"],
  FBN1: ["NM_000138.5(FBN1):c.100_102del (p.Lys34del)", "NM_000138.5(FBN1):c.10_15del (p.Lys4_Gly5del)", "NM_000138.5(FBN1):c.10_11insAAA (p.Lys4_Gly5insLys)"],
};
let bad = 0, n = 0;
const show = r => r.exact.length ? "exact " + r.exact.map(s => (s.match(/c\.[^\s]+/) || [s])[0]).join(",") : r.near.length ? "near " + r.near.map(s => (s.match(/c\.[^\s]+/) || [s])[0]).join(",") : "none";
function t(gene, typed, want) {
  n++; const v = V.read(typed), got = v.kind === "other" ? "cant " + v.why : v.kind === "n" ? "cant other" : show(V.find(N[gene], v)) + (V.find(N[gene], v).exact.length || V.find(N[gene], v).near.length ? "" : v.whole ? " notfound" : " partial");
  if (got !== want) { bad++; console.log("FAIL", gene, JSON.stringify(typed), "\n   want", want, "\n   got ", got, JSON.stringify(v)); }
}
const stop = "exact c.1192C>T", ag = "exact c.68_69del";
for (const s of ["c.1192C>T", "C.1192C>T", "1192C>T", "c1192C>T", "c.1192 C>T", "c.1192C > T", "c.1192C→T", "c.1192C>T;", "c.1192C>T.", "c.1192C>T, p.Arg398Ter", "c.1192C>T(p.Arg398Ter)", "c.1192C>T p.(Arg398*)", "heterozygous c.1192C>T", "c.[1192C>T];[=]", "c.(1192C>T)",
  "NM_032436.4:c.1192C>T", "NM_032436.4(CHAMP1):c.1192C>T (p.Arg398Ter)", "NM_032436.4(CHAMP1):c.1192C>T", "CHAMP1 c.1192C>T", "p.Arg398Ter", "p.(Arg398Ter)", "p.(Arg398*)", "p.Arg398*", "p.Arg398X", "p.Arg398Stop", "Arg398Ter", "Arg398*", "p.R398*", "p.(R398*)", "p.R398X", "R398X", "R398*", "r398x", "p.R398stop", "NP_115812.1:p.Arg398Ter", "p.Arg398Ter, c.1192C>T"]) t("CHAMP1", s, stop);
t("CHAMP1", "p.Arg398", "near c.1192C>T,c.1193G>A"); t("CHAMP1", "Arg398", "near c.1192C>T,c.1193G>A"); t("CHAMP1", "p.R398", "near c.1192C>T,c.1193G>A"); t("CHAMP1", "p.(Arg398)", "near c.1192C>T,c.1193G>A");
t("CHAMP1", "p.Arg39", "none partial"); t("CHAMP1", "p.Arg40", "near c.119G>A"); t("CHAMP1", "c.1192", "near c.1192C>T"); t("CHAMP1", "c.119", "near c.119G>A,c.1192C>T,c.1193G>A");
t("CHAMP1", "p.Arg398Gln", "exact c.1193G>A"); t("CHAMP1", "c.1192C>G", "none notfound"); t("CHAMP1", "p.Arg398Trp", "none notfound");
t("CHAMP1", "p.(Ser622Trpfs*4)", "near c.1866_1867del"); t("CHAMP1", "c.1866_1867delCA", "exact c.1866_1867del"); t("CHAMP1", "c.1866_1867delCA p.(Ser622fs)", "exact c.1866_1867del");
for (const s of ["CHAMP1 R398X", "CHAMP1 R398*", "CHAMP1:R398X", "CHAMP1-R398X", "CHAMP1 (R398X)", "R398Ter", "CHAMP1 r398ter", "CHAMP1 R398stop"]) t("CHAMP1", s, stop);
t("CHAMP1", "R398", "near c.1192C>T,c.1193G>A"); t("CHAMP1", "CHAMP1 R398W", "none notfound"); t("CHAMP1", "C9orf72", "cant other"); t("CHAMP1", "H3-3A", "cant other"); t("CFTR", "CFTR F508del", "exact c.1521_1523del,c.1522_1524del"); t("CFTR", "CFTR G551D", "exact c.1652G>A");
for (const s of ["c.68_69del", "c.68_69delAG", "c.68_69 delAG", "c.68_69del2", "NM_007294.4:c.68_69delAG (p.Glu23Valfs*17)", "c.68_69delAG p.(Glu23Valfs)"]) t("BRCA1", s, ag);
for (const s of ["p.(Glu23Valfs*17)", "p.Glu23ValfsTer17", "p.Glu23fs", "p.E23fs", "p.E23Vfs*17", "E23Vfs*17", "Glu23ValfsX17", "p.Glu23Val fs*17"]) t("BRCA1", s, "near c.66dup,c.68_69del");
t("BRCA1", "p.Glu23Val", "exact c.68A>T"); t("BRCA1", "p.E23V", "exact c.68A>T"); t("BRCA1", "p.Glu23", "near c.68A>T,c.66dup,c.68_69del".replace("c.68A>T,c.66dup,c.68_69del", "c.66dup,c.68A>T,c.68_69del"));
t("BRCA1", "c.5266dupC", "exact c.5266dup"); t("BRCA1", "5382insC", "cant old"); t("BRCA1", "185delAG", "cant old"); t("BRCA1", "c.185delAG", "cant old"); t("BRCA1", "c.5382insC", "cant old"); t("BRCA1", "c.68-69delAG", "near c.68_69del"); t("BRCA1", "c.68-69del", "near c.68_69del"); t("BRCA1", "c.68–69delAG", "near c.68_69del"); t("CHAMP1", "c.1866-1867del", "near c.1866_1867del"); t("CHAMP1", "c.1866delCA", "cant old"); t("BRCA1", "c.135-1G>T", "exact c.135-1G>T"); t("BRCA1", "c.135−1G>T", "exact c.135-1G>T"); t("BRCA1", "c.4096+3A>G", "exact c.4096+3A>G");
t("BRCA1", "c.*36C>G", "exact c.*36C>G"); t("BRCA1", "c.-19-2A>G", "exact c.-19-2A>G"); t("BRCA1", "p.Ser1436Ser", "exact c.4308T>C"); t("BRCA1", "p.(Ser1436=)", "exact c.4308T>C"); t("BRCA1", "c.36C>G", "none notfound");
t("BRCA1", "c.4327C>T;c.68A>T", "cant several"); t("BRCA1", "c.[4327C>T];[68A>T]", "cant several"); t("BRCA1", "c.9999C>T p.Arg1443Ter", "near c.4327C>T");
t("CFTR", "p.F508del", "exact c.1521_1523del,c.1522_1524del"); for (const s of ["F508del", "f508del", "ΔF508", "deltaF508", "delta F508", "p.Phe508del", "p.(Phe508del)", "Phe508del"]) t("CFTR", s, "exact c.1521_1523del,c.1522_1524del");
t("CFTR", "c.1521_1523delCTT", "exact c.1521_1523del"); t("CFTR", "G542X", "exact c.1624G>T"); t("CFTR", "p.G551D", "exact c.1652G>A"); t("CFTR", "c.2051_2052delAAinsG", "exact c.2051_2052delinsG"); t("CFTR", "c.2051_2052delinsG", "exact c.2051_2052delinsG");
t("FBN1", "p.Lys4_Gly5del", "exact c.10_15del"); t("FBN1", "p.K4_G5del", "exact c.10_15del"); t("FBN1", "p.Lys4_Gly5insLys", "exact c.10_11insAAA"); t("FBN1", "p.K34del", "exact c.100_102del"); t("FBN1", "c.10_11insAAA", "exact c.10_11insAAA");
for (const s of ["p.C225Y", "p.(C225Y)", "C225Y", "p.Cys225Tyr"]) t("CFTR", s, "exact c.674G>A"); t("CFTR", "c225C>T", "exact c.225C>T"); t("CFTR", "C225C>T", "exact c.225C>T"); t("CFTR", "p.C225", "near c.674G>A");
t("CFTR", "c.(1341+1_1342-1)_(4095+1_4096-1)dup", "exact c.(1341+1_1342-1)_(4095+1_4096-1)dup"); t("CFTR", "c.744-?_1584+?dup", "exact c.744-?_1584+?dup"); t("CFTR", "c.(?_27)_(1021_?)del", "exact c.(?_27)_(1021_?)del"); t("CFTR", "c.(?_99)_(200_?)del", "none partial"); t("CFTR", "c.1210-34TG[11]T[5]", "exact c.1210-34TG[11]T[5]");
for (const s of ["13q34 deletion", "16p11.2 duplication", "NC_000013.11:g.114325051C>T", "g.114325051C>T", "m.3243A>G", "n.123A>G", "arr[GRCh38] 13q34(114000000_114300000)x1", "CGG repeat expansion", "VUS", "hello", "exon 3 deletion", "47,XX,+21", "del13q34", "pathogenic", "CHAMP1", "BRCA1", "KAT6A"]) t("CHAMP1", s, "cant other");
const D = vm.runInNewContext(src + ";labDates", {}), d = (want, ...a) => { n++; const got = D(...a); if (got !== want) { bad++; console.log("FAIL dates\n   want", want, "\n   got ", got); } };
d("classified as likely benign on 17 April 2019, shared with ClinVar on 16 August 2025", "classified as likely benign", "2019-04-17", "2025-08-16");
d("classified as pathogenic on 2 January 2026, first shared with ClinVar on 16 August 2025", "classified as pathogenic", "2026-01-02", "2025-08-16");
d("classified as pathogenic, shared with ClinVar on 16 August 2025", "classified as pathogenic", "", "2025-08-16");
d("not classified, shared with ClinVar on 16 August 2025", "not classified", "2026-01-02", "2025-08-16");
const L = vm.runInNewContext(src + ";classList", {}), l = (want, o) => { n++; const got = L(o); if (got !== want) { bad++; console.log("FAIL order\n   want", want, "\n   got ", got); } };
l("pathogenic (1), likely pathogenic (4), uncertain significance (2), likely benign (9), benign (1), drug response (1), not classified (3)", { "not classified": 3, "likely benign": 9, "drug response": 1, "benign": 1, "uncertain significance": 2, "likely pathogenic": 4, "pathogenic": 1 });
l("likely pathogenic", { "likely pathogenic": 1 });
const O = vm.runInNewContext(src + ";overallView", {}), o = (want, ...a) => { n++; const got = O(...a); if (got !== want) { bad++; console.log("FAIL overall\n   want", want, "\n   got ", got); } };
o("conflicting, labs disagree", "Conflicting classifications of pathogenicity", ""); o("pathogenic", "Pathogenic", ""); o("benign, reviewed by an expert panel", "Benign", "panel"); o("pathogenic, from a practice guideline", "Pathogenic", "guideline");
o("", "not provided", ""); o("", "", ""); o("pathogenic; drug response, reviewed by an expert panel", "Pathogenic; drug response", "panel"); o("likely benign", "Likely benign; other", ""); o("other", "other", ""); o("conflicting, labs disagree; risk factor", "Conflicting classifications of pathogenicity; other; risk factor", "");
// p. ranges typed without "p.", and a stop at the end of what was put in
N.TSC1 = ["NM_000368.5(TSC1):c.3112AGC[4] (p.Ser1042_Ser1043del)", "NM_000368.5(TSC1):c.3112AGC[5] (p.Ser1043del)", "NM_000368.5(TSC1):c.2071_2074delinsAGAT (p.Leu691_Arg692delinsArgTer)"];
for (const s of ["S1042_S1043del", "TSC1 S1042_S1043del", "p.S1042_S1043del", "p.Ser1042_Ser1043del"]) t("TSC1", s, "exact c.3112AGC[4]");
t("TSC1", "S1043del", "exact c.3112AGC[5]"); t("TSC1", "TSC1 S1043del", "exact c.3112AGC[5]");
for (const s of ["p.Leu691_Arg692delinsArg*", "p.Leu691_Arg692delinsArgTer", "p.L691_R692delinsR*"]) t("TSC1", s, "exact c.2071_2074delinsAGAT");
// only the gene that was searched, one entry when two share a c. name, and a p. name that disagrees
const eq = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log("FAIL", what, "\n   want", want, "\n   got ", got); } };
const C = ["NM_000719.7(CACNA1C):c.1216G>A (p.Gly406Arg)", "NM_001167623.2(CACNA1C):c.1216G>A (p.Gly406Arg)", "NM_000719.7(CACNA1C):c.80A>G (p.His27Arg)", "NM_152640.5(DCP1B):c.80A>G (p.Tyr27Cys)", "NM_152640.5(DCP1B):c.90C>T (p.Leu30=)", "NM_000719.7(CACNA1C):c.5A>G (p.Glu2Gly)", "NM_000719.7:c.7C>T", "GRCh38/hg38 12p13.33(chr12:1-900000)x1"];
const f = (typed, genes = ["CACNA1C"], names = C) => V.find(names, V.read(typed), genes), main = V.mainTx(C, "CACNA1C"), base = main.replace(/\.\d+$/, "");
eq("own gene only", f("c.80A>G").exact, [C[2]]); eq("a name with no gene still counts", f("c.7C>T").exact, [C[6]]); eq("lower-case gene", f("c.80A>G", ["cacna1c"]).exact, [C[2]]);
eq("only the overlapping gene has it", [f("c.90C>T").exact, f("c.90C>T").elsewhere], [[], [C[4]]]); eq("both genes searched", f("c.80A>G", ["CACNA1C", "DCP1B"]).exact, [C[2], C[3]]); eq("the other gene's code typed", [V.find(C, V.read("NM_152640.5:c.80A>G"), ["CACNA1C"], "NM_152640").exact, V.find(C, V.read("NM_152640.5:c.80A>G"), ["CACNA1C"], "NM_152640").elsewhere], [[], [C[3]]]); eq("main code", main, "NM_000719.7"); eq("main code, each name once", V.mainTx([C[1], C[1], C[1], C[1], C[0], C[2]], "CACNA1C"), "NM_000719.7");
eq("same c. name twice: the usual code, the other flagged", V.choose(f("c.1216G>A").exact, "", base), { use: C[0], others: [C[1]] });
eq("same c. name twice: the code typed", V.choose(f("NM_001167623.2:c.1216G>A").exact, "NM_001167623", base), { use: C[1], others: [] });
eq("same c. name twice: neither code", V.choose(f("c.1216G>A").exact, "NM_999999", base), { use: "", others: [C[0], C[1]] });
eq("two genes: pick", V.choose(f("c.80A>G", ["CACNA1C", "DCP1B"]).exact, "", base).use, "");
eq("one part of a combination", V.find(["NM_000518.5(HBB):c.20A>T (p.Glu7Val)", "NM_000518.5(HBB):c.[20A>T;249G>Y]"], V.read("c.20A>T"), ["HBB"]).exact, ["NM_000518.5(HBB):c.20A>T (p.Glu7Val)"]);
const W = vm.runInNewContext(src + ";({ daysToShare, gapWords, monthsWords })", {});
eq("days to share", [W.daysToShare("2020-01-21", "2025-08-16"), W.daysToShare("2026-08-06", "2026-08-08"), W.daysToShare("2026-08-08", "2026-08-08"), W.daysToShare("2026-08-09", "2026-08-08"), W.daysToShare("", "2026-08-08"), W.daysToShare("2020-01-01", "")], [2034, 2, 0, null, null, null]);
eq("gaps in words", [0, 1, 2, 60, 61, 123, 366, 2034].map(W.gapWords), ["the same day", "a day later", "2 days later", "60 days later", "2 months later", "4 months later", "12 months later", "5 years 6 months later"]);
eq("months in words", [1, 21, 24, 25, 28].map(W.monthsWords), ["1 month", "21 months", "2 years", "2 years 1 month", "2 years 4 months"]);
eq("p. disagrees", [V.pMismatch(N.CHAMP1[0], V.read("c.1192C>T p.Arg398Gln")), V.pMismatch(N.CHAMP1[0], V.read("c.1192C>T (p.R398*)")), V.pMismatch(N.CHAMP1[0], V.read("heterozygous c1192C>T")), V.pMismatch(N.CHAMP1[3], V.read("c.1866_1867del p.(Ser622Trpfs*4)"))], ["p.Arg398Ter", "", "", ""]);
console.log(n + " cases, " + (bad ? bad + " failed" : "all passed")); process.exit(bad ? 1 : 0);
