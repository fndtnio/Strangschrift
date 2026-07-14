/* =====================================================================
 * STRANGSCHRIFT — 3D render module (Stage A: the DNA double helix)
 *
 * A SECOND renderer, parallel to strangschrift-render.js (the 2D card view).
 * Both are pure views over the SAME parsed model from the core; neither adds
 * language. This one draws a `dna` strand and its Watson-Crick partner as a
 * B-form double helix in three.js. It replaces the hand-coded dna_double_helix.html.
 *
 * The honesty line (the whole family hangs on it): the helix is COMPUTED.
 * B-form geometry — antiparallel strands, ~10.5 bp/turn, a rise per step, the
 * unequal major/minor grooves — is a FACT of duplex DNA, not a guess, so it is
 * derived here from nothing but the sequence. The partner strand is the true
 * element-wise complement (from the core). Nothing is DECLARED; a declared fold
 * (the RNA bend) is Stage B and needs a real language keyword first.
 *
 * Two layers, split so the geometry is testable without a browser:
 *   • PURE  — duplexFromModel() + helixCoordinates(): no THREE, no DOM. These
 *             are the math; the tests exercise them in Node.
 *   • VIEW  — createHelixView(): builds the three.js scene from the pure output.
 *             Only runs in the browser (needs the global THREE).
 *
 * UMD-wrapped like the core: window.Strangschrift3D in the browser, require() in
 * Node (where it pulls the core from ./strangschrift.js for complement/pairBonds).
 * ===================================================================== */
