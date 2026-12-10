import { css, keyframes } from '@emotion/react';
import { useEffect, useRef, useState } from 'react';
import type { MainKind, PieceKind, Village } from '../api/types';
import { SANTA_VILLAGE_COPY } from '../copy';
import { STORY_MAX, STORY_MIN } from './LetterSheet';
import { bigButton, glass, PAPER } from './paper';
import PieceThumb from './PieceThumb';

const COPY = SANTA_VILLAGE_COPY.guide;

// 화면의 이름표가 이 단추 앞에서 줄어들도록 VillageScreen이 이 폭만큼 비워 둔다.
export const GUIDE_BUTTON_WIDTH = 54;

type GuideItem =
  string | { readonly text: string; readonly more: readonly string[] };

interface GuideSection {
  readonly heading: string;
  readonly thumb: PieceKind | MainKind;
  readonly items: readonly GuideItem[];
}

// 날짜는 서버가 정한 개봉, 마감 시각을 따른다. 개봉 시각처럼 한국 시간으로 읽는다.
const KST_DAY = new Intl.DateTimeFormat('ko-KR', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Seoul',
});

const guideSections = (
  village: Village,
  owner: boolean,
): readonly GuideSection[] => {
  // 마감은 다음 날 0시라서 그 바로 앞의 날짜가 편지를 보낼 수 있는 마지막 날이다.
  const lastDay = KST_DAY.format(Date.parse(village.closesAt) - 1);
  const opensOn = KST_DAY.format(Date.parse(village.opensAt));
  const send: GuideSection = {
    heading: COPY.send.heading,
    thumb: 'mailbox',
    items: COPY.send.items,
  };
  const receive: GuideSection = {
    heading: COPY.receive.heading,
    thumb: 'tree',
    items: COPY.receive.items(opensOn),
  };
  return [
    { heading: COPY.about.heading, thumb: 'santa', items: COPY.about.items },
    {
      heading: COPY.draw.heading,
      thumb: 'workshop',
      items: COPY.draw.items(STORY_MIN, STORY_MAX),
    },
    {
      heading: COPY.period.heading,
      thumb: 'gifts',
      items: COPY.period.items(lastDay, opensOn),
    },
    // 내용은 같고, 지금 화면의 사람이 하는 일을 먼저 보여 준다.
    ...(owner ? [receive, send] : [send, receive]),
    {
      heading: COPY.village.heading,
      thumb: 'cabin',
      items: COPY.village.items,
    },
    { heading: COPY.notes.heading, thumb: 'sign', items: COPY.notes.items },
  ];
};

interface GuideSheetProps {
  readonly village: Village;
  readonly owner: boolean;
}

