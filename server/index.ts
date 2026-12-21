import { promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

type ApiHandler = (req: any, res: any) => unknown;
type RouteModule = { default: ApiHandler };
type HeaderValue = string | number | string[];

const appRoot = resolve(process.cwd());
const apiRoot = resolve(appRoot, 'api');
const publicRoot = resolve(appRoot, 'artifacts/pdam-tracker/dist/public');
const maxBodyBytes = 50 * 1024 * 1024;
const gzipAsync = promisify(gzip);
const apiPathPattern = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/i;
const securityHeaders: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

const mimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function queryFromSearchParams(params: URLSearchParams): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of params) {
    const current = query[key];
    if (current === undefined) query[key] = value;
    else if (Array.isArray(current)) current.push(value);
    else query[key] = [current, value];
  }
  return query;
}

function formFromSearchParams(params: URLSearchParams): Record<string, string | string[]> {
  return queryFromSearchParams(params);
}

async function readRequestBody(
  request: IncomingMessage,
): Promise<{ body?: unknown; tooLarge?: boolean; invalidJson?: boolean }> {
  const contentLength = Number(request.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
    request.resume();
    return { tooLarge: true };
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += part.length;
    if (size > maxBodyBytes) {
      request.resume();
      return { tooLarge: true };
    }
    chunks.push(part);
  }

  if (size === 0) return {};

  const raw = Buffer.concat(chunks);
  const contentType = String(request.headers['content-type'] ?? '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  const text = raw.toString('utf8');

  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    try {
      return { body: JSON.parse(text) };
    } catch {
      return { invalidJson: true };
    }
  }
  if (contentType === 'application/x-www-form-urlencoded') {
    return { body: formFromSearchParams(new URLSearchParams(text)) };
  }
  if (contentType.startsWith('text/') || contentType === 'application/xml') {
    return { body: text };
  }
  return { body: raw };
}

function acceptsGzip(request: IncomingMessage): boolean {
  const header = String(request.headers['accept-encoding'] ?? '');
  return header.split(',').some((item) => {
    const [encoding, ...params] = item.trim().toLowerCase().split(';');
    if (encoding !== 'gzip' && encoding !== '*') return false;
    const quality = params.find((param) => param.trim().startsWith('q='));
    return quality ? Number(quality.trim().slice(2)) > 0 : true;
  });
}

function appendVary(headers: Map<string, HeaderValue>, value: string): void {
  const current = String(headers.get('vary') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!current.some((item) => item.toLowerCase() === value.toLowerCase())) current.push(value);
  headers.set('vary', current.join(', '));
}

function isCompressible(contentType: string): boolean {
  return /^(text\/|application\/(json|javascript|x-javascript|xml|wasm)|image\/svg\+xml)/i.test(contentType);
}

async function sendResponse(
  request: IncomingMessage,
  response: ServerResponse,
  statusCode: number,
  initialHeaders: Map<string, HeaderValue>,
  body: Buffer,
): Promise<void> {
  const headers = new Map(initialHeaders);
  for (const [name, value] of Object.entries(securityHeaders)) {
    headers.set(name, value);
  }

  let payload = body;
  const noBodyStatus = statusCode === 204 || statusCode === 304;
  const contentType = String(headers.get('content-type') ?? '');
  if (!noBodyStatus && payload.length > 0 && isCompressible(contentType)) {
    appendVary(headers, 'Accept-Encoding');
    if (acceptsGzip(request)) {
      payload = await gzipAsync(payload);
      headers.set('content-encoding', 'gzip');
    }
  }

  if (noBodyStatus) {
    headers.delete('content-length');
    payload = Buffer.alloc(0);
  } else {
    headers.set('content-length', payload.length);
  }

  response.writeHead(statusCode, Object.fromEntries(headers));
  response.end(request.method === 'HEAD' ? undefined : payload);
}

