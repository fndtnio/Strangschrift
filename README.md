# Strangschrift

**A runnable sequence language for molecular biology.** Write a strand of DNA, RNA,
or protein as plain text; the language *computes* its chemistry and the central
dogma, and *draws* it as molecular cards, chains, and folds.

*Strang* (strand) + *Schrift* (script): the written strand.

![The Strangschrift playground on the human insulin gene: source on the left, the computed DNA, mRNA, and protein strands on the right](screenshot1.png)

*The playground on the real human insulin gene (`INS`): the source on the left, the
computed DNA → mRNA → protein strands on the right. The diagram **is** the
computation — `translate` reproduces preproinsulin (NCBI NP&#95;000198) letter for
letter, and long strands show their head with the rest counted (`+297 more nt`).*

```
dna ATGCAGTCC        # a gene, as data
mrna transcribe      # computed: the transcript
protein translate    # computed: MQS...
```

Open `index.html` in a browser and edit the strand — the picture follows. No build
step, no dependencies.

## What makes it different

Most modeling tools are **dynamical** — quantities changing over time. Strangschrift
is not a simulation. A sequence is *data*; the central dogma is a set of (mostly
deterministic) *functions* on that data; a fold is the *structure* the data takes.
It is closer to a typed-data language or a little compiler than to a clock.

## The two registers

The whole design hangs on one distinction: what the language *knows* versus what
you *claim*.

- **COMPUTED** — ground truth in every textbook and database. `A` *is* adenine; a
  base *is* a purine; `translate` of a real gene *is* its protein. You never
  re-declare chemistry. The output is exact and self-falsifying — diff it against
  UniProt.
- **DECLARED** — what the language cannot honestly derive: a fold, a base-pairing
  in a real 3-D structure. You *state* it and the tool **visualises the claim** — it
  never fakes the derivation. A declared structure is a falsifiable hypothesis; a
  fake-computed one is a lie. The boundary stays bright, and every declared view is
  badged as such.

That honesty is the point: Strangschrift will draw a helix it computed from the
sequence, and it will draw a fold you asserted, but it will never pretend it
computed a fold it didn't. (Protein structure prediction is AlphaFold's job, not a
notation's.)

**And one case where the boundary is finer than it looks.** Rung 15 draws a molecule's
atoms and bonds from SMILES, positions included, and files the whole thing as COMPUTED.
That is not a crack in the rule: **a skeletal diagram is not a structure prediction.**
Its bond angles are a drawing convention, not a claim about where the atoms are — which
is why phosphate comes out as the flat four-oxygen cross every textbook prints, while the
molecule itself is a tetrahedron. The card says so under the row. A *fold* is a claim
about reality and stays declared.

## Quick start

```bash
./serve.sh                 # static server on localhost
# then open http://localhost:8000/index.html
```

Or just open `index.html` directly. Pick an example from the menu, or start typing.

Run the tests (zero dependencies, Node's built-in runner):

```bash
node --test
```

## What's in here

| Path | What it is |
| --- | --- |
| `strangschrift.js` | The **core** — parser + canonical chemistry (complement/codon tables, transcription, translation, folding structure). No DOM. Runs in the browser (`window.Strangschrift`) or Node (`require`). The only place language knowledge lives. |
| `strangschrift-render.js` | The 2-D **card renderer** — draws nucleotides/amino acids as molecular cards, strands as rows, folds as cartoons. Pure rendering over the core. |
| `strangschrift-chain.js` | The **chain view** — a protein as a bead-string, with the declared secondary-structure fold. |
| `strangschrift-structure.js` | RNA **secondary structure** — stems and loops from declared pairings. |
| `strangschrift-3d.js` | A **3-D renderer** — a computed DNA double helix. |
| `strangschrift.md` | **The language reference** — full grammar, every keyword, and the rung-by-rung history of why each feature exists. Start here to go deep. |
| `strangschrift.test.js` | Node test suite. Covers the canonical tables, the parser, and that every example parses clean. |
| `index.html` | The **playground** — editor, live validator, canvas, examples menu. |
| `player*.html` | Embeddable **viewers** — `player.html` (cards), `player-chain.html` (protein chains), `player-fold.html` (RNA folds), `player3d.html` (the 3-D helix). |
| `examples/*.strang` | Example models, from a single nucleotide up to real genes and proteins. |

## Examples worth opening first

- `examples/phosphate.strang` — **the atom level** (rung 15). A group written as SMILES,
  drawn in CPK with its formal charges, its valence checked. The level below a base.
- `examples/nucleotide.strang` — the five canonical bases, as cards. The atom.
- `examples/pairing.strang` — complementarity computed both ways.
- `examples/transcription.strang` / `translation.strang` — the central dogma, run.
- `examples/beta-globin.strang` — a real human gene translated to its real protein.
- `examples/hammerhead.strang` — a ribozyme folded into its three-helix junction (declared).
- `examples/kinesin-motor.strang` — a real motor domain (PDB 1BG2), chain view.
- `examples/epo.strang` — erythropoietin: precursor cut to the hormone, four-helix bundle declared from PDB 1EER.

## Embedding

A viewer loads any example by name; a bare filename resolves against `examples/`:

```html
<iframe src="player.html?model=beta-globin.strang" width="100%" height="520"
        frameborder="0"></iframe>
```

Add `&editor=0` to hide the source panel, `&info=0` to hide the info panel.

## Design rule

Add a feature — a keyword, a transform, a visual — only when a real example forces
it. Never speculatively. Each addition ships as a runnable example with tests, so
the regression net grows with the language.

## License

MIT — see [`LICENSE`](LICENSE).

---

Strangschrift is one of a family of little languages that render biology as
engineering. The full design story lives in [`strangschrift.md`](strangschrift.md).
