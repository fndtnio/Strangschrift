/* =====================================================================
 * STRANGSCHRIFT core tests — run with:  node --test
 * Pure language core only (no DOM). The regression net as the language
 * grows: rung 1 is the NUCLEOTIDE (name a canonical base; the chemistry is
 * known, not declared). Extend this whenever the core changes — pairing,
 * sequences/strands, transcription and translation are the next rungs.
 * ===================================================================== */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("./strangschrift.js");
const D3 = require("./strangschrift-3d.js");   // 3D render module (pure geometry is testable in Node)
const S2 = require("./strangschrift-structure.js");   // secondary-structure layout (pure part)
const CH = require("./strangschrift-chain.js");       // protein chain view (pure layout)

const DIR = path.join(__dirname, "examples");   // the .strang examples live here
const ok = src => {
  const r = S.parseModel(src);
  assert.deepEqual(r.errors, [], "expected no parse errors:\n" + JSON.stringify(r.errors, null, 2));
  return r;
};
const NUCLEOTIDE = fs.readFileSync(path.join(DIR, "nucleotide.strang"), "utf8");
const PAIRING = fs.readFileSync(path.join(DIR, "pairing.strang"), "utf8");
const DIRECTIONALITY = fs.readFileSync(path.join(DIR, "directionality.strang"), "utf8");
const TRANSCRIPTION = fs.readFileSync(path.join(DIR, "transcription.strang"), "utf8");
const TRANSLATION = fs.readFileSync(path.join(DIR, "translation.strang"), "utf8");
const INSULIN = fs.readFileSync(path.join(DIR, "insulin.strang"), "utf8");
const TF_BINDING = fs.readFileSync(path.join(DIR, "tf-binding.strang"), "utf8");
const SPLICING = fs.readFileSync(path.join(DIR, "splicing.strang"), "utf8");
const GENE_ANATOMY = fs.readFileSync(path.join(DIR, "gene-anatomy.strang"), "utf8");
const CIRCUIT = fs.readFileSync(path.join(DIR, "regulatory-circuit.strang"), "utf8");
const CHROMATIN = fs.readFileSync(path.join(DIR, "chromatin.strang"), "utf8");
const MATURATION = fs.readFileSync(path.join(DIR, "insulin-maturation.strang"), "utf8");
const seqStr = s => s.seq.join("");
const byName = model => Object.fromEntries(model.strands.map(s => [s.name, s]));

/* ---------------- canonical chemistry (the COMPUTED register) ---------------- */

test("knows the five canonical bases and only those", () => {
  assert.deepEqual(Object.keys(S.BASES).sort(), ["A", "C", "G", "T", "U"]);
  assert.equal(S.baseInfo("X"), null);
  assert.equal(S.baseInfo("AA"), null);
});

test("purine vs pyrimidine, and the ring count the glyph draws", () => {
  // purines are a 6-ring fused to a 5-ring (2 rings); pyrimidines a single 6-ring
  for (const b of ["A", "G"]) { assert.equal(S.baseInfo(b).class, "purine"); assert.equal(S.baseInfo(b).rings, 2); }
  for (const b of ["C", "T", "U"]) { assert.equal(S.baseInfo(b).class, "pyrimidine"); assert.equal(S.baseInfo(b).rings, 1); }
});

test("full names are correct", () => {
  assert.equal(S.baseInfo("A").name, "adenine");
  assert.equal(S.baseInfo("C").name, "cytosine");
  assert.equal(S.baseInfo("G").name, "guanine");
  assert.equal(S.baseInfo("T").name, "thymine");
  assert.equal(S.baseInfo("U").name, "uracil");
});

test("polymer membership: A/C/G in both, T DNA-only, U RNA-only (the DNA/RNA split)", () => {
  for (const b of ["A", "C", "G"]) assert.deepEqual(S.baseInfo(b).polymers, ["DNA", "RNA"]);
  assert.deepEqual(S.baseInfo("T").polymers, ["DNA"]);
  assert.deepEqual(S.baseInfo("U").polymers, ["RNA"]);
});

/* ---------------- parser ---------------- */

test("parses `nucleotide A` into one nucleotide carrying its chemistry", () => {
  const { model } = ok("nucleotide A");
  assert.equal(model.nucleotides.length, 1);
  assert.equal(model.nucleotides[0].letter, "A");
  assert.equal(model.nucleotides[0].info.class, "purine");
});

test("case-insensitive (FASTA convention): lowercase normalises to the canonical letter", () => {
  const { model } = ok("nucleotide g");
  assert.equal(model.nucleotides[0].letter, "G");
});

test("comments and blank lines are ignored; order is preserved", () => {
  const { model } = ok("# a header\n\nnucleotide T   # thymine\nnucleotide U\n");
  assert.deepEqual(model.nucleotides.map(n => n.letter), ["T", "U"]);
});

test("errors: unknown base, unknown keyword, missing letter, extra tokens", () => {
  assert.match(S.parseModel("nucleotide X").errors[0].msg, /unknown base 'X'/);
  assert.match(S.parseModel("ribosome A").errors[0].msg, /unknown keyword 'ribosome'/);
  assert.match(S.parseModel("nucleotide").errors[0].msg, /needs a base letter/);
  assert.match(S.parseModel("nucleotide A C").errors[0].msg, /single base letter/);
});

test("a bad line reports its line number and does not sink the good lines", () => {
  const r = S.parseModel("nucleotide A\nnucleotide X\nnucleotide G");
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].line, 2);
  assert.deepEqual(r.model.nucleotides.map(n => n.letter), ["A", "G"]);
});

/* ---------------- strands + complement (rung 2) ---------------- */

test("a typed strand parses into a sequence carrying its polymer", () => {
  const { model } = ok("dna coding = ATGC");
  assert.equal(model.strands.length, 1);
  assert.equal(model.strands[0].name, "coding");
  assert.equal(model.strands[0].polymer, "DNA");
  assert.equal(seqStr(model.strands[0]), "ATGC");
});

test("FASTA-native: whitespace in a sequence is ignored, lowercase normalised", () => {
  const { model } = ok("rna m = au g\tc a");
  assert.equal(seqStr(model.strands[0]), "AUGCA");
});

test("typed alphabet: U is illegal in a dna strand, T illegal in rna — rung 1's chemistry as a type", () => {
  const u = S.parseModel("dna x = ATUGC");
  assert.match(u.errors[0].msg, /'U' is not a DNA base — 'U' is RNA-only/);
  const t = S.parseModel("rna y = AUTGC");
  assert.match(t.errors[0].msg, /'T' is not a RNA base — 'T' is DNA-only/);
  const z = S.parseModel("dna z = ATQC");
  assert.match(z.errors[0].msg, /'Q' is not a DNA base — not a base/);
});

test("complement is the per-base partner map lifted over the strand (DNA: A-T, G-C)", () => {
  const { model } = ok("dna coding = ATGCAGTCC\ndna partner = complement(coding)");
  assert.equal(seqStr(model.strands[1]), "TACGTCAGG");
  assert.deepEqual(model.strands[1].source, { op: "complement", from: "coding" });
});

test("complement is polymer-aware: A finds U in RNA, not T", () => {
  const { model } = ok("rna m = AUGC\nrna c = complement(m)");
  assert.equal(seqStr(model.strands[1]), "UACG");
});

test("complement is an involution: complement(complement(s)) == s", () => {
  const { model } = ok("dna a = ATGCAGTCC\ndna b = complement(a)\ndna c = complement(b)");
  assert.equal(seqStr(model.strands[2]), seqStr(model.strands[0]));
});

test("complement programmatic helper matches, and pairBonds counts H-bonds (G-C=3, A-T/A-U=2)", () => {
  assert.equal(S.complement("ATGC", "DNA").join(""), "TACG");
  assert.equal(S.complement("AUGC", "RNA").join(""), "UACG");
  assert.equal(S.pairBonds("A", "T"), 2);
  assert.equal(S.pairBonds("A", "U"), 2);
  assert.equal(S.pairBonds("G", "C"), 3);
  assert.equal(S.pairBonds("C", "G"), 3);
});

test("errors: complement of an unknown strand, polymer mismatch, missing '='", () => {
  assert.match(S.parseModel("dna x = complement(ghost)").errors[0].msg, /no strand named 'ghost'/);
  assert.match(S.parseModel("dna a = ATGC\nrna b = complement(a)").errors[0].msg, /declared RNA, but complement\(a\) yields DNA/);
  assert.match(S.parseModel("dna a ATGC").errors[0].msg, /needs '<name> = <sequence>'/);
});

test("rung 1 still works alongside rung 2 (additive, no breaking change)", () => {
  const { model } = ok("nucleotide A\ndna s = ATGC");
  assert.equal(model.nucleotides.length, 1);
  assert.equal(model.strands.length, 1);
});

test("pairing.strang: coding/partner and message/mirror complement correctly", () => {
  const { model } = ok(PAIRING);
  const by = Object.fromEntries(model.strands.map(s => [s.name, seqStr(s)]));
  assert.equal(by.coding, "ATGCAGTCC");
  assert.equal(by.partner, "TACGTCAGG");
  assert.equal(by.message, "AUGCAGUCC");
  assert.equal(by.mirror, "UACGUCAGG");
});

/* ---------------- directionality + reverse_complement (rung 3) ---------------- */

test("reverse and reverseComplement helpers (DNA and RNA)", () => {
  assert.equal(S.reverse("ATGC").join(""), "CGTA");
  assert.equal(S.reverseComplement("ATGCAGTCC", "DNA").join(""), "GGACTGCAT");
  assert.equal(S.reverseComplement("AUGCAGUCC", "RNA").join(""), "GGACUGCAU");
});

test("a literal strand is written 5'->3' (5' at left)", () => {
  const { model } = ok("dna s = ATGC");
  assert.equal(model.strands[0].fivePrimeAt, "left");
});

