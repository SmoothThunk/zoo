// Builds the plain Complexity Zoology pages (layout of the 2006 original) from build/out/data.json.
// node build/zoology.mjs  ->  site/zoology/{index.html, diagram.html, relations.html, diagram.pdf}
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { Graphviz } from "./tools/node_modules/@hpcc-js/wasm-graphviz/dist/index.js";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const { buildModel } = require(path.join(root, "src/core.js"));
const data = JSON.parse(fs.readFileSync(path.join(root, "build/out/data.json"), "utf8"));
const zoo = JSON.parse(fs.readFileSync(path.join(root, "build/sources/zoo2026.json"), "utf8"));
const M = buildModel(data);
const C = M.C;
const OUT = path.join(root, "site/zoology");
fs.mkdirSync(OUT, { recursive: true });
// the date of the last pull from the Zoo (build/pull_zoo.py)
const revs = JSON.parse(fs.readFileSync(path.join(root, "build/sources/zoo_revisions.json"), "utf8"));
const MODIFIED = new Date(revs.fetched).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const ZOO = "https://complexityzoo.net/";
const KUP = "https://www.math.ucdavis.edu/~greg/zoology/";
const NOTABLE = new Set(["ip", "qip", "mip", "mipstar", "postbqp", "sl", "sac1", "sbqp", "conl", "blqp"]);

