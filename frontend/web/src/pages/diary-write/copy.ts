export const DIARY_WRITE_COPY = {
  createAction: '네컷만화 만들기',
  questionLines: ['어떤 순간을', '네컷만화로 만들까요?'],
  guide: '함께한 순간도, 나만의 기억도 좋아요.',
  placeholder:
    '예) 모니터 앞에서 한참을 열띠게 토론했는데, 나중에 알고 보니 서로 전혀 다른 페이지를 보고 있어서 머쓱했다.',
  minLengthError: '10자 이상 적어주세요.',
  generationInProgress: '만들고 있는 네컷만화가 있어요',
  canMakeAfterGenerate: '완성되면 다른 순간도 네컷으로 남길 수 있어요.',
  characterTipEmpty:
    '자주 나오는 사람을 캐릭터로 등록하면 늘 같은 모습으로 그려요.',
  characterTipRegistered:
    '등록한 캐릭터의 이름이나 별칭을 적으면 같은 모습으로 그려요.',
  characterTipMentioned: '등장 캐릭터',
  characterRegister: '캐릭터 등록',
  characterManage: '캐릭터 관리',
  characterChips: '이 일기에 나올 등록 캐릭터',
} as const;
