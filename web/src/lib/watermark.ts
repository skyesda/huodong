// 水印 / PNG 元数据 / 光栅化 / 自检 —— 纯浏览器实现
import { WATERMARK_META, WATERMARK_TEXT } from './constants';

export function svgToDataUrl(svg: string): string {
  const clean = svg.replace(/^\uFEFF/, '');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
}

export function dataUrlMime(dataUrl: string): string {
  const m = /^data:([^;,]+)/.exec(dataUrl);
  return m ? m[1] : 'application/octet-stream';
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return new Uint8Array();
  const head = dataUrl.slice(0, idx);
  const body = dataUrl.slice(idx + 1);
  if (/;base64/i.test(head)) {
    const bin = atob(body);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const str = decodeURIComponent(body);
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)));
  }
  return btoa(bin);
}

export function bytesToDataUrl(bytes: Uint8Array | ArrayBuffer, mime: string): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return `data:${mime};base64,${bytesToBase64(u8)}`;
}

export function dataUrlByteLength(dataUrl: string): number {
  return dataUrlToBytes(dataUrl).length;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    const bytes = dataUrlToBytes(dataUrl);
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    return new Blob([copy], { type: dataUrlMime(dataUrl) });
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('读取文件失败'));
    fr.readAsDataURL(blob);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });
}

/** 将 SVG 字符串光栅化为 PNG dataURL（固定逻辑尺寸，不放大模糊） */
export async function rasterizeSvgToPng(svg: string, width: number, height: number): Promise<string> {
  const img = await loadImage(svgToDataUrl(svg));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

// ---------------- CRC32 & PNG 块 ----------------
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return false;
  return true;
}

function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function readU32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new Uint8Array([type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)]);
  const body = new Uint8Array(typeBytes.length + data.length);
  body.set(typeBytes, 0);
  body.set(data, typeBytes.length);
  const crc = crc32(body);
  const out = new Uint8Array(4 + body.length + 4);
  out.set(u32be(data.length), 0);
  out.set(body, 4);
  out.set(u32be(crc), 4 + body.length);
  return out;
}

interface PngChunk {
  type: string;
  data: Uint8Array;
  start: number;
  end: number;
}