// ---------- labels ----------
function parseLabel(s) {
  const out = [];
  let i = 0, buf = "";
  const flush = () => { if (buf) { out.push({ t: buf, k: "n" }); buf = ""; } };
  while (i < s.length) {
    const ch = s[i];
    if ((ch === "^" || ch === "_") && i + 1 < s.length) {
      flush();
      let j = i + 1, t;
      if (s[j] === "{") { const e = s.indexOf("}", j); t = s.slice(j + 1, e); i = e + 1; } else { t = s[j]; i = j + 1; }
      out.push({ t, k: ch === "^" ? "sup" : "sub" });
    } else { buf += ch; i++; }
  }
  flush();
  return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plain = (id) => parseLabel(C[id].label).map((p) => p.t).join("");
const mark = (label) => parseLabel(label).map((p) => (p.k === "n" ? esc(p.t) : `<${p.k}>${esc(p.t)}</${p.k}>`)).join("");
const html = (id) => mark(C[id].label);
const svgText = (id) => parseLabel(C[id].label).map((p) => (p.k === "n" ? esc(p.t)
  : `<tspan dy="${p.k === "sup" ? -5 : 4}" font-size="10">${esc(p.t)}</tspan><tspan dy="${p.k === "sup" ? 5 : -4}">​</tspan>`)).join("");

// ---------- classes: one node per class, named as the 2026 diagrams name it ----------
const visible = data.classes.filter((c) => !c.hidden);
const pick = new Map();
for (const v of data.views) for (const n of v.nodes) if (!pick.has(C[n.id].rep)) pick.set(C[n.id].rep, n.id);
for (const c of visible) if (!pick.has(c.rep)) pick.set(c.rep, c.id);
const ids = [...pick.values()].sort((a, b) => plain(a).localeCompare(plain(b), "en", { sensitivity: "base" }));
const idx = Object.fromEntries(ids.map((id, i) => [id, i]));
const aliases = (id) => visible.filter((k) => k.rep === C[id].rep && k.id !== id);
const edges = M.hasse(ids);

// ---------- the diagram ----------
const q = (s) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const dotFor = (graphAttrs) => [
  "digraph zoology {",
  '  rankdir=BT; nodesep=0.22; ranksep=0.42; ' + graphAttrs,
  '  node [shape=ellipse, fontname="Times-Roman", fontsize=14, margin="0.04,0.02", height=0.4];',
  "  edge [arrowsize=0.7];",
  ...ids.map((id) => {
    const al = aliases(id).filter((k) => NOTABLE.has(k.id));
    const lab = plain(id) + (al.length ? "\n= " + al.map((k) => plain(k.id)).join(" = ") : "");
    return `  ${q(id)} [label=${q(lab)}];`;
  }),
  ...edges.map((e) => `  ${q(e.from)} -> ${q(e.to)}${e.isNew ? " [color=blue]" : ""};`),
  "}",
].join("\n");
const gv = await Graphviz.load();
const desc = (id) => {
  const al = aliases(id).map((k) => plain(k.id));
  return `${plain(id)}${al.length ? " = " + al.join(" = ") : ""}: ${C[id].desc}`;
};
// keep dot's geometry; typeset sub/superscripts; on the active page, add hooks for the script
function post(raw, active) {
  let svg = raw.replace(/^[\s\S]*?(<svg)/, "$1"); // drop xml prolog and doctype
  svg = svg.replace(/<g id="node\d+" class="node">\s*<title>([^<]*)<\/title>([\s\S]*?)<\/g>/g, (m, t, body) => {
  const id = t.replace(/&#45;/g, "-");
  let k = 0;
  body = body.replace(/<text([^>]*)>([^<]*)<\/text>/g, (m2, attrs, txt) => {
    k++;
    if (k === 1) return `<text${attrs}>${svgText(id)}</text>`;
    const al = aliases(id).filter((a) => NOTABLE.has(a.id));
    return `<text${attrs} class="alias">= ${al.map((a) => svgText(a.id)).join(" = ")}</text>`;
  });
  const hooks = active ? ` data-i="${idx[id]}" tabindex="0" focusable="true" role="button" aria-label="${esc(plain(id))}"` : "";
  return `<g class="node"${hooks}><title>${esc(desc(id))}</title>${body}</g>`;
  });
  svg = svg.replace(/<g id="edge\d+" class="edge">\s*<title>[^<]*<\/title>([\s\S]*?)<\/g>/g, (m, body) =>
    `<g class="edge${/stroke="blue"/.test(body) ? " new" : ""}">${body}</g>`);
  if (active) svg = svg.replace(/<title>zoology<\/title>\s*<polygon[^>]*\/>/, "");
  return svg.replace(/<!--[\s\S]*?-->\s*/g, "");
}
let svg = post(gv.dot(dotFor('bgcolor="transparent";')), true);
const W = +svg.match(/width="([\d.]+)pt"/)[1], H = +svg.match(/height="([\d.]+)pt"/)[1];
const SCALE = 0.8;
svg = svg.replace(/width="[\d.]+pt" height="[\d.]+pt"/, `width="${Math.round(W * SCALE * 4 / 3)}" height="${Math.round(H * SCALE * 4 / 3)}"`);
// standalone static diagram: white background, legend as the graph label, styles inside the file
const STATIC_CSS = `.node ellipse { fill: #ffffff; stroke: #000000; }
.node text { fill: #000000; font-family: Tinos, "Times New Roman", Times, serif; }
.node text.alias { font-size: 12px; }
.edge path { stroke: #000000; fill: none; }
.edge polygon { fill: #000000; stroke: #000000; }
.edge.new path { stroke: #0000cc; }
.edge.new polygon { fill: #0000cc; stroke: #0000cc; }`;
const staticSvg = '<?xml version="1.0" encoding="UTF-8"?>\n' + post(gv.dot(dotFor(
  `bgcolor="white"; labelloc=t; fontname="Times-Roman"; fontsize=14; label=${q(`Complexity Zoology, updated ${MODIFIED} from the Complexity Zoo.   A \u27f6 B means A \u2286 B; a blue arrow uses a result from 2006 or later.`)};`)), false)
  .replace(/(<svg[^>]*>)/, `$1\n<style>\n${STATIC_CSS}\n</style>`);

// relation of every ordered pair, as in the original's state table
const code = { yes: "P", no: "D", oracle: "O", open: "U" };
const state = ids.map((a) => ids.map((b) => (a === b ? "Y" : code[M.answer(a, b)])).join(""));

// ---------- shared page parts ----------
const css = `
:root { --bg: #ffffff; --ink: #000000; --muted: #444444; --link: #0000ee; --visited: #551a8b; --name: #cc0000; --rule: #999999; --node: #ffffff; --new: #0000cc; --btn: #efefef; color-scheme: light; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { --bg: #121212; --ink: #e6e6e6; --muted: #b8b8b8; --link: #8ab4f8; --visited: #c58af9; --name: #ff7b72; --rule: #555555; --node: #1c1c1c; --new: #7fa8ff; --btn: #2a2a2a; color-scheme: dark; }
}
:root[data-theme="dark"] { --bg: #121212; --ink: #e6e6e6; --muted: #b8b8b8; --link: #8ab4f8; --visited: #c58af9; --name: #ff7b72; --rule: #555555; --node: #1c1c1c; --new: #7fa8ff; --btn: #2a2a2a; color-scheme: dark; }
body { background: #ffffff; background: var(--bg); color: #000000; color: var(--ink); font-family: sans-serif; font-size: small; margin: 8px 0; padding: 0 16px; }
h2, h3 { font-family: serif; }
a { color: #0000ee; color: var(--link); }
a:visited { color: #551a8b; color: var(--visited); }
hr { border: 0; border-top: 1px solid #999999; border-top: 1px solid var(--rule); }
.new { color: #0000cc; color: var(--new); }
.sw { display: inline-block; width: 2.2em; height: 1em; border: 1px solid #000; vertical-align: middle; }
.btn { font-size: small; padding: 2px 10px; cursor: pointer; color: #000000; color: var(--ink); background: #efefef; background: var(--btn); border: 1px solid #999999; border: 1px solid var(--rule); border-radius: 3px; }
.theme { float: right; margin: 4px 0 0 12px; }
`;
const themeEarly = `<script>try { var t = localStorage.getItem("zoology-theme"); if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t); } catch (e) {}</script>`;
const themeButton = `<button type="button" class="btn theme" id="theme-toggle" hidden>Dark mode</button>`;
const themeScript = `<script>
(function () {
  var b = document.getElementById("theme-toggle"), root = document.documentElement;
  // browsers without CSS variables cannot switch colors: keep the button hidden there
  if (!b || !(window.CSS && CSS.supports && CSS.supports("color", "var(--x)"))) return;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function dark() { var t = root.getAttribute("data-theme"); return t ? t === "dark" : !!(mq && mq.matches); }
  function label() { b.textContent = dark() ? "Light mode" : "Dark mode"; }
  b.addEventListener("click", function () {
    var t = dark() ? "light" : "dark";
    root.setAttribute("data-theme", t);
    try { localStorage.setItem("zoology-theme", t); } catch (e) {}
    label();
  });
  if (mq && mq.addEventListener) mq.addEventListener("change", label); else if (mq && mq.addListener) mq.addListener(label);
  b.hidden = false;
  label();
})();
</script>`;
const head = (title) => `${themeEarly}\n<title>${title}</title>\n<meta name="description" content="Known inclusions and separations among complexity classes, updated from the Complexity Zoo.">\n<style>${css}</style>`;
const doc = (title, extraCss, body, extraHead = "") => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n${extraHead}${head(title)}\n${extraCss ? `<style>${extraCss}</style>` : ""}\n</head>\n<body>\n${themeButton}\n${body}\n${themeScript}\n</body>\n</html>\n`;
const footer = `<hr />\n<p>Last modified: ${MODIFIED}<br />\nUpdated from Greg Kuperberg's <a href="${KUP}">Complexity Zoology</a> (2006) with the current <a href="${ZOO}Complexity_Zoo">Complexity Zoo</a>.</p>`;
const refLink = (r) => (data.refs[r] ? `<a href="${ZOO}Complexity_Zoo_References#${encodeURIComponent(r)}" title="${esc(data.refs[r].text)}">[${esc(data.refs[r].key)}]</a>` : "");
const refsOf = (factIdx) => [...new Set(factIdx.flatMap((i) => data.facts[i].refs))];
const cite = (rs) => (rs.length ? "  " + rs.map(refLink).join("  ") : "");

// ---------- statistics ----------
let nP = 0, nD = 0, nO = 0, nU = 0;
for (const row of state) for (const ch of row) { if (ch === "P") nP++; else if (ch === "D") nD++; else if (ch === "O") nO++; else if (ch === "U") nU++; }
const stats = `${ids.length} classes, ${nP} inclusions, ${nD} separations, ${nO} separations relative to an oracle only, ${nU} open cases`;

// ---------- introduction (the artifact's main page: no document skeleton) ----------
const newsItems = data.news.map((n) => `<li>${n.year}: ${mark(n.title)}${cite(n.refs)}</li>`).join("\n");
const hiddenNames = data.classes.filter((c) => c.hidden).map((c) => mark(c.label)).join(", ");
const intro = `${head("Complexity Zoology Introduction")}
${themeButton}
<h2>Complexity Zoology Introduction</h2>

<ul>
<li><a href="diagram.html">Active Inclusion Diagram</a></li>
<li><a href="diagram.svg">Static Inclusion Diagram</a> (<a href="diagram.pdf" target="_blank" rel="noopener">PDF</a>)</li>
<li><a href="relations.html">Complexity Class Relations</a></li>
</ul>

<p>These pages update Greg Kuperberg's <a href="${KUP}">Complexity Zoology</a>, last modified in
August 2006, with the results recorded since then in the <a href="${ZOO}Complexity_Zoo">Complexity Zoo</a>,
the living survey of complexity classes created by Scott Aaronson. The Zoo was read on ${MODIFIED}.
Every inclusion and separation used here names the Zoo entry, paper or definition it comes from.</p>

<h3>Changes since 2006</h3>
<ul>
${newsItems}
</ul>

<h3>Technical notes</h3>

<p>This update covers ${ids.length} classes, a subset of the Zoo's. Classes that are not decision classes, that
are parameterized, or that are defined by an oracle (${hiddenNames}) are left out; the levels of the
polynomial and arithmetic hierarchies are kept.</p>

<p>Unlike in 2006, an inclusion here need not hold relative to every oracle: IP = PSPACE and MIP* = RE are
included even though they do not relativize. An oracle separation is carried over to other classes only
through inclusions that do relativize.</p>

<p>As in 2006, circuit classes are taken as uniform. "Open" means that nothing in this data settles the
question; it is not a claim that the problem is open in the literature.</p>

${footer}
${themeScript}
`;

// ---------- active diagram ----------
const diagramCss = `
.scroll { overflow-x: auto; }
.scroll svg { display: block; }
.node { cursor: pointer; }
.node ellipse { fill: #ffffff; fill: var(--node); stroke: #000000; stroke: var(--ink); }
.node text { fill: #000000; fill: var(--ink); font-family: Tinos, "Times New Roman", Times, serif; }
.node text.alias { font-size: 12px; }
.node:focus { outline: none; }
.node:focus ellipse { stroke-width: 3; }
.node.sY ellipse { fill: #ffff00; } .node.sP ellipse { fill: #5555ff; } .node.sD ellipse { fill: #ff5555; }
.node.sO ellipse { fill: #88ff88; } .node.sU ellipse { fill: #aaaaaa; }
.node.sY text, .node.sP text, .node.sD text, .node.sO text, .node.sU text { fill: #000000; }
.edge path { stroke: #000000; stroke: var(--ink); fill: none; }
.edge polygon { fill: #000000; fill: var(--ink); stroke: #000000; stroke: var(--ink); }
.edge.new path { stroke: #0000cc; stroke: var(--new); }
.edge.new polygon { fill: #0000cc; fill: var(--new); stroke: #0000cc; stroke: var(--new); }
#subsup { cursor: pointer; text-decoration: underline; text-decoration: underline dotted; }
`;
const arrow = (cls) => `<span class="${cls}" style="font-weight: bold; font-size: x-large">&#10230;</span>`;
const diagram = doc("Complexity Zoology: Active Inclusion Diagram", diagramCss, `<h2>Complexity Zoology: Active Inclusion Diagram</h2>

<p>Arrows:
${arrow("")} A &#8838; B
&nbsp;&nbsp;&nbsp;&nbsp;${arrow("new")} A &#8838; B, using a result from 2006 or later
<br />
Node colors:
<span style="background: #ffff00; color: #000; border: 1px solid #000">&nbsp;A&nbsp;</span> <span id="subsup" role="button" tabindex="0" title="Switch between subset and superset">&#8838;</span><sup>?</sup> B
&nbsp;&nbsp;&nbsp;&nbsp;<span class="sw" style="background: #5555ff"></span> proven
&nbsp;&nbsp;&nbsp;&nbsp;<span class="sw" style="background: #ff5555"></span> disproven
&nbsp;&nbsp;&nbsp;&nbsp;<span class="sw" style="background: #88ff88"></span> open, but false relative to an oracle
&nbsp;&nbsp;&nbsp;&nbsp;<span class="sw" style="background: #aaaaaa"></span> open<br />

Click on a node to select it as the "A" class.
Press backslash (\\) or click the &#8838; above to switch between subset and superset status.<br />
Shift-click to open the "Class Relations" entry in a separate page.<br />
Selected A: <span id="sel">none</span><br />
See also: <a href="index.html">Complexity Zoology Introduction</a>,
<a href="diagram.svg">Static Inclusion Diagram</a> (<a href="diagram.pdf" target="_blank" rel="noopener">PDF</a>),
<a href="relations.html">Complexity Class Relations</a>
</p>

<hr />
<div class="scroll">
${svg}
</div>
${footer}
<script>
var ids = ${JSON.stringify(ids)};
var names = ${JSON.stringify(ids.map(html))};
var state = ${JSON.stringify(state, null, 0).replace(/","/g, '",\n"')};
var iA = -1, AinB = true;
var nodes = document.querySelectorAll(".node");
function recolor() {
  if (iA < 0) return;
  for (var k = 0; k < nodes.length; k++) {
    var iB = +nodes[k].getAttribute("data-i");
    var s = AinB ? state[iA].charAt(iB) : state[iB].charAt(iA);
    nodes[k].setAttribute("class", "node s" + s);
  }
}
function openEntry(i) {
  var url = "relations.html#" + ids[i], w = null;
  try { w = window.open(url); } catch (err) { w = null; }
  if (!w) window.location.href = url; // popups blocked: open it here
}
function flip() {
  AinB = !AinB;
  document.getElementById("subsup").innerHTML = AinB ? "&#8838;" : "&#8839;";
  recolor();
}
function pick(event) {
  var g = event.currentTarget;
  var i = +g.getAttribute("data-i");
  if (event.shiftKey) { openEntry(i); return; }
  iA = i;
  recolor();
  document.getElementById("sel").innerHTML = '<a href="relations.html#' + ids[i] + '">' + names[i] + "</a> (its Class Relations entry)";
}
function activates(e) {
  return e.key === "Enter" || e.key === " " || e.key === "Spacebar" || e.keyCode === 13 || e.keyCode === 32;
}
for (var k = 0; k < nodes.length; k++) {
  nodes[k].addEventListener("click", pick);
  nodes[k].addEventListener("keydown", function (e) { if (activates(e)) { e.preventDefault(); pick(e); } });
}
var sw = document.getElementById("subsup");
sw.addEventListener("click", flip);
sw.addEventListener("keydown", function (e) { if (activates(e)) { e.preventDefault(); flip(); } });
document.addEventListener("keydown", function (e) {
  var bs = e.key !== undefined ? e.key === "\\\\" : (e.keyCode === 220 || e.keyCode === 92);
  if (bs) flip();
});
</script>`, `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Tinos&amp;display=swap">
`);

// ---------- static diagram: a print page that build/zoology-pdf.sh turns into diagram.pdf ----------
const SW = +staticSvg.match(/width="([\d.]+)pt"/)[1], SH = +staticSvg.match(/height="([\d.]+)pt"/)[1];
const PW = Math.ceil(SW), PH = Math.ceil(SH);
const printPage = `<!DOCTYPE html><html lang="en" data-theme="light"><head><meta charset="utf-8"><title>Complexity Zoology: Static Inclusion Diagram</title>
<style>${css}${diagramCss}
@page { size: ${PW}pt ${PH}pt; margin: 0; }
body { margin: 0; padding: 0; }
svg { display: block; }
.scroll { overflow: visible; }
</style></head><body>
${staticSvg.replace(/^<\?xml[^>]*>\s*/, "")}
</body></html>`;

// ---------- class relations ----------
const link = (id) => `<a href="#${id}">${html(id)}</a>`;
const bold = (id) => `<b>${html(id)}</b>`;
const KIND = { complete: "complete for", promise: "a promise problem in", in: "in", hard: "hard for", outside: "not in, relative to an oracle," };
function owner(anchor) {
  if (C[anchor]) return anchor;
  const cs = data.classes.filter((k) => k.zoo === anchor);
  return cs.length === 1 ? cs[0].id : null;
}
function subtitle(id) {
  const o = C[id].zoo && owner(C[id].zoo);
  if (!o || C[o].rep !== C[id].rep) return C[id].desc;
  const z = zoo[C[id].zoo];
  const s = z && z.subtitle ? z.subtitle.replace(/\{[^}]*\}/g, "").replace(/\[\[[^\]|]*\|?([^\]]*)\]\]/g, "$1").replace(/<[^>]+>/g, "").trim() : "";
  return s || C[id].desc;
}
// sharpest separations: minimal x with x ⊄ c, maximal y with c ⊄ y
function sharp(c, sep) {
  const L = ids.filter((x) => x !== c && sep(x, c)), R = ids.filter((y) => y !== c && sep(c, y));
  const lo = L.filter((x) => !L.some((z) => z !== x && M.inc(z, x) && !M.inc(x, z)));
  const hi = R.filter((y) => !R.some((z) => z !== y && M.inc(y, z) && !M.inc(z, y)));
  return { lo, hi };
}
function entry(c) {
  const rows = [];
  const al = aliases(c);
  if (al.length) {
    const items = al.map((k) => {
      const p = [...(M.path(c, k.id) || []), ...(M.path(k.id, c) || [])];
      const isNew = !M.inc(c, k.id, "old") || !M.inc(k.id, c, "old");
      const nonrel = M.osep(c, k.id) || M.osep(k.id, c);
      return `<span${isNew ? ' class="new"' : ""}>${html(k.id)}</span>${nonrel ? "&#8224;" : ""}${cite(refsOf(p))}`;
    });
    rows.push(`<dt>Equal to:</dt>\n<dd>${items.join(", ")}</dd>`);
  }
  const down = edges.filter((e) => e.to === c), up = edges.filter((e) => e.from === c);
  if (down.length || up.length) {
    const mark = (e, other) => {
      const nonrel = M.osep(e.from, e.to);
      const s = link(other);
      return (e.isNew ? `<span class="new">${s}</span>` : s) + (nonrel ? "&#8224;" : "");
    };
    const rs = refsOf([...down, ...up].flatMap((e) => e.path));
    const lhs = down.length ? down.map((e) => mark(e, e.from)).join(", ") + " &#8838; " : "";
    const rhs = up.length ? " &#8838; " + up.map((e) => mark(e, e.to)).join(", ") : "";
    rows.push(`<dt>Best inclusions:${cite(rs)}</dt>\n<dd>${lhs}${bold(c)}${rhs}</dd>`);
  }
  const ns = sharp(c, (a, b) => !!M.nsub(a, b));
  if (ns.lo.length || ns.hi.length) {
    const rs = [...new Set([...ns.lo.map((x) => M.nsub(x, c)), ...ns.hi.map((y) => M.nsub(c, y))].flatMap((s) => data.facts[s.fact].refs))];
    rows.push(`<dt>Best separations:${cite(rs)}</dt>\n<dd>${ns.lo.length ? ns.lo.map(link).join(", ") + " &#8840; " : ""}${bold(c)}${ns.hi.length ? " &#8840; " + ns.hi.map(link).join(", ") : ""}</dd>`);
  }
  const os = sharp(c, (a, b) => !M.nsub(a, b) && !M.inc(a, b) && !!M.osep(a, b));
  if (os.lo.length || os.hi.length) {
    const rs = [...new Set([...os.lo.map((x) => M.osep(x, c)), ...os.hi.map((y) => M.osep(c, y))].flatMap((s) => data.facts[s.fact].refs))];
    const sx = (s) => s + "<sup>X</sup>";
    rows.push(`<dt>Best oracle separations:${cite(rs)}</dt>\n<dd>&#8707;X: ${os.lo.length ? os.lo.map((x) => sx(link(x))).join(", ") + " &#8840; " : ""}${sx(bold(c))}${os.hi.length ? " &#8840; " + os.hi.map((y) => sx(link(y))).join(", ") : ""}</dd>`);
  }
  const ms = new Set([c, ...al.map((k) => k.id)]);
  const probs = data.problems.map((p) => ({ p, es: p.in.filter((e) => ms.has(e.cls)) })).filter((x) => x.es.length);
  if (probs.length) {
    const items = probs.map(({ p, es }) => {
      const how = es.map((e) => `${KIND[e.kind]} ${html(e.cls)}`).join("; ");
      return `<dd><i>${esc(p.name)}</i> (${how}): ${esc(p.ask)}${cite([...new Set(es.flatMap((e) => e.refs))])}</dd>`;
    });
    rows.push(`<dt>Example problems:</dt>\n${items.join("\n")}`);
  }
  const openIn = ids.filter((x) => x !== c && /[OU]/.test(state[idx[x]][idx[c]])).length;
  const openOut = ids.filter((y) => y !== c && /[OU]/.test(state[idx[c]][idx[y]])).length;
  const anchors = al.map((k) => `<a id="${k.id}"></a>`).join("");
  const zl = C[c].zoo && data.zooTitles[C[c].zoo] ? `<p><a href="${ZOO}Complexity_Zoo:${encodeURIComponent(data.zooTitles[C[c].zoo])}#${encodeURIComponent(C[c].zoo)}">${owner(C[c].zoo) ? html(owner(C[c].zoo)) : esc(zoo[C[c].zoo].name)}</a> in the Zoo.</p>\n` : "";
  return `<hr />\n${anchors}<h3 id="${c}"><span style="color: #cc0000; color: var(--name)">${html(c)}</span>: ${esc(subtitle(c))}</h3>\n${zl}<dl>\n${rows.join("\n")}\n</dl>\nOpen case count: ${openIn} &#8838;<sup>?</sup> ${html(c)} &#8838;<sup>?</sup> ${openOut}\n`;
}
const relations = doc("Complexity Zoology: Class Relations", "", `<h2>Complexity Class Relations</h2>

<p>This is a compilation of the inclusions and separations that are the sharpest with respect to
transitivity of inclusions. A class marked &#8224; is related by an inclusion or equality that does not
relativize: it fails relative to some oracle.
Where it says "&#8707;X", it can be a <i>different</i> oracle X for each assertion on the right.
A class or citation in <span class="new">blue</span> rests on a result from 2006 or later.</p>

<p>See also:</p>
<ul>
<li><a href="index.html">Complexity Zoology Introduction</a></li>
<li><a href="diagram.html">Active Inclusion Diagram</a></li>
<li><a href="diagram.svg">Static Inclusion Diagram</a> (<a href="diagram.pdf" target="_blank" rel="noopener">PDF</a>)</li>
</ul>

<p>Basic statistics: ${stats}</p>

${ids.map(entry).join("")}
${footer}`);

fs.writeFileSync(path.join(OUT, "index.html"), intro);
fs.writeFileSync(path.join(OUT, "diagram.html"), diagram);
fs.writeFileSync(path.join(root, "build/out/diagram-print.html"), printPage);
fs.writeFileSync(path.join(OUT, "diagram.svg"), staticSvg);
fs.writeFileSync(path.join(OUT, "relations.html"), relations);
console.log(`classes ${ids.length}, edges ${edges.length} (${edges.filter((e) => e.isNew).length} new); diagram ${Math.round(W)}x${Math.round(H)}pt; ${stats}`);
