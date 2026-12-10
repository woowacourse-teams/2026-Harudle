export const SANTA_VILLAGE_COPY = {
  ownerName: (nickname: string | null, mine: boolean): string =>
    nickname ?? (mine ? '나' : '친구'),
  title: (owner: string): string => `${owner}의 산타마을`,
  ownerFallback: '마을 주인',
  loading: '마을을 불러오는 중',
  home: '하루들로 돌아가기',
  create: {
    heading: '편지가 모이는 곳을 골라 주세요',
    description:
      '친구들의 네컷 편지가 여기에 모여요. 고른 뒤에 꾸밀 수 있어요.',
    kinds: '편지가 모이는 곳',
    start: '이 마을로 시작하기',
    done: '마을이 생겼어요. 링크를 공유해서 네컷 편지를 받아 보세요.',
  },
  appOnly: {
    heading: '산타마을은 하루들 앱에서 만들 수 있어요',
    description:
      '앱에서 마을을 만들고 링크를 공유하면, 친구들이 쓴 이야기가 네컷만화 편지로 쌓여요.',
    install: '하루들 앱 받기',
    store: { ios: 'App Store에서 받기', android: 'Google Play에서 받기' },
  },
  entry: {
    author: '하루들',
    category: '산타마을',
    meta: '이벤트',
    chip: '12월 25일 개봉',
    dDay: (dDay: number): string => `D-${dDay}`,
    title: '나만의 산타마을',
    invite: '친구들의 이야기가 네컷만화 편지로 쌓여요',
    create: '마을 만들기',
    createInApp: '앱에서 마을 만들기',
    newLetters: (count: number): string => `새 편지 ${count}통이 왔어요`,
    letters: (count: number): string => `편지 ${count}통이 쌓였어요`,
    noLetters: '마을 링크를 공유하면 편지가 쌓여요',
    opened: '네컷 편지가 열렸어요',
    checkMailbox: '편지함을 확인해 보세요',
    view: '내 산타마을 보기',
    band: {
      create: '산타마을 만들기',
      mine: '내 산타마을',
      newLetters: (count: number): string => `새 편지 ${count}통`,
      letters: (count: number): string => `편지 ${count}통`,
      opened: '편지가 열렸어요',
    },
    fold: '산타마을 카드 접기',
    unfold: '산타마을 카드 펼치기',
  },
  owner: {
    count: (count: number, dDay: number): string =>
      `네컷 편지 ${count}통 D-${dDay}`,
    openedCount: (count: number): string => `네컷 편지 ${count}통이 열렸어요`,
    editing: '옮길 조각을 눌러서 끌어 보세요.',
    edit: '마을 편집',
    editDone: '편집 끝',
    editStart: '조각을 눌러 옮기거나 돌려 보세요.',
    mainFixed: '편지가 모이는 곳은 옮길 수 없어요. 방향만 돌릴 수 있어요.',
    editSaved: '편집을 마쳤어요.',
    editSaving: '저장하는 중…',
    share: '내 마을 공유하기',
    newLetters: (count: number): string => `새 네컷 편지 ${count}통`,
    mailboxBadge: (count: number): string => `편지함 ${count}통`,
  },
  friend: {
    write: '네컷만화 편지 쓰기',
    hint: '편지를 쓰면 친구의 마을을 꾸며 줄 수 있어요',
    choose: '놓을 조각을 골라 주세요.',
    chooseWhileDrawing: '그리는 동안 조각을 골라 주세요.',
    chooseWhileSlow: '만화가 늦어지고 있어요. 조각을 고르며 기다려 주세요.',
    finishing: '산타가 만화를 마무리하고 있어요.',
    finishingSlow: '만화가 늦어지고 있어요. 다 그리면 바로 보낼게요.',
    place: '여기에 놓기',
    cancel: '취소',
    here: '↑ 여기에 놓였어요',
    started: '산타가 만화를 그리기 시작했어요.',
    mailboxOwnerOnly: '편지함은 마을 주인만 열 수 있어요.',
    closed: '편지를 받는 기간이 끝났어요.',
  },
  tools: {
    done: '완료',
    turnLeft: '왼쪽으로 돌리기',
    turnRight: '오른쪽으로 돌리기',
    turn: '방향',
    size: '크기',
    sizes: { SMALL: '소', MEDIUM: '중', LARGE: '대' },
    palette: '마을에 놓을 것',
  },
  sheet: {
    heading: (owner: string): string => `${owner}에게 네컷 편지 쓰기`,
    close: '닫기',
    story: '네컷만화로 만들 이야기',
    placeholder:
      '마을 주인에게 하고 싶은 말을 적어 주면, 산타클로스가 네컷만화로 만들어 줘요',
    from: 'From.',
    name: '내 이름',
    count: (length: number): string => `${length} / 300`,
    remaining: (count: number): string => `오늘 ${count}번 더 만들 수 있어요`,
    submit: '만화 그리기 시작',
  },
  join: {
    signup: {
      heading: '3초 만에 가입하고 보내요',
      description:
        '쓴 글은 그대로 남아 있어요.\n가입하면 바로 만화를 그리기 시작해요.',
      back: '글 고치러 돌아가기',
    },
    terms: {
      heading: '약관에 동의하고 보내요',
      description:
        '쓴 글은 그대로 남아 있어요.\n동의하면 바로 만화를 그리기 시작해요.',
      back: '글 고치러 돌아가기',
    },
    village: {
      heading: '약관에 동의하고 마을을 만들어요',
      description: '동의하면 바로 편지가 모이는 곳을 고를 수 있어요.',
      back: '홈으로 가기',
    },
    consent: {
      before: '계속하면 만 14세 이상이며 ',
      terms: '이용약관',
      and: '과 ',
      privacy: '개인정보처리방침',
      after: '에 동의하게 돼요',
    },
    login: '약관에 동의하고 계속하기',
  },
  notice: { close: '닫기' },
  stopped: { heading: '편지를 보내지 못했어요' },
  limit: {
    generation: {
      heading: '오늘은 네컷만화를 다 만들었어요',
      description: '내일 다시 써 주세요.',
    },
    dailyLetter: {
      heading: '오늘은 이 마을에 편지를 보냈어요',
      description:
        '같은 마을에는 하루에 한 통만 보낼 수 있어요. 내일 다시 보내 주세요.',
    },
    kept: '쓴 글은 내일까지 남겨 둘게요. 편지지를 다시 열면 이어서 쓸 수 있어요.',
  },
  leave: {
    heading: '편지를 보내기 전에 나갈까요?',
    description: '지금 나가면 이 편지는 보내지 못해요.',
    confirm: '나가기',
  },
  cancel: {
    heading: '편지 쓰기를 그만둘까요?',
    description: '이미 시작한 네컷만화는 오늘 횟수에서 빠져요.',
    keep: '계속 만들기',
    confirm: '그만두기',
  },
  santa: {
    drawing: '산타가 네컷만화를 그리고 있어요',
    done: '네컷만화를 다 그렸어요!',
    doneStep: '조각을 놓으면 편지와 함께 보내요',
    // 말풍선이 좁아 늘 두 줄이 되므로 문장 사이에서 줄을 바꾼다.
    slow: '평소보다 오래 걸리고 있어요.\n조금만 기다려 주세요',
    steps: [
      '이야기를 읽고 있어요',
      '네 장면을 고르고 있어요',
      '스케치하고 있어요',
      '색칠하고 마무리하고 있어요',
    ],
    step: (at: number, total: number, label: string): string =>
      `${at} / ${total} ${label}`,
  },
  sent: {
    heading: '네컷 편지를 보냈어요',
    description: (title: string, owner: string): string =>
      `"${title}" 네컷이 ${owner}의 마을에 놓였어요. 12월 25일에 ${owner}만 열어 볼 수 있어요.`,
    makeMine: '앱에서 내 마을 만들기',
    close: '마을 더 구경하기',
    comicAlt: (title: string): string => `${title} 네컷만화`,
  },
  letter: {
    title: (title: string | null): string => title ?? '제목 없는 네컷만화',
    whose: (sender: string, kind: string): string => `${sender}의 ${kind}`,
    ownerOnly: '네컷 편지는 마을 주인만 볼 수 있어요.',
  },
  mailbox: {
    heading: (owner: string, count: number): string =>
      `${owner}의 편지함 ${count}통`,
    close: '닫기',
    lock: (dDay: number): string => `12월 25일에 열려요 (D-${dDay})`,
    empty: '아직 받은 네컷 편지가 없어요. 친구에게 마을을 보여 주세요.',
    sealedLabel: (sender: string, kind: string): string =>
      `${sender}의 ${kind}, 마을에서 보기`,
    from: 'From.',
    newTag: '새 편지',
    seal: '25',
    goTo: '마을에서 보기',
    sealedComic: '아직 열리지 않은 네컷만화',
    comicMissing: '네컷만화를 불러오지 못했어요. 편지함을 다시 열어 주세요.',
  },
  share: {
    heading: '내 마을 공유하기',
    imageAlt: '공유할 내 산타마을 사진',
    making: '사진을 만들고 있어요',
    photoFailed: '사진을 만들지 못했어요',
    photo: '공유 사진 저장하기',
    link: '마을 링크 공유하기',
    copyLink: '마을 링크 복사하기',
    close: '닫기',
    savedWithLink:
      '사진을 저장하고 마을 링크를 복사했어요. 스토리에 올리고 링크를 붙여 보세요.',
    savedForStory: '사진을 저장했어요. 인스타그램에서 스토리로 올려 보세요.',
    copied: '마을 링크를 복사했어요. 친구에게 붙여넣어 보내 보세요.',
    copyFailed: '마을 링크를 복사하지 못했어요. 다시 시도해 주세요.',
    shareFailed: '공유하지 못했어요. 다시 시도해 주세요.',
    lines:
      '편지 한 통으로 내 마을을 꾸며 주세요\n산타가 네컷만화로 그려서 25일에 전해 줘요',
    story: {
      kicker: '하루들 크리스마스',
      headline: (count: number): string =>
        count
          ? `네컷만화 편지가 ${count}통 쌓였어요`
          : '첫 네컷만화 편지를 기다려요',
      cta: (count: number): string => `${count + 1}번째 편지 쓰러 가기`,
    },
  },
  fab: {
    photo: '사진 찍기',
    wind: '바람 불기',
    view: '시점 바꾸기',
    carol: '오르골 캐롤',
    views: ['위에서 내려다봐요', '비스듬히 봐요', '하늘까지 봐요'],
    photoSaved: '사진을 저장했어요.',
  },
  guide: {
    open: '안내',
    heading: '산타마을 안내',
    confirm: '확인',
    about: {
      heading: '산타마을은',
      items: [
        '친구들이 쓴 이야기가 네컷만화 편지가 되어 마을에 쌓여요.',
        '편지 한 통마다 친구가 고른 조각 하나가 마을에 놓여요.',
        '마을은 하루들 앱에서 만들고, 링크로 누구나 구경할 수 있어요.',
      ],
    },
    period: {
      heading: '기간',
      items: (lastDay: string, opensOn: string) => [
        `편지는 ${lastDay}까지 보낼 수 있어요.`,
        `${opensOn}에 편지가 열려요. 한국 시간 기준이에요.`,
        '기간이 끝나면 새 편지를 쓸 수 없어요.',
      ],
    },
    draw: {
      heading: '네컷만화 그리기',
      items: (storyMin: number, storyMax: number) => [
        {
          text: '이야기를 쓰면 산타가 네컷만화로 그려 줘요.',
          more: [`이야기는 ${storyMin}자 이상 ${storyMax}자까지 쓸 수 있어요.`],
        },
        {
          text: '사람이 몰리면 몇 분 걸릴 수 있어요.',
          more: ['그리는 동안 조각을 고르며 기다려 주세요.'],
        },
        {
          text: '만화 한 편마다 하루들의 오늘 생성 횟수가 한 번 줄어요.',
          more: [
            '그린 만화는 내 하루들 기록에도 남아요.',
            '횟수를 다 쓰면 쓴 글을 내일까지 남겨 둬요.',
          ],
        },
      ],
    },
    send: {
      heading: '편지 보내기',
      items: [
        '그리는 동안 조각을 골라 색, 크기, 방향을 정해 놓아요.',
        '처음 보낼 때 로그인해요. 쓴 글은 그대로 남아 있어요.',
        {
          text: '같은 마을에는 하루에 한 통만 보낼 수 있어요.',
          more: ['한국 시간 자정이 지나면 다시 보낼 수 있어요.'],
        },
      ],
    },
    receive: {
      heading: '편지 받기',
      items: (opensOn: string) => [
        {
          text: '편지가 모이는 곳을 누르면 편지함이 열려요.',
          more: [
            `${opensOn} 전에는 보낸 사람만 보여요.`,
            `${opensOn}부터 네컷만화를 한 장씩 넘겨 봐요.`,
          ],
        },
        '마을 하나에 편지를 300통까지 받을 수 있어요.',
        "'내 마을 공유하기'로 링크나 엽서 사진을 보내요.",
      ],
    },
    village: {
      heading: '마을 꾸미고 구경하기',
      items: [
        {
          text: "마을 주인은 '마을 편집'에서 조각을 옮기고 돌릴 수 있어요.",
          more: [
            '편지가 모이는 곳은 옮길 수 없고 방향만 돌려요.',
            '친구가 놓은 조각은 지울 수 없어요.',
          ],
        },
        {
          text: '조각을 누르면 접혔다가 다시 일어서요.',
          more: ['바람 단추를 누르면 모든 조각이 누웠다 일어서요.'],
        },
        '오전 6시부터 낮, 오후 6시부터 저녁, 오후 9시부터 밤이 돼요.',
        '음표 단추로 오르골 캐롤을 켜고 끌 수 있어요.',
      ],
    },
    notes: {
      heading: '알아 둘 점',
      items: [
        '네컷 편지는 마을 주인만 열어 볼 수 있어요.',
        '내 마을에는 편지를 보낼 수 없어요.',
        '만화 한 편은 한 마을에만 보낼 수 있어요.',
        '보낸 사람이 일기를 지우면 그 편지도 마을에서 사라져요.',
      ],
    },
  },
  error: {
    request: '산타마을 요청을 처리하지 못했어요. 다시 시도해 주세요.',
    response: '산타마을 정보를 읽지 못했어요. 다시 시도해 주세요.',
    notFound: '마을을 찾을 수 없어요. 링크를 다시 확인해 주세요.',
    load: '마을을 불러오지 못했어요.',
    retry: '다시 시도',
    generation: '네컷만화를 그리지 못했어요. 다시 써 주세요.',
    send: '편지를 보내지 못했어요. 다시 놓아 주세요.',
    save: '편집한 내용을 저장하지 못했어요.',
    photoSave: '사진을 저장하지 못했어요. 다시 시도해 주세요.',
    storyLength: '10자 이상 적어 주세요.',
    senderName: '보내는 사람 이름을 적어 주세요.',
    codes: {
      SANTA_VILLAGE_NOT_FOUND:
        '마을을 찾을 수 없어요. 링크를 다시 확인해 주세요.',
      SANTA_VILLAGE_ALREADY_EXISTS: '이미 만든 마을이 있어요.',
      SANTA_VILLAGE_LETTER_NOT_FOUND:
        '이 마을에 없는 조각이 섞여 있어요. 마을을 다시 불러와 주세요.',
      SANTA_VILLAGE_COMIC_NOT_READY:
        '네컷만화가 아직 다 그려지지 않았어요. 잠시 뒤에 다시 보내 주세요.',
      SANTA_VILLAGE_OWN_VILLAGE: '내 마을에는 편지를 보낼 수 없어요.',
      SANTA_VILLAGE_CLOSED: '편지를 받는 기간이 끝났어요.',
      SANTA_VILLAGE_FULL: '이 마을은 편지가 가득 찼어요.',
      SANTA_VILLAGE_COMIC_ALREADY_SENT:
        '이 네컷만화는 이미 다른 마을에 보냈어요. 새 이야기를 써 주세요.',
      SANTA_VILLAGE_BLOCKED: '지금은 이 마을에 편지를 보낼 수 없어요.',
      SANTA_VILLAGE_DAILY_LETTER_LIMIT:
        '같은 마을에는 하루에 한 통만 보낼 수 있어요. 내일 다시 보내 주세요.',
      VALIDATION_ERROR: '보낼 내용을 다시 확인해 주세요.',
    },
  },
} as const;
