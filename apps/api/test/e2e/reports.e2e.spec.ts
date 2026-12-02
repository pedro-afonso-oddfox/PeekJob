import { createTestApp, goodReview, insertOrg, resetDb, TestCtx } from '../helpers';

/**
 * Denúncias (Regulamento dos Serviços Digitais: mecanismo de notificação e ação).
 * Qualquer pessoa pode denunciar uma avaliação, com ou sem conta. A moderação decide e explica.
 */
describe('Denúncias e moderação', () => {
  let t: TestCtx;
  let orgId: string;
  let reviewId: string;
  let mod: { Cookie: string };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.pool.end();
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDb(t);
    orgId = await insertOrg(t.pool, { name: 'Padaria Ribeira' });
    const res = await t.http().post(`/orgs/${orgId}/reviews`).set(await t.login('autora')).send(goodReview).expect(201);
    reviewId = res.body.review.id;
    mod = await t.login('mod', 'moderator');
  });

  const report = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
    t.http().post(`/reviews/${reviewId}/reports`).set(headers).send(body);
  const decide = (body: Record<string, unknown>) => t.http().post(`/moderation/reviews/${reviewId}/decision`).set(mod).send(body);

  describe('denunciar', () => {
    it('qualquer pessoa pode denunciar, sem conta (201 com referência)', async () => {
      const res = await report({ reason: 'nome', details: 'Diz o nome da gerente.' }).expect(201);
      expect(res.body.reference).toMatch(/^[A-Z0-9]{8}$/);
      const { rows } = await t.pool.query('SELECT reason, details, status, reporter_ref FROM reports');
      expect(rows).toEqual([{ reason: 'nome', details: 'Diz o nome da gerente.', status: 'open', reporter_ref: null }]);
    });

    it('valida o motivo e o tamanho do texto (400)', async () => {
      expect((await report({ reason: 'porque-sim' })).status).toBe(400);
      expect((await report({ reason: 'outro', details: 'x'.repeat(1001) })).status).toBe(400);
      expect((await report({ reason: 'outro', contactEmail: 'não-é-email' })).status).toBe(400);
    });

    it('avaliação inexistente ou removida: 404', async () => {
      expect((await t.http().post('/reviews/00000000-0000-0000-0000-000000000000/reports').send({ reason: 'ofensa' })).status).toBe(404);
      await t.pool.query(`UPDATE reviews SET status = 'removed' WHERE id = $1`, [reviewId]);
      expect((await report({ reason: 'ofensa' })).status).toBe(404);
    });

    it('com conta, uma denúncia em aberto por pessoa e avaliação (409)', async () => {
      const me = await t.login('leitor');
      expect((await report({ reason: 'falso' }, me)).status).toBe(201);
      expect((await report({ reason: 'ofensa' }, me)).status).toBe(409);
    });

    it('limita abusos: no máximo 10 denúncias por dia a partir do mesmo sítio (429)', async () => {
      for (let i = 0; i < 10; i++) expect((await report({ reason: 'outro' })).status).toBe(201);
      expect((await report({ reason: 'outro' })).status).toBe(429);
      const { rows } = await t.pool.query('SELECT reporter_ip_hash FROM reports LIMIT 1');
      expect(rows[0].reporter_ip_hash).toMatch(/^[a-f0-9]{64}$/); // nunca o IP em claro
    });

    it('denunciar não esconde a avaliação sozinho: só a moderação decide', async () => {
      expect((await report({ reason: 'ofensa' })).status).toBe(201);
      const list = await t.http().get(`/orgs/${orgId}/reviews`).expect(200);
      expect(list.body.items).toHaveLength(1);
    });
  });

  describe('notificação de conteúdo ilegal (RSD, art. 16.º)', () => {
    const notice = {
      reason: 'ilegal',
      legalGround: 'difamacao',
      details: 'Acusa o gerente de roubar dinheiro aos clientes, o que é falso e constitui difamação.',
      contactName: 'Rita Sousa',
      contactEmail: 'rita@exemplo.pt',
      goodFaith: true,
    };

    it('aceita uma notificação completa e guarda o fundamento, o endereço exato e a boa-fé', async () => {
      const res = await report(notice).expect(201);
      const { rows } = await t.pool.query('SELECT reason, legal_ground, content_url, good_faith, contact_name, contact_email FROM reports');
      expect(rows).toEqual([
        {
          reason: 'ilegal',
          legal_ground: 'difamacao',
          content_url: `http://localhost:5173/org/${orgId}/denunciar/${reviewId}`,
          good_faith: true,
          contact_name: 'Rita Sousa',
          contact_email: 'rita@exemplo.pt',
        },
      ]);
      expect(res.body.reference).toMatch(/^[A-Z0-9]{8}$/);
    });

    it.each([
      ['sem fundamento', { legalGround: undefined }, 'legalGround'],
      ['com uma explicação genérica ("não gosto")', { details: 'Não gosto desta avaliação.' }, 'explanation'],
      ['sem nome', { contactName: undefined }, 'contactName'],
      ['sem email', { contactEmail: undefined }, 'contactEmail'],
      ['sem declaração de boa-fé', { goodFaith: false }, 'goodFaith'],
    ])('recusa uma notificação incompleta: %s (400)', async (_label, change, field) => {
      const res = await report({ ...notice, ...change });
      expect(res.status).toBe(400);
      expect(res.body.fields).toContain(field);
      expect(await t.pool.query('SELECT 1 FROM reports')).toMatchObject({ rowCount: 0 });
    });

    it('abuso sexual de crianças pode ser notificado sem identificação', async () => {
      await report({ ...notice, legalGround: 'abuso_criancas', contactName: undefined, contactEmail: undefined }).expect(201);
    });

    it('com conta também identifica quem notifica (nome e email ficam na notificação)', async () => {
      await report(notice, await t.login('leitor')).expect(201);
      const { rows } = await t.pool.query('SELECT contact_email, reporter_ref FROM reports');
      expect(rows[0].contact_email).toBe('rita@exemplo.pt');
      expect(rows[0].reporter_ref).toBeTruthy();
    });

    it('confirma a receção por email, com a referência, o conteúdo e o que foi notificado (n.º 4)', async () => {
      const res = await report(notice).expect(201);
      const mail = t.mailer.outbox.at(-1)!;
      expect(mail.to).toBe('rita@exemplo.pt');
      expect(mail.subject).toMatch(/recebemos/i);
      expect(mail.text).toContain(res.body.reference);
      expect(mail.text).toContain('Padaria Ribeira');
      expect(mail.text).toContain(`/org/${orgId}/denunciar/${reviewId}`);
      expect(mail.text).toContain('Difamação');
    });

    it('o email de receção não leva ligações nem texto arbitrário no nome (não serve para phishing com o nosso remetente)', async () => {
      await report({ ...notice, contactName: 'Rita\nGanhaste um prémio: https://evil.example/x', details: notice.details + ' Mais em https://evil.example/premio e www.evil.example' }).expect(201);
      const mail = t.mailer.outbox.at(-1)!;
      expect(mail.text).not.toMatch(/evil\.example/);
      expect(mail.text).toContain('[ligação removida]');
      expect(mail.text.split('\n')[0]).toBe('Olá Rita Ganhaste um prémio,');
    });

    it(`no máximo ${3} confirmações de receção por dia para o mesmo endereço (as denúncias ficam todas registadas)`, async () => {
      for (let i = 0; i < 5; i++) await report({ ...notice, reason: 'privado', legalGround: undefined }, await t.login(`leitor${i}`)).expect(201);
      expect(t.mailer.outbox.filter((m) => m.to === 'rita@exemplo.pt')).toHaveLength(3);
      expect((await t.pool.query('SELECT count(*)::int AS n FROM reports')).rows[0].n).toBe(5);
    });

    it('a decisão diz que foi tomada por uma pessoa e as vias de recurso (n.os 5 e 6)', async () => {
      const res = await report(notice).expect(201);
      expect((await decide({ action: 'keep', note: 'É uma opinião sobre o trabalho, não uma acusação de crime.' })).status).toBe(200);
      const mail = t.mailer.outbox.at(-1)!;
      expect(mail.to).toBe('rita@exemplo.pt');
      expect(mail.text).toContain('mantém-se');
      expect(mail.text).toMatch(/sem meios automatizados/);
      expect(mail.text).toMatch(/6 meses/);
      expect(mail.text).toMatch(/resolução extrajudicial/);
      expect(mail.text).toMatch(/tribunais/);
      expect(mail.text).toContain(res.body.reference);
    });

    it('a moderação vê a notificação completa, marcada como ilegal', async () => {
      await report(notice).expect(201);
      const res = await t.http().get('/moderation/reports').set(mod).expect(200);
      expect(res.body.items[0].reports[0]).toMatchObject({
        reason: 'ilegal',
        legalGround: 'difamacao',
        contentUrl: `http://localhost:5173/org/${orgId}/denunciar/${reviewId}`,
        goodFaith: true,
        contactName: 'Rita Sousa',
        contactEmail: 'rita@exemplo.pt',
      });
    });
  });

  it('quem deixa email numa denúncia comum também recebe a confirmação de receção', async () => {
    await report({ reason: 'nome', contactName: 'Rui', contactEmail: 'rui@exemplo.pt' }).expect(201);
    expect(t.mailer.outbox.at(-1)).toMatchObject({ to: 'rui@exemplo.pt' });
  });

  describe('fila de moderação', () => {
    it('só moderadores (401 sem sessão, 403 sem papel)', async () => {
      expect((await t.http().get('/moderation/reports')).status).toBe(401);
      expect((await t.http().get('/moderation/reports').set(await t.login('curioso'))).status).toBe(403);
    });

    it('agrupa as denúncias em aberto por avaliação, com o texto e a organização', async () => {
      expect((await report({ reason: 'nome', details: 'Nome da gerente' })).status).toBe(201);
      expect((await report({ reason: 'ofensa' }, await t.login('leitor'))).status).toBe(201);
      const res = await t.http().get('/moderation/reports').set(mod).expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        kind: 'review',
        contentId: reviewId,
        orgName: 'Padaria Ribeira',
        text: goodReview.text,
        count: 2,
      });
      expect(res.body.items[0].reports.map((r: { reason: string }) => r.reason).sort()).toEqual(['nome', 'ofensa']);
      expect(JSON.stringify(res.body)).not.toMatch(/reporter_ref|reporterRef|ip_hash|author_ref/);
    });
  });

  describe('decisão', () => {
    it('remover: a avaliação sai do site, a autora recebe a explicação e quem denunciou com conta recebe a decisão', async () => {
      expect((await report({ reason: 'nome' }, await t.login('leitor'))).status).toBe(201);
      expect((await report({ reason: 'nome' })).status).toBe(201);
      expect((await decide({ action: 'remove', note: 'Identifica uma pessoa pelo nome.' })).status).toBe(200);

      const list = await t.http().get(`/orgs/${orgId}/reviews`).expect(200);
      expect(list.body.items).toHaveLength(0);
      const { rows } = await t.pool.query(`SELECT status FROM reports`);
      expect(rows.every((r) => r.status === 'upheld')).toBe(true);

      const author = await t.http().get('/me/messages').set(await t.login('autora')).expect(200);
      const notice = author.body.items.find((m: { type: string }) => m.type === 'moderation');
      expect(notice).toMatchObject({ type: 'moderation', orgName: 'Padaria Ribeira', details: { decision: 'removed', note: 'Identifica uma pessoa pelo nome.' } });

      const reader = await t.http().get('/me/messages').set(await t.login('leitor')).expect(200);
      expect(reader.body.items[0]).toMatchObject({ type: 'moderation', details: { decision: 'upheld' } });
    });

    it('manter: a avaliação fica e as denúncias são fechadas como rejeitadas', async () => {
      expect((await report({ reason: 'falso' })).status).toBe(201);
      expect((await decide({ action: 'keep', note: 'Não viola as regras: é uma crítica ao trabalho.' })).status).toBe(200);
      const list = await t.http().get(`/orgs/${orgId}/reviews`).expect(200);
      expect(list.body.items).toHaveLength(1);
      const { rows } = await t.pool.query(`SELECT status FROM reports`);
      expect(rows).toEqual([{ status: 'rejected' }]);
    });

    it('quem deixou email sem conta recebe a decisão por email, e o contacto é apagado a seguir', async () => {
      expect((await report({ reason: 'privado', contactName: 'Rita', contactEmail: 'rita@exemplo.pt' })).status).toBe(201);
      expect((await decide({ action: 'remove', note: 'Contém dados privados.' })).status).toBe(200);
      const mail = t.mailer.outbox.at(-1)!;
      expect(mail.to).toBe('rita@exemplo.pt');
      expect(mail.subject).toMatch(/denúncia/i);
      expect(mail.text).toContain('Contém dados privados.');
      const { rows } = await t.pool.query('SELECT contact_name, contact_email FROM reports');
      expect(rows).toEqual([{ contact_name: null, contact_email: null }]);
    });

    it('exige uma justificação (400) e só moderadores (403)', async () => {
      expect((await report({ reason: 'ofensa' })).status).toBe(201);
      expect((await decide({ action: 'remove', note: '' })).status).toBe(400);
      expect((await t.http().post(`/moderation/reviews/${reviewId}/decision`).set(await t.login('leitor')).send({ action: 'remove', note: 'Porque sim e mais nada.' })).status).toBe(403);
    });
  });
});
