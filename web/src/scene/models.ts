import * as T from 'three';
import type { PointItem } from '../types';
import { styleMeta } from '../lib/constants';
import { elevation, footprint, unitOffset } from '../lib/footprint';
import { beam, colorOf, kind, type SceneData } from './layout';

import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { artwork, painted, random, satin, surface, luminous } from './surfaces';

type Paint = string | T.Material;
const up = new T.Vector3(0, 1, 0);
const metal = '#45464c';
const ivory = '#fbf1d9';

function botanical(flower: boolean) {
  const geom = new T.BufferGeometry();
  const positions: number[] = [],
    indices: number[] = [];
  const count = flower ? 13 : 1;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996,
      radius = flower ? 0.12 + 0.37 * (i / count) : 0.47;
    const start = positions.length / 3;
    for (let j = 0; j <= 4; j++)
      for (let k = 0; k <= 4; k++) {
        const t = j / 4,
          q = k / 2 - 1;
        const x = q * (flower ? 0.39 : 0.49) * Math.sin((0.07 + t * 0.88) * Math.PI);
        const y = flower ? t * (1.08 - radius) - 0.32 - 0.16 * q * q : Math.sin(t * 3.14) * 0.22 - q * q * 0.14;
        const z = flower ? radius * (t * t + 0.25) - q * q * 0.12 : t - 0.5;
        positions.push(x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle));
        if (j * k > 0) {
          const a = start + j * 5 + k;
          indices.push(a - 6, a - 1, a, a - 6, a, a - 5);
        }
      }
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}
function fold() {
  const geo = new T.PlaneGeometry(1, 1, 96, 4);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i) * Math.PI * 32,
      b = pos.getY(i);
    pos.setZ(i, Math.sin(a) * (0.38 - 0.1 * b) + 0.05 * Math.sin(a * 2));
    if (b < -0.49) pos.setY(i, b + 0.015 * Math.cos(a));
  }
  geo.computeVertexNormals();
  return geo;
}

