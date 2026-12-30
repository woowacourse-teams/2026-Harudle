import { css } from '@emotion/react';
import type { MainKind, PieceKind } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { pieceThumb } from '../scene/engine/village';
import { PAPER, PaperCanvas } from './paper';

type ComicProps =
  | { readonly open: false }
  | {
      readonly open: true;
      readonly imageUrl: string | null;
      readonly title: string;
    };

// 종이 조각 인쇄는 카드를 열 때 멈칫할 만큼 오래 걸린다. 네 조각은 늘 같으므로 처음 한 번만 찍고 그 뒤로는 복사한다.
const sealedPiece = (kind: PieceKind | MainKind) => {
  let printed: HTMLCanvasElement | null = null;
  return (): HTMLCanvasElement => {
    printed ??= pieceThumb(kind, null, 140);
    const copy = document.createElement('canvas');
    copy.width = printed.width;
    copy.height = printed.height;
    copy.getContext('2d')?.drawImage(printed, 0, 0);
    return copy;
  };
};

const SEALED_CELLS = [
  { kind: 'santa', paper: '#fbf3e2', draw: sealedPiece('santa') },
  { kind: 'tree', paper: '#f7e1dc', draw: sealedPiece('tree') },
  { kind: 'reindeer', paper: '#e2eedf', draw: sealedPiece('reindeer') },
  { kind: 'snowman', paper: '#e1e6f2', draw: sealedPiece('snowman') },
] as const;

// 12월 25일 전에는 서버가 그림을 보내지 않으므로 마을 조각 네 개를 봉인한 네컷으로 보여 준다.
const Comic = (props: ComicProps) => {
  if (!props.open)
    return (
      <div
        role="img"
        aria-label={SANTA_VILLAGE_COPY.mailbox.sealedComic}
        css={sealedStyle}
      >
        {SEALED_CELLS.map(({ kind, paper, draw }) => (
          <div key={kind} style={{ background: paper }}>
            <PaperCanvas draw={draw} />
          </div>
        ))}
        <i>{SANTA_VILLAGE_COPY.mailbox.seal}</i>
      </div>
    );
  if (props.imageUrl === null)
    return <p css={missingStyle}>{SANTA_VILLAGE_COPY.mailbox.comicMissing}</p>;
  return (
    <img
      src={props.imageUrl}
      alt={SANTA_VILLAGE_COPY.sent.comicAlt(props.title)}
      css={imageStyle}
    />
  );
};

export default Comic;

const imageStyle = css`
  display: block;
  width: 100%;
  border-radius: 10px;
  box-shadow: 0 1px 0 ${PAPER.edge};
`;

const missingStyle = css`
  margin: 0;
  padding: 28px 16px;
  border-radius: 10px;
  background: ${PAPER.tan};
  color: ${PAPER.muted};
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
`;

const sealedStyle = css`
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  max-width: 176px;
  padding: 4px;
  border-radius: 10px;
  background: ${PAPER.ink};
  & > div {
    position: relative;
    aspect-ratio: 1;
    border-radius: 6px;
  }
  /* 칸 크기를 그림이 아니라 칸 폭으로 정하려고 그림 자리를 칸에 겹쳐 둔다. */
  & > div > span {
    position: absolute;
    inset: 0;
  }
  & canvas {
    width: auto;
    height: auto;
    max-width: 64%;
    max-height: 64%;
    filter: drop-shadow(0 1px 1px rgb(58 36 24 / 25%));
  }
  & i {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    margin: -15px 0 0 -15px;
    border-radius: 50%;
    color: #fbe9d8;
    font-size: 11px;
    font-style: normal;
    font-weight: 800;
    background: radial-gradient(circle at 35% 30%, #d9534a, #a82a24);
    box-shadow:
      0 2px 4px rgb(58 20 16 / 40%),
      inset 0 0 0 2.5px rgb(143 42 38 / 55%);
  }
`;
