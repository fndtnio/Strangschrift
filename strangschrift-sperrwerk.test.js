/* =====================================================================
 * STRANGSCHRIFT -> SPERRWERK export tests — run with:  node --test
 *
 * The residue tables are the COMPUTED register, so they are checkable against
 * the outside world rather than only against themselves. Insulin is the anchor:
 * its chains and the whole hormone have published formulas and masses, and the
 * A + B - 6H identity ties the two chains to the intact molecule through its
 * three disulfide bonds. If this file passes, the chemistry tables are right.
 * ===================================================================== */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("./strangschrift.js");
const X = require("./strangschrift-sperrwerk.js");

const DIR = path.join(__dirname, "examples");
const parseFile = name => {
  const r = S.parseModel(fs.readFileSync(path.join(DIR, name), "utf8"));
  assert.deepEqual(r.errors, [], `parse errors in ${name}`);
  return r;
};
const formulaOf = (seq, polymer) => X.formulaString(X.composition(seq, polymer));

/* --- residue chemistry ---------------------------------------------- */

test("a lone residue is the free amino acid, with no water removed", () => {
  assert.equal(formulaOf("G", "PROTEIN"), "C2H5NO2");
  assert.equal(formulaOf("W", "PROTEIN"), "C11H12N2O2");
});

test("each peptide bond costs one water", () => {
  // glycylglycine, 132.12 Da
  assert.equal(formulaOf("GG", "PROTEIN"), "C4H8N2O3");
  assert.ok(Math.abs(X.molarMass(X.composition("GG", "PROTEIN")) - 132.12) < 0.05);
});

test("every one of the twenty amino acids has a formula", () => {
  const letters = Object.keys(S.AMINO);
  assert.equal(letters.length, 20);
  for (const letter of letters) {
    assert.ok(X.AMINO_FORMULA[letter], `no formula for ${letter}`);
    assert.doesNotThrow(() => X.composition(letter, "PROTEIN"));
  }
});

test("nucleotide monophosphates carry their phosphate", () => {
  // dAMP, 331.22 Da
  assert.equal(formulaOf("A", "DNA"), "C10H14N5O6P");
  assert.ok(Math.abs(X.molarMass(X.composition("A", "DNA")) - 331.22) < 0.05);
  // RNA is one oxygen heavier per residue than DNA at the 2' position
  const dna = X.composition("ACG", "DNA"), rna = X.composition("ACG", "RNA");
  assert.equal(rna.O - dna.O, 3);
});

test("each phosphodiester bond costs one water too", () => {
  const one = X.composition("A", "DNA");
  const three = X.composition("AAA", "DNA");
  assert.equal(three.H, one.H * 3 - 4);
  assert.equal(three.O, one.O * 3 - 2);
});

test("an unknown or wrong-polymer residue is refused, not guessed", () => {
  assert.throws(() => X.composition("AXG", "PROTEIN"), /no formula/);
  assert.throws(() => X.composition("AUG", "DNA"), /no formula/);   // U is RNA-only
  assert.throws(() => X.composition("ATG", "RNA"), /no formula/);   // T is DNA-only
  assert.throws(() => X.composition("", "PROTEIN"), /empty/);
});

test("formulas are written in Hill order", () => {
  assert.equal(X.formulaString({ S: 1, O: 2, H: 4, C: 3, N: 1 }), "C3H4NO2S");
});

/* --- insulin: the anchor against published values -------------------- */

const A_CHAIN = "GIVEQCCTSICSLYQLENYCN";
const B_CHAIN = "FVNQHLCGSHLVEALYLVCGERGFFYTPKT";

test("the insulin A chain matches its published formula and mass", () => {
  assert.equal(formulaOf(A_CHAIN, "PROTEIN"), "C99H155N25O35S4");
  assert.ok(Math.abs(X.molarMass(X.composition(A_CHAIN, "PROTEIN")) - 2383.7) < 0.5);
});

test("the insulin B chain matches its published formula and mass", () => {
  assert.equal(formulaOf(B_CHAIN, "PROTEIN"), "C158H234N40O42S2");
  assert.ok(Math.abs(X.molarMass(X.composition(B_CHAIN, "PROTEIN")) - 3430.0) < 0.5);
});

test("A + B minus six hydrogens is human insulin", () => {
  // three disulfide bonds, each losing 2 H. The published formula for the
  // intact hormone is C257H383N65O77S6 — an outside check on both chains at once.
  const a = X.composition(A_CHAIN, "PROTEIN");
  const b = X.composition(B_CHAIN, "PROTEIN");
  const joined = {};
  for (const el of new Set([...Object.keys(a), ...Object.keys(b)])) {
    joined[el] = (a[el] || 0) + (b[el] || 0);
  }
  joined.H -= 6;
  assert.equal(X.formulaString(joined), "C257H383N65O77S6");
});

