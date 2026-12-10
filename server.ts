import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'HEAD']);
const ALLOWED_GITHUB_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
]);
const RETRYABLE_NODE_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ERR_TLS_HANDSHAKE_TIMEOUT',
  'EPROTO',
]);
const TLS_CERT_ERROR_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) {
      return true;
    }
  }
  return false;
}

function isAllowedGitHubUrl(rawUrl: string, isRedirectFollow = false): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return null;
    if (ALLOWED_GITHUB_HOSTS.has(host)) return parsed;
    if (host.endsWith('.githubusercontent.com')) return parsed;
    if (isRedirectFollow && host.endsWith('.blob.core.windows.net')) return parsed;
    return null;
  } catch {
    return null;
  }
}

function isLoopbackRequest(req: Request): boolean {
  const remote = String(req.socket?.remoteAddress || req.ip || '').trim();
  return (
    remote === '127.0.0.1' ||
    remote === '::1' ||
    remote === '::ffff:127.0.0.1'
  );
}

function normalizeWindowsExePathInput(rawPath: string): string {
  let clean = String(rawPath ?? '')
    .replace(/[\u200B-\u200D\uFEFF\0\r\n]/g, '')
    .trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean.replace(/\//g, '\\');
}

interface Win7BrowserCandidate {
  id: 'supermium' | 'r3dfox';
  label: string;
  exePath: string;
}

function getWin7BrowserCandidatePaths(): Win7BrowserCandidate[] {
  const localApp = process.env.LOCALAPPDATA || '';
  const progFiles = process.env.PROGRAMFILES || 'C:\\Program Files';
  const progFilesX86 =
    process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const userProfile = process.env.USERPROFILE || '';

  return [
    {
      id: 'supermium',
      label: 'Supermium',
      exePath: path.join(localApp, 'Supermium', 'Application', 'chrome.exe'),
    },
    {
      id: 'supermium',
      label: 'Supermium',
      exePath: path.join(progFiles, 'Supermium', 'Application', 'chrome.exe'),
    },
    {
      id: 'supermium',
      label: 'Supermium',
      exePath: path.join(progFilesX86, 'Supermium', 'Application', 'chrome.exe'),
    },
    {
      id: 'supermium',
      label: 'Supermium',
      exePath: 'C:\\Supermium\\chrome.exe',
    },
    {
      id: 'r3dfox',
      label: 'r3dfox',
      exePath: path.join(progFiles, 'r3dfox', 'r3dfox.exe'),
    },
    {
      id: 'r3dfox',
      label: 'r3dfox',
      exePath: path.join(progFilesX86, 'r3dfox', 'r3dfox.exe'),
    },
    {
      id: 'r3dfox',
      label: 'r3dfox',
      exePath: path.join(localApp, 'r3dfox', 'r3dfox.exe'),
    },
    {
      id: 'r3dfox',
      label: 'r3dfox',
      exePath: path.join(userProfile, 'Desktop', 'r3dfox', 'r3dfox.exe'),
    },
    {
      id: 'r3dfox',
      label: 'r3dfox',
      exePath: 'C:\\r3dfox\\r3dfox.exe',
    },
  ];
}

function detectLocalWin7Browsers(): Win7BrowserCandidate[] {
  if (process.platform !== 'win32') return [];
  const rawCandidates = getWin7BrowserCandidatePaths();
  const found: Win7BrowserCandidate[] = [];
  const seenIds = new Set<string>();
  for (const candidate of rawCandidates) {
    if (!candidate.exePath || seenIds.has(candidate.id)) continue;
    try {
      if (
        fs.existsSync(candidate.exePath) &&
        fs.statSync(candidate.exePath).isFile()
      ) {
        seenIds.add(candidate.id);
        found.push(candidate);
      }
    } catch {
      // Ignore permission errors probing candidate paths
    }
  }
  return found;
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyNodeNetworkError(err: unknown): {
  errorType: 'tls_or_cert' | 'timeout' | 'dns' | 'network';
  code: string;
  message: string;
} {
  const errObj = err as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : 'Error de red desde el puente Node hacia GitHub API.';

  if (
    TLS_CERT_ERROR_CODES.has(code) ||
    /certificate|tls|ssl|cert|unable_to_verify|self_signed/i.test(rawMsg)
  ) {
    return {
      errorType: 'tls_or_cert',
      code: code || 'TLS_CERT_ERROR',
      message: `Fallo TLS/certificados en puente Node (${code || rawMsg}). Verifica fecha/hora del sistema, certificados raíz de Windows 7 o usa Supermium / r3dfox.`,
    };
  }
  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    /timeout|tiempo de espera agotado/i.test(rawMsg)
  ) {
    return {
      errorType: 'timeout',
      code: code || 'ETIMEDOUT',
      message: `Tiempo de espera agotado conectando con GitHub API desde el puente Node (${code || 'TIMEOUT'}).`,
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      errorType: 'dns',
      code,
      message: `No se pudo resolver el dominio de GitHub (${code}). Verifica tu conexión DNS o proxy.`,
    };
  }
  return {
    errorType: 'network',
    code: code || 'NODE_NETWORK_ERROR',
    message: rawMsg,
  };
}

function executeNodeHttpsRequest(params: {
  url: URL;
  method: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer | null;
  redirectDepth?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
}> {
  const depth = params.redirectDepth ?? 0;
  const timeoutMs = params.timeoutMs ?? 25_000;
  return new Promise((resolve, reject) => {
    if (params.signal?.aborted) {
      reject(Object.assign(new Error('Petición cancelada por el cliente.'), { code: 'ECONNABORTED' }));
      return;
    }

    let settled = false;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (totalTimer) {
        clearTimeout(totalTimer);
        totalTimer = null;
      }
      if (params.signal) {
        params.signal.removeEventListener('abort', onClientAbort);
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = https.request(
      params.url,
      {
        method: params.method,
        headers: params.headers,
        timeout: timeoutMs,
        minVersion: 'TLSv1.2',
      },
      (res) => {
        const status = res.statusCode ?? 500;
        const location = res.headers.location;
        if (
          location &&
          [301, 302, 303, 307, 308].includes(status) &&
          depth < 4
        ) {
          res.resume();
          const redirected = isAllowedGitHubUrl(
            new URL(location, params.url).toString(),
            true
          );
          if (!redirected) {
            fail(
              new Error(
                'Redirección HTTPS fuera de los dominios autorizados de GitHub.'
              )
            );
            return;
          }
          const nextHeaders = { ...params.headers };
          if (redirected.hostname !== params.url.hostname) {
            delete nextHeaders.Authorization;
            delete nextHeaders.authorization;
          }
          cleanup();
          executeNodeHttpsRequest({
            url: redirected,
            method: status === 303 ? 'GET' : params.method,
            headers: nextHeaders,
            bodyBuffer: status === 303 ? null : params.bodyBuffer,
            redirectDepth: depth + 1,
            timeoutMs,
            signal: params.signal,
          })
            .then((val) => {
              if (!settled) {
                settled = true;
                resolve(val);
              }
            })
            .catch((err) => {
              fail(err instanceof Error ? err : new Error('Error en redirección HTTPS.'));
            });
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', (err) => {
          fail(err instanceof Error ? err : new Error('Error leyendo respuesta HTTPS.'));
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          cleanup();
          const outHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === 'string') {
              outHeaders[k.toLowerCase()] = v;
            } else if (Array.isArray(v)) {
              outHeaders[k.toLowerCase()] = v.join(', ');
            }
          }
          resolve({
            status,
            statusText: res.statusMessage || '',
            headers: outHeaders,
            bodyBuffer: Buffer.concat(chunks),
          });
        });
      }
    );

    const onClientAbort = () => {
      const abortErr = Object.assign(new Error('Petición cancelada por el cliente.'), {
        code: 'ECONNABORTED',
      });
      req.destroy(abortErr);
      fail(abortErr);
    };

    if (params.signal) {
      params.signal.addEventListener('abort', onClientAbort, { once: true });
    }

    totalTimer = setTimeout(() => {
      const timeoutErr = Object.assign(
        new Error(
          `Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s) conectando con GitHub API.`
        ),
        { code: 'ETIMEDOUT' }
      );
      req.destroy(timeoutErr);
      fail(timeoutErr);
    }, timeoutMs);

    req.setTimeout(timeoutMs, () => {
      const timeoutErr = Object.assign(
        new Error(
          `Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s) conectando con GitHub API.`
        ),
        { code: 'ETIMEDOUT' }
      );
      req.destroy(timeoutErr);
    });
    req.on('error', (err) => {
      fail(err instanceof Error ? err : new Error('Error de red HTTPS.'));
    });

    if (params.bodyBuffer && params.bodyBuffer.length > 0) {
      req.write(params.bodyBuffer);
    }
    req.end();
  });
}

