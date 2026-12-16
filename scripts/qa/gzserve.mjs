// Tiny static server with gzip, like a real web host, for the Lighthouse run.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib";
const root = process.argv[2]; const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".txt": "text/plain" };
http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(req.url.split("?")[0]));
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    const ext = path.extname(p); const headers = { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": "max-age=3600" };
    if (/gzip/.test(req.headers["accept-encoding"] || "") && ext !== ".woff2") { headers["Content-Encoding"] = "gzip"; buf = zlib.gzipSync(buf); }
    res.writeHead(200, headers); res.end(buf);
  });
}).listen(8766, "127.0.0.1");
