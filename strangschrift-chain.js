/* =====================================================================
 * STRANGSCHRIFT — protein CHAIN view (the COMPUTED register, drawn)
 *
 * A fourth renderer (after the 2D cards, the 3D helix, and the RNA fold), for a
 * `protein` strand. It draws the peptide as what it actually is: ONE continuous
 * backbone with the amino acids strung along it — beads on a string — laid out as
 * a serpentine so a long chain fits the frame, each bead coloured by its side-chain
 * CLASS (hydrophobic / polar / acidic / basic). "Backbone, backbone, backbone, all
 * the way down," with the variable R-groups shown as colour.
 *
 * The honesty this view is built around (the whole reason it exists): it shows two
 * things truthfully and refuses the third.
 *   • the CHAIN — computed, real. It genuinely is one strand of amino acids.
 *   • the fold-DRIVING chemistry — computed, real. The pattern of hydrophobic vs
 *     water-loving residues along the chain is exactly what makes it fold (the
 *     hydrophobic ones tuck inward). That pattern is the colour.
 *   • the FOLD itself — NOT shown. Predicting the 3-D shape from the sequence was a
 *     grand challenge until AlphaFold; Strangschrift will not fake it. A DECLARED
 *     fold (secondary structure, contacts) is the honest next view, not this one.
 *
 * Two layers, split so the geometry is testable without a browser:
 *   • PURE — layoutChain(n, cols, opts): a serpentine of n beads. No DOM. Returns
 *            {x,y} per residue; the tests exercise it in Node.
 *   • VIEW — createChainView(): canvas renderer over the pure layout, paper theme.
 *
 * UMD-wrapped like the rest: window.StrangschriftChain in the browser, require() in
 * Node (the pure layout is dependency-free).
 * ===================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StrangschriftChain = api;
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

/* ---------------------------------------------------------------------
 * PURE: the serpentine backbone layout.
 * n residues laid on a boustrophedon (snake) grid: row 0 runs left→right, row 1
 * right→left, and so on, so the last bead of a row sits directly above the first
 * of the next — the connecting bond is a clean vertical hairpin turn, and the whole
 * thing reads as one unbroken strand folded to fit. `cols` is chosen by the caller
 * (from the canvas aspect); this just places the beads. +y is "down" here (row 0 on
 * top); the renderer maps straight to canvas. Returns { nodes:[{i,x,y}], bbox, cols }.
 * ------------------------------------------------------------------- */
function layoutChain(n, cols, opts) {
  const o = Object.assign({ step: 1.0, rowGap: 2.2 }, opts || {});
  const c = Math.max(1, cols | 0);
  const nodes = new Array(n);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / c), inRow = i % c;
    const col = (row % 2 === 0) ? inRow : (c - 1 - inRow);   // snake: reverse odd rows
    const x = col * o.step, y = row * o.rowGap;
    nodes[i] = { i, x, y };
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (!n) { minX = minY = maxX = maxY = 0; }
  return { nodes, cols: c, bbox: { minX, minY, maxX, maxY } };
}

// pick a column count so the serpentine block roughly matches the canvas aspect —
// wide canvas → more columns per row. Bounded so it's neither a single line nor a
// pixel grid. Pure (no DOM), so the tests can pin it.
function columnsFor(n, aspect, opts) {
  const o = Object.assign({ step: 1.0, rowGap: 2.2, min: 6, max: 44 }, opts || {});
  if (n <= 1) return 1;
  // want (cols·step)/(rows·rowGap) ≈ aspect, rows ≈ n/cols → cols ≈ √(n·rowGap·aspect/step)
  const cols = Math.round(Math.sqrt(n * o.rowGap * Math.max(0.2, aspect) / o.step));
  return Math.max(o.min, Math.min(o.max, Math.min(n, cols)));
}

/* ---------------------------------------------------------------------
 * VIEW: the canvas chain drawing (browser). Paper theme, matches the family.
 * ------------------------------------------------------------------- */
