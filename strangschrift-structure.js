/* =====================================================================
 * STRANGSCHRIFT — secondary-structure view (the DECLARED register, drawn)
 *
 * A THIRD renderer (after the 2D cards and the 3D helix), for `structure`
 * declarations. It draws a nucleic strand folded onto itself in the classic
 * RNA secondary-structure style: backbone bent through loops, base pairs as
 * rungs across stems, the recognizable shape of a fold. This is where RNA's
 * homoiconicity becomes visible — the same string that is the message folds
 * into a machine, and the fold is drawn from the base pairs the strand makes
 * with ITSELF.
 *
 * Honesty: the fold shown is DECLARED (you stated the dot-bracket), so the view
 * labels it a claim, never ground truth. A `fold(strand)` COMPUTED prediction is
 * the later sibling; it will reuse this exact layout + renderer but wear a
 * "predicted" badge instead of "declared".
 *
 * Two layers, split so the geometry is testable without a browser:
 *   • PURE — layoutStructure(seq, pairs): a radial layout (nested loops as
 *            circles, stems as straight ladders). No THREE, no DOM. Returns
 *            {x,y} per base; the tests exercise it in Node.
 *   • VIEW — createFoldView(): canvas renderer over the pure layout, paper theme.
 *
 * UMD-wrapped like the rest: window.Strangschrift2D in the browser, require() in
 * Node (the pure layout is dependency-free).
 * ===================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Strangschrift2D = api;
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

/* ---------------------------------------------------------------------
 * PURE: radial secondary-structure layout.
 * A nested structure is a tree of loops joined by stems. We draw it with the
 * standard rules: a STEM is a straight ladder (paired bases stacked BL apart,
 * PAIR_W across); a LOOP places its boundary bases on a circle sized to hold
 * them, and each child stem grows radially outward from that circle. The
 * exterior (unpaired 5'/3' tails + top-level stems) runs along a baseline.
 * Coordinates are in abstract units, +y = "up" (the renderer flips for canvas).
 * Returns { nodes:[{i,letter,x,y,paired}], pairs, bbox }.
 * ------------------------------------------------------------------- */
const BL = 1.0;        // backbone bond length (adjacent bases)
const PAIR_W = 1.15;   // width across a base pair (the rung / ladder width)

// Radius of the circle on which a loop's vertices sit, given each boundary edge's
// true length (backbone step or the wider stem-crossing). We want the edges to
// wrap exactly once: Σ 2·asin(Lₖ/2R) = 2π. That's monotonic in R, so bisect. This
// is what makes stems splay evenly and gives every step the same backbone spacing.
function solveLoopRadius(lengths) {
  const maxL = Math.max.apply(null, lengths);
  const Rmin = maxL / 2 + 1e-6;
  const f = R => lengths.reduce((s, L) => s + 2 * Math.asin(Math.min(1, L / (2 * R))), 0) - 2 * Math.PI;
  if (f(Rmin) <= 0) return { R: Rmin, clamped: true };   // too few/short edges to wrap: caller normalises
  let lo = Rmin, hi = Rmin * 2;
  while (f(hi) > 0) hi *= 2;
  for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return { R: (lo + hi) / 2, clamped: false };
}

