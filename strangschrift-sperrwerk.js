/* =====================================================================
 * STRANGSCHRIFT -> SPERRWERK — molecular composition export
 *
 * Sperrwerk (the refutation kernel, ../Sperrwerk) checks declared mechanism
 * against closed laws. Its largest blind spot is macromolecules: it cannot
 * count atoms it does not know about, so every protein in every model reports
 * "no formula — cannot count atoms" and mass balance simply skips.
 *
 * Strangschrift knows the sequence, and a sequence determines composition
 * exactly. This module turns one into the other and emits a Sperrwerk model
 * file. No coupling in the other direction: Sperrwerk never imports this, and
 * Strangschrift does not depend on Sperrwerk. A text file is the whole
 * interface.
 *
 * REGISTER DISCIPLINE, held exactly as elsewhere:
 *   • formula is COMPUTED — the residue tables below are the same class of
 *     fact as the codon table. Diffable against any database.
 *   • charge is NOT emitted. Net charge at pH 7 depends on side-chain pKa in
 *     context; it is an estimate, not a fact. Sperrwerk's rule is to report a
 *     check as SKIPPED rather than pass it on a guess, so the honest export is
 *     silence. Charge balance will read "– skipped", which is the truth.
 *   • a `product` (rung 12) also emits its maturation as a balanced REACTION.
 *     The anatomy is DECLARED — a falsifiable hypothesis — and this turns it
 *     into arithmetic: if the declared segments do not account for every
 *     residue, the atoms will not balance and Sperrwerk says so.
 *
 * Usage:
 *   node strangschrift-sperrwerk.js examples/insulin-maturation.strang
 * ===================================================================== */
(function (root, factory) {
  const core = (typeof module !== "undefined" && module.exports)
    ? require("./strangschrift.js")
    : root.Strangschrift;
  const api = factory(core);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StrangschriftSperrwerk = api;
})(typeof self !== "undefined" ? self : this, function (Strangschrift) {
"use strict";

/* ---------------------------------------------------------------------
 * The COMPUTED register: residue chemistry.
 *
 * Amino acids as their FREE forms. A peptide of n residues is the sum of n
 * free amino acids minus (n-1) waters — one water leaves per peptide bond.
 * ------------------------------------------------------------------- */
const AMINO_FORMULA = {
  A: "C3H7NO2",   R: "C6H14N4O2",  N: "C4H8N2O3",  D: "C4H7NO4",
  C: "C3H7NO2S",  E: "C5H9NO4",    Q: "C5H10N2O3", G: "C2H5NO2",
  H: "C6H9N3O2",  I: "C6H13NO2",   L: "C6H13NO2",  K: "C6H14N2O2",
  M: "C5H11NO2S", F: "C9H11NO2",   P: "C5H9NO2",   S: "C3H7NO3",
  T: "C4H9NO3",   W: "C11H12N2O2", Y: "C9H11NO3",  V: "C5H11NO2",
};

/* Nucleoside 5'-monophosphates, free acid. A strand of n residues is the sum
 * of n monophosphates minus (n-1) waters — one per phosphodiester bond.
 *
 * This carries a CONVENTION, not a fact: it assumes a 5'-phosphate and a
 * 3'-OH. A strand with a free 5'-OH is one HPO3 lighter. The convention is
 * stated in the emitted file rather than hidden here. */
const NMP_FORMULA = {
  DNA: { A: "C10H14N5O6P", C: "C9H14N3O7P", G: "C10H14N5O7P", T: "C10H15N2O8P" },
  RNA: { A: "C10H14N5O7P", C: "C9H14N3O8P", G: "C10H14N5O8P", U: "C9H13N2O9P" },
};

const WATER = { H: 2, O: 1 };

// average atomic masses, for the sanity figure only — never for balancing
const ATOMIC_MASS = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, P: 30.974, S: 32.06 };

/* --- formula arithmetic --------------------------------------------- */

function parseFormula(text) {
  const counts = {};
  const re = /([A-Z][a-z]?)(\d*)/g;
  let m, consumed = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0] === "") break;
    counts[m[1]] = (counts[m[1]] || 0) + (m[2] ? parseInt(m[2], 10) : 1);
    consumed += m[0].length;
  }
  if (consumed !== text.length) throw new Error(`cannot read formula '${text}'`);
  return counts;
}

function addCounts(into, counts, times) {
  const n = times === undefined ? 1 : times;
  for (const el of Object.keys(counts)) into[el] = (into[el] || 0) + counts[el] * n;
  return into;
}