async function executeNodeHttpsWithRetry(params: {
  url: URL;
  method: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
}> {
  const retryDelaysMs = [350, 800];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    if (params.signal?.aborted) {
      throw Object.assign(new Error('Petición cancelada por el cliente.'), {
        code: 'ECONNABORTED',
      });
    }
    try {
      const result = await executeNodeHttpsRequest(params);
      const isIdempotent = params.method === 'GET' || params.method === 'HEAD';
      if (
        isIdempotent &&
        [502, 503, 504].includes(result.status) &&
        attempt < retryDelaysMs.length
      ) {
        await delayMs(retryDelaysMs[attempt]);
        continue;
      }
      return result;
    } catch (err) {
      lastError = err;
      const errCode =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (errCode === 'ECONNABORTED') {
        break;
      }
      const errMsg = err instanceof Error ? err.message : '';
      const isRetryable =
        RETRYABLE_NODE_ERROR_CODES.has(errCode) ||
        /timeout|econnreset|socket hang up|temporarily|etimedout/i.test(errMsg);

      if (!isRetryable || attempt >= retryDelaysMs.length) {
        break;
      }
      await delayMs(retryDelaysMs[attempt]);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Error de red desde el puente Node hacia GitHub API.');
}

async function startServer(): Promise<void> {
  const app = express();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'autobuilder-studio-node-bridge',
      proxyAvailable: true,
      win7BridgeAvailable: process.platform === 'win32',
      platform: process.platform,
      nodeVersion: process.version,
    });
  });

  app.post(
    '/api/github-proxy',
    express.json({ limit: '110mb' }),
    async (req: Request, res: Response) => {
      const proxyAbort = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) {
          proxyAbort.abort();
        }
      };
      res.on('close', onClose);

      try {
        const body = req.body as {
          url?: unknown;
          method?: unknown;
          headers?: unknown;
          bodyBase64?: unknown;
          timeoutMs?: unknown;
        };

        const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
        const parsedUrl = isAllowedGitHubUrl(rawUrl, false);
        if (!parsedUrl) {
          res.status(400).json({
            error: 'Solo se permiten peticiones HTTPS hacia api.github.com.',
            errorType: 'bad_request',
          });
          return;
        }

        const method =
          typeof body?.method === 'string'
            ? body.method.trim().toUpperCase()
            : 'GET';
        if (!ALLOWED_METHODS.has(method)) {
          res.status(400).json({
            error: 'Método HTTP no permitido.',
            errorType: 'bad_request',
          });
          return;
        }

        const outgoingHeaders: Record<string, string> = {
          'User-Agent': 'AutoBuilder-Studio-Node-Bridge/1.0',
          Accept: 'application/vnd.github+json',
        };
        if (body?.headers && typeof body.headers === 'object') {
          const allowedHeaderKeys = new Set([
            'authorization',
            'accept',
            'content-type',
            'x-github-api-version',
          ]);
          for (const [key, val] of Object.entries(
            body.headers as Record<string, unknown>
          )) {
            if (typeof val === 'string' && allowedHeaderKeys.has(key.toLowerCase())) {
              const sanitizedValue = val.replace(/[\r\n\0]+/g, '').trim();
              if (sanitizedValue) {
                outgoingHeaders[key] = sanitizedValue;
              }
            }
          }
        }

        const bodyBuffer =
          typeof body?.bodyBase64 === 'string' && body.bodyBase64.length > 0
            ? Buffer.from(body.bodyBase64, 'base64')
            : null;

        if (bodyBuffer) {
          outgoingHeaders['Content-Length'] = String(bodyBuffer.length);
        }

        const requestedTimeout =
          typeof body?.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)
            ? Math.max(5_000, Math.min(60_000, Math.round(body.timeoutMs)))
            : bodyBuffer && bodyBuffer.length > 512 * 1024
            ? 45_000
            : 18_000;

        const upstream = await executeNodeHttpsWithRetry({
          url: parsedUrl,
          method,
          headers: outgoingHeaders,
          bodyBuffer,
          timeoutMs: requestedTimeout,
          signal: proxyAbort.signal,
        });

        if (res.writableEnded || proxyAbort.signal.aborted) {
          return;
        }

        res.json({
          ok: upstream.status >= 200 && upstream.status < 300,
          status: upstream.status,
          statusText: upstream.statusText,
          headers: upstream.headers,
          bodyBase64: upstream.bodyBuffer.toString('base64'),
        });
      } catch (err) {
        if (res.writableEnded || proxyAbort.signal.aborted) {
          return;
        }
        const classified = classifyNodeNetworkError(err);
        res.status(502).json({
          error: classified.message,
          errorType: classified.errorType,
          code: 'NODE_GITHUB_PROXY_ERROR',
          causeCode: classified.code,
        });
      } finally {
        res.off('close', onClose);
      }
    }
  );

  app.get('/api/win7/detect-browsers', (req: Request, res: Response) => {
    if (!isLoopbackRequest(req) || process.platform !== 'win32') {
      res.json({ available: false, platform: process.platform, browsers: [] });
      return;
    }
    const browsers = detectLocalWin7Browsers();
    res.json({
      available: true,
      platform: process.platform,
      browsers,
      fallbackGuide:
        browsers.length === 0
          ? 'No se encontró Supermium ni r3dfox en las rutas estándar de Windows. Indica la ruta de tu navegador (.exe) o descarga el lanzador .bat.'
          : undefined,
    });
  });

  app.post(
    '/api/win7/open-browser',
    express.json({ limit: '64kb' }),
    (req: Request, res: Response) => {
      if (!isLoopbackRequest(req) || process.platform !== 'win32') {
        res.status(403).json({
          launched: false,
          error:
            'El lanzamiento directo de navegador local solo está disponible en ejecución local sobre Windows.',
        });
        return;
      }

      const body = req.body as {
        browserId?: unknown;
        customPath?: unknown;
        targetUrl?: unknown;
      };
      const rawUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : '';
      let safeUrl: URL;
      try {
        safeUrl = new URL(rawUrl);
        if (safeUrl.protocol !== 'http:' && safeUrl.protocol !== 'https:') {
          throw new Error('Protocolo inválido');
        }
      } catch {
        res.status(400).json({ launched: false, error: 'URL de destino inválida.' });
        return;
      }

      const customPath =
        typeof body?.customPath === 'string'
          ? normalizeWindowsExePathInput(body.customPath)
          : '';
      const browserId =
        body?.browserId === 'r3dfox' ? 'r3dfox' : 'supermium';

      let chosenExe = '';
      if (customPath) {
        const normalized = path.resolve(customPath);
        if (
          /\.exe$/i.test(normalized) &&
          fs.existsSync(normalized) &&
          fs.statSync(normalized).isFile()
        ) {
          chosenExe = normalized;
        }
      } else {
        const detected = detectLocalWin7Browsers();
        const matched = detected.find((item) => item.id === browserId) ?? detected[0];
        if (matched) {
          chosenExe = matched.exePath;
        }
      }

      if (!chosenExe) {
        const searchedPaths = getWin7BrowserCandidatePaths().map((c) => c.exePath);
        res.status(404).json({
          launched: false,
          searchedPaths,
          error: customPath
            ? `No se encontró un ejecutable válido en "${customPath}". Asegúrate de apuntar a un .exe existente (ej. C:\\Program Files\\Supermium\\Application\\chrome.exe).`
            : 'No se encontró Supermium ni r3dfox en las rutas estándar de Windows. Indica manualmente la ruta de tu navegador (.exe), instala Supermium/r3dfox o descarga el lanzador .bat.',
        });
        return;
      }

      const child = spawn(chosenExe, [safeUrl.toString()], {
        detached: true,
        stdio: 'ignore',
        shell: false,
        windowsHide: false,
      });
      child.unref();

      res.json({
        launched: true,
        exePath: chosenExe,
      });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[AutoBuilder Studio] Servidor activo en http://localhost:${PORT}`);
  });
}

void startServer();