test("complement flips orientation: the parallel partner is really written 3'->5' (5' at right)", () => {
  const { model } = ok("dna coding = ATGCAGTCC\ndna comp = complement(coding)");
  assert.equal(byName(model).comp.fivePrimeAt, "right");
  assert.equal(seqStr(byName(model).comp), "TACGTCAGG");
});

test("reverse flips orientation; reverse_complement does NOT (two flips cancel)", () => {
  const { model } = ok("dna c = ATGCAGTCC\ndna r = reverse(c)\ndna rc = reverse_complement(c)");
  assert.equal(byName(model).r.fivePrimeAt, "right");
  assert.equal(byName(model).rc.fivePrimeAt, "left");          // back to standard 5'->3'
  assert.equal(seqStr(byName(model).rc), "GGACTGCAT");
});

test("the composition law: reverse_complement == reverse . complement (same seq AND orientation)", () => {
  const { model } = ok("dna c = ATGCAGTCC\ndna comp = complement(c)\ndna rc = reverse_complement(c)\ndna check = reverse(comp)");
  const m = byName(model);
  assert.equal(seqStr(m.rc), seqStr(m.check));
  assert.equal(m.rc.fivePrimeAt, m.check.fivePrimeAt);
});

test("reverse_complement is an involution; so is reverse", () => {
  const { model } = ok("dna a = ATGCAGTCC\ndna b = reverse_complement(a)\ndna c = reverse_complement(b)\ndna d = reverse(a)\ndna e = reverse(d)");
  const m = byName(model);
  assert.equal(seqStr(m.c), seqStr(m.a));
  assert.equal(m.c.fivePrimeAt, m.a.fivePrimeAt);
  assert.equal(seqStr(m.e), seqStr(m.a));
});

test("complement and reverse_complement are the same molecule read from opposite ends", () => {
  // reverse(complement(x)) == reverse_complement(x): comp reversed IS rc
  const { model } = ok("dna x = ATGCAGTCC\ndna comp = complement(x)\ndna rc = reverse_complement(x)");
  const m = byName(model);
  assert.equal(S.reverse(m.comp.seq).join(""), seqStr(m.rc));
});

test("error: an unknown strand function is reported with the available ones", () => {
  const r = S.parseModel("dna c = ATGC\ndna x = frobnicate(c)");
  assert.match(r.errors[0].msg, /unknown function 'frobnicate' — have: complement, reverse, reverse_complement/);
});

test("directionality.strang: rc == check, comp is antiparallel (5' at right)", () => {
  const { model } = ok(DIRECTIONALITY);
  const m = byName(model);
  assert.equal(seqStr(m.rc), "GGACTGCAT");
  assert.equal(seqStr(m.check), seqStr(m.rc));
  assert.equal(m.comp.fivePrimeAt, "right");
  assert.equal(m.rc.fivePrimeAt, "left");
});

/* ---------------- transcription: DNA -> RNA, the first polymer change (rung 4) ---------------- */

test("transcribe helper is the pure per-base map T->U (nothing else)", () => {
  assert.equal(S.transcribe("ATGCAGTCC").join(""), "AUGCAGUCC");
  assert.equal(S.transcribe("TTTT").join(""), "UUUU");
  assert.equal(S.transcribe("ACG").join(""), "ACG");
});

test("transcribe changes polymer DNA->RNA and the result is declared rna", () => {
  const { model } = ok("dna coding = ATGCAGTCC\nrna mrna = transcribe(coding)");
  assert.equal(byName(model).mrna.polymer, "RNA");
  assert.equal(seqStr(byName(model).mrna), "AUGCAGUCC");
});

test("transcribe preserves direction (mRNA runs the same way as the coding strand)", () => {
  const { model } = ok("dna coding = ATGCAGTCC\nrna mrna = transcribe(coding)");
  assert.equal(byName(model).mrna.fivePrimeAt, "left");
});

test("transcribe is typed DNA->RNA: rejects an RNA input, and a dna-declared output", () => {
  assert.match(S.parseModel("rna r = AUGC\nrna x = transcribe(r)").errors[0].msg, /transcribe expects a DNA strand, but 'r' is RNA/);
  assert.match(S.parseModel("dna d = ATGC\ndna x = transcribe(d)").errors[0].msg, /declared DNA, but transcribe\(d\) yields RNA/);
});

test("agnostic + composable: mRNA from the template strand is recovered by composing, no flag", () => {
  // transcribe the coding strand directly == transcribe(reverse_complement(template))
  const { model } = ok([
    "dna coding = ATGCAGTCC",
    "rna mrna = transcribe(coding)",
    "dna template = reverse_complement(coding)",
    "dna recovered = reverse_complement(template)",
    "rna mrna2 = transcribe(recovered)",
  ].join("\n"));
  const m = byName(model);
  assert.equal(seqStr(m.mrna2), seqStr(m.mrna));
});

test("the agnostic point, made sharp: transcribing the TEMPLATE is NOT the mRNA", () => {
  // transcribe doesn't guess the strand — feed it the wrong one and you get the wrong RNA
  const { model } = ok("dna coding = ATGCAGTCC\ndna template = reverse_complement(coding)\nrna wrong = transcribe(template)\nrna mrna = transcribe(coding)");
  const m = byName(model);
  assert.notEqual(seqStr(m.wrong), seqStr(m.mrna));
});

test("transcription.strang: mrna is the template read (complemented) then renamed T->U", () => {
  const { model } = ok(TRANSCRIPTION);
  const m = byName(model);
  assert.equal(seqStr(m.mrna), "AUGCAGUCC");
  // reading the template is complement(template) == the coding strand
  assert.equal(seqStr(m.template), "TACGTCAGG");
});

test("nested calls: transcribe(complement(template)) reads the template through to mRNA", () => {
  const { model, errors } = ok([
    "dna coding = ATGCAGTCC",
    "dna template = complement(coding)",
    "rna mrna = transcribe(complement(template))",
  ].join("\n"));
  assert.deepEqual(errors, []);
  const m = byName(model);
  assert.equal(m.mrna.polymer, "RNA");
  assert.equal(seqStr(m.mrna), "AUGCAGUCC");                 // == coding with U for T
  assert.deepEqual(m.mrna.source, { op: "transcribe", from: "complement(template)" });
});

test("nested calls: a type error inside the nest is reported, not swallowed", () => {
  // translate wants RNA; complement(coding) is DNA -> the inner call type-mismatches
  const r = S.parseModel("dna coding = ATGCAGTCC\nprotein p = translate(complement(coding))");
  assert.match(r.errors[0].msg, /translate expects a RNA strand, but 'complement\(coding\)' is DNA/);
});

/* ---------------- translation: RNA -> protein, where 3->1 breaks the lift (rung 5) ---------------- */

test("the genetic code is complete and correct: 64 codons, the canonical assignments", () => {
  assert.equal(Object.keys(S.CODON_TABLE).length, 64);
  assert.equal(S.CODON_TABLE.AUG, "M");                       // start = Met
  assert.equal(S.CODON_TABLE.UGG, "W");                       // sole Trp codon
  assert.equal(S.CODON_TABLE.UUU, "F");
  assert.deepEqual([S.CODON_TABLE.UAA, S.CODON_TABLE.UAG, S.CODON_TABLE.UGA], ["*", "*", "*"]);  // three stops
  // degeneracy: all four GG_ codons are glycine
  assert.deepEqual(["GGU", "GGC", "GGA", "GGG"].map(c => S.CODON_TABLE[c]), ["G", "G", "G", "G"]);
});

test("20 amino acids, grouped by side-chain class", () => {
  assert.equal(Object.keys(S.AMINO).length, 20);
  assert.equal(S.aminoAcid("M").class, "hydrophobic");
  assert.equal(S.aminoAcid("D").class, "acidic");
  assert.equal(S.aminoAcid("K").class, "basic");
  assert.equal(S.aminoAcid("S").class, "polar");
});

test("`amino <letter>` names one of the 20 (the protein alphabet's atom, like `nucleotide`)", () => {
  const { model } = ok("amino M\namino D\namino s");   // case-insensitive
  assert.equal(model.aminos.length, 3);
  assert.deepEqual(model.aminos.map(a => a.letter), ["M", "D", "S"]);
  assert.equal(model.aminos[0].info.three, "Met");
  assert.equal(model.aminos[0].info.class, "hydrophobic");
  // errors: not an amino acid, and too many tokens
  assert.match(S.parseModel("amino B").errors[0].msg, /unknown amino acid 'B'/);
  assert.match(S.parseModel("amino M F").errors[0].msg, /amino takes a single letter/);
  assert.match(S.parseModel("amino").errors[0].msg, /amino needs an amino-acid letter/);
});

test("amino-acids.strang: all 20, and additive (nucleotide/amino coexist)", () => {
  const { model } = ok(fs.readFileSync(path.join(DIR, "amino-acids.strang"), "utf8"));
  assert.equal(model.aminos.length, 20);
  assert.deepEqual([...new Set(model.aminos.map(a => a.info.class))].sort(), ["acidic", "basic", "hydrophobic", "polar"]);
  const mix = ok("nucleotide A\namino M");   // both alphabets' atoms in one model
  assert.equal(mix.model.nucleotides.length, 1);
  assert.equal(mix.model.aminos.length, 1);
});

test("translate scans to the first AUG and reads to a stop (UTRs ignored)", () => {
  // 5' UTR (GGC) before the start, 3' UTR (CCC) after the stop
  const t = S.translate("GGCAUGGCAUUUGGGUGCUAACCC");
  assert.equal(t.peptide.join(""), "MAFGC");
  assert.equal(t.start, 3);
  assert.equal(t.stop, 18);
});

