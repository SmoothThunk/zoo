// Inference over the dataset. Shared by the page and by build/test.js (node).
(function (root) {
  "use strict";

  function buildModel(data) {
    const C = {};
    data.classes.forEach((c) => (C[c.id] = c));
    const facts = data.facts;
    const rep = (id) => C[id].rep;

    // adjacency: class id -> [{to, fact}]
    const all = {}, rel = {}, old = {};
    const add = (g, a, b, i) => (g[a] = g[a] || []).push({ to: b, fact: i });
    facts.forEach((f, i) => {
      if (f.kind === "sub") {
        add(all, f.a, f.b, i);
        if (f.rel === true) add(rel, f.a, f.b, i);
        if (!f.new) add(old, f.a, f.b, i);
      } else if (f.kind === "eq") {
        add(all, f.a, f.b, i); add(all, f.b, f.a, i);
        if (f.relAB) add(rel, f.a, f.b, i);
        if (f.relBA) add(rel, f.b, f.a, i);
        if (!f.new) { add(old, f.a, f.b, i); add(old, f.b, f.a, i); }
      }
    });

    function bfs(g, s) {
      const prev = { [s]: null };
      const q = [s];
      for (let k = 0; k < q.length; k++) {
        const u = q[k];
        for (const e of g[u] || []) if (!(e.to in prev)) { prev[e.to] = { from: u, fact: e.fact }; q.push(e.to); }
      }
      return prev;
    }
    const cache = { all: {}, rel: {}, old: {} };
    const graphs = { all, rel, old };
    function tree(kind, s) {
      const c = cache[kind];
      if (!c[s]) c[s] = bfs(graphs[kind], s);
      return c[s];
    }
    // does a ⊆ b follow from the facts in graph `kind`?
    function inc(a, b, kind = "all") {
      if (a === b) return true;
      return b in tree(kind, a);
    }
    // list of fact indices proving a ⊆ b
    function path(a, b, kind = "all") {
      if (a === b) return [];
      const t = tree(kind, a);
      if (!(b in t)) return null;
      const steps = [];
      for (let v = b; t[v]; v = t[v].from) steps.unshift(t[v].fact);
      return steps;
    }
    const base = (kind) => facts.map((f, i) => [f, i]).filter(([f]) => f.kind === kind);
    const nsubs = base("nsub"), oseps = base("osep"), neqs = base("neq");

    // a ⊄ b, unconditionally: from x ⊄ y with x ⊆ a and b ⊆ y
    function nsub(a, b) {
      for (const [f, i] of nsubs)
        if (inc(f.a, a) && inc(b, f.b)) return { fact: i, up: path(f.a, a), down: path(b, f.b) };
      return null;
    }
    // exists X: a^X ⊄ b^X, from x ⊄ y relative to X with x ⊆ a and b ⊆ y relative to every oracle
    function osep(a, b) {
      for (const [f, i] of oseps)
        if (inc(f.a, a, "rel") && inc(b, f.b, "rel")) return { fact: i, up: path(f.a, a, "rel"), down: path(b, f.b, "rel") };
      return null;
    }
    function neq(a, b) {
      for (const [f, i] of neqs) if ((inc(f.a, a) && inc(a, f.a) && inc(f.b, b) && inc(b, f.b)) || (inc(f.a, b) && inc(b, f.a) && inc(f.b, a) && inc(a, f.b))) return { fact: i };
      return null;
    }

    function relation(a, b) {
      const ab = inc(a, b), ba = inc(b, a);
      const r = { a, b, eq: ab && ba, ab, ba };
      r.abPath = ab ? path(a, b) : null;
      r.baPath = ba ? path(b, a) : null;
      r.nsubAB = ab ? null : nsub(a, b);
      r.nsubBA = ba ? null : nsub(b, a);
      r.osepAB = osep(a, b);
      r.osepBA = osep(b, a);
      r.neq = !ab && !ba && !r.nsubAB && !r.nsubBA ? neq(a, b) : null;
      r.newAB = ab && !inc(a, b, "old");
      r.newBA = ba && !inc(b, a, "old");
      return r;
    }

    // Answer to "is a ⊆ b?": yes | no | oracle | open
    function answer(a, b) {
      if (inc(a, b)) return "yes";
      if (nsub(a, b)) return "no";
      if (osep(a, b)) return "oracle";
      return "open";
    }

    // Overview category of b relative to the selected a
    function category(a, b) {
      if (rep(a) === rep(b)) return "self";
      if (inc(a, b)) return "above";
      if (inc(b, a)) return "below";
      const nab = nsub(a, b), nba = nsub(b, a);
      if (nab || nba || neq(a, b)) return "apart";
      if (osep(a, b) || osep(b, a)) return "oracle";
      return "open";
    }

    // Hasse diagram of a view: edges u -> v (u ⊆ v) with nothing in the view strictly between
    function hasse(nodeIds) {
      const edges = [];
      for (const u of nodeIds)
        for (const v of nodeIds) {
          if (u === v || rep(u) === rep(v) || !inc(u, v) || inc(v, u)) continue;
          let direct = true;
          for (const w of nodeIds) {
            if (w === u || w === v || rep(w) === rep(u) || rep(w) === rep(v)) continue;
            if (inc(u, w) && inc(w, v)) { direct = false; break; }
          }
          if (direct) edges.push({ from: u, to: v, strict: !!nsub(v, u), isNew: !inc(u, v, "old"), path: path(u, v) });
        }
      return edges;
    }

    return { C, facts, rep, inc, path, nsub, osep, neq, relation, answer, category, hasse };
  }

  const api = { buildModel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZooCore = api;
})(this);
