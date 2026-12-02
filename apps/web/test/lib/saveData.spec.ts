import { describe, expect, it } from 'vitest';
import { wantsLessData } from '../../src/lib/saveData';

describe('wantsLessData (poupança de dados)', () => {
  it('liga com a poupança de dados do telemóvel/browser', () => {
    expect(wantsLessData({ connection: { saveData: true, effectiveType: '4g' } })).toBe(true);
  });
  it('liga em redes 2G', () => {
    expect(wantsLessData({ connection: { effectiveType: '2g' } })).toBe(true);
    expect(wantsLessData({ connection: { effectiveType: 'slow-2g' } })).toBe(true);
  });
  it('desliga em redes normais ou quando o browser não informa', () => {
    expect(wantsLessData({ connection: { saveData: false, effectiveType: '4g' } })).toBe(false);
    expect(wantsLessData({ connection: { effectiveType: '3g' } })).toBe(false);
    expect(wantsLessData({})).toBe(false);
    expect(wantsLessData(undefined)).toBe(false);
  });
});