// 同一点位中形状和材质相同的部件合并到一个实例批次。数量增加时复用单件的相对变换。
export class Parts {
  root = new T.Group();
  groups = new Map<string, { geometry: T.BufferGeometry; paint: Paint; matrices: T.Matrix4[] }>();
  private shapes: Record<string, () => T.BufferGeometry> = {
    box: () => new T.BoxGeometry(),
    soft: () => new RoundedBoxGeometry(1, 1, 1, 2, 0.16),
    bevel: () => new RoundedBoxGeometry(1, 1, 1, 1, 0.046),
    petal: () => botanical(true),
    leaf: () => botanical(false),
    fold,
    vase: () => new T.CylinderGeometry(0.49, 0.36, 1, 24),
    ceramic: () =>
      new T.LatheGeometry(
        [
          [0, -0.5],
          [0.34, -0.5],
          [0.36, -0.46],
          [0.44, -0.25],
          [0.5, 0.09],
          [0.47, 0.22],
          [0.26, 0.36],
          [0.26, 0.44],
          [0.3, 0.47],
          [0.3, 0.5],
          [0.24, 0.5],
          [0.22, 0.43],
          [0.23, 0.33],
          [0.4, 0.17],
          [0.43, -0.12],
          [0.31, -0.43],
          [0, -0.43],
        ].map(([x, y]) => new T.Vector2(x, y)),
        20
      ),
    ball: () => new T.SphereGeometry(0.5, 12, 8),
    tube: () => new T.CylinderGeometry(0.5, 0.5, 1, 16),
    roof: () => new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
  };
  piece = (
    shape: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: Paint,
    rot = new T.Quaternion()
  ) => {
    const key = shape + (typeof paint === 'string' ? paint : paint.uuid);
    if (!this.groups.has(key)) this.groups.set(key, { geometry: this.shapes[shape](), paint, matrices: [] });
    this.groups.get(key)!.matrices.push(new T.Matrix4().compose(new T.Vector3(x, y, z), rot, new T.Vector3(w, h, d)));
  };
  box = (x: number, y: number, z: number, w: number, h: number, d: number, paint: Paint) =>
    this.piece('box', x, y, z, w, h, d, paint);
  rod = (a: number[], b: number[], diam: number, paint: Paint) => {
    const v = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const mid = new T.Vector3().fromArray(a).addScaledVector(v, 0.5);
    this.piece(
      'tube',
      mid.x,
      mid.y,
      mid.z,
      diam,
      v.length(),
      diam,
      paint,
      new T.Quaternion().setFromUnitVectors(up, v.normalize())
    );
  };
  build(p?: PointItem) {
    const size = p && footprint(p);
    const n = size?.n ?? 1;
    for (const { geometry, paint, matrices } of this.groups.values()) {
      const mat = typeof paint === 'string' ? new T.MeshStandardMaterial({ color: paint, roughness: 0.64 }) : paint;
      const mesh = new T.InstancedMesh(geometry, mat, n * matrices.length);
      const m = new T.Matrix4();
      for (let i = 0; i < n; i++) {
        const { x, z } = size ? unitOffset(size, i) : { x: 0, z: 0 };
        matrices.forEach((matrix, j) =>
          mesh.setMatrixAt(i * matrices.length + j, m.makeTranslation(x, 0, z).multiply(matrix))
        );
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    return this.root;
  }
}

export function place(group: T.Group, p: PointItem) {
  group.position.set(p.x, elevation(p), p.y);
  group.rotation.y = -T.MathUtils.degToRad(p.rotation);
}

function lamp(parts: Parts, p: PointItem, color: string, live: number, night: boolean) {
  const { w, d, h } = p.spec,
    stand = p.materialSku === 'M-LIGHT-01';
  const { tilt, power, spread } = beam(p);
  const r = Math.min(w, d, h) * 0.35;
  const y = stand ? h - r : h * 0.42;
  const dir = new T.Vector3(0, -Math.cos((tilt * Math.PI) / 180), -Math.sin((tilt * Math.PI) / 180));
  const origin = new T.Vector3(0, y, 0);
  const glass = new T.MeshBasicMaterial({ color: power ? color : '#333747' });
  if (stand) {
    parts.piece('tube', 0, 0.025, 0, w, 0.05, d, metal);
    parts.piece('tube', 0, y * 0.5, 0, r * 0.4, y, r * 0.4, metal);
  } else {
    parts.piece('bevel', 0, 0.89 * h, 0, w, 0.22 * h, d, metal);
    for (const side of [-1, 1]) {
      const ax = side * w * 0.374;
      parts.rod([ax, h * 0.448, 0], [ax + side * w * 0.09, h * 0.448, 0], r * 0.62, '#15171e');
      for (let i = 0; i < 4; i++)
        parts.box(side * w * 0.36, h * 0.89, (i - 1.5) * d * 0.14, w * 0.12, h * 0.18, d * 0.066, '#15171e');
    }
    for (const s of [-1, 1]) parts.box(s * w * 0.4, h * 0.61, 0, w * 0.08, h * 0.45, d * 0.4, metal);
  }
  parts.rod(
    origin
      .clone()
      .addScaledVector(dir, -r * 0.7)
      .toArray(),
    origin
      .clone()
      .addScaledVector(dir, r * 0.65)
      .toArray(),
    r * 1.85,
    '#202738'
  );
  const lens = origin.clone().addScaledVector(dir, r * 0.72);
  parts.rod(
    origin
      .clone()
      .addScaledVector(dir, r * 0.65)
      .toArray(),
    lens.toArray(),
    r * 1.47,
    glass
  );
  const rim = satin('#8393a0');
  for (let j = 0; j < 4; j++) {
    const s = -0.68 + j * 0.285;
    parts.rod(
      origin
        .clone()
        .addScaledVector(dir, s * r)
        .toArray(),
      origin
        .clone()
        .addScaledVector(dir, (s + 0.085) * r)
        .toArray(),
      r * 1.93,
      rim
    );
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4;
    const led = lens
      .clone()
      .add(new T.Vector3(Math.sin(a) * r * 0.54, dir.z * Math.cos(a) * r * 0.54, -dir.y * Math.cos(a) * r * 0.54));
    parts.piece('ball', led.x, led.y, led.z, 0.29 * r, 0.29 * r, 0.29 * r, power ? '#fff9ed' : metal);
  }
  if (!power) return;
  const len = Math.min(14, Math.max(0.1, (elevation(p) + lens.y - 0.01) / -dir.y));
  const angle = T.MathUtils.degToRad(spread / 2);
  const map = painted(4, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.42, '#ffffff42');
    g.addColorStop(1, '#ffffff08');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 64);
  });
  const mat = new T.MeshBasicMaterial({
    map,
    color,
    transparent: true,
    opacity: power * (night ? 0.0019 : 0.00082),
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const cone = new T.CylinderGeometry(r * 0.72, Math.tan(angle) * len, len, 20, 1, true);
  const size = footprint(p);
  const { n } = size;
  const beams = new T.InstancedMesh(cone, mat, n);
  beams.userData.effect = true;
  parts.root.add(beams);
  const rotation = new T.Quaternion().setFromUnitVectors(up, dir.clone().negate());
  for (let i = 0; i < n; i++) {
    const { x, z } = unitOffset(size, i);
    const at = lens.clone().add(new T.Vector3(x, 0, z));
    const mat4 = new T.Matrix4().makeRotationFromQuaternion(rotation);
    beams.setMatrixAt(i, mat4.setPosition(at.clone().addScaledVector(dir, len * 0.5)));
    if (i < live) {
      const light = new T.SpotLight(color, power * 1.42, len + 1.6, angle, 0.65, 2);
      light.position.copy(at);
      light.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1), dir);
      light.target.position.set(0, 0, -1);
      light.add(light.target);
      parts.root.add(light);
    }
  }
}

