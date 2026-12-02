import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRecent, clearRecent } from '../../src/api/http';

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** Poupança de dados: a mesma pesquisa no espaço de um minuto não volta a ir ao servidor */
describe('apiRecent', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearRecent();
  });

  it('reutiliza a resposta durante um minuto e volta a pedir depois', async () => {
    const fetch = vi.fn(async () => ok({ items: [1] }));
    vi.stubGlobal('fetch', fetch);
    let t = 1_000;
    const now = () => t;
    expect(await apiRecent('/orgs/search?q=porto', undefined, now)).toEqual({ items: [1] });
    t += 30_000;
    expect(await apiRecent('/orgs/search?q=porto', undefined, now)).toEqual({ items: [1] });
    expect(fetch).toHaveBeenCalledTimes(1);
    t += 31_000;
    await apiRecent('/orgs/search?q=porto', undefined, now);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('pesquisas diferentes são pedidas à parte; clearRecent esquece tudo', async () => {
    const fetch = vi.fn(async () => ok({ items: [] }));
    vi.stubGlobal('fetch', fetch);
    await apiRecent('/orgs/search?q=a');
    await apiRecent('/orgs/search?q=b');
    clearRecent();
    await apiRecent('/orgs/search?q=a');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('passa o sinal de cancelamento ao fetch e não guarda pedidos falhados', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      return ok({ items: [] });
    });
    vi.stubGlobal('fetch', fetch);
    const ctl = new AbortController();
    ctl.abort();
    await expect(apiRecent('/orgs/suggest?q=caf', ctl.signal)).rejects.toThrow();
    expect(fetch.mock.calls[0][1]?.signal).toBe(ctl.signal);
    await apiRecent('/orgs/suggest?q=caf');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
