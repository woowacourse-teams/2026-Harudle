import { css } from '@emotion/react';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import closeIcon from '../../assets/icons/bottom-sheet-close.svg';
import Modal, { type ModalHandle } from '../../shared/Modal';
import { theme } from '../../styles/theme';
import RelationshipMemberList from './RelationshipMemberList';
import type { MemberProfile, RelationshipList } from './profileApi';
import { PROFILE_PAGE_COPY } from './copy';

export interface RelationshipModalHandle {
  readonly open: (list: RelationshipList) => void;
}

interface ProfileRelationshipModalProps extends Pick<
  MemberProfile,
  'nickname' | 'followerCount' | 'followingCount'
> {
  readonly userId: string;
  readonly viewerId: string;
  readonly ref: Ref<RelationshipModalHandle>;
}

const ProfileRelationshipModal = ({
  nickname,
  followerCount,
  followingCount,
  userId,
  viewerId,
  ref,
}: ProfileRelationshipModalProps) => {
  const modalRef = useRef<ModalHandle>(null);
  // 처음 열기 전에는 목록을 요청하지 않는다.
  const [list, setList] = useState<RelationshipList | null>(null);
  // 닫아도 목록이 남아 있으므로 열 때마다 목록을 새로 만들어 최신 목록을 받는다.
  const [openCount, setOpenCount] = useState(0);

  useImperativeHandle(
    ref,
    (): RelationshipModalHandle => ({
      open: (next): void => {
        setList(next);
        setOpenCount((previous): number => previous + 1);
        modalRef.current?.open();
      },
    }),
    [],
  );

  const choices: readonly {
    readonly id: RelationshipList;
    readonly label: string;
  }[] = [
    {
      id: 'followers',
      label: `${PROFILE_PAGE_COPY.followers} ${followerCount}`,
    },
    {
      id: 'following',
      label: `${PROFILE_PAGE_COPY.following} ${followingCount}`,
    },
  ];

  return (
    <Modal
      ref={modalRef}
      css={modalStyle}
      title={PROFILE_PAGE_COPY.relationships(nickname)}
    >
      <header css={headerStyle}>
        <div
          css={switchStyle}
          role="group"
          aria-label={PROFILE_PAGE_COPY.relationshipLists}
        >
          {choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={list === choice.id}
              onClick={(): void => setList(choice.id)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          css={closeStyle}
          aria-label={PROFILE_PAGE_COPY.close}
          onClick={(): void => modalRef.current?.close()}
        >
          <span css={closeIconStyle} />
        </button>
      </header>
      {list !== null && (
        // 목록을 바꾸거나 모달을 다시 열면 스크롤 위치와 함께 새로 불러온다.
        <div key={`${list}-${openCount}`} css={membersStyle}>
          <RelationshipMemberList
            userId={userId}
            viewerId={viewerId}
            list={list}
          />
        </div>
      )}
    </Modal>
  );
};

export default ProfileRelationshipModal;

// 공통 Modal의 제목은 스크린 리더에만 남기고, 목록 전환 버튼이 화면의 제목 역할을 한다.
const modalStyle = css`
  & > div {
    padding: 0;
  }
  & > div > h2 {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  & > div > div {
    color: ${theme.colors.foreground.neutral};
  }
`;

const headerStyle = css`
  display: flex;
  align-items: center;
  padding: 4px 8px 0;
  border-bottom: 1px solid ${theme.colors.stroke.divider};
`;

const switchStyle = css`
  display: flex;
  flex: 1;
  min-width: 0;
  button {
    position: relative;
    height: 48px;
    padding: 0 12px;
    border: 0;
    background: none;
    color: ${theme.colors.foreground.neutralMuted};
    font-size: 15px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    color: ${theme.colors.foreground.neutral};
    font-weight: 750;
  }
  button[aria-pressed='true']::after {
    position: absolute;
    right: 12px;
    bottom: -1px;
    left: 12px;
    height: 3px;
    border-radius: 4px 4px 0 0;
    background: ${theme.colors.background.brandStrong};
    content: '';
  }
`;

const closeStyle = css`
  display: grid;
  width: 40px;
  height: 40px;
  border: 0;
  background: none;
  place-items: center;
  cursor: pointer;
`;

const closeIconStyle = css`
  display: block;
  width: 18px;
  height: 18px;
  background-color: ${theme.colors.foreground.neutral};
  mask: url(${closeIcon}) center / contain no-repeat;
`;

const membersStyle = css`
  height: min(392px, 52dvh);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: ${theme.colors.background.scrollbarThumb} transparent;
`;
