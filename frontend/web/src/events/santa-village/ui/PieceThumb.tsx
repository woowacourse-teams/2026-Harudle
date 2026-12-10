import { useCallback } from 'react';
import type { Look, MainKind, PieceKind } from '../api/types';
import { pieceThumb } from '../scene/engine/village';
import { PaperCanvas } from './paper';

interface PieceThumbProps {
  readonly kind: PieceKind | MainKind;
  readonly look: Look | null;
  readonly px: number;
}

// 같은 조각과 색이면 다시 찍지 않는다. 편지함을 넘길 때마다 종이 인쇄를 새로 하지 않게 한다.
const PieceThumb = ({ kind, look, px }: PieceThumbProps) => {
  const lookKey = JSON.stringify(look);
  const draw = useCallback(
    (): HTMLCanvasElement => pieceThumb(kind, look, px),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- look은 내용(lookKey)이 같으면 같은 그림이다
    [kind, lookKey, px],
  );
  return <PaperCanvas draw={draw} />;
};

export default PieceThumb;
