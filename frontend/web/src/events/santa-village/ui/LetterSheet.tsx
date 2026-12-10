import { css } from '@emotion/react';
import { useState } from 'react';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { Draft, DraftText } from '../flow/friendFlow';
import {
  dialogHeadStyle,
  PAPER,
  PaperDialog,
  paperButton,
  primaryButton,
} from './paper';

const COPY = SANTA_VILLAGE_COPY.sheet;
export const STORY_MAX = 300;
export const STORY_MIN = 10;
const NAME_MAX = 12;

interface LetterSheetProps {
  readonly open: boolean;
  readonly owner: string;
  readonly draft: Draft;
  // 로그인한 친구가 오늘 더 만들 수 있는 수다. 모르면 null이다.
  readonly remaining: number | null;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (text: DraftText) => void;
}

const LetterSheet = ({
  open,
  owner,
  draft,
  remaining,
  error,
  onClose,
  onSubmit,
}: LetterSheetProps) => {
  const [story, setStory] = useState(draft.story);
  const [senderName, setSenderName] = useState(draft.senderName);
  const [problem, setProblem] = useState<'storyLength' | 'senderName' | null>(
    null,
  );
  const message = problem ? SANTA_VILLAGE_COPY.error[problem] : error;

  return (
    <PaperDialog open={open} labelledBy="santa-sheet" onClose={onClose}>
      <form
        onSubmit={(event): void => {
          event.preventDefault();
          const next = { senderName: senderName.trim(), story: story.trim() };
          if (next.story.length < STORY_MIN) setProblem('storyLength');
          else if (next.senderName.length === 0) setProblem('senderName');
          else onSubmit(next);
        }}
      >
        <div css={dialogHeadStyle}>
          <h2 id="santa-sheet">{COPY.heading(owner)}</h2>
          <button type="button" css={paperButton} onClick={onClose}>
            {COPY.close}
          </button>
        </div>
        <div css={paperStyle}>
          <textarea
            value={story}
            maxLength={STORY_MAX}
            required
            autoFocus
            aria-label={COPY.story}
            placeholder={COPY.placeholder}
            onChange={(event): void => {
              setStory(event.target.value);
              setProblem(null);
            }}
          />
          <div css={signStyle}>
            <span aria-hidden="true">{COPY.from}</span>
            <input
              value={senderName}
              maxLength={NAME_MAX}
              required
              autoComplete="off"
              aria-label={COPY.name}
              placeholder={COPY.name}
              onChange={(event): void => {
                setSenderName(event.target.value);
                setProblem(null);
              }}
            />
            <small aria-hidden="true">{COPY.count(story.length)}</small>
          </div>
        </div>
        {message && (
          <p role="alert" css={errorStyle}>
            {message}
          </p>
        )}
        <button type="submit" css={[primaryButton, submitStyle]}>
          {COPY.submit}
        </button>
        {remaining !== null && (
          <p css={remainingStyle}>{COPY.remaining(remaining)}</p>
        )}
      </form>
    </PaperDialog>
  );
};

export default LetterSheet;

const paperStyle = css`
  padding: 6px 16px 12px;
  border-radius: 14px;
  background: ${PAPER.sheet};
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 4px 12px rgb(58 36 24 / 10%);
  &:focus-within {
    box-shadow:
      0 1px 0 ${PAPER.edge},
      0 4px 12px rgb(58 36 24 / 10%),
      0 0 0 2px rgb(192 57 47 / 28%);
  }
  & textarea {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 192px;
    padding: 0;
    border: 0;
    border-radius: 0;
    outline: none;
    resize: none;
    color: inherit;
    font: inherit;
    font-size: 15px;
    line-height: 32px;
    background: repeating-linear-gradient(
        transparent 0 31px,
        ${PAPER.line} 31px 32px
      )
      local;
  }
  & textarea::placeholder,
  & input::placeholder {
    color: ${PAPER.faint};
  }
`;

const signStyle = css`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  & span {
    font-weight: 800;
    color: ${PAPER.red};
  }
  & input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 2px;
    border: 0;
    border-bottom: 2px solid ${PAPER.line};
    border-radius: 0;
    outline: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 15px;
    font-weight: 700;
  }
  & input:focus {
    border-bottom-color: ${PAPER.red};
  }
  & small {
    flex: none;
    font-size: 12px;
    color: ${PAPER.faint};
  }
`;

const errorStyle = css`
  margin: 10px 0 0;
  font-size: 13px;
  color: ${PAPER.red};
`;

const submitStyle = css`
  width: 100%;
  height: 48px;
  margin-top: 14px;
  font-size: 16px;
`;

const remainingStyle = css`
  margin: 8px 0 0;
  font-size: 12.5px;
  color: ${PAPER.muted};
  text-align: center;
`;