test("translate edge cases: no AUG -> empty; no stop -> runs to the end; always opens with Met", () => {
  assert.deepEqual(S.translate("CCCGGGUUU").peptide, []);
  assert.equal(S.translate("CCCGGGUUU").start, -1);
  assert.equal(S.translate("AUGUUUGGG").peptide.join(""), "MFG");   // no stop
  assert.equal(S.translate("AUGUUUGGG").stop, null);
  assert.equal(S.translate("CCCAUGAAAUAA").peptide[0], "M");
});

test("a protein strand parses, declared with the new keyword, over the amino-acid alphabet", () => {
  const lit = ok("protein p = MAFGC");
  assert.equal(byName(lit.model).p.polymer, "PROTEIN");
  assert.equal(seqStr(byName(lit.model).p), "MAFGC");
  // an illegal amino-acid code is rejected (B is not one of the 20)
  assert.match(S.parseModel("protein p = MABF").errors[0].msg, /'B' is not a standard amino-acid code/);
});

test("translate is typed RNA -> PROTEIN, and is composable with transcribe (the central dogma)", () => {
  const { model, warnings } = ok("dna gene = GGCATGGCATTTGGGTGCTAACCC\nrna mrna = transcribe(gene)\nprotein p = translate(mrna)");
  assert.equal(byName(model).p.polymer, "PROTEIN");
  assert.equal(seqStr(byName(model).p), "MAFGC");
  assert.deepEqual(warnings, []);
});

test("type errors: translate wants RNA; its output is PROTEIN; protein can't be complemented", () => {
  assert.match(S.parseModel("dna d = ATGC\nprotein p = translate(d)").errors[0].msg, /translate expects a RNA strand, but 'd' is DNA/);
  assert.match(S.parseModel("rna r = AUGUUUUAA\nrna x = translate(r)").errors[0].msg, /declared RNA, but translate\(r\) yields PROTEIN/);
  assert.match(S.parseModel("rna r = AUGUUUUAA\nprotein p = translate(r)\ndna x = complement(p)").errors[0].msg, /complement expects a DNA or RNA strand, but 'p' is PROTEIN/);
});

test("translate warns when there is no start codon, and when no stop is reached", () => {
  const noStart = S.parseModel("rna r = CCCGGGUUU\nprotein p = translate(r)");
  assert.match(noStart.warnings[0].msg, /found no start codon \(AUG\)/);
  const noStop = S.parseModel("rna r = AUGUUUGGG\nprotein p = translate(r)");
  assert.match(noStop.warnings[0].msg, /ran off the end with no stop codon/);
});

test("translation.strang: the dogma runs gene -> mrna -> p == MAFGC", () => {
  const { model } = ok(TRANSLATION);
  const m = byName(model);
  assert.equal(seqStr(m.mrna), "GGCAUGGCAUUUGGGUGCUAACCC");
  assert.equal(seqStr(m.p), "MAFGC");
  assert.equal(m.p.polymer, "PROTEIN");
});

test("insulin.strang: translate of the real INS gene reproduces preproinsulin (NCBI NP_000198)", () => {
  // the falsifiability thesis, frozen into a regression: on the real coding
  // sequence of the human insulin gene, the toy language must agree with the
  // protein database letter for letter. If translate ever drifts, this breaks.
  const NP_000198 = "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN";
  const { model, warnings } = ok(INSULIN);
  const m = byName(model);
  assert.equal(m.ins.seq.length, 333, "the INS coding sequence is 333 nt");
  assert.equal(m.preproinsulin.polymer, "PROTEIN");
  assert.equal(m.preproinsulin.seq.length, 110, "preproinsulin is 110 aa");
  assert.equal(seqStr(m.preproinsulin), NP_000198);
  assert.deepEqual(warnings, []);
});

/* ---------------- 3D helix (Stage A): the pure geometry over the core ---------------- */

test("duplexFromModel: picks the literal reference and computes the Watson-Crick partner", () => {
  const { model } = ok("dna coding = ATGC");
  const d = D3.duplexFromModel(model);
  assert.equal(d.reference.name, "coding");
  assert.deepEqual(d.reference.seq, ["A", "T", "G", "C"]);
  // partner is the element-wise complement (pairs at the same index), computed
  assert.deepEqual(d.partner.seq, ["T", "A", "C", "G"]);
  assert.equal(d.partner.computed, true);
  assert.equal(d.partner.name, null);
});

test("duplexFromModel: borrows a declared complement's NAME but keeps the computed sequence", () => {
  const { model } = ok("dna coding = ATGCAG\ndna template = complement(coding)");
  const d = D3.duplexFromModel(model);
  assert.equal(d.reference.name, "coding");            // the literal is the reference
  assert.equal(d.partner.name, "template");            // the declared partner is recognised
  assert.equal(d.partner.computed, false);
  assert.deepEqual(d.partner.seq, S.complement(["A","T","G","C","A","G"], "DNA"));
});

test("duplexFromModel: pairs carry the real H-bond count (A·T = 2, G·C = 3)", () => {
  const { model } = ok("dna s = AGCT");
  const d = D3.duplexFromModel(model);
  // A·T, G·C, C·G, T·A → 2,3,3,2
  assert.deepEqual(d.pairs.map(p => p.bonds), [2, 3, 3, 2]);
});

test("duplexFromModel: no DNA strand → null (RNA/protein don't drive this view)", () => {
  assert.equal(D3.duplexFromModel(ok("rna m = AUGC").model), null);
  assert.equal(D3.duplexFromModel(ok("protein p = MAFGC").model), null);
});

test("helixCoordinates: B-form proportions — n points per strand, centered, base 0 up", () => {
  const n = 10;
  const { a, b, height } = D3.helixCoordinates(n);
  const rise = D3.HELIX_DEFAULTS.rise;
  assert.equal(a.length, n);
  assert.equal(b.length, n);
  assert.ok(Math.abs(height - (n - 1) * rise) < 1e-9);
  // base 0 sits at the top (+height/2), the last base at the bottom (−height/2)
  assert.ok(Math.abs(a[0].y - height / 2) < 1e-9);
  assert.ok(Math.abs(a[n - 1].y + height / 2) < 1e-9);
  // both strands lie on the same cylinder (radius) and pair at equal height
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(Math.hypot(a[i].x, a[i].z) - D3.HELIX_DEFAULTS.radius) < 1e-9);
    assert.ok(Math.abs(a[i].y - b[i].y) < 1e-9);
  }
});

test("helixCoordinates: the two backbones are offset (unequal grooves, not diametrically opposite)", () => {
  const { a, b } = D3.helixCoordinates(4);
  // a[0] and b[0] must not be 180° apart (that would be a symmetric ladder, no grooves)
  const angA = Math.atan2(a[0].z, a[0].x);
  const angB = Math.atan2(b[0].z, b[0].x);
  let d = Math.abs(angA - angB) * 180 / Math.PI;
  if (d > 180) d = 360 - d;
  assert.ok(Math.abs(d - 180) > 10, "backbones should be groove-offset, got " + d.toFixed(1) + "°");
});

/* ---------------- structure: the DECLARED register (dot-bracket) ---------------- */

test("parseDotBracket: balances brackets and returns 0-indexed pairs", () => {
  const r = S.parseDotBracket("((..))");
  assert.equal(r.length, 6);
  assert.deepEqual(r.pairs, [[0, 5], [1, 4]]);
  assert.ok(S.parseDotBracket("(()").error, "unbalanced open should error");
  assert.ok(S.parseDotBracket("())").error, "unbalanced close should error");
  assert.ok(S.parseDotBracket("(.x.)").error, "illegal char should error");
  // whitespace is ignored (structure can be written aligned under the sequence)
  assert.deepEqual(S.parseDotBracket("( ( . . ) )").pairs, [[0, 5], [1, 4]]);
});

test("canonicalPair: Watson-Crick + G·U wobble for RNA; A·T/G·C for DNA", () => {
  for (const [a, b] of [["A", "U"], ["G", "C"], ["G", "U"], ["U", "G"]]) assert.ok(S.canonicalPair(a, b, "RNA"), `${a}·${b} RNA`);
  for (const [a, b] of [["A", "C"], ["A", "G"], ["U", "U"]]) assert.ok(!S.canonicalPair(a, b, "RNA"), `${a}·${b} not RNA`);
  assert.ok(S.canonicalPair("A", "T", "DNA"));
  assert.ok(!S.canonicalPair("G", "U", "DNA"), "no wobble in DNA");
});

test("structure = pair(strand, dot-bracket): parses, lands in model.structures with pairs", () => {
  const { model } = ok('rna hp = GGGAAACUUUCCC\nstructure fold = pair(hp, "(((.....)))..")');
  assert.equal(model.structures.length, 1);
  const s = model.structures[0];
  assert.equal(s.name, "fold");
  assert.equal(s.strand, "hp");
  assert.equal(s.register, "declared");
  assert.deepEqual(s.pairs, [[0, 10], [1, 9], [2, 8]]);
  assert.equal(s.dotbracket, "(((.....)))..");
});

test("structure: length mismatch is an error, unbalanced is an error", () => {
  const short = S.parseModel('rna hp = GGGCCC\nstructure f = pair(hp, "(((.)))")');   // 7 marks vs 6 bases
  assert.ok(short.errors.some(e => /one mark per base/.test(e.msg)), JSON.stringify(short.errors));
  const open = S.parseModel('rna hp = GGGCCC\nstructure f = pair(hp, "((..).")');     // unbalanced
  assert.ok(open.errors.some(e => /unbalanced/.test(e.msg)), JSON.stringify(open.errors));
});

test("structure: a non-canonical asserted pair is a WARNING, still drawn (declared claim)", () => {
  // position 1 = A, position 6 = A -> A·A is not a pair; dot-bracket claims it
  const r = S.parseModel('rna x = AGGCCA\nstructure f = pair(x, "(....)")');
  assert.deepEqual(r.errors, [], JSON.stringify(r.errors));
  assert.equal(r.model.structures.length, 1, "still recorded despite the flag");
  assert.ok(r.warnings.some(w => /not a canonical/.test(w.msg)), JSON.stringify(r.warnings));
});

