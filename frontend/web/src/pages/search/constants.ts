import { pickRandomItems } from './pickRandomItems';

const RECOMMEND_KEYWORDS = [
  '고양이',
  '비 오는 날',
  '위로받고 싶은 날',
  '강아지',
  '지하철',
  '카페',
  '퇴근길',
  '야근',
  '생일',
  '여행',
  '바다',
  '눈 오는 날',
  '운동',
  '맛있는 음식',
  '친구랑 수다',
  '혼자 있고 싶은 날',
  '잠이 안 오는 밤',
  '월요병',
  '설레는 날',
  '뿌듯한 하루',
] as const;

const RECOMMEND_COUNT = 3;

export const RECOMMEND = pickRandomItems(RECOMMEND_KEYWORDS, RECOMMEND_COUNT);

export const SEARCH_QUERY_KEY = 'q';

// 서버가 50자를 넘는 검색어를 거부한다.
export const SEARCH_QUERY_MAX_LENGTH = 50;
