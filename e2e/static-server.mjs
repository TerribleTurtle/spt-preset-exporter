import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.resolve(REPO_ROOT, 'dist');
const HEADERS_PATH = path.resolve(REPO_ROOT, 'public', '_headers');
const HOST = '127.0.0.1';
const PORT = 4179;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
});

function parseGlobalHeaders(headersPath) {
  if (!existsSync(headersPath)) {
    throw new Error(`Missing required headers file: ${headersPath}`);
  }

  const raw = readFileSync(headersPath, 'utf8');
  const headers = {};
  let inGlobalBlock = false;

  for (const line of raw.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }

    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      inGlobalBlock = trimmed === '/*';
      continue;
    }

    if (!inGlobalBlock) {
      continue;
    }

    const colonIndex = trimmed.indexOf(':');
    if (colonIndex <= 0) {
      throw new Error(`Malformed header line in ${headersPath}: "${trimmed}"`);
    }

    const name = trimmed.slice(0, colonIndex).trim();
    const value = trimmed.slice(colonIndex + 1).trim();
    if (name.length === 0 || value.length === 0) {
      throw new Error(`Empty header name or value in ${headersPath}: "${trimmed}"`);
    }
    headers[name] = value;
  }

  const hasCsp = Object.keys(headers).some(
    (key) => key.toLowerCase() === 'content-security-policy',
  );
  if (!hasCsp) {
    throw new Error(`Failed to parse Content-Security-Policy from ${headersPath}`);
  }

  return headers;
}

function assertDistReady() {
  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
    throw new Error(
      `Missing built bundle at ${indexPath}. Run "npm run build" before running E2E tests.`,
    );
  }
}

function resolveSafeDistFile(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return { status: 400 };
  }

  if (decoded.includes('\0')) {
    return { status: 400 };
  }

  const relativePath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/u, '');
  const resolved = path.resolve(DIST_DIR, relativePath);
  const distPrefix = DIST_DIR.endsWith(path.sep) ? DIST_DIR : `${DIST_DIR}${path.sep}`;

  if (resolved !== DIST_DIR && !resolved.startsWith(distPrefix)) {
    return { status: 403 };
  }

  if (!existsSync(resolved)) {
    return { status: 404 };
  }

  const stats = statSync(resolved);
  if (stats.isDirectory()) {
    const nestedIndex = path.join(resolved, 'index.html');
    if (existsSync(nestedIndex) && statSync(nestedIndex).isFile()) {
      return { status: 200, filePath: nestedIndex };
    }
    return { status: 404 };
  }

  if (!stats.isFile()) {
    return { status: 404 };
  }

  return { status: 200, filePath: resolved };
}

assertDistReady();
const securityHeaders = parseGlobalHeaders(HEADERS_PATH);

const server = http.createServer((req, res) => {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, {
      ...securityHeaders,
      'Content-Type': 'text/plain; charset=utf-8',
    });
    res.end('Method Not Allowed');
    return;
  }

  const requestUrl = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
  const resolved = resolveSafeDistFile(requestUrl.pathname);

  if (resolved.status !== 200 || !resolved.filePath) {
    res.writeHead(resolved.status, {
      ...securityHeaders,
      'Content-Type': 'text/plain; charset=utf-8',
    });
    const statusMessage =
      resolved.status === 404
        ? 'Not Found'
        : resolved.status === 400
          ? 'Bad Request'
          : 'Forbidden';
    res.end(statusMessage);
    return;
  }

  const ext = path.extname(resolved.filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';

  res.writeHead(200, {
    ...securityHeaders,
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });

  if (method === 'HEAD') {
    res.end();
    return;
  }

  const stream = createReadStream(resolved.filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, {
        ...securityHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
      });
    }
    res.end('Internal Server Error');
  });
  stream.pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Static CSP server serving ${DIST_DIR} at http://${HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
