# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Strangschrift is a **runnable sequence language for molecular biology**. You write a
strand of DNA/RNA/protein as plain text; the language *computes* its chemistry and the
central dogma (complement, transcribe, translate, splice, …) and *draws* it as molecular
cards, chains, folds, and a 3-D helix. It is **not a simulation** — a sequence is data,
the dogma is a set of (mostly deterministic) functions over it, a fold is structure.
Closer to a little compiler than a clock.

No build system, no dependencies. HTML files open directly in a browser; the core runs in
both browser and Node off one source. It is one of a family of little languages that render
biology as engineering.

## Commands

```bash
node --test               # run the full test suite (Node's built-in runner, zero deps)
node --test --test-name-pattern "translate"   # run a subset by name
node strangschrift-sperrwerk.js examples/insulin-maturation.strang   # export molecular formulas
./serve.sh [port]         # static server (default :8000) — the examples dropdown needs http://, not file://
racket ... # N/A — this project is pure JS/HTML, unlike the rest of Hamburg
```

There is no lint step and no `package.json` (intentional — no deps today; `.gitignore`
covers `node_modules/` only in case tooling is ever added).

## Sperrwerk export (`strangschrift-sperrwerk.js`)

Sperrwerk (`../Sperrwerk`) is a refutation kernel that checks declared mechanism against
closed laws. It cannot count atoms in a protein — it has no notion of a sequence — so
every macromolecule in its models reports "no formula, cannot count atoms". Strangschrift
can supply exactly that: a sequence determines composition exactly.

This module computes molecular formulas (a polymer of n residues = n free residues minus
(n-1) waters) and emits a Sperrwerk model file. **Neither tool imports the other — a text
file is the whole interface**, and that is deliberate: the languages stay independent.

Register discipline carries across the boundary:
- **formula is COMPUTED** — the residue tables are the same class of fact as the codon
  table, and the tests check them against published insulin values (A chain
  `C99H155N25O35S4`, B chain `C158H234N40O42S2`, and A + B − 6H = the intact hormone
  `C257H383N65O77S6`, tying both chains to the three disulfides).
- **charge is NEVER emitted** — net charge at pH 7 is pKa-dependent, an estimate not a
  fact. Sperrwerk reports a check it cannot run as *skipped* rather than passing it on a
  guess, so the honest export is silence. Do not "improve" this by adding an estimate.