class VercelResponseAdapter {
  private statusCode = 200;
  private readonly headers = new Map<string, HeaderValue>();
  private finished = false;
  done: Promise<void> = Promise.resolve();

  constructor(
    private readonly request: IncomingMessage,
    private readonly response: ServerResponse,
  ) {}

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  setHeader(name: string, value: HeaderValue): this {
    this.headers.set(name.toLowerCase(), value);
    return this;
  }

  json(value: unknown): this {
    this.setHeader('content-type', 'application/json; charset=utf-8');
    return this.end(JSON.stringify(value));
  }

  send(value?: unknown): this {
    if (value === null || (typeof value === 'object' && !Buffer.isBuffer(value) && value !== undefined)) {
      return this.json(value);
    }
    if (typeof value === 'string') {
      if (!this.headers.has('content-type')) this.setHeader('content-type', 'text/html; charset=utf-8');
      return this.end(value);
    }
    if (Buffer.isBuffer(value)) {
      if (!this.headers.has('content-type')) this.setHeader('content-type', 'application/octet-stream');
      return this.end(value);
    }
    return this.end(value === undefined || value === null ? undefined : String(value));
  }

  redirect(statusOrUrl: number | string, url?: string): this {
    const status = typeof statusOrUrl === 'number' ? statusOrUrl : 302;
    const location = typeof statusOrUrl === 'number' ? String(url ?? '/') : statusOrUrl;
    this.status(status).setHeader('location', location);
    return this.end();
  }

  end(value?: string | Buffer | Uint8Array): this {
    if (this.finished) return this;
    this.finished = true;
    let body: Buffer;
    if (value === undefined) body = Buffer.alloc(0);
    else if (Buffer.isBuffer(value)) body = value;
    else if (value instanceof Uint8Array) body = Buffer.from(value);
    else {
      body = Buffer.from(value);
      if (!this.headers.has('content-type')) this.setHeader('content-type', 'text/plain; charset=utf-8');
    }
    this.done = sendResponse(this.request, this.response, this.statusCode, this.headers, body);
    return this;
  }

  isFinished(): boolean {
    return this.finished;
  }
}

