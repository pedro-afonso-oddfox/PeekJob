import { loadImage, createCanvas } from '@napi-rs/canvas';
import { dirname } from 'path';
import { createWorker, OEM, type Worker } from 'tesseract.js';

/**
 * Texto de uma fotografia (recibo ou contrato), com OCR no próprio servidor (Tesseract, dados de português
 * instalados com a app: nada sai para outros serviços). A imagem fica só em memória durante o pedido.
 */

/** Tipo pelo conteúdo (assinatura do ficheiro), não pelo nome nem pelo tipo que o browser diz */
export function fileKind(buf: Buffer): 'pdf' | 'jpeg' | 'png' | 'webp' | null {
  if (buf.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/**
 * Dimensões lidas do cabeçalho, sem descodificar a imagem. Um ficheiro pequeno pode declarar
 * 60 000 × 60 000 px ("bomba de descompressão") e esgotar a memória do servidor ao ser aberto.
 */
export function imageSize(buf: Buffer): { width: number; height: number } | null {
  const kind = fileKind(buf);
  try {
    if (kind === 'png') return buf.length >= 24 ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) } : null;
    if (kind === 'webp') {
      const chunk = buf.subarray(12, 16).toString('latin1');
      if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      if (chunk === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      return null;
    }
    if (kind === 'jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) return null;
        const marker = buf[i + 1];
        if (marker === 0xff) {
          i++;
          continue;
        }
        // SOF0..SOF15, exceto DHT (C4), JPG (C8) e DAC (CC)
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
        }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Limites antes de abrir uma fotografia: 50 megapíxeis (uma fotografia de telemóvel tem 12 a 50) */
export const MAX_PIXELS = 50_000_000;
export const MAX_DIMENSION = 16_384;
export function safeToDecode(buf: Buffer): boolean {
  const s = imageSize(buf);
  return !!s && s.width > 0 && s.height > 0 && s.width <= MAX_DIMENSION && s.height <= MAX_DIMENSION && s.width * s.height <= MAX_PIXELS;
}

/** Lado maior depois de reduzir: fotografias de telemóvel (4000 px) são lentas e não leem melhor */
export const MAX_SIDE = 2200;
export const scaleFor = (w: number, h: number) => Math.min(1, MAX_SIDE / Math.max(w, h));

async function normalize(buf: Buffer): Promise<Buffer> {
  if (!safeToDecode(buf)) throw new Error('imagem demasiado grande ou ilegível');
  const img = await loadImage(buf);
  const s = scaleFor(img.width, img.height);
  const c = createCanvas(Math.round(img.width * s), Math.round(img.height * s));
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toBuffer('image/png');
}

const IDLE_MS = 60_000;
let worker: Promise<Worker> | null = null;
let idle: NodeJS.Timeout | undefined;

/** Um só "worker" de OCR, criado no primeiro pedido e desligado ao fim de 1 min sem uso (poupa memória) */
function getWorker() {
  worker ??= createWorker('por', OEM.LSTM_ONLY, {
    langPath: dirname(require.resolve('@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz')),
    cacheMethod: 'none',
    gzip: true,
  });
  return worker;
}
function scheduleIdle() {
  clearTimeout(idle);
  idle = setTimeout(() => void stopOcr(), IDLE_MS);
  idle.unref();
}

export async function stopOcr() {
  clearTimeout(idle);
  const w = worker;
  worker = null;
  if (w) await (await w).terminate().catch(() => undefined);
}

export async function imageText(buf: Buffer): Promise<string> {
  try {
    const img = await normalize(buf);
    const w = await getWorker();
    const { data } = await w.recognize(img, { rotateAuto: true });
    img.fill(0);
    return data.text;
  } catch {
    return '';
  } finally {
    scheduleIdle();
  }
}