test("structure: pair() rejects a protein and an unknown strand; fold() gives a 'not built yet' hint", () => {
  assert.ok(S.parseModel('protein p = MAF\nstructure f = pair(p, "(.)")').errors.some(e => /PROTEIN/.test(e.msg)));
  assert.ok(S.parseModel('structure f = pair(nope, "(.)")').errors.some(e => /no strand named/.test(e.msg)));
  assert.ok(S.parseModel('rna x = GC\nstructure f = fold(x)').errors.some(e => /isn't built yet|not.*built/.test(e.msg)));
});

/* ---------------- cleave: the declared self-cleavage site ---------------- */

test("cleave <strand> after <n>: records a scissile bond (1-based, 0-based bond kept too)", () => {
  const { model } = ok("rna hh = GGGAAACCC\ncleave hh after 4");
  assert.equal(model.cleavages.length, 1);
  assert.deepEqual(model.cleavages[0], { strand: "hh", after: 4, after0: 3, line: 2 });
});

test("cleave: rejects out-of-range positions, protein, and unknown strands", () => {
  assert.ok(S.parseModel("rna x = GGGCCC\ncleave x after 0").errors.some(e => /position must be/.test(e.msg)));
  assert.ok(S.parseModel("rna x = GGGCCC\ncleave x after 6").errors.some(e => /position must be/.test(e.msg)), "can't cut after the last base");
  assert.ok(S.parseModel("protein p = MAF\ncleave p after 1").errors.some(e => /PROTEIN/.test(e.msg)));
  assert.ok(S.parseModel("cleave nope after 2").errors.some(e => /no strand named/.test(e.msg)));
  assert.ok(S.parseModel("rna x = GGGCCC\ncleave x").errors.some(e => /cleave needs/.test(e.msg)));
});

/* ---------------- structure layout: the radial fold geometry (pure) ---------------- */

const layoutOf = (seq, db) => S2.layoutStructure(seq.split(""), S.parseDotBracket(db).pairs);

test("layoutStructure: a node per base, finite coords, paired bases sit ~pairW apart", () => {
  const db = "((((....))))";
  const seq = "GGGGAAAACCCC";
  const L = layoutOf(seq, db);
  assert.equal(L.nodes.length, seq.length);
  assert.ok(L.nodes.every(n => isFinite(n.x) && isFinite(n.y)), "no NaN coordinates");
  // each declared pair's two bases should be ~1.15 apart (the ladder rung width)
  for (const [a, b] of L.pairs) {
    const d = Math.hypot(L.nodes[a].x - L.nodes[b].x, L.nodes[a].y - L.nodes[b].y);
    assert.ok(Math.abs(d - 1.15) < 0.25, `pair ${a}-${b} rung width ${d.toFixed(2)} ≈ 1.15`);
  }
});

test("layoutStructure: a three-way junction spreads in both axes (not a straight line)", () => {
  // hammerhead-shaped: stem I + two branch stems off a multiloop
  const seq = "GGGAACCCAAGGGAACCCAAGGGAACCC";
  const db  = "(((..(((..)))..(((..)))..)))";
  const L = layoutOf(seq, db);
  const w = L.bbox.maxX - L.bbox.minX, h = L.bbox.maxY - L.bbox.minY;
  assert.ok(w > 2 && h > 2, `junction should open out, got ${w.toFixed(1)}x${h.toFixed(1)}`);
});

test("layoutStructure: an unpaired strand lays flat along the baseline", () => {
  const L = layoutOf("ACGUACGU", "........");
  assert.ok(Math.abs(L.bbox.maxY - L.bbox.minY) < 1e-6, "no pairs → flat line");
  assert.ok(L.nodes.every(n => !n.paired));
});

test("isCanonical mirrors the core's rule (RNA wobble, DNA none)", () => {
  assert.ok(S2.isCanonical("G", "U", "RNA"));
  assert.ok(!S2.isCanonical("G", "U", "DNA"));
  assert.ok(S2.isCanonical("A", "U", "RNA") && !S2.isCanonical("A", "C", "RNA"));
});

/* ---------------- recognition: motif + factor + locate (rung 7) ---------------- */

test("IUPAC ambiguity codes expand to the right base sets (COMPUTED standard)", () => {
  assert.deepEqual([...S.iupacBases("A")].sort(), ["A"]);
  assert.deepEqual([...S.iupacBases("W")].sort(), ["A", "T"]);   // A or T
  assert.deepEqual([...S.iupacBases("R")].sort(), ["A", "G"]);   // purine
  assert.deepEqual([...S.iupacBases("Y")].sort(), ["C", "T"]);   // pyrimidine
  assert.deepEqual([...S.iupacBases("N")].sort(), ["A", "C", "G", "T"]);
  assert.equal(S.iupacBases("X"), null);                          // not a code
});

test("motifMatches: every code must contain the base under it; the pattern must fit", () => {
  const seq = "TATAAAT".split("");
  assert.ok(S.motifMatches("TATAWAW".split(""), seq, 0));   // W matches A then T
  assert.ok(!S.motifMatches("TATAWAG".split(""), seq, 0));  // last base is T, not G
  assert.ok(!S.motifMatches("TATAWAW".split(""), seq, 1));  // runs off the end
});

test("locateMotif: finds every hit 5'->3', overlaps included, with 1-based spans", () => {
  const hits = S.locateMotif("AA".split(""), "AAAA".split(""));   // overlapping AAs
  assert.deepEqual(hits.map(h => h.start1), [1, 2, 3]);
  const tata = S.locateMotif("TATAWAW".split(""), "GCGCGCTATAAAAGCGCG".split(""));
  assert.equal(tata.length, 1);
  assert.deepEqual(tata[0], { start0: 6, start1: 7, end1: 13, match: "TATAAAA" });
});

test("motif parses into an IUPAC pattern, degeneracy flagged", () => {
  const { model } = ok("motif tata = TATAWAW\nmotif exact = GGGCGG");
  assert.equal(model.motifs.length, 2);
  const m = Object.fromEntries(model.motifs.map(x => [x.name, x]));
  assert.equal(m.tata.consensus, "TATAWAW");
  assert.equal(m.tata.degenerate, true);
  assert.equal(m.exact.degenerate, false);   // GGGCGG is all exact codes
});

test("factor recognizes a motif — the DECLARED lock-and-key link", () => {
  const { model } = ok("motif tata = TATAWAW\nfactor tbp recognizes tata");
  assert.equal(model.factors.length, 1);
  assert.equal(model.factors[0].name, "tbp");
  assert.equal(model.factors[0].motif, "tata");
  assert.equal(model.factors[0].consensus, "TATAWAW");
});

test("sites = locate(factor, strand): computes hits; a factor resolves to its motif", () => {
  const { model } = ok([
    "motif tata = TATAWAW",
    "factor tbp recognizes tata",
    "dna promoter = GCGCGCTATAAAAGCGCGGATCCGGTATATATGCGCAATTATAAATGGCGC",
    "sites boxes = locate(tbp, promoter)",
  ].join("\n"));
  assert.equal(model.sites.length, 1);
  const s = model.sites[0];
  assert.equal(s.factor, "tbp");
  assert.equal(s.motif, "tata");
  assert.deepEqual(s.hits.map(h => h.start1), [7, 26, 40]);
  assert.deepEqual(s.hits.map(h => h.match), ["TATAAAA", "TATATAT", "TATAAAT"]);
});

test("locate works on a bare motif too (no factor needed)", () => {
  const { model } = ok("motif gc = GGGCGG\ndna x = GGGCGGAAAGGGCGG\nsites hits = locate(gc, x)");
  const s = model.sites[0];
  assert.equal(s.factor, null);
  assert.deepEqual(s.hits.map(h => h.start1), [1, 10]);
});

test("locate reports no-hit as a warning, not an error (the pattern is simply absent)", () => {
  const r = S.parseModel("motif tata = TATAWAW\ndna x = GGGCCCGGGCCC\nsites none = locate(tata, x)");
  assert.deepEqual(r.errors, []);
  assert.equal(r.model.sites[0].hits.length, 0);
  assert.ok(r.warnings.some(w => /found no TATAWAW site/.test(w.msg)), JSON.stringify(r.warnings));
});

test("rung 7 errors: bad IUPAC code, factor of an unknown motif, locate of an unknown ref, RNA target", () => {
  assert.match(S.parseModel("motif m = TATAXAW").errors[0].msg, /'X' is not an IUPAC nucleotide code/);
  assert.match(S.parseModel("factor f recognizes ghost").errors[0].msg, /no motif named 'ghost'/);
  assert.match(S.parseModel("dna x = ACGT\nsites s = locate(nope, x)").errors[0].msg, /neither a motif nor a factor/);
  // binding sites are on DNA — locating in an RNA (or protein) strand is a type error
  assert.match(S.parseModel("motif m = ACGU").errors[0].msg, /'U' is not an IUPAC nucleotide code/);
  assert.match(S.parseModel("motif m = ACG\nrna r = ACGU\nsites s = locate(m, r)").errors[0].msg, /locate expects a DNA strand.*is RNA/);
});

test("rung 7 is additive: motifs/factors/sites coexist with strands and the dogma", () => {
  const { model, errors } = ok([
    "motif tata = TATAWAW",
    "factor tbp recognizes tata",
    "dna gene = GGCATGGCATTTGGGTGCTAACCC",
    "rna mrna = transcribe(gene)",
    "protein p = translate(mrna)",
    "sites boxes = locate(tbp, gene)",
  ].join("\n"));
  assert.deepEqual(errors, []);
  assert.equal(model.strands.length, 3);
  assert.equal(model.sites.length, 1);
});

test("tf-binding.strang: two factors, each grep'ing the promoter for its own key", () => {
  const { model, warnings } = ok(TF_BINDING);
  assert.deepEqual(warnings, []);
  const s = Object.fromEntries(model.sites.map(x => [x.name, x]));
  assert.deepEqual(s.gcboxes.hits.map(h => h.start1), [1, 13, 62]);
  assert.deepEqual(s.tataboxes.hits.map(h => h.start1), [26, 41, 55]);
  assert.deepEqual(s.tataboxes.hits.map(h => h.match), ["TATAAAA", "TATATAT", "TATAAAT"]);
});

/* ---------------- splicing: gene anatomy + splice (rung 8) ---------------- */

const region = (kind, a, b) => ({ kind, start1: a, end1: b, start0: a - 1, end0: b - 1, label: null });

test("spliceSeq: removes intron regions and joins the rest, in order", () => {
  const seq = "ATGGCAGTAAGTTTCAGTTTGGGTGCTAA".split("");
  const regions = [region("exon", 1, 6), region("intron", 7, 17), region("exon", 18, 29)];
  assert.equal(S.spliceSeq(seq, regions).join(""), "ATGGCATTTGGGTGCTAA");
  // uncovered bases default to kept (exon): declaring only the intron is enough
  assert.equal(S.spliceSeq(seq, [region("intron", 7, 17)]).join(""), "ATGGCATTTGGGTGCTAA");
  // no introns → unchanged
  assert.equal(S.spliceSeq(seq, [region("exon", 1, 29)]).join(""), seq.join(""));
  // two introns
  assert.equal(S.spliceSeq("AABBBCCDDDEE".split(""), [region("intron", 3, 5), region("intron", 8, 10)]).join(""), "AACCEE");
});

test("anatomy parses into 1-based regions and attaches to the strand", () => {
  const { model } = ok("dna gene = ATGGCAGTAAGTTTCAGTTTGGGTGCTAA\nanatomy gene : exon(1..6), intron(7..17), exon(18..29)");
  assert.equal(model.anatomies.length, 1);
  const a = model.anatomies[0];
  assert.equal(a.strand, "gene");
  assert.deepEqual(a.regions.map(r => `${r.kind}(${r.start1}..${r.end1})`), ["exon(1..6)", "intron(7..17)", "exon(18..29)"]);
  assert.deepEqual(a.regions[1], region("intron", 7, 17));
  assert.ok(byName(model).gene.anatomy, "anatomy attached to the strand object");
});

test("anatomy flows through transcribe (same coordinates), so splice can cut the pre-mRNA", () => {
  const { model, errors } = ok([
    "dna gene = ATGGCAGTAAGTTTCAGTTTGGGTGCTAA",
    "anatomy gene : exon(1..6), intron(7..17), exon(18..29)",
    "rna pre = transcribe(gene)",
    "rna mrna = splice(pre)",
  ].join("\n"));
  assert.deepEqual(errors, []);
  const m = byName(model);
  assert.ok(m.pre.anatomy, "pre-mRNA inherited the gene's anatomy");
  assert.equal(seqStr(m.pre), "AUGGCAGUAAGUUUCAGUUUGGGUGCUAA");    // intron still in (29 nt)
  assert.equal(seqStr(m.mrna), "AUGGCAUUUGGGUGCUAA");              // intron cut (18 nt)
  assert.equal(m.mrna.polymer, "RNA");
  assert.equal(m.mrna.source.op, "splice");
  assert.ok(!m.mrna.anatomy, "the mature message drops the (now meaningless) anatomy");
});

test("splice composes in one line: splice(transcribe(gene)); anatomy declared as introns only", () => {
  const { model, errors } = ok("dna g = ATGGCAGTAAGTTTCAGTTTGGGTGCTAA\nanatomy g : intron(7..17)\nrna m = splice(transcribe(g))");
  assert.deepEqual(errors, []);
  assert.equal(seqStr(byName(model).m), "AUGGCAUUUGGGUGCUAA");
});

test("the dogma with splicing: spliced mRNA translates clean; the unspliced transcript is garbled", () => {
  const { model, warnings } = S.parseModel([
    "dna gene = ATGGCAGTAAGTTTCAGTTTGGGTGCTAA",
    "anatomy gene : exon(1..6), intron(7..17), exon(18..29)",
    "rna pre = transcribe(gene)",
    "rna mrna = splice(pre)",
    "protein spliced = translate(mrna)",
    "protein unspliced = translate(pre)",
  ].join("\n"));
  const m = byName(model);
  assert.equal(seqStr(m.spliced), "MAFGC");                        // reads to a proper stop
  assert.notEqual(seqStr(m.unspliced), "MAFGC");                   // intron frameshifts the reading
  assert.ok(warnings.some(w => /translate\(pre\) ran off the end with no stop/.test(w.msg)), JSON.stringify(warnings));
});

test("rung 8 errors: splice without anatomy, splice a protein, and anatomy validation", () => {
  assert.match(S.parseModel("rna pre = AUGGCAUAA\nrna m = splice(pre)").errors[0].msg, /splice\(pre\) needs an anatomy/);
  assert.match(S.parseModel("protein p = MAFGC\nrna m = splice(p)").errors[0].msg, /splice expects a nucleic .* but 'p' is PROTEIN/);
  // (protein anatomy is allowed as of rung 12 — a gene kind on it is the error; see the rung-12 tests)
  assert.match(S.parseModel("dna g = ATGC\nanatomy ghost : exon(1..4)").errors[0].msg, /no strand named 'ghost'/);
  assert.match(S.parseModel("dna g = ATGC\nanatomy g : exon(1..9)").errors[0].msg, /exon\(1\.\.9\) is out of range 1\.\.4/);
  assert.match(S.parseModel("dna g = ATGCATGC\nanatomy g : exon(1..5), intron(4..8)").errors[0].msg, /exon\(1\.\.5\) and intron\(4\.\.8\) overlap/);
  assert.match(S.parseModel("dna g = ATGC\nanatomy g : widget(1..4)").errors[0].msg, /unknown region kind 'widget'/);
  assert.match(S.parseModel("dna g = ATGC\nanatomy g : exon 1 to 4").errors[0].msg, /can't parse/);
});

test("splice warns (not errors) when the anatomy has nothing to remove — no intron, no promoter", () => {
  const r = S.parseModel("dna g = ATGCATGC\nanatomy g : exon(1..8)\nrna m = splice(transcribe(g))");
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some(w => /nothing is removed/.test(w.msg)), JSON.stringify(r.warnings));
});

test("splicing.strang: gene → pre → spliced mRNA → clean MAFGC protein", () => {
  const { model } = ok(SPLICING);
  const m = byName(model);
  assert.equal(seqStr(m.pre), "AUGGCAGUAAGUUUCAGUUUGGGUGCUAA");
  assert.equal(seqStr(m.mrna), "AUGGCAUUUGGGUGCUAA");
  assert.equal(seqStr(m.spliced), "MAFGC");
  assert.equal(m.pre.anatomy.regions.filter(r => r.kind === "intron").length, 1);
});

test("rung 8 is additive: the earlier rungs still parse and run unchanged", () => {
  ok(TRANSLATION); ok(TF_BINDING); ok(INSULIN);
});

/* ---------------- promoter / UTR regions + site address (rung 9) ---------------- */

test("REGION_KINDS is the single-partition vocabulary: promoter, utr, exon, intron", () => {
  assert.deepEqual([...S.REGION_KINDS].sort(), ["exon", "intron", "promoter", "utr"]);
});

test("regionAt: a position's region kind; un-annotated bases default to exon (kept)", () => {
  const anatomy = { regions: [region("promoter", 1, 14), region("utr", 15, 20), region("intron", 27, 37)] };
  assert.equal(S.regionAt(anatomy, 0), "promoter");   // pos 1
  assert.equal(S.regionAt(anatomy, 13), "promoter");  // pos 14
  assert.equal(S.regionAt(anatomy, 16), "utr");       // pos 17
  assert.equal(S.regionAt(anatomy, 30), "intron");
  assert.equal(S.regionAt(anatomy, 22), "exon");      // un-annotated → exon default
});

test("spliceSeq removes BOTH introns and the (untranscribed) promoter; keeps utr + exon", () => {
  const seq = "GCGCTATAAAAGGCCTCACCATGGCAGTAAGTTTCAGTTTGGGTGCTAACACAC".split("");   // 54 nt
  const regions = [region("promoter", 1, 14), region("utr", 15, 20), region("exon", 21, 26),
                   region("intron", 27, 37), region("exon", 38, 49), region("utr", 50, 54)];
  // promoter (1..14) + intron (27..37) gone; utr/exon kept
  assert.equal(S.spliceSeq(seq, regions).join(""), "CTCACCATGGCATTTGGGTGCTAACACAC");
});

test("anatomy accepts promoter/utr; the single-partition no-overlap rule still holds", () => {
  const { model } = ok("dna g = GCGCTATAAAAGGCCTCACCATGGCAGTAAGTTTCAGTTTGGGTGCTAACACAC\nanatomy g : promoter(1..14), utr(15..20), exon(21..26), intron(27..37), exon(38..49), utr(50..54)");
  const kinds = model.anatomies[0].regions.map(r => r.kind);
  assert.deepEqual(kinds, ["promoter", "utr", "exon", "intron", "exon", "utr"]);
  // an unknown kind is still rejected, now listing the fuller vocabulary
  assert.match(S.parseModel("dna g = ATGC\nanatomy g : enhancer(1..4)").errors[0].msg, /unknown region kind 'enhancer' — use promoter, utr, exon, intron/);
  // promoter overlapping a utr is still an error (a base is exactly one kind)
  assert.match(S.parseModel("dna g = ATGCATGC\nanatomy g : promoter(1..5), utr(4..8)").errors[0].msg, /promoter\(1\.\.5\) and utr\(4\.\.8\) overlap/);
});

test("the JOIN (rung 7 × rung 9): a located site carries its region address", () => {
  const { model } = ok([
    "motif tata = TATAWAW",
    "factor tbp recognizes tata",
    "dna gene = GCGCTATAAAAGGCCTCACCATGGCAGTAAGTTTCAGTTTGGGTGCTAACACAC",
    "anatomy gene : promoter(1..14), utr(15..20), exon(21..26), intron(27..37), exon(38..49), utr(50..54)",
    "sites boxes = locate(tbp, gene)",
  ].join("\n"));
  const hits = model.sites[0].hits;
  assert.equal(hits.length, 1);
  assert.equal(hits[0].start1, 5);
  assert.equal(hits[0].region, "promoter");   // the TATA box lands in the promoter, as it should
});

test("locate without an anatomy leaves hits un-addressed (no region field)", () => {
  const { model } = ok("motif tata = TATAWAW\ndna x = GCGCTATAAAAGGC\nsites s = locate(tata, x)");
  assert.equal(model.sites[0].hits[0].region, undefined);
});

test("the full genomic pipeline: splice drops promoter + intron, translate reads past the UTRs", () => {
  const { model, warnings } = ok([
    "dna gene = GCGCTATAAAAGGCCTCACCATGGCAGTAAGTTTCAGTTTGGGTGCTAACACAC",
    "anatomy gene : promoter(1..14), utr(15..20), exon(21..26), intron(27..37), exon(38..49), utr(50..54)",
    "rna mrna = splice(transcribe(gene))",
    "protein p = translate(mrna)",
  ].join("\n"));
  assert.deepEqual(warnings, []);
  const m = byName(model);
  assert.equal(seqStr(m.mrna), "CUCACCAUGGCAUUUGGGUGCUAACACAC");   // promoter + intron gone; UTRs kept
  assert.equal(seqStr(m.p), "MAFGC");                                // scans past 5'UTR, reads CDS to stop
});

test("splice warns when there's nothing to remove — no intron AND no promoter", () => {
  const r = S.parseModel("dna g = ATGCATGC\nanatomy g : exon(1..4), utr(5..8)\nrna m = splice(transcribe(g))");
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some(w => /no introns \(or promoter\) — nothing is removed/.test(w.msg)), JSON.stringify(r.warnings));
});

test("gene-anatomy.strang: the site addresses to the promoter and the CDS yields MAFGC", () => {
  const { model } = ok(GENE_ANATOMY);
  const m = byName(model);
  assert.equal(model.sites[0].hits[0].region, "promoter");
  assert.equal(seqStr(m.mrna), "CUCACCAUGGCAUUUGGGUGCUAACACAC");
  assert.equal(seqStr(m.p), "MAFGC");
});

test("rung 9 is additive: rung 8's exon/intron-only anatomy still splices as before", () => {
  const { model } = ok(SPLICING);
  assert.equal(seqStr(byName(model).mrna), "AUGGCAUUUGGGUGCUAA");
});

/* ---------------- the regulatory wiring graph (rung 10) ---------------- */

test("factor … from <gene> records the producing gene (the produces edge); it's optional", () => {
  const { model } = ok("motif m = TGACGT\ndna g = TGACGTAAATGCCC\nfactor a recognizes m from g\nfactor b recognizes m");
  const by = Object.fromEntries(model.factors.map(f => [f.name, f]));
  assert.equal(by.a.from, "g");
  assert.equal(by.b.from, null);
});

test("factor … from errors on an unknown gene or a non-DNA source", () => {
  assert.match(S.parseModel("motif m = TGACGT\nfactor a recognizes m from ghost").errors[0].msg, /no strand named 'ghost'/);
  assert.match(S.parseModel("motif m = TGACGT\nrna r = UGACGU\nfactor a recognizes m from r").errors[0].msg, /from 'r', but 'r' is RNA — a gene is DNA/);
});

test("wireCircuit: A→B when A's product binds B's promoter; self-loop when it binds its own", () => {
  const genes = [
    { name: "sw", seq: "GGTGACGTCCATGCCC".split(""), anatomy: { regions: [region("promoter", 1, 10), region("exon", 11, 16)] } },
    { name: "tg", seq: "CCTGACGTAAATGCCC".split(""), anatomy: { regions: [region("promoter", 1, 10), region("exon", 11, 16)] } },
  ];
  const factors = [{ name: "swf", motif: "m", from: "sw", pattern: "TGACGT".split("") }];
  const { nodes, edges } = S.wireCircuit(genes, factors);
  assert.deepEqual(nodes, ["sw", "tg"]);
  // swf binds sw's own promoter (self-loop) AND tg's promoter
  const self = edges.find(e => e.to === "sw"), down = edges.find(e => e.to === "tg");
  assert.equal(self.self, true); assert.equal(self.from, "sw");
  assert.equal(down.self, false); assert.equal(down.from, "sw");
});

test("wireCircuit: a factor with no source gene is an external input (from = null)", () => {
  const genes = [{ name: "g", seq: "GGCACGTGAATGCCC".split(""), anatomy: { regions: [region("promoter", 1, 10), region("exon", 11, 15)] } }];
  const factors = [{ name: "signal", motif: "t", from: null, pattern: "CACGTG".split("") }];
  const { edges } = S.wireCircuit(genes, factors);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].from, null);       // external input
  assert.equal(edges[0].self, false);
});

