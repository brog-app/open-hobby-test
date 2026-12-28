import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const demoDir = __dirname;
const distEsmDir = join(rootDir, "dist", "esm");
const port = Number(process.env.PORT || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".map": "application/json; charset=utf-8",
};

function sendFile(res, filePath) {
  const ext = extname(filePath);
  const contentType = MIME[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  res.end(readFileSync(filePath));
}

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${port}`);
  const pathname = decodeURIComponent(url.pathname);

  // Serve compiled ESM package directly at /dist/esm/*
  if (pathname.startsWith("/dist/esm/")) {
    const rel = pathname.slice("/dist/esm/".length);
    const target = resolve(distEsmDir, rel);
    if (
      target.startsWith(distEsmDir) &&
      existsSync(target) &&
      statSync(target).isFile()
    ) {
      sendFile(res, target);
      return;
    }
    res.writeHead(404);
    res.end("Not Found");
    return;
  }

  // SPA routes mirroring brog.app/quiz and brog.app/quiz/result
  if (
    pathname === "/" ||
    pathname === "/quiz" ||
    pathname === "/quiz/" ||
    pathname === "/quiz/result" ||
    pathname === "/quiz/result/"
  ) {
    sendFile(res, join(demoDir, "index.html"));
    return;
  }

  // Static files in demo/
  const target = resolve(demoDir, pathname.replace(/^\/+/, ""));
  if (
    target.startsWith(demoDir) &&
    existsSync(target) &&
    statSync(target).isFile()
  ) {
    sendFile(res, target);
    return;
  }

  res.writeHead(404);
  res.end("Not Found");
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[open-hobby-test demo] Running at http://127.0.0.1:${port}/quiz`);
});