/* --- precursor segmentation ------------------------------------------ */

test("segments tile the precursor with no residue lost", () => {
  const { model } = parseFile("insulin-maturation.strang");
  const strand = model.strands.find(s => s.name === "preproinsulin");
  const segments = X.segmentsOf(strand);
  assert.equal(segments.reduce((n, s) => n + s.seq.length, 0), strand.seq.length);
  for (let i = 1; i < segments.length; i++) {
    assert.equal(segments[i].start1, segments[i - 1].end1 + 1, "a gap or overlap");
  }
});

test("residues the anatomy never named are surfaced, not swallowed", () => {
  // positions 55-56 (RR) and 88-89 (KR) are the convertase signals, and the
  // insulin anatomy declares neither. They must still appear.
  const { model } = parseFile("insulin-maturation.strang");
  const strand = model.strands.find(s => s.name === "preproinsulin");
  const unassigned = X.segmentsOf(strand).filter(s => s.kind === "unassigned");
  assert.equal(unassigned.length, 2);
  assert.deepEqual(unassigned.map(s => s.seq.join("")), ["RR", "KR"]);
});

/* --- the emitted model ------------------------------------------------ */

test("maturation is emitted as a reaction that balances", () => {
  const { species, reactions } = X.convert(parseFile("insulin-maturation.strang"));
  assert.equal(reactions.length, 1);

  const by = new Map(species.map(s => [s.id, s.counts]));
  const [lhs, rhs] = reactions[0].eq.split("->");
  const tally = side => {
    const total = {};
    for (const term of side.split("+")) {
      const m = term.trim().match(/^(?:(\d+)\s+)?(\w+)$/);
      const counts = by.get(m[2]);
      assert.ok(counts, `no species ${m[2]}`);
      const times = m[1] ? parseInt(m[1], 10) : 1;
      for (const el of Object.keys(counts)) {
        total[el] = (total[el] || 0) + counts[el] * times;
      }
    }
    return total;
  };
  assert.deepEqual(tally(lhs), tally(rhs), "the maturation does not balance");
});

test("cutting into m pieces consumes exactly m-1 waters", () => {
  const { reactions } = X.convert(parseFile("insulin-maturation.strang"));
  const [lhs, rhs] = reactions[0].eq.split("->");
  const pieces = rhs.split("+").length;
  assert.equal(lhs.match(/(\d+)\s+h2o/)[1], String(pieces - 1));
});

test("species names are legal Sperrwerk identifiers", () => {
  const { species, reactions } = X.convert(parseFile("insulin-maturation.strang"));
  for (const s of species) assert.match(s.id, /^[A-Za-z_]\w*$/, s.id);
  for (const r of reactions) assert.match(r.id, /^[A-Za-z_]\w*$/, r.id);
  assert.equal(X.identifier("C-peptide"), "C_peptide");
  assert.equal(X.identifier("chain 1"), "chain_1");
  assert.equal(X.identifier("5prime"), "x_5prime");
});

test("charge is never emitted — it is not derivable from sequence", () => {
  const yaml = X.toSperrwerk(parseFile("insulin-maturation.strang"));
  assert.ok(!/^\s*charge:/m.test(yaml), "charge must not be guessed");
  assert.match(yaml, /CHARGE IS DELIBERATELY ABSENT/);
});

test("the emitted file carries formulas, a compartment and the model name", () => {
  const yaml = X.toSperrwerk(parseFile("insulin-maturation.strang"),
                             { model: "insulin", compartment: "granule" });
  assert.match(yaml, /^model: insulin$/m);
  assert.match(yaml, /^ {2}granule:/m);
  assert.match(yaml, /formula: C99H155N25O35S4/);
  assert.match(yaml, /in: granule/);
});

test("a plain sequence model exports species and no reactions", () => {
  const yaml = X.toSperrwerk(parseFile("insulin.strang"));
  assert.match(yaml, /^species:$/m);
  assert.ok(!/^reactions:$/m.test(yaml), "nothing to mature here");
});

test("every example that parses can be exported", () => {
  for (const name of fs.readdirSync(DIR).filter(f => f.endsWith(".strang"))) {
    const parsed = S.parseModel(fs.readFileSync(path.join(DIR, name), "utf8"));
    if (parsed.errors.length || !parsed.model.strands.length) continue;
    assert.doesNotThrow(() => X.toSperrwerk(parsed, { source: name }), name);
  }
});
