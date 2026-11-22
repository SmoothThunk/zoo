// Checks the Venn drawings against the proven inclusions: node build/venn_test.js
// Uses estimated label sizes (the page measures the real ones).
const fs = require("fs"), path = require("path");
const { buildModel } = require("../src/core.js");
const V = require("../src/venn.js");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "out/data.json"), "utf8"));
const M = buildModel(data);
const plain = (s) => s.replace(/[{}]/g, "").replace(/[\^_](\S)/g, "$1");
const len = (id) => plain(M.C[id].label).length;

function check(R, tag) {
  const bad = [];
  for (const u of R) for (const v of R) {
    if (u === v) continue;
    const ub = V.boundary(u);
    if (M.inc(u.id, v.id)) {
      if (!ub.every(([x, y]) => V.inRegion(v, x, y, -0.6))) bad.push(`${u.id} should be drawn inside ${v.id}`);
    } else if (!ub.some(([x, y]) => V.outRegion(v, x, y, 1))) bad.push(`${u.id} drawn inside ${v.id}, which is not proven`);
  }
  for (const u of R) {
    const pts = V.boxPts(u.lab);
    if (!u.out && !pts.every(([x, y]) => V.inRegion(u, x, y, 1))) bad.push(`label ${u.id} not inside its region`);
    for (const v of R) {
      if (v === u || (!u.out && M.inc(u.id, v.id))) continue;
      if (!pts.every(([x, y]) => V.outRegion(v, x, y, 1))) bad.push(`label ${u.id} overlaps region ${v.id}`);
    }
    for (const v of R) {
      if (v === u) continue;
      const a = u.lab, b = v.lab;
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) bad.push(`labels ${u.id} / ${v.id} overlap`);
    }
  }
  return bad.map((s) => `${tag}: ${s}`);
}

let issues = [];
// arithmetic hierarchy drawing
for (const v of data.views.filter((v) => v.venn)) {
  const S = v.venn, ids = v.nodes.map((n) => n.id);
  const drawn = [...S.chain, ...S.lenses.flat(), ...S.outer];
  const missing = ids.filter((id) => !drawn.includes(id)), extra = drawn.filter((id) => !ids.includes(id));
  if (missing.length || extra.length) issues.push(`${v.id}: missing ${missing} extra ${extra}`);
  const cover = new Set();
  S.chain.forEach((c, i) => cover.add(`${c}->${S.chain[i + 1] || S.lenses[0][2]}`));
  S.lenses.forEach(([l, r, d], i) => {
    cover.add(`${d}->${l}`); cover.add(`${d}->${r}`);
    const up = S.lenses[i + 1] ? S.lenses[i + 1][2] : S.outer[0];
    cover.add(`${l}->${up}`); cover.add(`${r}->${up}`);
  });
  S.outer.forEach((c, i) => { if (S.outer[i + 1]) cover.add(`${c}->${S.outer[i + 1]}`); });
  const hasse = new Set(M.hasse(ids).map((e) => `${e.from}->${e.to}`));
  for (const e of cover) if (!hasse.has(e)) issues.push(`${v.id}: drawn as tight but not a Hasse edge: ${e}`);
  for (const e of hasse) if (!cover.has(e)) issues.push(`${v.id}: Hasse edge not drawn as tight: ${e}`);
  for (const [l, r] of S.lenses) if (!M.nsub(l, r) || !M.nsub(r, l)) issues.push(`${v.id}: ${l} and ${r} overlap in the drawing but are not proven incomparable`);
  const alias = { re: 7 };
  const out = V.ah(S, (id) => ({ w: Math.max(len(id) * 8.3, (alias[id] || 0) * 6.4) + 6, h: alias[id] ? 32 : 20 }));
  issues = issues.concat(check(out.regions, v.id + " venn"));
  console.log(`${v.id} venn: ${Math.round(out.width)} x ${Math.round(out.height)}`);
}
// side-panel drawings for every class of every view
let worst = { w: 0, id: "" };
for (const v of data.views) {
  const ids = v.nodes.map((n) => n.id), E = M.hasse(ids);
  for (const s of ids) {
    const ups = E.filter((e) => e.from === s).map((e) => e.to), downs = E.filter((e) => e.to === s).map((e) => e.from);
    let out;
    try { out = V.local(s, ups, downs, (id) => ({ w: len(id) * 7.4 + 6, h: 16 })); }
    catch (err) { issues.push(`${v.id}/${s}: ${err.message}`); continue; }
    issues = issues.concat(check(out.regions, `${v.id}/${s}`));
    if (out.width > worst.w) worst = { w: out.width, h: out.height, id: `${v.id}/${s} (${ups.length} up, ${downs.length} down)` };
  }
}
console.log(`widest panel drawing: ${worst.id}, ${Math.round(worst.w)} x ${Math.round(worst.h)}`);
console.log(issues.length ? issues.join("\n") : "venn ok");
