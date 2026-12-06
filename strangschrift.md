# Strangschrift — a runnable sequence language for the sub-cell level

*Strang* (strand) + *Schrift* (script/writing): the written strand. The third tool
in the family, with Strombild (stocks & flows) and Werdenfaltung (cells unfolding
in space). It is the **base of the book's tower** — sub-cell → cell → organ →
person — because sequences make the proteins that are Strombild's nodes and the
genes a Werdenfaltung cell expresses.

## Try it live

`rna-strand.strang` below is a sequence rendered as molecular cards — data, not a
simulation. Nothing ticks; the language *computes* the chemistry (A is adenine, a
base is a purine) and *draws* what you declare. Edit the strand and the cards follow.

<iframe src="player.html?model=rna-strand.strang" width="100%" height="580px" frameborder="0" scrolling="no" loading="lazy" title="Strangschrift: an RNA strand rendered as molecular cards"></iframe>

## What makes it different

Its siblings are **dynamical** — quantities changing over time. Strangschrift is
not a simulation: it is **data + transformation + structure**, closer to a typed-
data language / little compiler than a clock. A sequence is data; the central
dogma is a set of (mostly deterministic) functions on that data; a fold is the
structure the data takes.

## The two registers (the whole design hangs on this)

- **COMPUTED** — ground truth in every textbook and database (A *is* adenine; a
  base *is* a purine; `translate` of a real gene *is* its protein). The language
  knows these; you never re-declare chemistry. Exact and self-falsifying — you can
  diff the output against UniProt.
- **DECLARED** — what the language cannot honestly derive (a fold, a pairing in a
  real 3-D structure). You *state* it; the tool **visualises the claim**, it never
  fakes the derivation. A declared structure is a falsifiable hypothesis; a fake-
  computed one is a lie. Keep the boundary bright.

## Design rule (held from Strombild/Werdenfaltung)

Add a feature — a keyword, a transform, a visual — only when a real model forces
it. Never speculatively. Each rung is a runnable example with tests, so the
regression net grows with the language.

## Design law: externalize choices, internalize facts

When a function would have to "decide" something, ask whether the decision is a
**choice** or a **fact**. A *choice* (which strand is the template? which reading
frame?) has no single right answer — push it OUT into composition, so the user
writes it down (`transcribe(reverse_complement(template))`), where it's visible and
falsifiable. A *fact* (the complement table, the codon table, scan-to-AUG) has one
right answer — pull it IN as a computed constant, exactly like `BASES`. Functions
stay pure and composable; the COMPUTED register stays honest.

## Files

- `strangschrift.js` — the pure language **core**: parser + canonical chemistry.
  No DOM. UMD-wrapped: `window.Strangschrift` in the browser, `require()` in Node.
  The only place language knowledge lives.
- `strangschrift-render.js` — the **DOM layer**: `Strangschrift.createApp(refs)`,
  draws each nucleotide as a molecular card on a canvas. Pure rendering over the core.
- `strangschrift-3d.js` + `player3d.html` — a **second, 3-D renderer** (Stage A):
  `Strangschrift3D.createHelixView(refs)` draws a `dna` strand and its computed
  Watson-Crick partner as a **B-form double helix** in three.js — the replacement
  for the hand-coded `dna_double_helix.html`. Same rule as everything else: the
  helix is **COMPUTED** (antiparallel, ~10.5 bp/turn, unequal grooves are *facts*
  of duplex DNA, derived from the sequence), so no new language — it reads the
  same parsed model. Read-only for now (pick a stock example, turn it). The pure
  geometry (`duplexFromModel`, `helixCoordinates`) is Node-testable and covered.
  A DECLARED fold (the RNA bend) is **Stage B** — it needs a real `structure`
  keyword first (see "Next gaps" → structure).
