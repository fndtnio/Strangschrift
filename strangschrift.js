/* =====================================================================
 * STRANGSCHRIFT v0.1 — language core (pure: parser + canonical chemistry)
 * No DOM, no canvas. Runs in the browser (window.Strangschrift) and in
 * Node (module.exports), so the app and the tests exercise one source.
 * A standalone project — it shares the house philosophy with Strombild and
 * Werdenfaltung (text-canonical source, runnable rungs, a regression net)
 * but no code.
 *
 * The level: SUB-CELL. A genome is, at bottom, a Strang — a written strand,
 * a chain of letters. This tool models that chain and the central-dogma
 * transforms on it. Unlike its siblings it is not a dynamical SIMULATION;
 * it is data + transformation + structure — closer to a typed-data language
 * than a clock. The book's tower runs sub-cell -> cell -> person, and this
 * is the base of it: sequences make the proteins that are Strombild's nodes
 * and the genes Werdenfaltung's cells express.
 *
 * Two REGISTERS, held apart on purpose (the whole design hangs on this):
 *   • COMPUTED — facts that are ground truth in every textbook and database
 *     (a base IS a purine, A IS adenine). The language KNOWS these; you don't
 *     re-declare chemistry. Exact, self-falsifying.
 *   • DECLARED — claims the language cannot derive (later: a fold, a pairing
 *     in a real structure). You state them; the tool VISUALISES the claim, it
 *     never fakes the derivation.
 *
 * Rung 1 is the smallest thing: the NUCLEOTIDE — the atom both DNA and RNA
 * are spelled from. Pairing, sequences, the strand, transcription, translation
 * are later rungs, each added only when a real model forces it.
 * ===================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Strangschrift = api;
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

/* ---------------------------------------------------------------------
 * The COMPUTED register: the five canonical bases and their chemistry.
 * Nothing here is the user's to declare — it is what the molecule IS.
 *   • class   — purine (A,G) or pyrimidine (C,T,U). Drives base-pairing later.
 *   • rings   — purines are a 6-ring FUSED to a 5-ring (2); pyrimidines a
 *               single 6-ring (1). The glyph encodes this real geometry.
 *   • polymers— which strand it can belong to. A,C,G in both; T is DNA-only,
 *               U is RNA-only. The DNA/RNA split is already here, in T vs U.
 * ------------------------------------------------------------------- */
const BASES = {
  A: { letter: "A", name: "adenine",  class: "purine",     rings: 2, polymers: ["DNA", "RNA"] },
  C: { letter: "C", name: "cytosine", class: "pyrimidine", rings: 1, polymers: ["DNA", "RNA"] },
  G: { letter: "G", name: "guanine",  class: "purine",     rings: 2, polymers: ["DNA", "RNA"] },
  T: { letter: "T", name: "thymine",  class: "pyrimidine", rings: 1, polymers: ["DNA"] },
  U: { letter: "U", name: "uracil",   class: "pyrimidine", rings: 1, polymers: ["RNA"] },
};

// Look a base up (case-insensitive — FASTA is case-insensitive). null if unknown.
function baseInfo(letter) {
  return BASES[String(letter).toUpperCase()] || null;
}

/* ---------------------------------------------------------------------
 * Pairing — also COMPUTED (Watson-Crick is ground truth). complement is a
 * per-base function; lifted over a strand (map) it gives the complementary
 * strand. A's partner depends on the polymer (T in DNA, U in RNA) — which is
 * exactly why a strand has to be typed before you can complement it. This is
 * within-polymer (DNA->DNA, RNA->RNA); transcription (DNA->RNA) is a later rung.
 * ------------------------------------------------------------------- */
const COMPLEMENT = {
  DNA: { A: "T", T: "A", G: "C", C: "G" },
  RNA: { A: "U", U: "A", G: "C", C: "G" },
};

// the set of base letters legal in a given polymer (derived from BASES)
function polymerAlphabet(polymer) {
  return new Set(Object.values(BASES).filter(b => b.polymers.includes(polymer)).map(b => b.letter));
}

// complement of a strand (string or array), within its own polymer. element-wise
// / parallel: position i maps to its partner. (Antiparallel direction is later.)
function complement(seq, polymer) {
  const tbl = COMPLEMENT[polymer];
  const arr = Array.isArray(seq) ? seq : String(seq).toUpperCase().split("");
  return arr.map(b => tbl[b]);
}

// hydrogen bonds holding a pair together: G-C has 3, A-T / A-U have 2. The
// visual draws this many rungs — why G-C-rich strands are harder to melt.
function pairBonds(a, b) {
  const s = new Set([String(a).toUpperCase(), String(b).toUpperCase()]);
  return (s.has("G") && s.has("C")) ? 3 : 2;
}

/* ---------------------------------------------------------------------
 * STRUCTURE (the DECLARED register). A fold the language cannot honestly
 * derive from sequence alone (prediction is hard and often wrong) — so you
 * STATE it, in dot-bracket notation, and the tool visualises the CLAIM. It
 * never fakes the derivation: a declared structure is a falsifiable hypothesis.
 * The one thing the language CAN check is honest, so it does: are the pairs you
 * asserted real base pairs? Canonical Watson-Crick + the G·U wobble in RNA;
 * A·T + G·C in DNA. A non-canonical asserted pair is drawn but flagged.
 * (`fold(strand)` — a COMPUTED prediction under some model — is the later,
 * separate sibling; a declared claim and a predicted one must not wear the same
 * badge.)
 * ------------------------------------------------------------------- */
const CANON_PAIRS = {
  RNA: new Set(["AU", "UA", "GC", "CG", "GU", "UG"]),   // Watson-Crick + G·U wobble
  DNA: new Set(["AT", "TA", "GC", "CG"]),
};
function canonicalPair(a, b, polymer) {
  const set = CANON_PAIRS[polymer];
  return set ? set.has(String(a).toUpperCase() + String(b).toUpperCase()) : false;
}

// dot-bracket -> { pairs:[[i,j]...] (0-indexed, i<j), length } | { error }. Nested
// only for now (`(` `)` and `.`); whitespace is ignored so the structure string
// can be written aligned under the sequence. Pseudoknot brackets are a later gap.
/* A protein's DECLARED secondary structure — the sibling of dot-bracket, for the
 * other polymer. One mark per residue: H (helix), E (strand/sheet), C (coil). Lenient
 * on purpose so a real DSSP string pastes straight in — DSSP's helix flavours (H,G,I)
 * all read "helix", its strand flavours (E,B) read "strand", and everything else
 * (C, T, S, -, .) is coil. Which residues are helix/sheet can't be honestly derived
 * from sequence (that's folding), so — like the fold — you STATE it and the tool draws
 * the claim. Returns { ss:[…"helix"|"strand"|"coil"], length } | { error }. */
const SS_HELIX  = new Set(["H", "G", "I"]);   // α-helix, 3₁₀, π
const SS_STRAND = new Set(["E", "B"]);        // β-strand, β-bridge
function parseSecondary(str) {
  const s = String(str).replace(/\s+/g, "");
  const ss = [];
  for (const ch0 of s) {
    const ch = ch0.toUpperCase();
    if (!/[A-Za-z.\-]/.test(ch)) return { error: `illegal secondary-structure mark '${ch0}' — use H (helix), E (strand), C/- (coil)` };
    ss.push(SS_HELIX.has(ch) ? "helix" : SS_STRAND.has(ch) ? "strand" : "coil");
  }
  return { ss, length: s.length };
}

function parseDotBracket(db) {
  const s = String(db).replace(/\s+/g, "");
  const pairs = [], stack = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(") stack.push(i);
    else if (c === ")") {
      if (!stack.length) return { error: `unbalanced ')' at position ${i + 1}` };
      pairs.push([stack.pop(), i]);
    } else if (c !== ".") {
      return { error: `illegal structure character '${c}' at position ${i + 1} — use '(' ')' or '.'` };
    }
  }
  if (stack.length) return { error: `unbalanced '(' — ${stack.length} left open (position ${stack[stack.length - 1] + 1})` };
  pairs.sort((a, b) => a[0] - b[0]);
  return { pairs, length: s.length };
}

/* ---------------------------------------------------------------------
 * Directionality. A strand runs 5'->3' and is WRITTEN 5'->3' (left to right).
 * A duplex is ANTIPARALLEL, so the element-wise `complement` — same left-to-
 * right order — is the partner written 3'->5' (its 5' end lands on the right).
 * `reverse_complement` flips it back to standard 5'->3': the SAME partner
 * molecule, read from its own 5' end. It is just reverse . complement.
 * We track which drawn end carries the 5' (`fivePrimeAt`: "left" | "right").
 * ------------------------------------------------------------------- */
