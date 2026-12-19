import * as T from 'three';
import { fillImported } from './imported';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PointItem } from '../types';
import { polygonBounds } from '../lib/geometry';
import { elevation, footprint } from '../lib/footprint';
import { kind, mountedPoint, transformPoint, type Mode, type SceneData } from './layout';
import { disposeTree, makeItem, place } from './models';
import { makeVenue, cutaway } from './architecture';
import { cameraFor, defaultRoom } from './calibration';
import { painted } from './surfaces';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type View = '全景' | '俯视' | '舞台' | '入口' | '观众席' | '实景' | '逛展';
export function sceneViews(data: SceneData) {
  const views: View[] = ['全景', '俯视', '观众席', '舞台', '入口'];
  if (data.points.some((p) => p.materialSku === 'M-BOOTH-01')) views.push('逛展');
  if (data.photo) views.push('实景');
  return views;
}
export function customerView(data: SceneData): View {
  if (data.photo) return '实景';
  return data.points.filter((p) => p.materialSku === 'M-BOOTH-01').length >= 3 ? '逛展' : '观众席';
}
export type Quality = '自动' | '流畅' | '精细';
interface Handlers {
  manual: () => void;
  select: (id: string) => void;
  commit: (point: PointItem) => void;
  status: (text: string) => void;
  error: (error: string) => void;
}
type Drag = {
  id: number;
  x: number;
  y: number;
  start: T.Vector3;
  mode: Mode;
  before: PointItem;
  current: PointItem;
  group: T.Group;
  moved: boolean;
};

