import { css } from '@emotion/react';
import { SANTA_VILLAGE_COPY } from '../copy';
import { mosaicUrl } from '../scene/engine/village';
import { PAPER } from './paper';

type ComicProps =
  | { readonly open: false; readonly seed: number }
  | {
      readonly open: true;
      readonly imageUrl: string | null;
      readonly title: string;
    };

// 12월 25일 전에는 서버가 그림을 보내지 않으므로 뜻 없는 색 조각 네 칸을 보여 준다.
const Comic = (props: ComicProps) => {
  if (!props.open)
    return (
      <div
        role="img"
        aria-label={SANTA_VILLAGE_COPY.mailbox.sealedComic}
        css={mosaicStyle}
      >
        {[0, 1, 2, 3].map((cell) => (
          <div
            key={cell}
            style={{
              background: `url(${mosaicUrl(props.seed + cell * 13)}) center / cover`,
            }}
          />
        ))}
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

export const comicSeed = (letterId: string): number =>
  [...letterId].reduce(
    (sum, char): number => (sum * 31 + char.charCodeAt(0)) % 100_000,
    7,
  );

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

const mosaicStyle = css`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  max-width: 176px;
  padding: 4px;
  border-radius: 10px;
  background: ${PAPER.ink};
  & div {
    aspect-ratio: 1;
    border-radius: 6px;
    image-rendering: pixelated;
  }
`;
