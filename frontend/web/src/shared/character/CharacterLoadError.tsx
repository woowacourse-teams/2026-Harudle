import { css } from '@emotion/react';
import ActionButton from '../ActionButton';
import { theme } from '../../styles/theme';
import { CHARACTER_COPY } from './copy';

interface CharacterLoadErrorProps {
  readonly message: string;
  readonly onRetry: () => void;
}

/** 내 캐릭터 목록을 불러오지 못했을 때 목록과 편집 화면이 함께 쓰는 안내다. */
const CharacterLoadError = ({ message, onRetry }: CharacterLoadErrorProps) => (
  <div css={errorStyle} role="alert">
    <p>{message}</p>
    <ActionButton
      label={CHARACTER_COPY.retry}
      variant="secondary"
      onClick={onRetry}
    />
  </div>
);

export default CharacterLoadError;

const errorStyle = css`
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: ${theme.colors.foreground.critical};
  font-size: 14px;
  line-height: 22px;
`;
