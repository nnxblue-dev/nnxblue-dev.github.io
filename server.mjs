import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Curated sample of major cloud/datacenter IPv4 CIDR ranges for demonstration.
 * Note: In production, replace or augment this with an up-to-date ASN database
 * (e.g., MaxMind GeoLite2 ASN, IPinfo ASN, or edge metadata like Cloudflare `request.cf.asn`).
 */
const CLOUD_IP_RANGES = [
  { provider: 'AWS', cidr: '3.0.0.0/9' },
  { provider: 'AWS', cidr: '18.128.0.0/9' },
  { provider: 'AWS', cidr: '52.0.0.0/10' },
  { provider: 'AWS', cidr: '54.144.0.0/12' },
  { provider: 'AWS', cidr: '54.192.0.0/12' },
  { provider: 'AWS', cidr: '54.208.0.0/12' },
  { provider: 'Google Cloud', cidr: '34.64.0.0/10' },
  { provider: 'Google Cloud', cidr: '35.184.0.0/13' },
  { provider: 'Google Cloud', cidr: '35.224.0.0/12' },
  { provider: 'Azure', cidr: '20.0.0.0/11' },
  { provider: 'Azure', cidr: '40.64.0.0/10' },
  { provider: 'Azure', cidr: '52.224.0.0/11' },
  { provider: 'DigitalOcean', cidr: '104.248.0.0/16' },
  { provider: 'DigitalOcean', cidr: '159.65.0.0/16' },
  { provider: 'DigitalOcean', cidr: '167.99.0.0/16' },
  { provider: 'Hetzner', cidr: '65.21.0.0/16' },
  { provider: 'Hetzner', cidr: '95.216.0.0/16' },
  { provider: 'Hetzner', cidr: '135.181.0.0/16' },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
};

const STATIC_ALLOWLIST = new Set(['index.html', 'styles.css', 'detector.js', 'app.js', 'favicon.svg']);

function ipv4ToUint32(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

function ipInCidr(ip, cidr) {
  const [rangeIp, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const ipNum = ipv4ToUint32(ip);
  const rangeNum = ipv4ToUint32(rangeIp);
  if (ipNum === null || rangeNum === null || Number.isNaN(prefix) || prefix < 0 || prefix > 32) {
    return false;
  }
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipNum & mask) === (rangeNum & mask);
}

export function normalizeClientIp(rawIp) {
  if (!rawIp) return '';
  const first = String(rawIp).split(',')[0].trim();
  return first.startsWith('::ffff:') ? first.slice(7) : first;
}

/**
 * Matches an IPv4 address against curated sample cloud provider CIDR ranges.
 */
export function isCloudDatacenterIp(ip) {
  const cleanIp = normalizeClientIp(ip);
  if (!cleanIp) return null;
  for (const entry of CLOUD_IP_RANGES) {
    if (ipInCidr(cleanIp, entry.cidr)) {
      return { provider: entry.provider, cidr: entry.cidr };
    }
  }
  return null;
}

/**
 * Inspects HTTP request headers and remote IP for bot/cloud/WebView signals.
 */
export function inspectRequestHeaders(headers = {}, remoteAddress = '') {
  const getHeader = (name) => {
    const val = headers[name.toLowerCase()];
    return Array.isArray(val) ? val.join(', ') : val ? String(val) : '';
  };

  const xForwardedFor = getHeader('x-forwarded-for');
  const clientIp = normalizeClientIp(xForwardedFor || remoteAddress);
  const xRequestedWith = getHeader('x-requested-with');
  const userAgent = getHeader('user-agent');
  const secChUa = getHeader('sec-ch-ua');
  const secChUaPlatform = getHeader('sec-ch-ua-platform');
  const secChUaMobile = getHeader('sec-ch-ua-mobile');
  const secFetchSite = getHeader('sec-fetch-site');
  const secFetchMode = getHeader('sec-fetch-mode');
  const secFetchDest = getHeader('sec-fetch-dest');
  const acceptLanguage = getHeader('accept-language');

  const cloudProviderMatch = isCloudDatacenterIp(clientIp);
  const headerAnomalies = [];

  if (/HeadlessChrome|Playwright|Puppeteer/i.test(secChUa)) {
    headerAnomalies.push('Headless signature present in Sec-CH-UA');
  }
  if (/HeadlessChrome|Playwright|Puppeteer|Selenium|curl\/|python-requests/i.test(userAgent)) {
    headerAnomalies.push('Automation signature in User-Agent');
  }
  if (
    xRequestedWith &&
    xRequestedWith !== 'XMLHttpRequest' &&
    /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(xRequestedWith)
  ) {
    headerAnomalies.push(`Android WebView package header: ${xRequestedWith}`);
  }
  if (!acceptLanguage) {
    headerAnomalies.push('Missing Accept-Language header');
  }
  if (/Chrome\/1[1-9]\d|Firefox\/1[1-9]\d/i.test(userAgent) && !secFetchSite && !secFetchMode) {
    headerAnomalies.push('Modern browser UA without Sec-Fetch-* metadata headers');
  }
  if (cloudProviderMatch) {
    headerAnomalies.push(`Source IP matches ${cloudProviderMatch.provider} (${cloudProviderMatch.cidr})`);
  }

  return {
    xRequestedWith,
    userAgent,
    secChUa,
    secChUaPlatform,
    secChUaMobile,
    secFetchSite,
    secFetchMode,
    secFetchDest,
    acceptLanguage,
    clientIp,
    cloudProviderMatch,
    headerAnomalies,
  };
}

function setStandardHeaders(res, contentType) {
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Accept-CH',
    'Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform, Sec-CH-UA-Full-Version-List'
  );
  res.setHeader('Vary', 'Sec-CH-UA, User-Agent');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendJson(res, statusCode, payload) {
  setStandardHeaders(res, 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      size += chunk.length;
      if (size > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON payload');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

export function createServer(options = {}) {
  const baseDir = options.baseDir || __dirname;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      if (req.method === 'GET' && pathname === '/api/inspect') {
        const report = inspectRequestHeaders(req.headers, req.socket?.remoteAddress || '');
        sendJson(res, 200, report);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/telemetry') {
        try {
          const body = await readJsonBody(req, 64 * 1024);
          sendJson(res, 200, {
            ok: true,
            receivedAt: new Date().toISOString(),
            verdict: typeof body.verdict === 'string' ? body.verdict : 'unknown',
          });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }

      // Reject suspicious traversal paths early
      if (pathname.includes('..') || pathname.includes('\0') || pathname.includes('\\')) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (!STATIC_ALLOWLIST.has(relPath)) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }

      const fullPath = path.resolve(baseDir, relPath);
      const resolvedBase = path.resolve(baseDir);
      if (!fullPath.startsWith(resolvedBase + path.sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      const data = await fs.readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      setStandardHeaders(res, MIME_TYPES[ext] || 'application/octet-stream');
      res.statusCode = 200;
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(data);
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
      res.statusCode = 400;
      res.end('Bad Request');
    }
  });
}

// Only bind a port when executed directly via `node server.mjs`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`ClientLens server listening on http://${host}:${port}`);
  });
}