function reverse(seq) {
  const arr = Array.isArray(seq) ? seq.slice() : String(seq).toUpperCase().split("");
  return arr.reverse();
}
function reverseComplement(seq, polymer) {
  return reverse(complement(seq, polymer));
}
// DNA -> RNA, the per-base alphabet change: T becomes U, nothing else. Agnostic
// to coding vs template — it transcribes whatever DNA it is handed; the biology
// of which strand makes the mRNA lives in what you COMPOSE, not in here.
function transcribe(seq) {
  const arr = Array.isArray(seq) ? seq : String(seq).toUpperCase().split("");
  return arr.map(b => (b === "T" ? "U" : b));
}
/* ---------------------------------------------------------------------
 * The genetic code — also COMPUTED (a fact, like base chemistry, not a knob),
 * so it lives here internally; the language never exposes the table unless some
 * model needs to VARY it (alternate codes are a later thing). 64 codons -> 20
 * amino acids + stop. Built in (U,C,A,G) x (U,C,A,G) x (U,C,A,G) order — the
 * standard encoding, so each entry is checkable against any codon chart.
 * ------------------------------------------------------------------- */
const CODON_ORDER = "UCAG";
const CODON_AAS   = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
const CODON_TABLE = (() => {
  const t = {}; let i = 0;
  for (const b1 of CODON_ORDER) for (const b2 of CODON_ORDER) for (const b3 of CODON_ORDER) t[b1 + b2 + b3] = CODON_AAS[i++];
  return t;                                   // value is an amino-acid letter, or "*" for stop
})();

// the 20 amino acids: single-letter code -> { three, name, class }. `class` is a
// common 4-way grouping by side-chain chemistry; it colours the tiles and is the
// first hint of what later makes a protein FOLD (it does not pair, so no duplex).
const AMINO = {
  A: { three: "Ala", name: "alanine",       class: "hydrophobic" },
  R: { three: "Arg", name: "arginine",      class: "basic" },
  N: { three: "Asn", name: "asparagine",    class: "polar" },
  D: { three: "Asp", name: "aspartate",     class: "acidic" },
  C: { three: "Cys", name: "cysteine",      class: "polar" },
  E: { three: "Glu", name: "glutamate",     class: "acidic" },
  Q: { three: "Gln", name: "glutamine",     class: "polar" },
  G: { three: "Gly", name: "glycine",       class: "hydrophobic" },
  H: { three: "His", name: "histidine",     class: "basic" },
  I: { three: "Ile", name: "isoleucine",    class: "hydrophobic" },
  L: { three: "Leu", name: "leucine",       class: "hydrophobic" },
  K: { three: "Lys", name: "lysine",        class: "basic" },
  M: { three: "Met", name: "methionine",    class: "hydrophobic" },
  F: { three: "Phe", name: "phenylalanine", class: "hydrophobic" },
  P: { three: "Pro", name: "proline",       class: "hydrophobic" },
  S: { three: "Ser", name: "serine",        class: "polar" },
  T: { three: "Thr", name: "threonine",     class: "polar" },
  W: { three: "Trp", name: "tryptophan",    class: "hydrophobic" },
  Y: { three: "Tyr", name: "tyrosine",      class: "polar" },
  V: { three: "Val", name: "valine",        class: "hydrophobic" },
};
function aminoAcid(letter) { return AMINO[String(letter).toUpperCase()] || null; }

// translate an mRNA into a peptide. The whole biological job on whatever it's
// handed: scan 5'->3' for the first START (AUG = Met), then read codon by codon
// until a STOP (codes no amino acid, ends the chain). 5' UTR before the start and
// everything past the stop are untranslated. 3->1 — this is where the per-base
// lift breaks. Returns { peptide, start, stop } (start/stop = indices, or -1/null).
function translate(rnaSeq) {
  const s = Array.isArray(rnaSeq) ? rnaSeq.join("") : String(rnaSeq).toUpperCase();
  const start = s.indexOf("AUG");
  const peptide = [];
  if (start < 0) return { peptide, start: -1, stop: null };
  for (let i = start; i + 3 <= s.length; i += 3) {
    const aa = CODON_TABLE[s.slice(i, i + 3)];
    if (aa === "*") return { peptide, start, stop: i };
    peptide.push(aa);
  }
  return { peptide, start, stop: null };       // ran off the end with no stop
}

/* ---------------------------------------------------------------------
 * RECOGNITION (rung 7). A transcription factor finds its gene by SHAPE: its
 * DNA-binding domain grips a short, often DEGENERATE sequence, and it docks at
 * EVERY place that sequence occurs — grep'ing the genome for a pattern.
 * Two things live here, in two registers:
 *   • the IUPAC ambiguity alphabet is COMPUTED — a fixed standard (R is A-or-G,
 *     W is A-or-T, N is anything). A binding consensus is degenerate because the
 *     protein tolerates variation, so the pattern needs more than four letters.
 *   • WHICH consensus a given factor grips is DECLARED (see `factor … recognizes`
 *     in the parser): a lock-and-key shape match isn't derivable from the protein
 *     sequence, so you STATE it. `locate` then computes the hits honestly.
 * Motifs are DNA (binding sites sit on the duplex); an RNA target is a later gap.
 * ------------------------------------------------------------------- */
const IUPAC = {                       // code -> the concrete bases it stands for
  A: "A", C: "C", G: "G", T: "T",
  R: "AG", Y: "CT", S: "GC", W: "AT", K: "GT", M: "AC",
  B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT",
};
// the set of bases an IUPAC code matches (null if it isn't a code)
function iupacBases(code) {
  const b = IUPAC[String(code).toUpperCase()];
  return b ? new Set(b.split("")) : null;
}
// does the pattern (array of IUPAC codes) match seq starting at pos? every code
// must contain the base under it; the pattern must fit within the strand.
function motifMatches(pattern, seq, pos) {
  if (pos < 0 || pos + pattern.length > seq.length) return false;
  for (let k = 0; k < pattern.length; k++) {
    if (!iupacBases(pattern[k]).has(String(seq[pos + k]).toUpperCase())) return false;
  }
  return true;
}
// every hit of the pattern in the strand, 5'->3', OVERLAPS included (real sites
// can overlap). Returns [{ start0, start1, end1, match }] — start0 0-based, the
// 1-based span [start1..end1] for humans, and the concrete bases hit.
function locateMotif(pattern, seq) {
  const hits = [];
  for (let i = 0; i + pattern.length <= seq.length; i++) {
    if (motifMatches(pattern, seq, i))
      hits.push({ start0: i, start1: i + 1, end1: i + pattern.length, match: seq.slice(i, i + pattern.length).join("") });
  }
  return hits;
}

/* ---------------------------------------------------------------------
 * GENE ANATOMY (rungs 8–9). A gene is a mosaic of parts, and a base's part
 * decides its fate through the pipeline. The kinds, and what happens to each:
 *   • promoter — the upstream regulatory stretch where factors dock (rung 7).
 *                NOT transcribed: it's before the transcription start.
 *   • utr      — untranslated region (5′ before the start codon, 3′ after the
 *                stop). Transcribed and KEPT, but not translated (translate's
 *                AUG..stop scan skips it for free).
 *   • exon     — a kept, (coding) stretch of the transcript.
 *   • intron   — transcribed but SPLICED OUT.
 * A base is exactly ONE kind (a single partition — the no-overlap check enforces
 * it); an un-annotated base defaults to exon (kept). This is DECLARED — real
 * boundaries aren't honestly derivable from sequence — so you STATE it and the
 * tool draws your claim.
 * ------------------------------------------------------------------- */
const REGION_KINDS = new Set(["promoter", "utr", "exon", "intron"]);
// rung 12: an anatomy on a PROTEIN uses a different vocabulary. A precursor peptide
// is a run of parts: a `signal` peptide (an N-terminal targeting tag, cut off), one
// or more mature `chain`s (kept), and `propeptide`s (connecting pieces cut out — e.g.
// insulin's C-peptide). Same one-partition rule; a segment may carry a label.
const PROTEIN_KINDS = new Set(["signal", "chain", "propeptide"]);
// kinds that are NOT in the mature message: introns are spliced out; a promoter is
// upstream of the transcription start, so it was never in the transcript to begin
// with. splice() (the producer of the mature message) yields neither.
const SPLICED_OUT = new Set(["intron", "promoter"]);

/* SPLICING (rung 8). `spliceSeq` keeps everything that isn't spliced out — declared
 * exons/utrs AND any un-annotated bases — in order (constitutive splicing).
 * Alternative splicing (choosing which exons to keep) is a CHOICE, so it belongs in
 * what you compose, not a hidden flag — a later gap. */
function spliceSeq(seq, regions) {
  const arr = Array.isArray(seq) ? seq.slice() : String(seq).toUpperCase().split("");
  const cut = regions.filter(r => SPLICED_OUT.has(r.kind)).sort((a, b) => a.start0 - b.start0);
  const out = [];
  let i = 0;
  for (const r of cut) {
    for (; i < r.start0; i++) out.push(arr[i]);    // keep up to the cut region
    i = Math.max(i, r.end0 + 1);                    // skip it
  }
  for (; i < arr.length; i++) out.push(arr[i]);     // keep the tail past the last cut
  return out;
}

// which region a position (0-based) falls in — a located site's ADDRESS (rung 9).
// An un-annotated base defaults to exon (kept), matching splice.
function regionAt(anatomy, pos0) {
  for (const r of anatomy.regions) if (pos0 >= r.start0 && pos0 <= r.end0) return r.kind;
  return "exon";
}

