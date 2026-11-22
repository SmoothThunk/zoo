// Builds the Complexity Zoology page (site/zoology/index.html) from build/out/data.json.
// One inclusion diagram of every class, laid out by Graphviz dot: an arrow A -> B means A ⊆ B, and only tight
// inclusions are drawn (no class on the page lies strictly between A and B). Each class in the diagram links to
// its entry below the diagram, and each entry links back.
//   node build/zoology.mjs
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { Graphviz } from "./tools/node_modules/@hpcc-js/wasm-graphviz/dist/index.js";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const { buildModel } = require(path.join(root, "src/core.js"));
const data = JSON.parse(fs.readFileSync(path.join(root, "build/out/data.json"), "utf8"));
const zoo = JSON.parse(fs.readFileSync(path.join(root, "build/sources/zoo2026.json"), "utf8"));
const revs = JSON.parse(fs.readFileSync(path.join(root, "build/sources/zoo_revisions.json"), "utf8"));
const M = buildModel(data);
const C = M.C;
const OUT = path.join(root, "site/zoology");
fs.mkdirSync(OUT, { recursive: true });
const MODIFIED = new Date(revs.fetched).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const ZOO = "https://complexityzoo.net/";
const KUP = "https://www.math.ucdavis.edu/~greg/zoology/";
const NOTABLE = new Set(["ip", "qip", "mip", "mipstar", "postbqp", "sl", "sac1", "sbqp", "conl", "blqp"]); // other names shown in a node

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

// ---------- classes: one per equality class, named as the 2026 diagrams name it ----------
const visible = data.classes.filter((c) => !c.hidden);
const pick = new Map();
for (const v of data.views) for (const n of v.nodes) if (!pick.has(C[n.id].rep)) pick.set(C[n.id].rep, n.id);
for (const c of visible) if (!pick.has(c.rep)) pick.set(c.rep, c.id);
const ids = [...pick.values()].sort((a, b) => plain(a).localeCompare(plain(b), "en", { sensitivity: "base" }));
const aliases = (id) => visible.filter((k) => k.rep === C[id].rep && k.id !== id);
const edges = M.hasse(ids);
const above = (c) => edges.filter((e) => e.from === c);
const below = (c) => edges.filter((e) => e.to === c);
const anchor = (id) => id.replace(/_/g, "-"); // page links use plain #names: letters, digits and hyphens