function layoutStructure(seq, pairs, opts) {
  const n = seq.length;
  const o = Object.assign({ bond: BL, pairW: PAIR_W }, opts || {});
  const bl = o.bond, pw = o.pairW;
  const pt = new Array(n).fill(-1);
  for (const [i, j] of pairs) { pt[i] = j; pt[j] = i; }
  const pos = new Array(n);

  // place pair (i,j) so its rung is centered at (cx,cy), then continue inward.
  // (ux,uy) = unit axis pointing INTO the fold (toward deeper nesting).
  function stem(i, j, cx, cy, ux, uy, sgn) {
    const px = -uy, py = ux;                       // rung direction (perpendicular)
    pos[i] = { x: cx + sgn * px * pw / 2, y: cy + sgn * py * pw / 2 };
    pos[j] = { x: cx - sgn * px * pw / 2, y: cy - sgn * py * pw / 2 };
    if (pt[i + 1] === j - 1 && i + 1 < j - 1) {     // stacked pair → extend the ladder
      stem(i + 1, j - 1, cx + ux * bl, cy + uy * bl, ux, uy, sgn);
    } else {
      loop(i, j, ux, uy);                           // (i,j) closes a loop
    }
  }

  // place the interior of the loop closed by pair (clI,clJ) (already positioned),
  // then grow each child stem outward. (ux,uy) = axis the closing stem came in on.
  function loop(clI, clJ, ux, uy) {
    const verts = [clI], children = [];
    let k = clI + 1;
    while (k < clJ) {
      if (pt[k] > k) { children.push([k, pt[k]]); verts.push(k); verts.push(pt[k]); k = pt[k] + 1; }
      else { verts.push(k); k++; }
    }
    verts.push(clJ);
    const nv = verts.length;
    if (nv <= 2) return;                            // nothing between the closing pair

    // true length of each boundary edge (cyclic): a base-paired step is a stem
    // crossing (pw), otherwise a backbone step (bl). The closing edge clJ→clI is
    // the closing pair (pw). Size the circle so these wrap exactly once.
    const lengths = [];
    for (let t = 0; t < nv; t++) { const a = verts[t], b = verts[(t + 1) % nv]; lengths.push(pt[a] === b ? pw : bl); }
    const sol = solveLoopRadius(lengths);
    const R = sol.R;
    let angs = lengths.map(L => 2 * Math.asin(Math.min(1, L / (2 * R))));
    if (sol.clamped) { const sum = angs.reduce((s, a) => s + a, 0) || 1; angs = angs.map(a => a * 2 * Math.PI / sum); }

    // center: beyond the (already placed) closing pair, into the fold
    const half = pw / 2;
    const h = Math.sqrt(Math.max(0, R * R - half * half));
    const mx = (pos[clI].x + pos[clJ].x) / 2, my = (pos[clI].y + pos[clJ].y) / 2;
    const C = { x: mx + ux * h, y: my + uy * h };

    // walk from clI the long way (through the loop interior) placing each vertex at
    // its edge's true subtended angle — this is what evens the splay and spacing.
    const aI = Math.atan2(pos[clI].y - C.y, pos[clI].x - C.x);
    const aJ = Math.atan2(pos[clJ].y - C.y, pos[clJ].x - C.x);
    let d = aJ - aI; while (d <= -Math.PI) d += 2 * Math.PI; while (d > Math.PI) d -= 2 * Math.PI;
    const s = ((d > 0) ? d - 2 * Math.PI : d + 2 * Math.PI) >= 0 ? 1 : -1;
    let cum = 0;
    for (let t = 1; t < nv - 1; t++) {
      cum += angs[t - 1];                           // edge from verts[t-1] to verts[t]
      const ang = aI + s * cum;
      pos[verts[t]] = { x: C.x + R * Math.cos(ang), y: C.y + R * Math.sin(ang) };
    }

    // grow each child stem radially outward from the loop center. The chord between
    // a stem's two mouth bases is (by circle geometry) perpendicular to that radial,
    // so the stem leaves the loop straight — no kink.
    for (const [a, b] of children) {
      const mabx = (pos[a].x + pos[b].x) / 2, maby = (pos[a].y + pos[b].y) / 2;
      let dx = mabx - C.x, dy = maby - C.y;
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const px = -dy, py = dx;
      const sgn = ((pos[a].x - mabx) * px + (pos[a].y - maby) * py) >= 0 ? 1 : -1;
      stem(a, b, mabx, maby, dx, dy, sgn);
    }
  }

  // exterior: unpaired 5'/3' tails along a baseline; each top-level stem rises
  let x = 0;
  let k = 0;
  while (k < n) {
    if (pt[k] > k) {
      const a = k, b = pt[k];
      const cx = x + pw / 2;
      stem(a, b, cx, 0, 0, 1, 1);                   // rises in +y; a on the left
      x += pw + bl;
      k = b + 1;
    } else {
      pos[k] = { x, y: 0 };
      x += bl;
      k++;
    }
  }
  for (let i = 0; i < n; i++) if (!pos[i]) pos[i] = { x: 0, y: 0 };   // safety

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pos) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const nodes = seq.map((c, i) => ({ i, letter: c, x: pos[i].x, y: pos[i].y, paired: pt[i] >= 0 }));
  return { nodes, pairs: pairs.map(p => p.slice()), bbox: { minX, minY, maxX, maxY }, pt };
}

/* ---------------------------------------------------------------------
 * VIEW: the canvas fold drawing (browser). Paper theme, matches the family.
 * Simple pan (drag) + zoom (wheel) over a fit-to-canvas base transform.
 * ------------------------------------------------------------------- */
const PAPER = "#fbf8ef", INK = "#22304a", INK_SOFT = "rgba(34,48,74,0.55)";
const BASE_COLOR = { A: "#1f7a6d", C: "#3d7fa6", G: "#b98a1d", T: "#c8451f", U: "#7a5ea6" };
const BACKBONE = "rgba(34,48,74,0.35)";
const BOND = "#8f9488";
const NONCANON = "#c8451f";      // a declared pair that isn't a real base pair

