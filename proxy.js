const http = require("http");
const httpProxy = require("http-proxy");
const fs = require("fs");
const path = require("path");
const PROXY_PORT = 3000;
const PHP_PORT = 8080;
const MIMES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};
const proxy = httpProxy.createProxyServer({
  target: `http://localhost:${PHP_PORT}`,
  changeOrigin: true,
  selfHandleResponse: false,
});
proxy.on("error", (err, req, res) => {
  console.error(`  ✗ Proxy error for ${req.url}:`, err.message);
  console.error(
    `  → Kya PHP server chal raha hai? "php -S localhost:${PHP_PORT} server.php"`,
  );
  res.writeHead(502, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      success: false,
      message: `PHP server se connect nahi hua. localhost:${PHP_PORT} check karo.`,
    }),
  );
});
const server = http.createServer((req, res) => {
  const urlPath = req.url.split("?")[0];
  const time = new Date().toLocaleTimeString("en-IN", { hour12: false });
  if (urlPath.startsWith("/api/")) {
    console.log(`[${time}] → PHP   ${req.method} ${req.url}`);
    proxy.web(req, res);
    return;
  }
  let filePath = path.join(__dirname, urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!path.extname(filePath) && !fs.existsSync(filePath)) {
    filePath += ".html";
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIMES[ext] || "application/octet-stream";
    console.log(`[${time}] ✓ FILE  ${req.method} ${req.url}`);
    res.writeHead(200, { "Content-Type": mime });
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  const indexFile = path.join(__dirname, "index.html");
  if (fs.existsSync(indexFile)) {
    console.log(`[${time}] ↩ SPA   ${req.method} ${req.url}`);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    fs.createReadStream(indexFile).pipe(res);
    return;
  }
  console.log(`[${time}] ✗ 404   ${req.method} ${req.url}`);
  res.writeHead(404, { "Content-Type": "text/html" });
  res.end(
    `<h3 style="font-family:sans-serif;padding:30px">404 — ${urlPath}</h3>`,
  );
});
server.listen(PROXY_PORT, () => {
  console.log("\n╔════════════════════════════════════════╗");
  console.log("║   Fusion Angul — Dev Server Ready      ║");
  console.log("╠════════════════════════════════════════╣");
  console.log(`║  Frontend  →  http://localhost:${PROXY_PORT}     ║`);
  console.log(`║  PHP API   →  http://localhost:${PHP_PORT}     ║`);
  console.log("╚════════════════════════════════════════╝\n");
  console.log("  Dono terminals mein chalao:");
  console.log(`  [1]  php -S localhost:${PHP_PORT} server.php`);
  console.log(`  [2]  node proxy.js\n`);
});