- **a `product` (rung 12) also emits its maturation as a balanced reaction**, one water
  per bond cut. This turns a DECLARED anatomy into arithmetic: residues no region named
  are emitted as `unassigned` (insulin's RR at 55–56 and KR at 88–89), so a gap in an
  anatomy shows up as a species you did not expect.

`Sperrwerk/examples/insulin.yaml` is the checked-in output, and a Sperrwerk test asserts
it still matches this generator — regenerate rather than hand-edit it.

## Schaltwerk export (`strangschrift-schalt.js`)

Schaltwerk (`../Schaltwerk`) runs molecular events over agents with sites — a phosphate
onto JAK2's Y1007, an SH2 gripping the receptor's Y368 — and has no notion of a sequence,
so it cannot check that a site name is a real residue. This module turns `residue` and
`variant` declarations (rung 13) into Schaltwerk `agent` lines, every site checked letter
for letter at parse time. **Text file is the whole interface**; the block is pasted into
the `.schalt` model and tests on both sides regenerate it and assert it is still there.

- which residues matter is DECLARED; that the letter is at that position is COMPUTED.
- a named S/T/Y becomes `{-, P}` (chemistry); a missense variant `{ref, alt}`; a nonsense
  variant a second, shorter agent with the surviving sites. Anything else is refused.
- `examples/jak2-sites.strang` is the source; `Schaltwerk/examples/jak2-sequence.schalt`
  and `pfcp.schalt` carry the output. Regenerate with
  `node strangschrift-schalt.js examples/jak2-sites.strang`.

And back (rung 14): Schaltwerk's `schaltwerk-strang.js` exports `present <factor> = <n>` —
whether the factor exists after a named run — which is **DECLARED** here (history, like
chromatin) and pasted into `examples/stat5-target.strang`. `present X = 0` marks X's hits
and wiring edges `absent` (post-pass; order-independent). The renderer draws absent edges
dotted with a ∅. Tests on both sides regenerate that block too.

## The two registers (the load-bearing design idea)

Every feature is either **COMPUTED** or **DECLARED**, and the boundary is kept bright on
purpose — read `strangschrift.md` before adding anything:

- **COMPUTED** — ground truth in every textbook/database (A *is* adenine; `translate` of a
  real gene *is* its protein). The language knows these; you never re-declare chemistry.
  Exact and self-falsifying — diffable against UniProt/NCBI.
- **DECLARED** — what the language *cannot honestly derive* (a fold, a base-pairing in a
  real structure, which stretches are exons, which chromatin is closed). You *state* it and
  the tool **visualises the claim**, badged "declared" — it never fakes the derivation.
  Predicting a fold from sequence is AlphaFold's job; the notation refuses to pretend.

A related law when a function must "decide" something: **externalize choices, internalize
facts.** A *choice* (which strand is the template? which reading frame?) is pushed OUT into
composition so the user writes it down (`transcribe(reverse_complement(template))`); a
*fact* (the complement/codon table, scan-to-AUG) is pulled IN as a computed constant.
Functions stay pure and composable.

## Architecture

One pure **core** + several **renderers** that are pure views over it. The core is the only
place language knowledge lives; renderers never re-implement chemistry.

- `strangschrift.js` — the **core**: `parseModel(src)` + canonical chemistry (base/codon
  tables, `complement`, `reverse_complement`, `transcribe`, `translate`, `splice`,
  `locate`, `wire`, `mature`, `residue`/`variant` checks, dot-bracket parsing). No DOM. UMD-wrapped:
  `window.Strangschrift` in the browser, `require()` in Node. **Strands are evaluated at
  parse time** (the COMPUTED register is pure), so a parsed model carries each strand's
  resolved sequence. Errors are per-line with a line number; a bad line never sinks the
  good ones.
- `strangschrift-render.js` — the 2-D **card renderer** (`S.createApp(refs)`); molecular
  cards, strands as rows. This is what `index.html` uses.
- `strangschrift-chain.js` — protein **chain view** (`StrangschriftChain.createChainView`);
  bead-string backbone, and the declared secondary-structure fold cartoon.
- `strangschrift-structure.js` — RNA **secondary structure / fold view**
  (`Strangschrift2D.createFoldView`); radial layout from declared pairings, plays fold→cleave.
- `strangschrift-3d.js` — **3-D** computed DNA double helix (`Strangschrift3D.createHelixView`);
  loads three.js from CDN; the pure geometry is Node-testable.

Each renderer is UMD-wrapped like the core and is paired with an embeddable viewer HTML
(`player.html` cards, `player-chain.html`, `player-fold.html`, `player3d.html`). A viewer
takes `?model=<name>.strang` (resolved against `examples/`), plus `&editor=0` / `&info=0`.

- `index.html` — the **playground** app shell: editor, live validator, canvas, examples menu.
- `examples/*.strang` — models from a single nucleotide up to real genes/proteins (insulin,
  beta-globin, kinesin). These are the regression corpus.

## Deep reference

- `strangschrift.md` — **the language reference**: full grammar, every keyword, and the
  rung-by-rung history (rungs 1–12) of *why each feature exists*. The "Next gaps" section
  lists what each rung is expected to expose next. **Read this before extending the language.**
- `README.md` — the public-facing overview and embedding guide.

## Working rules for this repo

- **Design rule (hold to it):** add a feature — a keyword, transform, or visual — only when
  a real example forces it. Never speculatively. Each addition ships as a runnable
  `.strang` example *and* tests, so the regression net grows with the language.
- **Extend `strangschrift.test.js` whenever you touch the core.** The suite covers the
  canonical tables, the parser, the pure layout/geometry helpers, and that every on-disk
  `.strang` file parses clean.
- Keep chemistry in the core only; renderers stay pure views. If a renderer needs a fact,
  it comes from the parsed model, not a re-derivation.
- Never draw a DECLARED thing as though it were COMPUTED (or vice versa) — the badge is the
  point.
- **Rung 15 (`group`) draws positions and is COMPUTED, and that is not a loophole.** A
  skeletal diagram's angles are a drawing convention, not a claim about where the atoms
  are; a fold is a claim about reality and stays DECLARED. If a future rung wants to draw
  something with real geometry — bond lengths, a conformation — that crosses back and must
  be declared or refused.
- **The `group` valence check never invents a hydrogen.** An atom whose bonds do not close
  is an error that names the atom and the missing H. Do not "helpfully" fill them in to
  make a SMILES parse; the refusal is the feature.
- **Formal charge is drawn; net charge at a pH is still never emitted.** The Sperrwerk
  export's rule stands untouched — a macromolecule's charge at pH 7 is a pKa estimate. A
  formal charge in a diagram is bookkeeping over the notation, exact and checkable. Keep
  the two apart, and do not let a `group` card imply which species exists at a given pH.
- **CPK is the one place the family palette is overridden.** Atoms are coloured by element
  (Jmol convention), not by the per-base palette, because recognisability outside this repo
  is the point of drawing atoms at all.

## Design language

Light **engineering-paper** theme, shared with the family: paper `#f7f2e6`, ink `#22304a`,
one colour per base (A teal, C water, G gold, T vermilion, U violet). Fraunces (italic
headings) + IBM Plex Mono. Glyphs encode real chemistry — a pyrimidine is one 6-ring, a
purine a fused 6+5-ring (bicyclic vs monocyclic, made visible).