function parseChunks(bytes: Uint8Array): PngChunk[] {
  const chunks: PngChunk[] = [];
  let o = 8;
  while (o + 12 <= bytes.length) {
    const len = readU32(bytes, o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const start = o;
    const end = o + 12 + len;
    if (end > bytes.length) break;
    chunks.push({ type, data: bytes.subarray(o + 8, o + 8 + len), start, end });
    o = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

/** 写入/覆盖 PNG tEXt 块（keyword + \0 + UTF-8 文本）。返回新的 dataURL。 */
export function injectPngText(dataUrl: string, keyword: string, text: string): string {
  const bytes = dataUrlToBytes(dataUrl);
  if (!isPng(bytes)) throw new Error('不是有效的 PNG 文件，无法写入元数据');
  const chunks = parseChunks(bytes);
  const enc = new TextEncoder();
  const kw = enc.encode(keyword);
  const val = enc.encode(text);
  const data = new Uint8Array(kw.length + 1 + val.length);
  data.set(kw, 0);
  data[kw.length] = 0;
  data.set(val, kw.length + 1);
  const newChunk = makeChunk('tEXt', data);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let inserted = false;
  for (const ch of chunks) {
    if (ch.type === 'tEXt') {
      const d = ch.data;
      const zero = d.indexOf(0);
      const k = zero >= 0 ? new TextDecoder().decode(d.subarray(0, zero)) : '';
      if (k === keyword) continue; // 去掉旧值
    }
    parts.push(bytes.subarray(ch.start, ch.end));
    if (ch.type === 'IHDR' && !inserted) {
      parts.push(newChunk);
      inserted = true;
    }
  }
  if (!inserted) throw new Error('PNG 结构异常：缺少 IHDR');
  let total = 0;
  for (const p of parts) total += p.length;
  const merged = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.length;
  }
  return bytesToDataUrl(merged, 'image/png');
}

/** 读取 PNG 中的 tEXt / iTXt 文本块，返回 { keyword: text } */
export function readPngTexts(dataUrl: string): Record<string, string> {
  const bytes = dataUrlToBytes(dataUrl);
  if (!isPng(bytes)) return {};
  const out: Record<string, string> = {};
  let o = 8;
  while (o + 12 <= bytes.length) {
    const len = readU32(bytes, o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const end = o + 12 + len;
    if (end > bytes.length) break;
    const data = bytes.subarray(o + 8, o + 8 + len);
    if (type === 'tEXt') {
      const zero = data.indexOf(0);
      if (zero > 0) {
        const k = new TextDecoder().decode(data.subarray(0, zero));
        const v = new TextDecoder('utf-8').decode(data.subarray(zero + 1));
        out[k] = v;
      }
    } else if (type === 'iTXt') {
      const zero = data.indexOf(0);
      if (zero > 0 && zero + 3 <= data.length) {
        const k = new TextDecoder().decode(data.subarray(0, zero));
        // iTXt: keyword\0 compFlag compMethod lang\0 translated\0 text(UTF-8)
        const p = zero + 3;
        const l1 = data.indexOf(0, p);
        if (l1 >= 0) {
          const l2 = data.indexOf(0, l1 + 1);
          if (l2 >= 0) {
            const txt = new TextDecoder('utf-8').decode(data.subarray(l2 + 1));
            out[k] = txt;
          }
        }
      }
    }
    o = end;
    if (type === 'IEND') break;
  }
  return out;
}

/** 采样 PNG 右下区域，统计水印橙色（#E0642A 附近）像素数量，用于自检"标识已烧录进画面" */
export async function countWatermarkOrangePixels(dataUrl: string): Promise<number> {
  const img = await loadImage(dataUrl);
  const w = Math.min(img.naturalWidth || img.width, 2000);
  const h = Math.min(img.naturalHeight || img.height, 2000);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  ctx.drawImage(img, 0, 0, w, h);
  const rx = Math.floor(w * 0.55);
  const ry = Math.floor(h * 0.82);
  const rw = w - rx;
  const rh = h - ry;
  const data = ctx.getImageData(rx, ry, rw, rh).data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r >= 195 && r <= 245 && g >= 75 && g <= 130 && b >= 15 && b <= 75) count++;
  }
  return count;
}

export interface PngSelfCheck {
  pass: boolean;
  note: string;
  texts: Record<string, string>;
  orangePixels: number;
}

/** PNG 效果图自检：元数据 + 画面徽章双重校验 */
export async function selfCheckRenderPng(dataUrl: string): Promise<PngSelfCheck> {
  try {
    const texts = readPngTexts(dataUrl);
    const metaOk = /(^|;)AIGC=1(;|$)/.test(texts.AIGC || '') || texts.AIGC === '1';
    const hasWatermark = (texts.AIGC || '').includes('Watermark=示意') || (texts.Watermark || '').includes('示意');
    const hasProvider = (texts.AIGC || '').includes('Provider=') || !!texts.Provider;
    const orangePixels = await countWatermarkOrangePixels(dataUrl);
    const badgeOk = orangePixels >= 200;
    const pass = metaOk && hasWatermark && hasProvider && badgeOk;
    const notes: string[] = [];
    notes.push(metaOk ? '元数据 AIGC=1 ✓' : '元数据缺少 AIGC=1 ✗');
    notes.push(hasWatermark ? '元数据含水印声明 ✓' : '元数据缺少水印声明 ✗');
    notes.push(hasProvider ? '元数据含生成方式 ✓' : '元数据缺少生成方式 ✗');
    notes.push(badgeOk ? `画面徽章像素 ${orangePixels} ✓` : `画面未检出橙色徽章（${orangePixels}）✗`);
    return { pass, note: notes.join('；'), texts, orangePixels };
  } catch (e) {
    return {
      pass: false,
      note: `自检失败：${e instanceof Error ? e.message : '未知错误'}`,
      texts: {},
      orangePixels: 0,
    };
  }
}

/** 为一张光栅化后的 PNG 烧录 AIGC 元数据（要求徽章已绘制在画面中） */
export function stampAigcMeta(pngDataUrl: string, provider: string): string {
  const val = `${WATERMARK_META}${provider};Text=${WATERMARK_TEXT};Caption=效果示意图（AI生成），非实景`;
  return injectPngText(pngDataUrl, 'AIGC', val);
}

/** 触发浏览器下载 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

export function downloadDataUrl(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 500);
}

export function downloadText(text: string, fileName: string, mime = 'application/json'): void {
  downloadBlob(new Blob([text], { type: `${mime};charset=utf-8` }), fileName);
}

export function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