const PAPER = "#fbf8ef", INK = "#22304a", INK_SOFT = "rgba(34,48,74,0.55)", INK_FAINT = "rgba(34,48,74,0.16)";
// one colour per side-chain CLASS — the honest 4-way grouping (same as the card
// view). Hydrophobic (gold) is the fold-driving one: it hides from water.
const AA_CLASS_COLOR = { hydrophobic: "#b98a1d", polar: "#1f7a6d", acidic: "#c8451f", basic: "#3d7fa6" };
const CLASS_ORDER = ["hydrophobic", "polar", "acidic", "basic"];
// the DECLARED secondary-structure view: one colour per element (classic cartoon —
// warm helix, cool sheet, faint coil). helix is drawn as an undulating ribbon, sheet
// as an arrow, coil as the thin backbone.
const SS_COLOR = { helix: "#c8451f", strand: "#3d7fa6", coil: "rgba(34,48,74,0.5)" };
const SS_LABEL = { helix: "helix", strand: "sheet", coil: "coil" };

// group a per-residue element array into contiguous runs [{ el, a, b }] (inclusive).
function ssRuns(ss) {
  const runs = [];
  for (let i = 0; i < ss.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.el === ss[i]) last.b = i; else runs.push({ el: ss[i], a: i, b: i });
  }
  return runs;
}

