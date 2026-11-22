(function () {
  "use strict";
  const data = JSON.parse(document.getElementById("zoo-data").textContent);
  const M = ZooCore.buildModel(data);
  const C = M.C;
  const CX = 96, RY = 46, PAD = 40;
  const NOTABLE = new Set(["ip", "qip", "mip", "mipstar", "postbqp", "sl", "sac1", "sbqp", "conl"]);
  const DEFAULTS = { map: ["bqp", "ph"], ph: ["bpp", "o2p"], am: ["mipstar", "nexp"], ah: ["re", "core"] };
  const ZOO = "https://complexityzoo.net/";
  const NS = "http://www.w3.org/2000/svg";

  const state = { view: "map", sel: null, cmp: null, mode: "overview", showNew: true, zoom: 1, draw: "venn" };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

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
        if (s[j] === "{") { const e = s.indexOf("}", j); t = s.slice(j + 1, e); i = e + 1; }
        else { t = s[j]; i = j + 1; }
        out.push({ t, k: ch === "^" ? "sup" : "sub" });
      } else { buf += ch; i++; }
    }
    flush();
    return out;
  }
  const plain = (s) => parseLabel(s).map((p) => p.t).join("");
  const html = (id) => parseLabel(C[id].label).map((p) => (p.k === "n" ? esc(p.t) : `<${p.k}>${esc(p.t)}</${p.k}>`)).join("");
  function svgLabel(textEl, label) {
    for (const p of parseLabel(label)) {
      const ts = document.createElementNS(NS, "tspan");
      ts.textContent = p.t;
      if (p.k !== "n") {
        ts.setAttribute("font-size", "10.5");
        ts.setAttribute("dy", p.k === "sup" ? "-6" : "4");
      }
      textEl.appendChild(ts);
      if (p.k !== "n") {
        const back = document.createElementNS(NS, "tspan");
        back.setAttribute("dy", p.k === "sup" ? "6" : "-4");
        back.textContent = "​";
        textEl.appendChild(back);
      }
    }
  }
  const members = (id) => data.classes.filter((c) => c.rep === C[id].rep && !c.hidden);
  const visible = data.classes.filter((c) => !c.hidden);
  // second label line: the view's subtitle and the notable other names of the class
  function aliasEl(id, sub) {
    const al = members(id).filter((k) => k.id !== id && NOTABLE.has(k.id));
    if (!al.length && !sub) return null;
    const t2 = document.createElementNS(NS, "text");
    t2.setAttribute("class", "alias");
    t2.setAttribute("text-anchor", "middle");
    if (sub) { const s = document.createElementNS(NS, "tspan"); s.textContent = sub; t2.appendChild(s); }
    al.forEach((k, i) => {
      const s = document.createElementNS(NS, "tspan");
      if (!M.inc(id, k.id, "old") || !M.inc(k.id, id, "old")) s.setAttribute("class", "isnew");
      s.textContent = (i || sub ? "  = " : "= ") + plain(k.label);
      t2.appendChild(s);
    });
    return t2;
  }
  function dotEl(id) {
    if (!members(id).every((k) => !k.in2006)) return null;
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("class", "dot");
    dot.setAttribute("r", "3.5");
    return dot;
  }

  // ---------- sources ----------
  function zooLink(anchor, text) {
    const L = data.zooTitles[anchor];
    if (!L) return esc(text);
    return `<a href="${ZOO}Complexity_Zoo:${encodeURIComponent(L)}#${encodeURIComponent(anchor)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  }
  function zooName(anchor) {
    const c = data.classes.find((k) => k.zoo === anchor);
    return c ? plain(c.label) : anchor.toUpperCase();
  }
  function srcHtml(f) {
    const parts = f.src.map((s) => {
      if (s.startsWith("zoo:")) return "Zoo: " + zooLink(s.slice(4), zooName(s.slice(4)));
      if (s === "kup") return `<a href="https://www.math.ucdavis.edu/~greg/zoology/relations.html" target="_blank" rel="noopener">2006 Zoology</a>`;
      if (s === "def") return "by definition";
      if (s === "thm:dtime") return "Zoo: " + zooLink("dtime", "DTIME") + " (time hierarchy)";
      if (s === "thm:dspace") return "Zoo: " + zooLink("dspace", "DSPACE") + " (space hierarchy)";
      if (s.startsWith("garden:")) return `<a href="${ZOO}Complexity_Garden#${encodeURIComponent(s.slice(7))}" target="_blank" rel="noopener">Complexity Garden</a>`;
      if (s === "wiki:AH") return `<a href="https://en.wikipedia.org/wiki/Arithmetical_hierarchy#Properties" target="_blank" rel="noopener">Wikipedia: Arithmetical hierarchy</a>`;
      return esc(s);
    });
    const refs = f.refs.map((r) => refHtml(r));
    return `<div class="src">${parts.join(" · ")}${refs.length ? " · " + refs.join(" ") : ""}</div>`;
  }
  function refHtml(r) {
    const R = data.refs[r];
    if (!R) return "";
    return `<a class="ref" href="${ZOO}Complexity_Zoo_References#${encodeURIComponent(r)}" target="_blank" rel="noopener" title="${esc(R.text)}">[${esc(R.key)}]</a>`;
  }
  const sym = { sub: "⊆", eq: "=", nsub: "⊄", osep: "⊄", neq: "≠" };
  function factLine(i, cls) {
    const f = data.facts[i];
    const pre = f.kind === "osep" ? "Relative to an oracle, " : "";
    const tag = f.new ? ` <span class="newtag">since 2006</span>` : "";
    return `<li class="${cls || ""}${f.new ? " isnew" : ""}"><div class="stmt">${pre}${html(f.a)} ${sym[f.kind]} ${html(f.b)}${tag}</div><div class="why">${esc(f.note)}</div>${srcHtml(f)}</li>`;
  }

  // ---------- geometry ----------
  function viewDef(id) { return data.views.find((v) => v.id === id); }
  function viewHas(v, id) { return v.nodes.find((n) => C[n.id].rep === C[id].rep); }

  let geom = null; // {nodes: {id: {x,y,w,h,g}}, edges: [...], width, height}

  function render() {
    const v = viewDef(state.view);
    const dr = $("#drawas");
    dr.hidden = !v.venn;
    dr.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.draw === state.draw ? "true" : "false"));
    if (v.venn && state.draw === "venn") { renderVenn(v); return; }
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", v.title + " diagram");
    const gE = document.createElementNS(NS, "g"), gN = document.createElementNS(NS, "g");
    svg.append(gE, gN);
    const host = $("#canvas");
    host.innerHTML = "";
    host.appendChild(svg);

    const xs = v.nodes.map((n) => n.x), ys = v.nodes.map((n) => n.y);
    const minX = Math.min(...xs), maxY = Math.max(...ys);
    const nodes = {};
    for (const n of v.nodes) {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "node");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.dataset.id = n.id;
      const rect = document.createElementNS(NS, "rect");
      rect.setAttribute("rx", "7");
      const t = document.createElementNS(NS, "text");
      t.setAttribute("text-anchor", "middle");
      svgLabel(t, C[n.id].label);
      g.append(rect, t);
      const t2 = aliasEl(n.id, n.sub), dot = dotEl(n.id);
      if (t2) g.appendChild(t2);
      if (dot) g.appendChild(dot);
      gN.appendChild(g);
      nodes[n.id] = { id: n.id, cx: (n.x - minX) * CX + PAD + 60, cy: (maxY - n.y) * RY + PAD, g, rect, t, t2, dot };
    }
    // measure and size
    let maxR = 0;
    for (const N of Object.values(nodes)) {
      const w1 = N.t.getBBox().width, w2 = N.t2 ? N.t2.getBBox().width : 0;
      N.w = Math.max(44, w1 + 22, w2 + 16);
      N.h = N.t2 ? 40 : 28;
      N.rect.setAttribute("x", N.cx - N.w / 2);
      N.rect.setAttribute("y", N.cy - N.h / 2);
      N.rect.setAttribute("width", N.w);
      N.rect.setAttribute("height", N.h);
      N.t.setAttribute("x", N.cx);
      N.t.setAttribute("y", N.t2 ? N.cy - 2 : N.cy + 5);
      // tspans inside need x for alignment of first only; text-anchor handles it
      if (N.t2) { N.t2.setAttribute("x", N.cx); N.t2.setAttribute("y", N.cy + 13); }
      if (N.dot) { N.dot.setAttribute("cx", N.cx + N.w / 2 - 1); N.dot.setAttribute("cy", N.cy - N.h / 2 + 1); }
      maxR = Math.max(maxR, N.cx + N.w / 2);
    }
    const edges = M.hasse(v.nodes.map((n) => n.id));
    for (const e of edges) {
      const a = nodes[e.from], b = nodes[e.to];
      const x1 = a.cx, y1 = a.cy - a.h / 2, x2 = b.cx, y2 = b.cy + b.h / 2;
      const k = Math.max(18, Math.abs(y1 - y2) * 0.45);
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", `M${x1},${y1} C${x1},${y1 - k} ${x2},${y2 + k} ${x2},${y2}`);
      p.setAttribute("class", "edge" + (e.strict ? " strict" : "") + (e.isNew ? " isnew" : ""));
      e.el = p;
      gE.appendChild(p);
    }
    const width = maxR + PAD, height = (maxY - Math.min(...ys)) * RY + 2 * PAD;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    geom = { nodes, edges, hasse: edges, width, height, svg };
    applyZoom(true);
    bindNodes();
    paint();
  }

  // Venn drawing of a view (data: view.venn): a region inside another is a proven inclusion
  function renderVenn(v) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", v.title + " Venn diagram");
    const host = $("#canvas");
    host.innerHTML = "";
    host.appendChild(svg);
    const ids = v.nodes.map((n) => n.id), edges = M.hasse(ids), nodes = {};
    for (const id of ids) {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "region");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.dataset.id = id;
      const shape = document.createElementNS(NS, "path");
      const up = edges.filter((e) => e.from === id);
      shape.setAttribute("class", "shape" + (up.length && up.every((e) => e.strict) ? " strict" : "") + (up.some((e) => e.isNew) ? " isnew" : ""));
      const t = document.createElementNS(NS, "text");
      t.setAttribute("text-anchor", "middle");
      svgLabel(t, C[id].label);
      g.append(shape, t);
      const t2 = aliasEl(id), dot = dotEl(id);
      if (t2) g.appendChild(t2);
      if (dot) g.appendChild(dot);
      svg.appendChild(g);
      nodes[id] = { id, base: "region", g, shape, t, t2, dot };
    }
    const size = (id) => {
      const N = nodes[id];
      return { w: Math.max(N.t.getBBox().width, N.t2 ? N.t2.getBBox().width : 0) + 8, h: N.t2 ? 32 : 20 };
    };
    const L = ZooVenn.ah(v.venn, size);
    for (const r of L.regions) {
      const N = nodes[r.id], { x, y, w, h } = r.lab;
      svg.appendChild(N.g); // enclosing regions first, so inner ones paint on top
      N.shape.setAttribute("d", r.d);
      N.d = r.d;
      N.t.setAttribute("x", x);
      N.t.setAttribute("y", N.t2 ? y - 2 : y + 5);
      if (N.t2) { N.t2.setAttribute("x", x); N.t2.setAttribute("y", y + 12); }
      if (N.dot) { N.dot.setAttribute("cx", x + w / 2); N.dot.setAttribute("cy", y - h / 2 + 3); }
      N.cx = x; N.cy = y;
    }
    const ring = document.createElementNS(NS, "path");
    ring.setAttribute("class", "selring");
    svg.appendChild(ring);
    svg.setAttribute("viewBox", `0 0 ${L.width} ${L.height}`);
    geom = { nodes, edges: [], hasse: edges, width: L.width, height: L.height, svg, venn: true, ring };
    applyZoom(true);
    bindNodes();
    paint();
  }

  function applyZoom(initial) {
    if (!geom) return;
    const host = $("#canvas");
    if (initial) {
      const fit = (host.clientWidth - 8) / geom.width;
      state.zoom = Math.max(0.55, Math.min(1, fit));
    }
    geom.svg.setAttribute("width", Math.round(geom.width * state.zoom));
    geom.svg.setAttribute("height", Math.round(geom.height * state.zoom));
  }

  function centerOn(id, smooth) {
    const N = geom && geom.nodes[id];
    if (!N) return;
    const host = $("#canvas");
    const svgBox = geom.svg.getBoundingClientRect(), hostBox = host.getBoundingClientRect();
    const x = N.cx * state.zoom + (svgBox.left - hostBox.left) + host.scrollLeft;
    const y = N.cy * state.zoom + (svgBox.top - hostBox.top) + host.scrollTop;
    host.scrollTo({ left: x - host.clientWidth / 2, top: y - host.clientHeight / 2, behavior: smooth ? "smooth" : "auto" });
  }

  // ---------- painting ----------
  const ANS = { yes: "up", no: "no", oracle: "orc", open: "open" };
  const CAT = { above: "up", below: "down", apart: "no", oracle: "orc", open: "open", self: "self" };
  function nodeClass(id) {
    const a = state.sel;
    if (!a) return "";
    if (C[a].rep === C[id].rep) return "c-self";
    if (state.mode === "overview") return "c-" + CAT[M.category(a, id)];
    if (state.mode === "aInB") return "c-" + ANS[M.answer(a, id)];
    return "c-" + ANS[M.answer(id, a)];
  }
  function paint() {
    if (!geom) return;
    const card = $("#diagram");
    card.classList.toggle("show-new", state.showNew);
    card.classList.toggle("has-sel", !!state.sel);
    for (const N of Object.values(geom.nodes)) {
      const cls = nodeClass(N.id);
      N.g.setAttribute("class", (N.base || "node") + " " + cls);
      N.g.setAttribute("aria-label", plain(C[N.id].label) + (cls ? " (" + describe(N.id) + ")" : ""));
      N.g.setAttribute("aria-pressed", state.sel && C[state.sel].rep === C[N.id].rep ? "true" : "false");
    }
    const a = state.sel;
    for (const e of geom.edges) {
      let c = "edge" + (e.strict ? " strict" : "") + (e.isNew ? " isnew" : "");
      if (a && state.mode === "overview") {
        if (M.inc(a, e.from)) c += " lit-up";
        else if (M.inc(e.to, a)) c += " lit-down";
      }
      e.el.setAttribute("class", c);
    }
    if (geom.ring) {
      const S = a && Object.values(geom.nodes).find((N) => C[N.id].rep === C[a].rep);
      geom.ring.setAttribute("d", S ? S.d : "");
    }
    $("#panel").classList.toggle("show-new", state.showNew);
    renderLegend();
  }
  function describe(id) {
    const a = state.sel;
    if (!a || a === id) return "selected";
    const A = plain(C[a].label);
    if (state.mode === "overview") {
      const k = M.category(a, id);
      return { above: `contains ${A}`, below: `inside ${A}`, apart: `proven different from ${A}`, oracle: `separated from ${A} relative to an oracle`, open: `no known relation to ${A}`, self: "selected" }[k];
    }
    const [x, y] = state.mode === "aInB" ? [a, id] : [id, a];
    const X = plain(C[x].label), Y = plain(C[y].label);
    return { yes: `${X} ⊆ ${Y} proven`, no: `${X} ⊄ ${Y} proven`, oracle: `${X} ⊆ ${Y} open; false relative to an oracle`, open: `${X} ⊆ ${Y} open` }[M.answer(x, y)];
  }
  function renderLegend() {
    const A = state.sel ? html(state.sel) : "A";
    let items;
    if (state.mode === "overview")
      items = [["sel", "selected class " + A], ["up", "contains " + A], ["down", "inside " + A], ["no", "proven different"], ["orc", "separated by an oracle only"], ["open", "no known relation"]];
    else {
      const q = state.mode === "aInB" ? `${A} ⊆ B?` : `B ⊆ ${A}?`;
      items = [["sel", A], ["up", `${q} proven`], ["no", `disproven`], ["orc", "open, false relative to an oracle"], ["open", "open"]];
    }
    const venn = geom && geom.venn, pre = venn ? "border: " : "";
    let lines = `<span class="k"><span class="ln"></span>${pre}strict inclusion proven</span><span class="k"><span class="ln weak"></span>${pre}inclusion</span>` +
      (state.showNew ? `<span class="k"><span class="ln new"></span>${pre}uses a result from after 2006</span>` : "");
    if (venn) lines += `<span class="k vnote">A region inside another is a proven inclusion; its border shows that inclusion. ${esc(viewDef(state.view).venn.note)}</span>`;
    $("#legend").innerHTML = items.map(([k, t]) => `<span class="k"><span class="sw ${k}"></span>${t}</span>`).join("") + lines;
  }

  // ---------- panel ----------
  function groupsHtml() {
    const v = viewDef(state.view), a = state.sel;
    const g = { above: [], below: [], apart: [], oracle: [], open: [] };
    for (const n of v.nodes) {
      if (C[n.id].rep === C[a].rep) continue;
      g[M.category(a, n.id)].push(n.id);
    }
    const names = { above: ["up", "Contain " + html(a)], below: ["down", "Inside " + html(a)], apart: ["no", "Proven different"], oracle: ["orc", "Separated only relative to an oracle"], open: ["open", "No known relation"] };
    return Object.keys(names).filter((k) => g[k].length).map((k) =>
      `<div class="group"><div class="head"><span class="sw ${names[k][0]}"></span>${names[k][1]} <span class="note">(${g[k].length})</span></div><div class="chips">${g[k].map((id) => `<button class="chip${state.cmp && C[state.cmp].rep === C[id].rep ? " on" : ""}" data-cmp="${id}">${html(id)}</button>`).join("")}</div></div>`).join("");
  }
  function aliasHtml(a) {
    const ms = members(a).filter((k) => k.id !== a);
    if (!ms.length) return "";
    return `<ul class="aliases">${ms.map((k) => {
      const isNew = !M.inc(a, k.id, "old") || !M.inc(k.id, a, "old");
      const pathAB = M.path(a, k.id), pathBA = M.path(k.id, a);
      const refs = [...new Set([...(pathAB || []), ...(pathBA || [])].flatMap((i) => data.facts[i].refs))].map(refHtml).join(" ");
      return `<li><span>= <span style="font-family:var(--serif);font-size:15px">${html(k.id)}</span></span>${isNew ? '<span class="newtag">since 2006</span>' : ""}<span>${refs}</span>${relNote(a, k.id)}</li>`;
    }).join("")}</ul>`;
  }
  function relNote(a, b) {
    const o1 = M.osep(a, b), o2 = M.osep(b, a);
    if (o1 || o2) return `<span class="note">(equality does not relativize)</span>`;
    return "";
  }
  // ---------- example problems ----------
  const KIND = { complete: "complete for", promise: "promise problem in", in: "in", hard: "hard for", outside: "not in, relative to an oracle," };
  function homes(p) {
    const S = p.in.filter((e) => e.kind !== "outside" && e.kind !== "hard").map((e) => e.cls);
    const reps = new Map(), v = viewDef(state.view);
    for (const n of v.nodes) reps.set(C[n.id].rep, n.id);  // name a class as the current diagram does
    for (const c of visible) if (!reps.has(c.rep)) reps.set(c.rep, c.id);
    const U = [...reps.values()].filter((c) => S.some((s) => M.inc(s, c)));
    return U.filter((c) => !U.some((d) => C[d].rep !== C[c].rep && M.inc(d, c)));
  }
  function problemsHtml(a) {
    const ms = new Set(members(a).map((k) => k.id));
    const list = data.problems.map((p) => ({ p, es: p.in.filter((e) => ms.has(e.cls)) })).filter((x) => x.es.length);
    if (!list.length) return "";
    const items = list.map(({ p, es }) => {
      const tags = es.map((e) => `<span class="kind k-${e.kind}">${KIND[e.kind]} ${html(e.cls)}</span>`).join(" ");
      const notes = es.map((e) => `<div class="why">${esc(e.note)}</div>${srcHtml(e)}`).join("");
      const h = homes(p);
      const where = h.length ? `<div class="homes"><span class="note">Smallest classes here that contain it:</span> ${h.map((c) => `<button class="chip" data-go="${c}">${html(c)}</button>`).join("")}</div>` : "";
      return `<li class="prob"><div class="pname">${esc(p.name)} ${tags}</div><div class="ask">${esc(p.ask)}</div>${notes}${where}</li>`;
    }).join("");
    return `<div><h3>Example problems</h3><ul class="probs">${items}</ul></div>`;
  }

  function renderPanel() {
    const a = state.sel, p = $("#panel");
    if (!a) { p.innerHTML = `<p class="note">Select a class in the diagram.</p>`; return; }
    const c = C[a];
    const notIn2006 = members(a).every((k) => !k.in2006);
    const zl = c.zoo && data.zooTitles[c.zoo] ? zooLink(c.zoo, "Complexity Zoo entry ↗") : "";
    p.innerHTML = `
      <div>
        <div class="eyebrow">Selected class</div>
        <h2>${html(a)}</h2>
        ${aliasHtml(a)}
        <p class="desc">${esc(c.desc)}</p>
        <div class="badges">${zl ? `<span class="badge">${zl}</span>` : ""}${notIn2006 ? `<span class="badge new">Not in the 2006 Zoology</span>` : ""}</div>
      </div>
      <div class="tight"><h3>Tight inclusions in this diagram</h3><div class="mv" id="mv"></div>
        <p class="note">Inside means a proven inclusion with no class of this diagram in between. Overlapping regions: neither is proven to contain the other. A dark border means the inclusion is proven strict<span class="if-new">; a purple one, that it uses a result from after 2006</span>.</p></div>
      ${problemsHtml(a)}
      <div><h3>In this view</h3><div class="groups">${groupsHtml()}</div></div>
      <div class="compare" id="compare"></div>`;
    p.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => { state.cmp = b.dataset.cmp; renderPanel(); }));
    p.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => reveal(b.dataset.go)));
    renderMini(a);
    renderCompare();
  }
  // the selected class, its tight upper classes around it and its tight lower classes inside it
  function renderMini(sel) {
    const host = $("#mv");
    if (!host || !geom) return;
    // the diagram may name the selected class differently (MIP* is drawn as RE)
    const a = geom.nodes[sel] ? sel : Object.keys(geom.nodes).find((k) => C[k].rep === C[sel].rep) || sel;
    const ups = geom.hasse.filter((e) => e.from === a), downs = geom.hasse.filter((e) => e.to === a);
    if (!ups.length && !downs.length) { host.parentNode.remove(); return; }
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", "Tight inclusions of " + plain(C[sel].label));
    host.appendChild(svg);
    const info = { [a]: { role: "s" } };
    ups.forEach((e) => (info[e.to] = { role: "p", e }));
    downs.forEach((e) => (info[e.from] = { role: "k", e }));
    const els = {};
    for (const id of Object.keys(info)) {
      const g = document.createElementNS(NS, "g"), sh = document.createElementNS(NS, "path"), t = document.createElementNS(NS, "text");
      g.setAttribute("class", "mvr " + info[id].role);
      t.setAttribute("text-anchor", "middle");
      svgLabel(t, C[id === a ? sel : id].label);
      g.append(sh, t);
      svg.appendChild(g);
      els[id] = { g, sh, t };
    }
    let L;
    try { L = ZooVenn.local(a, ups.map((e) => e.to), downs.map((e) => e.from), (id) => ({ w: els[id].t.getBBox().width + 6, h: 16 })); }
    catch (err) { host.parentNode.remove(); return; }
    for (const r of L.regions) {
      const { g, sh, t } = els[r.id], E = info[r.id].e;
      svg.appendChild(g);
      sh.setAttribute("d", r.d);
      sh.setAttribute("class", "shape" + (E && E.strict ? " strict" : "") + (E && E.isNew ? " isnew" : ""));
      t.setAttribute("x", r.lab.x);
      t.setAttribute("y", r.lab.y + 4.5);
      if (!E) continue;
      const [x, y] = r.role === "p" ? [sel, r.id] : [r.id, sel];
      const what = `${plain(C[x].label)} ⊆ ${plain(C[y].label)}${E.strict ? ", proven strict" : ""}${E.isNew ? ", uses a result from after 2006" : ""}`;
      const ttl = document.createElementNS(NS, "title");
      ttl.textContent = what;
      g.prepend(ttl);
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", `${plain(C[r.id].label)}: ${what}`);
      g.addEventListener("click", () => reveal(r.id));
      g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); reveal(r.id); } });
    }
    svg.setAttribute("viewBox", `0 0 ${L.width} ${L.height}`);
    svg.style.maxWidth = Math.ceil(L.width) + "px";
  }
  function pickDefaultCmp() {
    const v = viewDef(state.view), a = state.sel;
    const d = DEFAULTS[state.view];
    if (d && d[0] === a && viewHas(v, d[1])) return d[1];
    const order = ["oracle", "above", "below", "apart", "open"];
    for (const k of order) {
      const n = v.nodes.find((n) => C[n.id].rep !== C[a].rep && M.category(a, n.id) === k);
      if (n) return n.id;
    }
    return null;
  }
  function renderCompare() {
    const a = state.sel, box = $("#compare");
    if (!box) return;
    const v = viewDef(state.view);
    if (!state.cmp || C[state.cmp].rep === C[a].rep) state.cmp = pickDefaultCmp();
    const b = state.cmp;
    const opts = visible.filter((k) => k.rep !== C[a].rep).slice().sort((x, y) => {
      const ix = !!viewHas(v, x.id), iy = !!viewHas(v, y.id);
      return ix === iy ? plain(x.label).localeCompare(plain(y.label)) : ix ? -1 : 1;
    });
    const sel = `<select id="cmp-select" aria-label="Compare with">${opts.map((k) => `<option value="${k.id}"${k.id === b ? " selected" : ""}>${esc(plain(k.label))}</option>`).join("")}</select>`;
    if (!b) { box.innerHTML = `<div class="pick"><h3>Compare ${html(a)} with</h3>${sel}</div>`; bindCmp(); return; }
    const r = M.relation(a, b);
    const A = html(a), B = html(b);
    let verdict, sub = "";
    if (r.eq) verdict = `${A} = ${B}`;
    else if (r.ab) { verdict = r.nsubBA ? `${A} ⊊ ${B}` : `${A} ⊆ ${B}`; sub = r.nsubBA ? "Proper containment." : "Whether the containment is proper is open."; }
    else if (r.ba) { verdict = r.nsubAB ? `${B} ⊊ ${A}` : `${B} ⊆ ${A}`; sub = r.nsubAB ? "Proper containment." : "Whether the containment is proper is open."; }
    else if (r.nsubAB && r.nsubBA) { verdict = `${A} and ${B} are incomparable`; sub = "Neither contains the other."; }
    else if (r.nsubAB) { verdict = `${A} ⊄ ${B}`; sub = `Whether ${B} ⊆ ${A} is open.`; }
    else if (r.nsubBA) { verdict = `${B} ⊄ ${A}`; sub = `Whether ${A} ⊆ ${B} is open.`; }
    else if (r.neq) { verdict = `${A} ≠ ${B}`; sub = "They differ, but neither containment is known."; }
    else { verdict = `${A} vs ${B}: open`; sub = "No containment in either direction is known."; }
    const parts = [];
    const steps = (path, cls) => path.map((i) => factLine(i, cls)).join("");
    if (r.ab && !r.eq) parts.push(`<h3>Why ${A} ⊆ ${B}</h3><ol class="steps">${steps(r.abPath, "k-up")}</ol>`);
    if (r.ba && !r.eq) parts.push(`<h3>Why ${B} ⊆ ${A}</h3><ol class="steps">${steps(r.baPath, "k-up")}</ol>`);
    if (r.eq) parts.push(`<h3>Why they are equal</h3><ol class="steps">${steps(r.abPath, "k-up")}${steps(r.baPath, "k-up")}</ol>`);
    const sepBlock = (x, y, s, kind) => {
      if (!s) return "";
      const X = html(x), Y = html(y);
      const f = data.facts[s.fact];
      const head = kind === "no" ? `Why ${X} ⊄ ${Y}` : `Oracle evidence that ${X} ⊄ ${Y}`;
      let how = "";
      if (s.up.length || s.down.length) how = `<li class="note">Then ${s.up.length ? `${html(f.a)} ⊆ ${X}` : ""}${s.up.length && s.down.length ? " and " : ""}${s.down.length ? `${Y} ⊆ ${html(f.b)}` : ""}${kind === "orc" ? ", by inclusions that hold relative to every oracle" : ""}:</li>${steps(s.up, "")}${steps(s.down, "")}`;
      return `<h3>${head}</h3><ol class="steps">${factLine(s.fact, kind === "no" ? "k-no" : "k-orc")}${how}</ol>`;
    };
    if (r.nsubBA) parts.push(sepBlock(b, a, r.nsubBA, "no"));
    if (r.nsubAB) parts.push(sepBlock(a, b, r.nsubAB, "no"));
    if (r.neq) parts.push(`<h3>Why ${A} ≠ ${B}</h3><ol class="steps">${factLine(r.neq.fact, "k-no")}</ol>`);
    const nonrel = [];
    if (!r.nsubAB && r.osepAB) { parts.push(sepBlock(a, b, r.osepAB, "orc")); if (r.ab) nonrel.push(`${A} ⊆ ${B}`); }
    if (!r.nsubBA && r.osepBA) { parts.push(sepBlock(b, a, r.osepBA, "orc")); if (r.ba) nonrel.push(`${B} ⊆ ${A}`); }
    if (nonrel.length) sub += ` ${nonrel.join(" and ")} does not relativize: it fails relative to some oracle.`;
    box.innerHTML = `<div class="pick"><h3 style="margin:0">Compare ${A} with</h3>${sel}</div>
      <div class="verdict">${verdict}<span class="sub">${sub}</span></div>${parts.join("")}`;
    bindCmp();
  }
  function bindCmp() {
    const s = $("#cmp-select");
    if (s) s.addEventListener("change", () => { state.cmp = s.value; renderPanel(); });
  }

  // ---------- interaction ----------
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true; document.body.appendChild(tip);
  function bindNodes() {
    for (const N of Object.values(geom.nodes)) {
      N.g.addEventListener("click", () => select(N.id));
      N.g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(N.id); } });
      N.g.addEventListener("mouseenter", () => {
        const d = state.sel && state.sel !== N.id ? describe(N.id) : C[N.id].desc;
        tip.innerHTML = `<b>${html(N.id)}</b><br>${esc(d)}`;
        tip.hidden = false;
      });
      N.g.addEventListener("mousemove", (e) => {
        const x = Math.min(window.innerWidth - 310, e.clientX + 14);
        tip.style.left = x + "px"; tip.style.top = e.clientY + 16 + "px";
      });
      N.g.addEventListener("mouseleave", () => (tip.hidden = true));
    }
  }
  function select(id) {
    const prev = state.sel;
    state.sel = id;
    if (state.cmp && C[state.cmp].rep === C[id].rep) state.cmp = prev;
    paint();
    renderPanel();
  }
  function setView(id, opts = {}) {
    if (!viewDef(id)) id = "map";
    state.view = id;
    document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", t.dataset.view === id ? "true" : "false"));
    const v = viewDef(id);
    $("#blurb").textContent = v.blurb;
    const keep = state.sel && viewHas(v, state.sel);
    if (opts.sel) { state.sel = viewHas(v, opts.sel).id; state.cmp = opts.cmp && viewHas(v, opts.cmp) ? viewHas(v, opts.cmp).id : null; }
    else if (keep) { state.sel = keep.id; if (state.cmp && !viewHas(v, state.cmp)) state.cmp = null; }
    else { state.sel = DEFAULTS[id][0]; state.cmp = DEFAULTS[id][1]; }
    render();
    renderPanel();
    requestAnimationFrame(() => centerOn(state.sel, false));
  }

  function buildChrome() {
    const tabs = $("#tabs");
    tabs.innerHTML = data.views.map((v) => `<button class="tab" role="tab" data-view="${v.id}" aria-selected="false">${esc(v.title)}<span class="n">${v.nodes.length}</span></button>`).join("");
    tabs.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
      if (location.hash !== "#" + t.dataset.view) location.hash = t.dataset.view; else setView(t.dataset.view);
    }));
    document.querySelectorAll(".seg button[data-mode]").forEach((b) => b.addEventListener("click", () => {
      state.mode = b.dataset.mode;
      document.querySelectorAll(".seg button[data-mode]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      paint();
    }));
    document.querySelectorAll("#drawas button").forEach((b) => b.addEventListener("click", () => {
      state.draw = b.dataset.draw;
      render();
      requestAnimationFrame(() => centerOn(state.sel, false));
    }));
    $("#shownew").addEventListener("change", (e) => { state.showNew = e.target.checked; paint(); });
    $("#zin").addEventListener("click", () => { state.zoom = Math.min(1.8, state.zoom * 1.2); applyZoom(); });
    $("#zout").addEventListener("click", () => { state.zoom = Math.max(0.35, state.zoom / 1.2); applyZoom(); });
    $("#zfit").addEventListener("click", () => applyZoom(true));
    // search
    const dl = $("#classlist");
    dl.innerHTML = visible.map((c) => `<option value="${esc(plain(c.label))}"></option>`).join("");
    const go = () => {
      const q = $("#find").value.trim().toLowerCase();
      if (!q) return;
      const c = visible.find((k) => plain(k.label).toLowerCase() === q) || visible.find((k) => plain(k.label).toLowerCase().startsWith(q));
      if (!c) { $("#find").setCustomValidity("No class by that name"); $("#find").reportValidity(); return; }
      $("#find").setCustomValidity("");
      reveal(c.id);
      $("#find").value = "";
    };
    $("#find").addEventListener("change", go);
    $("#find").addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    // news
    $("#news").innerHTML = data.news.map((n, i) => `<article class="card"><div class="yr">${n.year}</div><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p>
      <div class="foot"><button class="btn" data-news="${i}">Show in diagram</button><span>${n.refs.map(refHtml).join(" ")}</span><span class="note">${zooLink(n.zoo, "Zoo entry")}</span></div></article>`).join("");
    document.querySelectorAll("[data-news]").forEach((b) => b.addEventListener("click", () => {
      const n = data.news[+b.dataset.news];
      const v = data.views.map((v) => [v, n.classes.filter((c) => viewHas(v, c)).length]).sort((x, y) => y[1] - x[1])[0][0];
      const present = n.classes.filter((c) => viewHas(v, c));
      if (!present.length) return;
      if (location.hash !== "#" + v.id) history.replaceState(null, "", "#" + v.id);
      setView(v.id, { sel: present[0], cmp: present[1] });
      $("#diagram").scrollIntoView({ behavior: "smooth", block: "start" });
      present.forEach((c) => { const N = geom.nodes[viewHas(v, c).id]; if (N) { N.g.classList.add("flash"); setTimeout(() => N.g.classList.remove("flash"), 1600); } });
    }));
    // method stats and references
    const nf = (k) => data.facts.filter((f) => f.kind === k).length;
    $("#stats").innerHTML = [[data.classes.length, "classes"], [nf("sub") + nf("eq"), "inclusions and equalities"], [nf("nsub") + nf("neq"), "unconditional separations"], [nf("osep"), "oracle separations"], [data.facts.filter((f) => f.new).length, "facts from after 2006"]]
      .map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join("");
    const rs = Object.entries(data.refs).sort((x, y) => x[1].key.localeCompare(y[1].key));
    $("#reflist").innerHTML = rs.map(([id, r]) => `<li><a class="ref" href="${ZOO}Complexity_Zoo_References#${encodeURIComponent(id)}" target="_blank" rel="noopener">[${esc(r.key)}]</a> ${esc(r.text)}</li>`).join("");
    $("#refcount").textContent = rs.length;
  }
  function reveal(id) {
    const cur = viewDef(state.view);
    if (viewHas(cur, id)) { select(viewHas(cur, id).id); centerOn(viewHas(cur, id).id, true); return; }
    const v = data.views.find((v) => viewHas(v, id));
    if (!v) {
      // not drawn anywhere: compare it against the current selection instead
      state.cmp = id; renderPanel(); return;
    }
    history.replaceState(null, "", "#" + v.id);
    setView(v.id, { sel: id });
  }

  function fromHash() {
    const h = location.hash.replace("#", "");
    setView(viewDef(h) ? h : "map");
  }
  buildChrome();
  window.addEventListener("hashchange", fromHash);
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => applyZoom(true), 200); });
  fromHash();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { render(); renderPanel(); requestAnimationFrame(() => centerOn(state.sel, false)); });
})();
