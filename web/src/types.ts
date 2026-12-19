// 领域类型定义 —— 对齐 06 文档 4.2 数据模型摘要（金额/数量一律字符串十进制）

export type EventType = 'opening' | 'annual' | 'store_opening' | 'anniversary' | 'launch' | 'market' | 'other';
export type StyleKey = 'grand' | 'festive' | 'tech' | 'fresh' | 'minimal' | 'custom';
export type VenueType = 'indoor' | 'outdoor';
export type FieldSource = 'ai' | 'default' | 'manual';
export type ProjectStatus =
  'DRAFT' | 'BRIEF_CONFIRMED' | 'CALIBRATED' | 'GENERATING' | 'EDITING' | 'EXPORTED' | 'FAILED';
export type Unit = '㎡' | 'm' | '个' | '套' | '台' | '项';
export type Category = 'material' | 'labor' | 'transport';
export type QuoteGroup = Category;
export type DiscountType = 'none' | 'percent' | 'fixed';
export type AssetSourceType = 'self_shot' | 'public_licensed' | 'self_drawn' | 'sample' | 'owned';
export type RenderProvider = 'preset' | 'cloud_image' | 'comfyui';
export type RenderRegion = 'stage' | 'entrance' | 'group';
export type ExportType = 'pptx' | 'pdf' | 'xlsx' | 'png' | 'zip';
export type StageStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'DEGRADED' | 'FAILED';

export interface AssetMeta {
  id: string;
  kind: 'plan' | 'photo';
  name: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  sourceType: AssetSourceType;
  sourceNote: string;
  createdAt: string;
}

export interface Creative {
  title?: string;
  subtitle?: string;
  concept?: string;
  route?: string;
  execution?: string;
  review?: string;
  color?: string;
  lightColor?: string;
  lightPower?: number;
  night?: boolean;
  seats?: number;
  width?: number;
  stations?: string[];
  stallCount?: number;
  extras?: { sku: string; qty: number }[];
  style?: StyleKey;
}
export interface Brief {
  creative?: Creative;
  eventType: EventType;
  headcount: number;
  budget: string; // 元，字符串十进制，可空字符串
  date: string; // YYYY-MM-DD 或空
  style: StyleKey;
  venueType: VenueType;
  clientName: string;
  special: string;
  rawText: string;
  projectName: string;
  confirmed: boolean;
  sourceMap: Partial<Record<keyof Brief, FieldSource>>;
}

export interface Calibration {
  p1: [number, number];
  p2: [number, number];
  lengthM: number;
  pxPerMeter: number;
  check?: { p1: [number, number]; p2: [number, number]; lengthM: number; deviation: number };
}

