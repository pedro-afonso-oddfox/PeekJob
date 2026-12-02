import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LogoAnimated } from '../../src/components/Brand';

/** Poupança de bateria: o logo animado para quando sai do ecrã ou a app vai para segundo plano */
describe('LogoAnimated', () => {
  let observed: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
  const disconnect = vi.fn();
  afterEach(() => {
    vi.unstubAllGlobals();
    observed = null;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });
  const withObserver = () =>
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          observed = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );

  it('pausa fora do ecrã e retoma quando volta a estar à vista', () => {
    withObserver();
    const { container, unmount } = render(<LogoAnimated label="A carregar" />);
    const box = container.firstElementChild!;
    expect(box.hasAttribute('data-paused')).toBe(false);
    act(() => observed!([{ isIntersecting: false }]));
    expect(box.hasAttribute('data-paused')).toBe(true);
    act(() => observed!([{ isIntersecting: true }]));
    expect(box.hasAttribute('data-paused')).toBe(false);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it('pausa com a app em segundo plano (mesmo sem IntersectionObserver)', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = render(<LogoAnimated label="A carregar" />);
    const box = container.firstElementChild!;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(box.hasAttribute('data-paused')).toBe(true);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(box.hasAttribute('data-paused')).toBe(false);
  });
});
