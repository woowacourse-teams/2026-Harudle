import { css } from '@emotion/react';
import { SANTA_VILLAGE_COPY } from '../copy';
import { storeLinks } from './appStores';
import { card, PAPER, primaryButton } from './paper';

const COPY = SANTA_VILLAGE_COPY.appOnly;

const AppOnlyNotice = () => (
  <section aria-labelledby="santa-app-only" css={noticeStyle}>
    <h2 id="santa-app-only">{COPY.heading}</h2>
    <p>{COPY.description}</p>
    {storeLinks().map(({ platform, url, label }) => (
      <a key={platform} href={url} css={primaryButton}>
        {label}
      </a>
    ))}
  </section>
);

export default AppOnlyNotice;

const noticeStyle = css`
  ${card};
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom) + var(--village-cover, 0px));
  z-index: 12;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  width: min(520px, calc(100vw - 32px));
  padding: 18px;
  transform: translateX(-50%);
  & h2 {
    margin: 0;
    font-size: 18px;
  }
  & p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: ${PAPER.muted};
  }
  & a {
    display: grid;
    place-items: center;
    height: 48px;
    font-size: 16px;
    text-decoration: none;
  }
`;
