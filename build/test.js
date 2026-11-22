// Layout lint and sanity checks: node build/test.js
const fs = require("fs"), path = require("path");
const { buildModel } = require("../src/core.js");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "out/data.json"), "utf8"));
const M = buildModel(data);
const CX = 96, RY = 46;
const NOTABLE = new Set(["ip", "qip", "mip", "mipstar", "postbqp", "psharpp", "sl", "sac1", "sbqp", "pnp", "conl"]);
const plain = (s) => s.replace(/[{}]/g, "").replace(/[\^_](\S)/g, "$1");
function box(n) {
  const c = M.C[n.id];
  const al = data.classes.filter((k) => k.rep === c.rep && k.id !== c.id && NOTABLE.has(k.id));
  const w1 = plain(c.label).length * 8.2 + 22;
  const w2 = al.length ? ("= " + al.map((k) => plain(k.label)).join(" = ")).length * 6.2 + 16 : 0;
  const w = Math.max(44, w1, w2), h = al.length || n.sub ? 40 : 28;
  return { id: n.id, cx: n.x * CX, cy: -n.y * RY, w, h };
}
function segHitsBox(x1, y1, x2, y2, b, pad = 4) {
  // sample the segment
  for (let t = 0.04; t <= 0.96; t += 0.02) {
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    if (Math.abs(x - b.cx) < b.w / 2 + pad && Math.abs(y - b.cy) < b.h / 2 + pad) return true;
  }
  return false;
}
const only = process.argv[2];
for (const v of data.views) {
  if (only && v.id !== only) continue;
  const ids = v.nodes.map((n) => n.id);
  const E = M.hasse(ids);
  const B = Object.fromEntries(v.nodes.map((n) => [n.id, box(n)]));
  console.log(`\n== ${v.id}: ${ids.length} nodes, ${E.length} edges`);
  console.log(E.map((e) => `${e.from}->${e.to}${e.strict ? "!" : ""}${e.isNew ? "*" : ""}`).join("  "));
  const issues = [];
  for (const e of E) {
    const a = B[e.from], b = B[e.to];
    if (a.cy <= b.cy) issues.push(`edge goes down/flat: ${e.from}->${e.to}`);
    for (const n of Object.values(B)) {
      if (n.id === e.from || n.id === e.to) continue;
      if (segHitsBox(a.cx, a.cy - a.h / 2, b.cx, b.cy + b.h / 2, n)) issues.push(`edge ${e.from}->${e.to} crosses node ${n.id}`);
    }
  }
  const bs = Object.values(B);
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j];
    if (Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 6 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + 6) issues.push(`overlap ${a.id} / ${b.id}`);
  }
  console.log(issues.length ? issues.join("\n") : "layout ok");
}
// spot checks
const show = (a, b) => { const r = M.relation(a, b); console.log(`${a} vs ${b}: cat=${M.category(a, b)} ab=${r.ab} ba=${r.ba} nsubAB=${!!r.nsubAB} nsubBA=${!!r.nsubBA} osepAB=${!!r.osepAB} osepBA=${!!r.osepBA} neq=${!!r.neq} newAB=${r.newAB}`); };
if (!only) [["p", "exp"], ["bqp", "ph"], ["np", "bqp"], ["conp", "ip"], ["re", "core"], ["polyl", "p"], ["p", "np"], ["nexp", "re"], ["ac0", "nc1"], ["qip", "pspace"], ["bpp", "o2p"], ["szk", "bqp"]].forEach(([a, b]) => show(a, b));
