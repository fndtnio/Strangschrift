/* =====================================================================
 * STRANGSCHRIFT renderer + app shell (the DOM layer)
 * Adds Strangschrift.createApp(refs). Draws each defined nucleotide as a
 * molecular card on a canvas in the paper theme, and wires editor -> validator
 * -> picture. All language knowledge lives in strangschrift.js; this file only
 * draws what the core reports. Rung 1 is static (no clock) — the "play" is
 * editing the source and watching the bases redraw.
 * ===================================================================== */
(function (root) {
"use strict";
const S = root.Strangschrift;
if (!S) throw new Error("strangschrift.js must load before strangschrift-render.js");

const PAPER = "#fbf8ef", INK = "#22304a", INK_SOFT = "rgba(34,48,74,0.55)",
      INK_FAINT = "rgba(34,48,74,0.16)";
// one colour per base, from the paper palette (+ a violet for U)
const BASE_COLOR = { A: "#1f7a6d", C: "#3d7fa6", G: "#b98a1d", T: "#c8451f", U: "#7a5ea6" };
// amino acids are coloured by side-chain CLASS, not 20 arbitrary hues — an honest
// grouping, and the first hint of what makes a protein fold.
const AA_CLASS_COLOR = { hydrophobic: "#b98a1d", polar: "#1f7a6d", acidic: "#c8451f", basic: "#3d7fa6" };
const CLASS_ORDER = ["hydrophobic", "polar", "acidic", "basic"];
function tileColor(strand, letter) {
  if (strand.polymer === "PROTEIN") {
    const a = S.aminoAcid(letter);
    return (a && AA_CLASS_COLOR[a.class]) || INK;
  }
  return BASE_COLOR[letter] || INK;
}

// vertices of a regular polygon (flat-ish), canvas coords
function polygon(cx, cy, r, sides, rot) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (Math.PI * 2 * i) / sides;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}
function tracePoly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
}

// Draw the base glyph centred at (cx,cy). A pyrimidine is ONE 6-ring; a purine
// is a 6-ring FUSED to a 5-ring (drawn as two overlapping rings) — the real
// bicyclic vs monocyclic chemistry, made visible.
function drawGlyph(ctx, cx, cy, r, info, color) {
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.fillStyle = color;
  if (info.rings === 2) {
    const hex = polygon(cx - r * 0.42, cy, r, 6, Math.PI / 6);
    const pent = polygon(cx + r * 0.5, cy, r * 0.74, 5, -Math.PI / 2);
    ctx.globalAlpha = 0.18; tracePoly(ctx, hex); ctx.fill(); tracePoly(ctx, pent); ctx.fill();
    ctx.globalAlpha = 1;    tracePoly(ctx, pent); ctx.stroke(); tracePoly(ctx, hex); ctx.stroke();
    return { x: cx - r * 0.42, y: cy };           // letter sits in the 6-ring
  }
  const hex = polygon(cx, cy, r, 6, Math.PI / 6);
  ctx.globalAlpha = 0.18; tracePoly(ctx, hex); ctx.fill();
  ctx.globalAlpha = 1;    tracePoly(ctx, hex); ctx.stroke();
  return { x: cx, y: cy };
}