/* ---------------------------------------------------------------------
 * PROTEIN MATURATION (rung 12). The raw peptide off the ribosome is often a
 * precursor: the working protein is cut out of it. `mature` keeps the declared
 * `chain` segments and discards the rest (the signal peptide, any propeptide, and
 * untrimmed linker residues between them). It's the SAME move as splicing —
 * declared boundaries, computed cut — with one difference that matters: the kept
 * pieces are SEPARATE chains, not joined. Insulin is the classic case: preproinsulin
 * → signal peptide (off) + B chain (kept) + C-peptide (out) + A chain (kept); the B
 * and A chains are two molecules, held together by disulfide bonds (a declared
 * structure — a later rung). The cut sites are declared (real convertase specificity
 * isn't derivable), though the flanking dibasic residues are a visible signal.
 * Returns { chains:[{label,seq,start1,end1}], removed:[{kind,label,seq,…}] }.
 * ------------------------------------------------------------------- */
function matureProduct(strand) {
  const regions = strand.anatomy.regions.slice().sort((a, b) => a.start0 - b.start0);
  const chains = [], removed = [];
  let ci = 0;
  for (const r of regions) {
    const seq = strand.seq.slice(r.start0, r.end0 + 1);
    if (r.kind === "chain") chains.push({ label: r.label || `chain ${++ci}`, seq, start1: r.start1, end1: r.end1 });
    else removed.push({ kind: r.kind, label: r.label || r.kind, seq, start1: r.start1, end1: r.end1 });
  }
  return { chains, removed };
}

/* CHROMATIN (rung 11). Access control is physical: DNA wound tight is unreadable,
 * so a factor can't dock there even though its sequence is right under the door.
 * This is DECLARED — a run-time-history state the sequence can't predict (the same
 * genome is open in one cell, shut in another; developmental history decides). The
 * language draws your claim: `locate` still finds the pattern inside a closed region,
 * but flags the hit unreachable, and any wiring edge through it is BLOCKED. */
function isClosed(chromatin, pos0) {
  return !!chromatin && chromatin.closed.some(c => pos0 >= c.start0 && pos0 <= c.end0);
}

/* ---------------------------------------------------------------------
 * THE REGULATORY WIRING GRAPH (rung 10). The climb's payoff: from DECLARED
 * recognitions and DECLARED gene anatomies plus the COMPUTED grep, draw the
 * network — with NO simulation. Nodes are genes; an edge A -> B means gene A's
 * product (a factor) binds a motif in gene B's PROMOTER — "A regulates B".
 *   • a factor's source gene comes from `factor X recognizes M from A` (the
 *     `from` clause) — that's the produces edge A -> X, DECLARED.
 *   • where X binds is COMPUTED (grep M across each gene, keep promoter hits).
 * The SELF-LOOP falls out for free: a factor whose site sits in its OWN gene's
 * promoter (from === to) is autoregulation — the latch (nucleus.md's harbor that
 * fills itself). A factor with no `from` is an external input (from = null).
 * This is the co-constitution as a static call graph; the DYNAMICS (does it
 * actually latch, at what threshold) stay in Strombild/Werdenfaltung.
 * `genes`: [{ name, seq[], anatomy }]; `factors`: [{ name, motif, pattern, from }].
 * ------------------------------------------------------------------- */
function wireCircuit(genes, factors) {
  const inList = new Set(genes.map(g => g.name));
  const edges = [];
  for (const f of factors) {
    for (const g of genes) {
      if (!g.anatomy) continue;
      const promoters = g.anatomy.regions.filter(r => r.kind === "promoter");
      if (!promoters.length) continue;
      const promoterHits = locateMotif(f.pattern, g.seq)
        .filter(h => promoters.some(p => h.start0 >= p.start0 && h.start0 <= p.end0));
      if (!promoterHits.length) continue;             // one edge per (factor, target gene)
      // chromatin (rung 11): the factor can dock only at an OPEN promoter hit. If every
      // hit is inside a closed region, the edge is BLOCKED — the door is shut.
      const open = promoterHits.find(h => !isClosed(g.chromatin, h.start0));
      const hit = open || promoterHits[0];
      edges.push({
        from: (f.from && inList.has(f.from)) ? f.from : null,   // null = external input
        to: g.name, factor: f.name, motif: f.motif, at: hit.start1,
        self: f.from === g.name,                      // binds its own promoter → the latch
        blocked: !open,                               // chromatin shut every hit
      });
    }
  }
  return { nodes: genes.map(g => g.name), edges };
}

const flipEnd = o => (o === "left" ? "right" : "left");

// the unary strand->strand functions the parser recognises. `flips` says whether
// the op swaps which end is 5' (reverse and complement do; reverse_complement does
// not — two flips cancel; transcribe/translate are forward, so they don't).
// `in`: the polymer(s) accepted (null = any; array = one of). `out`: what it yields
// ("same" preserves the source's polymer). complement/duplex only make sense for
// nucleic acids; translate is the one that crosses into protein. `carriesAnatomy`
// says the op is position-preserving, so a declared gene anatomy flows through it
// (transcribe: DNA gene -> pre-mRNA, same coordinates) to be spliced downstream.
// (`splice` itself isn't here — it needs the anatomy, not just the sequence, so
// evalExpr handles it specially.)
const NUCLEIC = ["DNA", "RNA"];
const STRAND_FNS = {
  complement:         { apply: (s, p) => complement(s, p),        flips: true,  in: NUCLEIC, out: "same" },
  reverse:            { apply: (s)    => reverse(s),              flips: true,  in: null,    out: "same" },
  reverse_complement: { apply: (s, p) => reverseComplement(s, p), flips: false, in: NUCLEIC, out: "same" },
  transcribe:         { apply: (s)    => transcribe(s),           flips: false, in: "DNA",   out: "RNA", carriesAnatomy: true },
  translate:          { apply: (s)    => translate(s).peptide,    flips: false, in: "RNA",   out: "PROTEIN" },
};

/* ---------------------------------------------------------------------
 * PARSER — source text -> { model, errors, warnings }
 * Grammar (one statement, one line):
 *   nucleotide <letter>        # rung 1: name a canonical base
 *   amino <letter>             # name one of the 20 amino acids (the protein alphabet's atom)
 *   dna <name> = <seq>         # rung 2: a typed strand, spelled A C G T
 *   rna <name> = <seq>         #         a typed strand, spelled A C G U
 *   protein <name> = <seq>     # rung 5: a peptide, spelled in 20 amino-acid codes
 *   dna|rna|protein <name> = <fn>(<strand>)   # a function over a strand; calls
 *                                             # nest: transcribe(complement(t))
 *       complement | reverse | reverse_complement  (nucleic, within-polymer)
 *       transcribe                                 (DNA -> RNA, T->U)
 *       translate                                  (RNA -> protein, AUG..stop)
 *       splice                                     (remove declared introns; needs an anatomy)
 *   motif <name> = <IUPAC pattern>          # rung 7: a short DNA binding consensus
 *   factor <name> recognizes <motif> [from <gene>]    # DECLARED: a TF grips a motif
 *                                             #   (from <gene> = the gene that makes it)
 *   sites <name> = locate(<motif|factor>, <strand>)   # COMPUTED: grep the strand
 *   circuit <name> = wire(<gene>, <gene>, …) # rung 10: the regulatory wiring graph
 *   anatomy <strand> : promoter(a..b), utr(c..d), exon(e..f), intron(g..h), …
 *                                             # rung 8/9: DECLARED gene anatomy
 *   chromatin <strand> : closed(a..b), …    # rung 11: DECLARED inaccessible regions
 *   anatomy <protein> : signal(a..b), chain(c..d, label), propeptide(e..f), …
 *                                             # rung 12: a precursor peptide's segments
 *   product <name> = mature(<protein>)      # rung 12: cut to the mature chain(s)
 *   group <name> : <SMILES>                 # rung 15: the atom level — COMPUTED
 *                                           #   atoms, bonds, charges, formula, layout
 *   # ...                      # comment to end of line
 * Strands are evaluated at parse time (the COMPUTED register is pure), so the
 * model carries each strand's resolved sequence and the renderer stays dumb.
 * ------------------------------------------------------------------- */
/* ---------------------------------------------------------------------
 * RUNG 15 — THE ATOM LEVEL. `group <name> : <SMILES>`
 *
 * The level below the nucleotide. Strangschrift has always COUNTED atoms —
 * `strangschrift-sperrwerk.js` sums C10H14N5O6P per dAMP and the P in that
 * string is the backbone phosphate — and has never been able to show one. A
 * formula is a string of element symbols; it says how many and not which is
 * joined to which.
 *
 * WHY SMILES AND NOT A NOTATION OF OUR OWN. It is the standard line notation
 * for a molecule, it is text, and it resolves: `[O-]P(=O)([O-])[O-]` pastes
 * into PubChem and comes back as phosphate. The same rule as Nordstern's
 * `mondo:` — identifiers are borrowed, never minted, because a parallel
 * namespace buys nothing but a mapping burden.
 *
 * WHICH REGISTER. All of it is COMPUTED, and that is a claim worth defending.
 * Elements, bonds and formal charges are read out of the notation the way the
 * codon table is read out of a sequence. The formula and the net charge are
 * arithmetic over those. The 2-D positions are computed too — and a skeletal
 * diagram is **not a structure prediction**: its angles are a drawing
 * convention, not a claim about where the atoms are. That is the line between
 * this and a fold, which stays DECLARED because predicting one is AlphaFold's
 * job. The card says so in as many words.
 *
 * WHAT IT REFUSES, loudly, rather than guessing:
 *   • rings (`C1CC...`) and aromatic lower-case — the layout here is a tree
 *   • an atom whose bonds do not close its valence. No implicit hydrogens are
 *     invented: write them, or the group is refused naming the atom. This is
 *     the sibling of Schaltwerk's "a phosphate from nothing is an error".
 * ------------------------------------------------------------------- */

