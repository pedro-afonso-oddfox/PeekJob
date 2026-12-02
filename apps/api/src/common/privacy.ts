import { createHmac } from 'crypto';

/** Pseudónimo estável de uma pessoa (HMAC-SHA256). Nunca sai da API. */
export const userRef = (secret: string, userId: string) => createHmac('sha256', secret).update(`user:${userId}`).digest('hex');

/**
 * Pseudónimo de quem gere a página de uma organização: outro espaço do HMAC, para que as tabelas
 * das organizações (pedidos, respostas) não se cruzem com as avaliações da mesma pessoa.
 */
export const memberRef = (secret: string, userId: string) => createHmac('sha256', secret).update(`member:${userId}`).digest('hex');

/** Tamanho mínimo do segredo fora do desenvolvimento (o Render gera 256 bits com generateValue) */
export const MIN_PRIVACY_SECRET = 32;

/**
 * Segredo dos pseudónimos (HMAC). Fora do desenvolvimento local é obrigatório e forte:
 * com um segredo fraco ou conhecido, quem tivesse uma cópia da base de dados podia
 * ligar avaliações a emails (o HMAC do email deixava de proteger).
 */
export function privacySecret(env: Record<string, string | undefined> = process.env): string {
  const s = env.PRIVACY_SECRET;
  const deployed = env.NODE_ENV === 'production' || !!env.APP_ENV?.trim();
  if (!s) {
    if (deployed) throw new Error('PRIVACY_SECRET em falta');
    return 'dev-only-secret';
  }
  if (deployed && env.NODE_ENV !== 'test' && s.length < MIN_PRIVACY_SECRET) {
    throw new Error(`PRIVACY_SECRET demasiado curto: usa pelo menos ${MIN_PRIVACY_SECRET} caracteres aleatórios`);
  }
  return s;
}

/**
 * Data pública de uma avaliação ou entrevista: só o dia (00:00 UTC), nunca a hora.
 * Numa equipa pequena, "publicada às 14:32 de terça" chega para a chefia adivinhar quem escreveu
 * (quem estava de folga, quem saiu mais cedo). A ordem das avaliações mantém-se.
 */
export function publicDate(v: unknown): string | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) return null;
  return `${d.toISOString().slice(0, 10)}T00:00:00.000Z`;
}