// ---------- the diagram ----------
const q = (s) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const dot = [
  "digraph zoology {",
  '  rankdir=BT; nodesep=0.22; ranksep=0.42; bgcolor="transparent";',
  '  node [shape=ellipse, fontname="Times-Roman", fontsize=14, margin="0.04,0.02", height=0.4];',
  "  edge [arrowsize=0.7];",
  ...ids.map((id) => {
    const al = aliases(id).filter((k) => NOTABLE.has(k.id));
    return `  ${q(id)} [label=${q(plain(id) + (al.length ? "\n= " + al.map((k) => plain(k.id)).join(" = ") : ""))}];`;
  }),
  ...edges.map((e) => `  ${q(e.from)} -> ${q(e.to)};`),
  "}",
].join("\n");
const gv = await Graphviz.load();
let svg = gv.dot(dot).replace(/^[\s\S]*?(<svg)/, "$1");
const unent = (s) => s.replace(/&#45;/g, "-").replace(/&gt;/g, ">");
// nodes become links to their class; text gets real sub- and superscripts
svg = svg.replace(/<g id="node\d+" class="node">\s*<title>([^<]*)<\/title>([\s\S]*?)<\/g>/g, (m, t, body) => {
  const id = unent(t);
  let k = 0;
  body = body.replace(/<text([^>]*)>([^<]*)<\/text>/g, (m2, attrs) => {
    k++;
    if (k === 1) return `<text${attrs}>${svgText(id)}</text>`;
    const al = aliases(id).filter((a) => NOTABLE.has(a.id));
    return `<text${attrs} class="alias">= ${al.map((a) => svgText(a.id)).join(" = ")}</text>`;
  });
  return `<a class="node" id="n-${anchor(id)}" href="#${anchor(id)}" xlink:href="#${anchor(id)}"><title>${esc(plain(id))}: ${esc(C[id].desc)}</title>${body}</a>`;
});
svg = svg.replace(/<g id="edge\d+" class="edge">\s*<title>([^<]*)<\/title>([\s\S]*?)<\/g>/g, (m, t, body) => {
  const [from, to] = unent(t).split("->");
  return `<g class="edge" data-from="${anchor(from)}" data-to="${anchor(to)}">${body}</g>`;
});
svg = svg.replace(/<title>zoology<\/title>\s*<polygon[^>]*\/>/, "").replace(/<!--[\s\S]*?-->\s*/g, "");
const W = +svg.match(/width="([\d.]+)pt"/)[1], H = +svg.match(/height="([\d.]+)pt"/)[1];
const SCALE = 0.75;
svg = svg.replace(/width="[\d.]+pt" height="[\d.]+pt"/, `width="${Math.round(W * SCALE * 4 / 3)}" height="${Math.round(H * SCALE * 4 / 3)}"`)
  .replace(/<svg /, '<svg role="group" aria-label="Inclusion diagram" ');

// ---------- the facts for each class ----------
const refLink = (r) => (data.refs[r] ? `<a class="ref" href="${ZOO}Complexity_Zoo_References#${encodeURIComponent(r)}" title="${esc(data.refs[r].text)}">[${esc(data.refs[r].key)}]</a>` : "");
const refsOf = (factIdx) => [...new Set(factIdx.flatMap((i) => data.facts[i].refs))];
const cite = (rs) => (rs.length ? " " + rs.map(refLink).join(" ") : "");
const link = (id) => `<a href="#${anchor(id)}">${html(id)}</a>`;
const KIND = { complete: "complete for", promise: "a promise problem in", in: "in", hard: "hard for", outside: "not in, relative to an oracle," };
const list = (xs) => xs.length < 3 ? xs.join(" and ") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
function owner(a) {
  if (C[a]) return a;
  const cs = data.classes.filter((k) => k.zoo === a);
  return cs.length === 1 ? cs[0].id : null;
}
function subtitle(id) {
  const o = C[id].zoo && owner(C[id].zoo);
  if (!o || C[o].rep !== C[id].rep) return C[id].desc;
  const z = zoo[C[id].zoo];
  const s = z && z.subtitle ? z.subtitle.replace(/\{[^}]*\}/g, "").replace(/<[^>]+>/g, "").trim() : "";
  return s || C[id].desc;
}
// sharpest separations: minimal x with x ⊄ c, maximal y with c ⊄ y
function sharp(c, sep) {
  const L = ids.filter((x) => x !== c && sep(x, c)), R = ids.filter((y) => y !== c && sep(c, y));
  return {
    lo: L.filter((x) => !L.some((z) => z !== x && M.inc(z, x) && !M.inc(x, z))),
    hi: R.filter((y) => !R.some((z) => z !== y && M.inc(y, z) && !M.inc(z, y))),
  };
}
// the tight inclusions of c as one line: A, B ⊆ c ⊆ D, E
function tightLine(c, links) {
  const name = (id) => (links ? link(id) : html(id));
  const side = (es, other) => es.map((e) => name(other(e)) + (M.osep(e.from, e.to) ? "&#8224;" : "")).join(", ");
  const dn = below(c), up = above(c);
  return (dn.length ? side(dn, (e) => e.from) + " &#8838; " : "") + `<b>${html(c)}</b>` + (up.length ? " &#8838; " + side(up, (e) => e.to) : "");
}
function facts(c) {
  const rows = [];
  const al = aliases(c);
  if (al.length) {
    rows.push(["Equal to", al.map((k) => {
      const p = [...(M.path(c, k.id) || []), ...(M.path(k.id, c) || [])];
      return html(k.id) + (M.osep(c, k.id) || M.osep(k.id, c) ? "&#8224;" : "") + cite(refsOf(p));
    }).join("; ")]);
  }
  const dn = below(c), up = above(c);
  if (dn.length || up.length) rows.push(["Tight inclusions", tightLine(c, true) + cite(refsOf([...dn, ...up].flatMap((e) => e.path)))]);
  const ns = sharp(c, (a, b) => !!M.nsub(a, b));
  if (ns.lo.length || ns.hi.length) {
    const rs = [...new Set([...ns.lo.map((x) => M.nsub(x, c)), ...ns.hi.map((y) => M.nsub(c, y))].flatMap((s) => data.facts[s.fact].refs))];
    rows.push(["Separations", (ns.lo.length ? ns.lo.map(link).join(", ") + " &#8840; " : "") + `<b>${html(c)}</b>` +
      (ns.hi.length ? " &#8840; " + ns.hi.map(link).join(", ") : "") + cite(rs)]);
  }
  const ms = new Set([c, ...al.map((k) => k.id)]);
  const probs = data.problems.map((p) => ({ p, es: p.in.filter((e) => ms.has(e.cls)) })).filter((x) => x.es.length);
  if (probs.length) {
    rows.push(["Examples", probs.map(({ p, es }) =>
      `<span class="ex"><i>${esc(p.name)}</i>, ${es.map((e) => `${KIND[e.kind]} ${html(e.cls)}`).join("; ")}. ${esc(p.ask)}${cite([...new Set(es.flatMap((e) => e.refs))])}</span>`).join(" ")]);
  }
  if (C[c].zoo && data.zooTitles[C[c].zoo]) {
    const o = owner(C[c].zoo);
    rows.push(["In the Zoo", `<a href="${ZOO}Complexity_Zoo:${encodeURIComponent(data.zooTitles[C[c].zoo])}#${encodeURIComponent(C[c].zoo)}">${o ? html(o) : esc(zoo[C[c].zoo].name)}</a>`]);
  }
  const ups = above(c).map((e) => html(e.to)), downs = below(c).map((e) => html(e.from));
  const sentence = (ups.length ? `${html(c)} is contained in ${list(ups)}.` : `No class on this page contains ${html(c)}.`) + " " +
    (downs.length ? `${list(downs)} ${downs.length > 1 ? "are" : "is"} contained in ${html(c)}.` : `No class on this page lies inside ${html(c)}.`);
  // A card that pops up over the page when its class is clicked: it is the target of #id, and fixed to the
  // viewport, so opening it does not scroll the page. #closed (no such element) closes it.
  return `<section class="card" id="${anchor(c)}" role="dialog" aria-labelledby="h-${anchor(c)}">
<a class="scrim" href="#closed" tabindex="-1" aria-hidden="true"></a>
<div class="panel" tabindex="-1">
<a class="close" href="#closed" aria-label="Close">&#215;</a>
<h3 id="h-${anchor(c)}">${html(c)} <span class="sub">${esc(subtitle(c))}</span></h3>
<p class="lede">${sentence}</p>
<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
</div>
</section>`;
}