export function makeItem(p: PointItem, data: SceneData, liveLight: number) {
  const parts = new Parts(),
    { box, piece, rod } = parts;
  const { w, d, h } = p.spec;
  const color = colorOf(p, data.style);
  const [, gold] = styleMeta(data.style).palette;
  const type = kind(p);
  const softGoods = ['chair', 'table', 'sofa', 'desk', 'stage', 'booth', 'step'].includes(type);
  const material = surface(
    color,
    p.finish ?? (softGoods ? '织物' : ['truss', 'upright', 'rail'].includes(type) ? '金属' : '哑光')
  );
  const brass = satin(data.style === 'tech' ? '#9fc7d7' : '#ce9f5d');
  const glow = luminous(data.style === 'tech' ? '#99edff' : '#ffda94', data.night ? 2.6 : 1.2);
  const soft = (x: number, y: number, z: number, a: number, b: number, c: number, m: Paint) =>
    piece('soft', x, y, z, a, b, c, m);
  const [title, subtitle] = data.title.split(/\s*[·｜|]\s*/);
  const front = (y: number, width: number, height: number, label: string, sub = '') => {
    const paint = artwork(data, color, label, sub, width / height, type === 'backdrop' || type === 'panel');
    box(0, y, d * 0.502, width, height, d * 0.01, paint);
  };
  const legs = (ht: number, size: number, paint: Paint) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) box(w * 0.42 * a, ht * 0.5, d * 0.42 * b, size, ht, size, paint);
  };
  switch (type) {
    case 'stage': {
      const dark = new T.MeshStandardMaterial({ color: new T.Color(color).multiplyScalar(0.34), roughness: 0.66 });
      box(0, h * 0.44, 0, w * 0.978, h * 0.88, d * 0.96, dark);
      piece('bevel', 0, h * 0.94, 0, w, h * 0.12, d, material);
      for (const s of [-1, 1]) {
        for (const y of [0.12, 0.84]) {
          box(0, h * y, s * d * 0.489, w * 0.99, h * 0.045, d * 0.017, brass);
          box(w * 0.494 * s, h * y, 0, w * 0.006, h * 0.045, d * 0.96, brass);
        }
        box(0, h * 0.75, s * d * 0.486, w * 0.984, h * 0.028, d * 0.012, glow);
        box(s * w * 0.494, h * 0.75, 0, w * 0.006, h * 0.028, d * 0.96, glow);
      }
      const pleats = Math.min(140, Math.ceil(w * 14));
      for (let i = 0; i < pleats; i++)
        box(
          ((i + 0.5) / pleats - 0.5) * w * 0.98,
          h * 0.43,
          d * 0.483,
          (w * 0.69) / pleats,
          0.56 * h,
          0.012 * d,
          material
        );
      break;
    }
    case 'lectern': {
      // 总高包括四支鹅颈话筒，顶面约 1.10 米。
      const black = '#24262a';
      piece('bevel', 0, h * 0.038, 0, w * 0.94, h * 0.075, d * 0.98, black);
      box(0, h * 0.082, 0, w * 0.87, h * 0.018, d * 0.9, brass);
      piece('bevel', 0, h * 0.4, 0, w * 0.76, h * 0.63, d * 0.68, material);
      for (const side of [-1, 1]) {
        box(w * 0.36 * side, h * 0.4, d * 0.35, w * 0.018, h * 0.62, d * 0.035, brass);
        for (let k = -2; k <= 2; k++)
          box(w * 0.385 * side, h * 0.4, d * k * 0.113, w * 0.018, h * 0.59, d * 0.045, material);
      }
      piece('bevel', 0, h * 0.732, 0, w, h * 0.058, d, material);
      box(0, h * 0.703, d * 0.445, w * 0.97, h * 0.009, d * 0.03, brass);
      box(0, h * 0.51, d * 0.377, w * 0.7, h * 0.24, d * 0.08, brass);
      box(0, h * 0.51, d * 0.423, w * 0.67, h * 0.225, d * 0.02, artwork(data, color, title, '', 2, false));
      for (const t of [-1.5, -0.5, 0.5, 1.5]) {
        const x = t * w * 0.23,
          end = x * 0.79;
        rod([x, h * 0.755, d * 0.32], [x, h * 0.78, d * 0.32], w * 0.068, black);
        rod([x, h * 0.77, d * 0.32], [x, h * 0.894, d * 0.25], w * 0.012, black);
        rod([x, h * 0.894, d * 0.25], [end, h * 0.966, -d * 0.11], w * 0.012, black);
        rod([end, h * 0.966, -d * 0.11], [end, h * 0.971, -d * 0.14], w * 0.018, brass);
        rod([end, h * 0.971, -d * 0.14], [end, h * 0.99, -d * 0.26], w * 0.032, black);
      }
      break;
    }
    case 'step':
      for (let i = 0; i < 3; i++) {
        const ht = (h * (3 - i)) / 3,
          z = ((i - 1) * d) / 3;
        box(0, ht * 0.48, z, w * 0.986, ht * 0.96, d / 3, material);
        piece('bevel', 0, ht - h * 0.03, z, w, h * 0.06, d * 0.34, brass);
        box(0, ht - h * 0.08, z + d * 0.166, w * 0.96, h * 0.023, 0.018, glow);
      }
      break;
    case 'backdrop':
    case 'panel': {
      const wing = type === 'panel' ? 0.068 : 0.095;
      box(0, h * 0.5, -d * 0.14, w, h, d * 0.72, material);
      front(
        h * 0.505,
        w * (1 - 2 * wing),
        h * 0.951,
        title,
        type === 'panel' ? (/端景造型/.test(p.name) ? '合 影 区' : p.name) : subtitle || ''
      );
      for (const s of [-1, 1]) {
        const offset = (0.5 - wing) * w;
        for (let j = 0; j < 9; j++) {
          const x = (offset + (wing * w * (j + 0.5)) / 9) * s;
          const ht = h * (0.99 - 0.13 * (j / 9) ** 2);
          box(
            x,
            ht / 2,
            d * 0.29,
            (w * wing) / 12,
            ht,
            d * (0.18 + 0.16 * Math.cos(j * 1.3)),
            j % 4 === 0 ? brass : material
          );
        }
        box(offset * s, h * 0.5, d * 0.48, w * 0.004, h * 0.99, d * 0.05, glow);
        box(0, h * (0.5 + s * 0.478), d * 0.49, w * (1 - 2 * wing), h * 0.006, d * 0.05, brass);
      }
      break;
    }
    case 'arch': {
      const col = Math.min(0.11 * w, 0.22 * h);
      for (const s of [-1, 1]) {
        const x = s * (w - col) * 0.5;
        box(x, h * 0.5, 0, col, h, d, material);
        box(x, h * 0.065, 0, col * 1.03, h * 0.13, d * 1.03, gold);
        box(x, h * 0.46, d * 0.505, col * 0.11, h * 0.59, d * 0.04, gold);
      }
      box(0, h * 0.9, 0, w, h * 0.2, d, material);
      front(h * 0.9, w * 0.97, h * 0.19, '欢  迎  莅  临    /    WELCOME');
      break;
    }
    case 'desk':
      piece('bevel', 0, h * 0.475, 0, w * 0.974, h * 0.86, d * 0.96, material);
      piece('bevel', 0, h * 0.95, 0, w, h * 0.082, d, ivory);
      front(
        h * 0.51,
        w * 0.67,
        h * 0.51,
        /签到/.test(p.name) ? '签到处' : p.name,
        /签到/.test(p.name) ? 'CHECK IN' : 'INFORMATION'
      );
      for (const s of [-1, 1])
        for (let j = 0; j < 8; j++)
          box(s * w * (0.35 + j * 0.017), h * 0.5, d * 0.483, w * 0.007, h * 0.75, d * 0.022, brass);
      box(0, h * 0.063, 0, w * 0.948, h * 0.12, d * 0.94, brass);
      box(0, h * 0.154, d * 0.48, w * 0.961, h * 0.022, d * 0.025, glow);
      for (let i = 0; i < 2; i++) {
        box((i - 0.5) * w * 0.38, h * 0.996, 0, w * 0.18, h * 0.012, d * 0.5, ivory);
        rod([(i - 0.5) * w * 0.38, h * 1.009, 0], [(i - 0.5) * w * 0.38 + 0.11, h * 1.009, 0.044], 0.01, metal);
      }
      break;
    case 'table': {
      legs(h * 0.91, Math.min(w, d) * 0.082, metal);
      piece('bevel', 0, h * 0.965, 0, w, h * 0.07, d, material);
      if (/体验桌/.test(p.name)) {
        for (const x of [-w * 0.32, 0, w * 0.32]) {
          box(x, h * 1.004, 0, w * 0.265, h * 0.008, d * 0.75, '#c69f73');
          if (/拓印|纸|印章|集章|版画|绘画/.test(p.name)) {
            box(x, h * 1.012, 0, w * 0.174, h * 0.009, d * 0.61, ivory);
            box(x - w * 0.046, h * 1.02, d * 0.17, 0.042, 0.006, 0.048, '#a93317');
            piece('tube', x + w * 0.071, h * 1.046, 0, 0.094, h * 0.056, 0.094, brass);
            piece('tube', x + w * 0.071, h * 1.106, 0, 0.032, h * 0.08, 0.032, '#693a24');
            piece('ball', x + w * 0.071, h * 1.159, 0, 0.069, 0.056, 0.069, '#b63420');
            rod([x - w * 0.104, h * 1.03, -d * 0.24], [x - w * 0.104, h * 1.03, d * 0.23], 0.012, '#432b1c');
            continue;
          }
          piece('vase', x - w * 0.04, h * 1.071, 0, d * 0.18, h * 0.13, d * 0.18, '#9c5431');
          piece('tube', x + w * 0.052, h * 1.025, d * 0.09, d * 0.2, h * 0.038, d * 0.2, ivory);
          for (let j = 0; j < 3; j++)
            rod(
              [x + w * 0.085 + j * 0.025, h * 1.025, -d * 0.23],
              [x + w * 0.085 + j * 0.025, h * 1.025, d * 0.25],
              0.012,
              brass
            );
        }
      }
      if (!p.finish || p.finish === '织物') {
        material.side = T.DoubleSide;
        for (const s of [-1, 1]) {
          piece('fold', 0, h * 0.515, d * 0.475 * s, w * 0.97, h * 0.86, d * 0.048, material);
          piece(
            'fold',
            w * 0.482 * s,
            h * 0.515,
            0,
            d * 0.945,
            h * 0.86,
            w * 0.032,
            material,
            new T.Quaternion().setFromAxisAngle(up, Math.PI / 2)
          );
          box(0, h * 0.89, d * 0.494 * s, w * 0.98, 0.018 * h, d * 0.014, brass);
        }
      }
      break;
    }
    case 'chair':
    case 'furniture':
    case 'sofa': {
      const sofa = type === 'sofa';
      const tube = Math.min(w, d) * 0.048;
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) {
          rod([s * w * 0.42, 0.011, t * d * 0.41], [s * w * 0.35, h * 0.47, t * d * 0.33], tube, brass);
          piece('tube', s * w * 0.42, h * 0.016, t * d * 0.41, tube * 1.22, h * 0.032, tube * 1.22, metal);
        }
        rod([s * w * 0.36, h * 0.46, -d * 0.33], [s * w * 0.36, h * 0.46, d * 0.37], tube, brass);
        rod([s * w * 0.36, h * 0.43, d * 0.34], [s * w * 0.36, h * 0.93, d * 0.434], tube, brass);
      }
      soft(0, h * 0.5, 0, w, sofa ? h * 0.38 : h * 0.13, d * 0.94, material);
      piece('bevel', 0, h * 0.444, 0, w * 0.97, h * 0.028, d * 0.91, brass);
      const rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.105);
      piece('soft', 0, h * 0.786, d * 0.391, w * 0.975, h * 0.421, d * 0.152, brass, rot);
      piece('soft', 0, h * 0.786, d * 0.39, w * 0.938, h * 0.398, d * 0.177, material, rot);
      for (const s of [-1, 1]) {
        piece('tube', s * w * 0.312, h * 0.78, d * 0.485, 0.014, 0.018, 0.014, brass);
        if (sofa) soft(s * w * 0.434, h * 0.575, 0, w * 0.135, h * 0.34, d * 0.95, material);
      }
      break;
    }
    case 'booth':
      legs(h * 0.75, 0.034 * Math.min(w, d), ivory);
      piece('roof', 0, h * 0.85, 0, w, h * 0.3, d, material);
      box(0, h * 0.69, 0, w, h * 0.085, d, material);
      box(0, h * 0.65, 0, w * 1.002, h * 0.012, d * 1.002, ivory);
      for (const s of [-1, 1]) {
        rod([s * w * 0.5, h * 0.7, d * 0.5], [0, h, 0], 0.028, ivory);
        rod([s * w * 0.5, h * 0.7, -d * 0.5], [0, h, 0], 0.028, ivory);
        if (s === 1)
          for (let i = 0; i < 9; i++) {
            const x = (i - 4) * w * 0.104,
              y = h * (0.56 + 0.063 * ((x / w) * 2) ** 2);
            piece('ball', x, y, d * 0.472, 0.065, 0.085, 0.065, glow);
            if (i > 0)
              rod(
                [x - w * 0.104, h * (0.56 + 0.063 * (((x - w * 0.104) / w) * 2) ** 2) + 0.04, d * 0.472],
                [x, y + 0.04, d * 0.472],
                0.012,
                metal
              );
          }
      }
      if (p.materialSku === 'M-BOOTH-01') {
        const oak = surface('#b28b62', '木纹');
        const glaze = surface('#94b8a5', '亮漆');
        const pottery = /陶|瓷/.test(p.name),
          plant = /花艺|花植|植物|盆栽/.test(p.name);
        const drink = /茶|饮|咖啡/.test(p.name),
          stamp = /章|印泥/.test(p.name);
        const paper = !pottery && !plant && !drink && /纸|拓印|版画|手作|非遗|剪|绘|书|扇|画/.test(p.name);
        const vermilion = '#b3432c';
        const print =
          paper || stamp
            ? new T.MeshStandardMaterial({
                roughness: 0.85,
                map: painted(144, 192, (c) => {
                  c.fillStyle = '#fff0d2';
                  c.fillRect(0, 0, 144, 192);
                  c.fillStyle = '#d96342';
                  c.beginPath();
                  c.arc(96, 52, 23, 0, Math.PI * 2);
                  c.fill();
                  for (let i = 0; i < 4; i++) {
                    c.fillStyle = ['#bfc8ba', '#86a399', '#44736a', '#22494a'][i];
                    c.beginPath();
                    c.moveTo(0, 192);
                    for (let k = 0; k <= 144; k++)
                      c.lineTo(k, 98 + i * 21 + Math.sin(k * 0.033 - i * 5) * 18 + Math.cos(k * 0.13 + i) * 3);
                    c.lineTo(144, 192);
                    c.fill();
                  }
                  c.fillStyle = '#9d332a';
                  c.fillRect(17, 17, 11, 22);
                }),
              })
            : null;
        front(0.7 * h, w * 0.83, h * 0.096, p.name.replace(/（.*）/, ''));
        box(0, h * 0.355, -d * 0.463, w * 0.9, h * 0.67, d * 0.018, material);
        for (const s of [-1, 1]) {
          box(s * w * 0.428, h * 0.33, -d * 0.37, w * 0.018, h * 0.625, d * 0.127, oak);
          box(s * w * 0.406, h * 0.33, -d * 0.37, w * 0.014, h * 0.625, d * 0.127, ivory);
        }
        for (let j = 0; j < 3; j++) {
          const y = h * (0.183 + j * 0.147);
          box(0, y, -d * 0.37, w * 0.82, h * 0.018, d * 0.135, oak);
          for (let k = 0; k < 7; k++) {
            const x = (k - 3) * w * 0.11;
            const ht = h * (0.068 + (0.04 * ((k + j) % 3)) / 2);
            const paint = [ivory, glaze, '#aa603e'][(j * 2 + k) % 3];
            if (print && (k + j) % 3 === 0) {
              box(x, y + h * 0.069, -d * 0.37, w * 0.083, h * 0.119, 0.028, oak);
              box(x, y + h * 0.069, -d * 0.37 + 0.016, w * 0.073, h * 0.105, 0.005, print);
            } else if (!pottery || j === 1) {
              piece('bevel', x, y + 0.009 * h + ht * 0.5, -d * 0.37, w * 0.082, ht, d * 0.066, paint);
              box(x, y + 0.009 * h + ht * 0.54, -d * 0.336, w * 0.023, ht * 0.65, d * 0.003, brass);
            } else piece('ceramic', x, y + 0.009 * h + ht * 0.5, -d * 0.37, w * 0.064, ht, d * 0.064, paint);
          }
        }
        const top = h * 0.3325,
          z = d * 0.25;
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * w * 0.119,
            ht = h * (0.078 + 0.028 * Math.cos(i * 2));
          const paint = [glaze, ivory, vermilion][i % 3];
          if (pottery || plant) {
            piece('ceramic', x, top + ht / 2, z, w * 0.061, ht, d * 0.061, paint);
            if (plant)
              for (let k = -1; k <= 1; k++) {
                rod([x, top + ht * 0.9, z], [x + k * 0.06, top + ht + 0.18 - Math.abs(k) * 0.05, z], 0.009, '#314932');
                piece(
                  'petal',
                  x + k * 0.06,
                  top + ht + 0.18 - Math.abs(k) * 0.05,
                  z,
                  0.085,
                  0.078,
                  0.085,
                  k ? ivory : vermilion
                );
              }
          } else if (drink) {
            piece('vase', x, top + ht / 2, z, w * 0.052, ht, w * 0.052, paint);
            piece('tube', x, top + ht, z, w * 0.056, 0.018, w * 0.056, ivory);
            piece('tube', x, top + ht + 0.065, z, 0.012, 0.137, 0.012, oak);
          } else if (stamp && i % 3 !== 0) {
            piece('bevel', x, top + 0.016, z, w * 0.081, 0.032, d * 0.085, oak);
            piece('bevel', x, top + 0.035, z, w * 0.073, 0.009, d * 0.077, vermilion);
            piece('tube', x, top + 0.054, z, 0.108, 0.034, 0.108, brass);
            piece('vase', x, top + 0.112, z, 0.055, 0.09, 0.055, oak);
            piece('ball', x, top + 0.165, z, 0.088, 0.072, 0.088, vermilion);
          } else if (/灯笼|花灯|灯彩/.test(p.name)) {
            const y = top + 0.177;
            piece('ball', x, y, z, 0.275, 0.31, 0.275, i % 2 ? vermilion : ivory);
            for (let j = -3; j <= 3; j++) {
              const a = j * 0.037;
              const r = 0.275 * Math.sqrt(1 - (a / 0.155) ** 2);
              piece('tube', x, y + a, z, r + 0.006, 0.005, r + 0.006, brass);
            }
            for (const sign of [-1, 1]) piece('tube', x, y + 0.156 * sign, z, 0.136, 0.045, 0.136, oak);
            rod([x - 0.046, y + 0.16, z], [x, y + 0.25, z], 0.009, brass);
            rod([x + 0.046, y + 0.16, z], [x, y + 0.25, z], 0.009, brass);
          } else if (print && /纸扇|团扇|纸鸢|风筝/.test(p.name) && i % 2 === 0) {
            rod([x, top, z], [x, top + 0.28, z], 0.021, oak);
            box(x, top + 0.015, z, 0.176, 0.03, 0.12, brass);
            if (/扇/.test(p.name)) {
              const face = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
              piece('tube', x, top + 0.283, z, 0.298, 0.015, 0.298, oak, face);
              piece('tube', x, top + 0.283, z + 0.009, 0.279, 0.004, 0.279, print, face);
            } else {
              piece(
                'box',
                x,
                top + 0.279,
                z,
                0.235,
                0.235,
                0.013,
                print,
                new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 4)
              );
              box(x, top + 0.279, z + 0.01, 0.323, 0.008, 0.008, oak);
              box(x, top + 0.279, z + 0.011, 0.008, 0.323, 0.008, oak);
            }
          } else if (print && i % 2 === 0) {
            box(x, top + h * 0.076, z, w * 0.105, h * 0.152, 0.036, oak);
            box(x, top + h * 0.076, z + 0.02, w * 0.092, h * 0.137, 0.006, print);
            box(x, top + 0.014, z, w * 0.118, 0.028, d * 0.056, oak);
          } else {
            for (let j = 0; j < 3; j++) {
              box(x, top + 0.022 + j * 0.044, z, w * 0.092, 0.04, d * 0.115, j === 1 ? ivory : paint);
              box(x, top + 0.042 + j * 0.044, z, w * 0.094, 0.004, d * 0.118, oak);
            }
            box(x, top + 0.067, z, w * 0.013, 0.136, d * 0.12, brass);
          }
        }
        box(0, h * 0.16, d * 0.26, w * 0.78, h * 0.32, d * 0.23, ivory);
        box(0, h * 0.32, d * 0.26, w * 0.79, h * 0.025, d * 0.24, oak);
        for (let j = 0; j < 28; j++)
          box((j - 13.5) * w * 0.027, h * 0.16, d * 0.378, w * 0.022, h * 0.298, d * 0.008, oak);
        box(0, h * 0.158, d * 0.386, w * 0.764, h * 0.03, d * 0.007, brass);
      }
      break;
    case 'flower': {
      const rand = random(812);
      const pot = satin('#b29973'),
        vase = surface('#f6edda', '亮漆');
      piece('bevel', 0, h * 0.24, 0, w * 0.69, h * 0.48, d * 0.68, vase);
      for (const yy of [0.044, 0.435, 0.479]) box(0, h * yy, 0, w * 0.695, h * 0.022, d * 0.69, pot);
      const colors = [
        color,
        ivory,
        styleMeta(data.style).palette[0],
        data.style === 'tech' ? '#9ecde0' : '#e7a79a',
        '#537355',
        '#253f32',
      ].map((c) => new T.MeshStandardMaterial({ color: c, roughness: 0.74, side: T.DoubleSide }));
      const flowers = p.qty > 12 ? 10 : Math.min(54, Math.ceil(25 * w + 10));
      for (let i = 0; i < flowers * 2.4; i++) {
        const a = i * 2.3999,
          f = Math.sqrt(rand());
        const leaf = i >= flowers;
        const px = Math.sin(a) * w * 0.428 * f,
          pz = Math.cos(a) * d * 0.395 * f;
        const py = h * (0.83 - f * 0.23 + rand() * 0.105);
        const v = new T.Vector3(px, py - 0.46 * h, pz);
        rod([px * 0.52, h * 0.46, pz * 0.57], [px, py, pz], Math.min(w, d) * 0.015, colors[5]);
        const radius = Math.min(h * 0.19, d * 0.3, w * 0.28) * (0.55 + rand() * 0.5);
        if (leaf) {
          piece(
            'leaf',
            px,
            py,
            pz,
            radius * 0.53,
            radius * 0.6,
            radius * 1.3,
            colors[(i % 2) + 4],
            new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), v.normalize())
          );
        } else {
          const r = new T.Quaternion().setFromUnitVectors(up, v.normalize());
          piece('petal', px, py, pz, radius, radius * 0.82, radius, colors[i % 4], r);
        }
      }
      break;
    }
    case 'balloon':
      for (let i = 0; i < 24; i++)
        piece(
          'ball',
          Math.cos(i * 1.67) * w * 0.22,
          (0.075 + i * 0.036) * h,
          Math.sin(i * 1.67) * d * 0.22,
          w * 0.56,
          h * 0.13,
          d * 0.56,
          i % 3 === 0 ? material : i % 3 === 1 ? ivory : styleMeta(data.style).palette[0]
        );
      piece('ball', 0, 0.93 * h, 0, w * 0.74, h * 0.14, d * 0.74, material);
      break;
    case 'sign':
      box(0, h * 0.03, 0, w, h * 0.06, d, metal);
      box(0, h * 0.28, 0, w * 0.12, h * 0.5, d * 0.12, metal);
      box(0, h * 0.68, 0, w, h * 0.64, d * 0.22, material);
      box(0, h * 0.68, d * 0.115, w * 0.95, h * 0.61, d * 0.02, artwork(data, color, '↑', '会 场', w / h));
      break;
    case 'rail':
      for (let i = 0; i <= 10; i++) box((i / 10 - 0.5) * w, h * 0.5, 0, 0.02 * w, h, d * 0.1, material);
      for (const s of [-1, 1]) {
        box(s * 0.45 * w, h * 0.04, 0, 0.06 * w, 0.08 * h, d, metal);
        box(0, (0.55 + s * 0.42) * h, 0, w, 0.06 * h, d * 0.1, material);
      }
      break;
    case 'upright': {
      const t = Math.min(w, d) * 0.108,
        n = Math.min(40, Math.ceil(h / Math.min(w, d)));
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const x = w * 0.42 * a,
            z = d * 0.42 * b;
          rod([x, 0, z], [x, h, z], t, material);
          for (let i = 0; i < n; i++) {
            const y = (h * i) / n;
            if (a === 1) rod([x, y, z], [-x, y + h / n, z], t * 0.68, material);
            if (b === 1) rod([x, y, z], [x, y + h / n, -z], t * 0.68, material);
          }
        }
      box(0, 0.03, 0, w, 0.06, d, material);
      break;
    }
    case 'truss': {
      const t = Math.min(h, d) * 0.118,
        n = Math.max(1, Math.min(48, Math.round(w / h)));
      for (const s of [-1, 1]) {
        const z = d * 0.42 * s;
        for (const y of [0.08 * h, 0.92 * h]) rod([-w * 0.5, y, z], [w * 0.5, y, z], t, material);
        for (let i = 0; i < n; i++) {
          const x = w * (i / n - 0.5);
          rod([x, h * (i % 2 ? 0.92 : 0.08), z], [x + w / n, h * (i % 2 ? 0.08 : 0.92), z], t * 0.76, material);
        }
      }
      break;
    }
    case 'light':
      lamp(parts, p, color, liveLight, data.night);
      break;
    default:
      box(0, h / 2, 0, w, h, d, material);
  }
  const group = parts.build(p);
  if (elevation(p) < 0.045 && !['carpet', 'truss'].includes(type)) {
    const { w: width, d: depth } = footprint(p);
    const map = painted(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#20140b94');
      g.addColorStop(0.6, '#251c1544');
      g.addColorStop(1, '#20140b00');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    });
    const shadow = new T.Mesh(
      new T.PlaneGeometry(width * 1.52 + 0.25, depth * 1.52 + 0.25),
      new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.63, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.009;
    shadow.userData.effect = true;
    group.add(shadow);
  }
  group.name = p.name;
  group.userData.pointId = p.id;
  place(group, p);
  return group;
}

export function disposeTree(root: T.Object3D) {
  const mats = new Set<T.Material>(),
    geometries = new Set<T.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) obj.dispose();
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      geometries.add(obj.geometry);
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      list.forEach((m) => mats.add(m));
    }
  });
  geometries.forEach((g) => g.dispose());
  mats.forEach((m) => {
    for (const texture of Object.values(m))
      if (texture instanceof T.Texture) {
        if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
        texture.dispose();
      }
    m.dispose();
  });
  root.removeFromParent();
}
