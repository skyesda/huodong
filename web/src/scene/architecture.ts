import * as T from 'three';
import { polygonBounds } from '../lib/geometry';
import { defaultRoom } from './calibration';
import { Parts } from './models';
import type { SceneData } from './layout';
import { flooring, luminous, painted, random, satin, surface } from './surfaces';

function wall(data: SceneData, length: number, height: number, openings: { at: number; w: number }[]) {
  const pieces = new Parts(),
    { box } = pieces,
    h = height;
  const wall = surface(data.night ? '#6a6061' : '#c7b8a8', '织物');
  const wood = surface('#82533c', '木纹'),
    brass = satin('#c19863'),
    dark = '#49372b';
  const lamps = luminous('#ffde9f', data.night ? 3 : 1.35);
  const divisions = Math.max(2, Math.min(42, Math.round(length / 1.56)));
  const pitch = length / divisions;
  const cuts = [-length / 2, length / 2, ...openings.flatMap((o) => [o.at - o.w / 2, o.at + o.w / 2])].sort(
    (a, b) => a - b
  );
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = Math.max(cuts[i], -length / 2),
      b = Math.min(cuts[i + 1], length / 2);
    if (b - a < 0.01) continue;
    const mx = (a + b) / 2,
      l = b - a;
    const door = openings.find((o) => Math.abs(o.at - mx) < o.w / 2);
    const lift = door ? Math.min(h * 0.72, 2.85) : 0;
    box(mx, (h + lift) / 2, -0.145, l, h - lift, 0.24, wall);
    if (!door) {
      box(mx, 0.56, -0.03, l, 1.12, 0.12, wood);
      box(mx, 0.1, 0.026, l, 0.2, 0.075, dark);
      box(mx, 1.12, 0.03, l, 0.028, 0.07, brass);
    } else {
      for (const x of [a, b]) box(x, lift * 0.5, 0, 0.1, lift, 0.17, brass);
      box(mx, lift, 0, l, 0.12, 0.16, brass);
    }
  }
  for (let i = 0; i < divisions; i++) {
    const mx = (i + 0.5) * pitch - length / 2;
    const x = mx - pitch / 2;
    if (openings.some((o) => Math.abs(o.at - mx) < o.w / 2 + pitch * 0.5)) continue;
    box(x, h * 0.485, 0.013, 0.054, h * 0.97, 0.09, dark);
    box(x + 0.024, h * 0.48, 0.062, 0.017, h * 0.92, 0.016, brass);
    if (i % 3 === 1) {
      for (let n = -6; n <= 6; n++) box(mx + (n * pitch) / 15, h * 0.533, 0.021, pitch / 24, h * 0.7, 0.085, wood);
      box(mx, h * 0.448, 0.108, 0.135, 1.69, 0.095, brass);
      box(mx, h * 0.449, 0.174, 0.062, 1.59, 0.067, lamps);
    } else {
      box(mx, h * 0.522, 0.012, pitch * 0.83, h * 0.606, 0.035, '#b0a093');
      box(mx, h * 0.522, 0.036, pitch * 0.807, h * 0.597, 0.031, wall);
    }
  }
  box(0, h - 0.22, 0.07, length, 0.29, 0.31, wood);
  box(0, h - 0.39, 0.079, length, 0.046, 0.35, lamps);
  const group = pieces.build();
  group.traverse((o) => {
    o.castShadow = false;
  });
  return group;
}

function ceiling(width: number, depth: number, h: number, night: boolean) {
  const pieces = new Parts(),
    { box, piece } = pieces;
  const lamp = luminous('#ffe1b6', night ? 2.3 : 1),
    dark = '#30262a';
  box(0, h + 0.11, 0, width, 0.22, depth, '#65574f');
  const n = Math.max(2, Math.min(24, Math.ceil(width / 3))),
    m = Math.max(2, Math.min(24, Math.ceil(depth / 3)));
  const dx = width / n,
    dz = depth / m;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const x = (i + 0.5) * dx - width / 2,
        z = (j + 0.5) * dz - depth / 2;
      box(x, h - 0.07, z, dx * 0.96, 0.14, dz * 0.96, '#bba999');
      box(x, h - 0.151, z, dx * 0.91, 0.029, dz * 0.91, dark);
      box(x, h - 0.175, z, dx * 0.88, 0.07, dz * 0.88, '#cfbeac');
      for (const s of [-1, 1]) {
        box(x + dx * s * 0.436, h - 0.216, z, 0.026, 0.019, dz * 0.87, lamp);
        for (const v of [-1, 1]) {
          piece('tube', x + s * dx * 0.31, h - 0.227, z + v * dz * 0.29, 0.18, 0.06, 0.18, dark);
          piece('tube', x + s * dx * 0.31, h - 0.26, z + v * dz * 0.29, 0.125, 0.02, 0.125, lamp);
        }
      }
    }
  const group = pieces.build();
  group.traverse((o) => {
    o.castShadow = false;
  });
  return group;
}