// ---------- page ----------
// Layout: one plain column. Title, how to read, the diagram, an index of classes, then every class's entry.
// Look: lecture notes. One serif for everything, black on white, blue for links.
const LIGHT = { bg: "#ffffff", ink: "#16171a", muted: "#5c5f66", rule: "#d6d8dc", edge: "#7d8087", link: "#1d3f9e", tint: "#e8edfa", scrim: "rgba(22, 23, 26, 0.3)" };
const DARK = { bg: "#151618", ink: "#e6e6e3", muted: "#a2a5ab", rule: "#33363b", edge: "#8a8d93", link: "#9db7ff", tint: "#24304f", scrim: "rgba(0, 0, 0, 0.6)" };
const tokens = (o) => Object.entries(o).map(([k, v]) => `--${k}: ${v};`).join(" ");
const V = (prop, t) => `${prop}: ${LIGHT[t]}; ${prop}: var(--${t});`; // plain value first, for browsers without CSS variables
const SERIF = '"STIX Two Text", "Times New Roman", Times, serif';
const css = `
:root { ${tokens(LIGHT)} color-scheme: light; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${tokens(DARK)} color-scheme: dark; } }
:root[data-theme="dark"] { ${tokens(DARK)} color-scheme: dark; }
body { margin: 0; ${V("background", "bg")} ${V("color", "ink")} font-family: ${SERIF}; font-size: 17px; line-height: 1.5; }
.wrap { max-width: 56rem; margin: 0 auto; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 32px 40px; }
a { ${V("color", "link")} }
:focus-visible { outline: 2px solid ${LIGHT.link}; outline-color: var(--link); outline-offset: 2px; }
sub, sup { font-size: 0.7em; line-height: 0; }
h1 { font-size: 32px; font-weight: 600; margin: 0; }
h2 { font-size: 22px; font-weight: 600; margin: 32px 0 8px; }
p { margin: 0 0 12px; }
hr { border: 0; border-top: 1px solid ${LIGHT.rule}; border-top-color: var(--rule); margin: 28px 0; }
.byline { font-style: italic; ${V("color", "muted")} }
.theme { font: inherit; font-style: italic; ${V("color", "link")} background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.diagram { overflow-x: auto; margin: 8px 0 0; }
.diagram svg { display: block; margin: 0 auto; }
.node { text-decoration: none; }
.node ellipse { ${V("fill", "bg")} ${V("stroke", "ink")} stroke-width: 1; }
.node text { ${V("fill", "ink")} font-family: ${SERIF}; }
.node text.alias { font-size: 11.5px; ${V("fill", "muted")} }
.node:hover ellipse { stroke-width: 2; }
.node:target ellipse { ${V("fill", "tint")} ${V("stroke", "link")} stroke-width: 2.5; }
.edge path { ${V("stroke", "edge")} stroke-width: 1; fill: none; }
.edge polygon { ${V("fill", "edge")} ${V("stroke", "edge")} }
.index { line-height: 1.8; }
.card { display: none; }
.card:target { display: block; position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 10; }
.scrim { position: absolute; top: 0; right: 0; bottom: 0; left: 0; ${V("background", "scrim")} }
.panel { position: absolute; top: 6vh; top: max(6vh, env(safe-area-inset-top, 0px)); left: 16px; left: max(16px, env(safe-area-inset-left, 0px));
  right: 16px; right: max(16px, env(safe-area-inset-right, 0px)); margin: 0 auto; max-width: 36rem; max-height: 86vh; overflow: auto;
  -webkit-overflow-scrolling: touch; overscroll-behavior: contain; box-sizing: border-box; padding: 18px 22px 20px; font-size: 16px;
  ${V("background", "bg")} border: 1px solid ${LIGHT.rule}; border-color: var(--rule); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.28); }
.panel:focus { outline: none; }
.close { position: absolute; top: 4px; right: 8px; padding: 4px 8px; font-size: 26px; line-height: 1; text-decoration: none; ${V("color", "muted")} }
.close:hover { ${V("color", "ink")} }
.card h3 { font-size: 20px; font-weight: 600; margin: 0 28px 0 0; }
.card h3 .sub { font-weight: 400; font-style: italic; ${V("color", "muted")} }
.card .lede { margin: 6px 0 0; }
.card dl { margin: 8px 0 0; }
.card dt { font-variant: small-caps; text-transform: lowercase; letter-spacing: 0.03em; ${V("color", "muted")} margin-top: 6px; }
.card dd { margin: 0 0 0 1.5em; }
.card .ex { display: block; }
.ref { font-size: 14px; ${V("color", "muted")} white-space: nowrap; }
footer { font-style: italic; ${V("color", "muted")} font-size: 15px; }
`;
const script = `<script>
(function () {
  var b = document.getElementById("theme-toggle"), root = document.documentElement;
  if (!b || !(window.CSS && CSS.supports && CSS.supports("color", "var(--x)"))) return;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function dark() { var t = root.getAttribute("data-theme"); return t ? t === "dark" : !!(mq && mq.matches); }
  function label() { b.textContent = dark() ? "light mode" : "dark mode"; }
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
(function () {
  // the open card (the target of the hash): focus it, and close it with Escape
  var open = null;
  function sync() {
    var id = location.hash.slice(1), el = id ? document.getElementById(id) : null;
    open = el && el.className === "card" ? el : null;
    if (open) { var p = open.querySelector(".panel"); if (p) p.focus(); }
  }
  if (!window.addEventListener) return;
  window.addEventListener("hashchange", sync);
  document.addEventListener("keydown", function (e) {
    if (open && (e.key === "Escape" || e.keyCode === 27)) location.hash = "closed";
  });
  sync();
})();
</script>`;
const hiddenNames = data.classes.filter((c) => c.hidden).map((c) => mark(c.label)).join(", ");
const page = `<title>Complexity Zoology Introduction</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="The tight inclusions among complexity classes, updated from the Complexity Zoo.">
<script>try { var t = localStorage.getItem("zoology-theme"); if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t); } catch (e) {}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=STIX+Two+Text:ital,wght@0,400;0,600;1,400&amp;display=swap">
<style>${css}</style>
<div class="wrap">
<h1>Complexity Zoology</h1>
<p class="byline">The tight inclusions among ${ids.length} complexity classes, after Greg Kuperberg's
<a href="${KUP}">Complexity Zoology</a> (2006) and the <a href="${ZOO}Complexity_Zoo">Complexity Zoo</a> as of ${MODIFIED}.
<button type="button" class="theme" id="theme-toggle" hidden>dark mode</button></p>
<p>An arrow from A to B means A &#8838; B. Only tight inclusions are drawn: no class on this page lies strictly
between A and B, so every other inclusion follows by going up the arrows. Click a class to see its inclusions.</p>

<div class="diagram" id="diagram">
${svg}
</div>

<hr>
<h2>Classes</h2>
<p class="index">${ids.map((id) => `<a href="#${anchor(id)}">${html(id)}</a>`).join(", ")}</p>
${ids.map(facts).join("\n")}

<hr>
<h2>Changes since 2006</h2>
<ul>${data.news.map((n) => `<li>${n.year}: ${mark(n.title)}${cite(n.refs)}</li>`).join("")}</ul>

<h2>Notes</h2>
<p>Every inclusion and separation names the Zoo entry, paper or definition it comes from. Classes defined by an
oracle (${hiddenNames}) are left out; the levels of the polynomial and arithmetic hierarchies are kept.
Circuit classes are uniform, as in 2006.</p>
<p>An inclusion here need not hold relative to every oracle; those that fail relative to some oracle, such as
IP = PSPACE, are marked &#8224;.</p>

<hr>
<footer>Last modified ${MODIFIED}.</footer>
</div>
${script}
`;

fs.writeFileSync(path.join(OUT, "index.html"), page);
console.log(`${ids.length} classes, ${edges.length} tight inclusions; diagram ${Math.round(W)}x${Math.round(H)}pt; ${(page.length / 1024).toFixed(0)} KB`);
