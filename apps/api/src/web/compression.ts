import compression from 'compression';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'fs';
import { extname, join, normalize, sep } from 'path';

/**
 * Poupança de dados móveis: respostas comprimidas (JSON, HTML, JS, CSS) chegam ao telemóvel com 3 a 5 vezes
 * menos bytes. Pequenas (< 1 KB) seguem como estão: comprimir não compensa.
 * As rotas de autenticação nunca são comprimidas (defesa contra ataques do tipo BREACH, que medem o tamanho).
 */
export function compressResponses() {
  return compression({
    threshold: 1024,
    filter: (req: Request, res: Response) => !req.path.startsWith('/auth') && compression.filter(req, res),
  });
}

const TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/** Melhor codificação pré-comprimida que o browser aceita (brotli > gzip), ou nenhuma */
export function pickEncoding(acceptEncoding: string | undefined): { enc: 'br' | 'gzip'; ext: '.br' | '.gz' } | null {
  const accepted = (acceptEncoding ?? '')
    .split(',')
    .map((p) => p.trim().split(';'))
    .filter(([, q]) => !q || !/^\s*q\s*=\s*0(\.0*)?\s*$/.test(q))
    .map(([name]) => name.trim().toLowerCase());
  if (accepted.includes('br')) return { enc: 'br', ext: '.br' };
  if (accepted.includes('gzip')) return { enc: 'gzip', ext: '.gz' };
  return null;
}

/**
 * Ficheiros da web já comprimidos na build (`.br`/`.gz` ao lado do original, ver vite.config.ts): o servidor
 * não gasta CPU a comprimir de cada vez e usa a compressão máxima. Só para ficheiros que existem dentro de `dir`.
 */
export function servePrecompressed(dir: string) {
  const root = normalize(dir + sep);
  const seen = new Map<string, boolean>();
  const exists = (p: string) => {
    let v = seen.get(p);
    if (v === undefined) seen.set(p, (v = existsSync(p)));
    return v;
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const type = TYPES[extname(req.path)];
    if (!type) return next();
    const enc = pickEncoding(req.headers['accept-encoding']);
    res.vary('Accept-Encoding');
    if (!enc) return next();
    let file: string;
    try {
      file = normalize(join(dir, decodeURIComponent(req.path)));
    } catch {
      return next();
    }
    if (!file.startsWith(root) || !exists(file + enc.ext)) return next();
    res.setHeader('content-type', type);
    res.setHeader('content-encoding', enc.enc);
    req.url = req.url.replace(/^[^?]*/, (p) => p + enc.ext);
    next();
  };
}