(function (root, factory) {
  const nodeCore = (typeof module !== "undefined" && module.exports)
    ? (() => { try { return require("./strangschrift.js"); } catch (e) { return null; } })()
    : null;
  const api = factory(nodeCore);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Strangschrift3D = api;
})(typeof self !== "undefined" ? self : this, function (NODE_CORE) {
"use strict";

// the language core: window.Strangschrift in the browser, the require()d module
// in Node. The 3D view never re-implements chemistry — complement and the H-bond
// count come from the one place they live.
function core() {
  if (typeof window !== "undefined" && window.Strangschrift) return window.Strangschrift;
  if (NODE_CORE) return NODE_CORE;
  throw new Error("Strangschrift core not found (load strangschrift.js first)");
}

/* ---------------------------------------------------------------------
 * PURE: pick the duplex to draw from a parsed model.
 * Rule — take the first LITERAL dna strand as the reference (the one the user
 * typed, e.g. the coding strand); if there's no literal, the first dna strand.
 * The partner is always the true Watson-Crick complement, computed by the core
 * (element-wise, so position i pairs with position i). If the model already
 * declares that partner (a `complement(...)` strand), we borrow its NAME for the
 * label — but the sequence is the computed one either way, so the picture can't
 * drift from the chemistry. Returns null when there's no DNA to show.
 * ------------------------------------------------------------------- */
function duplexFromModel(model) {
  const dna = ((model && model.strands) || []).filter(s => s.polymer === "DNA");
  if (!dna.length) return null;
  const ref = dna.find(s => !s.source) || dna[0];
  const C = core();
  const partnerSeq = C.complement(ref.seq, "DNA");
  const declared = dna.find(s => s !== ref && sameSeq(s.seq, partnerSeq));
  const pairs = ref.seq.map((b, i) => ({ a: b, b: partnerSeq[i], bonds: C.pairBonds(b, partnerSeq[i]) }));
  return {
    reference: { name: ref.name, seq: ref.seq.slice(), fivePrimeAt: ref.fivePrimeAt || "left" },
    partner:   { name: declared ? declared.name : null, seq: partnerSeq, computed: !declared },
    pairs,
  };
}

function sameSeq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/* ---------------------------------------------------------------------
 * PURE: B-form helix coordinates for n base pairs.
 * The reference strand runs down one helix, the partner down the other. The two
 * backbones are NOT diametrically opposite — they're offset by the minor-groove
 * angle, which is exactly what makes B-DNA's grooves unequal. Base i of each
 * strand sits at the same height, so the rung connecting them is a chord across
 * the helix (not through the axis). Units are arbitrary (a clean drawing scale),
 * but the PROPORTIONS are B-form: pitch/diameter ≈ real DNA.
 * Returns { a:[{x,y,z}], b:[{x,y,z}], height } — a is the reference strand.
 * ------------------------------------------------------------------- */
const HELIX_DEFAULTS = {
  radius: 1.15,       // helix radius (half the diameter)
  rise: 0.46,         // vertical rise per base pair
  twistDeg: 34.3,     // twist per base pair → 360/34.3 ≈ 10.5 bp per turn (B-form)
  grooveOffsetDeg: 150, // angular offset of the second backbone → unequal grooves
  phaseDeg: 0,
};

function helixCoordinates(n, opts) {
  const o = Object.assign({}, HELIX_DEFAULTS, opts || {});
  const twist = (o.twistDeg * Math.PI) / 180;
  const groove = (o.grooveOffsetDeg * Math.PI) / 180;
  const phase = (o.phaseDeg * Math.PI) / 180;
  const height = (n - 1) * o.rise;
  const a = [], b = [];
  for (let i = 0; i < n; i++) {
    const y = height / 2 - i * o.rise;         // base 0 at the top
    const aAng = phase + i * twist;
    const bAng = phase + i * twist + groove;
    a.push({ x: o.radius * Math.cos(aAng), y, z: o.radius * Math.sin(aAng) });
    b.push({ x: o.radius * Math.cos(bAng), y, z: o.radius * Math.sin(bAng) });
  }
  return { a, b, height };
}

/* ---------------------------------------------------------------------
 * VIEW: the three.js helix. Browser only (needs the global THREE). Returns a
 * small handle: load(src) reparses + rebuilds; setAutoRotate/dispose for the shell.
 * Pointer-drag rotates the model, wheel dollies — no OrbitControls dependency.
 * ------------------------------------------------------------------- */

// Strangschrift's per-base colours (the paper theme), shared with the 2D cards.
const BASE_COLOR = { A: 0x1f7a6d, C: 0x3d7fa6, G: 0xb98a1d, T: 0xc8451f, U: 0x7b5cd6 };
const BACKBONE_A = 0x3a4a63;   // reference strand backbone (ink)
const BACKBONE_B = 0x9aa2b2;   // partner strand backbone (lighter, to tell them apart)
const BOND_COLOR = 0x8f9488;   // hydrogen-bond rungs
const INK = 0x22304a;

function createHelixView(refs) {
  if (typeof THREE === "undefined") throw new Error("three.js (THREE) must load before the 3D view");
  const container = refs.container;
  const onStatus = refs.onStatus || (() => {});

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
  camera.position.set(0, 0, 12);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.82));
  const key = new THREE.DirectionalLight(0xffffff, 0.5);
  key.position.set(4, 8, 10);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.25);
  fill.position.set(-6, -3, 4);
  scene.add(fill);

  const spin = new THREE.Group();        // holds the helix; this is what rotates
  scene.add(spin);
  let helix = null;                       // current built group
  let autoRotate = true;
  let contentHeight = 0;                  // helix height, kept so resize can re-fit
  const CONTENT_HALF_W = 1.7;             // horizontal reach: radius + label sprite + pad

  // --- geometry builders -------------------------------------------------
  function letterSprite(letter) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#ffffff";
    g.font = "700 78px 'IBM Plex Mono', ui-monospace, monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(letter, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.scale.set(0.5, 0.5, 1);
    return spr;
  }

  function baseNode(letter) {
    const grp = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 20, 16),
      new THREE.MeshLambertMaterial({ color: BASE_COLOR[letter] != null ? BASE_COLOR[letter] : 0x888888 })
    );
    grp.add(sphere);
    const spr = letterSprite(letter);
    spr.position.set(0, 0, 0);
    grp.add(spr);
    return grp;
  }

  const V = p => new THREE.Vector3(p.x, p.y, p.z);

  function backboneTube(points, color) {
    const curve = new THREE.CatmullRomCurve3(points.map(V));
    const geo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 4), 0.085, 8, false);
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  }

  // one thin cylinder from p to q (Vector3), radius r
  const YUP = new THREE.Vector3(0, 1, 0);
  function rod(p, q, r, color) {
    const dir = new THREE.Vector3().subVectors(q, p);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(r, r, len, 6, 1, true);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.85 }));
    mesh.position.copy(p).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(YUP, dir.clone().normalize());
    return mesh;
  }

  // the `bonds` parallel hydrogen-bond rungs between a base pair, echoing the 2D
  // view's "2 rungs for A·T, 3 for G·C" — the real H-bond counts, from the core.
  function bondRungs(pa, pb, bonds) {
    const meshes = [];
    const axis = new THREE.Vector3().subVectors(pb, pa);
    // an offset direction perpendicular to the rung and to the vertical
    let perp = new THREE.Vector3().crossVectors(axis, YUP);
    if (perp.lengthSq() < 1e-6) perp = new THREE.Vector3(1, 0, 0);
    perp.normalize();
    const spread = 0.075;
    for (let k = 0; k < bonds; k++) {
      const t = bonds === 1 ? 0 : (k - (bonds - 1) / 2) * spread * 2;
      const off = perp.clone().multiplyScalar(t);
      // shorten the rung a touch so it reads as bonds between spheres, not through them
      const a = pa.clone().add(off).lerp(pb.clone().add(off), 0.16);
      const b = pa.clone().add(off).lerp(pb.clone().add(off), 0.84);
      meshes.push(rod(a, b, 0.028, BOND_COLOR));
    }
    return meshes;
  }

  function endLabel(text, p) {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#22304a";
    g.font = "600 34px 'IBM Plex Mono', ui-monospace, monospace";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, 64, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.scale.set(0.8, 0.4, 1);
    spr.position.copy(p);
    return spr;
  }

  function disposeGroup(grp) {
    grp.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }

  function clear() {
    if (helix) { spin.remove(helix); disposeGroup(helix); helix = null; }
  }

  function build(duplex) {
    clear();
    helix = new THREE.Group();
    const seqA = duplex.reference.seq;
    const n = seqA.length;
    const coords = helixCoordinates(n);
    const A = coords.a.map(V), B = coords.b.map(V);

    helix.add(backboneTube(coords.a, BACKBONE_A));
    helix.add(backboneTube(coords.b, BACKBONE_B));

    for (let i = 0; i < n; i++) {
      // hydrogen-bond rungs first (behind the spheres)
      for (const m of bondRungs(A[i], B[i], duplex.pairs[i].bonds)) helix.add(m);
      const na = baseNode(duplex.pairs[i].a); na.position.copy(A[i]); helix.add(na);
      const nb = baseNode(duplex.pairs[i].b); nb.position.copy(B[i]); helix.add(nb);
    }

    // 5'/3' end markers — the reference strand's 5' is up (base 0), the partner
    // is antiparallel so its 5' is down. Makes the duplex read antiparallel.
    const top = coords.height / 2, bot = -coords.height / 2;
    helix.add(endLabel("5′", A[0].clone().add(new THREE.Vector3(0, 0.55, 0))));
    helix.add(endLabel("3′", A[n - 1].clone().add(new THREE.Vector3(0, -0.55, 0))));
    helix.add(endLabel("3′", B[0].clone().add(new THREE.Vector3(0, 0.55, 0))));
    helix.add(endLabel("5′", B[n - 1].clone().add(new THREE.Vector3(0, -0.55, 0))));

    spin.add(helix);
    frameCamera(coords.height);

    const partnerLabel = duplex.partner.computed
      ? "computed complement"
      : "template “" + duplex.partner.name + "”";
    onStatus({
      ok: true,
      bp: n,
      title: "double helix — B-form geometry computed from the sequence",
      detail: n + " bp · reference “" + duplex.reference.name + "” + " + partnerLabel +
              " · A·T = 2 H-bonds, G·C = 3 · antiparallel, ~10.5 bp/turn, unequal grooves",
    });
  }

  // Pull the camera back far enough that the whole helix fits — in BOTH axes, at
  // the current viewport aspect. A tall helix in a wide/short iframe (the mdbook
  // case) is height-limited; a narrow tall frame is width-limited. Take whichever
  // distance is larger so nothing clips, then a little breathing room.
  function fitCamera() {
    const fovV = (camera.fov * Math.PI) / 180;
    const aspect = camera.aspect || 1;
    const halfH = contentHeight / 2 + 0.7;             // vertical extent + padding
    const distForHeight = halfH / Math.tan(fovV / 2);
    const distForWidth = CONTENT_HALF_W / (Math.tan(fovV / 2) * aspect);
    const dist = Math.max(distForHeight, distForWidth) * 1.06;
    camera.position.set(0, 0, Math.max(6, dist));
    camera.lookAt(0, 0, 0);
  }
  function frameCamera(height) { contentHeight = height; fitCamera(); }

  function load(src) {
    let parsed;
    try { parsed = core().parseModel(src); }
    catch (e) { clear(); onStatus({ ok: false, title: "parse failed", detail: e.message }); return; }
    const duplex = duplexFromModel(parsed.model);
    if (!duplex) {
      clear();
      onStatus({ ok: false, title: "no DNA strand to render", detail: "the 3D helix view needs a `dna` strand (Stage A shows DNA duplexes only)" });
      return;
    }
    build(duplex);
  }

  // --- interaction + loop ------------------------------------------------
  let dragging = false, lastX = 0, lastY = 0;
  const el = renderer.domElement;
  el.style.touchAction = "none";
  el.style.cursor = "grab";
  el.addEventListener("pointerdown", e => { dragging = true; autoRotate = false; lastX = e.clientX; lastY = e.clientY; el.style.cursor = "grabbing"; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    spin.rotation.y += dx * 0.01;
    spin.rotation.x = Math.max(-1.2, Math.min(1.2, spin.rotation.x + dy * 0.01));
  });
  const endDrag = e => { dragging = false; el.style.cursor = "grab"; try { el.releasePointerCapture(e.pointerId); } catch (_) {} };
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
  el.addEventListener("wheel", e => {
    e.preventDefault();
    const f = 1 + Math.sign(e.deltaY) * 0.08;
    camera.position.z = Math.max(4, Math.min(60, camera.position.z * f));
  }, { passive: false });

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // updateStyle:true (the default) — Three.js sets the canvas CSS size to w×h.
    // Without it, on a retina display (devicePixelRatio 2) the canvas renders at
    // its raw buffer size (2×) and overflows the container to the right/bottom.
    renderer.setSize(w, h);
    fitCamera();                          // re-fit: aspect drives the framing
  }
  const ro = (typeof ResizeObserver !== "undefined") ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container); else window.addEventListener("resize", resize);
  resize();

  let raf = 0;
  (function tick() {
    raf = requestAnimationFrame(tick);
    if (autoRotate && !dragging) spin.rotation.y += 0.0035;
    renderer.render(scene, camera);
  })();

  return {
    load,
    setAutoRotate(v) { autoRotate = !!v; },
    resetView() { spin.rotation.set(0, 0, 0); autoRotate = true; fitCamera(); },
    dispose() {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect(); else window.removeEventListener("resize", resize);
      clear();
      renderer.dispose();
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}

return { duplexFromModel, helixCoordinates, createHelixView, HELIX_DEFAULTS, BASE_COLOR };
});