// 场地边界外的远景只用于观看环境，不计入点位与报价。
function garden(w: number, d: number, night = false) {
  const amber = luminous('#ffce83', 1.15);
  const cream = luminous('#ffe1ac', 0.78);
  const parts = new Parts(),
    { piece, rod, box } = parts;
  const rand = random(772);
  box(0, -0.17, 0, w * 18, 0.1, d * 18, '#938b74');
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = side * (w * 0.5 + 2 + rand() * 5),
        z = d * (rand() * 1.6 - 0.8),
        h = 3 + rand() * 4;
      rod([x, -0.15, z], [x, h * 0.74, z], 0.19, '#554332');
      for (let j = 0; j < 14; j++) {
        const dx = (rand() - 0.5) * 3,
          dz = (rand() - 0.5) * 3;
        piece(
          'ball',
          x + dx,
          h * (0.65 + 0.29 * rand()),
          z + dz,
          1.5 + rand(),
          1.1 + rand() * 1.6,
          1.5 + rand(),
          ['#546948', '#798153', '#344f41'][j % 3]
        );
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = (i - 9) * 3.9,
        z = side * (d * 0.5 + 6 + rand() * 3),
        h = 6 + Math.floor(rand() * 3) * 3;
      box(x, h * 0.5, z, 3.87, h, 4, ['#ad876a', '#977566', '#d0bfa7'][i % 3]);
      box(x, h, z, 4, 0.26, 4.3, '#6e6158');
      box(x, h - 0.25, z, 3.91, 0.16, 4.15, '#ebd7b4');
      for (let f = 0; f < h - 2; f += 3) {
        box(x, f + 0.17, z, 3.91, 0.31, 4.16, '#6e6158');
        for (let k = -1; k <= 1; k++) {
          const u = x + k * 1.11,
            t = z - side * 2;
          const lit = night && (f + 2 * i + k + 8) % 5 < 3;
          box(u, f + 1.48, t, 0.91, 1.93, 0.18, '#423a35');
          box(
            u,
            f + 1.48,
            t - side * 0.09,
            0.79,
            1.78,
            0.033,
            lit ? (i % 2 ? amber : cream) : night ? '#273747' : '#546b77'
          );
          for (const dy of [0.52, 2.46]) box(u, f + dy, t, 0.99, 0.115, 0.41, '#ebd7b4');
          box(u, f + 1.48, t - side * 0.123, 0.036, 1.84, 0.045, '#423a35');
          box(u, f + 1.84, t - side * 0.123, 0.84, 0.038, 0.045, '#423a35');
        }
      }
    }
  }
  const group = parts.build();
  group.name = '周边环境示意';
  group.traverse((o) => {
    o.castShadow = false;
  });
  return group;
}

