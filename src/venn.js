// Geometry for the Venn drawings. Pure: label sizes come from the caller.
// Shared by the page and by build/test.js (node).
(function (root) {
  "use strict";
  // superellipse |x/rx|^n + |y/ry|^n = 1: n = 2 is an ellipse, larger n is boxier
  const E = (cx, cy, rx, ry, n = 2) => ({ cx, cy, rx, ry, n });

  // point at least about m inside / outside shape e
  function inside(e, x, y, m = 0) {
    const rx = e.rx - m, ry = e.ry - m;
    if (rx <= 0 || ry <= 0) return false;
    return Math.abs((x - e.cx) / rx) ** e.n + Math.abs((y - e.cy) / ry) ** e.n <= 1;
  }
  function outside(e, x, y, m = 0) {
    return Math.abs((x - e.cx) / (e.rx + m)) ** e.n + Math.abs((y - e.cy) / (e.ry + m)) ** e.n >= 1;
  }
  function boxPts(b, n = 4) {
    const out = [], x0 = b.x - b.w / 2, y0 = b.y - b.h / 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([x0 + t * b.w, y0], [x0 + t * b.w, y0 + b.h], [x0, y0 + t * b.h], [x0 + b.w, y0 + t * b.h]);
    }
    return out;
  }
  const pw = (v, q) => Math.sign(v) * Math.abs(v) ** q;
  function ePts(e, N = 72, t0 = 0, t1 = 2 * Math.PI) {
    const out = [], q = 2 / e.n;
    for (let i = 0; i < N; i++) { const t = t0 + ((t1 - t0) * i) / N; out.push([e.cx + e.rx * pw(Math.cos(t), q), e.cy + e.ry * pw(Math.sin(t), q)]); }
    return out;
  }
  function bbox(P) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
  }
  const allIn = (es, P, m) => P.every(([x, y]) => es.every((e) => inside(e, x, y, m)));
  const boxIn = (e, b, m) => boxPts(b).every(([x, y]) => inside(e, x, y, m));
  const boxOut = (e, b, m) => boxPts(b).every(([x, y]) => outside(e, x, y, m));
  // a label box centered above the points P
  function above(P, z, gap = 5) {
    const b = bbox(P);
    return { x: (b.x0 + b.x1) / 2, y: b.y0 - gap - z.h / 2, w: z.w, h: z.h };
  }
  function search(ok, lo, hi) {
    while (!ok(hi)) hi = lo + (hi - lo) * 1.6;
    for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    return hi;
  }

  // smallest shape with the aspect of P's bounding box that holds P at distance m
  function fitEnclose(P, m, n = 2) {
    const b = bbox(P), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const X = Math.max(1, (b.x1 - b.x0) / 2), Y = Math.max(1, (b.y1 - b.y0) / 2);
    const s = search((s) => allIn([E(cx, cy, s * X + m, s * Y + m, n)], P, m), 0.9, 1.6);
    return E(cx, cy, s * X + m, s * Y + m, n);
  }
  // two equal shapes whose overlap holds P at distance m: L sticks out by 2c to the left and 2v
  // at the top, R to the right and at the bottom. Picks the proportions that make the pair fit
  // smallest in a box of the given aspect.
  function fitLens(P, c, m, n = 2, aspect = 1.6, v = 0) {
    const b = bbox(P), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    let best = null;
    for (let k = 0.4; k <= 1.31; k += 0.025) {
      const a = search((a) => allIn([E(cx - c, cy - v, a, k * a, n), E(cx + c, cy + v, a, k * a, n)], P, m), c + m, c + m + 60);
      const score = Math.max((a + c) / aspect, k * a + v);
      if (!best || score < best.score) best = { a, b: k * a, score };
    }
    return { L: E(cx - c, cy - v, best.a, best.b, n), R: E(cx + c, cy + v, best.a, best.b, n) };
  }
  // distance from o along unit u to the boundary of e (o inside e)
  function exitDist(e, o, u) {
    const px = o[0] - e.cx, py = o[1] - e.cy;
    const A = (u[0] / e.rx) ** 2 + (u[1] / e.ry) ** 2;
    const B = 2 * ((px * u[0]) / e.rx ** 2 + (py * u[1]) / e.ry ** 2);
    const C = (px / e.rx) ** 2 + (py / e.ry) ** 2 - 1;
    return (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
  }
  const unit = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

  // k ≥ 2 overlapping ellipses around a common core, each with its label in its own part
  function petals(zs, m) {
    const k = zs.length;
    const ang = { 2: [180, 0], 3: [90, 210, 330], 4: [45, 135, 225, 315] }[k] || zs.map((_, i) => 90 + (360 * i) / k);
    const dirs = ang.map(unit);
    const alpha = k === 2 ? 0.5 : k === 3 ? 0.62 : 0.8;
    const W = Math.max(...zs.map((z) => z.w)), H = Math.max(...zs.map((z) => z.h));
    for (let r = Math.max(W / 2, H) + 4; r < 600; r *= 1.04) {
      const rx = r * 1.2, ry = r;
      const es = dirs.map(([ux, uy]) => E(alpha * rx * ux, alpha * ry * uy, rx, ry));
      const labs = [];
      for (let i = 0; i < k && labs.length === i; i++) {
        const good = [];
        for (let s = 1; s >= -0.4; s -= 0.02) {
          const b = { x: es[i].cx + s * dirs[i][0] * rx, y: es[i].cy + s * dirs[i][1] * ry, w: zs[i].w, h: zs[i].h };
          if (boxIn(es[i], b, m) && es.every((e, j) => j === i || boxOut(e, b, m))) good.push(b);
        }
        if (good.length) labs.push(good[Math.floor(good.length / 2)]);
      }
      if (labs.length === k) return es.map((e, i) => ({ e, lab: labs[i] }));
    }
    throw new Error("petals: no fit");
  }

  // p ≥ 3 overlapping ellipses that all hold SP; labels sit just outside each one's own bulge
  function radial(SP, zs, m) {
    const b = bbox(SP), o = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const X = (b.x1 - b.x0) / 2, Y = (b.y1 - b.y0) / 2, k = Y / X;
    const dirs = (zs.length === 3 ? [210, 330, 90] : zs.length === 4 ? [225, 315, 45, 135] : zs.map((_, i) => 270 + (360 * i) / zs.length)).map(unit);
    for (let dl = 10; dl < 200; dl += 2) {
      const es = dirs.map(([ux, uy]) => {
        const cx = o[0] + dl * ux, cy = o[1] + dl * uy;
        const rx = search((rx) => allIn([E(cx, cy, rx, k * rx)], SP, m), 1, X + dl + 10);
        return E(cx, cy, rx, k * rx);
      });
      const thick = dirs.map((u, i) => exitDist(es[i], o, u) - Math.max(...es.filter((_, j) => j !== i).map((e) => exitDist(e, o, u))));
      if (Math.min(...thick) < 28) continue; // each one bulges out visibly beyond the others
      const labs = dirs.map((u, i) => {
        const z = zs[i];
        let t = exitDist(es[i], o, u) + 5 + Math.abs(u[0]) * z.w / 2 + Math.abs(u[1]) * z.h / 2;
        let lab;
        for (;;) { lab = { x: o[0] + t * u[0], y: o[1] + t * u[1], w: z.w, h: z.h }; if (es.every((e) => boxOut(e, lab, 2))) break; t += 2; }
        return lab;
      });
      return es.map((e, i) => ({ e, lab: labs[i] }));
    }
    throw new Error("radial: no fit");
  }

  // ---------- paths and normalization ----------
  const f = (n) => Math.round(n * 10) / 10;
  const poly = (P) => "M" + P.map(([x, y]) => `${f(x)},${f(y)}`).join("L") + "Z";
  function ePath(e) {
    if (e.n !== 2) return poly(ePts(e, 240));
    return `M${f(e.cx - e.rx)},${f(e.cy)}a${f(e.rx)},${f(e.ry)} 0 1,0 ${f(2 * e.rx)},0a${f(e.rx)},${f(e.ry)} 0 1,0 ${f(-2 * e.rx)},0Z`;
  }
  // the arc of A's boundary that lies inside B, in A's (clockwise) order
  function arcInside(A, B) {
    const P = ePts(A, 480), ins = P.map(([x, y]) => inside(B, x, y));
    const start = ins.findIndex((v, i) => v && !ins[(i + P.length - 1) % P.length]);
    const out = [];
    for (let i = 0; i < P.length; i++) { const j = (start + i) % P.length; if (!ins[j]) break; out.push(P[j]); }
    return out;
  }
  // overlap of two equal shapes side by side: boundary of L inside R, then boundary of R inside L
  function lensPath(L, R) {
    const mid = (L.cx + R.cx) / 2;
    if (L.n !== 2 || L.cy !== R.cy) return poly(arcInside(L, R).concat(arcInside(R, L)));
    const h = L.ry * Math.sqrt(1 - ((mid - L.cx) / L.rx) ** 2);
    return `M${f(mid)},${f(L.cy - h)}A${f(R.rx)},${f(R.ry)} 0 0,0 ${f(mid)},${f(L.cy + h)}A${f(L.rx)},${f(L.ry)} 0 0,0 ${f(mid)},${f(L.cy - h)}Z`;
  }
  function finish(regs, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of regs) {
      for (const e of r.e ? [r.e] : r.lens) { x0 = Math.min(x0, e.cx - e.rx); x1 = Math.max(x1, e.cx + e.rx); y0 = Math.min(y0, e.cy - e.ry); y1 = Math.max(y1, e.cy + e.ry); }
      const l = r.lab;
      x0 = Math.min(x0, l.x - l.w / 2); x1 = Math.max(x1, l.x + l.w / 2); y0 = Math.min(y0, l.y - l.h / 2); y1 = Math.max(y1, l.y + l.h / 2);
    }
    const dx = pad - x0, dy = pad - y0;
    const mv = (e) => E(e.cx + dx, e.cy + dy, e.rx, e.ry, e.n);
    const regions = regs.map((r) => {
      const o = Object.assign({}, r, { lab: Object.assign({}, r.lab, { x: r.lab.x + dx, y: r.lab.y + dy }) });
      if (r.e) { o.e = mv(r.e); o.d = ePath(o.e); } else { o.lens = r.lens.map(mv); o.d = lensPath(o.lens[0], o.lens[1]); }
      return o;
    });
    return { regions, width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad };
  }

  // ---------- layouts ----------
  // Arithmetic hierarchy: a chain of nested regions, then lenses (left, right, overlap), then enclosing regions.
  function ah(spec, size) {
    const N = 3, levels = [];
    let P = [];
    const ring = (id) => {
      const z = size(id);
      const lab = P.length ? above(P, z) : { x: 0, y: 0, w: z.w, h: z.h };
      const e = fitEnclose(P.concat(boxPts(lab)), 9, N);
      levels.push([{ id, e, lab }]);
      P = ePts(e);
    };
    spec.chain.forEach(ring);
    for (const [l, r, d] of spec.lenses) {
      const zl = size(l), zr = size(r), zd = size(d);
      const lab = above(P, zd);
      // each side sticks out by a sixth of its width or more, so the overlap reads as one
      const Q = P.concat(boxPts(lab));
      const V = 10; // vertical shift, so the two tops (and bottoms) do not run together
      let c = Math.max(zl.w, zr.w) / 2 + 12, fit = fitLens(Q, c, 9, N, 1.6, V);
      for (let i = 0; i < 8 && c < 0.16 * fit.L.rx - 0.5; i++) { c = 0.16 * fit.L.rx; fit = fitLens(Q, c, 9, N, 1.6, V); }
      const { L, R } = fit;
      const mid = (L.cx + R.cx) / 2;
      levels.push([
        { id: l, e: L, lab: { x: mid - L.rx, y: L.cy, w: zl.w, h: zl.h } },
        { id: r, e: R, lab: { x: mid + R.rx, y: R.cy, w: zr.w, h: zr.h } },
        { id: d, lens: [L, R], lab },
      ]);
      P = ePts(L).concat(ePts(R));
    }
    spec.outer.forEach(ring);
    return finish(levels.reverse().flat(), 14);
  }

  // One class s with its tight upper classes (ups) around it and tight lower classes (downs) inside it.
  function local(s, ups, downs, size) {
    const kids = [];
    let P = [];
    if (downs.length === 1) {
      const z = size(downs[0]), lab = { x: 0, y: 0, w: z.w, h: z.h };
      const e = fitEnclose(boxPts(lab), 7);
      kids.push({ id: downs[0], role: "k", e, lab });
    } else if (downs.length > 1) {
      petals(downs.map(size), 3).forEach((p, i) => kids.push({ id: downs[i], role: "k", e: p.e, lab: p.lab }));
    }
    P = kids.flatMap((k) => ePts(k.e));
    const zs = size(s);
    const labS = P.length ? above(P, zs, 4) : { x: 0, y: 0, w: zs.w, h: zs.h };
    const sE = fitEnclose(P.concat(boxPts(labS)), 8);
    const SP = ePts(sE);
    const pars = [];
    if (ups.length === 1) {
      const z = size(ups[0]), lab = above(SP, z, 4);
      pars.push({ id: ups[0], role: "p", e: fitEnclose(SP.concat(boxPts(lab)), 7), lab });
    } else if (ups.length === 2) {
      const z0 = size(ups[0]), z1 = size(ups[1]);
      const c = Math.max(z0.w, z1.w) / 2 + 9;
      const { L, R } = fitLens(SP, c, 7, 2, 1.2);
      const mid = (L.cx + R.cx) / 2;
      pars.push({ id: ups[0], role: "p", e: L, lab: { x: mid - L.rx, y: L.cy, w: z0.w, h: z0.h } },
                { id: ups[1], role: "p", e: R, lab: { x: mid + R.rx, y: R.cy, w: z1.w, h: z1.h } });
    } else if (ups.length > 2) {
      radial(SP, ups.map(size), 7).forEach((p, i) => pars.push({ id: ups[i], role: "p", e: p.e, lab: p.lab, out: true }));
    }
    return finish([...pars, { id: s, role: "s", e: sE, lab: labS }, ...kids], 4);
  }

  // ---------- tests on finished drawings ----------
  function inRegion(r, x, y, m = 0) { return r.e ? inside(r.e, x, y, m) : r.lens.every((e) => inside(e, x, y, m)); }
  function outRegion(r, x, y, m = 0) { return r.e ? outside(r.e, x, y, m) : r.lens.some((e) => outside(e, x, y, m)); }
  function boundary(r) {
    if (r.e) return ePts(r.e, 240);
    const [L, R] = r.lens;
    return ePts(L, 240).filter(([x, y]) => inside(R, x, y)).concat(ePts(R, 240).filter(([x, y]) => inside(L, x, y)));
  }

  const api = { ah, local, inRegion, outRegion, boundary, boxPts };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZooVenn = api;
})(this);
