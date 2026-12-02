import { pickEncoding } from '../../src/web/compression';

/** Escolha da versão pré-comprimida dos ficheiros da web (poupança de dados) */
describe('pickEncoding', () => {
  it('prefere brotli quando o browser aceita', () => {
    expect(pickEncoding('gzip, deflate, br, zstd')).toEqual({ enc: 'br', ext: '.br' });
  });
  it('usa gzip quando não há brotli', () => {
    expect(pickEncoding('gzip, deflate')).toEqual({ enc: 'gzip', ext: '.gz' });
  });
  it('respeita q=0 (codificação recusada)', () => {
    expect(pickEncoding('br;q=0, gzip;q=0.8')).toEqual({ enc: 'gzip', ext: '.gz' });
    expect(pickEncoding('br;q=0.0, gzip; q=0')).toBeNull();
  });
  it('sem cabeçalho ou só identity: ficheiro original', () => {
    expect(pickEncoding(undefined)).toBeNull();
    expect(pickEncoding('identity')).toBeNull();
  });
});
