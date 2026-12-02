import { fileKind, imageSize, MAX_DIMENSION, MAX_PIXELS, MAX_SIDE, safeToDecode, scaleFor } from '../../src/verification/image-text';

describe('fotografias de recibos: regras', () => {
  it('o tipo vê-se pelo conteúdo do ficheiro', () => {
    expect(fileKind(Buffer.from('%PDF-1.7 ...'))).toBe('pdf');
    expect(fileKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('jpeg');
    expect(fileKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png');
    expect(fileKind(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]))).toBe('webp');
    expect(fileKind(Buffer.from('GIF89a'))).toBeNull();
    expect(fileKind(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(fileKind(Buffer.alloc(0))).toBeNull();
  });

  it('fotografias grandes são reduzidas (lado maior até 2200 px); as pequenas ficam iguais', () => {
    expect(scaleFor(4000, 3000)).toBeCloseTo(MAX_SIDE / 4000);
    expect(scaleFor(3000, 4000)).toBeCloseTo(MAX_SIDE / 4000);
    expect(scaleFor(1200, 900)).toBe(1);
  });
});

describe('fotografias: proteção contra "bombas de descompressão"', () => {
  const png = (w: number, h: number) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'latin1');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  const jpeg = (w: number, h: number) => {
    // SOI, APP0 (16 bytes), SOF0
    const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14)]);
    const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof]);
  };
  const webpX = (w: number, h: number) => {
    const b = Buffer.alloc(30);
    b.write('RIFF', 0, 'latin1');
    b.write('WEBP', 8, 'latin1');
    b.write('VP8X', 12, 'latin1');
    b.writeUIntLE(w - 1, 24, 3);
    b.writeUIntLE(h - 1, 27, 3);
    return b;
  };

  it('lê as dimensões do cabeçalho (PNG, JPEG, WebP) sem abrir a imagem', () => {
    expect(imageSize(png(4000, 3000))).toEqual({ width: 4000, height: 3000 });
    expect(imageSize(jpeg(3024, 4032))).toEqual({ width: 3024, height: 4032 });
    expect(imageSize(webpX(1200, 900))).toEqual({ width: 1200, height: 900 });
  });

  it('fotografias normais de telemóvel passam; imagens gigantes ou ilegíveis são recusadas', () => {
    expect(safeToDecode(png(4000, 3000))).toBe(true);
    expect(safeToDecode(jpeg(8160, 6120))).toBe(true); // 50 MP
    expect(safeToDecode(png(60000, 60000))).toBe(false);
    expect(safeToDecode(jpeg(MAX_DIMENSION + 1, 10))).toBe(false);
    expect(safeToDecode(png(0, 0))).toBe(false);
    expect(safeToDecode(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe(false);
    expect(MAX_PIXELS).toBe(50_000_000);
  });
});
