import * as T from 'three';
import type { PointItem, RoomSettings } from '../types';
import type { SceneData } from './layout';

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function painted(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
export const satin = (color: string) => new T.MeshStandardMaterial({ color, metalness: 0.74, roughness: 0.31 });
export const luminous = (color: string, power = 0.72) =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.34 });
export function surface(color: string, finish: PointItem['finish']) {
  if (finish === '金属') return satin(color);
  const mat = new T.MeshStandardMaterial({
    color,
    roughness: finish === '亮漆' ? 0.19 : finish === '木纹' ? 0.45 : 0.8,
  });
  if (finish !== '织物' && finish !== '木纹') return mat;
  const grain = painted(256, 256, (c) => {
    const rand = random(3512);
    c.fillStyle = finish === '木纹' ? '#ffe6c0' : '#fff';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i++) {
      c.strokeStyle = 'rgba(46,23,12,' + (0.025 + rand() * (finish === '织物' ? 0.046 : 0.14)) + ')';
      c.lineWidth = rand() * 1.5 + 0.2;
      c.beginPath();
      c.moveTo(0, i);
      if (finish === '织物') {
        c.lineTo(256, i);
        c.moveTo(i, 0);
        c.lineTo(i, 256);
      } else c.bezierCurveTo(70, i + 7 * Math.sin(i / 8), 130, i - 10, 256, i);
      c.stroke();
    }
  });
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.repeat.set(3, 2);
  mat.map = mat.bumpMap = grain;
  mat.bumpScale = finish === '织物' ? 0.002 : 0.008;
  return mat;
}