// Jmol/CPK, the convention every molecular viewer uses, nudged just enough to
// sit on paper. Recognisability is the whole point of drawing atoms at all:
// red oxygen and orange phosphorus mean the same thing here as in PyMOL.
const CPK = {
  H: "#f2ece0", C: "#3b3b3b", N: "#2b50dd", O: "#e03127", P: "#f08000",
  S: "#d9c200", F: "#49c24d", Cl: "#36b336", Br: "#9c4a1a", I: "#7a3fa0", B: "#d9a0a0",
};
// Light fills need ink lettering; dark fills need paper lettering.
const CPK_LIGHT = new Set(["H", "S", "B"]);

// Bonding capacity, by element, before charge. Several entries are lists
// because the element genuinely has more than one (phosphorus 3 and 5).
const VALENCE = { H: [1], B: [3], C: [4], N: [3], O: [2], P: [3, 5], S: [2, 4, 6],
                  F: [1], Cl: [1], Br: [1], I: [1] };
const ORGANIC = ["Cl", "Br", "B", "C", "N", "O", "P", "S", "F", "I"];   // two letters first

// What a charge does to that capacity. For the electronegative elements and
// for N/P a charge shifts it by exactly the charge (O⁻ bonds once, N⁺ four
// times); carbon is the exception, where either sign costs a bond (a carbanion
// and a carbocation both bond three times). Anything outside this table is
// refused rather than guessed at.
function allowedValences(el, charge) {
  const base = VALENCE[el];
  if (!base) return null;
  if (el === "C") return base.map(v => v - Math.abs(charge));
  return base.map(v => v + charge).filter(v => v >= 0);
}

/* Parse the SMILES subset. Returns { atoms, bonds } or throws with a message
 * aimed at whoever typed the line.
 *   atoms: [{ el, charge, h, i }]      h = hydrogens written INSIDE brackets
 *   bonds: [{ a, b, order }]           order 1 | 2 | 3
 */
function parseSmiles(text) {
  const src = String(text).trim();
  if (!src) throw new Error("empty SMILES");
  const atoms = [], bonds = [];
  const stack = [];
  let prev = null, pendingOrder = 0, i = 0;
  const bondTo = (a, b, order) => bonds.push({ a, b, order: order || 1 });

  while (i < src.length) {
    const c = src[i];
    if (c === "(") { if (prev === null) throw new Error("a branch '(' before any atom"); stack.push(prev); i++; continue; }
    if (c === ")") { if (!stack.length) throw new Error("a ')' with no matching '('"); prev = stack.pop(); i++; continue; }
    if (c === "-" || c === "=" || c === "#") { pendingOrder = c === "-" ? 1 : c === "=" ? 2 : 3; i++; continue; }
    if (/[0-9]/.test(c)) throw new Error(`ring closure '${c}' — rings are not supported yet, and that is the next rung here, not a typo`);
    if (/[a-z]/.test(c) && !/^(Cl|Br)/.test(src.slice(i))) throw new Error(`lower-case '${c}' is aromatic notation — write a ring explicitly, or wait for the ring rung`);

    let el = null, charge = 0, h = 0;
    if (c === "[") {
      const close = src.indexOf("]", i);
      if (close < 0) throw new Error("a '[' with no matching ']'");
      const body = src.slice(i + 1, close);
      const m = body.match(/^([A-Z][a-z]?)(?:H(\d*))?((?:\+|-)\d*|(?:\+)+|(?:-)+)?$/);
      if (!m) throw new Error(`can't read the bracket atom '[${body}]' — expected something like [O-], [NH4+], [CH3]`);
      el = m[1];
      h = m[2] === undefined ? 0 : (m[2] === "" ? 1 : parseInt(m[2], 10));
      const q = m[3] || "";
      if (q) charge = /^\++$/.test(q) ? q.length : /^-+$/.test(q) ? -q.length
                    : parseInt(q[0] + (q.slice(1) || "1"), 10);
      i = close + 1;
    } else {
      const two = ORGANIC.find(e => src.slice(i, i + e.length) === e);
      if (!two) throw new Error(`unexpected '${c}' — elements outside the organic subset need brackets, e.g. [Na+]`);
      el = two; i += two.length;
    }
    if (!VALENCE[el]) throw new Error(`no valence known for '${el}' — this rung carries ${Object.keys(VALENCE).join(", ")} and refuses the rest rather than guessing`);
    const idx = atoms.length;
    atoms.push({ el, charge, h, i: idx });
    if (prev !== null) bondTo(prev, idx, pendingOrder);
    pendingOrder = 0;
    prev = idx;
  }
  if (stack.length) throw new Error(`${stack.length} unclosed '(' — every branch needs its ')'`);
  if (!atoms.length) throw new Error("no atoms in that SMILES");
  return { atoms, bonds };
}

// Bond orders around each atom, hydrogens written in brackets included.
function valenceUsed(atoms, bonds) {
  const used = atoms.map(a => a.h);
  for (const b of bonds) { used[b.a] += b.order; used[b.b] += b.order; }
  return used;
}

/* The self-falsifying part: every atom's bonds must close its valence. No
 * implicit hydrogens are invented — an unsatisfied atom is an error that names
 * itself, because a silently-added H is exactly the plausible guess this family
 * refuses everywhere else. */
function valenceErrors(atoms, bonds) {
  const used = valenceUsed(atoms, bonds), out = [];
  atoms.forEach((a, k) => {
    const want = allowedValences(a.el, a.charge);
    if (!want || !want.length) { out.push(`${a.el}${chargeText(a.charge)} (atom ${k + 1}) has no valence this rung knows`); return; }
    if (!want.includes(used[k]))
      out.push(`${a.el}${chargeText(a.charge)} (atom ${k + 1}) has ${used[k]} bond${used[k] === 1 ? "" : "s"}, and ${a.el}${chargeText(a.charge)} makes ${want.join(" or ")}` +
               (used[k] < Math.min(...want) ? ` — write the missing hydrogen(s), e.g. [${a.el}H${Math.min(...want) - used[k] > 1 ? Math.min(...want) - used[k] : ""}${chargeText(a.charge)}]` : ""));
  });
  return out;
}
const chargeText = q => q === 0 ? "" : q > 0 ? (q === 1 ? "+" : `${q}+`) : (q === -1 ? "−" : `${-q}−`);

// C, H, then alphabetical — Hill order whenever there is carbon, and the same
// ordering `formulaString` in the Sperrwerk export uses, so the two agree.
function groupFormula(atoms) {
  const n = {};
  for (const a of atoms) { n[a.el] = (n[a.el] || 0) + 1; if (a.h) n.H = (n.H || 0) + a.h; }
  const keys = Object.keys(n).sort((x, y) => x === "C" ? -1 : y === "C" ? 1 : x === "H" ? -1 : y === "H" ? 1 : x.localeCompare(y));
  return keys.map(k => k + (n[k] > 1 ? n[k] : "")).join("");
}
const netCharge = atoms => atoms.reduce((s, a) => s + a.charge, 0);

/* 2-D positions, computed: root at the origin, neighbours fanned around it,
 * children fanned away from their parent. Deterministic, unit bond length, and
 * a DIAGRAM — the angles are notation, not geometry. Phosphate comes out as
 * the four-oxygen cross every biochemistry textbook draws, and the real
 * molecule is a tetrahedron; the card says that out loud. */
function layoutGroup(atoms, bonds) {
  const adj = atoms.map(() => []);
  for (const b of bonds) { adj[b.a].push(b.b); adj[b.b].push(b.a); }
  let root = 0;
  atoms.forEach((_, k) => { if (adj[k].length > adj[root].length) root = k; });
  const pos = atoms.map(() => null);
  pos[root] = { x: 0, y: 0 };
  const queue = [{ at: root, from: null, facing: -Math.PI / 2 }];
  while (queue.length) {
    const { at, from, facing } = queue.shift();
    const kids = adj[at].filter(k => k !== from);
    if (!kids.length) continue;
    // a root with n neighbours spreads over the full circle; deeper atoms fan
    // forward only, so the drawing opens outward instead of folding back
    const span = from === null ? (Math.PI * 2) * (kids.length - 1) / kids.length : Math.PI * 2 / 3;
    const start = facing - span / 2;
    kids.forEach((k, j) => {
      const a = kids.length === 1 ? facing : start + span * j / (kids.length - 1);
      pos[k] = { x: pos[at].x + Math.cos(a), y: pos[at].y + Math.sin(a) };
      queue.push({ at: k, from: at, facing: a });
    });
  }
  return pos;
}