test("wireCircuit: a hit that is NOT in a promoter makes no edge (regulation is promoter-bound)", () => {
  // the motif sits in the exon, not the promoter → no regulatory edge
  const genes = [{ name: "g", seq: "GGGGGGGGGGTGACGT".split(""), anatomy: { regions: [region("promoter", 1, 10), region("exon", 11, 16)] } }];
  const factors = [{ name: "f", motif: "m", from: null, pattern: "TGACGT".split("") }];
  assert.deepEqual(S.wireCircuit(genes, factors).edges, []);
});

test("circuit = wire(...): parses, computes the graph, and warns on an unwired gene", () => {
  const { model, warnings } = ok(CIRCUIT);
  const c = model.circuits[0];
  assert.equal(c.name, "net");
  assert.deepEqual(c.nodes, ["switch", "target"]);
  const desc = c.edges.map(e => `${e.from || "in"}→${e.to}:${e.factor}${e.self ? "*" : ""}`).sort();
  assert.deepEqual(desc, ["in→switch:signal", "switch→switch:swf*", "switch→target:swf"]);
  assert.deepEqual(warnings, []);   // both genes have promoters, edges exist
});

test("circuit errors: unknown gene, an RNA 'gene', and wire() with nothing", () => {
  assert.match(S.parseModel("circuit c = wire(ghost)").errors[0].msg, /no strand named 'ghost'/);
  assert.match(S.parseModel("rna r = AUGC\ncircuit c = wire(r)").errors[0].msg, /wire expects DNA genes, but 'r' is RNA/);
  assert.match(S.parseModel("circuit c = wire()").errors[0].msg, /wire\(\) needs at least one gene/);
});

