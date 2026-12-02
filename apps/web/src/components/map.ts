import { useCallback, useState } from 'react';
import type { OrgLocation } from '../data/orgs';

/** Regras do mapa (puras, testadas sem o Leaflet) */

/** Um local entra no mapa real se tiver coordenadas (os adicionados à mão ainda não têm: 0,0) */
export const hasCoords = (l: OrgLocation) => Number.isFinite(l.lat) && Number.isFinite(l.lng) && !(l.lat === 0 && l.lng === 0);
export const mapPoints = (locations: OrgLocation[]) => locations.filter(hasCoords);

export interface Tiles {
  url: string;
  attribution: string;
}
const DEFAULT_TILES: Tiles = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap' };

/** Mosaicos: os que o servidor configura (/pj-config.js), ou o OpenStreetMap (demonstração) */
export const tilesConfig = (cfg: { tiles?: Tiles } | undefined = typeof window === 'undefined' ? undefined : window.__PJ__): Tiles => cfg?.tiles ?? DEFAULT_TILES;

/**
 * Poupança de dados: só se descarregam os mosaicos à vista e uma fila à volta (o Leaflet guarda duas),
 * e só quando o mapa para de mexer (não a meio de um arrastar ou de um zoom).
 */
export const TILE_SAVING = { keepBuffer: 1, updateWhenIdle: true, updateWhenZooming: false } as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A atribuição é obrigatória (licença dos dados); a menção ao OpenStreetMap leva à página de direitos */
export const attributionHtml = (text: string) =>
  esc(text).replace('OpenStreetMap', '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>');

const KEY = 'pj-map';

/**
 * O mapa real carrega imagens de outro site (o IP da pessoa chega a esse fornecedor): só depois de a pessoa
 * pedir. A escolha fica neste browser; sem armazenamento (privado, bloqueado) pede-se de cada vez.
 */
export function useMapOptIn(): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  const accept = useCallback(() => {
    setOn(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* sem armazenamento: vale só para esta visita */
    }
  }, []);
  return [on, accept];
}
