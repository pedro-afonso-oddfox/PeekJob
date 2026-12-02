import { useEffect, useId, useRef, type CSSProperties, type RefObject } from 'react';
import './logoAnimated.css';
import { LOGO_ANIMATED_SVG } from './logoAnimatedSvg';
import { tr } from '../i18n';
import styles from './Brand.module.css';

const base = import.meta.env.BASE_URL;

export function Logo({ height = 44, dark = false }: { height?: number; dark?: boolean }) {
  return <img src={`${base}${dark ? 'logo-dark.svg' : 'logo-light.svg'}`} alt="PeekJob" height={height} className={styles.logo} />;
}

/**
 * Poupança de bateria: a animação (em ciclo infinito) para enquanto não está à vista: fora do ecrã
 * (a pessoa fez scroll) ou com a app em segundo plano. Volta exatamente onde estava.
 */
export function usePauseWhenHidden(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inView = true;
    const apply = () => el.toggleAttribute('data-paused', !inView || document.hidden);
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting;
      apply();
    });
    io?.observe(el);
    document.addEventListener('visibilitychange', apply);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', apply);
    };
  }, [ref]);
}

/** Logo animado (olhos, caminho e lupa). Para loadings: mínimo 160px de largura. */
export function LogoAnimated({ width = 250, dark = false, label = tr('A carregar', 'Loading') }: { width?: number; dark?: boolean; label?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const box = useRef<HTMLDivElement>(null);
  usePauseWhenHidden(box);
  const html = LOGO_ANIMATED_SVG.split('{uid}').join(uid).replace('aria-label="PeekJob"', `aria-label="${label}"`);
  return <div ref={box} className={styles.animated} data-dark={dark || undefined} style={{ '--w': `${width}px` } as CSSProperties} dangerouslySetInnerHTML={{ __html: html }} />;
}