function createChainView(refs) {
  const S = refs.core || (typeof require !== "undefined" ? require("./strangschrift.js") : root.Strangschrift);
  const canvas = refs.canvas;
  const ctx = canvas.getContext("2d");
  const onStatus = refs.onStatus || (() => {});
  const autoplay = refs.autoplay !== false;
  let strand = null, layout = null, cols = 1, ss = null;
  let userScale = 1, userPanX = 0, userPanY = 0;
  let progress = 1, raf = 0, playing = false;

  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const classOf = letter => { const a = S.aminoAcid(letter); return a ? a.class : null; };
  const colorOf = letter => AA_CLASS_COLOR[classOf(letter)] || INK;

  function load(protein, structure) {
    cancelAnimationFrame(raf); playing = false;
    strand = protein && protein.seq && protein.seq.length ? protein : null;
    userScale = 1; userPanX = 0; userPanY = 0;
    // a DECLARED secondary structure switches this into the fold view (helix/sheet/coil)
    ss = (structure && structure.kind === "secondary" && structure.ss &&
          strand && structure.strand === strand.name && structure.ss.length === strand.seq.length)
      ? structure.ss.slice() : null;
    if (!strand) {
      layout = null;
      onStatus({ ok: false, title: "no protein to draw", detail: "declare one with  protein p = MAFGC…" });
      draw();
      return;
    }
    const W = canvas.clientWidth || 800, H = canvas.clientHeight || 500;
    cols = columnsFor(strand.seq.length, (W - 92) / (H - 92));
    layout = layoutChain(strand.seq.length, cols);
    if (ss) {
      const runs = ssRuns(ss);
      const nH = runs.filter(r => r.el === "helix").length, nE = runs.filter(r => r.el === "strand").length;
      onStatus({
        ok: true, mode: "fold",
        title: "declared secondary structure — your claim, drawn (not predicted)",
        detail: nH + (nH === 1 ? " helix" : " helices") + " · " + nE + " strand" + (nE === 1 ? "" : "s") +
                " · laid out in sequence order. Which parts are helix or sheet is DECLARED (you stated it, " +
                "e.g. from a solved structure) — the tool draws the claim. Their 3-D packing is not shown; that's the fold.",
      });
    } else {
      const nph = strand.seq.reduce((k, ch) => k + (classOf(ch) === "hydrophobic" ? 1 : 0), 0);
      onStatus({
        ok: true, mode: "chain",
        title: "the chain — computed, real (the fold is not)",
        detail: strand.seq.length + " amino acids · one backbone · coloured by side-chain class. " +
                nph + " are hydrophobic (gold) — the ones that tuck inward and drive the fold. " +
                "The 3-D shape it collapses into isn't shown: that's AlphaFold's problem, not ours.",
      });
    }
    if (autoplay) play(); else { progress = 1; draw(); }
  }

  function play() {
    cancelAnimationFrame(raf);
    const dur = Math.min(1600, 350 + strand.seq.length * 3);   // thread in N→C, longer chains take longer
    const t0 = performance.now();
    playing = true;
    const tick = now => {
      progress = Math.min(1, (now - t0) / dur);
      draw();
      if (progress < 1) raf = requestAnimationFrame(tick);
      else playing = false;
    };
    raf = requestAnimationFrame(tick);
  }

  function beginFrame() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) {
      canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    return { W, H };
  }

  // fit the layout bbox into the canvas, folding in pan/zoom
  function fitFor(b, W, H) {
    const pad = 50;
    const bw = Math.max(1e-3, b.maxX - b.minX), bh = Math.max(1e-3, b.maxY - b.minY);
    const s = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh) * userScale;
    const ox = (W - bw * s) / 2 + userPanX, oy = (H - bh * s) / 2 + userPanY;
    return { s, X: x => ox + (x - b.minX) * s, Y: y => oy + (y - b.minY) * s };
  }

  const pt = (i, T, nodes) => ({ x: T.X(nodes[i].x), y: T.Y(nodes[i].y) });
  function dirAt(i, a, b, T, nodes) {                 // local backbone direction at residue i, clamped to its run
    const p0 = pt(Math.max(a, i - 1), T, nodes), p1 = pt(Math.min(b, i + 1), T, nodes);
    const dx = p1.x - p0.x, dy = p1.y - p0.y, L = Math.hypot(dx, dy) || 1;
    return { x: dx / L, y: dy / L };
  }

  // rung: draw the DECLARED secondary structure along the backbone — helix as an
  // undulating ribbon, strand as an arrow, coil left as the thin backbone line.
  function drawFoldRibbons(T, shown, beadR, nodes) {
    ctx.lineJoin = "round";
    for (const run of ssRuns(ss)) {
      const a = run.a, b = Math.min(run.b, shown - 1);
      if (a > b || run.el === "coil") continue;
      if (run.el === "helix") {
        ctx.lineCap = "round"; ctx.strokeStyle = SS_COLOR.helix; ctx.lineWidth = beadR * 0.85;
        ctx.beginPath();
        for (let i = a; i <= b; i++) {
          const p = pt(i, T, nodes), d = dirAt(i, run.a, run.b, T, nodes);
          const off = beadR * 0.95 * Math.sin((i - run.a) * (Math.PI * 2 / 3.6));   // ~3.6 residues per turn
          const x = p.x - d.y * off, y = p.y + d.x * off;
          if (i === a) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {                                          // strand: a flat ribbon ending in an arrowhead
        ctx.lineCap = "butt"; ctx.strokeStyle = SS_COLOR.strand; ctx.lineWidth = beadR * 1.1;
        ctx.beginPath();
        for (let i = a; i <= b; i++) { const p = pt(i, T, nodes); if (i === a) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
        ctx.stroke();
        if (b === run.b) {                              // the whole strand is revealed -> point the arrow
          const tip = pt(b, T, nodes), d = dirAt(b, run.a, run.b, T, nodes), w = beadR * 1.7, len = beadR * 2.0;
          ctx.fillStyle = SS_COLOR.strand; ctx.beginPath();
          ctx.moveTo(tip.x + d.x * len, tip.y + d.y * len);
          ctx.lineTo(tip.x - d.y * w, tip.y + d.x * w);
          ctx.lineTo(tip.x + d.y * w, tip.y - d.x * w);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }

  function drawLegend(W, H) {
    const items = ss
      ? [["helix", SS_COLOR.helix], ["sheet", SS_COLOR.strand], ["coil", "rgba(34,48,74,0.5)"]]
      : CLASS_ORDER.map(c => [c, AA_CLASS_COLOR[c]]);
    ctx.font = "600 11px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const y = H - 15, sw = 10; let x = 14;
    for (const [t, c] of items) {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + sw / 2, y, sw / 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK_SOFT; ctx.fillText(t, x + sw + 5, y);
      x += sw + 5 + ctx.measureText(t).width + 14;
    }
  }

  function draw() {
    const { W, H } = beginFrame();
    if (!layout || !strand) return;
    const n = strand.seq.length;
    const T = fitFor(layout.bbox, W, H);
    const shown = Math.max(1, Math.round(progress * n));
    const beadR = Math.max(3, Math.min(15, T.s * 0.34));
    const nodes = layout.nodes;

    // the backbone: one continuous thin stroke through every revealed bead (the coil default)
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.strokeStyle = INK_SOFT; ctx.lineWidth = Math.max(1.5, beadR * (ss ? 0.3 : 0.55));
    ctx.beginPath();
    for (let i = 0; i < shown; i++) { const x = T.X(nodes[i].x), y = T.Y(nodes[i].y); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();

    if (ss) {
      drawFoldRibbons(T, shown, beadR, nodes);
      ctx.fillStyle = "rgba(34,48,74,0.32)";           // the chain is still there, small under the cartoon
      for (let i = 0; i < shown; i++) { const x = T.X(nodes[i].x), y = T.Y(nodes[i].y); ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, beadR * 0.26), 0, Math.PI * 2); ctx.fill(); }
    } else {
      const showLetters = beadR >= 8;                   // a bead per residue, coloured by side-chain class
      for (let i = 0; i < shown; i++) {
        const x = T.X(nodes[i].x), y = T.Y(nodes[i].y), col = colorOf(strand.seq[i]);
        ctx.beginPath(); ctx.arc(x, y, beadR, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
        ctx.lineWidth = 1.25; ctx.strokeStyle = INK; ctx.stroke();
        if (showLetters) {
          ctx.fillStyle = PAPER; ctx.font = `600 ${Math.round(beadR * 1.1)}px 'IBM Plex Mono', ui-monospace, monospace`;
          ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(strand.seq[i], x, y + 0.5);
        }
      }
    }

    // N / C end labels (a protein runs N-terminus → C-terminus)
    ctx.font = "600 12px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillStyle = INK_SOFT; ctx.textBaseline = "middle";
    const n0 = nodes[0], nEnd = nodes[Math.min(shown, n) - 1];
    ctx.textAlign = "right"; ctx.fillText("N", T.X(n0.x) - beadR - 5, T.Y(n0.y));
    if (progress >= 1) { ctx.textAlign = "left"; ctx.fillText("C", T.X(nEnd.x) + beadR + 5, T.Y(nEnd.y)); }

    drawLegend(W, H);
  }

  // ---- interaction: drag to pan, wheel to zoom, resize redraws ----
  let dragging = false, lx = 0, ly = 0;
  canvas.addEventListener("mousedown", e => { dragging = true; lx = e.clientX; ly = e.clientY; });
  window.addEventListener("mouseup", () => { dragging = false; });
  window.addEventListener("mousemove", e => { if (!dragging) return; userPanX += e.clientX - lx; userPanY += e.clientY - ly; lx = e.clientX; ly = e.clientY; draw(); });
  canvas.addEventListener("wheel", e => { e.preventDefault(); userScale = Math.max(0.3, Math.min(6, userScale * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); draw(); }, { passive: false });
  window.addEventListener("resize", () => { if (strand) { const W = canvas.clientWidth || 800, H = canvas.clientHeight || 500; cols = columnsFor(strand.seq.length, (W - 92) / (H - 92)); layout = layoutChain(strand.seq.length, cols); } draw(); });

  requestAnimationFrame(draw);
  return {
    load,
    play,
    resetView() { userScale = 1; userPanX = 0; userPanY = 0; draw(); },
    get progress() { return progress; },
  };
}

return { layoutChain, columnsFor, ssRuns, createChainView, AA_CLASS_COLOR, CLASS_ORDER, SS_COLOR };
});