- `strangschrift-structure.js` + `player-fold.html` — a **third renderer**: the
  **secondary-structure (fold) view**. `Strangschrift2D.createFoldView(refs)` draws
  a `structure` declaration as a classic RNA fold — backbone bent through loops,
  base pairs as rungs across stems (a **radial** layout: nested loops as circles,
  stems as straight ladders). This is the first **DECLARED** register in the tool:
  you *state* the fold in dot-bracket, it draws the *claim*, labelled "declared"
  (never "predicted"). The one honest check it can make it does — every asserted
  pair must be a real base pair. Pure layout (`layoutStructure`) is Node-tested.
  First example: `hammerhead.strang` (the ribozyme that folds into a three-helix
  junction and cuts its own backbone — RNA's homoiconicity made runnable).
- `strangschrift-chain.js` + `player-chain.html` — a **fourth renderer**: the protein
  **chain view**. `StrangschriftChain.createChainView(refs)` draws a `protein` strand as
  one continuous backbone — beads on a serpentine string, each coloured by side-chain
  **class** — to sell the chapter's line that a protein is *a folded chain of amino
  acids*. It is deliberately built around an honesty boundary: it shows the **chain**
  (computed, real) and the **fold-driving chemistry** (the hydrophobic/water-loving
  pattern, computed) and **refuses to draw the fold** — predicting the 3-D shape from
  sequence was the grand challenge AlphaFold solved, and the tool won't fake it. The
  DECLARED fold (secondary structure) is now built into this same view: declare a
  `structure … = shape(<protein>, "<H/E/C string>")` and it switches to the **fold
  cartoon** — helices as coiled ribbons, sheets as arrows, coil as the thin backbone,
  laid out in sequence order (no faked 3-D packing), badged "declared." Pure
  `layoutChain`/`columnsFor`/`ssRuns` are Node-tested.
- `index.html` — the **app shell**: editor, live validator, canvas, examples menu.
- `strangschrift.test.js` — Node suite (`node --test`, zero deps). Covers the
  canonical table, the parser, and that every on-disk `.strang` file parses clean.
  **Extend it whenever the core changes.**
- `examples/*.strang` — example models: `nucleotide` (rung 1) … `insulin` (a real gene end
  to end), `tf-binding` (rung 7 — two transcription factors grep'ing a promoter for
  their binding sites), `splicing` (rung 8 — exons kept, introns cut, and why an
  unspliced transcript is garbage), `gene-anatomy` (rung 9 — a whole gene with a
  promoter and UTRs; the TATA box locates *and* addresses to the promoter), and
  `regulatory-circuit` (rung 10 — the wiring graph: an input, a self-loop latch, a
  downstream gene), `chromatin` (rung 11 — the same circuit with the switch's promoter
  wound shut, so the latch can't form), and `insulin-maturation` (rung 12 — preproinsulin
  cut to insulin's B and A chains).

## Rungs

1. **nucleotide** (done) — the atom both DNA and RNA are spelled from. Name a
   canonical base; the language fills in name, class (purine/pyrimidine), ring
   count, and polymer membership (the DNA/RNA split lives in T vs U).
2. **pairing** (done) — the typed **strand** (`dna`/`rna`, FASTA-native) and the
   first **function** over it: `complement`. The core idea is the functorial lift —
   a function on one base (A→T, G→C), mapped over the array, gives the whole
   complementary strand. A's partner is polymer-dependent (T in DNA, U in RNA),
   which is why the strand has to be typed; that typing is rung 1's chemistry as a
   type (a `U` in a `dna` strand is a validation error). complement is element-wise
   / parallel; the visual pairs the two strands with **2 rungs for A–T/A–U, 3 for
   G–C** (the real hydrogen-bond counts). Within-polymer only.

3. **directionality** (done) — a strand runs 5′→3′ and is written 5′→3′; a duplex
   is **antiparallel**, so rung 2's element-wise `complement` is really the partner
   written 3′→5′ (its 5′ end lands on the right). `reverse_complement` flips it back
   to standard 5′→3′ — the same molecule read from its own 5′ end. Adds `reverse`
   and `reverse_complement`; strands carry `fivePrimeAt` ("left"/"right"), and the
   view draws 5′/3′ end markers so a complement pair reads antiparallel at a glance.
   `reverse_complement = reverse ∘ complement` (a free composition law); both it and
   `reverse` are involutions (free law-tests).

4. **transcription** (done) — `rna m = transcribe(dna)`: the first function that
   *changes* the polymer (DNA→RNA), a pure per-base map T→U. Deliberately
   **agnostic** to coding-vs-template — it transcribes whatever DNA it's handed; the
   convention lives in what you **compose**, not in a hidden flag. Reading the
   template *is* complementing it, so the mechanism-faithful mRNA is
   `transcribe(complement(template))` (and, since that complement comes back to the
   coding strand, it equals `transcribe(coding)` — same string, read two ways). This
   generalised the function machinery from "same polymer" to a typed `in → out`
   signature (the same generalisation `translate` will need), and — because that
   composition wanted to read on one line — added **nested calls**: a function's
   argument may itself be a call, evaluated inner-to-outer with each layer
   type-checked. Renderer unchanged.

5. **translation** (done) — `protein p = translate(rna)`: RNA → protein, the first
   function that is **not** a per-element map (3→1). `translate` does the whole job
   on whatever mRNA it's given — scan 5′→3′ for the first **AUG** (Met), read codons
   to the first **stop**, UTRs ignored. The codon table is **internal** (a fact, not
   a knob — same register as base chemistry). Amino acids are a new alphabet (20
   single-letter codes, **no pairing**), declared with the `protein` keyword and
   coloured by side-chain class (hydrophobic/polar/acidic/basic). The type machinery
   tightened: `complement`/`reverse_complement` are nucleic-only; `translate` is
   `RNA → PROTEIN`. The whole central dogma now composes: `gene → transcribe → translate`.

6. **structure** (declared path done) — `structure s = pair(rna, "<dot-bracket>")`:
   the first **DECLARED** register. A fold can't be honestly derived from sequence,
   so you *state* the base pairs (dot-bracket notation — one mark per base, the
   field's standard, and homoiconic: the structure string is shaped exactly like
   the sequence). The tool draws the *claim* (radial secondary-structure layout),
   never fakes a derivation, and labels it **declared** not predicted. It still does
   the one honest check — every asserted pair must be a real base pair (Watson-Crick
   + G·U wobble for RNA); a non-canonical claim is drawn but flagged.
   Two models, two architectures, one trick — self-cleaving ribozymes that fold and
   cut their own backbone: `hammerhead.strang` (a three-helix junction) and
   `hairpin.strang` (two stem-loop domains). **The strand is at once the message
   (data) and the machine (code)**, folded by pairing with itself — the sell for RNA's
   homoiconicity. The fold view (`player-fold.html`) plays it: the flat strand folds
   in (data → machine), then — with `cleave <strand> after <n>` declared — flashes the
   scissile bond and severs it (the products stay clipped together by the stems). The
   motion is an **illustration**, not a physics/chemistry simulation.
   The **protein sibling** is `structure s = shape(<protein>, "<H/E/C string>")`: the
   secondary structure, one mark per residue — `H` (helix), `E` (strand/sheet), `C`
   (coil) — the same move for the other polymer (lenient on DSSP flavours, so a real
   `H/G/I/E/B/T/S` string pastes straight in). Same honesty: which residues are helix
   or sheet can't be derived from sequence (that's the folding problem AlphaFold
   cracked), so it's DECLARED; the chain view draws the cartoon (helix ribbons, sheet
   arrows) in sequence order, badged "declared," never the 3-D packing. `secondary-
   structure.strang` is a schematic demo; a real protein takes its real DSSP.
   Still open here: **`fold(rna)`** — a *computed/predicted* structure under a (toy,
   then better) model, the separate COMPUTED-flavoured sibling; it reuses this layout
   but must wear a "predicted" badge, never "declared".