// Hill order: carbon, then hydrogen, then everything else alphabetically
function formulaString(counts) {
  const rest = Object.keys(counts).filter(e => e !== "C" && e !== "H" && counts[e]).sort();
  const order = ["C", "H"].filter(e => counts[e]).concat(rest);
  return order.map(e => e + (counts[e] === 1 ? "" : counts[e])).join("");
}

function molarMass(counts) {
  let total = 0;
  for (const el of Object.keys(counts)) {
    if (!(el in ATOMIC_MASS)) throw new Error(`no atomic mass for '${el}'`);
    total += ATOMIC_MASS[el] * counts[el];
  }
  return total;
}

/* --- sequence -> composition ---------------------------------------- */

function composition(seq, polymer) {
  const letters = Array.isArray(seq) ? seq : String(seq).toUpperCase().split("");
  const table = polymer === "PROTEIN" ? AMINO_FORMULA : NMP_FORMULA[polymer];
  if (!table) throw new Error(`no residue table for polymer '${polymer}'`);
  if (!letters.length) throw new Error("empty sequence has no composition");
  const counts = {};
  for (const letter of letters) {
    const formula = table[String(letter).toUpperCase()];
    if (!formula) throw new Error(`no formula for ${polymer} residue '${letter}'`);
    addCounts(counts, parseFormula(formula));
  }
  // one condensation per bond
  addCounts(counts, WATER, -(letters.length - 1));
  return counts;
}

/* --- a precursor's segments, including the ones nobody declared ------ */

function segmentsOf(strand) {
  const regions = strand.anatomy.regions.slice().sort((a, b) => a.start0 - b.start0);
  const segments = [];
  let cursor = 0;
  const gap = (from0, to0) => segments.push({
    kind: "unassigned", label: `${from0 + 1}_${to0}`,
    seq: strand.seq.slice(from0, to0), start1: from0 + 1, end1: to0,
  });
  for (const r of regions) {
    if (r.start0 > cursor) gap(cursor, r.start0);
    segments.push({
      kind: r.kind, label: r.label || r.kind,
      seq: strand.seq.slice(r.start0, r.end0 + 1), start1: r.start1, end1: r.end1,
    });
    cursor = r.end0 + 1;
  }
  if (cursor < strand.seq.length) gap(cursor, strand.seq.length);
  return segments;
}

/* --- model -> Sperrwerk species and reactions ------------------------ */

function identifier(text) {
  const cleaned = String(text).replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : "x_" + cleaned;
}

const UNITS = { PROTEIN: "aa", DNA: "nt", RNA: "nt" };

function convert(parsed) {
  const model = parsed.model || parsed;
  const species = [];
  const reactions = [];
  const notes = [];
  const seen = new Map();
  const byName = new Map(model.strands.map(s => [s.name, s]));

  function addSpecies(id, seq, polymer, note) {
    const key = identifier(id);
    if (seen.has(key)) return key;
    const counts = composition(seq, polymer);
    seen.set(key, counts);
    species.push({
      id: key, formula: formulaString(counts), counts, polymer,
      length: seq.length, mass: molarMass(counts), note,
    });
    return key;
  }

  for (const strand of model.strands) {
    addSpecies(strand.name, strand.seq, strand.polymer,
      `${strand.polymer.toLowerCase()}, ${strand.seq.length} ${UNITS[strand.polymer]}`);
  }

  for (const product of model.products || []) {
    const precursor = byName.get(product.source);
    if (!precursor || !precursor.anatomy) continue;
    const segments = segmentsOf(precursor);
    const parts = segments.map(seg => {
      const id = addSpecies(`${product.name}_${seg.label}`, seg.seq, precursor.polymer,
        `${seg.kind}, ${seg.seq.length} ${UNITS[precursor.polymer]} (${seg.start1}..${seg.end1} of ${precursor.name})`);
      return { id, kind: seg.kind, label: seg.label };
    });
    if (parts.length < 2) continue;

    // one water consumed per cut; m segments need m-1 cuts
    const cuts = parts.length - 1;
    reactions.push({
      id: identifier(`mature_${product.name}`),
      eq: `${identifier(precursor.name)} + ${cuts} h2o -> ${parts.map(p => p.id).join(" + ")}`,
      note: `${precursor.name} cut into ${parts.length} pieces at the declared ` +
            `anatomy boundaries; ${cuts} bonds hydrolysed`,
      kept: parts.filter(p => p.kind === "chain").map(p => p.id),
      discarded: parts.filter(p => p.kind !== "chain").map(p => p.id),
    });
    notes.push(`${product.name}: keeps ${parts.filter(p => p.kind === "chain").length} chain(s)`);
  }

  // water is not a polymer, so it never comes through the residue tables
  if (reactions.length && !seen.has("h2o")) {
    const counts = { H: 2, O: 1 };
    seen.set("h2o", counts);
    species.push({ id: "h2o", formula: "H2O", counts, polymer: null, length: 1,
                   mass: molarMass(counts), note: "water of hydrolysis" });
  }

  return { species, reactions, notes };
}

