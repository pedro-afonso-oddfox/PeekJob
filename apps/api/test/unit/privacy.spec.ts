import { MIN_PRIVACY_SECRET, privacySecret, publicDate, userRef } from '../../src/common/privacy';

/**
 * Decisão: cada pessoa tem um pseudónimo (HMAC do id com um segredo do servidor).
 * Precisamos dele para "as minhas avaliações", mensagens de apoio, exportar/apagar dados (RGPD)
 * e para detetar a mesma pessoa ao fundir organizações duplicadas.
 * Nunca é devolvido pela API e não permite chegar ao email sem o segredo e a tabela de contas.
 */
describe('pseudonimização (userRef)', () => {
  it('é estável para a mesma pessoa', () => {
    expect(userRef('s3gredo', 'u1')).toBe(userRef('s3gredo', 'u1'));
  });

  it('muda com o segredo', () => {
    expect(userRef('s3gredo', 'u1')).not.toBe(userRef('outro', 'u1'));
  });

  it('não contém o identificador original', () => {
    const ref = userRef('s3gredo', 'pessoa@gmail.com');
    expect(ref).not.toContain('pessoa');
    expect(ref).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('datas públicas (publicDate)', () => {
  it('só o dia, nunca a hora: a hora exata ajudava a chefia a adivinhar quem escreveu', () => {
    expect(publicDate(new Date('2026-12-02T14:32:11.123Z'))).toBe('2026-12-02T00:00:00.000Z');
    expect(publicDate('2026-12-02T23:59:59Z')).toBe('2026-12-02T00:00:00.000Z');
    expect(publicDate(null)).toBeNull();
    expect(publicDate('não é data')).toBeNull();
  });
});

describe('segredo dos pseudónimos (privacySecret)', () => {
  it('em desenvolvimento local há um valor por omissão', () => {
    expect(privacySecret({})).toBe('dev-only-secret');
  });
  it('UAT e produção: obrigatório (também sem NODE_ENV=production, só com APP_ENV)', () => {
    expect(() => privacySecret({ NODE_ENV: 'production' })).toThrow(/PRIVACY_SECRET em falta/);
    expect(() => privacySecret({ APP_ENV: 'uat' })).toThrow(/PRIVACY_SECRET em falta/);
  });
  it('UAT e produção: recusa segredos curtos (fáceis de adivinhar)', () => {
    expect(() => privacySecret({ APP_ENV: 'production', PRIVACY_SECRET: 'segredo' })).toThrow(/demasiado curto/);
    expect(privacySecret({ APP_ENV: 'production', PRIVACY_SECRET: 'x'.repeat(MIN_PRIVACY_SECRET) })).toHaveLength(MIN_PRIVACY_SECRET);
  });
});