export interface WallRect {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface DoorSeg {
  id: string;
  x: number;
  y: number;
  w: number;
  angleDeg: number;
}

export interface AisleSeg {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthM: number;
}

export type GroundPoint = [number, number];
export interface PhotoFit {
  assetId: string;
  plan: GroundPoint[]; // 米制地面四点，沿平面图顺时针
  image: GroundPoint[]; // 相同顺序，照片归一化坐标
  fov: number;
  vertical: number;
  share: boolean;
}
export interface RoomSettings {
  height: number;
  floor: 'stone' | 'oak' | 'carpet' | 'paving';
  color: string;
  shell: boolean;
}
export interface Venue {
  room?: RoomSettings;
  photoFit?: PhotoFit;
  planAssetId: string;
  imageWidthPx: number;
  imageHeightPx: number;
  calibration: Calibration | null;
  boundary: Array<[number, number]>; // 米制多边形顶点
  walls: WallRect[];
  doors: DoorSeg[];
  aisles: AisleSeg[];
}

export interface PointSpec {
  w: number;
  d: number;
  h: number;
}

export interface PointItem {
  modelId?: string;
  modelTriangles?: number;
  /** 离地高度（米），平面位置仍使用 x、y，朝向为俯视顺时针角度。 */
  elevation?: number;
  rigId?: string;
  color?: string;
  finish?: '哑光' | '金属' | '木纹' | '织物' | '亮漆';
  light?: { power: number; tilt: number; spread: number };
  id: string;
  name: string;
  zone: string;
  icon: string; // 图标模式：stage|backdrop|desk|arch|sign|flower|furniture|other
  spec: PointSpec;
  materialSku: string;
  x: number;
  y: number;
  rotation: number;
  qty: number;
  zOrder: number;
  source: string;
}

export interface PlanSections {
  understanding: string;
  theme: string;
  zones: string;
  points: string;
  craft: string;
}

export interface PlanDoc {
  themeTitle: string;
  sections: PlanSections;
  updatedAt: string;
}

export interface BomRow {
  no: string;
  sku: string;
  name: string;
  specText: string;
  material: string;
  unit: Unit;
  qty: string; // 十进制字符串，2 位小数
  pointIds: string[];
  zone: string;
  remark: string;
}

export interface FeeRow {
  id: string;
  category: 'labor' | 'transport';
  name: string;
  spec: string;
  unit: Unit;
  qty: string;
  unitPrice: string; // 未税单价，元
  remark: string;
}

export interface QuoteLine {
  no: number;
  group: QuoteGroup;
  sku: string;
  name: string;
  specText: string;
  material: string;
  unit: Unit;
  qty: string;
  unitPrice: string;
  subtotal: string;
  pointIds: string[];
  remark: string;
  historicalPrice?: boolean;
}

export interface QuoteSummary {
  subtotalExcl: string;
  discountAmt: string;
  netExcl: string;
  taxAmt: string;
  taxRatePct: string;
  total: string;
  totalUpper: string;
  groupSubtotals: Record<QuoteGroup, string>;
}

export interface ReconcileDiff {
  code: string;
  message: string;
  rowRef?: string;
}

export interface ReconcileResult {
  status: 'PASS' | 'FAIL';
  diffs: ReconcileDiff[];
  bomCount: number;
  materialLineCount: number;
  laborCount: number;
  transportCount: number;
}

export interface Quote {
  id: string;
  priceTableId: string;
  priceTableVersion: number;
  taxRate: string; // 如 "0.0600"
  discountType: DiscountType;
  discountValue: string;
  lines: QuoteLine[];
  summary: QuoteSummary;
  reconcile: ReconcileResult;
  error?: string;
}

export interface CalcStep {
  no: string;
  label: string;
  formula: string;
  result: string;
  note: string;
}

export interface RenderItem {
  id: string;
  region: RenderRegion;
  regionLabel: string;
  assetId: string; // IndexedDB 中的 SVG/PNG dataURL
  provider: RenderProvider;
  aigc: true;
  watermarked: true;
  caption: string;
  promptDigest: string;
  createdAt: string;
  durationMs: number;
}

export interface ExportFileResult {
  type: ExportType;
  fileName: string;
  sizeBytes: number;
  durationMs: number;
  selfCheckPASS: boolean;
  selfCheckNote: string;
  blobUrl?: string; // 运行期 ObjectURL，不持久化
}

export interface ExportRecord {
  id: string;
  version: number;
  createdAt: string;
  priceTableVersion: number;
  files: ExportFileResult[];
  allPass: boolean;
}

export interface SnapshotItem {
  id: string;
  label: string;
  trigger: string;
  at: string;
  project: Project;
}

export interface JobStage {
  key: string;
  label: string;
  status: StageStatus;
  durationMs: number;
  fallback?: string;
  error?: string;
}

export interface JobState {
  id: string;
  startedAt: string;
  endedAt?: string;
  stages: JobStage[];
  status: 'RUNNING' | 'DONE' | 'FAILED';
}

export interface PriceItem {
  sku: string;
  name: string;
  spec: string;
  unit: Unit;
  category: Category;
  unitPriceExclTax: string;
  enabled: boolean;
  region?: string;
  costPriceExclTax?: string;
  supplier?: string;
  ext?: Record<string, string>;
}

export interface PriceTableVersion {
  version: number;
  taxRate: string; // 小数，4 位，如 "0.0600"
  defaultDiscount: DiscountType;
  items: PriceItem[];
  createdAt: string;
  note: string;
  changeSummary: string;
}

export interface PriceTable {
  id: string;
  name: string;
  isDefault: boolean;
  currentVersion: number;
  versions: PriceTableVersion[];
  updatedAt: string;
}

export interface ValidationItem {
  code: 'OUT_OF_BOUNDARY' | 'HIT_WALL' | 'BLOCK_DOOR' | 'BLOCK_AISLE' | 'OVERLAP' | 'NEAR_BOUNDARY';
  level: 'ERROR' | 'WARN';
  pointId: string;
  otherPointId?: string;
  message: string;
  value?: number;
}

export interface Project {
  designNotes?: string[];
  layouts?: {
    creative?: Creative;
    themeTitle?: string;
    id: string;
    name: string;
    points: PointItem[];
    style: StyleKey;
    night: boolean;
    templateKey?: string;
  }[];
  night?: boolean;
  id: string;
  code: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
  version: number;
  brief: Brief;
  planAssetId: string;
  photoAssetIds: string[];
  assets: AssetMeta[];
  venue: Venue;
  points: PointItem[];
  plan: PlanDoc | null;
  bomRemarks: Record<string, string>;
  feeRows: FeeRow[];
  discountType: DiscountType;
  discountValue: string;
  priceTableId: string;
  quoteVersionMode: 'latest' | 'history';
  quoteVersion?: number;
  renders: RenderItem[];
  renderRegions: RenderRegion[];
  generateStartedAt?: string;
  generatedAt?: string;
  job: JobState | null;
  exports: ExportRecord[];
  snapshots: SnapshotItem[];
  templateKey: string;
}

export interface LlmSettings {
  mode: 'rule' | 'cloud_openai_compatible' | 'ollama';
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface ImageSettings {
  mode: RenderProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  comfyUrl: string;
  comfyWorkflow: string;
}

export interface AppSettings {
  llm: LlmSettings;
  image: ImageSettings;
  clientNameDefault: string;
}

export interface LogEntry {
  id: string;
  at: string;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
}

export interface DiagnosticInfo {
  elapsedMs: number;
  violations: ValidationItem[];
  reconcile: ReconcileResult;
  priceTableVersion: number;
}