function parseModel(src) {
  const model = { groups: [], nucleotides: [], aminos: [], strands: [], structures: [], cleavages: [], motifs: [], factors: [], sites: [], anatomies: [], circuits: [], chromatin: [], products: [], residues: [], variants: [], presence: [] };   // strands: [{ name, polymer, seq[], source, line }]
  const errors = [], warnings = [];
  const err = (line, msg) => errors.push({ line, msg });
  const warn = (line, msg) => warnings.push({ line, msg });
  const byName = new Map();
  const motifByName = new Map(), factorByName = new Map(), sitesByName = new Map();

  // Evaluate a strand expression: a bare strand name, or a (possibly NESTED)
  // function call <fn>(<expr>) — e.g. transcribe(complement(template)). Returns
  // { seq, polymer, fivePrimeAt, desc, op, from } or null after reporting an
  // error. `op`/`from` describe the OUTERMOST call for source tracking (null for
  // a bare reference); `desc` is the whole expression, for messages.
  const evalExpr = (expr, ln) => {
    const call = expr.match(/^([A-Za-z_]\w*)\s*\((.*)\)$/);
    if (call) {
      const fnName = call[1];
      // splice is special: it consumes the strand's DECLARED anatomy (not just its
      // sequence), so it can't be a plain per-seq STRAND_FN — handle it here.
      if (fnName === "splice") {
        const arg = evalExpr(call[2].trim(), ln);
        if (!arg) return null;
        if (!NUCLEIC.includes(arg.polymer)) { err(ln, `splice expects a nucleic (dna/rna) strand, but '${arg.desc}' is ${arg.polymer}`); return null; }
        if (!arg.anatomy) { err(ln, `splice(${arg.desc}) needs an anatomy — declare where the introns are first, e.g. \`anatomy ${arg.from || arg.desc} : exon(1..6), intron(7..17), exon(18..29)\``); return null; }
        if (!arg.anatomy.regions.some(r => SPLICED_OUT.has(r.kind))) warn(ln, `splice(${arg.desc}): the anatomy declares no introns (or promoter) — nothing is removed`);
        return {
          seq: spliceSeq(arg.seq, arg.anatomy.regions),
          polymer: arg.polymer, fivePrimeAt: arg.fivePrimeAt,
          desc: `splice(${arg.desc})`, op: "splice", from: arg.desc, anatomy: null,
        };
      }
      const fn = STRAND_FNS[fnName];
      if (!fn) { err(ln, `unknown function '${fnName}' — have: ${Object.keys(STRAND_FNS).join(", ")}, splice`); return null; }
      const arg = evalExpr(call[2].trim(), ln);
      if (!arg) return null;                               // inner error already reported
      const okIn = !fn.in || (Array.isArray(fn.in) ? fn.in.includes(arg.polymer) : fn.in === arg.polymer);
      if (!okIn) {
        const want = Array.isArray(fn.in) ? fn.in.join(" or ") : fn.in;
        err(ln, `${fnName} expects a ${want} strand, but '${arg.desc}' is ${arg.polymer}`); return null;
      }
      if (fnName === "translate") {
        const det = translate(arg.seq);
        if (det.start < 0) warn(ln, `translate(${arg.desc}) found no start codon (AUG) — empty peptide`);
        else if (det.stop === null) warn(ln, `translate(${arg.desc}) ran off the end with no stop codon`);
      }
      return {
        seq: fn.apply(arg.seq, arg.polymer),
        polymer: fn.out === "same" ? arg.polymer : fn.out,
        fivePrimeAt: fn.flips ? flipEnd(arg.fivePrimeAt) : arg.fivePrimeAt,
        desc: `${fnName}(${arg.desc})`, op: fnName, from: arg.desc,
        anatomy: fn.carriesAnatomy ? arg.anatomy : null,   // position-preserving ops carry it through
      };
    }
    if (/^[A-Za-z_]\w*$/.test(expr)) {
      const src = byName.get(expr);
      if (!src) { err(ln, `no strand named '${expr}' yet`); return null; }
      return { seq: src.seq, polymer: src.polymer, fivePrimeAt: src.fivePrimeAt, desc: expr, op: null, from: null, anatomy: src.anatomy || null };
    }
    err(ln, `can't parse '${expr}' — expected a strand name or <fn>(...)`);
    return null;
  };

  const lines = String(src).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const ln = i + 1;
    let raw = lines[i];
    const hash = raw.indexOf("#");
    if (hash >= 0) raw = raw.slice(0, hash);
    const line = raw.trim();
    if (!line) continue;

    const kw = line.split(/\s+/)[0];

    if (kw === "nucleotide") {
      const tok = line.split(/\s+/);
      if (tok.length < 2) { err(ln, "nucleotide needs a base letter, e.g. `nucleotide A`"); continue; }
      if (tok.length > 2) { err(ln, `nucleotide takes a single base letter, got '${tok.slice(1).join(" ")}'`); continue; }
      const info = baseInfo(tok[1]);
      if (!info) { err(ln, `unknown base '${tok[1]}' — canonical bases are A, C, G, T (DNA) and U (RNA)`); continue; }
      model.nucleotides.push({ letter: info.letter, info, line: ln });
      continue;
    }

    if (kw === "group") {
      // rung 15: the atom level. `group phosphate : [O-]P(=O)([O-])[O-]`
      // Everything after the colon is standard SMILES, so the line is a
      // borrowed identifier as much as a declaration — it resolves in PubChem.
      const colon = line.indexOf(":");
      if (colon < 0) { err(ln, "group needs '<name> : <SMILES>', e.g. `group phosphate : [O-]P(=O)([O-])[O-]`"); continue; }
      const name = line.slice(kw.length, colon).trim();
      const smiles = line.slice(colon + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `group needs a single name before ':', got '${name || "(nothing)"}'`); continue; }
      if (!smiles) { err(ln, `group '${name}' has no SMILES after the ':'`); continue; }
      if (model.groups.some(g => g.name === name)) warn(ln, `'${name}' redefined`);
      let parsed;
      try { parsed = parseSmiles(smiles); }
      catch (e) { err(ln, `group '${name}': ${e.message}`); continue; }
      const bad = valenceErrors(parsed.atoms, parsed.bonds);
      if (bad.length) { bad.forEach(b => err(ln, `group '${name}': ${b}`)); continue; }
      model.groups.push({
        name, smiles, atoms: parsed.atoms, bonds: parsed.bonds,
        pos: layoutGroup(parsed.atoms, parsed.bonds),
        formula: groupFormula(parsed.atoms), charge: netCharge(parsed.atoms), line: ln,
      });
      continue;
    }

    if (kw === "amino") {
      // the protein alphabet's atom, the sibling of `nucleotide`: name one of the 20
      // amino acids by its one-letter code and the language fills in the rest it KNOWS
      // (three-letter code, name, side-chain class). The card view draws the shared
      // backbone (identical on every card) with the R-group coloured by class — the
      // fact that only the side chain varies, made visible.
      const tok = line.split(/\s+/);
      if (tok.length < 2) { err(ln, "amino needs an amino-acid letter, e.g. `amino M`"); continue; }
      if (tok.length > 2) { err(ln, `amino takes a single letter, got '${tok.slice(1).join(" ")}'`); continue; }
      const info = aminoAcid(tok[1]);
      if (!info) { err(ln, `unknown amino acid '${tok[1]}' — use a one-letter code (the 20: ${Object.keys(AMINO).join(" ")})`); continue; }
      model.aminos.push({ letter: tok[1].toUpperCase(), info, line: ln });
      continue;
    }

    if (kw === "dna" || kw === "rna" || kw === "protein") {
      const polymer = kw === "protein" ? "PROTEIN" : kw.toUpperCase();
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `${kw} needs '<name> = <sequence>' (or = <fn>(<strand>))`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `${kw} needs a single name before '=' , got '${name || "(nothing)"}'`); continue; }
      if (byName.has(name)) warn(ln, `'${name}' redefined`);
      if (!rhs) { err(ln, `${kw} '${name}' has no right-hand side`); continue; }

      // a function over a strand, possibly nested: <fn>(<fn>(...(<strand>)...))
      if (/^[A-Za-z_]\w*\s*\(.*\)$/.test(rhs)) {
        const res = evalExpr(rhs, ln);
        if (!res) continue;                                  // evalExpr already reported why
        if (res.polymer !== polymer) { err(ln, `'${name}' is declared ${polymer}, but ${res.desc} yields ${res.polymer}`); continue; }
        const strand = {
          name, polymer: res.polymer, seq: res.seq, fivePrimeAt: res.fivePrimeAt,
          source: { op: res.op, from: res.from }, line: ln,
        };
        if (res.anatomy) strand.anatomy = res.anatomy;   // a gene anatomy that flowed through transcribe
        model.strands.push(strand); byName.set(name, strand);
        continue;
      }
      // otherwise a literal sequence — FASTA-native, whitespace ignored, typed by polymer
      if (!/^[A-Za-z\s]+$/.test(rhs)) {
        err(ln, `${kw} '${name}': right side must be a sequence (e.g. ATGC) or complement(<strand>)`);
        continue;
      }
      const letters = rhs.replace(/\s+/g, "").toUpperCase().split("");
      const alpha = polymer === "PROTEIN" ? new Set(Object.keys(AMINO)) : polymerAlphabet(polymer);
      const badIdx = letters.findIndex(ch => !alpha.has(ch));
      if (badIdx >= 0) {
        const ch = letters[badIdx];
        if (polymer === "PROTEIN") {
          err(ln, `'${ch}' is not a standard amino-acid code (at position ${badIdx + 1})`);
        } else {
          const info = baseInfo(ch);
          const hint = info ? ` — '${ch}' is ${info.polymers.join("/")}-only` : " — not a base";
          err(ln, `'${ch}' is not a ${polymer} base${hint} (at position ${badIdx + 1})`);
        }
        continue;
      }
      const strand = { name, polymer, seq: letters, fivePrimeAt: "left", source: null, line: ln };
      model.strands.push(strand); byName.set(name, strand);
      continue;
    }

    if (kw === "structure") {
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `structure needs '<name> = pair(<strand>, "<dot-bracket>")'`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `structure needs a single name before '=', got '${name || "(nothing)"}'`); continue; }
      if (byName.has(name)) warn(ln, `'${name}' redefined`);

      // declared: pair(<nucleic>, "<dot-bracket>")  |  shape(<protein>, "<H/E/C string>")
      const m = rhs.match(/^([A-Za-z_]\w*)\(\s*([A-Za-z_]\w*)\s*,\s*"([^"]*)"\s*\)$/);
      if (!m) {
        if (/^fold\s*\(/.test(rhs)) { err(ln, `fold(...) — a COMPUTED structure prediction — isn't built yet; for a known nucleic fold state it with pair(<strand>, "<dot-bracket>")`); continue; }
        err(ln, `structure '${name}': expected pair(<strand>, "<dot-bracket>")  or  shape(<protein>, "<H/E/C string>")`); continue;
      }
      const [, verb, strandName, spec] = m;
      const strand = byName.get(strandName);
      if (!strand) { err(ln, `${verb}(${strandName}, …) — no strand named '${strandName}' yet`); continue; }

      if (verb === "pair") {                        // nucleic secondary structure (base pairs)
        if (strand.polymer === "PROTEIN") { err(ln, `pair expects a nucleic (dna/rna) strand, but '${strandName}' is PROTEIN — a protein fold uses shape(<protein>, "<H/E/C string>")`); continue; }
        const parsed = parseDotBracket(spec);
        if (parsed.error) { err(ln, `structure '${name}': ${parsed.error}`); continue; }
        if (parsed.length !== strand.seq.length) {
          err(ln, `structure '${name}': the structure is ${parsed.length} long but strand '${strandName}' is ${strand.seq.length} — one mark per base`); continue;
        }
        for (const [a, b] of parsed.pairs) {        // the honest check: are the asserted pairs real base pairs?
          if (!canonicalPair(strand.seq[a], strand.seq[b], strand.polymer))
            warn(ln, `structure '${name}': ${strand.seq[a]}${a + 1}·${strand.seq[b]}${b + 1} is not a canonical ${strand.polymer} pair (drawn anyway — it's your declared claim)`);
        }
        model.structures.push({
          name, strand: strandName, polymer: strand.polymer, kind: "pairs", seq: strand.seq.slice(),
          pairs: parsed.pairs, dotbracket: spec.replace(/\s+/g, ""), register: "declared", line: ln,
        });
        continue;
      }

      if (verb === "shape") {                       // protein secondary structure (helix/sheet/coil)
        if (strand.polymer !== "PROTEIN") { err(ln, `shape expects a protein strand, but '${strandName}' is ${strand.polymer} — a nucleic fold uses pair(<strand>, "<dot-bracket>")`); continue; }
        const parsed = parseSecondary(spec);
        if (parsed.error) { err(ln, `structure '${name}': ${parsed.error}`); continue; }
        if (parsed.length !== strand.seq.length) {
          err(ln, `structure '${name}': the secondary structure is ${parsed.length} long but protein '${strandName}' is ${strand.seq.length} — one mark per residue`); continue;
        }
        model.structures.push({
          name, strand: strandName, polymer: "PROTEIN", kind: "secondary", seq: strand.seq.slice(),
          ss: parsed.ss, sstring: spec.replace(/\s+/g, "").toUpperCase(), register: "declared", line: ln,
        });
        continue;
      }

      err(ln, `unknown structure function '${verb}' — use pair(<strand>, "<dot-bracket>") for a nucleic fold or shape(<protein>, "<H/E/C string>") for a protein`);
      continue;
    }

    if (kw === "cleave") {
      // DECLARED again: where a ribozyme cuts its own backbone. The language can't
      // predict a cleavage site from sequence, so you STATE it. `after n` = the
      // scissile bond is 3′ of base n (between base n and base n+1), 1-based.
      const m = line.match(/^cleave\s+([A-Za-z_]\w*)\s+after\s+(\d+)$/);
      if (!m) { err(ln, `cleave needs 'cleave <strand> after <n>' — n is 1-based; the bond after base n breaks`); continue; }
      const strandName = m[1], n = parseInt(m[2], 10);
      const strand = byName.get(strandName);
      if (!strand) { err(ln, `cleave ${strandName} — no strand named '${strandName}' yet`); continue; }
      if (strand.polymer === "PROTEIN") { err(ln, `cleave expects a nucleic (dna/rna) strand, but '${strandName}' is PROTEIN`); continue; }
      if (n < 1 || n >= strand.seq.length) { err(ln, `cleave ${strandName} after ${n}: position must be 1…${strand.seq.length - 1} (the bond after base n)`); continue; }
      model.cleavages.push({ strand: strandName, after: n, after0: n - 1, line: ln });
      continue;
    }

    if (kw === "motif") {
      // a short DNA consensus in IUPAC codes — the shape a factor grips. The
      // IUPAC alphabet is COMPUTED (a fixed standard); the motif itself is just
      // data you write, like a strand. Degenerate on purpose: a real site tolerates
      // variation, so W (A-or-T), R (A-or-G), N (any) earn their keep here.
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `motif needs '<name> = <pattern>' — a short DNA consensus in IUPAC codes, e.g. TATAWAW`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `motif needs a single name before '=', got '${name || "(nothing)"}'`); continue; }
      if (motifByName.has(name)) warn(ln, `motif '${name}' redefined`);
      if (!rhs) { err(ln, `motif '${name}' has no pattern`); continue; }
      if (!/^[A-Za-z\s]+$/.test(rhs)) { err(ln, `motif '${name}': the pattern must be IUPAC letters (A C G T + R Y S W K M B D H V N)`); continue; }
      const codes = rhs.replace(/\s+/g, "").toUpperCase().split("");
      const bad = codes.findIndex(c => !IUPAC[c]);
      if (bad >= 0) { err(ln, `'${codes[bad]}' is not an IUPAC nucleotide code (at position ${bad + 1}) — use A C G T or an ambiguity code (R Y S W K M B D H V N)`); continue; }
      const mot = { name, pattern: codes, consensus: codes.join(""), degenerate: codes.some(c => IUPAC[c].length > 1), line: ln };
      model.motifs.push(mot); motifByName.set(name, mot);
      continue;
    }

    if (kw === "factor") {
      // DECLARED: a transcription factor and the motif its DNA-binding domain grips.
      // Which shape matches which sequence is a lock-and-key fact the language can't
      // derive from a protein, so you STATE it. `locate` then computes where it docks.
      // Optional `from <gene>` names the gene that PRODUCES this factor — the produces
      // edge of the wiring graph (rung 10). No `from` = an external input factor.
      const m = line.match(/^factor\s+([A-Za-z_]\w*)\s+recognizes\s+([A-Za-z_]\w*)(?:\s+from\s+([A-Za-z_]\w*))?$/);
      if (!m) { err(ln, `factor needs 'factor <name> recognizes <motif>' (optionally '… from <gene>')`); continue; }
      const name = m[1], motifName = m[2], fromGene = m[3] || null;
      if (factorByName.has(name)) warn(ln, `factor '${name}' redefined`);
      const mot = motifByName.get(motifName);
      if (!mot) { err(ln, `factor '${name}' recognizes '${motifName}', but no motif named '${motifName}' yet`); continue; }
      if (fromGene) {
        const src = byName.get(fromGene);
        if (!src) { err(ln, `factor '${name}' … from '${fromGene}', but no strand named '${fromGene}' yet`); continue; }
        if (src.polymer !== "DNA") { err(ln, `factor '${name}' … from '${fromGene}', but '${fromGene}' is ${src.polymer === "PROTEIN" ? "PROTEIN" : src.polymer} — a gene is DNA`); continue; }
      }
      const f = { name, motif: motifName, consensus: mot.consensus, from: fromGene, present: null, line: ln };
      model.factors.push(f); factorByName.set(name, f);
      continue;
    }

    if (kw === "present") {
      // rung 14: whether a factor EXISTS right now. `locate` says where a factor CAN dock and
      // `wire` who CAN regulate whom; neither says the factor is there. That is run-time
      // history — the product of molecular events (Schaltwerk's level, which exports this
      // line) — so like chromatin it can only be DECLARED. `present X = 0` marks every hit
      // and edge of X ABSENT: the key fits, the door is open, and nobody is holding the key.
      const m = line.match(/^present\s+([A-Za-z_]\w*)\s*=\s*(\d+)$/);
      if (!m) { err(ln, `present needs 'present <factor> = <count>', e.g. \`present STAT5pair = 1\``); continue; }
      const f = factorByName.get(m[1]);
      if (!f) { err(ln, `present: no factor named '${m[1]}' yet — declare it first (\`factor ${m[1]} recognizes <motif>\`)`); continue; }
      if (f.present !== null) warn(ln, `present ${m[1]} restated (was ${f.present})`);
      f.present = parseInt(m[2], 10);
      model.presence.push({ factor: m[1], count: f.present, line: ln });
      continue;
    }

    if (kw === "sites") {
      // COMPUTED: every place a motif (or a factor's motif) occurs in a DNA strand —
      // the grep. The result is a set of hits, possibly many (one gene the factor
      // targets, or a whole family that share the sequence). No dynamics: this is
      // WHERE it can dock, not when it's occupied (that's the cell-level tools' job).
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `sites needs '<name> = locate(<motif|factor>, <strand>)'`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `sites needs a single name before '=', got '${name || "(nothing)"}'`); continue; }
      if (sitesByName.has(name)) warn(ln, `sites '${name}' redefined`);
      const call = rhs.match(/^locate\s*\(\s*([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s*\)$/);
      if (!call) { err(ln, `sites '${name}': expected locate(<motif|factor>, <strand>)`); continue; }
      const ref = call[1], strandName = call[2];
      let motifName = null, factorName = null;
      if (factorByName.has(ref)) { factorName = ref; motifName = factorByName.get(ref).motif; }
      else if (motifByName.has(ref)) { motifName = ref; }
      else { err(ln, `locate(${ref}, …) — '${ref}' is neither a motif nor a factor`); continue; }
      const mot = motifByName.get(motifName);
      const strand = byName.get(strandName);
      if (!strand) { err(ln, `locate(…, ${strandName}) — no strand named '${strandName}' yet`); continue; }
      if (strand.polymer !== "DNA") { err(ln, `locate expects a DNA strand (binding sites sit on the duplex), but '${strandName}' is ${strand.polymer === "PROTEIN" ? "PROTEIN" : strand.polymer}`); continue; }
      const hits = locateMotif(mot.pattern, strand.seq);
      if (!hits.length) warn(ln, `locate(${ref}, ${strandName}) found no ${mot.consensus} site — the pattern doesn't occur in '${strandName}'`);
      // rung 9: if the target strand carries an anatomy, give each hit its ADDRESS —
      // which region it lands in. This is where recognition (rung 7) meets gene
      // structure: a TF site reads as "in the promoter", the join the two rungs make.
      if (strand.anatomy) for (const h of hits) h.region = regionAt(strand.anatomy, h.start0);
      // rung 11: a hit inside a closed (chromatin) region is found but UNREACHABLE
      if (strand.chromatin) for (const h of hits) h.reachable = !isClosed(strand.chromatin, h.start0);
      const site = { name, motif: motifName, factor: factorName, strand: strandName, consensus: mot.consensus, hits, line: ln };
      model.sites.push(site); sitesByName.set(name, site);
      continue;
    }

    if (kw === "anatomy") {
      // DECLARED anatomy: which stretches of a strand are which part. On a gene
      // (nucleic) that's promoter/utr/exon/intron; on a PROTEIN it's signal/chain/
      // propeptide (rung 12). Real boundaries aren't derivable from sequence, so you
      // STATE them. Ranges are 1-based, inclusive; a region may carry a label. On a
      // gene an un-named base defaults to exon (kept); splice()/mature() do the rest.
      const colon = line.indexOf(":");
      if (colon < 0) { err(ln, `anatomy needs 'anatomy <strand> : exon(a..b), intron(c..d), …'`); continue; }
      const strandName = line.slice(kw.length, colon).trim();
      const body = line.slice(colon + 1).trim();
      if (!strandName || /\s/.test(strandName)) { err(ln, `anatomy needs a single strand name before ':', got '${strandName || "(nothing)"}'`); continue; }
      const strand = byName.get(strandName);
      if (!strand) { err(ln, `anatomy ${strandName} — no strand named '${strandName}' yet`); continue; }
      if (!body) { err(ln, `anatomy '${strandName}' has no regions`); continue; }
      const kinds = strand.polymer === "PROTEIN" ? PROTEIN_KINDS : REGION_KINDS;
      const regions = []; let bad = false;
      // split into `kind(...)` tokens WITHOUT breaking on a label's inner comma
      const parts = body.match(/[A-Za-z]+\s*\([^)]*\)/g) || [];
      const leftover = body.replace(/[A-Za-z]+\s*\([^)]*\)/g, "").replace(/[\s,]/g, "");
      if (leftover) { err(ln, `anatomy '${strandName}': can't parse '${body}' — use kind(a..b) or kind(a..b, label), comma-separated`); continue; }
      for (const t of parts) {
        const rm = t.match(/^([A-Za-z]+)\s*\(\s*(\d+)\s*\.\.\s*(\d+)\s*(?:,\s*([A-Za-z][\w-]*)\s*)?\)$/);
        if (!rm) { err(ln, `anatomy '${strandName}': can't parse region '${t}' — use kind(a..b) or kind(a..b, label)`); bad = true; break; }
        const kind = rm[1].toLowerCase(), a = parseInt(rm[2], 10), b = parseInt(rm[3], 10), label = rm[4] || null;
        if (!kinds.has(kind)) { err(ln, `anatomy '${strandName}': unknown region kind '${kind}' — use ${[...kinds].join(", ")}`); bad = true; break; }
        if (a < 1 || b > strand.seq.length || a > b) { err(ln, `anatomy '${strandName}': ${kind}(${a}..${b}) is out of range 1..${strand.seq.length}`); bad = true; break; }
        regions.push({ kind, start1: a, end1: b, start0: a - 1, end0: b - 1, label });
      }
      if (bad) continue;
      // the honest structural check: a base is exactly one kind — declared regions can't overlap
      const sorted = regions.slice().sort((x, y) => x.start0 - y.start0);
      let overlap = false;
      for (let k = 1; k < sorted.length; k++) {
        if (sorted[k].start0 <= sorted[k - 1].end0) {
          err(ln, `anatomy '${strandName}': ${sorted[k - 1].kind}(${sorted[k - 1].start1}..${sorted[k - 1].end1}) and ${sorted[k].kind}(${sorted[k].start1}..${sorted[k].end1}) overlap`);
          overlap = true; break;
        }
      }
      if (overlap) continue;
      const anatomy = { regions, line: ln };
      strand.anatomy = anatomy;                              // attach to the strand (flows through transcribe)
      model.anatomies.push({ strand: strandName, regions, line: ln });
      continue;
    }

    if (kw === "circuit") {
      // rung 10: the regulatory wiring graph over a set of genes. COMPUTED from the
      // factors declared so far (their motifs + `from` genes) and each listed gene's
      // promoter — no dynamics, just the topology: who can regulate whom, and the
      // self-loops (autoregulation).
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `circuit needs '<name> = wire(<gene>, <gene>, …)'`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `circuit needs a single name before '=', got '${name || "(nothing)"}'`); continue; }
      const call = rhs.match(/^wire\s*\(\s*(.*?)\s*\)$/);
      if (!call) { err(ln, `circuit '${name}': expected wire(<gene>, <gene>, …)`); continue; }
      const geneNames = call[1].split(",").map(s => s.trim()).filter(Boolean);
      if (!geneNames.length) { err(ln, `circuit '${name}': wire() needs at least one gene`); continue; }
      let bad = false;
      const genes = [];
      for (const gn of geneNames) {
        const g = byName.get(gn);
        if (!g) { err(ln, `circuit '${name}': no strand named '${gn}' yet`); bad = true; break; }
        if (g.polymer !== "DNA") { err(ln, `circuit '${name}': wire expects DNA genes, but '${gn}' is ${g.polymer === "PROTEIN" ? "PROTEIN" : g.polymer}`); bad = true; break; }
        genes.push(g);
        if (!g.anatomy || !g.anatomy.regions.some(r => r.kind === "promoter")) warn(ln, `circuit '${name}': gene '${gn}' has no promoter region — nothing can be wired to regulate it`);
      }
      if (bad) continue;
      const factorsResolved = model.factors.map(f => ({ name: f.name, motif: f.motif, from: f.from || null, pattern: motifByName.get(f.motif).pattern }));
      const { nodes, edges } = wireCircuit(genes, factorsResolved);
      if (!edges.length) warn(ln, `circuit '${name}': no regulatory edges — no factor's motif lands in a listed gene's promoter`);
      model.circuits.push({ name, genes: geneNames, nodes, edges, line: ln });
      continue;
    }

    if (kw === "chromatin") {
      // rung 11: DECLARE closed (inaccessible) regions on a gene. Open is the default;
      // a closed stretch is wound tight — the pattern is still there, but nothing can
      // dock. Which stretches are closed is run-time history, not sequence, so you STATE it.
      const colon = line.indexOf(":");
      if (colon < 0) { err(ln, `chromatin needs 'chromatin <strand> : closed(a..b), …'`); continue; }
      const strandName = line.slice(kw.length, colon).trim();
      const body = line.slice(colon + 1).trim();
      if (!strandName || /\s/.test(strandName)) { err(ln, `chromatin needs a single strand name before ':', got '${strandName || "(nothing)"}'`); continue; }
      const strand = byName.get(strandName);
      if (!strand) { err(ln, `chromatin ${strandName} — no strand named '${strandName}' yet`); continue; }
      if (strand.polymer !== "DNA") { err(ln, `chromatin expects a DNA strand (accessibility is a genomic state), but '${strandName}' is ${strand.polymer === "PROTEIN" ? "PROTEIN" : strand.polymer}`); continue; }
      if (!body) { err(ln, `chromatin '${strandName}' has no regions`); continue; }
      const closed = []; let bad = false;
      for (const part of body.split(",")) {
        const t = part.trim(); if (!t) continue;
        const cm = t.match(/^([A-Za-z]+)\s*\(\s*(\d+)\s*\.\.\s*(\d+)\s*\)$/);
        if (!cm) { err(ln, `chromatin '${strandName}': can't parse '${t}' — use closed(a..b), e.g. closed(1..18)`); bad = true; break; }
        const kind = cm[1].toLowerCase(), a = parseInt(cm[2], 10), b = parseInt(cm[3], 10);
        if (kind !== "closed") { err(ln, `chromatin '${strandName}': use closed(a..b) — open is the default`); bad = true; break; }
        if (a < 1 || b > strand.seq.length || a > b) { err(ln, `chromatin '${strandName}': closed(${a}..${b}) is out of range 1..${strand.seq.length}`); bad = true; break; }
        closed.push({ start1: a, end1: b, start0: a - 1, end0: b - 1 });
      }
      if (bad) continue;
      const chromatin = { closed, line: ln };
      strand.chromatin = chromatin;
      model.chromatin.push({ strand: strandName, closed, line: ln });
      continue;
    }

    if (kw === "product") {
      // rung 12: protein maturation. `mature(<protein>)` cuts the precursor at its
      // declared segment boundaries and hands back the mature product: the `chain`
      // segments only (signal peptide + propeptides + linkers removed), as SEPARATE
      // chains. COMPUTED cut over DECLARED boundaries — the same move as splice.
      const eq = line.indexOf("=");
      if (eq < 0) { err(ln, `product needs '<name> = mature(<protein>)'`); continue; }
      const name = line.slice(kw.length, eq).trim();
      const rhs = line.slice(eq + 1).trim();
      if (!name || /\s/.test(name)) { err(ln, `product needs a single name before '=', got '${name || "(nothing)"}'`); continue; }
      const call = rhs.match(/^mature\s*\(\s*([A-Za-z_]\w*)\s*\)$/);
      if (!call) { err(ln, `product '${name}': expected mature(<protein>)`); continue; }
      const pName = call[1];
      const strand = byName.get(pName);
      if (!strand) { err(ln, `mature(${pName}) — no strand named '${pName}' yet`); continue; }
      if (strand.polymer !== "PROTEIN") { err(ln, `mature expects a protein, but '${pName}' is ${strand.polymer}`); continue; }
      if (!strand.anatomy) { err(ln, `mature(${pName}) needs an anatomy — declare the chains, e.g. \`anatomy ${pName} : signal(1..24), chain(25..54, B), propeptide(57..87), chain(90..110, A)\``); continue; }
      const { chains, removed } = matureProduct(strand);
      if (!chains.length) { err(ln, `mature(${pName}): the anatomy has no chain segments — nothing to mature`); continue; }
      model.products.push({ name, source: pName, chains, removed, line: ln });
      continue;
    }

    if (kw === "residue" || kw === "variant") {
      // rung 13: residues of interest, and variants, on a protein. WHICH residues matter is
      // DECLARED (that Y1007 is a phosphorylation site is mechanism, not sequence); THAT the
      // letter is really there is COMPUTED — `Y1007` is checked against position 1007, and a
      // mismatch is an error that names what IS there and where the nearest such residue is.
      // Numbering is the strand's own (1-based from Met1 for a UniProt entry). A variant is
      // written as the literature writes it: V617F (missense), W439X or W439* (nonsense).
      const colon = line.indexOf(":");
      if (colon < 0) { err(ln, `${kw} needs '<protein> : <items>', e.g. \`${kw} JAK2 : ${kw === "residue" ? "Y1007, Y1008" : "V617F"}\``); continue; }
      const tName = line.slice(kw.length, colon).trim();
      const strand = byName.get(tName);
      if (!strand) { err(ln, `${kw}: no strand named '${tName}' yet`); continue; }
      if (strand.polymer !== "PROTEIN") { err(ln, `${kw} is declared on a protein, but '${tName}' is ${strand.polymer}`); continue; }
      const items = line.slice(colon + 1).split(",").map(x => x.trim()).filter(Boolean);
      if (!items.length) { err(ln, `${kw} ${tName}: list at least one item`); continue; }
      const out = []; let bad = false;
      for (const it of items) {
        const m = kw === "residue" ? it.match(/^([A-Za-z])(\d+)$/) : it.match(/^([A-Za-z])(\d+)([A-Za-z*])$/);
        if (!m) { err(ln, `${kw} ${tName}: cannot read '${it}' — write ${kw === "residue" ? "<letter><position>, e.g. Y1007" : "<from><position><to>, e.g. V617F, or W439X for a stop"}`); bad = true; break; }
        const ref = m[1].toUpperCase(), pos = parseInt(m[2], 10), alt = m[3] ? m[3].toUpperCase() : null;
        if (!AMINO[ref]) { err(ln, `${it}: '${ref}' is not an amino-acid code`); bad = true; break; }
        if (pos < 1 || pos > strand.seq.length) { err(ln, `${it}: '${tName}' has ${strand.seq.length} residues — there is no position ${pos}`); bad = true; break; }
        const actual = strand.seq[pos - 1];
        if (actual !== ref) {
          const near = strand.seq.map((c, i) => c === ref ? i + 1 : 0).filter(Boolean).sort((a, b) => Math.abs(a - pos) - Math.abs(b - pos)).slice(0, 2);
          const hint = near.length ? ` — the nearest ${ref} ${near.length === 1 ? "is" : "are"} ${near.join(" and ")} (check the numbering: a signal peptide, or another species' sequence, shifts it)` : ` — there is no ${ref} in this protein`;
          err(ln, `${it}: residue ${pos} of '${tName}' is ${actual}, not ${ref}${hint}`); bad = true; break;
        }
        if (kw === "variant") {
          if (alt === "X" || alt === "*") out.push({ ref, pos, alt: "X", kind: "nonsense", text: `${ref}${pos}X` });
          else {
            if (!AMINO[alt]) { err(ln, `${it}: '${alt}' is not an amino-acid code`); bad = true; break; }
            if (alt === ref) { err(ln, `${it}: that changes nothing`); bad = true; break; }
            out.push({ ref, pos, alt, kind: "missense", text: `${ref}${pos}${alt}` });
          }
        } else out.push({ letter: ref, pos, text: `${ref}${pos}` });
      }
      if (bad) continue;
      (kw === "residue" ? model.residues : model.variants).push({ target: tName, items: out, line: ln });
      continue;
    }

    err(ln, `unknown keyword '${kw}' — try 'nucleotide', 'amino', 'dna', 'rna', 'protein', 'structure', 'cleave', 'motif', 'factor', 'sites', 'anatomy', 'circuit', 'chromatin', 'product', 'residue', 'variant', or 'present'`);
  }
  // rung 14, after every line: presence is history and must not depend on declaration order.
  // A factor declared `present X = 0` marks each of its located hits and wiring edges ABSENT —
  // the site is there and open; nobody is holding the key.
  for (const f of model.factors) {
    if (f.present !== 0) continue;
    for (const st of model.sites) if (st.factor === f.name) for (const h of st.hits) h.absent = true;
    for (const c of model.circuits) for (const e of c.edges) if (e.factor === f.name) e.absent = true;
  }
  return { model, errors, warnings };
}

return { parseModel, parseSmiles, valenceErrors, groupFormula, netCharge, layoutGroup, allowedValences, CPK, CPK_LIGHT, VALENCE, baseInfo, BASES, COMPLEMENT, complement, reverse, reverseComplement, transcribe, translate, aminoAcid, AMINO, CODON_TABLE, polymerAlphabet, pairBonds, canonicalPair, parseDotBracket, parseSecondary, CANON_PAIRS, IUPAC, iupacBases, motifMatches, locateMotif, spliceSeq, regionAt, REGION_KINDS, wireCircuit, isClosed, matureProduct, PROTEIN_KINDS };
});