function createApp(refs) {
  const { canvas, editor, report, info } = refs;
  const ctx = canvas.getContext("2d");
  let model = null;

  function reparse() {
    const res = S.parseModel(editor.value);
    renderReport(res.errors, res.warnings);
    model = res.errors.length ? null : res.model;
    draw(); renderInfo();
  }

  function renderReport(errors, warnings) {
    if (!report) return;
    const rows = [];
    for (const e of errors) rows.push(`<div class="row err"><span class="tag">err</span><span>${esc(e.msg)}${e.line ? ` <span class="ln">· line ${e.line}</span>` : ""}</span></div>`);
    for (const w of warnings) rows.push(`<div class="row warn"><span class="tag">warn</span><span>${esc(w.msg)}${w.line ? ` <span class="ln">· line ${w.line}</span>` : ""}</span></div>`);
    if (!rows.length) rows.push(`<div class="row ok"><span class="tag">ok</span><span>parses clean — the chemistry checks out.</span></div>`);
    report.innerHTML = rows.join("");
  }
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  const PAD = 18, CARD_W = 132, CARD_H = 168, CARD_GAP = 14;

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    // rung 10: when a wiring graph is declared, IT is the picture — the strands are
    // its nodes. Draw the network and stop (the source still shows the strands).
    if (model && model.circuits && model.circuits.length) { drawCircuit(model.circuits[0], W, H); return; }
    const groups = model ? (model.groups || []) : [];
    const nts = model ? model.nucleotides : [];
    const aminos = model ? model.aminos : [];
    const strands = model ? model.strands : [];
    const products = model ? model.products : [];
    if (!groups.length && !nts.length && !aminos.length && !strands.length) {
      ctx.fillStyle = INK_SOFT;
      ctx.font = `italic 15px 'Fraunces', serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("name a base  ·  nucleotide A      a strand  ·  dna x = ATGC      a group  ·  group phosphate : [O-]P(=O)([O-])[O-]", W / 2, H / 2);
      return;
    }
    // stack whatever is present, centred, with an even gap between sections
    const sections = [];
    if (groups.length)   sections.push({ h: groupsHeight(groups, W),       draw: y => drawGroupCards(groups, W, y) });
    if (nts.length)      sections.push({ h: cardsHeight(nts, W),         draw: y => drawCards(nts, W, y) });
    if (aminos.length)   sections.push({ h: aminosHeight(aminos, W),     draw: y => drawAminoCards(aminos, W, y) });
    if (strands.length)  sections.push({ h: strandsHeight(strands, W),   draw: y => drawStrands(strands, W, y) });
    if (products.length) sections.push({ h: productsHeight(products, W), draw: y => drawProducts(products, W, y) });
    const GAP = 24, total = sections.reduce((s, x) => s + x.h, 0) + GAP * (sections.length - 1);
    let y = Math.max(PAD, (H - total) / 2);
    for (const s of sections) { s.draw(y); y += s.h + GAP; }
  }

  /* ---- rung 15: group cards — the atom level, drawn in CPK ------------------
   * Atoms as discs in the Jmol/CPK colours every molecular viewer uses (oxygen
   * red, phosphorus orange), bonds as lines, formal charges as badges. The
   * geometry comes from the core's `layoutGroup`, which is a DIAGRAM: unit bond
   * lengths and conventional angles, not a claim about where the atoms are. The
   * section caption says so, because a reader who takes a flat four-oxygen cross
   * for the shape of phosphate has learnt something false — it is a tetrahedron.
   * -------------------------------------------------------------------------- */
  const GROUP_W = 208, GROUP_H = 228, GROUP_GAP = 16, GROUP_NOTE = 20;
  const groupsPerRow = W => Math.max(1, Math.floor((W - 2 * PAD + GROUP_GAP) / (GROUP_W + GROUP_GAP)));
  function groupsHeight(groups, W) {
    const rows = Math.ceil(groups.length / groupsPerRow(W));
    return rows * (GROUP_H + GROUP_GAP) - GROUP_GAP + GROUP_NOTE;
  }
  function drawGroupCards(groups, W, oy) {
    const perRow = groupsPerRow(W);
    const ox = (W - (Math.min(perRow, groups.length) * (GROUP_W + GROUP_GAP) - GROUP_GAP)) / 2;
    groups.forEach((g, i) => {
      const col = i % perRow, row = Math.floor(i / perRow);
      drawGroupCard(g, ox + col * (GROUP_W + GROUP_GAP), oy + row * (GROUP_H + GROUP_GAP), GROUP_W, GROUP_H);
    });
    ctx.fillStyle = INK_SOFT;
    ctx.font = `italic 10.5px 'Fraunces', serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("a diagram, not a shape — bond angles here are notation. phosphate is really a tetrahedron.",
                 W / 2, oy + groupsHeight(groups, W) - GROUP_NOTE / 2);
  }

  function chargeLabel(q) { return q === 0 ? "" : q > 0 ? (q === 1 ? "+" : `${q}+`) : (q === -1 ? "−" : `${-q}−`); }

  function drawGroupCard(g, x, y, w, h) {
    ctx.fillStyle = PAPER; ctx.strokeStyle = INK_FAINT; ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    const cx = x + w / 2;

    // name
    ctx.fillStyle = INK; ctx.font = `italic 16px 'Fraunces', serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(g.name, cx, y + 20);

    // fit the computed layout into the card's drawing box
    const box = { x: x + 20, y: y + 40, w: w - 40, h: h - 40 - 58 };
    const xs = g.pos.map(p => p.x), ys = g.pos.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const R = 14, span = 2.6 * R;                       // room for a disc AND its charge badge at each end
    const sx = (maxX - minX) < 1e-9 ? 1 : (box.w - span) / (maxX - minX);
    const sy = (maxY - minY) < 1e-9 ? 1 : (box.h - span) / (maxY - minY);
    const k = Math.max(26, Math.min(sx, sy, 54));       // px per unit bond
    const w2 = (maxX - minX) * k, h2 = (maxY - minY) * k;
    const P2 = g.pos.map(p => ({ x: box.x + (box.w - w2) / 2 + (p.x - minX) * k,
                                 y: box.y + (box.h - h2) / 2 + (p.y - minY) * k }));

    // bonds first, so the discs sit on top of the line ends
    ctx.strokeStyle = INK; ctx.lineCap = "butt";
    for (const b of g.bonds) {
      const a = P2[b.a], c = P2[b.b];
      const dx = c.x - a.x, dy = c.y - a.y, L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L, px = -uy, py = ux;
      const x0 = a.x + ux * (R - 2), y0 = a.y + uy * (R - 2);
      const x1 = c.x - ux * (R - 2), y1 = c.y - uy * (R - 2);
      const offs = b.order === 1 ? [0] : b.order === 2 ? [-2.6, 2.6] : [-4.2, 0, 4.2];
      ctx.lineWidth = b.order === 1 ? 2.4 : 2;
      for (const o of offs) {
        ctx.beginPath();
        ctx.moveTo(x0 + px * o, y0 + py * o);
        ctx.lineTo(x1 + px * o, y1 + py * o);
        ctx.stroke();
      }
    }

    // atoms, in CPK
    g.atoms.forEach((a, i) => {
      const p = P2[i], fill = S.CPK[a.el] || "#ff69b4";
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = S.CPK_LIGHT.has(a.el) ? INK : "#fdfbf5";
      ctx.font = `600 ${a.el.length > 1 ? 11 : 13}px 'IBM Plex Mono', monospace`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(a.el + (a.h ? "H" + (a.h > 1 ? a.h : "") : ""), p.x, p.y);
      if (a.charge) {
        // the formal charge, as a badge rather than a superscript: it has to
        // read against a saturated CPK disc, and it is the single most
        // important thing on this card — two negatives arriving on a surface
        // that was neutral is the whole reason a phosphate mark is readable.
        const q = chargeLabel(a.charge), bx = p.x + R * 0.88, by = p.y - R * 0.88, br = 9.5;
        ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = a.charge > 0 ? "#2b50dd" : "#c8451f";
        ctx.font = `700 ${q.length > 1 ? 10 : 15}px 'IBM Plex Mono', monospace`;
        ctx.fillText(q, bx, by + (q.length > 1 ? 0.5 : -0.5));
      }
    });

    // formula · net charge, then the SMILES that names it
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = INK; ctx.font = `600 13px 'IBM Plex Mono', monospace`;
    const net = g.charge ? `  ${chargeLabel(g.charge)}` : "";
    ctx.fillText(g.formula + net, cx, y + h - 44);
    ctx.fillStyle = INK_SOFT; ctx.font = `500 9.5px 'IBM Plex Mono', monospace`;
    ctx.fillText(g.smiles, cx, y + h - 26);
    ctx.font = `italic 9px 'Fraunces', serif`;
    ctx.fillText("SMILES · resolves in PubChem", cx, y + h - 12);
  }

  /* ---- amino-acid cards: the protein alphabet's atoms. Each card draws the SHARED
   * backbone (N–Cα–C, identical on every card) and the R-group as a bead coloured by
   * side-chain class — the point that only the side chain varies, made visible. ---- */
  const AMINO_W = 112, AMINO_H = 150, AMINO_GAP = 13;
  const aminosPerRow = W => Math.max(1, Math.floor((W - 2 * PAD + AMINO_GAP) / (AMINO_W + AMINO_GAP)));
  function aminosHeight(aminos, W) {
    const rows = Math.ceil(aminos.length / aminosPerRow(W));
    return rows * (AMINO_H + AMINO_GAP) - AMINO_GAP;
  }
  function drawAminoCards(aminos, W, oy) {
    const perRow = aminosPerRow(W);
    const ox = (W - (Math.min(perRow, aminos.length) * (AMINO_W + AMINO_GAP) - AMINO_GAP)) / 2;
    aminos.forEach((a, i) => {
      const col = i % perRow, row = Math.floor(i / perRow);
      drawAminoCard(a, ox + col * (AMINO_W + AMINO_GAP), oy + row * (AMINO_H + AMINO_GAP), AMINO_W, AMINO_H);
    });
  }
  function drawAminoCard(a, x, y, w, h) {
    const cx = x + w / 2, cls = a.info.class, color = AA_CLASS_COLOR[cls] || INK;
    ctx.fillStyle = PAPER; ctx.strokeStyle = INK_FAINT; ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);

    // the shared backbone: N — Cα — C, drawn the same on every card
    const by = y + 34, bx0 = cx - 30, bx1 = cx, bx2 = cx + 30;
    ctx.fillStyle = INK_SOFT; ctx.font = `italic 9px 'Fraunces', serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("backbone", cx, y + 15);
    ctx.strokeStyle = INK_SOFT; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(bx0, by); ctx.lineTo(bx2, by); ctx.stroke();
    ctx.fillStyle = INK;
    for (const nx of [bx0, bx1, bx2]) { ctx.beginPath(); ctx.arc(nx, by, 3.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = INK_SOFT; ctx.font = `600 8.5px 'IBM Plex Mono', monospace`;
    ctx.fillText("N", bx0, by - 10); ctx.fillText("Cα", bx1, by - 10); ctx.fillText("C", bx2, by - 10);

    // the R-group: a bond down from Cα to a class-coloured bead with the one-letter code
    const ry = y + 80, rR = 21;
    ctx.strokeStyle = INK_SOFT; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx1, by + 3); ctx.lineTo(bx1, ry - rR); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, ry, rR, 0, Math.PI * 2);
    ctx.globalAlpha = 0.92; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = PAPER; ctx.font = `600 19px 'IBM Plex Mono', monospace`; ctx.textBaseline = "middle";
    ctx.fillText(a.letter, cx, ry + 1);

    // name, three-letter code, side-chain class
    ctx.fillStyle = color; ctx.font = `italic 15px 'Fraunces', serif`;
    ctx.fillText(a.info.name, cx, y + 120);
    ctx.fillStyle = INK_SOFT; ctx.font = `500 10px 'IBM Plex Mono', monospace`;
    ctx.fillText(a.info.three + " · " + cls, cx, y + 139);
  }

  /* ---- rung 12: the mature product — its chains drawn as separate labelled rows,
   * with a note of what was cut away (signal peptide, propeptides). ---- */
  const PRODUCT_TITLE_H = 24, PRODUCT_CAP_H = 18, CHAIN_GAP = 6;
  function productsHeight(products, W) {
    let h = 0;
    for (const p of products) h += PRODUCT_TITLE_H + p.chains.length * (TILE_H + CHAIN_GAP) + (p.removed.length ? PRODUCT_CAP_H : 0) + BLOCK_GAP;
    return Math.max(0, h - BLOCK_GAP);
  }
  function drawProducts(products, W, oy) {
    const avail = W - 2 * PAD - LABEL_W - 2 * END_W;
    const maxLen = Math.max(1, ...products.flatMap(p => p.chains.map(c => c.seq.length)));
    const tw = Math.max(11, Math.min(TILE_MAX, avail / maxLen));
    const stripX = PAD + LABEL_W + END_W;
    let y = oy;
    for (const p of products) {
      ctx.fillStyle = INK; ctx.font = `italic 15px 'Fraunces', serif`;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(`${p.name} — mature product · ${p.chains.length} chain${p.chains.length === 1 ? "" : "s"}`, PAD, y + PRODUCT_TITLE_H / 2);
      y += PRODUCT_TITLE_H;
      p.chains.forEach((c, i) => {
        const accent = SITE_COLORS[i % SITE_COLORS.length];
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillStyle = accent; ctx.font = `600 12px 'IBM Plex Mono', monospace`;
        ctx.fillText(fitText(c.label, LABEL_W - 6), PAD, y + TILE_H / 2 - 6);
        ctx.fillStyle = INK_SOFT; ctx.font = `500 9px 'IBM Plex Mono', monospace`;
        ctx.fillText(`${c.seq.length} aa`, PAD, y + TILE_H / 2 + 7);
        ctx.fillStyle = accent; ctx.fillRect(stripX - 5, y, 2.5, TILE_H);   // chain accent bar
        ctx.textAlign = "center";
        for (let k = 0; k < c.seq.length; k++) {
          const x = stripX + k * tw;
          const tc = tileColor({ polymer: "PROTEIN" }, c.seq[k]);
          ctx.globalAlpha = 0.22; ctx.fillStyle = tc; ctx.fillRect(x, y, tw, TILE_H);
          ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.strokeStyle = INK_FAINT; ctx.strokeRect(x, y, tw, TILE_H);
          ctx.fillStyle = INK; ctx.font = `600 ${Math.min(15, tw * 0.55)}px 'IBM Plex Mono', monospace`;
          ctx.fillText(c.seq[k], x + tw / 2, y + TILE_H / 2 + 1);
        }
        y += TILE_H + CHAIN_GAP;
      });
      if (p.removed.length) {
        ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = INK_SOFT; ctx.font = `italic 11px 'Fraunces', serif`;
        ctx.fillText(`cut away: ${p.removed.map(r => `${r.label} (${r.seq.length} aa)`).join("  ·  ")}`, stripX, y + PRODUCT_CAP_H / 2);
        y += PRODUCT_CAP_H;
      }
      y += BLOCK_GAP;
    }
  }

  const cardsPerRow = W => Math.max(1, Math.floor((W - 2 * PAD + CARD_GAP) / (CARD_W + CARD_GAP)));
  function cardsHeight(nts, W) {
    const rows = Math.ceil(nts.length / cardsPerRow(W));
    return rows * (CARD_H + CARD_GAP) - CARD_GAP;
  }
  function drawCards(nts, W, oy) {
    const perRow = cardsPerRow(W);
    const ox = (W - (perRow * (CARD_W + CARD_GAP) - CARD_GAP)) / 2;
    nts.forEach((nt, i) => {
      const col = i % perRow, row = Math.floor(i / perRow);
      drawCard(nt, ox + col * (CARD_W + CARD_GAP), oy + row * (CARD_H + CARD_GAP), CARD_W, CARD_H);
    });
  }

  function drawCard(nt, x, y, w, h) {
    const info = nt.info, color = BASE_COLOR[nt.letter] || INK;
    // card
    ctx.fillStyle = PAPER; ctx.strokeStyle = INK_FAINT; ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);

    const cx = x + w / 2;
    const seat = drawGlyph(ctx, cx, y + 56, 30, info, color);

    // the base letter, in its ring
    ctx.fillStyle = INK;
    ctx.font = `600 26px 'IBM Plex Mono', monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(nt.letter, seat.x, seat.y);

    // full name
    ctx.fillStyle = color;
    ctx.font = `italic 16px 'Fraunces', serif`;
    ctx.fillText(info.name, cx, y + 108);

    // class
    ctx.fillStyle = INK_SOFT;
    ctx.font = `500 10px 'IBM Plex Mono', monospace`;
    ctx.fillText(`${info.class} · ${info.rings}-ring${info.rings > 1 ? "s" : ""}`, cx, y + 128);

    // DNA / RNA badges
    const badges = info.polymers;
    const bw = 34, bgap = 6, total = badges.length * bw + (badges.length - 1) * bgap;
    let bx = cx - total / 2;
    for (const p of badges) {
      const on = p === "DNA" ? "#22304a" : "#1f7a6d";
      ctx.fillStyle = on; ctx.fillRect(bx, y + h - 28, bw, 16);
      ctx.fillStyle = PAPER; ctx.font = `600 9px 'IBM Plex Mono', monospace`;
      ctx.textBaseline = "middle";
      ctx.fillText(p, bx + bw / 2, y + h - 20);
      bx += bw + bgap;
    }
  }

  /* ---- strands: stacked rows of base tiles; complement pairs get H-bond rungs ---- */
  const LABEL_W = 124, END_W = 22, TILE_H = 26, RUNG_H = 24, BLOCK_GAP = 18, TILE_MAX = 34;
  // A long strand (a real gene) doesn't fit one row. It wraps, and — like a
  // dataframe's print — only the first ROW_CAP rows show, then a "+N more" tail:
  // enough to feel the scale without drowning the code. (A full dump can come
  // later as an explicit option.) Short teaching strands stay one centered row.
  const WRAP_MIN = 12, WRAP_TILE = 32, ROW_CAP = 2, ROW_GAP = 4, TRUNC_H = 18;
  // rung 7: located binding sites overlay their target strand. Each site (a
  // factor grep'ing the strand) gets a colour; every hit gets a coloured outline
  // on its tiles, and a legend chip names the factor. SITE_LABEL_H is the band
  // above the tiles the chips live in.
  const SITE_LABEL_H = 17;
  const SITE_COLORS = ["#c8451f", "#1f7a6d", "#b98a1d", "#3d7fa6", "#7a5ea6"];
  // rung 8/9: a declared gene anatomy draws as a ribbon under the sequence — one
  // colour per region kind — with its own legend band. promoter (violet, regulatory/
  // upstream), utr (gold, kept but untranslated), exon (teal, kept), intron (vermilion,
  // cut). KIND_ORDER is the canonical 5′→3′ order for the legend.
  // gene kinds + rung-12 protein kinds (chain kept = teal like exon; signal/propeptide
  // are cut, shown in their own colours)
  const ANATOMY_COLOR = { promoter: "#7a5ea6", utr: "#b98a1d", exon: "#1f7a6d", intron: "#c8451f",
                          signal: "#7a5ea6", chain: "#1f7a6d", propeptide: "#c8451f" };
  const KIND_ORDER = ["promoter", "utr", "exon", "intron", "signal", "chain", "propeptide"];
  // rung 10: the wiring graph — one colour per edge role. regulate (teal), self-loop
  // / autoregulation "the latch" (vermilion, highlighted), external input (gold).
  const CIRCUIT_EDGE = "#1f7a6d", CIRCUIT_SELF = "#c8451f", CIRCUIT_INPUT = "#b98a1d";
  // rung 11: an edge blocked by chromatin fades to grey + dashes; closed regions on a
  // strand draw as a grey hatch.
  const CIRCUIT_BLOCKED = "rgba(34,48,74,0.30)", CHROMATIN_INK = "rgba(34,48,74,0.42)";
  // rung 14: an edge or hit whose factor is declared ABSENT (present = 0) is dotted ink — the
  // site is there and open, the key fits, and nobody is holding the key right now.
  const CIRCUIT_ABSENT = "rgba(34,48,74,0.55)";
  // how many overlay legend-bands a strand needs (anatomy, then chromatin, then sites)
  const overlayBandCount = (strand, siteList) => (strand.anatomy ? 1 : 0) + (strand.chromatin ? 1 : 0) + ((siteList && siteList.length) ? 1 : 0);
  // per-base region kind: intron inside a declared intron, else exon (kept — an
  // un-annotated base defaults to exon, matching splice)
  function baseKinds(strand) {
    const kinds = new Array(strand.seq.length).fill("exon");
    if (strand.anatomy) for (const r of strand.anatomy.regions)
      for (let k = r.start0; k <= r.end0 && k < kinds.length; k++) kinds[k] = r.kind;
    return kinds;
  }

  // strand name -> the sites drawn on it, each tagged with a stable colour (by the
  // order sites are declared, so a factor keeps its colour as you edit).
  function siteOverlays() {
    const map = new Map();
    const sites = model ? model.sites : [];
    sites.forEach((s, i) => {
      if (!s.hits.length) return;
      const entry = { name: s.name, factor: s.factor, motif: s.motif, consensus: s.consensus, hits: s.hits, color: SITE_COLORS[i % SITE_COLORS.length] };
      const arr = map.get(s.strand) || [];
      arr.push(entry); map.set(s.strand, arr);
    });
    return map;
  }

  // truncate to a pixel budget so a long name/op can never spill into the strip.
  // assumes ctx.font is already set to the font being measured.
  function fitText(text, maxPx) {
    if (ctx.measureText(text).width <= maxPx) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > maxPx) t = t.slice(0, -1);
    return t + "…";
  }

  // group strands into blocks: a complement and its source render as a bonded pair
  function strandBlocks(strands) {
    const blocks = [], used = new Set();
    for (let i = 0; i < strands.length; i++) {
      if (used.has(i)) continue;
      const a = strands[i];
      let paired = false;
      for (let j = i + 1; j < strands.length; j++) {
        if (used.has(j)) continue;
        const b = strands[j];
        if (b.seq.length !== a.seq.length) continue;
        const aFromB = a.source && a.source.op === "complement" && a.source.from === b.name;
        const bFromA = b.source && b.source.op === "complement" && b.source.from === a.name;
        if (aFromB || bFromA) {
          blocks.push({ kind: "pair", top: bFromA ? a : b, bottom: bFromA ? b : a });
          used.add(i); used.add(j); paired = true; break;
        }
      }
      if (!paired) { blocks.push({ kind: "single", top: a }); used.add(i); }
    }
    return blocks;
  }

  // tile width + whether we wrap. If the longest strand fits one row at a
  // readable size, keep today's one-row layout (perRow = its length, no wrap);
  // otherwise switch to fixed-size wrapped tiles.
  function layout(strands, W) {
    const avail = W - 2 * PAD - LABEL_W - 2 * END_W;
    const maxLen = Math.max(1, ...strands.map(s => s.seq.length));
    if (avail / maxLen >= WRAP_MIN)
      return { tw: Math.max(9, Math.min(TILE_MAX, avail / maxLen)), perRow: maxLen, wrap: false };
    return { tw: WRAP_TILE, perRow: Math.max(1, Math.floor(avail / WRAP_TILE)), wrap: true };
  }
  // how a strand's tiles wrap, and how many rows we actually show. A long strand
  // truncates to ROW_CAP rows (head()-style) — but a located binding site is never
  // truncated out of view: if a hit lands past the cap, we show through its row.
  function rowsShown(strand, perRow, wrap, siteList) {
    const total = strand.seq.length;
    const cols = wrap ? perRow : total;
    const rows = Math.max(1, Math.ceil(total / cols));
    if (!wrap) return { cols, rows: 1, shownRows: 1, shownCount: total, truncated: false };
    let shownRows = Math.min(ROW_CAP, rows);
    if (siteList && siteList.length) {
      const lastIdx = Math.max(...siteList.flatMap(s => s.hits.map(h => h.end1 - 1)));
      shownRows = Math.max(shownRows, Math.floor(lastIdx / cols) + 1);
    }
    shownRows = Math.min(shownRows, rows);
    return { cols, rows, shownRows, shownCount: Math.min(total, shownRows * cols), truncated: rows > shownRows };
  }
  function singleHeight(strand, perRow, wrap, siteList) {
    const band = overlayBandCount(strand, siteList) * SITE_LABEL_H;
    if (!wrap) return band + TILE_H;
    const { shownRows, truncated } = rowsShown(strand, perRow, wrap, siteList);
    return band + shownRows * TILE_H + (shownRows - 1) * ROW_GAP + (truncated ? TRUNC_H : 0);
  }
  function strandsHeight(strands, W) {
    const { perRow, wrap } = layout(strands, W);
    const overlays = siteOverlays();
    let h = 0;
    for (const b of strandBlocks(strands))
      h += (b.kind === "pair" ? 2 * TILE_H + RUNG_H : singleHeight(b.top, perRow, wrap, overlays.get(b.top.name))) + BLOCK_GAP;
    return h - BLOCK_GAP;
  }

  function drawStrands(strands, W, oy) {
    const { tw, perRow, wrap } = layout(strands, W);
    const overlays = siteOverlays();
    const stripX = PAD + LABEL_W + END_W;
    let y = oy;
    for (const b of strandBlocks(strands)) {
      if (b.kind === "pair") {
        // duplexes are short demo strands — keep them on one aligned row so the rungs line up
        drawStrandRow(b.top, stripX, y, tw, b.top.seq.length, false, null);
        drawRungs(b.top, b.bottom, stripX, y + TILE_H, tw);
        drawStrandRow(b.bottom, stripX, y + TILE_H + RUNG_H, tw, b.bottom.seq.length, false, null);
        y += 2 * TILE_H + RUNG_H + BLOCK_GAP;
      } else {
        const siteList = overlays.get(b.top.name);
        drawStrandRow(b.top, stripX, y, tw, perRow, wrap, siteList);
        y += singleHeight(b.top, perRow, wrap, siteList) + BLOCK_GAP;
      }
    }
  }

  function drawStrandRow(strand, stripX, y, tw, perRow, wrap, siteList) {
    // if the strand carries overlays (a gene anatomy and/or located sites), reserve
    // a legend band per overlay above the tiles; the tiles (and labels) drop by it.
    const band = overlayBandCount(strand, siteList) * SITE_LABEL_H;
    const top = y + band;
    const { cols, shownRows, shownCount, truncated } = rowsShown(strand, perRow, wrap, siteList);

    // label column: name on top, then either the source op (if derived) or the
    // polymer (if literal). Both clipped to the label width so they never reach
    // the tiles — long ops like reverse_complement used to crash into the strip.
    const labelMax = LABEL_W - 6;
    const second = strand.source ? `↳ ${strand.source.op}` : (strand.polymer === "PROTEIN" ? "protein" : strand.polymer);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = INK; ctx.font = `600 12px 'IBM Plex Mono', monospace`;
    ctx.fillText(fitText(strand.name, labelMax), PAD, top + TILE_H / 2 - 6);
    ctx.fillStyle = INK_SOFT; ctx.font = `500 9px 'IBM Plex Mono', monospace`;
    ctx.fillText(fitText(second, labelMax), PAD, top + TILE_H / 2 + 7);

    // tiles — wrap into rows, but show only the first ROW_CAP rows of a long strand
    ctx.textAlign = "center";
    for (let k = 0; k < shownCount; k++) {
      const col = k % cols, row = Math.floor(k / cols);
      const x = stripX + col * tw, ty = top + row * (TILE_H + ROW_GAP);
      const color = tileColor(strand, strand.seq[k]);
      ctx.globalAlpha = 0.22; ctx.fillStyle = color; ctx.fillRect(x, ty, tw, TILE_H);
      ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.strokeStyle = INK_FAINT; ctx.strokeRect(x, ty, tw, TILE_H);
      ctx.fillStyle = INK; ctx.font = `600 ${Math.min(15, tw * 0.55)}px 'IBM Plex Mono', monospace`;
      ctx.fillText(strand.seq[k], x + tw / 2, ty + TILE_H / 2 + 1);
    }

    // overlays: anatomy ribbon, then chromatin (closed regions), then located sites
    let bandY = y;
    if (strand.anatomy) { drawAnatomyOverlay(strand, stripX, top, tw, cols, shownCount, bandY); bandY += SITE_LABEL_H; }
    if (strand.chromatin) { drawChromatinOverlay(strand, stripX, top, tw, cols, shownCount, bandY); bandY += SITE_LABEL_H; }
    if (siteList && siteList.length) drawSiteOverlay(siteList, stripX, top, tw, cols, shownCount, bandY);

    // direction marker at the strand's 5'/N start. Nucleic acids run 5'->3' (a
    // complement pair's bottom strand has 5' on the right, so the duplex reads
    // antiparallel); a protein runs N->C. The far end shows only when the whole
    // strand is drawn — when truncated, the "+N more" tail stands in for the rest.
    const five = strand.fivePrimeAt || "left";
    const prot = strand.polymer === "PROTEIN";
    const lo = prot ? "N" : "5′", hi = prot ? "C" : "3′";
    ctx.fillStyle = INK_SOFT; ctx.font = `600 10px 'IBM Plex Mono', monospace`; ctx.textBaseline = "middle";
    ctx.textAlign = "right"; ctx.fillText(five === "left" ? lo : hi, stripX - 6, top + TILE_H / 2);
    if (truncated) {
      const ty = top + (shownRows - 1) * (TILE_H + ROW_GAP) + TILE_H + TRUNC_H / 2;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = INK_SOFT; ctx.font = `italic 11px 'Fraunces', serif`;
      ctx.fillText(`… +${strand.seq.length - shownCount} more ${prot ? "aa" : "nt"}`, stripX, ty);
    } else {
      const lastRow = Math.floor((shownCount - 1) / cols), lastCol = (shownCount - 1) % cols;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = INK_SOFT; ctx.font = `600 10px 'IBM Plex Mono', monospace`;
      ctx.fillText(five === "left" ? hi : lo, stripX + (lastCol + 1) * tw + 6, top + lastRow * (TILE_H + ROW_GAP) + TILE_H / 2);
    }
  }

  // rung 8 overlay: an exon/intron ribbon along the bottom edge of the tiles (per
  // tile, so it survives wrapping) + a legend in the band. A spliced strand carries
  // no anatomy, so it draws plain — the visual difference IS the splice.
  function drawAnatomyOverlay(strand, stripX, top, tw, cols, shownCount, bandY) {
    const kinds = baseKinds(strand);
    for (let k = 0; k < shownCount; k++) {
      const col = k % cols, row = Math.floor(k / cols);
      const x = stripX + col * tw, ty = top + row * (TILE_H + ROW_GAP);
      ctx.fillStyle = ANATOMY_COLOR[kinds[k]] || INK_SOFT;
      ctx.fillRect(x, ty + TILE_H - 3, tw, 3);
    }
    // legend: one chip per kind PRESENT, in 5′→3′ order, with counts
    const regs = strand.anatomy.regions;
    let cx = stripX;
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = `600 10px 'IBM Plex Mono', monospace`;
    const chipY = bandY + SITE_LABEL_H / 2 - 1;
    for (const kind of KIND_ORDER) {
      const n = regs.filter(r => r.kind === kind).length;
      if (!n) continue;
      const label = n > 1 ? `${kind} ×${n}` : kind;
      ctx.fillStyle = ANATOMY_COLOR[kind]; ctx.fillRect(cx, chipY - 4, 8, 8); cx += 12;
      ctx.fillStyle = INK_SOFT; ctx.fillText(label, cx, chipY); cx += ctx.measureText(label).width + 16;
    }
  }

  // rung 11 overlay: a grey hatch over every tile in a closed (chromatin) region —
  // the pattern is there, but the door is shut. Plus a legend chip.
  function drawChromatinOverlay(strand, stripX, top, tw, cols, shownCount, bandY) {
    const closed = strand.chromatin.closed;
    for (let k = 0; k < shownCount; k++) {
      if (!closed.some(c => k >= c.start0 && k <= c.end0)) continue;
      const col = k % cols, row = Math.floor(k / cols);
      const x = stripX + col * tw, ty = top + row * (TILE_H + ROW_GAP);
      ctx.fillStyle = "rgba(34,48,74,0.13)"; ctx.fillRect(x, ty, tw, TILE_H);
      ctx.save(); ctx.beginPath(); ctx.rect(x, ty, tw, TILE_H); ctx.clip();
      ctx.strokeStyle = CHROMATIN_INK; ctx.lineWidth = 1;
      for (let d = -TILE_H; d < tw; d += 5) { ctx.beginPath(); ctx.moveTo(x + d, ty + TILE_H); ctx.lineTo(x + d + TILE_H, ty); ctx.stroke(); }
      ctx.restore();
    }
    const chipY = bandY + SITE_LABEL_H / 2 - 1;
    ctx.fillStyle = "rgba(34,48,74,0.18)"; ctx.fillRect(stripX, chipY - 4, 8, 8);
    ctx.strokeStyle = CHROMATIN_INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(stripX, chipY + 4); ctx.lineTo(stripX + 8, chipY - 4); ctx.stroke();
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = `600 10px 'IBM Plex Mono', monospace`;
    ctx.fillStyle = INK_SOFT; ctx.fillText("closed (chromatin)", stripX + 12, chipY);
  }

  // rung 7 overlay: a coloured outline on every tile a located hit covers (across
  // row wraps, so a hit that straddles a wrap is still fully marked), plus a legend
  // chip per site in the band above the tiles (■ factor ×N). A hit made UNREACHABLE by
  // chromatin (rung 11) is greyed, dashed and struck through — found, but shut out.
  function drawSiteOverlay(siteList, stripX, top, tw, cols, shownCount, bandY) {
    for (const s of siteList) {
      for (const h of s.hits) {
        const blocked = h.reachable === false, absent = !!h.absent && !blocked;
        ctx.strokeStyle = blocked ? CHROMATIN_INK : absent ? CIRCUIT_ABSENT : s.color; ctx.lineWidth = 2.4;
        ctx.setLineDash(blocked ? [3, 2] : absent ? [1.5, 3] : []);
        for (let k = h.start0; k < h.end1; k++) {
          if (k >= shownCount) continue;
          const col = k % cols, row = Math.floor(k / cols);
          const x = stripX + col * tw, ty = top + row * (TILE_H + ROW_GAP);
          ctx.strokeRect(x + 1, ty + 1, tw - 2, TILE_H - 2);
          if (blocked) { ctx.setLineDash([]); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x + 1, ty + TILE_H / 2); ctx.lineTo(x + tw - 1, ty + TILE_H / 2); ctx.stroke(); ctx.lineWidth = 2.4; ctx.setLineDash([3, 2]); }
        }
        ctx.setLineDash([]);
      }
    }
    let cx = stripX;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = `600 10px 'IBM Plex Mono', monospace`;
    const chipY = bandY + SITE_LABEL_H / 2 - 1;
    for (const s of siteList) {
      const blockedN = s.hits.filter(h => h.reachable === false).length;
      const absentAll = s.hits.length > 0 && s.hits.every(h => h.absent);
      ctx.fillStyle = s.color; ctx.fillRect(cx, chipY - 4, 8, 8); cx += 12;
      const addr = siteAddress(s.hits);
      const label = `${s.factor || s.motif} ×${s.hits.length}${addr ? ` · ${addr}` : ""}${blockedN ? ` · ${blockedN} blocked` : ""}${absentAll ? ` · factor absent` : ""}`;
      ctx.fillStyle = INK_SOFT; ctx.fillText(label, cx, chipY);
      cx += ctx.measureText(label).width + 16;
    }
  }

  // rung 9: a located site's ADDRESS — which region(s) its hits land in. "in
  // promoter" when they all share one region; the set otherwise. Empty if the
  // target strand has no anatomy (nothing to address against).
  function siteAddress(hits) {
    const regions = hits.map(h => h.region).filter(Boolean);
    if (!regions.length) return "";
    const uniq = [...new Set(regions)];
    return uniq.length === 1 ? `in ${uniq[0]}` : uniq.join("/");
  }

  // hydrogen bonds between a paired column: 2 ticks for A-T/A-U, 3 for G-C
  function drawRungs(top, bottom, stripX, gy, tw) {
    ctx.strokeStyle = INK_SOFT; ctx.lineWidth = 1.5;
    for (let k = 0; k < top.seq.length; k++) {
      const n = S.pairBonds(top.seq[k], bottom.seq[k]);
      const cx = stripX + k * tw + tw / 2;
      const spread = n === 3 ? 4 : 3;
      for (let t = 0; t < n; t++) {
        const dx = (t - (n - 1) / 2) * spread;
        ctx.beginPath(); ctx.moveTo(cx + dx, gy + 3); ctx.lineTo(cx + dx, gy + RUNG_H - 3); ctx.stroke();
      }
    }
  }

  /* ---- rung 10: the regulatory wiring graph ----
   * Gene nodes on a circle; a factor-labelled arrow A→B means A's product binds a
   * motif in B's promoter. Self-loops (autoregulation — the latch) are highlighted;
   * a factor with no source gene arrives as a dashed external input. */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function boundaryPoint(p, tx, ty) {                 // where the p→(tx,ty) ray exits p's pill
    const dx = tx - p.x, dy = ty - p.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, rx = p.w / 2 + 3, ry = p.h / 2 + 3;
    const t = 1 / Math.sqrt((ux / rx) ** 2 + (uy / ry) ** 2);
    return { x: p.x + ux * t, y: p.y + uy * t };
  }
  function arrowHead(fx, fy, tx, ty, color) {
    const a = Math.atan2(ty - fy, tx - fx), s = 8.5;
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tx, ty);
    ctx.lineTo(tx - s * Math.cos(a - 0.42), ty - s * Math.sin(a - 0.42));
    ctx.lineTo(tx - s * Math.cos(a + 0.42), ty - s * Math.sin(a + 0.42));
    ctx.closePath(); ctx.fill();
  }
  function edgeLabel(x, y, text, color) {
    ctx.font = `600 10px 'IBM Plex Mono', monospace`;
    const w = ctx.measureText(text).width;
    ctx.fillStyle = PAPER; ctx.fillRect(x - w / 2 - 3, y - 7, w + 6, 14);
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, x, y);
  }

  function drawCircuit(circuit, W, H) {
    const nodes = circuit.nodes, edges = circuit.edges;
    if (!nodes.length) {
      ctx.fillStyle = INK_SOFT; ctx.font = `italic 15px 'Fraunces', serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("annotate genes with a promoter, then  circuit c = wire(…)", W / 2, H / 2);
      return;
    }
    const cx = W / 2, cy = H / 2 + 8, n = nodes.length;
    const R = n === 1 ? 0 : Math.min(W - 220, H - 150) * 0.42;
    const pos = {};
    ctx.font = `600 13px 'IBM Plex Mono', monospace`;
    nodes.forEach((name, i) => {
      const ang = -Math.PI / 2 + i * 2 * Math.PI / n;
      pos[name] = { x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), ang, w: ctx.measureText(name).width + 30, h: 30 };
    });

    // title
    ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.font = `italic 16px 'Fraunces', serif`;
    ctx.fillText(`circuit · ${circuit.name}`, cx, PAD);

    // edges under nodes
    for (const e of edges) {
      if (e.self) drawSelfLoop(pos[e.to], e);
      else if (!e.from) drawInputEdge(pos[e.to], e);
      else drawRegEdge(pos[e.from], pos[e.to], e);
    }
    for (const name of nodes) drawGeneNode(pos[name], name);
    drawCircuitLegend(edges, W, H);

    function drawGeneNode(p, name) {
      const x = p.x - p.w / 2, y = p.y - p.h / 2;
      roundRect(x, y, p.w, p.h, 8);
      ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = ANATOMY_COLOR.promoter; ctx.beginPath(); ctx.arc(x + 10, p.y, 3.5, 0, 7); ctx.fill();  // promoter dot
      ctx.fillStyle = INK; ctx.font = `600 13px 'IBM Plex Mono', monospace`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(name, p.x + 5, p.y);
    }
    function drawRegEdge(a, b, e) {
      const col = e.blocked ? CIRCUIT_BLOCKED : e.absent ? CIRCUIT_ABSENT : CIRCUIT_EDGE;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, off = 30;
      const cxp = mx - dy / len * off, cyp = my + dx / len * off;   // control point, consistent handedness
      const s = boundaryPoint(a, cxp, cyp), t = boundaryPoint(b, cxp, cyp);
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(e.blocked ? [5, 4] : e.absent ? [1.5, 3.5] : []);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.quadraticCurveTo(cxp, cyp, t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
      arrowHead(cxp, cyp, t.x, t.y, col);
      edgeLabel(cxp, cyp, e.factor, col);
      if (e.blocked) blockMark(cxp, cyp); else if (e.absent) absentMark(cxp, cyp);
    }
    function drawSelfLoop(p, e) {
      const col = e.blocked ? CIRCUIT_BLOCKED : e.absent ? CIRCUIT_ABSENT : CIRCUIT_SELF;
      const r = 15, topY = p.y - p.h / 2, loopCy = topY - r + 2;
      ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.setLineDash(e.blocked ? [5, 4] : e.absent ? [1.5, 3.5] : []);
      ctx.beginPath(); ctx.arc(p.x, loopCy, r, Math.PI * 0.62, Math.PI * 0.30, false); ctx.stroke(); ctx.setLineDash([]);
      arrowHead(p.x - 10, loopCy + 9, p.x - 3, topY + 2, col);   // back into the node top
      edgeLabel(p.x, loopCy - r - 2, e.factor, col);
      ctx.fillStyle = col; ctx.font = `italic 9px 'Fraunces', serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("latch", p.x + r + 12, loopCy);
      if (e.blocked) blockMark(p.x, loopCy - r - 2); else if (e.absent) absentMark(p.x, loopCy - r - 2);
    }
    function drawInputEdge(p, e) {
      const col = e.blocked ? CIRCUIT_BLOCKED : e.absent ? CIRCUIT_ABSENT : CIRCUIT_INPUT;
      const dirx = Math.cos(p.ang), diry = Math.sin(p.ang);   // outward from the graph centre
      const sx = p.x + dirx * 62, sy = p.y + diry * 62, t = boundaryPoint(p, sx, sy);
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(e.absent ? [1.5, 3.5] : [4, 3]);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
      arrowHead(sx, sy, t.x, t.y, col);
      // the input's source dot: filled when the factor is there, an empty ring when it is declared absent
      ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, 7);
      if (e.absent) { ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      edgeLabel((sx + t.x) / 2, (sy + t.y) / 2, e.factor, col);
      if (e.blocked) blockMark((sx + t.x) / 2, (sy + t.y) / 2); else if (e.absent) absentMark((sx + t.x) / 2, (sy + t.y) / 2);
    }
    function absentMark(x, y) {                    // a small ∅ above the edge label: the factor is not there
      ctx.strokeStyle = CIRCUIT_ABSENT; ctx.lineWidth = 1.5; ctx.setLineDash([]); const r = 4.5, yy = y - 10;
      ctx.beginPath(); ctx.arc(x, yy, r, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + r, yy - r); ctx.lineTo(x - r, yy + r); ctx.stroke();
    }
    function blockMark(x, y) {                     // a small ✕ above the edge label: chromatin shut it
      ctx.strokeStyle = CIRCUIT_SELF; ctx.lineWidth = 1.8; ctx.setLineDash([]); const s = 4, yy = y - 10;
      ctx.beginPath(); ctx.moveTo(x - s, yy - s); ctx.lineTo(x + s, yy + s); ctx.moveTo(x + s, yy - s); ctx.lineTo(x - s, yy + s); ctx.stroke();
    }
  }

  function drawCircuitLegend(edges, W, H) {
    const items = [["regulates", CIRCUIT_EDGE]];
    if (edges.some(e => e.self)) items.push(["autoregulates (latch)", CIRCUIT_SELF]);
    if (edges.some(e => !e.from && !e.self)) items.push(["external input", CIRCUIT_INPUT]);
    if (edges.some(e => e.blocked)) items.push(["blocked (chromatin)", CIRCUIT_BLOCKED]);
    if (edges.some(e => e.absent && !e.blocked)) items.push(["absent (factor not present)", CIRCUIT_ABSENT]);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = `600 10px 'IBM Plex Mono', monospace`;
    const widths = items.map(([t]) => 18 + ctx.measureText(t).width + 16);
    let x = (W - widths.reduce((a, b) => a + b, 0)) / 2, y = H - PAD - 4;
    for (let i = 0; i < items.length; i++) {
      const [t, c] = items[i];
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(/absent/.test(t) ? [1.5, 3.5] : /input|blocked/.test(t) ? [4, 3] : []);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = INK_SOFT; ctx.fillText(t, x + 18, y); x += widths[i];
    }
  }

  function renderInfo() {
    if (!info) return;
    const nts = model ? model.nucleotides : [];
    const aminos = model ? model.aminos : [];
    const strands = model ? model.strands : [];
    const groups = model ? (model.groups || []) : [];
    if (!groups.length && !nts.length && !aminos.length && !strands.length) { info.innerHTML = `<div class="clock"><span>—</span><span>nothing defined</span></div>`; return; }
    if (groups.length && !nts.length && !aminos.length && !strands.length) {
      const atoms = groups.reduce((n, g) => n + g.atoms.length, 0);
      const rows = [`<div class="clock"><span>${groups.length} group${groups.length > 1 ? "s" : ""}</span><span>${atoms} atom${atoms === 1 ? "" : "s"} · valence checks pass</span></div>`];
      for (const g of groups) rows.push(stat(g.name, `${g.formula}${g.charge ? ` · net ${chargeLabel(g.charge)}` : " · neutral"} · ${g.bonds.length} bond${g.bonds.length === 1 ? "" : "s"}`));
      info.innerHTML = rows.join("");
      return;
    }
    if (aminos.length && !strands.length) {
      const classes = CLASS_ORDER.filter(c => aminos.some(a => a.info.class === c));
      const rows = [`<div class="clock"><span>${aminos.length} amino acid${aminos.length > 1 ? "s" : ""}</span><span>${classes.length} class${classes.length === 1 ? "" : "es"}</span></div>`];
      for (const c of classes) {
        const members = aminos.filter(a => a.info.class === c).map(a => a.letter).join(" ");
        rows.push(`<div class="stat"><span class="k"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${AA_CLASS_COLOR[c]};margin-right:5px;vertical-align:middle"></span>${c}</span><span class="v">${members}</span></div>`);
      }
      info.innerHTML = rows.join("");
      return;
    }
    if (strands.length) {
      const polys = [...new Set(strands.map(s => s.polymer === "PROTEIN" ? "protein" : s.polymer))].join(" · ");
      const rows = [`<div class="clock"><span>${strands.length} strand${strands.length > 1 ? "s" : ""}</span><span>${polys}</span></div>`];
      for (const s of strands) {
        const len = s.seq.length;
        if (s.polymer === "PROTEIN") {
          rows.push(stat(s.name, `protein · ${len} aa`));
        } else {
          const gc = Math.round(100 * s.seq.filter(b => b === "G" || b === "C").length / len);
          const nIn = s.anatomy ? s.anatomy.regions.filter(r => r.kind === "intron").length : 0;
          const anat = s.anatomy ? ` · ${nIn} intron${nIn === 1 ? "" : "s"}` : "";
          rows.push(stat(s.name, `${s.polymer} · ${len} nt · ${gc}% GC${anat}`));
        }
      }
      // rung 7: recognition — factors (their declared key) and located sites
      const motifs = model.motifs || [], factors = model.factors || [], sites = model.sites || [];
      if (factors.length || motifs.length || sites.length) {
        rows.push(`<div class="clock"><span>recognition</span><span>${sites.length} locate${sites.length === 1 ? "" : "s"}</span></div>`);
        for (const f of factors) rows.push(stat(f.name, `recognizes ${f.consensus}`));
        for (const mo of motifs) if (!factors.some(f => f.motif === mo.name)) rows.push(stat(mo.name, `motif ${mo.consensus}`));
        for (const s of sites) {
          const n = s.hits.length;
          const at = n ? ` @ ${s.hits.map(h => h.start1).join(", ")}` : "";
          const addr = siteAddress(s.hits);
          rows.push(stat(s.name, `${s.factor || s.motif} · ${n} site${n === 1 ? "" : "s"}${at}${addr ? ` · ${addr}` : ""}`));
        }
      }
      // rung 10/11: the wiring graph — edges, self-loops, and any chromatin-blocked edges
      for (const c of (model.circuits || [])) {
        const loops = c.edges.filter(e => e.self).length, blocked = c.edges.filter(e => e.blocked).length, absent = c.edges.filter(e => e.absent && !e.blocked).length;
        rows.push(`<div class="clock"><span>circuit · ${c.name}</span><span>${c.edges.length} edge${c.edges.length === 1 ? "" : "s"}${loops ? ` · ${loops} latch` : ""}${blocked ? ` · ${blocked} blocked` : ""}${absent ? ` · ${absent} absent` : ""}</span></div>`);
        for (const e of c.edges) rows.push(stat(`${e.from || "input"} → ${e.to}`, `${e.factor}${e.self ? " · latch" : ""}${e.blocked ? " · blocked" : ""}${e.absent && !e.blocked ? " · absent" : ""}`));
      }
      // rung 12: mature products — the kept chains and what was cut away
      for (const p of (model.products || [])) {
        rows.push(`<div class="clock"><span>product · ${p.name}</span><span>${p.chains.length} chain${p.chains.length === 1 ? "" : "s"}</span></div>`);
        for (const c of p.chains) rows.push(stat(c.label, `${c.seq.length} aa`));
        if (p.removed.length) rows.push(stat("cut away", p.removed.map(r => `${r.label} ${r.seq.length}aa`).join(", ")));
      }
      info.innerHTML = rows.join("");
      return;
    }
    const set = [...new Set(nts.map(n => n.letter))];
    const purines = set.filter(l => S.baseInfo(l).class === "purine");
    const pyrim = set.filter(l => S.baseInfo(l).class === "pyrimidine");
    const dna = set.filter(l => S.baseInfo(l).polymers.includes("DNA"));
    const rna = set.filter(l => S.baseInfo(l).polymers.includes("RNA"));
    const rows = [];
    rows.push(`<div class="clock"><span>${nts.length} nucleotide${nts.length > 1 ? "s" : ""}</span><span>${set.length} distinct</span></div>`);
    rows.push(stat("purines", purines.join(" ") || "—"));
    rows.push(stat("pyrimidines", pyrim.join(" ") || "—"));
    rows.push(stat("usable in DNA", dna.join(" ") || "—"));
    rows.push(stat("usable in RNA", rna.join(" ") || "—"));
    info.innerHTML = rows.join("");
  }
  const stat = (k, v) => `<div class="stat"><span class="k">${k}</span><span class="v">${v}</span></div>`;

  // wiring
  editor.addEventListener("input", reparse);
  window.addEventListener("resize", resize);
  function load(src) { editor.value = src; reparse(); }

  editor.value = refs.source || "";
  requestAnimationFrame(() => { resize(); reparse(); });

  return { load, get model() { return model; } };
}

S.createApp = createApp;
})(typeof self !== "undefined" ? self : this);