async function handleApiRequest(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  const requestPath = (request.url || '/').split(/[?#]/, 1)[0];
  const rawApiMatch = requestPath.match(/^\/api(?:\/(.*))?$/i);
  const path = rawApiMatch?.[1] ?? url.pathname.slice('/api/'.length);
  const segments = path.split('/');
  if (
    !path ||
    path.toLowerCase() === 'index' ||
    segments.some((segment) => segment.startsWith('_')) ||
    !apiPathPattern.test(path)
  ) {
    const adapter = new VercelResponseAdapter(request, response);
    adapter.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
    await adapter.done;
    return;
  }

  const handlerPath = resolve(apiRoot, `${path.toLowerCase()}.ts`);
  if (handlerPath !== apiRoot && !handlerPath.startsWith(`${apiRoot}${sep}`)) {
    const adapter = new VercelResponseAdapter(request, response);
    adapter.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
    await adapter.done;
    return;
  }

  let resolvedHandlerPath: string;
  try {
    const stat = await fs.stat(handlerPath);
    const realPath = await fs.realpath(handlerPath);
    if (!stat.isFile() || (realPath !== apiRoot && !realPath.startsWith(`${apiRoot}${sep}`))) {
      throw new Error('Invalid API handler path.');
    }
    resolvedHandlerPath = realPath;
  } catch {
    const adapter = new VercelResponseAdapter(request, response);
    adapter.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
    await adapter.done;
    return;
  }

  const parsedBody = await readRequestBody(request);
  const adapter = new VercelResponseAdapter(request, response);
  if (parsedBody.tooLarge) {
    adapter.status(413).json({ ok: false, error: 'Ukuran permintaan melebihi batas 50 MB.' });
    await adapter.done;
    return;
  }
  if (parsedBody.invalidJson) {
    adapter.status(400).json({ ok: false, error: 'Isi permintaan JSON tidak valid.' });
    await adapter.done;
    return;
  }

  const compatibleRequest = Object.assign(request, {
    body: parsedBody.body,
    query: queryFromSearchParams(url.searchParams),
  });

  try {
    const module = (await import(pathToFileURL(resolvedHandlerPath).href)) as RouteModule;
    await module.default(compatibleRequest, adapter);
    if (!adapter.isFinished()) adapter.end();
  } catch (error) {
    console.error('API handler failed:', error instanceof Error ? error.message : String(error));
    if (!adapter.isFinished()) {
      adapter.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server.' });
    }
  }
  await adapter.done;
}

async function findStaticFile(pathname: string): Promise<{ path: string; fallback: boolean } | null> {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const requestedPath = resolve(publicRoot, `.${decodedPath}`);
  if (requestedPath !== publicRoot && !requestedPath.startsWith(`${publicRoot}${sep}`)) return null;

  try {
    const stat = await fs.stat(requestedPath);
    if (stat.isFile()) return { path: requestedPath, fallback: false };
    if (stat.isDirectory()) {
      const indexPath = resolve(requestedPath, 'index.html');
      const indexStat = await fs.stat(indexPath);
      if (indexStat.isFile()) return { path: indexPath, fallback: decodedPath !== '/' };
    }
  } catch {}

  const indexPath = resolve(publicRoot, 'index.html');
  try {
    const indexStat = await fs.stat(indexPath);
    return indexStat.isFile() ? { path: indexPath, fallback: true } : null;
  } catch {
    return null;
  }
}

async function handleStaticRequest(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  const file = await findStaticFile(url.pathname);
  const adapter = new VercelResponseAdapter(request, response);
  if (!file) {
    adapter.status(404).json({ ok: false, error: 'Berkas frontend belum tersedia.' });
    await adapter.done;
    return;
  }

  const contentType = mimeTypes[extname(file.path).toLowerCase()] || 'application/octet-stream';
  adapter.setHeader('content-type', contentType);
  if (file.fallback || extname(file.path).toLowerCase() === '.html') {
    adapter.setHeader('cache-control', 'no-cache');
  } else if (url.pathname.startsWith('/assets/')) {
    adapter.setHeader('cache-control', 'public, max-age=31536000, immutable');
  }
  const body = await fs.readFile(file.path);
  adapter.end(body);
  await adapter.done;
}

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  let url: URL;
  try {
    url = new URL(request.url || '/', 'http://localhost');
  } catch {
    const adapter = new VercelResponseAdapter(request, response);
    adapter.status(400).json({ ok: false, error: 'URL permintaan tidak valid.' });
    await adapter.done;
    return;
  }

  const requestPath = (request.url || '/').split(/[?#]/, 1)[0];
  if (
    /^\/api(?:\/|$)/i.test(requestPath) ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/')
  ) {
    await handleApiRequest(request, response, url);
    return;
  }
  await handleStaticRequest(request, response, url);
}

const port = Number(process.env.PORT) || 3000;
const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error) => {
    console.error('HTTP request failed:', error instanceof Error ? error.message : String(error));
    if (!response.headersSent) {
      const adapter = new VercelResponseAdapter(request, response);
      adapter.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server.' });
    } else {
      response.destroy();
    }
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`WebGIS server listening on 0.0.0.0:${port}`);
});

process.once('SIGTERM', () => {
  console.log('SIGTERM received; closing WebGIS server.');
  server.close((error) => {
    void import(pathToFileURL(resolve(appRoot, 'api/_lib/db.ts')).href)
      .then(({ closeSqlPools }) => closeSqlPools())
      .catch(() => console.error('Failed to close PostgreSQL pools cleanly.'))
      .finally(() => {
        if (error) {
          console.error('HTTP server shutdown failed.');
          process.exitCode = 1;
        }
      });
  });
  server.closeIdleConnections?.();
});
