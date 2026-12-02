import { getLang, tr } from '../i18n';

/**
 * Cliente HTTP da API. Ativo quando VITE_API_URL está definido;
 * sem ele a web corre em modo demonstração (dados de exemplo no browser).
 * VITE_API_URL=/ → a API está na mesma origem (produção: a API serve a web).
 */
const RAW_API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const apiMode = !!RAW_API_URL;
export const API_URL = (RAW_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: Record<string, any> | null,
  ) {
    super((body?.message as string) ?? `Erro ${status}`);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    credentials: 'include',
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

const recent = new Map<string, { at: number; data: unknown }>();
const RECENT_MS = 60_000;
const RECENT_MAX = 50;

/**
 * GET guardado em memória durante um minuto (pesquisa e sugestões): apagar uma letra e voltar a escrevê-la,
 * ou voltar atrás para a mesma pesquisa, não gasta dados outra vez. `signal` cancela o pedido se já não for preciso.
 */
export async function apiRecent<T>(path: string, signal?: AbortSignal, now = Date.now): Promise<T> {
  const hit = recent.get(path);
  if (hit && now() - hit.at < RECENT_MS) return hit.data as T;
  const data = await api<T>(path, { signal });
  recent.delete(path);
  recent.set(path, { at: now(), data });
  if (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value as string);
  return data;
}

/** Esquece as respostas guardadas (ex.: depois de criar uma organização, ou entre testes) */
export function clearRecent() {
  recent.clear();
}

/** Mensagem legível para um erro da API */
export function errorText(e: unknown, fallback = tr('Algo correu mal. Tenta outra vez.', 'Something went wrong. Please try again.')): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return tr('Demasiadas tentativas. Espera uns minutos.', 'Too many attempts. Please wait a few minutes.');
    if (e.status === 401) return tr('A sessão terminou. Entra outra vez.', 'Your session has ended. Please sign in again.');
    if (e.status === 503) return tr('Não foi possível enviar o email. Tenta outra vez daqui a pouco.', 'We couldn’t send the email. Please try again shortly.');
    // As mensagens da API estão em português; em inglês usa-se uma mensagem geral
    if (getLang() === 'en') return fallback;
    const m = e.body?.message;
    if (typeof m === 'string') return m;
    if (Array.isArray(m)) return m.join(' ');
  }
  if (e instanceof TypeError) return tr('Sem ligação ao servidor.', 'No connection to the server.');
  return fallback;
}