export function makeVenue(data: SceneData) {
  const root = new T.Group();
  const { boundary, walls, doors, aisles } = data.venue;
  const room = data.venue.room ?? defaultRoom(data.outdoor);
  const { minX, minY, maxX, maxY } = polygonBounds(boundary);
  const width = maxX - minX,
    depth = maxY - minY,
    cx = (minX + maxX) / 2,
    cz = (minY + maxY) / 2;
  const path = new T.Shape(boundary.map(([x, y]) => new T.Vector2(x, -y)));
  const slab = new T.ExtrudeGeometry(path, { depth: 0.19, bevelEnabled: false });
  slab.rotateX(-Math.PI / 2);
  slab.translate(0, -0.191, 0);
  const floor = new T.Mesh(slab, flooring(room, data.night));
  floor.receiveShadow = true;
  root.add(floor);
  const pieces = new Parts(),
    { box, piece } = pieces;
  const trim = satin('#bf9a64');
  boundary.forEach(([x, z], i) => {
    const [u, v] = boundary[(i + 1) % boundary.length];
    const len = Math.hypot(u - x, v - z),
      a = Math.atan2(v - z, u - x),
      rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -a);
    piece('box', (x + u) / 2, -0.132, (z + v) / 2, len, 0.17, 0.06, '#443930', rot);
    piece('box', (x + u) / 2, -0.033, (z + v) / 2, len, 0.04, 0.064, trim, rot);
    if (!room.shell) return;
    const gaps = doors
      .map((b) => ({
        w: b.w,
        at: (b.x - x) * Math.cos(a) + (b.y - z) * Math.sin(a) - len / 2,
        offset: (b.y - z) * Math.cos(a) - (b.x - x) * Math.sin(a),
      }))
      .filter((o) => Math.abs(o.offset) < 0.22 && Math.abs(o.at) < len / 2);
    const side = wall(data, len, room.height, gaps);
    side.quaternion.copy(rot);
    side.position.set((x + u) / 2, 0, (z + v) / 2);
    side.name = '场馆围护示意';
    side.userData.inward = [-Math.sin(a), Math.cos(a)];
    root.add(side);
  });
  if (room.shell) {
    const roof = ceiling(width, depth, room.height, data.night);
    roof.position.set(cx, 0, cz);
    roof.userData.ceiling = room.height;
    roof.name = '场馆吊顶示意';
    root.add(roof);
  } else if (data.outdoor) {
    const context = garden(width, depth, data.night);
    context.position.set(cx, 0, cz);
    context.userData.exterior = true;
    root.add(context);
  }
  for (const b of walls) {
    const x = b.x + b.w / 2,
      z = b.y + b.d / 2,
      h = room.height;
    box(x, h / 2, z, b.w, h, b.d, '#b9ab96');
    for (const y of [0.12, 1.05, h - 0.22]) box(x, y, z, b.w + 0.026, y === 1.05 ? 0.025 : 0.12, b.d + 0.026, trim);
  }
  root.add(pieces.build());
  const guides = new Parts();
  for (const b of doors)
    guides.piece(
      'box',
      b.x,
      0.017,
      b.y,
      b.w,
      0.035,
      0.2,
      '#28ae93',
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), (-b.angleDeg * Math.PI) / 180)
    );
  for (const b of aisles) {
    const dx = b.x2 - b.x1,
      dz = b.y2 - b.y1,
      a = Math.atan2(dz, dx);
    const x = (b.x1 + b.x2) / 2,
      z = (b.y1 + b.y2) / 2,
      rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -a);
    const line = new T.MeshBasicMaterial({ transparent: true, color: '#429fba', opacity: 0.17, depthWrite: false });
    guides.piece('box', x, 0.004, z, Math.hypot(dx, dz), 0.006, b.widthM, line, rot);
    for (const s of [-1, 1]) {
      const off = s * b.widthM * 0.48;
      guides.piece(
        'box',
        x - Math.sin(a) * off,
        0.008,
        z + Math.cos(a) * off,
        Math.hypot(dx, dz),
        0.005,
        0.022,
        '#6ca3b3',
        rot
      );
    }
  }
  const marks = guides.build();
  marks.userData.guides = true;
  root.add(marks);
  const label = painted(512, 72, (c) => {
    c.fillStyle = '#36465e';
    c.fillRect(0, 0, 512, 72);
    c.fillStyle = '#fff';
    c.font = 'bold 36px Microsoft YaHei';
    c.textAlign = 'center';
    c.fillText('3D 布置示意   /   EventDraft', 256, 49);
  });
  const board = new T.Mesh(new T.PlaneGeometry(2.5, 0.35), new T.MeshBasicMaterial({ map: label }));
  board.position.set(minX + 1.35, 0.012, minY + 0.29);
  board.rotation.x = -Math.PI / 2;
  root.add(board);
  root.name = '场地 · 3D 布置示意';
  return root;
}

export function cutaway(group: T.Group, eye: T.Vector3, showGuides: boolean, exporting = false) {
  for (const node of group.children) {
    const { inward, ceiling, exterior, guides } = node.userData;
    if (inward)
      node.visible = exporting || (eye.x - node.position.x) * inward[0] + (eye.z - node.position.z) * inward[1] > 0;
    if (ceiling) node.visible = exporting || eye.y < ceiling - 0.05;
    if (exterior) node.visible = !exporting && eye.y < 9;
    if (guides) node.visible = showGuides && !exporting;
  }
}