7. **recognition** (done) — the atom of gene **regulation**: a transcription
   factor finding where to dock. A TF grips a short DNA sequence by shape and binds
   at *every* place it occurs — grep'ing the genome for a pattern. This splits
   cleanly across the two registers, which is the whole reason it belongs here:
   **which** sequence a factor grips is **DECLARED** (`factor <name> recognizes
   <motif>` — a lock-and-key shape match, not derivable from the protein, same
   register as a fold), while **where** it occurs is **COMPUTED** (`sites <name> =
   locate(<motif|factor>, <strand>)` — the grep, exact and self-falsifiable). State
   the key; the tool finds the locks. It forced one new bit of computed chemistry:
   **IUPAC ambiguity codes** (`motif <name> = TATAWAW`, W = A-or-T), because a real
   binding site is *degenerate* — the protein tolerates variation, so four letters
   won't spell the consensus. The visual overlays each located hit on its target
   strand in the factor's colour, with a legend. First example: `tf-binding.strang`
   (TBP on the TATA box, SP1 on the GC box, each docking at several sites).
   **The boundary, held bright:** `locate` says *where a factor can dock*, never
   when a site is occupied (occupancy is a stock that fills and empties → Strombild)
   nor that a gene fires (an A+B→C AND-gate is a threshold → Werdenfaltung). The
   sequence facts are Strangschrift's; the dynamics are handed up. What this sets
   up for later rungs: the regulatory **wiring graph** (declared recognitions +
   computed hits ⇒ factor→gene→factor edges, no simulation), the **self-loop** (one
   of a factor's hits lands in its own gene — the latch), and the **chromatin mask**
   (a declared closed region where the pattern is still there but unreachable).

8. **splicing** (done) — the eukaryotic addendum to the dogma: a gene is read in
   pieces. `anatomy <strand> : exon(a..b), intron(c..d), …` **DECLARES** which
   stretches are exons vs introns (1-based, inclusive; any un-named base defaults to
   exon/kept). `splice(<strand>)` is the **COMPUTED** transform — remove the declared
   introns, join what's left — so the dogma now runs `transcribe → splice →
   translate`. Register split, same as the fold: real splice boundaries can't be
   honestly derived from sequence (GT…AG occurs by chance everywhere; the spliceosome
   reads more than the letters), so you *state* them; the removal given them is exact.
   The anatomy **flows through `transcribe`** (a position-preserving op — `carriesAnatomy`),
   so you annotate the DNA gene once and splice the pre-mRNA it produces, coordinates
   intact. First example: `splicing.strang` — the mature message translates to a clean
   `MAFGC`, while the *unspliced* transcript frameshifts into a garbled protein with no
   stop (the payoff: *why* the cut matters). The one honest signal shown, not derived:
   introns begin GU and end AG. The view draws an exon/intron ribbon under the
   sequence; the spliced strand carries no anatomy, so it renders plain — the visual
   difference is the splice. Constitutive only; **alternative** splicing (which exons
   to keep) is a *choice*, so it stays in what you compose — a later gap.

9. **promoter / UTR regions + the site address** (done) — the `anatomy` vocabulary
   grows past `exon`/`intron` to the whole gene: `promoter` (the upstream stretch
   where factors dock — *not* transcribed), `utr` (transcribed and kept, but not
   translated). Still one partition — a base is exactly one kind — so `splice` reads
   cleanly: it yields the **mature message**, dropping introns *and* the promoter
   (upstream of the transcription start, so never in the transcript), keeping the
   UTRs. The whole genome→protein pipeline now runs on one strand:
   `translate(splice(transcribe(gene)))` — promoter and intron gone, the 5′UTR
   scanned past to the start codon, the CDS read to the stop.
   The **payoff is the join**: a rung-7 located `sites` result, when its target strand
   carries an anatomy, tags each hit with its **address** — which region it lands in.
   A TF site now reads "**in the promoter**," which is exactly where regulation lives.
   That's recognition (rung 7) meeting gene structure (rung 8/9) with no new dynamics:
   `locate` still says *where*, the anatomy says *what part*. First example:
   `gene-anatomy.strang` — one genomic gene annotated end to end, its TATA box located
   and addressed to the promoter, then spliced and translated down to `MAFGC`. The view
   colours the ribbon per kind (promoter violet, UTR gold, exon teal, intron vermilion)
   and prints the site's address. `cds` as its own kind, and a `promoter` region giving
   the wiring graph its anchor, are the next steps.

10. **the regulatory wiring graph** (done) — the climb's payoff. A transcription
    factor is itself a protein a gene makes, so one gene's output is the next gene's
    operator; wire that up and you have a network. `factor X recognizes M from <gene>`
    adds the **produces** edge (which gene makes X — DECLARED), and
    `circuit <name> = wire(<gene>, …)` **COMPUTES** the graph: nodes are genes, and an
    edge A → B means A's product binds a motif in B's **promoter** (the rung-9 address
    doing real work). No dynamics — pure topology, "who *can* regulate whom." The star
    is the **self-loop**: a factor whose site sits in its own gene's promoter is
    autoregulation — the **latch** (nucleus.md's harbor that fills itself). A factor
    with no `from` is an external input. First example: `regulatory-circuit.strang` — an
    external `signal` triggers a `switch` gene that sustains itself (self-loop) and
    drives a `target`. The view draws the graph directly (gene nodes, factor-labelled
    arrows, the latch highlighted). This is the `notes.org` co-constitution — "a program
    that writes its own next lines" — as a static call graph; whether the latch actually
    holds, at what threshold, is Strombild/Werdenfaltung's job.

11. **chromatin** (done) — the last rung, and the one that makes development
    possible. Access to DNA is *physical*: wound tight, a stretch is unreadable —
    the sequence is there and the factor's key still fits, but the door is shut.
    `chromatin <strand> : closed(a..b), …` **DECLARES** the closed regions (open is
    default). Which stretches are closed is *run-time history*, not sequence (two
    cells with identical DNA diverge because different doors are open), so it can only
    be stated. It composes with both prior rungs: `locate` still finds a pattern inside
    a closed region but flags the hit **unreachable** (struck through), and in the
    wiring graph any edge whose only promoter site is closed goes **blocked** (dashed,
    ✕). First example: `chromatin.strang` — the rung-10 circuit with the switch's
    promoter wound shut; the input edge and the self-loop latch both block, so the
    switch can't turn on *no matter what signal arrives*. History, not signal, decides
    — which is exactly why you can't skip ahead. *When* a door opens or closes is the
    cell-level tools' job (Werdenfaltung); Strangschrift states the door and shows what
    it shuts.

12. **protein maturation** (done) — the peptide off the ribosome is often a
    *precursor*; the working protein is cut out of it (often in the Golgi). `anatomy`
    now also takes a **PROTEIN** strand, with a protein vocabulary — `signal` (an
    N-terminal targeting tag, cut off), `chain` (a mature chain, kept; segments may
    carry a `label`), `propeptide` (a connecting piece cut out) — and
    `product <name> = mature(<protein>)` **COMPUTES** the cut: keep the `chain`
    segments, discard the rest. It's the **same move as splicing** (declared
    boundaries, computed cut) with one twist that earns the new `product` noun: the
    kept pieces are **separate chains**, not joined. First example:
    `insulin-maturation.strang` — preproinsulin (110 aa) → signal peptide off, B chain
    kept, C-peptide out, A chain kept; out come insulin's real **B (30 aa) and A
    (21 aa) chains**, letter for letter, with the flanking dibasic residues (R-R, K-R)
    visible as the cut signal (the peptide's `GT…AG`). What's *out of scope* stays out:
    the two chains are held together by **disulfide bonds** — a declared structure (the
    rung-6 `pair` move, for Cys-Cys), a natural next rung; glycosylation *sites* are
    locatable (rung 7) but the glycan isn't a strand; and the Golgi's routing/sorting is
    Strombild's (`golgi.strombild`), not a sequence fact.

13. **residues and variants** (done, 2026-10-06) — `residue <protein> : Y1007, Y368` and
    `variant <protein> : V617F, W439X`. Which residues matter is **DECLARED** (that Y1007
    is a phosphorylation site is mechanism, not sequence); that the letter is really there
    is **COMPUTED** — a mismatch names what *is* there and the nearest such residue. Forced
    by Schaltwerk, whose agents' sites were being typed from papers: a new exporter,
    `strangschrift-schalt.js`, writes Schaltwerk `agent` lines from a `.strang` (S/T/Y →
    `{-, P}`; missense → `{ref, alt}`; nonsense → a second, shorter agent). First example:
    `jak2-sites.strang` — JAK2, EpoR and STAT5A from UniProt, letter for letter. The check
    paid at once: the receptor's "Y343"/"Y429" of the literature are the mouse receptor's
    mature-chain numbers; in the human precursor they are Y368 and Y454 (ask for Y343 and
    the language says Q, not Y). Numbering is the strand's own; `residue` on a `product`
    (mature-chain numbering) is a natural next step, not yet forced.

14. **present — the factor arrives** (done, 2026-10-06) — `present <factor> = <n>`.
    `locate` says where a factor *can* dock and `wire` who *can* regulate whom; neither says
    the factor exists. A transcription factor is *made* — a STAT5 pair is the product of
    sixteen molecular events, which is Schaltwerk's level — so presence is run-time history,
    like chromatin, and can only be **DECLARED** here. Schaltwerk computes it and exports the
    line (`node schaltwerk-strang.js <model> <run>`); you paste it. `present X = 0` marks
    each of X's located hits and wiring edges **absent** (dotted ink, ∅, an empty input dot):
    the site is found, the promoter is open, and nobody is holding the key. Applied in a
    post-pass, so order of declaration does not matter. First example: `stat5-target.strang`
    — a toy promoter with two GAS elements (TTCNNNGAA), STAT5pair as an external input, and
    the pasted block from the healthy pathway. Tests on both sides regenerate the block.

15. **group — the atom level** (done, 2026-11-11) — `group phosphate : [O-]P(=O)([O-])[O-]`.
    The level *below* the nucleotide, and the first rung added because a **word** needed it
    rather than because a sequence did: `Glossary`'s phosphate card could say what a
    phosphate *does* and had no way to show what it *is*.

    **The tool had already been counting this.** `strangschrift-sperrwerk.js` sums
    `C10H14N5O6P` per deoxyadenosine monophosphate, and the `P` in that string is the
    backbone phosphate that joins one letter of DNA to the next. A formula says *how many*
    atoms; it cannot say *which is joined to which*, and so for fourteen rungs the
    commonest phosphate in a cell was present, summed, tested against published values —
    and unseeable.

    **The right-hand side is SMILES, which is borrowed and not minted.** It is the standard
    line notation for a molecule, it is text, and it resolves: paste
    `[O-]P(=O)([O-])[O-]` into PubChem and it comes back as phosphate. Same rule as
    Nordstern's `mondo:` — a parallel namespace would buy nothing but a mapping burden.

    **All of it is COMPUTED, and that claim is the interesting part.** Elements, bonds and
    formal charges are read out of the notation the way a codon is read out of a sequence;
    formula and net charge are arithmetic over them; the 2-D positions come from a layout.
    A reader may reasonably ask why that last one is not DECLARED like a fold, and the
    answer is the line this rung draws: **a skeletal diagram is not a structure
    prediction.** Its angles are a drawing convention, not a claim about where the atoms
    are — which is why phosphate comes out as the flat four-oxygen cross every textbook
    prints while the molecule is a tetrahedron. The card says that in as many words, under
    the row. Predicting a *fold* remains AlphaFold's job and remains declared.

    **The check that makes it honest: valence closes, and no hydrogen is invented.** Every
    atom's bond orders plus its written hydrogens must equal one of the element's
    capacities, shifted by its charge (O⁻ bonds once, N⁺ four times, phosphorus three or
    five). `group x : CO` is refused naming both atoms and telling you which hydrogens are
    missing. Silently adding them is exactly the plausible guess this family refuses
    everywhere else — the sibling of Schaltwerk's *a phosphate from nothing is an error*.

    **Drawn in CPK**, the Jmol convention every molecular viewer uses — oxygen red,
    phosphorus orange, nitrogen blue, carbon dark — nudged just enough to sit on paper.
    This is a deliberate break with the family's per-*base* palette (A teal, C water,
    G gold): the colours are per-**atom** here, and recognisability outside this repo is
    worth more than internal consistency, because a reader who learns red-is-oxygen here
    reads it the same way in PyMOL.

    **On charges, and a rule it does NOT break.** This repo's Sperrwerk export says *charge
    is NEVER emitted*, because the net charge of a macromolecule at pH 7 is pKa-dependent —
    an estimate, not a count. That rule stands and the export is untouched. A **formal**
    charge in a structure diagram is a different claim: it is bookkeeping over the notation,
    exact and checkable, which is why it can be drawn. What the card cannot tell you is the
    *species present at a given pH* — free phosphate at pH 7.4 is mostly HPO₄²⁻, not the
    PO₄³⁻ drawn here. `phosphate.strang` carries both the free ion and the ester for that
    reason: the ester's 2− is what actually sits on a phosphorylated serine, and it is the
    whole reason the mark is readable.

    **Refused, by name rather than by silence:** rings (`C1CC…`) and aromatic lower-case,
    because the layout is a tree; and any element outside `H B C N O P S F Cl Br I`.

Next gaps each rung is expected to expose:
- **residue on a product** — literature numbers often count from the mature N-terminus;
  declaring sites on `mature(...)` output would make that convention explicit.
- **the codon under the residue** — `V617F` at the protein level is c.1849G>T at the DNA
  level; `diff`/`apply` (roadmap) would compute the protein variant from the gene.
- **rings, and then a nucleotide drawn whole** (rung 15 follow-on) — the layout is a
  tree, so a ring closure is refused. Add ring perception and a nucleotide card could
  finally draw its three parts: base, sugar, phosphate. Today it draws the base's ring
  system correctly — a pyrimidine as one 6-ring, a purine as a fused 6+5 — and stops
  there, which is a third of the molecule, and the phosphate that makes a strand a strand
  rather than a pile of letters is the part missing.
- **a group ON a residue** — `residue <protein> : Y1007` names a site and rung 15 draws a
  phosphate; nothing joins them. Saying *this group sits on that residue* is the obvious
  next link, and it is also where Schaltwerk's `{-, P}` site states would finally have a
  picture of what the `P` is.
- **disulfide structure** — Cys-Cys bonds within/between chains, holding a mature
  product together (insulin A-B). The rung-6 `pair`/`structure` move applied to a
  peptide/product — the natural sequel to rung 12.
- **frame** — `frame(seq, n)` + a raw (non-scanning) translate, for forcing a
  reading frame or scanning all three (deferred until a model needs it).
- **fold(rna)** — computed structure prediction (see rung 6): compute the fold even
  if crudely, badge it "predicted", keep the engine method named + swappable.
- **cds region + more anatomy** (rung 9 follow-on) — `cds` alongside the shipped
  `promoter`/`utr`/`exon`/`intron`, to name the coding stretch explicitly rather than
  leaning on translate's AUG..stop scan. (An intragenic-enhancer example would test a
  site addressing to a non-promoter region.)
- **alternative splicing** (rung 8 follow-on) — one pre-mRNA, several mature mRNAs by
  choosing which exons to keep. A *choice*, so it lives in composition, not a flag.
## Language reference (rungs 1–15)

```
group <name> : <SMILES>             # rung 15: the atom level. COMPUTED from the notation —
                                    #   atoms, bonds, formal charges, formula, net charge, 2-D layout.
                                    #   Valence must close; no hydrogens are invented.
                                    #   No rings yet, no aromatics; CPK colours, charges drawn.
nucleotide <letter>                 # name a canonical base; A C G T (DNA) or U (RNA)
amino <letter>                      # name one of the 20 amino acids by 1-letter code; the
                                    #   card view draws the shared backbone + a class-coloured R-group
dna <name> = <sequence>             # a typed strand spelled from A C G T
rna <name> = <sequence>             # a typed strand spelled from A C G U
protein <name> = <sequence>         # a peptide, spelled in the 20 amino-acid codes
dna|rna|protein <name> = <fn>(<strand>)   # a function over a strand. calls NEST,
                                    #   e.g. transcribe(complement(template)) — each
                                    #   layer is type-checked in → out:
                                    #   complement | reverse | reverse_complement  (nucleic)
                                    #   transcribe                                 (DNA -> RNA, T->U)
                                    #   translate                                  (RNA -> protein, AUG..stop)
                                    #   splice                                     (remove declared introns; needs an anatomy)
structure <name> = pair(<strand>, "<dot-bracket>")   # DECLARED nucleic fold: state the
                                    #   base pairs in ( ) and . ; drawn as a claim, and each
                                    #   asserted pair is checked as a real base pair
structure <name> = shape(<protein>, "<H/E/C string>")   # DECLARED protein secondary
                                    #   structure: H helix / E strand / C coil, one per residue
                                    #   (lenient on DSSP); the chain view draws the cartoon
cleave <strand> after <n>           # DECLARED self-cleavage: the scissile bond is 3′ of
                                    #   base n (1-based). The fold view animates fold→cut.
motif <name> = <IUPAC pattern>      # a short DNA binding consensus. IUPAC codes (COMPUTED):
                                    #   A C G T + R Y S W K M B D H V N (W = A/T, N = any)
factor <name> recognizes <motif> [from <gene>]    # DECLARED: a TF grips this motif
                                    #   (a lock-and-key shape match — you state it). `from <gene>`
                                    #   names the gene that makes it — the produces edge (rung 10).
sites <name> = locate(<motif|factor>, <strand>)   # COMPUTED: every hit of the pattern in
                                    #   a DNA strand (the grep); overlaps included. Says WHERE
                                    #   it can dock — not occupancy, not that the gene fires.
anatomy <strand> : promoter(a..b), utr(c..d), exon(e..f), intron(g..h), …
                                    # DECLARED gene anatomy: each base is exactly one kind
                                    #   (1-based, inclusive; unnamed = exon). Flows through transcribe.
                                    #   splice(<strand>) yields the mature message — drops introns AND
                                    #   the (untranscribed) promoter, keeps UTRs/exons. A located
                                    #   `sites` result on an annotated strand tags each hit's region
                                    #   (its ADDRESS — e.g. "in promoter").
circuit <name> = wire(<gene>, <gene>, …)   # rung 10: the regulatory wiring graph. Nodes are
                                    #   genes; edge A→B = A's product (a `… from A` factor) binds a
                                    #   motif in B's promoter. Self-loop = autoregulation (the latch).
chromatin <strand> : closed(a..b), …   # rung 11: DECLARED closed (inaccessible) regions. locate
                                    #   still finds a pattern inside but marks the hit unreachable;
                                    #   a wiring edge whose only promoter site is closed is blocked.
anatomy <protein> : signal(a..b), chain(c..d, label), propeptide(e..f), …   # rung 12: a
                                    #   precursor peptide's segments (protein vocabulary; labels optional)
product <name> = mature(<protein>)  # rung 12: cut the precursor to its mature chain(s) — keep the
                                    #   chain segments (separate chains), discard signal/propeptides.
residue <protein> : Y1007, Y368, …  # rung 13: DECLARED residues of interest; each is CHECKED — the
                                    #   letter must be at that position (strand's own numbering).
variant <protein> : V617F, W439X    # rung 13: DECLARED variants, missense (V617F) or nonsense (W439X
                                    #   or W439*); the reference letter is checked. Exported to
                                    #   Schaltwerk by strangschrift-schalt.js.
present <factor> = <n>              # rung 14: DECLARED presence (history; Schaltwerk exports it).
                                    #   0 marks the factor's hits and wiring edges ABSENT.
# ...                               # comment to end of line
```

Case-insensitive (FASTA convention); whitespace inside a sequence is ignored.
Strands are evaluated at parse time (the COMPUTED register is pure), so the model
carries each strand's resolved sequence. The declared polymer of a `complement`
result must match its source. Unknown bases/keywords, illegal letters for a
polymer, unknown strand references, and malformed lines are flagged with a line
number; a bad line never sinks the good ones.

## Design language

Shares the light **engineering-paper** theme with the rest of the family:
paper `#f7f2e6`, ink `#22304a`, with one colour per base (A teal, C water,
G gold, T vermilion, U violet). Fraunces (italic headings) + IBM Plex Mono.
The glyph encodes real chemistry: a pyrimidine is one 6-ring, a purine a 6-ring
fused to a 5-ring (drawn as two rings) — bicyclic vs monocyclic, made visible.