// PaperDialog는 가운데에 뜨는 창이라, 아래에 붙고 바깥을 누르면 닫히는 이 창은 따로 연다.
const GuideSheet = ({ village, owner }: GuideSheetProps) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect((): void => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // 그대로 두면 스크롤되는 본문이 초점을 받아 테두리가 그려진다. 제목부터 읽히게 제목에 둔다.
      headingRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const close = (): void => setOpen(false);

  return (
    <>
      <button
        type="button"
        css={openStyle}
        aria-haspopup="dialog"
        onClick={(): void => setOpen(true)}
      >
        <span>{COPY.open}</span>
      </button>
      <dialog
        ref={ref}
        aria-labelledby="santa-guide"
        css={sheetStyle}
        onCancel={(event): void => {
          event.preventDefault();
          close();
        }}
        // 창의 내용이 창을 꽉 채워서, 창 자신이 눌렸으면 바깥(뒤 배경)을 누른 것이다.
        onClick={(event): void => {
          if (event.target === event.currentTarget) close();
        }}
      >
        {open && (
          <div css={innerStyle}>
            <span css={handleStyle} aria-hidden="true" />
            <h2 id="santa-guide" ref={headingRef} tabIndex={-1}>
              {COPY.heading}
            </h2>
            <div css={bodyStyle}>
              {guideSections(village, owner).map((section) => (
                <section key={section.heading}>
                  <h3>
                    <PieceThumb kind={section.thumb} look={null} px={72} />
                    {section.heading}
                  </h3>
                  <ul>
                    {section.items.map((item) =>
                      typeof item === 'string' ? (
                        <li key={item}>{item}</li>
                      ) : (
                        <li key={item.text}>
                          {item.text}
                          <ul>
                            {item.more.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </li>
                      ),
                    )}
                  </ul>
                </section>
              ))}
            </div>
            <div css={footStyle}>
              <button
                type="button"
                css={[bigButton, confirmStyle]}
                onClick={close}
              >
                {COPY.confirm}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
};

export default GuideSheet;

const openStyle = css`
  appearance: none;
  position: fixed;
  /* 누르는 자리는 44px로 두고, 보이는 알약은 왼쪽 이름표 줄(42px)의 가운데에 맞춘다. */
  top: calc(15px + env(safe-area-inset-top));
  right: 16px;
  z-index: 6;
  display: grid;
  place-items: center;
  width: ${GUIDE_BUTTON_WIDTH}px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: ${PAPER.ink};
  font: inherit;
  cursor: pointer;
  & span {
    ${glass};
    box-sizing: border-box;
    display: grid;
    place-items: center;
    width: 100%;
    height: 32px;
    border-radius: 16px;
    font-size: 13.5px;
    font-weight: 700;
    transition: transform 0.12s;
  }
  &:active span {
    transform: scale(0.94);
  }
  &:focus-visible {
    outline: none;
  }
  &:focus-visible span {
    outline: 3px solid #3d5fc4;
    outline-offset: 2px;
  }
`;

const slideUp = keyframes`
  from {
    transform: translateY(calc(100% + 24px));
  }
`;

const fadeIn = keyframes`
  from {
    opacity: 0;
  }
`;

const sheetStyle = css`
  box-sizing: border-box;
  position: fixed;
  /* 화면 아래가 가려졌으면 보이는 영역 아래에 붙인다. */
  inset: auto 0
    calc(8px + env(safe-area-inset-bottom) + var(--village-cover, 0px));
  width: min(440px, calc(100vw - 16px));
  max-width: none;
  height: auto;
  max-height: calc(80vh - var(--village-cover, 0px));
  margin: 0 auto;
  padding: 0;
  border: 0;
  border-radius: 24px;
  overflow: hidden;
  background: ${PAPER.card};
  color: ${PAPER.ink};
  font-family: ${PAPER.font};
  font-size: 14.5px;
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 18px 48px rgb(20 26 60 / 38%);
  &[open] {
    display: flex;
    flex-direction: column;
    animation: ${slideUp} 0.26s cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  &::backdrop {
    background: rgb(20 26 60 / 32%);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    animation: ${fadeIn} 0.2s ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    &[open],
    &::backdrop {
      animation: none;
    }
  }
`;

const innerStyle = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  & h2 {
    flex: none;
    margin: 0 22px;
    padding: 6px 0 12px;
    /* 꿰맨 종이처럼 제목 아래에 점선을 둔다. 본문이 이 선 밑으로 스크롤된다. */
    border-bottom: 2px dashed ${PAPER.edge};
    font-size: 19px;
    font-weight: 800;
    letter-spacing: -0.01em;
    outline: none;
  }
`;

const handleStyle = css`
  flex: none;
  width: 40px;
  height: 5px;
  margin: 10px auto 4px;
  border-radius: 3px;
  background: ${PAPER.edge};
`;

const bodyStyle = css`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 22px 36px;
  & section + section {
    margin-top: 22px;
  }
  & h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 800;
  }
  /* 조각마다 폭이 달라도 소제목 글이 같은 자리에서 시작하게 그림 칸의 폭을 정한다. */
  & h3 > span {
    width: 34px;
  }
  & h3 canvas {
    max-width: 34px;
    height: auto;
    max-height: 30px;
    transform: rotate(-6deg);
    filter: drop-shadow(1px 2px 1px rgb(58 36 24 / 25%));
  }
  & ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  & li {
    position: relative;
    padding-left: 16px;
    line-height: 1.55;
    word-break: keep-all;
  }
  & li::before {
    content: '';
    position: absolute;
    top: 0.62em;
    left: 3px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${PAPER.red};
  }
  & li ul {
    gap: 4px;
    margin-top: 4px;
  }
  & li li {
    color: ${PAPER.muted};
    font-size: 13.5px;
  }
  & li li::before {
    top: 0.66em;
    box-sizing: border-box;
    width: 5px;
    height: 5px;
    border: 1.5px solid ${PAPER.faint};
    background: none;
  }
`;

const footStyle = css`
  position: relative;
  flex: none;
  padding: 6px 16px 16px;
  /* 본문이 단추 뒤로 넘어갈 때 옅게 사라지게 한다. */
  &::before {
    content: '';
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: 32px;
    background: linear-gradient(rgb(246 239 226 / 0%), ${PAPER.card});
    pointer-events: none;
  }
`;

const confirmStyle = css`
  width: 100%;
  height: 56px;
  font-size: 18px;
`;
