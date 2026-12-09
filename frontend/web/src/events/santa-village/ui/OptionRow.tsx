import { css } from '@emotion/react';
import type { LookValue } from '../api/types';
import type { CatalogOption } from '../scene/engine/village';
import { PAPER } from './paper';

interface OptionRowProps {
  readonly label: string;
  readonly swatch: boolean;
  readonly options: readonly CatalogOption[];
  readonly selected: LookValue | undefined;
  readonly onChoose: (value: LookValue) => void;
}

// 색은 견본 동그라미로, 나머지 선택은 글자 단추로 한 줄에 늘어놓는다.
const OptionRow = ({
  label,
  swatch,
  options,
  selected,
  onChoose,
}: OptionRowProps) => (
  <div role="group" aria-label={label} css={rowStyle}>
    <span>{label}</span>
    {options.map((option) => (
      <button
        key={String(option.value)}
        type="button"
        aria-pressed={option.value === selected}
        aria-label={swatch ? option.label : undefined}
        title={swatch ? option.label : undefined}
        css={[optionStyle, swatch && swatchStyle]}
        style={
          swatch && typeof option.value === 'string'
            ? { background: option.value }
            : undefined
        }
        onClick={(): void => onChoose(option.value)}
      >
        {swatch ? null : option.label}
      </button>
    ))}
  </div>
);

export default OptionRow;

const rowStyle = css`
  display: flex;
  flex: none;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  & > span {
    flex: none;
    min-width: 0;
    font-size: 12px;
    color: ${PAPER.muted};
  }
`;

const optionStyle = css`
  appearance: none;
  flex: 0 0 auto;
  height: 28px;
  min-width: 28px;
  padding: 0 10px;
  border: 2px solid transparent;
  border-radius: 15px;
  background: ${PAPER.card};
  color: ${PAPER.ink};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  &[aria-pressed='true'] {
    background: ${PAPER.ink};
    color: ${PAPER.cream};
    border-color: ${PAPER.ink};
  }
`;

const swatchStyle = css`
  width: 28px;
  padding: 0;
  &[aria-pressed='true'] {
    border-color: ${PAPER.cream};
    box-shadow: 0 0 0 2px ${PAPER.ink};
  }
`;