/* --- YAML emission --------------------------------------------------- */

function toSperrwerk(parsed, options) {
  const opts = options || {};
  const compartment = identifier(opts.compartment || "cell");
  const { species, reactions } = convert(parsed);
  const usesNucleic = species.some(s => s.polymer === "DNA" || s.polymer === "RNA");
  const out = [];

  out.push("# GENERATED by strangschrift-sperrwerk.js — do not edit by hand.");
  if (opts.source) out.push(`# Source: ${opts.source}`);
  out.push("#");
  out.push("# Molecular formulas are COMPUTED from sequence: a polymer of n residues is");
  out.push("# the sum of n free residues minus (n-1) waters, one per bond. This is the");
  out.push("# same class of fact as the codon table, and it is diffable against any");
  out.push("# sequence database.");
  out.push("#");
  out.push("# CHARGE IS DELIBERATELY ABSENT. Net charge at pH 7 depends on side-chain");
  out.push("# pKa in context — an estimate, not a fact. Sperrwerk reports a check it");
  out.push("# cannot run as skipped rather than passing it on a guess, so charge balance");
  out.push("# will read '- skipped' below. That is the honest result. Declare charges");
  out.push("# yourself if your model needs them.");
  if (usesNucleic) {
    out.push("#");
    out.push("# Nucleic acids assume a 5'-phosphate and a 3'-OH. A strand with a free");
    out.push("# 5'-OH is one HPO3 lighter. That is a convention, not a fact — restate it");
    out.push("# if your model disagrees.");
  }
  if (reactions.length) {
    out.push("#");
    out.push("# Each maturation reaction below turns a DECLARED anatomy into arithmetic.");
    out.push("# Segments the anatomy never named are emitted as 'unassigned' so the atoms");
    out.push("# still balance — if you see one, your anatomy has a gap.");
  }
  out.push("");
  out.push(`model: ${opts.model || "strangschrift-export"}`);
  out.push("");
  out.push("compartments:");
  out.push(`  ${compartment}: {note: "supplied by the importing model"}`);
  out.push("");
  out.push("species:");
  for (const s of species) {
    out.push(`  ${s.id}:`);
    out.push(`    formula: ${s.formula}`);
    out.push(`    in: ${compartment}`);
    out.push(`    note: "${s.note} — ${s.mass.toFixed(1)} Da"`);
  }
  if (reactions.length) {
    out.push("");
    out.push("reactions:");
    for (const r of reactions) {
      out.push(`  ${r.id}:`);
      out.push(`    eq: ${r.eq}`);
      out.push(`    note: "${r.note}"`);
    }
  }
  return out.join("\n") + "\n";
}

/* --- CLI ------------------------------------------------------------- */

if (typeof module !== "undefined" && module.exports && typeof require === "function"
    && typeof process !== "undefined" && require.main === module) {
  const fs = require("fs");
  const path = require("path");
  const file = process.argv[2];
  if (!file) {
    process.stderr.write("usage: node strangschrift-sperrwerk.js <model.strang> [compartment]\n");
    process.exit(2);
  }
  const text = fs.readFileSync(file, "utf8");
  const parsed = Strangschrift.parseModel(text);
  if (parsed.errors.length) {
    for (const e of parsed.errors) process.stderr.write(`line ${e.line}: ${e.message}\n`);
    process.exit(1);
  }
  process.stdout.write(toSperrwerk(parsed, {
    source: path.basename(file),
    model: path.basename(file).replace(/\.strang$/, ""),
    compartment: process.argv[3],
  }));
}

return { AMINO_FORMULA, NMP_FORMULA, parseFormula, formulaString, molarMass,
         composition, segmentsOf, convert, toSperrwerk, identifier };
});