test("circuit warns (not errors) when a listed gene has no promoter and when nothing wires", () => {
  const noProm = S.parseModel("dna g = ATGCATGC\nanatomy g : exon(1..8)\ncircuit c = wire(g)");
  assert.ok(noProm.warnings.some(w => /has no promoter region/.test(w.msg)), JSON.stringify(noProm.warnings));
  const noEdge = S.parseModel("motif m = TTTTTT\ndna g = GGGCCCAAAGGG\nanatomy g : promoter(1..6), exon(7..12)\nfactor f recognizes m\ncircuit c = wire(g)");
  assert.ok(noEdge.warnings.some(w => /no regulatory edges/.test(w.msg)), JSON.stringify(noEdge.warnings));
});

test("rung 10 is additive: the earlier rungs still parse and run", () => {
  ok(GENE_ANATOMY); ok(SPLICING); ok(TF_BINDING); ok(INSULIN);
});

/* ---------------- chromatin: the closed-region mask (rung 11) ---------------- */

test("isClosed: a position inside a declared closed region (else open by default)", () => {
  const chromatin = { closed: [{ start1: 1, end1: 18, start0: 0, end0: 17 }] };
  assert.equal(S.isClosed(chromatin, 4), true);
  assert.equal(S.isClosed(chromatin, 17), true);
  assert.equal(S.isClosed(chromatin, 18), false);   // pos 19
  assert.equal(S.isClosed(null, 4), false);         // no chromatin → open
});

test("chromatin parses into closed regions and attaches to the strand (DNA only)", () => {
  const { model } = ok("dna g = GCGCTATAAAAGGCCTCACC\nchromatin g : closed(1..14)");
  assert.equal(model.chromatin.length, 1);
  assert.deepEqual(model.chromatin[0].closed[0], { start1: 1, end1: 14, start0: 0, end0: 13 });
  assert.ok(byName(model).g.chromatin, "attached to the strand");
});

test("locate flags a hit inside a closed region UNREACHABLE — found, but shut out", () => {
  const { model } = ok([
    "motif tata = TATAWAW",
    "dna g = GCGCTATAAAAGGCCTCACC",
    "anatomy g : promoter(1..14), utr(15..20)",
    "chromatin g : closed(1..14)",
    "sites s = locate(tata, g)",
  ].join("\n"));
  const h = model.sites[0].hits[0];
  assert.equal(h.start1, 5);
  assert.equal(h.reachable, false);       // the pattern is still there, but the door is shut
  assert.equal(h.region, "promoter");
});

