// Inline CSS, JS and data into the page: node build/assemble.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (p) => fs.readFileSync(path.join(root, p), "utf8");
const data = JSON.parse(rd("build/out/data.json"));
const layout = JSON.parse(rd("build/out/layout.json"));
for (const v of data.views) for (const n of v.nodes) if (layout[v.id] && n.id in layout[v.id]) n.x = layout[v.id][n.id];
const json = JSON.stringify(data).replace(/</g, "\\u003c");
const page = rd("src/page.html")
  .replace("/*CSS*/", () => rd("src/style.css"))
  .replace("/*DATA*/", () => json)
  .replace("/*CORE*/", () => rd("src/core.js") + "\n" + rd("src/venn.js"))
  .replace("/*APP*/", () => rd("src/app.js"));
fs.mkdirSync(path.join(root, "site"), { recursive: true });
fs.writeFileSync(path.join(root, "site/atlas.html"), page);
fs.writeFileSync(path.join(root, "index.html"), `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n</head>\n<body>\n${page}\n</body>\n</html>\n`);
console.log("site/atlas.html", page.length, "bytes; index.html written");