export function flooring(room: RoomSettings, night: boolean) {
  const rand = random(9172);
  const map = painted(1024, 1024, (c) => {
    c.fillStyle = '#f5f2eb';
    c.fillRect(0, 0, 1024, 1024);
    if (room.floor === 'oak') {
      for (let j = 0; j < 16; j++) {
        const offset = -(j % 3) * 168;
        for (let i = offset; i < 1024; i += 512) {
          c.fillStyle = 'hsl(34 44% ' + (78 + rand() * 15) + '%)';
          c.fillRect(i, j * 64, 512, 64);
          c.strokeStyle = '#49352866';
          c.strokeRect(i, j * 64, 512, 64);
          for (let n = 0; n < 45; n++) {
            const y = j * 64 + rand() * 63;
            c.strokeStyle = 'rgba(76,37,16,' + rand() * 0.11 + ')';
            c.beginPath();
            c.moveTo(i, y);
            c.bezierCurveTo(i + 100, y + 6, i + 260, y - 6, i + 512, y);
            c.stroke();
          }
        }
      }
    } else if (room.floor === 'carpet') {
      for (let i = -1024; i < 2048; i += 128)
        for (let j = 0; j < 1024; j += 128) {
          c.save();
          c.translate(i, j);
          c.scale(0.64, 1);
          c.rotate(Math.PI / 4);
          c.strokeStyle = '#5a533f26';
          c.lineWidth = 4;
          c.strokeRect(-42, -42, 84, 84);
          c.restore();
        }
    } else {
      const stone = room.floor === 'stone',
        s = stone ? 256 : 128;
      for (let i = 0; i < 1024; i += s)
        for (let j = stone ? 0 : -((i / s) % 2) * 128; j < 1024; j += 256) {
          c.fillStyle = 'hsl(34 12% ' + (stone ? 93 + rand() * 6 : 82 + rand() * 15) + '%)';
          c.fillRect(j, i, 256, s);
          c.strokeStyle = stone ? '#85766570' : '#8c867c99';
          c.lineWidth = stone ? 1.3 : 2.5;
          c.strokeRect(j, i, 256, s);
        }
      if (stone)
        for (let i = 0; i < 32; i++) {
          let x = rand() * 1240,
            y = rand() * 1000;
          c.beginPath();
          c.moveTo(x, y);
          for (let j = 0; j < 150; j++) {
            x -= rand() * 5;
            y += rand() * 7 - 2.6;
            c.lineTo(x, y);
          }
          c.strokeStyle = '#908c8422';
          c.lineWidth = rand() * 1.2;
          c.stroke();
        }
    }
    const pixels = c.getImageData(0, 0, 1024, 1024);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const n = (rand() - 0.6) * (room.floor === 'stone' ? 9 : 26);
      for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
    }
    c.putImageData(pixels, 0, 0);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(0.25);
  return new T.MeshStandardMaterial({
    color: room.color,
    map,
    bumpMap: map,
    bumpScale: 0.015,
    roughness: room.floor === 'stone' ? 0.26 : room.floor === 'oak' ? 0.38 : 0.87,
    metalness: night ? 0.18 : 0.07,
  });
}

export function artwork(data: SceneData, base: string, text: string, sub: string, aspect: number, large = false) {
  const tech = data.style === 'tech',
    fresh = data.style === 'fresh';
  const accent = tech ? '#7de7ff' : fresh ? '#e9dda2' : '#ffdc95';
  const w = large ? 2048 : 768,
    h = Math.max(96, Math.min(1400, Math.round(w / aspect)));
  const light = new T.Color(base).getHSL({ h: 0, s: 0, l: 0 }).l > 0.58;
  const ink = light ? '#2d2b31' : tech ? '#edfaff' : '#fff2ce';
  const map = painted(w, h, (c) => {
    const rand = random(816);
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(0.52 * w, 0.62 * h, 0, 0.52 * w, 0.62 * h, w * 0.76);
    g.addColorStop(0, light ? '#ffffff22' : tech ? '#009cda99' : fresh ? '#85be6c77' : '#ff521477');
    g.addColorStop(0.75, '#1208245e');
    g.addColorStop(1, '#0d05139f');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    if (large) {
      c.save();
      c.translate(w * 0.5, h * 0.47);
      for (let i = 0; i < 8; i++) {
        c.strokeStyle = accent;
        c.globalAlpha = i === 0 ? 0.54 : 0.15;
        c.lineWidth = i === 0 ? 2 : 1;
        c.beginPath();
        c.arc(0, 0, h * (0.34 + i * 0.009), 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
      if (tech) {
        for (let x = 0; x < w; x += 24)
          for (let y = 0; y < h; y += 24) {
            c.fillStyle = '#c4efff2b';
            c.fillRect(x, y, 2, 2);
          }
      } else {
        for (let k = 0; k < 5; k++) {
          c.beginPath();
          c.moveTo(0, h);
          for (let i = 0; i <= w; i += 4) {
            const y =
              h *
              (0.73 + 0.064 * k + 0.04 * Math.sin(i / 99 + k * 2) + 0.043 * Math.sin(i / 213 - k * 3) + rand() * 0.009);
            c.lineTo(i, y);
          }
          c.lineTo(w, h);
          c.fillStyle = k % 2 ? '#15072229' : accent + '16';
          c.fill();
        }
      }
      for (let i = 0; i < 1400; i++) {
        c.globalAlpha = rand() * 0.66;
        const x = rand() * w,
          y = h * (0.07 + 0.92 * rand()),
          r = rand() ** 4 * 3.7 + 0.45;
        if (Math.abs(x - 0.5 * w) > w * 0.28 || y > h * 0.63) {
          c.fillStyle = accent;
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.globalAlpha = 1;
    }
    for (let i = 0; i < 34; i++) {
      const t = i / 34;
      c.strokeStyle = accent;
      c.globalAlpha = 0.12 + t * 0.53;
      c.lineWidth = i % 11 === 0 ? w * 0.0016 : w * 0.0005;
      c.beginPath();
      c.moveTo(-w * 0.04, h * (0.4 + t * 0.53));
      c.bezierCurveTo(
        w * 0.25,
        h * (1.38 - t * 0.41),
        w * 0.66,
        h * (0.53 + t * 0.63),
        w * 1.06,
        h * (0.93 - t * 0.65)
      );
      c.stroke();
    }
    c.globalAlpha = 1;
    if (!large) {
      c.strokeStyle = accent;
      c.lineWidth = 2;
      c.strokeRect(9, 9, w - 18, h - 18);
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (large) {
      c.fillStyle = accent;
      c.font = '500 ' + Math.round(h * 0.032) + 'px Georgia,serif';
      c.fillText('◆', w / 2, h * 0.219);
      c.fillRect(w * 0.39, h * 0.219, w * 0.087, 2);
      c.fillRect(w * 0.523, h * 0.219, w * 0.087, 2);
    }
    const headline = large && text.length < 8 ? [...text].join(' ') : text;
    const font = Math.min(
      w * (large ? 0.127 : 0.24),
      h * (large ? 0.29 : sub ? 0.32 : 0.48),
      (w * 0.86) / Math.max(1, headline.length * 0.78)
    );
    c.font = 'bold ' + font + 'px ' + (large && !tech ? '"STSong","SimSun",serif' : '"Microsoft YaHei",sans-serif');
    const fill = c.createLinearGradient(0, h * 0.28, 0, h * 0.53);
    fill.addColorStop(0, ink);
    fill.addColorStop(0.6, ink);
    fill.addColorStop(1, light ? ink : accent);
    c.fillStyle = fill;
    c.shadowColor = '#16090288';
    c.shadowBlur = w * 0.005;
    c.shadowOffsetY = font * 0.035;
    c.fillText(headline, w / 2, h * (sub ? 0.42 : 0.5), w * 0.88);
    if (sub) {
      c.font = '500 ' + Math.min(w * 0.053, h * (large ? 0.052 : 0.11)) + 'px "Microsoft YaHei",sans-serif';
      c.fillStyle = ink;
      c.fillText(sub, w / 2, h * (large ? 0.605 : 0.7), w * 0.82);
    }
  });
  return new T.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: '#ffffff',
    emissiveIntensity: large ? (data.night ? 0.72 : 0.42) : 0.24,
    roughness: 0.62,
  });
}
