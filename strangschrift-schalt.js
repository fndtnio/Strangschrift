/* =====================================================================
 * STRANGSCHRIFT -> SCHALTWERK — agent sites from sequence
 *
 * Schaltwerk (../Schaltwerk) runs molecular events over agents with sites:
 * a kinase puts a phosphate on JAK2's Y1007, an SH2 domain grips the EPO
 * receptor's Y368, a V at 617 becoming F breaks a brake. Each of those site
 * names is a claim about a residue of a real protein, and Schaltwerk has no
 * way to check it — it has no notion of a sequence. Strangschrift does.
 *
 * This module turns declared residues and variants (`residue`, `variant`)
 * on real sequences into Schaltwerk `agent` lines, each site checked letter
 * for letter before it is written. No coupling in the other direction:
 * Schaltwerk never imports this, Strangschrift never reads a .schalt. A text
 * file is the whole interface — you paste the generated block into the model.
 *
 * REGISTER DISCIPLINE:
 *   • which residues matter is DECLARED (in the .strang); that each letter is
 *     where it is said to be is COMPUTED and enforced at parse time, so this
 *     module only ever sees residues that exist.
 *   • what a residue can carry is chemistry: S, T and Y can be phosphorylated,
 *     so a named S/T/Y becomes a site that is bare or P. Nothing else is
 *     claimed about it. Who grips it, and every rule, is Schaltwerk's.
 *   • a missense variant becomes a site with both letters as its states —
 *     the molecule in the cell is one or the other, and a mix may hold both.
 *   • a nonsense variant is a different molecule: it becomes a second, shorter
 *     agent carrying only the sites before the stop, and the export says which
 *     were lost. A site list is a sequence fact.
 *   • residues this rung has no chemistry for (a named K, C, W …) are refused,
 *     not guessed.
 *   • a GENE (a DNA strand with an anatomy that has a promoter) is exported as a
 *     Schaltwerk `strand`: the TEMPLATE of its transcribed region, letter for
 *     letter, in the order a polymerase reads it. The polymerase walks the
 *     template 3'→5', which is the coding strand's 5'→3'; so position by
 *     position the letters it meets are the COMPLEMENT of the coding strand.
 *     That is computed here (rung 2's complement); which letter the polymerase
 *     writes for each is Schaltwerk's to declare, and `transcribe` checks it.
 *
 * Usage:
 *   node strangschrift-schalt.js examples/jak2-sites.strang
 * ===================================================================== */