function isCanonical(a, b, polymer) {
  const s = String(a).toUpperCase() + String(b).toUpperCase();
  const set = polymer === "DNA"
    ? new Set(["AT", "TA", "GC", "CG"])
    : new Set(["AU", "UA", "GC", "CG", "GU", "UG"]);
  return set.has(s);
}

// hydrogen bonds holding a pair: 3 for G·C, 2 for A·U / A·T / G·U — the real counts
// the 2D card view already draws, echoed here as 2-vs-3 ticks across each rung.
function bondCount(a, b) {
  const s = new Set([String(a).toUpperCase(), String(b).toUpperCase()]);
  return (s.has("G") && s.has("C")) ? 3 : 2;
}

function createFoldView(refs) {
  const canvas = refs.canvas;
  const ctx = canvas.getContext("2d");
  const onStatus = refs.onStatus || (() => {});
  let structure = null, layout = null;
  let startNodes = null;                            // the extended-strand start of the fold-in
  let userScale = 1, userPanX = 0, userPanY = 0;
  let anim = null, raf = 0;                          // fold-in animation state
  let pendingCleave = null, cleaveDone = null;       // declared self-cleavage site
  const autoplay = refs.autoplay !== false;

  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = t => (t < 0.5) ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // the "pure data" start: the strand as a flat row of bases (a tape of letters).
  // the fold-in tweens from this to the folded layout — data becoming a machine.
  function extendedNodes(seq) {
    return seq.map((c, i) => ({ i, letter: c, x: i * BL, y: 0, paired: false }));
  }

  function load(structModel, cleavage) {
    cancelAnimationFrame(raf); anim = null; cleaveDone = null;
    pendingCleave = cleavage || null;               // { after0 } — the scissile bond, or null
    structure = structModel;                        // { seq, pairs, polymer, name, register, dotbracket }
    if (!structure || !structure.seq || !structure.seq.length) {
      layout = null;
      onStatus({ ok: false, title: "no structure to draw", detail: "declare one with  structure s = pair(<strand>, \"<dot-bracket>\")" });
      draw();
      return;
    }
    layout = layoutStructure(structure.seq, structure.pairs);
    startNodes = extendedNodes(structure.seq);
    userScale = 1; userPanX = 0; userPanY = 0;
    const np = structure.pairs.length;
    const nonCanon = structure.pairs.filter(([a, b]) => !isCanonical(structure.seq[a], structure.seq[b], structure.polymer)).length;
    onStatus({
      ok: true,
      title: (structure.register === "declared" ? "declared fold — your claim, drawn (not predicted)" : "fold"),
      detail: structure.seq.length + " nt · " + np + " base pair" + (np === 1 ? "" : "s") +
              (nonCanon ? " · " + nonCanon + " non-canonical (flagged red)" : "") +
              " · the strand paired with itself",
    });
    if (autoplay) play(); else draw();
  }

  function bboxOf(nodes) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y); }
    return { minX, minY, maxX, maxY };
  }

  // fit a bounding box to the canvas; `useUser` folds in the pan/zoom (static mode only)
  function fitFor(b, W, H, useUser) {
    const bw = Math.max(1e-3, b.maxX - b.minX);
    const bh = Math.max(1e-3, b.maxY - b.minY);
    const pad = 46;
    const s = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh) * (useUser ? userScale : 1);
    const ox = (W - bw * s) / 2 + (useUser ? userPanX : 0);
    const oy = (H - bh * s) / 2 + (useUser ? userPanY : 0);
    return { s, X: x => ox + (x - b.minX) * s, Y: y => H - (oy + (y - b.minY) * s) };  // flip: +y up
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

  // a copy of nodes with the two cut-adjacent bases pushed apart, opening a nick.
  // (the products stay held together by the stems — we only open the severed bond.)
  function nickedNodes(nodes, after0, cut) {
    const out = nodes.map(n => ({ i: n.i, letter: n.letter, x: n.x, y: n.y }));
    const a = after0, b = a + 1;
    let dx = out[b].x - out[a].x, dy = out[b].y - out[a].y;
    const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const gap = 0.85 * cut;
    out[a].x -= dx * gap; out[a].y -= dy * gap;
    out[b].x += dx * gap; out[b].y += dy * gap;
    return out;
  }

  // draw a set of nodes with transform T. rungAlpha(a,b) sets each pair's opacity
  // (fold-in: a rung fades in as its bases meet). fx = { cutAfter, cut, flash } drives
  // the self-cleavage: skip the severed backbone bond, glow it just before, ring the
  // two new ends.
  function render(nodes, T, rungAlpha, fx) {
    const baseR = Math.max(6, Math.min(16, T.s * 0.26));
    const cutAfter = (fx && fx.cut > 0) ? fx.cutAfter : -1;
    const P = nodes.map(nd => ({ x: T.X(nd.x), y: T.Y(nd.y) }));

    // backbone — a smooth Catmull-Rom curve through the bases (the classic look),
    // broken at the severed bond.
    ctx.strokeStyle = BACKBONE; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < P.length - 1; i++) {
      if (i === cutAfter) { pen = false; continue; }          // leave the gap at the cut
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || P[i + 1];
      if (!pen) { ctx.moveTo(p1.x, p1.y); pen = true; }
      ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6,
                        p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
    ctx.stroke(); ctx.lineCap = "butt";

    // base pairs — 2-vs-3 hydrogen-bond ticks across the rung (echoing the chemistry);
    // a non-canonical declared pair stays a single dashed red line (the flag).
    for (const [a, b] of layout.pairs) {
      const al = rungAlpha ? rungAlpha(a, b) : 1;
      if (al <= 0.01) continue;
      ctx.globalAlpha = al;
      const canon = isCanonical(structure.seq[a], structure.seq[b], structure.polymer);
      const pa = P[a], pb = P[b];
      const dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;      // along-bond + perpendicular
      if (!canon) {
        ctx.strokeStyle = NONCANON; ctx.lineWidth = 2.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(pa.x + ux * baseR, pa.y + uy * baseR); ctx.lineTo(pb.x - ux * baseR, pb.y - uy * baseR); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const bonds = bondCount(structure.seq[a], structure.seq[b]);
        const sA = baseR, sB = L - baseR;                     // span the gap between the two base circles
        const spread = Math.min(2.6, (sB - sA) * 0.9);
        ctx.strokeStyle = BOND; ctx.lineWidth = 2.1;
        for (let kk = 0; kk < bonds; kk++) {
          const o = (kk - (bonds - 1) / 2) * spread;
          ctx.beginPath();
          ctx.moveTo(pa.x + ux * sA + nx * o, pa.y + uy * sA + ny * o);
          ctx.lineTo(pa.x + ux * sB + nx * o, pa.y + uy * sB + ny * o);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;

    // the scissile bond glowing, just before it is cut
    if (fx && fx.flash > 0.01) {
      const a = fx.cutAfter, b = a + 1;
      ctx.globalAlpha = fx.flash; ctx.strokeStyle = NONCANON; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(T.X(nodes[a].x), T.Y(nodes[a].y)); ctx.lineTo(T.X(nodes[b].x), T.Y(nodes[b].y)); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineCap = "butt";
    }

    ctx.font = `600 ${Math.round(baseR * 1.05)}px 'IBM Plex Mono', ui-monospace, monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const nd of nodes) {
      const px = T.X(nd.x), py = T.Y(nd.y);
      ctx.beginPath(); ctx.arc(px, py, baseR, 0, Math.PI * 2);
      ctx.fillStyle = BASE_COLOR[nd.letter] || INK; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fillText(nd.letter, px, py + 0.5);
    }

    // the two fresh ends the cut left behind — ringed red
    if (cutAfter >= 0) {
      ctx.strokeStyle = NONCANON; ctx.lineWidth = 2.5;
      for (const idx of [cutAfter, cutAfter + 1]) {
        ctx.beginPath(); ctx.arc(T.X(nodes[idx].x), T.Y(nodes[idx].y), baseR + 2.5, 0, Math.PI * 2); ctx.stroke();
      }
    }

    ctx.fillStyle = INK_SOFT; ctx.font = "600 13px 'IBM Plex Mono', ui-monospace, monospace";
    const first = nodes[0], last = nodes[nodes.length - 1];
    ctx.fillText("5′", T.X(first.x) - baseR - 10, T.Y(first.y));
    ctx.fillText("3′", T.X(last.x) + baseR + 10, T.Y(last.y));
  }

  // static draw: the finished fold (nicked, if it has already cleaved), with pan/zoom
  function draw() {
    const { W, H } = beginFrame();
    if (!layout) return;
    let nodes = layout.nodes, fx = null;
    if (cleaveDone) {
      nodes = nickedNodes(layout.nodes, cleaveDone.after0, 1);
      fx = { cutAfter: cleaveDone.after0, cut: 1, flash: 0 };
    }
    render(nodes, fitFor(layout.bbox, W, H, true), null, fx);
  }

  // the whole show: fold in (data → machine); then, if a cleavage is declared,
  // flash the scissile bond and sever it (the machine cuts itself). Camera fits
  // the current shape each frame so it zooms in as the strand coils.
  function play() {
    if (!layout) return;
    cancelAnimationFrame(raf);
    userScale = 1; userPanX = 0; userPanY = 0;
    cleaveDone = null;
    anim = { t0: performance.now(), cleave: pendingCleave };
    raf = requestAnimationFrame(tick);
  }

  const FOLD = 2600, HOLD = 500, FLASH = 850, CLEAVE = 1000;   // phase durations (ms)

  function tick() {
    const { W, H } = beginFrame();
    if (!layout || !anim) return;
    const e = performance.now() - anim.t0;
    const cl = anim.cleave;                          // { after0 } or null
    const total = cl ? (FOLD + HOLD + FLASH + CLEAVE) : FOLD;

    const foldP = Math.min(1, e / FOLD);
    const pe = easeInOut(foldP);
    let cur = layout.nodes.map((tn, i) => ({
      i, letter: tn.letter,
      x: lerp(startNodes[i].x, tn.x, pe),
      y: lerp(startNodes[i].y, tn.y, pe),
    }));

    let fx = null;
    if (cl && e > FOLD + HOLD) {
      const fe = e - FOLD - HOLD;
      let flash = 0, cut = 0;
      if (fe < FLASH) flash = 0.55 + 0.45 * Math.abs(Math.sin(fe / 90));   // throb before the cut
      else cut = easeInOut(Math.min(1, (fe - FLASH) / CLEAVE));            // then sever + open the nick
      if (cut > 0) cur = nickedNodes(cur, cl.after0, cut);
      fx = { cutAfter: cl.after0, cut, flash };
    }

    const rungAlpha = foldP < 1 ? (a, b) => {
      const d = Math.hypot(cur[a].x - cur[b].x, cur[a].y - cur[b].y);
      const sd = Math.hypot(startNodes[a].x - startNodes[b].x, startNodes[a].y - startNodes[b].y);
      const frac = (d - PAIR_W) / Math.max(1e-3, sd - PAIR_W);   // 1 far → 0 closed
      return Math.max(0, Math.min(1, 1 - frac));
    } : null;

    render(cur, fitFor(bboxOf(cur), W, H, false), rungAlpha, fx);

    if (e < total) raf = requestAnimationFrame(tick);
    else {
      anim = null;
      if (cl) {
        cleaveDone = { after0: cl.after0 };
        onStatus({ ok: true, title: "cut — the strand cleaved its own backbone",
          detail: "the same strand was enzyme and substrate · the two products stay clipped together by the paired stems · illustration, not a chemistry simulation" });
      }
      draw();
    }
  }

  // interaction: drag to pan, wheel to zoom (only meaningful once the fold is placed)
  let dragging = false, lx = 0, ly = 0;
  canvas.style.touchAction = "none"; canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", e => { if (anim) return; dragging = true; lx = e.clientX; ly = e.clientY; canvas.style.cursor = "grabbing"; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => { if (!dragging) return; userPanX += e.clientX - lx; userPanY += e.clientY - ly; lx = e.clientX; ly = e.clientY; draw(); });
  const end = e => { dragging = false; canvas.style.cursor = "grab"; try { canvas.releasePointerCapture(e.pointerId); } catch (_) {} };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("wheel", e => { if (anim) return; e.preventDefault(); userScale = Math.max(0.4, Math.min(6, userScale * (1 - Math.sign(e.deltaY) * 0.1))); draw(); }, { passive: false });

  const onResize = () => { if (!anim) draw(); };   // during the animation, tick() already re-reads size
  const ro = (typeof ResizeObserver !== "undefined") ? new ResizeObserver(onResize) : null;
  if (ro) ro.observe(canvas); else window.addEventListener("resize", onResize);

  return {
    load,
    play,                                            // (re)run the fold-in
    resetView() { cancelAnimationFrame(raf); anim = null; userScale = 1; userPanX = 0; userPanY = 0; draw(); },
    redraw: draw,
    dispose() { cancelAnimationFrame(raf); if (ro) ro.disconnect(); else window.removeEventListener("resize", onResize); },
  };
}

return { layoutStructure, createFoldView, isCanonical, BASE_COLOR };
});
