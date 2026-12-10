import type {
  LetterId,
  Look,
  LookValue,
  MainKind,
  MainPiece,
  PieceChoice,
  PieceKind,
  PieceSize,
  Placement,
  SceneryKey,
  SceneryPlacement,
} from '../../api/types';

export type SceneMode = 'view' | 'edit' | 'create' | 'place';

export type SelectTarget = 'main' | 'pending' | LetterId | SceneryKey;

export interface SceneSelection {
  readonly target: SelectTarget;
  readonly kind: PieceKind | MainKind;
  readonly yawDeg: number;
}

export interface SceneEvents {
  readonly onReady: () => void;
  readonly onMainTap: () => void;
  /** 편집 중에 자리가 고정된 편지가 모이는 곳을 끌어 옮기려 했다. 누를 때마다 한 번만 부른다. */
  readonly onMainMove: () => void;
  readonly onPieceTap: (letterId: LetterId | null) => void;
  readonly onSelect: (selection: SceneSelection | null) => void;
  readonly onChange: () => void;
}

export interface SceneLetter {
  readonly id: LetterId;
  readonly kind: PieceKind;
  readonly look: Look;
  readonly size: PieceSize;
  readonly placement: Placement;
}

export interface StoryText {
  readonly kicker: string;
  readonly title: string;
  readonly headline: string;
  readonly cta: string;
  readonly letterCount: number;
}

export interface SceneEdits {
  readonly mainYaw: number;
  readonly placements: readonly {
    readonly id: LetterId;
    readonly placement: Placement;
  }[];
  /** 서버에서 받은 자리(없으면 기본 자리)와 달라진 처음 조각만 담는다. */
  readonly scenery: readonly SceneryPlacement[];
}

export type ViewIndex = 0 | 1 | 2;

export interface VillageWorld {
  setMain(main: MainPiece): void;
  setLetters(letters: readonly SceneLetter[]): void;
  /** 목록의 key는 그 자리에, 목록에 없는 처음 조각은 기본 자리에 둔다. 모르는 key는 무시한다. */
  setScenery(scenery: readonly SceneryPlacement[]): void;
  setMode(mode: SceneMode): void;
  setMainBadge(label: string | null): void;
  setHereLabel(label: string): void;
  setPending(choice: PieceChoice | null): void;
  pendingPlacement(): Placement | null;
  commitPending(id: LetterId): void;
  turnSelected(deg: number): void;
  deselect(): void;
  clearHere(): void;
  edits(): SceneEdits;
  focus(id: LetterId): void;
  wind(): boolean;
  /** 내려다보기, 비스듬히, 하늘까지를 차례로 돌고 바뀐 시점의 순서(0~2)를 돌려준다. */
  nextView(): ViewIndex;
  shootStory(text: StoryText): HTMLCanvasElement;
  shootPhoto(): HTMLCanvasElement;
  dispose(): void;
}

export interface CatalogOption {
  readonly label: string;
  readonly value: LookValue;
}

export interface CatalogPart {
  readonly key: string;
  readonly label: string;
  readonly swatch: boolean;
  readonly options: readonly CatalogOption[];
  readonly pick: boolean;
}

export interface CatalogEntry {
  readonly name: string;
  readonly defaultLook: Look;
  readonly parts: readonly CatalogPart[];
}

export const PIECE_CATALOG: Readonly<Record<PieceKind | MainKind, CatalogEntry>>;
export const PALETTE_KINDS: readonly PieceKind[];

export function createVillageWorld(
  host: HTMLElement,
  events: SceneEvents,
): VillageWorld;
export function pieceThumb(
  kind: PieceKind | MainKind,
  look: Look | null,
  px: number,
): HTMLCanvasElement;
export function iconCanvas(name: 'letter' | 'plane', px: number): HTMLCanvasElement;
export function paperRedUrl(): string;
export function mosaicUrl(seed: number): string;
