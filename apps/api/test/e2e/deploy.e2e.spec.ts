import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { brotliCompressSync, brotliDecompressSync, gzipSync } from 'zlib';
import { tmpdir } from 'os';
import { join } from 'path';
import { createTestApp, insertOrg, resetDb, TestCtx } from '../helpers';

const BIG = `/* app */\n${'export const texto = "Como é trabalhar lá dentro";\n'.repeat(400)}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- o supertest tipa a resposta como Response
const raw = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const parts: Buffer[] = [];
  res.on('data', (c: Buffer) => parts.push(c));
  res.on('end', () => cb(null, Buffer.concat(parts)));
};
const brotliDecompress = (b: Buffer) => brotliDecompressSync(b).toString('utf8');

/** Em produção a API serve também a web (mesma origem: o cookie de sessão funciona no Safari/iPhone). */
describe('Publicação', () => {
  describe('com WEB_DIST', () => {
    let t: TestCtx;
    beforeAll(async () => {
      const dir = mkdtempSync(join(tmpdir(), 'pj-web-'));
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<!doctype html><title>PeekJob</title><div id="root"></div>');
      writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
      // ficheiro grande com as versões comprimidas na build (como faz o vite.config.ts)
      writeFileSync(join(dir, 'assets', 'big-abc123.js'), BIG);
      writeFileSync(join(dir, 'assets', 'big-abc123.js.br'), brotliCompressSync(BIG));
      writeFileSync(join(dir, 'assets', 'big-abc123.js.gz'), gzipSync(BIG));
      process.env.WEB_DIST = dir;
      t = await createTestApp();
    });
    afterAll(async () => {
      delete process.env.WEB_DIST;
      await t.pool.end();
      await t.app.close();
    });
    beforeEach(() => resetDb(t));

    it('serve a web na raiz, sem cache no index', async () => {
      const res = await t.http().get('/').expect(200);
      expect(res.text).toContain('<title>PeekJob</title>');
      expect(res.headers['cache-control']).toMatch(/no-cache/);
    });

    it('serve os ficheiros da build com cache longa', async () => {
      const res = await t.http().get('/assets/app-abc123.js').expect(200);
      expect(res.headers['cache-control']).toMatch(/immutable/);
    });

    it('poupa dados: envia a versão brotli já comprimida a quem a aceita', async () => {
      const res = await t.http().get('/assets/big-abc123.js').set('accept-encoding', 'gzip, deflate, br').buffer(true).parse(raw).expect(200);
      expect(res.headers['content-encoding']).toBe('br');
      expect(res.headers['content-type']).toMatch(/javascript/);
      expect(res.headers['cache-control']).toMatch(/immutable/);
      expect(res.headers.vary).toMatch(/accept-encoding/i);
      expect((res.body as Buffer).length).toBeLessThan(BIG.length / 5);
      expect(brotliDecompress(res.body as Buffer)).toBe(BIG);
    });

    it('poupa dados: gzip para quem não aceita brotli; original para quem não aceita nenhum', async () => {
      const gz = await t.http().get('/assets/big-abc123.js').set('accept-encoding', 'gzip').expect(200);
      expect(gz.headers['content-encoding']).toBe('gzip');
      expect(gz.text).toBe(BIG);
      const plain = await t.http().get('/assets/big-abc123.js').set('accept-encoding', 'identity').expect(200);
      expect(plain.headers['content-encoding']).toBeUndefined();
      expect(plain.text).toBe(BIG);
    });

    it('não serve ficheiros fora da pasta da web, mesmo comprimidos', async () => {
      const res = await t.http().get('/assets/..%2f..%2fetc%2fpasswd.js').set('accept-encoding', 'br');
      expect(res.headers['content-encoding']).toBeUndefined();
      expect(res.status).not.toBe(200);
    });

    it('poupa dados: o index e as respostas JSON grandes vêm comprimidos', async () => {
      for (let i = 0; i < 30; i++) await insertOrg(t.pool, { name: `Organização de teste número ${i}` });
      const res = await t.http().get('/orgs').set('accept-encoding', 'gzip').expect(200);
      expect(res.headers['content-encoding']).toBe('gzip');
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('as rotas da API continuam a responder JSON', async () => {
      {
        const res = await t.http().get('/health');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/json/);
      }
      {
        const res = await t.http().get('/orgs');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/json/);
      }
    });
  });

  describe('sem WEB_DIST', () => {
    let t: TestCtx;
    beforeAll(async () => {
      t = await createTestApp();
    });
    afterAll(async () => {
      await t.pool.end();
      await t.app.close();
    });
    beforeEach(() => resetDb(t));

    it('não serve a web (só API)', async () => {
      expect((await t.http().get('/')).status).toBe(404);
    });

    it('se o envio do email falhar, responde 503 com uma mensagem clara', async () => {
      t.mailer.failNext = true;
      const res = await t.http().post('/auth/magic-link').send({ email: 'a@teste.pt' }).expect(503);
      expect(res.body.message).toMatch(/email/i);
      expect((await t.http().post('/auth/magic-link').send({ email: 'a@teste.pt' })).status).toBe(202);
    });

    it('o mesmo para o código de verificação (503)', async () => {
      const me = await t.login('ana');
      const orgId = await insertOrg(t.pool, { name: 'Oficina Sete' });
      t.mailer.failNext = true;
      const res = await t.http().post('/verifications/email').set(me).send({ orgId, email: 'ana@oficina7.pt' }).expect(503);
      expect(res.body.message).toMatch(/email/i);
    });
  });
});
