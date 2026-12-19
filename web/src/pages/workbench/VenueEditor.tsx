import { useRef, useState, type PointerEvent } from 'react';
import { Modal } from '../../components/ui';
import { useAsset } from '../../hooks/useAsset';
import { useAppStore } from '../../store/useAppStore';
import { polygonBounds, validateLayout } from '../../lib/geometry';
import { uid } from '../../lib/constants';
import { elevation } from '../../lib/footprint';
import type { Project, RoomSettings, GroundPoint, WallRect, PhotoFit } from '../../types';
import { defaultRoom, findStructures, referencePlan, referenceImage, cameraFor } from '../../scene/calibration';
import { createAssetFromFile } from '../new/helpers';
import '../../styles/venue.css';

function pixels(el: HTMLImageElement, width: number) {
  const c = document.createElement('canvas');
  c.width = Math.min(width, el.naturalWidth);
  c.height = Math.max(1, Math.min(1200, Math.round((c.width * el.naturalHeight) / el.naturalWidth)));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(el, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}
const fix = (v: number) => +v.toFixed(3);
function uv(e: PointerEvent, element: HTMLElement): GroundPoint {
  const r = element.getBoundingClientRect();
  return [
    Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
    Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
  ];
}
function Markers({ positions, change }: { positions: GroundPoint[]; change: (p: GroundPoint[]) => void }) {
  return (
    <>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none">
        <polygon
          points={positions.map(([x, y]) => x + ',' + y).join(' ')}
          fill="#2698ef35"
          stroke="#1889df"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {positions.map(([x, y], i) => (
        <button
          key={i}
          className="ve-pin"
          style={{ left: x * 100 + '%', top: y * 100 + '%' }}
          aria-label={'参照点 ' + (i + 1)}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              const pair = uv(e, e.currentTarget.parentElement!);
              change(positions.map((a, j) => (i === j ? pair : a)));
            }
          }}
        >
          {i + 1}
        </button>
      ))}
    </>
  );
}
export function VenueEditor({ project, onClose }: { project: Project; onClose: () => void }) {
  const update = useAppStore((s) => s.updateProject);
  const toast = useAppStore((s) => s.addToast);
  const v = project.venue;
  const [room, setRoom] = useState<RoomSettings>(v.room ?? defaultRoom(project.brief.venueType === 'outdoor'));
  const [walls, setWalls] = useState(v.walls);
  const [doors, setDoors] = useState(v.doors);
  const [tool, setTool] = useState<'wall' | 'door'>('wall');
  const [temp, setTemp] = useState<WallRect>();
  const [fit, setFit] = useState<PhotoFit>(
    v.photoFit ?? {
      assetId: project.photoAssetIds[0] ?? '',
      plan: referencePlan(v),
      image: referenceImage,
      vertical: 1,
      fov: 52,
      share: false,
    }
  );
  const [match, setMatch] = useState(!!v.photoFit);
  const [tab, setTab] = useState<'plan' | 'photo'>(project.photoAssetIds.length ? 'photo' : 'plan');
  const [message, setMessage] = useState('');
  const { url: plan } = useAsset(v.planAssetId);
  const { url: photo, loading } = useAsset(fit.assetId);
  const planImg = useRef<HTMLImageElement>(null);
  const photoImg = useRef<HTMLImageElement>(null);
  const start = useRef<GroundPoint>();
  const { minX, minY, maxX, maxY } = polygonBounds(v.boundary);
  const w = maxX - minX,
    d = maxY - minY;
  const scale = ([x, y]: GroundPoint): GroundPoint => [fix(minX + x * w), fix(minY + y * d)];
  const high = Math.max(0, ...project.points.map((p) => elevation(p) + p.spec.h));
  const pick = (assetId: string) => {
    setFit({ ...fit, assetId, image: referenceImage, share: false });
    setMatch(!!assetId);
    setMessage('');
  };
  const apply = () => {
    if (match) {
      const img = photoImg.current;
      if (loading || !photo || !fit.assetId) {
        setMessage('请先选择现场照片，或关闭照片配准。');
        return;
      }
      try {
        const asset = project.assets.find((a) => a.id === fit.assetId);
        cameraFor(
          fit,
          img?.naturalWidth ? img.naturalWidth / img.naturalHeight : asset ? asset.width / asset.height : 1
        );
      } catch (e) {
        setMessage((e as Error).message);
        return;
      }
    }
    const venue = { ...v, walls, doors, room, photoFit: match ? fit : undefined };
    const issues = validateLayout(project.points, venue).filter((i) => i.level === 'ERROR');
    update(project.id, (draft) => {
      draft.venue = venue;
    });
    toast(
      issues.length
        ? '场地已更新，有 ' + issues.length + ' 处冲突，请查看空间校验。'
        : '场地已更新，点位图与 3D 共用墙柱和门洞。',
      issues.length ? 'warn' : 'success'
    );
    onClose();
  };
  const draw = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const [a, b] = start.current,
      [x, y] = scale(uv(e, e.currentTarget));
    setTemp({ id: 'draw', x: Math.min(a, x), y: Math.min(b, y), w: fix(Math.abs(a - x)), d: fix(Math.abs(b - y)) });
  };
  const detect = () => {
    if (!planImg.current?.naturalWidth) return;
    const { data, width, height } = pixels(planImg.current, 840);
    const candidates = findStructures(data, width, height, v);
    if (candidates.length) setWalls(candidates);
    setMessage(
      candidates.length
        ? '已提取 ' + candidates.length + ' 处候选墙柱。请点掉图签、尺寸线等误识别结果。'
        : '没有找到连续的深色墙柱，请在图上拖画。'
    );
  };
  function sample() {
    if (!photoImg.current?.naturalWidth) return;
    const grid = pixels(photoImg.current, 256),
      [x, y] = fit.image.reduce(([a, b], [u, v]) => [a + u / 4, b + v / 4], [0, 0]);
    const color = [0, 1, 2]
      .map((k) => {
        const vals: number[] = [];
        for (let j = -6; j <= 6; j++)
          for (let i = -6; i <= 6; i++) {
            const u = Math.round(x * (grid.width - 1)) + i,
              v = Math.round(y * (grid.height - 1)) + j;
            if (u >= 0 && v >= 0 && u < grid.width && v < grid.height)
              vals.push(grid.data[4 * (v * grid.width + u) + k]);
          }
        const median = vals.sort((a, b) => a - b)[Math.floor(vals.length / 2)];
        return median.toString(16).padStart(2, '0');
      })
      .join('');
    setRoom({ ...room, color: '#' + color });
    setMessage('已从四点中心附近取样地面色，应用后可在 3D 全景查看。');
  }
  return (
    <Modal
      open
      title="场地还原"
      icon="camera"
      size="xwide"
      onClose={onClose}
      footer={
        <>
          <span className="small muted left">
            {w.toFixed(2)} × {d.toFixed(2)} m　·　{walls.length} 处墙柱　·　{doors.length} 处门洞
          </span>
          <button className="btn btn-outline" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" onClick={apply}>
            应用场地
          </button>
        </>
      }
    >
      <div className="ve">
        <div className="ve-tabs">
          <button
            aria-pressed={tab === 'plan'}
            onClick={() => {
              setTab('plan');
              setMessage('');
            }}
          >
            平面结构
          </button>
          <button
            aria-pressed={tab === 'photo'}
            onClick={() => {
              setTab('photo');
              setMessage('');
            }}
          >
            照片配准
          </button>
        </div>
        {tab === 'plan' ? (
          <>
            <div className="ve-tool">
              <button onClick={detect} disabled={!plan} className="btn btn-sm btn-primary">
                识别墙柱
              </button>
              <button aria-pressed={tool === 'wall'} onClick={() => setTool('wall')}>
                画墙或柱
              </button>
              <button aria-pressed={tool === 'door'} onClick={() => setTool('door')}>
                画门洞
              </button>
              <button
                onClick={() => {
                  setWalls([]);
                  setDoors([]);
                  setMessage('');
                }}
              >
                清空标注
              </button>
              <button
                onClick={() => {
                  setWalls(v.walls);
                  setDoors(v.doors);
                  setMessage('');
                }}
              >
                恢复原标注
              </button>
            </div>
            <p>在图上拖动绘制，点击已有色块移除。蓝色为墙柱，绿色为门洞。识别适合黑白正投影平面图，请核对候选结果。</p>
            <div className="ve-structure">
              <div className="ve-frame">
                <div
                  className="ve-image ve-editor"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    start.current = scale(uv(e, e.currentTarget));
                  }}
                  onPointerMove={draw}
                  onPointerCancel={() => {
                    start.current = undefined;
                    setTemp(undefined);
                  }}
                  onPointerUp={(e) => {
                    const a = start.current;
                    if (!a) return;
                    const [x, y] = scale(uv(e, e.currentTarget));
                    const lenX = Math.abs(a[0] - x),
                      lenY = Math.abs(a[1] - y);
                    if (tool === 'wall' && Math.min(lenX, lenY) > 0.025)
                      setWalls((prev) => [
                        ...prev,
                        { id: uid('wall'), x: Math.min(x, a[0]), y: Math.min(y, a[1]), w: fix(lenX), d: fix(lenY) },
                      ]);
                    if (tool === 'door' && Math.max(lenX, lenY) > 0.18)
                      setDoors((prev) => [
                        ...prev,
                        {
                          id: uid('door'),
                          x: fix((a[0] + x) / 2),
                          y: fix((a[1] + y) / 2),
                          w: fix(Math.max(lenX, lenY)),
                          angleDeg: lenX >= lenY ? 0 : 90,
                        },
                      ]);
                    start.current = undefined;
                    setTemp(undefined);
                  }}
                >
                  {plan ? (
                    <img draggable={false} ref={planImg} src={plan} alt="标定平面图" />
                  ) : (
                    <div style={{ width: 520, aspectRatio: w / d }} />
                  )}
                  {[...walls, ...(temp ? [temp] : [])].map((b) => (
                    <button
                      className="ve-wall"
                      key={b.id}
                      title={'移除墙柱 ' + b.w + '×' + b.d + ' m'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setWalls(walls.filter((a) => a.id !== b.id))}
                      style={{
                        left: (100 * (b.x - minX)) / w + '%',
                        top: (100 * (b.y - minY)) / d + '%',
                        width: (b.w / w) * 100 + '%',
                        height: (b.d / d) * 100 + '%',
                      }}
                    />
                  ))}
                  {doors.map((b) => (
                    <button
                      className="ve-wall ve-door"
                      key={b.id}
                      title={'移除门洞 ' + b.w + ' m'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setDoors(doors.filter((a) => a.id !== b.id))}
                      style={{
                        left: (100 * (b.x - minX)) / w + '%',
                        top: (100 * (b.y - minY)) / d + '%',
                        width: (b.w / w) * 100 + '%',
                        transform: 'translate(-50%,-50%) rotate(' + b.angleDeg + 'deg)',
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="ve-settings">
                <label>
                  <input
                    type="checkbox"
                    checked={room.shell}
                    onChange={(e) => setRoom({ ...room, shell: e.target.checked })}
                  />
                  显示室内围墙与吊顶
                </label>
                <label>
                  场地净高（米）
                  <input
                    aria-label="场地净高"
                    type="number"
                    min={1}
                    max={100}
                    step={0.1}
                    defaultValue={room.height}
                    onBlur={(e) => {
                      const n = Number(e.target.value);
                      if (n >= 1 && n <= 100) setRoom({ ...room, height: n });
                      else e.target.value = String(room.height);
                    }}
                  />
                </label>
                <label>
                  地面材质
                  <select
                    value={room.floor}
                    onChange={(e) => setRoom({ ...room, floor: e.target.value as RoomSettings['floor'] })}
                  >
                    <option value="stone">抛光石材</option>
                    <option value="oak">木地板</option>
                    <option value="carpet">编织地毯</option>
                    <option value="paving">户外铺砖</option>
                  </select>
                </label>
                <label>
                  地面基色
                  <input
                    type="color"
                    value={room.color}
                    onChange={(e) => setRoom({ ...room, color: e.target.value })}
                  />
                </label>
                <p>
                  最高组件 {+high.toFixed(2)} m。
                  {room.shell && high > room.height ? '超过当前净高，请降低组件或复核净高。' : '净高需按场馆资料填写。'}
                </p>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="ve-tool">
              <label className="btn btn-outline btn-sm">
                上传现场照片
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const asset = await createAssetFromFile(file, 'photo');
                      update(
                        project.id,
                        (d) => {
                          d.assets.push(asset);
                          d.photoAssetIds.push(asset.id);
                        },
                        { history: false }
                      );
                      pick(asset.id);
                    } catch (e) {
                      setMessage((e as Error).message);
                    }
                  }}
                />
              </label>
              {project.photoAssetIds.length > 0 && (
                <select value={fit.assetId} aria-label="现场照片" onChange={(e) => pick(e.target.value)}>
                  {project.assets
                    .filter((a) => a.kind === 'photo')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              )}
              <label>
                <input type="checkbox" checked={match} disabled={!photo} onChange={(e) => setMatch(e.target.checked)} />
                启用实景机位
              </label>
              <button
                onClick={() => {
                  setFit({ ...fit, plan: referencePlan(v), image: referenceImage });
                  setMessage('');
                }}
              >
                重置四点
              </button>
            </div>
            <p>
              在两幅图上拖动同号圆点，对齐相同的地面位置。可用地砖交点、墙角或柱脚，按顺时针围成四边形。只需选择照片中能看全的区域。
            </p>
            <div className="ve-pair">
              <div className="ve-frame">
                <div className="ve-image">
                  {plan && <img src={plan} alt="平面参照" draggable={false} />}
                  <Markers
                    positions={fit.plan.map(([x, y]) => [(x - minX) / w, (y - minY) / d])}
                    change={(pts) => {
                      setFit({ ...fit, plan: pts.map(scale) });
                      setMatch(!!photo);
                    }}
                  />
                </div>
              </div>
              <div className="ve-frame">
                {photo && !loading ? (
                  <div className="ve-image">
                    <img key={fit.assetId} ref={photoImg} src={photo} draggable={false} alt="实景参照" />
                    <Markers
                      positions={fit.image}
                      change={(image) => {
                        setFit({ ...fit, image });
                        setMatch(true);
                      }}
                    />
                  </div>
                ) : (
                  <p>请上传可见地面的现场照片</p>
                )}
              </div>
            </div>
            <div className="ve-tool">
              <label>
                垂直视场角 {fit.fov}°
                <input
                  type="range"
                  min={24}
                  max={95}
                  value={fit.fov}
                  onChange={(e) => setFit({ ...fit, fov: +e.target.value })}
                />
              </label>
              <label>
                竖向比例 {fit.vertical.toFixed(2)}
                <input
                  type="range"
                  min={0.45}
                  max={1.8}
                  step={0.01}
                  value={fit.vertical}
                  onChange={(e) => setFit({ ...fit, vertical: +e.target.value })}
                />
              </label>
              <button disabled={!photo} onClick={sample}>
                提取地面色
              </button>
            </div>
            <label>
              <input
                type="checkbox"
                disabled={!match}
                checked={fit.share}
                onChange={(e) => setFit({ ...fit, share: e.target.checked })}
              />
              允许将这张现场照片合成到方案书，并嵌入离线 HTML 和交付包
            </label>
            <p>
              配准精度取决于标点和镜头参数。单张照片无法推断遮挡关系和隐藏结构。照片机位为固定视角，其他视角按已标定的场地几何生成。
            </p>
          </>
        )}
        {message && (
          <div role="status" className="ve-message">
            {message}
          </div>
        )}
      </div>
    </Modal>
  );
}
