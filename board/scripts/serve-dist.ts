// 빌드한 묶음을 내 컴퓨터에서 Firebase Hosting 과 같은 규칙으로 내어 준다. 시험용이다(yarn test:board:csp).
// board/firebase.json 의 hosting 설정을 그대로 읽어 적용한다: 응답 머리(headers), cleanUrls, trailingSlash, rewrites.
// 머리를 여기에 따로 적지 않는다. 올라가는 설정과 시험하는 설정이 같은 파일이다.
//
// 쓰는 법: node board/scripts/serve-dist.ts <폴더> <포트>

import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface HostingConfig {
  cleanUrls?: boolean;
  trailingSlash?: boolean;
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  rewrites?: { source: string; destination: string }[];
}

export function hostingConfig(): HostingConfig {
  return JSON.parse(readFileSync(resolve(boardDir, "firebase.json"), "utf8")).hosting[0] as HostingConfig;
}

/** Firebase Hosting 의 주소 무늬: ** 는 빗금을 넘어 무엇이든, * 는 빗금 전까지. */
export function globToRegExp(glob: string): RegExp {
  const body = glob
    .split("**")
    .map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*"))
    .join(".*");
  return new RegExp(`^/?${body.replace(/^\//, "")}$`);
}

/** 그 주소에 붙는 머리들. 뒤에 적힌 규칙이 앞의 같은 머리를 덮는다. */
export function headersFor(config: HostingConfig, path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of config.headers ?? []) {
    if (globToRegExp(rule.source).test(path)) for (const h of rule.headers) out[h.key] = h.value;
  }
  return out;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".map": "application/json",
};

export function serveDist(dir: string, port: number, config = hostingConfig()): Server {
  const root = resolve(dir);
  const fileAt = (path: string) => {
    const full = normalize(join(root, path));
    return full.startsWith(root) && existsSync(full) && statSync(full).isFile() ? full : undefined;
  };
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    let path = decodeURIComponent(url.pathname);
    const redirect = (to: string) => {
      res.writeHead(301, { Location: to + url.search });
      res.end();
    };
    if (config.trailingSlash === false && path.length > 1 && path.endsWith("/")) return redirect(path.slice(0, -1));
    if (config.cleanUrls && path.endsWith(".html")) return redirect(path === "/index.html" ? "/" : path.slice(0, -5));
    let file = fileAt(path === "/" ? "/index.html" : path) ?? (config.cleanUrls ? fileAt(`${path}.html`) : undefined);
    if (!file) {
      const rewrite = (config.rewrites ?? []).find((r) => globToRegExp(r.source).test(path));
      file = rewrite ? fileAt(rewrite.destination) : undefined;
    }
    const headers = headersFor(config, path);
    if (!file) {
      res.writeHead(404, headers);
      res.end("Not Found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", ...headers });
    res.end(readFileSync(file));
  }).listen(port, "127.0.0.1");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, port] = process.argv.slice(2);
  if (!dir || !Number(port) || !existsSync(resolve(dir, "index.html"))) {
    console.error("쓰는 법: node board/scripts/serve-dist.ts <빌드한 폴더> <포트>   (폴더에 index.html 이 있어야 합니다)");
    process.exit(1);
  }
  serveDist(dir, Number(port));
  console.log(`http://127.0.0.1:${port} 에서 ${dir} 를 board/firebase.json 의 호스팅 설정대로 내어 줍니다.`);
}