test("wireCircuit: a closed promoter BLOCKS every edge into that gene; other edges survive", () => {
  const genes = [
    { name: "sw", seq: "GGCACGTGAATGACGTCCGG".split(""), anatomy: { regions: [region("promoter", 1, 18), region("exon", 19, 20)] }, chromatin: { closed: [{ start1: 1, end1: 18, start0: 0, end0: 17 }] } },
    { name: "tg", seq: "CCTGACGTAAATGCCCGGGG".split(""), anatomy: { regions: [region("promoter", 1, 12), region("exon", 13, 20)] } },
  ];
  const factors = [
    { name: "signal", motif: "t", from: null, pattern: "CACGTG".split("") },
    { name: "swf", motif: "m", from: "sw", pattern: "TGACGT".split("") },
  ];
  const { edges } = S.wireCircuit(genes, factors);
  const toSw = edges.filter(e => e.to === "sw"), toTg = edges.filter(e => e.to === "tg");
  assert.ok(toSw.length && toSw.every(e => e.blocked), "edges into the closed gene are blocked");
  assert.ok(toTg.length && toTg.every(e => !e.blocked), "the open gene's edges survive");
});

test("chromatin errors: non-DNA strand, wrong kind, out of range, unparseable", () => {
  assert.match(S.parseModel("rna r = AUGC\nchromatin r : closed(1..4)").errors[0].msg, /chromatin expects a DNA strand.* is RNA/);
  assert.match(S.parseModel("dna g = ATGC\nchromatin g : open(1..4)").errors[0].msg, /use closed\(a\.\.b\)/);
  assert.match(S.parseModel("dna g = ATGC\nchromatin g : closed(1..9)").errors[0].msg, /closed\(1\.\.9\) is out of range 1\.\.4/);
  assert.match(S.parseModel("dna g = ATGC\nchromatin g : closed 1 4").errors[0].msg, /can't parse/);
  assert.match(S.parseModel("chromatin ghost : closed(1..4)").errors[0].msg, /no strand named 'ghost'/);
});

test("chromatin.strang: closing the switch promoter blocks its input + latch; target edge survives", () => {
  const { model, errors } = ok(CHROMATIN);
  assert.deepEqual(errors, []);
  const edges = model.circuits[0].edges;
  const byPair = Object.fromEntries(edges.map(e => [`${e.from || "in"}→${e.to}`, e]));
  assert.equal(byPair["in→switch"].blocked, true);      // signal can't dock the closed promoter
  assert.equal(byPair["switch→switch"].blocked, true);  // the latch can't form
  assert.equal(byPair["switch→switch"].self, true);
  assert.equal(byPair["switch→target"].blocked, false); // target's promoter is open
});

test("rung 11 is additive: with no chromatin declared, the rung-10 graph has no blocked edges", () => {
  const { model } = ok(CIRCUIT);
  assert.equal(model.circuits[0].edges.filter(e => e.blocked).length, 0);
});

/* ---------------- protein maturation: anatomy + mature/product (rung 12) ---------------- */

const PREPROINSULIN = "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN";

test("PROTEIN_KINDS is the protein-segment vocabulary: signal, chain, propeptide", () => {
  assert.deepEqual([...S.PROTEIN_KINDS].sort(), ["chain", "propeptide", "signal"]);
});

test("anatomy now accepts a PROTEIN strand with protein kinds + labels; nucleic kinds are rejected on it", () => {
  const { model } = ok("protein p = MAFGCKKMAFGC\nanatomy p : signal(1..3), chain(4..8, B), propeptide(9..9), chain(10..12, A)");
  const a = model.anatomies[0];
  assert.deepEqual(a.regions.map(r => `${r.kind}:${r.label || "-"}`), ["signal:-", "chain:B", "propeptide:-", "chain:A"]);
  // a gene kind on a protein (and a protein kind on a gene) are unknown-kind errors
  assert.match(S.parseModel("protein p = MAFGC\nanatomy p : exon(1..5)").errors[0].msg, /unknown region kind 'exon' — use signal, chain, propeptide/);
  assert.match(S.parseModel("dna g = ATGC\nanatomy g : chain(1..4)").errors[0].msg, /unknown region kind 'chain' — use promoter, utr, exon, intron/);
});

test("a label's inner comma doesn't split the region list", () => {
  const { model } = ok("protein p = MAFGCAAA\nanatomy p : chain(1..5, B), chain(6..8, A)");
  assert.equal(model.anatomies[0].regions.length, 2);
  assert.deepEqual(model.anatomies[0].regions.map(r => r.label), ["B", "A"]);
});

test("matureProduct keeps the chain segments (labelled), lists the rest as removed", () => {
  const { model } = ok([
    "protein preproinsulin = " + PREPROINSULIN,
    "anatomy preproinsulin : signal(1..24), chain(25..54, B), propeptide(57..87, C-peptide), chain(90..110, A)",
    "product insulin = mature(preproinsulin)",
  ].join("\n"));
  const p = model.products[0];
  assert.equal(p.name, "insulin");
  assert.equal(p.source, "preproinsulin");
  assert.deepEqual(p.chains.map(c => c.label), ["B", "A"]);
  // the real insulin chains, letter for letter
  assert.equal(p.chains[0].seq.join(""), "FVNQHLCGSHLVEALYLVCGERGFFYTPKT");   // B chain, 30 aa
  assert.equal(p.chains[1].seq.join(""), "GIVEQCCTSICSLYQLENYCN");            // A chain, 21 aa
  assert.deepEqual(p.removed.map(r => `${r.kind}:${r.label}:${r.seq.length}`), ["signal:signal:24", "propeptide:C-peptide:31"]);
});

test("mature auto-numbers unlabelled chains", () => {
  const { model } = ok("protein p = MAAAKKMGGG\nanatomy p : chain(1..4), propeptide(5..6), chain(7..10)\nproduct q = mature(p)");
  assert.deepEqual(model.products[0].chains.map(c => c.label), ["chain 1", "chain 2"]);
  assert.deepEqual(model.products[0].chains.map(c => c.seq.join("")), ["MAAA", "MGGG"]);
});

test("rung 12 errors: mature a non-protein, mature without anatomy, an anatomy with no chains", () => {
  assert.match(S.parseModel("dna g = ATGC\nproduct q = mature(g)").errors[0].msg, /mature expects a protein, but 'g' is DNA/);
  assert.match(S.parseModel("protein p = MAFGC\nproduct q = mature(p)").errors[0].msg, /mature\(p\) needs an anatomy/);
  assert.match(S.parseModel("protein p = MAFGC\nanatomy p : signal(1..5)\nproduct q = mature(p)").errors[0].msg, /no chain segments — nothing to mature/);
  assert.match(S.parseModel("product q = mature(ghost)").errors[0].msg, /no strand named 'ghost'/);
});

test("insulin-maturation.strang: preproinsulin → B chain + A chain, signal + C-peptide cut", () => {
  const { model, warnings } = ok(MATURATION);
  assert.deepEqual(warnings, []);
  const p = model.products[0];
  assert.deepEqual(p.chains.map(c => `${c.label}:${c.seq.length}`), ["B:30", "A:21"]);
  assert.equal(p.chains[0].seq.join(""), "FVNQHLCGSHLVEALYLVCGERGFFYTPKT");
  assert.equal(p.chains[1].seq.join(""), "GIVEQCCTSICSLYQLENYCN");
});

test("rung 12 is additive: gene anatomy (nucleic) still parses with the shared statement", () => {
  ok(GENE_ANATOMY); ok(SPLICING); ok(CIRCUIT);
});

/* ---------------- protein secondary structure: the DECLARED fold (shape) ---------------- */

test("parseSecondary: H/E/C per residue, lenient on DSSP flavours", () => {
  assert.deepEqual(S.parseSecondary("HHEEC").ss, ["helix", "helix", "strand", "strand", "coil"]);
  // DSSP: H,G,I -> helix ; E,B -> strand ; T,S,-,. -> coil ; whitespace ignored
  assert.deepEqual(S.parseSecondary("H G I E B T S - .").ss, ["helix", "helix", "helix", "strand", "strand", "coil", "coil", "coil", "coil"]);
  assert.ok(S.parseSecondary("HH1").error, "a digit isn't a valid mark");
});

test("structure = shape(protein, ...): a DECLARED secondary structure lands with kind 'secondary'", () => {
  const { model } = ok('protein p = MKQLEDKVEELL\nstructure f = shape(p, "CCHHHHHHHHCC")');
  const s = model.structures[0];
  assert.equal(s.kind, "secondary");
  assert.equal(s.register, "declared");
  assert.equal(s.strand, "p");
  assert.deepEqual(s.ss.slice(2, 10), ["helix", "helix", "helix", "helix", "helix", "helix", "helix", "helix"]);
  assert.equal(s.sstring, "CCHHHHHHHHCC");
});

test("shape errors: length mismatch, and the polymer must match the verb", () => {
  assert.match(S.parseModel('protein p = MAF\nstructure f = shape(p, "HHHHH")').errors[0].msg, /5 long but protein 'p' is 3 — one mark per residue/);
  assert.match(S.parseModel('rna r = ACGU\nstructure f = shape(r, "HHHH")').errors[0].msg, /shape expects a protein strand, but 'r' is RNA/);
  assert.match(S.parseModel('protein p = MAF\nstructure f = pair(p, "(.)")').errors[0].msg, /pair expects a nucleic .* is PROTEIN/);
  assert.match(S.parseModel('protein p = MAF\nstructure f = twist(p, "HHH")').errors[0].msg, /unknown structure function 'twist'/);
});

test("ssRuns: groups a per-residue element array into contiguous runs", () => {
  assert.deepEqual(CH.ssRuns(["coil", "helix", "helix", "strand", "strand", "strand", "coil"]),
    [{ el: "coil", a: 0, b: 0 }, { el: "helix", a: 1, b: 2 }, { el: "strand", a: 3, b: 5 }, { el: "coil", a: 6, b: 6 }]);
});

test("secondary-structure.strang: the schematic fold declares 1 helix + a 2-strand hairpin", () => {
  const { model } = ok(fs.readFileSync(path.join(DIR, "secondary-structure.strang"), "utf8"));
  const runs = CH.ssRuns(model.structures[0].ss);
  assert.equal(runs.filter(r => r.el === "helix").length, 1);
  assert.equal(runs.filter(r => r.el === "strand").length, 2);   // the hairpin
});

/* ---------------- protein chain view: the serpentine layout (pure) ---------------- */

test("layoutChain: a node per residue, finite coords, consecutive beads are one bond apart", () => {
  const L = CH.layoutChain(30, 7);
  assert.equal(L.nodes.length, 30);
  assert.ok(L.nodes.every(n => isFinite(n.x) && isFinite(n.y)), "no NaN coordinates");
  for (let i = 1; i < L.nodes.length; i++) {
    const d = Math.hypot(L.nodes[i].x - L.nodes[i - 1].x, L.nodes[i].y - L.nodes[i - 1].y);
    assert.ok(d <= 2.3, `residues ${i - 1}-${i} adjacent (one backbone bond or a row turn), got ${d.toFixed(2)}`);
  }
});

test("layoutChain: serpentine — a row runs one way, the next runs back, joined by a vertical turn", () => {
  const L = CH.layoutChain(5, 3);   // row0: cols 0,1,2 ; row1 reversed: cols 2,1
  assert.deepEqual(L.nodes.map(n => n.x), [0, 1, 2, 2, 1]);   // snake
  assert.equal(L.nodes[2].x, L.nodes[3].x);                   // the row turn is a vertical (hairpin) bond
  assert.ok(L.nodes[3].y > L.nodes[2].y, "the next row sits below");
});

test("columnsFor: bounded, and a wider frame packs more per row", () => {
  assert.equal(CH.columnsFor(1, 2), 1);
  assert.ok(CH.columnsFor(400, 2) <= 44 && CH.columnsFor(400, 2) >= 6, "clamped into range");
  assert.ok(CH.columnsFor(200, 3) > CH.columnsFor(200, 0.5), "wider aspect -> more columns");
});

test("layoutChain handles the empty and single-residue cases", () => {
  assert.deepEqual(CH.layoutChain(0, 5).nodes, []);
  assert.equal(CH.layoutChain(1, 5).nodes.length, 1);
});

/* ---------------- rung 15: the atom level ---------------- */

test("SMILES: phosphate parses to one P, four O, one double bond and three minus charges", () => {
  const { atoms, bonds } = S.parseSmiles("[O-]P(=O)([O-])[O-]");
  assert.equal(atoms.length, 5);
  assert.deepEqual(atoms.map(a => a.el), ["O", "P", "O", "O", "O"]);
  assert.deepEqual(atoms.map(a => a.charge), [-1, 0, 0, -1, -1]);
  assert.equal(bonds.length, 4, "four bonds, all to the phosphorus");
  assert.ok(bonds.every(b => b.a === 1 || b.b === 1));
  assert.equal(bonds.filter(b => b.order === 2).length, 1);
  assert.equal(S.groupFormula(atoms), "O4P");
  assert.equal(S.netCharge(atoms), -3);
  assert.deepEqual(S.valenceErrors(atoms, bonds), []);
});

test("valence: an atom whose bonds do not close is refused, and no hydrogen is invented", () => {
  const { atoms, bonds } = S.parseSmiles("CO");
  const bad = S.valenceErrors(atoms, bonds);
  assert.equal(bad.length, 2, bad.join(" / "));
  assert.match(bad[0], /C \(atom 1\) has 1 bond, and C makes 4/);
  assert.match(bad[0], /\[CH3\]/, "it should say which hydrogens are missing");
  assert.match(bad[1], /O \(atom 2\) has 1 bond, and O makes 2/);
  // written out in full, the same molecule is fine
  const full = S.parseSmiles("[CH3][OH]");
  assert.deepEqual(S.valenceErrors(full.atoms, full.bonds), []);
  assert.equal(S.groupFormula(full.atoms), "CH4O");
});

test("valence shifts with charge: O- bonds once, N+ bonds four times, and carbon loses one either way", () => {
  assert.deepEqual(S.allowedValences("O", -1), [1]);
  assert.deepEqual(S.allowedValences("N", 1), [4]);
  assert.deepEqual(S.allowedValences("P", 0), [3, 5]);
  assert.deepEqual(S.allowedValences("C", -1), [3]);
  assert.deepEqual(S.allowedValences("C", 1), [3]);
  for (const smi of ["[NH4+]", "[OH-]", "[CH3-]", "[OH2]", "O=O"]) {
    const g = S.parseSmiles(smi);
    assert.deepEqual(S.valenceErrors(g.atoms, g.bonds), [], smi);
  }
});

test("the subset refuses what it cannot do, by name, instead of guessing", () => {
  assert.throws(() => S.parseSmiles("C1CCCCC1"), /ring closure .*not supported yet/);
  assert.throws(() => S.parseSmiles("c1ccccc1"), /aromatic notation/);
  assert.throws(() => S.parseSmiles("[Na+]"), /no valence known for 'Na'/);
  assert.throws(() => S.parseSmiles("C(=O)("), /unclosed/);
  assert.throws(() => S.parseSmiles("C)"), /no matching '\('/);
  assert.throws(() => S.parseSmiles(""), /empty SMILES/);
});

test("layout is a diagram: the busiest atom sits at the origin and every bond is one unit", () => {
  const { atoms, bonds } = S.parseSmiles("[O-]P(=O)([O-])[O-]");
  const pos = S.layoutGroup(atoms, bonds);
  assert.deepEqual(pos[1], { x: 0, y: 0 }, "the phosphorus is the root");
  for (const b of bonds) {
    const d = Math.hypot(pos[b.a].x - pos[b.b].x, pos[b.a].y - pos[b.b].y);
    assert.ok(Math.abs(d - 1) < 1e-9, `bond ${b.a}-${b.b} is ${d}`);
  }
  assert.ok(pos.every(p => p), "every atom gets a position");
  // deterministic: same input, same numbers
  assert.deepEqual(S.layoutGroup(atoms, bonds), pos);
});

test("group: the keyword carries SMILES, computes the card, and reports a bad one per line", () => {
  const { model, errors } = S.parseModel("group phosphate : [O-]P(=O)([O-])[O-]\n");
  assert.deepEqual(errors, []);
  assert.equal(model.groups.length, 1);
  const g = model.groups[0];
  assert.equal(g.name, "phosphate");
  assert.equal(g.formula, "O4P");
  assert.equal(g.charge, -3);
  assert.equal(g.smiles, "[O-]P(=O)([O-])[O-]");
  assert.equal(g.pos.length, g.atoms.length);

  const bad = S.parseModel("group x : CO\n");
  assert.equal(bad.model.groups.length, 0, "a group that fails its valence check is not kept");
  assert.ok(bad.errors.every(e => e.line === 1));
  assert.match(bad.errors[0].msg, /group 'x'/);
  assert.match(S.parseModel("group x\n").errors[0].msg, /needs '<name> : <SMILES>'/);
  assert.match(S.parseModel("group : CC\n").errors[0].msg, /single name before ':'/);
  assert.match(S.parseModel("group x :\n").errors[0].msg, /no SMILES after the ':'/);
});

test("phosphate.strang: the ester carries one charge less than the free ion, which is the point of it", () => {
  const { model, errors } = S.parseModel(fs.readFileSync(path.join(DIR, "phosphate.strang"), "utf8"));
  assert.deepEqual(errors, []);
  const by = Object.fromEntries(model.groups.map(g => [g.name, g]));
  assert.equal(by["phosphate"].charge, -3);
  assert.equal(by["phosphate-ester"].charge, -2);
  assert.equal(by["water"].charge, 0);
  assert.equal(by["phosphate"].atoms.filter(a => a.el === "O").length, 4);
});

/* ---------------- every on-disk .strang parses clean ---------------- */

test("nucleotide.strang defines the five canonical bases", () => {
  const { model } = ok(NUCLEOTIDE);
  assert.deepEqual(model.nucleotides.map(n => n.letter), ["A", "C", "G", "T", "U"]);
});

test("epo.strang: the written-out mature chain is exactly what mature(preproEPO) cuts, and the fold covers it", () => {
  const { model, errors } = S.parseModel(fs.readFileSync(path.join(DIR, "epo.strang"), "utf8"));
  assert.deepEqual(errors, []);
  const product = model.products.find(p => p.name === "hormone");
  const epo = model.strands.find(s => s.name === "epo");
  assert.equal(product.chains.length, 1, "EPO matures to a single chain");
  assert.equal(product.chains[0].seq.join(""), epo.seq.join(""), "protein epo must equal the chain mature() produces — regenerate, never hand-edit");
  assert.equal(epo.seq.length, 166);
  const fold = model.structures.find(st => st.name === "fold");
  assert.equal(fold.strand, "epo"); assert.equal(fold.register, "declared"); assert.equal(fold.sstring.length, 166);
  // the four long helices of the bundle, in mature numbering (from PDB 1EER via UniProt P01588)
  for (const [a, b] of [[9, 25], [56, 82], [91, 111], [138, 161]]) assert.ok(/^H+$/.test(fold.sstring.slice(a - 1, b)), `helix ${a}-${b}`);
  // the cysteines of the two disulfides sit where the comment says (the bond itself is not in the language yet)
  for (const c of [7, 29, 33, 161]) assert.equal(epo.seq[c - 1], "C", `Cys${c}`);
});

test("every .strang file in the folder parses without errors", () => {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith(".strang"));
  assert.ok(files.length >= 1, "expected at least one .strang example");
  for (const f of files) {
    const { errors } = S.parseModel(fs.readFileSync(path.join(DIR, f), "utf8"));
    assert.deepEqual(errors, [], `${f} should parse clean:\n` + JSON.stringify(errors, null, 2));
  }
});
