import { css, keyframes } from '@emotion/react';
import { theme } from '../../styles/theme';

const CharacterChipListSkeleton = () => {
  return (
    <div
      css={chipListSkeletonStyle}
      aria-hidden="true"
      data-testid="character-chip-skeleton"
    >
      <span css={chipSkeletonStyle} />
      <span css={[chipSkeletonStyle, wideChipSkeletonStyle]} />
    </div>
  );
};

export default CharacterChipListSkeleton;

const shimmer = keyframes`
  to {
    background-position: -200% 0;
  }
`;

const chipListSkeletonStyle = css`
  display: flex;
  gap: 6px;
`;

const chipSkeletonStyle = css`
  flex: 0 0 48px;
  height: 26px;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    ${theme.colors.background.neutralWeak} 25%,
    ${theme.colors.background.brandWeak} 50%,
    ${theme.colors.background.neutralWeak} 75%
  );
  background-size: 200% 100%;
  animation: ${shimmer} 1.5s linear infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const wideChipSkeletonStyle = css`
  flex-basis: 60px;
`;
