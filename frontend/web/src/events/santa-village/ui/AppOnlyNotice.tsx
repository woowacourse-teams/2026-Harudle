import { css } from '@emotion/react';
import { APP_STORES, getAppStore } from '../../../shared/appStore';
import { SANTA_VILLAGE_COPY } from '../copy';
import { card, PAPER, primaryButton } from './paper';

const COPY = SANTA_VILLAGE_COPY.appOnly;

// 마을은 앱에서만 만든다. 스토어를 알 수 없는 기기에서는 두 스토어를 모두 보여 준다.
const AppOnlyNotice = () => {
  const store = getAppStore();
  const stores = store ? [store] : [APP_STORES.ios, APP_STORES.android];
  return (
    <section aria-labelledby="santa-app-only" css={noticeStyle}>
      <h2 id="santa-app-only">{COPY.heading}</h2>
      <p>{COPY.description}</p>
      {stores.map(({ platform, url }) => (
        <a key={platform} href={url} css={primaryButton}>
          {stores.length > 1 ? COPY.store[platform] : COPY.install}
        </a>
      ))}
    </section>
  );
};

export default AppOnlyNotice;

const noticeStyle = css`
  ${card};
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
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