export class Engine {
  private renderer: T.WebGLRenderer;
  private camera = new T.PerspectiveCamera(38, 1, 0.025, 2000);
  private world = new T.Scene();
  private content = new T.Group();
  private sun = new T.DirectionalLight('#fff3e0', 2.15);
  private sky = new T.HemisphereLight('#eff6ff', '#d8c8b9', 1.95);
  private controls: OrbitControls;
  private resize: ResizeObserver;
  private ray = new T.Raycaster();
  private plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  private cache = new Map<string, { object: T.Group; key: string; loading?: Promise<string> }>();
  private venue?: T.Group;
  private venueKey = '';
  private data!: SceneData;
  private spans = { x: 0, z: 0, w: 0, d: 0, size: 0 };
  private view: View | null = '全景';
  private drag?: Drag;
  private frame = 0;
  private environment: T.WebGLRenderTarget;
  private backdrop?: T.Texture;
  private photo?: T.Texture;
  private photoCam?: T.PerspectiveCamera;
  private shadowFloor?: T.Mesh;
  private photoPromise: Promise<void> = Promise.resolve();
  private quality: Quality = '自动';
  private interactive = false;
  private idle = 0;
  private baseRatio = 1;
  private disposed = false;
  private isCapturing = false;
  private highlight = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)),
    new T.LineBasicMaterial({ color: '#ed6324', depthTest: false, transparent: true })
  );
  private selected = '';
  mode: Mode = 'move';
  snap = true;
  preview = false;
  constructor(
    private canvas: HTMLCanvasElement,
    data: SceneData,
    private events?: Handlers
  ) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    const studio = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(studio, 0.025, 0.1, 100, { size: 128 });
    this.world.environment = this.environment.texture;
    studio.dispose();
    pmrem.dispose();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.bias = -0.00035;
    this.highlight.renderOrder = 100;
    this.highlight.visible = false;
    this.content.name = 'EventDraft · 3D 布置示意';
    this.content.userData = { units: 'm', watermark: '效果示意，非实景' };
    this.world.add(this.content, this.sky, this.sun, this.sun.target, this.highlight);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.minDistance = 0.35;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', this.orbitChange);
    this.controls.addEventListener('start', this.manualView);
    this.update(data);
    this.resize = new ResizeObserver(this.measure);
    this.resize.observe(canvas);
    this.measure();
    if (events) {
      canvas.addEventListener('pointerdown', this.down, true);
      canvas.addEventListener('pointermove', this.move, true);
      canvas.addEventListener('pointerup', this.end, true);
      canvas.addEventListener('pointercancel', this.cancel, true);
      canvas.addEventListener('lostpointercapture', this.cancel);
      window.addEventListener('keydown', this.escape);
    }
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.restored);
  }

  private lost = (e: Event) => {
    e.preventDefault();
    this.cancel();
    this.events?.error('显卡上下文已中断，正在等待浏览器恢复。');
  };
  private restored = () => {
    this.events?.error('');
    this.renderer.shadowMap.needsUpdate = true;
    this.invalidate();
  };
  private manualView = () => {
    this.events?.manual();
    this.view = null;
    this.interact();
  };
  private interact = () => {
    if (this.quality === '精细') return;
    if (!this.interactive) {
      this.interactive = true;
      const ratio = Math.min(
        this.baseRatio,
        Math.sqrt(
          (this.quality === '流畅' ? 330000 : 540000) / Math.max(1, this.canvas.clientWidth * this.canvas.clientHeight)
        )
      );
      if (ratio < this.baseRatio * 0.94) this.renderer.setPixelRatio(ratio);
    }
    window.clearTimeout(this.idle);
    this.idle = window.setTimeout(() => {
      this.interactive = false;
      if (this.renderer.getPixelRatio() !== this.baseRatio) this.renderer.setPixelRatio(this.baseRatio);
      this.invalidate();
    }, 200);
  };
  qualityMode(mode: Quality) {
    this.quality = mode;
    this.renderer.shadowMap.enabled = mode !== '流畅' && this.data.points.length < 130;
    this.renderer.shadowMap.needsUpdate = true;
    this.measure();
  }
  private readonly orbitChange = () => {
    if (!this.view) this.interact();
    this.invalidate();
  };
  private measure = () => {
    const w = this.canvas.clientWidth || this.canvas.width,
      h = this.canvas.clientHeight || this.canvas.height;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const limit = this.quality === '精细' ? 4200000 : this.quality === '流畅' ? 720000 : 2000000;
    this.baseRatio = this.canvas.isConnected
      ? Math.min(this.quality === '精细' ? 2 : Math.max(1, window.devicePixelRatio || 1), Math.sqrt(limit / (w * h)))
      : 1;
    this.renderer.setPixelRatio(this.baseRatio);
    this.renderer.setSize(w, h, false);
    if (this.view) this.look(this.view);
    this.invalidate();
  };
  private render() {
    const r = this.renderer;
    const isPhoto = this.view === '实景' && this.photo && this.photoCam;
    const camera = isPhoto ? this.photoCam! : this.camera;
    this.venue!.visible = !isPhoto;
    cutaway(
      this.venue!,
      camera.position,
      !this.preview && !this.isCapturing && (this.view === '全景' || this.view === '俯视')
    );
    if (this.shadowFloor) this.shadowFloor.visible = !!isPhoto;
    const size = r.getSize(new T.Vector2());
    if (isPhoto) {
      const aspect = this.photoCam!.aspect;
      const w = Math.min(size.x, size.y * aspect),
        h = w / aspect;
      r.setViewport(0, 0, size.x, size.y);
      r.clear();
      r.setViewport((size.x - w) / 2, (size.y - h) / 2, w, h);
      this.world.background = this.photo!;
    } else {
      this.world.background = this.backdrop ?? null;
    }
    r.render(this.world, camera);
    if (isPhoto) r.setViewport(0, 0, size.x, size.y);
  }
  private invalidate = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  };
  update(data: SceneData) {
    this.cancel();
    const previousPhoto = this.data?.photo;
    this.data = data;
    if (
      previousPhoto?.url !== data.photo?.url ||
      JSON.stringify(previousPhoto?.fit) !== JSON.stringify(data.photo?.fit)
    ) {
      this.photo?.dispose();
      this.photo = undefined;
      this.photoCam = undefined;
      if (!data.photo && this.view === '实景') this.look('全景');
      this.photoPromise = this.loadPhoto(data.photo);
    }
    const key = JSON.stringify([data.venue, data.outdoor, data.night]);
    const { minX, minY, maxX, maxY } = polygonBounds(data.venue.boundary);
    const w = maxX - minX,
      d = maxY - minY,
      x = (minX + maxX) / 2,
      z = (minY + maxY) / 2,
      size = Math.max(w, d, 2);
    this.spans = { w, d, x, z, size };
    if (this.venueKey !== key) {
      if (this.venue) disposeTree(this.venue);
      this.venueKey = key;
      this.venue = makeVenue(data);
      this.content.add(this.venue);
      if (this.shadowFloor) disposeTree(this.shadowFloor);
      this.shadowFloor = new T.Mesh(
        new T.PlaneGeometry(w, d),
        new T.ShadowMaterial({ opacity: 0.32, transparent: true, depthWrite: false })
      );
      this.shadowFloor.rotation.x = -Math.PI / 2;
      this.shadowFloor.receiveShadow = true;
      this.shadowFloor.position.set(x, 0, z);
      this.shadowFloor.visible = false;
      this.world.add(this.shadowFloor);
      this.backdrop?.dispose();
      this.backdrop = painted(16, 512, (c) => {
        const g = c.createLinearGradient(0, 0, 0, 512);
        g.addColorStop(0, data.night ? '#101d33' : data.outdoor ? '#98c7e5' : '#ecebea');
        g.addColorStop(0.56, data.night ? '#273248' : data.outdoor ? '#f0eadd' : '#dedfdf');
        g.addColorStop(1, data.night ? '#192438' : '#bfc6cd');
        c.fillStyle = g;
        c.fillRect(0, 0, 16, 512);
      });
      this.world.environmentIntensity = data.night ? 0.31 : 0.56;
      this.sun.position.set(x - size * 0.45, size, z + size * 0.44);
      this.sun.target.position.set(x, 0, z);
      Object.assign(this.sun.shadow.camera, {
        left: -size * 0.8,
        right: size * 0.8,
        top: size * 0.8,
        bottom: -size * 0.8,
        far: size * 3,
      });
      this.sun.shadow.camera.updateProjectionMatrix();
      this.sun.intensity = data.night ? 0.51 : data.outdoor ? 1.55 : 1.02;
      this.sky.intensity = data.night ? 0.56 : 1.01;
      this.controls.maxDistance = size * 5;
    }
    // 最多六个实时光源，其余保留可见的灯头、角度、色彩及光锥。
    let availableLights = 6;
    const keep = new Set<string>();
    for (const p of data.points) {
      keep.add(p.id);
      const live = kind(p) === 'light' && (p.light?.power ?? 75) > 0 ? Math.min(footprint(p).n, availableLights) : 0;
      availableLights -= live;
      const signature = JSON.stringify([p, data.style, data.title, data.night, live]);
      const old = this.cache.get(p.id);
      if (old?.key === signature) continue;
      if (old) disposeTree(old.object);
      const object = p.modelId ? new T.Group() : makeItem(p, data, live);
      this.content.add(object);
      let loading: Promise<string> | undefined;
      if (p.modelId) {
        object.name = p.name;
        object.userData.pointId = p.id;
        place(object, p);
        loading = fillImported(object, p, data.models?.[p.modelId])
          .then(() => {
            if (this.disposed || this.cache.get(p.id)?.object !== object) {
              disposeTree(object);
              return '';
            }
            this.renderer.shadowMap.needsUpdate = true;
            this.invalidate();
            return '';
          })
          .catch((e) => {
            const reason = p.name + ' 加载失败，' + (e instanceof Error ? e.message : '请重新导入');
            if (!this.disposed && this.cache.get(p.id)?.object === object) this.events?.status(reason);
            return reason;
          });
      }
      this.cache.set(p.id, { object, key: signature, loading });
    }
    for (const [id, entry] of this.cache)
      if (!keep.has(id)) {
        disposeTree(entry.object);
        this.cache.delete(id);
      }
    this.renderer.shadowMap.enabled = this.quality !== '流畅' && data.points.length < 130;
    this.renderer.shadowMap.needsUpdate = true;
    this.select(this.selected);
    this.invalidate();
  }

  private async loadPhoto(photo: SceneData['photo']) {
    if (!photo) return;
    const image = new Image();
    image.src = photo.url;
    try {
      await image.decode();
      if (
        this.disposed ||
        this.data.photo?.url !== photo.url ||
        JSON.stringify(this.data.photo?.fit) !== JSON.stringify(photo.fit)
      )
        return;
      this.photoCam = cameraFor(photo.fit, image.naturalWidth / image.naturalHeight);
      this.photo = new T.Texture(image);
      this.photo.colorSpace = T.SRGBColorSpace;
      this.photo.needsUpdate = true;
      this.invalidate();
    } catch {
      if (this.view === '实景') this.look('全景');
      this.events?.error('现场照片加载失败，请在场地还原中重新选择。');
    }
  }
  async ready() {
    await this.photoPromise;
    const errors = await Promise.all(Array.from(this.cache.values(), (entry) => entry.loading));
    const failed = errors.find(Boolean);
    if (failed) throw Error(failed);
    if (this.data.photo && !this.photoCam) throw Error('无法显示实景，请检查配准点及现场照片。');
  }
  get currentView() {
    return this.view;
  }
  focus(id: string) {
    const pt = this.data.points.find((p) => p.id === id);
    if (!pt) return;
    this.controls.enabled = true;
    this.view = null;
    const t = this.controls.target;
    t.set(pt.x, elevation(pt) + pt.spec.h * 0.48, pt.y);
    const theta = T.MathUtils.degToRad(pt.rotation + (kind(pt) === 'chair' || kind(pt) === 'sofa' ? 180 : 0));
    const r = Math.max(0.6, pt.spec.w / this.camera.aspect, pt.spec.h, pt.spec.d) * 2.1;
    this.camera.position.set(t.x - r * Math.sin(theta - 0.38), t.y + r * 0.37, t.z + r * Math.cos(theta - 0.38));
    this.controls.update();
    this.invalidate();
  }
  look(view: View) {
    this.view = view;
    this.controls.enabled = view !== '实景';
    if (view === '实景') {
      this.invalidate();
      return;
    }
    const { x, z, w, d, size } = this.spans;
    const stage = this.data.points.find((p) => kind(p) === 'stage');
    const t = this.controls.target;
    t.set(x, size * 0.012, z);
    const camera = this.camera;
    camera.fov = 38;
    camera.updateProjectionMatrix();
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2)),
      aspect = camera.aspect;
    const booth = this.data.points.find((p) => p.materialSku === 'M-BOOTH-01');
    if (view === '逛展' && booth) {
      const yaw = T.MathUtils.degToRad(booth.rotation);
      const x = -Math.sin(yaw),
        z = Math.cos(yaw);
      const row = this.data.points.filter((p) => p.materialSku === booth.materialSku && p.rotation === booth.rotation);
      const shift = row.length > 1 ? booth.spec.w * 1.68 : booth.spec.w * 0.48;
      const dist = Math.max(booth.spec.w, booth.spec.h) * 1.22 + booth.spec.d * 0.16;
      const direction = row.length > 1 && (row[1].x - booth.x) * z - (row[1].y - booth.y) * x > 0 ? 1 : -1;
      t.set(booth.x + direction * z * shift * 0.32, booth.spec.h * 0.48, booth.y - direction * x * shift * 0.32);
      camera.position.set(
        booth.x + x * dist + direction * z * shift,
        booth.spec.h * 0.66,
        booth.y + z * dist - direction * x * shift
      );
      camera.fov = aspect >= 1 ? 55 : 74;
      camera.updateProjectionMatrix();
    } else if (view === '观众席') {
      const yaw = T.MathUtils.degToRad(stage?.rotation ?? 0);
      const scale = Math.min(w / 18, d / 12);
      let dist = stage ? Math.min(stage.spec.w * 1.14, d * 0.705) : d * 0.58;
      const aimX = stage?.x ?? x,
        aimZ = stage?.y ?? z - d * 0.28;
      const forward = new T.Vector2(-Math.sin(yaw), Math.cos(yaw));
      const side = new T.Vector2(forward.y, -forward.x);
      const offset = this.data.outdoor ? w * 0.028 : w * 0.054;
      // 机位落在拱门前，避免近处门楣或立柱挡住主舞台。
      for (const arch of this.data.points.filter((p) => kind(p) === 'arch')) {
        const delta = new T.Vector2(arch.x - aimX, arch.y - aimZ);
        const along = delta.dot(forward);
        if (along > dist * 0.55 && Math.abs(delta.dot(side) + offset) < arch.spec.w * 0.75 + 1.2)
          dist = Math.min(dist, along - arch.spec.d * 0.5 - 0.35 * scale);
      }
      t.set(aimX, stage ? stage.spec.h + stage.spec.w * 0.166 : 1.42, aimZ);
      camera.fov = Math.max(
        56,
        Math.min(
          92,
          2 *
            T.MathUtils.radToDeg(
              Math.atan(Math.max(0.58, ((stage?.spec.w || w * 0.52) * 0.82) / (dist * Math.max(0.3, aspect))))
            )
        )
      );
      camera.updateProjectionMatrix();
      camera.position.set(
        aimX + dist * forward.x - offset * side.x,
        Math.min(2.06, Math.max(1.52, 1.72 * scale)),
        aimZ + dist * forward.y - offset * side.y
      );
    } else if (view === '舞台' && stage) {
      t.set(stage.x, stage.spec.h + stage.spec.w * 0.18, stage.y);
      const dist = Math.max(stage.spec.d * 2.3, stage.spec.w * Math.max(1.08, 0.72 / (tan * aspect)));
      const a = T.MathUtils.degToRad(stage.rotation);
      camera.position.set(t.x - dist * Math.sin(a), t.y + dist * 0.38, t.z + dist * Math.cos(a));
    } else if (view === '入口') {
      const door = this.data.venue.doors[0];
      t.set(x, 1.65, z);
      camera.position.set(door?.x ?? x, 1.7, (door?.y ?? z + d * 0.5) + size * 0.16);
    } else {
      const v = (view === '俯视' ? new T.Vector3(0, 1, 0.0001) : new T.Vector3(0.51, 0.77, 1)).normalize();
      const right = new T.Vector3().crossVectors(upAxis, v).normalize();
      const vertical = new T.Vector3().crossVectors(v, right);
      let distance = 0;
      const room = this.data.venue.room ?? defaultRoom(this.data.outdoor);
      const maxH = Math.max(
        view === '全景' && room.shell ? room.height : 2.9,
        ...this.data.points.map((p) => elevation(p) + p.spec.h)
      );
      for (const xx of [-w / 2, w / 2])
        for (const zz of [-d / 2, d / 2])
          for (const yy of [0, zz < 0 ? maxH : maxH * 0.55]) {
            const q = new T.Vector3(xx, yy - t.y, zz);
            distance = Math.max(
              distance,
              q.dot(v) + Math.max(Math.abs(q.dot(right)) / aspect, Math.abs(q.dot(vertical))) / tan
            );
          }
      camera.position.copy(t).addScaledVector(v, distance * 1.13);
    }
    this.controls.update();
    this.invalidate();
  }

  zoom(by: number) {
    if (this.view === '实景') return;
    this.manualView();
    const v = this.camera.position.sub(this.controls.target);
    v.setLength(T.MathUtils.clamp(v.length() * by, this.controls.minDistance, this.controls.maxDistance));
    v.add(this.controls.target);
    this.controls.update();
  }
  select(id: string) {
    this.selected = id;
    this.outline(this.data.points.find((p) => p.id === id));
  }
  private outline(p?: PointItem) {
    this.highlight.visible = !!p && !this.preview;
    if (p) {
      const { w, d } = footprint(p);
      this.highlight.position.set(p.x, elevation(p) + p.spec.h / 2, p.y);
      this.highlight.scale.set(w + 0.05, p.spec.h + 0.05, d + 0.05);
      this.highlight.rotation.y = -T.MathUtils.degToRad(p.rotation);
    }
    this.invalidate();
  }
  private pointRay(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const cam = (this.view === '实景' && this.photoCam) || this.camera;
    cam.updateMatrixWorld();
    const width = Math.min(r.width, r.height * cam.aspect),
      height = width / cam.aspect;
    this.ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - r.left - r.width / 2)) / width,
        (-2 * (e.clientY - r.top - r.height / 2)) / height
      ),
      cam
    );
  }
  private down = (e: PointerEvent) => {
    if (this.preview || this.mode === 'orbit' || e.button !== 0 || !e.isPrimary || this.drag) return;
    this.pointRay(e);
    this.content.updateMatrixWorld(true);
    const hit = this.ray
      .intersectObjects(
        Array.from(this.cache.values(), (v) => v.object),
        true
      )
      .find((h) => h.object instanceof T.Mesh && !h.object.userData.effect);
    const group = hit?.object.parent as T.Group | undefined;
    const p = this.data.points.find((p) => p.id === group?.userData.pointId);
    if (!group || !p || !hit) return;
    this.plane.constant = -hit.point.y;
    e.stopImmediatePropagation();
    this.controls.enabled = false;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: hit.point,
      mode: this.mode,
      before: p,
      current: p,
      group,
      moved: false,
    };
    this.select(p.id);
    this.events?.select(p.id);
  };
  private move = (e: PointerEvent) => {
    const g = this.drag;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true;
    this.interact();
    let a = dx,
      b = -dy;
    if (g.mode === 'move') {
      this.pointRay(e);
      const pt = this.ray.ray.intersectPlane(this.plane, new T.Vector3());
      if (!pt) return;
      a = pt.x - g.start.x;
      b = pt.z - g.start.z;
      if (Math.abs(a) + Math.abs(b) > this.spans.size * 4) return;
    } else if (g.mode === 'scale') a = dx - dy;
    else if (g.mode === 'lift') b = (-dy * this.camera.position.distanceTo(g.start) * 0.7) / this.canvas.clientHeight;
    const p = (g.current = transformPoint(g.before, g.mode, a, b, this.snap && !e.altKey));
    place(g.group, p);
    g.group.scale.set(p.spec.w / g.before.spec.w, p.spec.h / g.before.spec.h, p.spec.d / g.before.spec.d);
    this.moveRig(g.before, p);
    this.outline(p);
    this.events?.status(
      g.mode === 'move'
        ? 'X ' + p.x + '  ·  Y ' + p.y + ' m'
        : g.mode === 'lift'
          ? '离地 ' + elevation(p) + ' m'
          : g.mode === 'rotate'
            ? p.rotation + '°'
            : p.spec.w + ' × ' + p.spec.d + ' × ' + p.spec.h + ' m'
    );
  };
  private moveRig(from: PointItem, to: PointItem) {
    if (kind(from) !== 'truss' && kind(from) !== 'stage') return;
    for (const child of this.data.points.filter((p) => p.rigId === from.id)) {
      const mesh = this.cache.get(child.id)?.object;
      if (!mesh) continue;
      const moved = mountedPoint(child, from, to);
      place(mesh, moved);
      mesh.scale.y = moved.spec.h / child.spec.h;
    }
  }
  private finish = (commit: boolean) => {
    const g = this.drag;
    if (!g) return;
    this.drag = undefined;
    if (this.canvas.hasPointerCapture(g.id)) this.canvas.releasePointerCapture(g.id);
    this.controls.enabled = this.view !== '实景';
    this.events?.status('');
    g.group.scale.setScalar(1);
    place(g.group, g.before);
    this.outline(g.before);
    this.moveRig(g.before, g.before);
    if (commit && g.moved && JSON.stringify(g.before) !== JSON.stringify(g.current)) this.events?.commit(g.current);
  };
  private end = (e: PointerEvent) => {
    if (this.drag?.id === e.pointerId) this.finish(true);
  };
  private cancel = () => this.finish(false);
  private escape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.cancel();
  };

  screenshot(widthLimit = 2560) {
    if (this.renderer.getContext().isContextLost()) throw Error('显卡资源不足，请关闭其他 3D 视图后重试。');
    const output = document.createElement('canvas');
    const aspect = this.view === '实景' && this.photoCam ? this.photoCam.aspect : this.camera.aspect;
    const w = (output.width = Math.min(widthLimit, Math.round(widthLimit * 1.25 * aspect))),
      h = (output.height = Math.round(w / aspect));
    const ctx = output.getContext('2d')!;
    const prev = this.highlight.visible;
    this.highlight.visible = false;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, this.data.night ? '#0c1628' : '#ecf1f6');
    bg.addColorStop(1, this.data.night ? '#233653' : '#cbd7e3');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    try {
      if (this.renderer.getPixelRatio() !== 1) this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      this.isCapturing = true;
      this.render();
      ctx.drawImage(this.canvas, 0, 0);
    } finally {
      this.isCapturing = false;
      this.highlight.visible = prev;
      this.measure();
    }
    ctx.translate(w, h);
    const scale = Math.min(1.4, w / 1850);
    ctx.scale(scale, scale);
    ctx.translate(-w, -h);
    ctx.fillStyle = '#e0642a';
    ctx.fillRect(w - 390, h - 81, 361, 54);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 25px "Microsoft YaHei"';
    ctx.fillText('示意 · AI 生成效果图  /  3D', w - 370, h - 45);
    return output.toDataURL('image/png');
  }
  async glb() {
    await this.ready();
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const root = this.content.clone();
    const venue = root.children.find((c) => c.name === '场地 · 3D 布置示意');
    if (venue) {
      venue.visible = true;
      cutaway(venue as T.Group, this.camera.position, false, true);
    }
    const buffer = await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 2048 });
    if (!(buffer instanceof ArrayBuffer)) throw Error('GLB 生成失败');
    return buffer;
  }
  dispose() {
    this.disposed = true;
    this.cancel();
    window.clearTimeout(this.idle);
    this.environment.dispose();
    this.backdrop?.dispose();
    this.photo?.dispose();
    this.resize.disconnect();
    this.controls.dispose();
    this.canvas.removeEventListener('pointerdown', this.down, true);
    this.canvas.removeEventListener('pointermove', this.move, true);
    this.canvas.removeEventListener('pointerup', this.end, true);
    this.canvas.removeEventListener('pointercancel', this.cancel, true);
    this.canvas.removeEventListener('lostpointercapture', this.cancel);
    window.removeEventListener('keydown', this.escape);
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.restored);
    cancelAnimationFrame(this.frame);
    disposeTree(this.world);
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }
}
const upAxis = new T.Vector3(0, 1, 0);
