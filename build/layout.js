// Optimize x positions of view nodes (rows stay as given) to avoid edges crossing nodes.
// node build/layout.js  -> build/out/layout.json
const fs = require("fs"), path = require("path");
const { buildModel } = require("../src/core.js");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "out/data.json"), "utf8"));
const M = buildModel(data);
const CX = 96, RY = 46;
const NOTABLE = new Set(["ip", "qip", "mip", "mipstar", "postbqp", "sl", "sac1", "sbqp", "conl"]);
const plain = (s) => s.replace(/[{}]/g, "").replace(/[\^_](\S)/g, "$1");

function dims(n) {
  const c = M.C[n.id];
  const al = data.classes.filter((k) => k.rep === c.rep && k.id !== c.id && NOTABLE.has(k.id));
  const w1 = plain(c.label).length * 8.2 + 22;
  const w2 = al.length ? ("= " + al.map((k) => plain(k.label)).join(" = ")).length * 6.2 + 16 : 0;
  return { w: Math.max(44, w1, w2), h: al.length || n.sub ? 40 : 28 };
}

function bez(p0, p3, t) {
  const k = Math.max(18, Math.abs(p3[1] - p0[1]) * 0.45);
  const p1 = [p0[0], p0[1] - k], p2 = [p3[0], p3[1] + k];
  const u = 1 - t;
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
}
function samples(a, b) {
  const p0 = [a.x * CX, -a.y * RY - a.h / 2], p3 = [b.x * CX, -b.y * RY + b.h / 2];
  const pts = [];
  for (let t = 0; t <= 1.0001; t += 1 / 24) pts.push(bez(p0, p3, t));
  return pts;
}
function cost(nodes, edges, init) {
  let c = 0;
  const N = Object.values(nodes);
  for (const e of edges) {
    const a = nodes[e.from], b = nodes[e.to];
    const pts = samples(a, b);
    for (const n of N) {
      if (n === a || n === b) continue;
      if (Math.abs(n.y - (a.y + b.y) / 2) > Math.abs(a.y - b.y) / 2 + 1) continue;
      for (let i = 1; i < pts.length - 1; i++) {
        const dx = Math.abs(pts[i][0] - n.x * CX) - n.w / 2, dy = Math.abs(pts[i][1] + n.y * RY) - n.h / 2;
        if (dx < 8 && dy < 6) { c += 60; break; }
      }
    }
    e._pts = pts;
  }
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const A = edges[i], B = edges[j];
      if (A.from === B.from || A.to === B.to || A.to === B.from || A.from === B.to) continue;
      if (crosses(A._pts, B._pts)) c += 2;
    }
  for (let i = 0; i < N.length; i++)
    for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j];
      const ox = (a.w + b.w) / 2 + 14 - Math.abs(a.x - b.x) * CX, oy = (a.h + b.h) / 2 + 8 - Math.abs(a.y - b.y) * RY;
      if (ox > 0 && oy > 0) c += 200 + ox;
    }
  for (const n of N) c += 3 * Math.abs(n.x - init[n.id]) ** 2;
  return c;
}
function segX(p, q, r, s) {
  const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
  if (d === 0) return false;
  const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
  const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
  return t > 0 && t < 1 && u > 0 && u < 1;
}
function crosses(P, Q) {
  for (let i = 0; i + 4 < P.length; i += 4)
    for (let j = 0; j + 4 < Q.length; j += 4) if (segX(P[i], P[i + 4], Q[j], Q[j + 4])) return true;
  return false;
}

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const out = {};
for (const v of data.views) {
  const ids = v.nodes.map((n) => n.id);
  const edges = M.hasse(ids).map((e) => ({ from: e.from, to: e.to }));
  const nodes = {}, init = {};
  for (const n of v.nodes) { nodes[n.id] = Object.assign({ id: n.id, x: n.x, y: n.y }, dims(n)); init[n.id] = n.x; }
  let cur = cost(nodes, edges, init), T = 40;
  const lo = Math.min(...v.nodes.map((n) => n.x)) - 0.6, hi = Math.max(...v.nodes.map((n) => n.x)) + 0.6;
  for (let it = 0; it < 9000; it++) {
    const n = nodes[ids[Math.floor(rnd() * ids.length)]];
    const old = n.x;
    n.x = Math.min(hi, Math.max(lo, n.x + (rnd() - 0.5) * 1.2));
    const c = cost(nodes, edges, init);
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) cur = c; else n.x = old;
    T *= 0.9993;
  }
  out[v.id] = Object.fromEntries(ids.map((id) => [id, Math.round(nodes[id].x * 100) / 100]));
  // report remaining node collisions
  const bad = [];
  for (const e of edges) {
    const a = nodes[e.from], b = nodes[e.to];
    for (const n of Object.values(nodes)) {
      if (n === a || n === b) continue;
      if (samples(a, b).slice(1, -1).some((p) => Math.abs(p[0] - n.x * CX) - n.w / 2 < 8 && Math.abs(p[1] + n.y * RY) - n.h / 2 < 6)) bad.push(`${e.from}->${e.to} x ${n.id}`);
    }
  }
  console.log(`${v.id}: cost ${cur.toFixed(1)}; collisions: ${bad.join(", ") || "none"}`);
}
fs.writeFileSync(path.join(__dirname, "out/layout.json"), JSON.stringify(out, null, 1));
