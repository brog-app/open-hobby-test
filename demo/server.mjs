import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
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

function isWithinDir(baseDir, targetPath) {
  const rel = relative(baseDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function sendFile(res, filePath, isHead) {
  const ext = extname(filePath);
  const contentType = MIME[ext] || "application/octet-stream";
  const body = readFileSync(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": body.length,
  });
  res.end(isHead ? undefined : body);
}

const server = createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method Not Allowed");
    return;
  }

  const isHead = req.method === "HEAD";
  let pathname;
  try {
    const url = new URL(req.url || "/", `http://localhost:${port}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end("Bad Request");
    return;
  }

  // Serve compiled ESM package directly at /dist/esm/*
  if (pathname.startsWith("/dist/esm/")) {
    const rel = pathname.slice("/dist/esm/".length);
    const target = resolve(distEsmDir, rel);
    if (
      isWithinDir(distEsmDir, target) &&
      existsSync(target) &&
      statSync(target).isFile()
    ) {
      sendFile(res, target, isHead);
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
    sendFile(res, join(demoDir, "index.html"), isHead);
    return;
  }

  // Static files in demo/
  const target = resolve(demoDir, pathname.replace(/^\/+/, ""));
  if (
    isWithinDir(demoDir, target) &&
    existsSync(target) &&
    statSync(target).isFile()
  ) {
    sendFile(res, target, isHead);
    return;
  }

  res.writeHead(404);
  res.end("Not Found");
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[open-hobby-test demo] Running at http://127.0.0.1:${port}/quiz`);
});