(function (root, factory) {
  const core = (typeof module !== "undefined" && module.exports)
    ? require("./strangschrift.js")
    : root.Strangschrift;
  const api = factory(core);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StrangschriftSchalt = api;
})(typeof self !== "undefined" ? self : this, function (Strangschrift) {
"use strict";

const PHOSPHO = new Set(["S", "T", "Y"]);   // the residues a kinase can phosphorylate — chemistry, not a choice

/* The agents a parsed model yields: [{ name, length, sites:[{name, states, pos}], truncations:[{name, stop, kept, lost}] }].
 * Throws on anything this rung cannot honestly express. */
function agentsOf(parsed) {
  const { model } = parsed;
  const byName = new Map(model.strands.map(s => [s.name, s]));
  const named = new Set([...model.residues, ...model.variants].map(r => r.target));
  const out = [];
  for (const strand of model.strands) {
    if (!named.has(strand.name)) continue;
    const sites = new Map();            // pos -> {name, states, pos}
    for (const r of model.residues.filter(x => x.target === strand.name)) for (const it of r.items) {
      if (!PHOSPHO.has(it.letter)) throw new Error(`${strand.name} ${it.text}: this rung only knows what S, T and Y can carry (a phosphate) — a ${it.letter} would be a guess`);
      sites.set(it.pos, { name: it.text, states: ["-", "P"], pos: it.pos });
    }
    const truncations = [];
    for (const v of model.variants.filter(x => x.target === strand.name)) for (const it of v.items) {
      if (it.kind === "missense") {
        if (sites.has(it.pos)) throw new Error(`${strand.name} ${it.text}: a variant at a residue that is also a site is a later rung`);
        sites.set(it.pos, { name: `${it.ref}${it.pos}`, states: [it.ref, it.alt], pos: it.pos });
      } else truncations.push(it);
    }
    const ordered = [...sites.values()].sort((a, b) => a.pos - b.pos);
    const agent = { name: strand.name, length: strand.seq.length, sites: ordered, truncations: [] };
    for (const t of truncations) {
      agent.truncations.push({ name: `${strand.name}_${t.text}`, stop: t.pos,
        kept: ordered.filter(s => s.pos < t.pos), lost: ordered.filter(s => s.pos >= t.pos) });
    }
    out.push(agent);
  }
  return out;
}

/* The strands a parsed model yields for Schaltwerk: one per gene (DNA + anatomy with a promoter) —
 * the template of the transcribed region in reading order. [{ name, coding, template, from, to }] */
function strandsOf(parsed) {
  const out = [];
  for (const st of parsed.model.strands) {
    if (st.polymer !== "DNA" || !st.anatomy || !st.anatomy.regions.some(r => r.kind === "promoter")) continue;
    const regions = st.anatomy.regions.slice().sort((a, b) => a.start0 - b.start0).filter(r => r.kind !== "promoter");
    if (!regions.length) continue;
    const coding = regions.map(r => st.seq.slice(r.start0, r.end0 + 1).join("")).join("");
    const template = Strangschrift.complement(coding.split(""), "DNA").join("");
    out.push({ name: st.name, coding, template, from: regions[0].start1, to: regions[regions.length - 1].end1 });
  }
  return out;
}

const siteText = s => `${s.name}{${s.states.join(", ")}}`;
const agentLine = (name, sites) => `agent ${name}` + (sites.length ? ` : ${sites.map(siteText).join(", ")}` : "");

/* The .schalt fragment. Deterministic, so a checked-in copy can be diffed against the generator. */
function toSchalt(parsed, opts) {
  const o = opts || {};
  const agents = agentsOf(parsed);
  const out = [];
  out.push(`# generated by Strangschrift (strangschrift-schalt.js) from ${o.source || "a .strang model"} — do not edit here;`);
  out.push(`# edit the .strang and regenerate. Every site below is a residue of the real sequence, checked letter`);
  out.push(`# for letter. A named S/T/Y becomes a site that can carry P; a missense variant a site with both`);
  out.push(`# letters; a nonsense variant a second, shorter agent. Who binds what, and every rule, is yours to declare.`);
  for (const a of agents) {
    out.push(agentLine(a.name, a.sites) + `   # ${a.length} aa` + (a.sites.length ? `; ${a.sites.map(s => s.name + " ✓").join(", ")}` : ""));
    for (const t of a.truncations) {
      out.push(agentLine(t.name, t.kept) + `   # stop at ${t.stop}: residues 1..${t.stop - 1} of ${a.length}; lost: ${t.lost.length ? t.lost.map(s => s.name).join(", ") : "none of the named sites"}`);
    }
  }
  for (const g of strandsOf(parsed)) {
    out.push(`strand ${g.name} = dna ${g.template}   # template of ${g.name} bases ${g.from}..${g.to}, in the order a polymerase reads it (the complement of the coding strand, position by position)`);
  }
  return out.join("\n") + "\n";
}

/* --- CLI ------------------------------------------------------------- */
if (typeof module !== "undefined" && module.exports && typeof require === "function"
    && typeof process !== "undefined" && require.main === module) {
  const fs = require("fs");
  const path = require("path");
  const file = process.argv[2];
  if (!file) { process.stderr.write("usage: node strangschrift-schalt.js <model.strang>\n"); process.exit(2); }
  const parsed = Strangschrift.parseModel(fs.readFileSync(file, "utf8"));
  if (parsed.errors.length) {
    for (const e of parsed.errors) process.stderr.write(`line ${e.line}: ${e.msg || e.message}\n`);
    process.exit(1);
  }
  try { process.stdout.write(toSchalt(parsed, { source: path.basename(file) })); }
  catch (e) { process.stderr.write(e.message + "\n"); process.exit(1); }
}

return { PHOSPHO, agentsOf, strandsOf, toSchalt };
});
