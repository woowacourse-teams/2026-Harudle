# 산타마을 크리스마스 이벤트 기획

2026-12-09 기준 기획이다. 프로토타입은 `Harudle/prototypes/santa-village-final/`에 있다. 프로토타입은 버릴 코드이고, 이 문서의 계약이 FE와 BE의 기준이다.

## 한 줄 요약

주인이 앱에서 종이 공예 마을을 만들고 링크를 공유한다. 친구는 웹에서 이야기를 쓰고 가입한다. 이야기는 네컷만화가 되고, 친구가 고른 조각 하나가 주인의 마을에 선다. 주인은 12월 25일에 네컷만화 편지를 모두 연다.

## 누가 무엇을 하나

| 사람 | 하는 일 |
| --- | --- |
| 마을 주인 | 하루들 앱에서 마을을 만든다. 편지가 모이는 곳 다섯 가지(트리, 눈사람, 우체통, 테디베어, 산타) 중 하나를 고르고 꾸민다. 링크와 엽서 사진을 공유한다. 12월 25일 전에는 보낸 사람만 보고, 25일부터 만화와 제목을 본다. |
| 친구 | 링크로 마을에 들어온다. 이야기를 쓰고, 처음 보낼 때 가입한다. 만화가 그려지는 동안 조각을 고르고 색, 크기, 방향을 정해 놓는다. |
| 아무나 | 링크로 마을을 구경한다. 편지 내용은 볼 수 없다. |

## 흐름

### 주인

1. 앱에서 `/village/new`를 연다. 이미 마을이 있으면 `/village/{villageId}`로 간다.
2. 편지가 모이는 곳을 고르고 꾸민 뒤 "이 마을로 시작하기"를 누른다. 마을이 만들어진다.
3. "내 마을 공유하기"로 엽서 사진을 SNS에 올리거나 링크를 복사한다.
4. "마을 편집"에서 편지가 모이는 곳의 방향을 돌리고, 친구가 놓은 조각을 옮기거나 돌린다. 친구 조각은 지울 수 없다.
5. 편지가 모이는 곳을 누르면 편지함이 열린다. 25일 전에는 봉한 봉투만 보이고, 25일부터 만화를 한 장씩 넘겨 본다.

웹 브라우저(앱 밖)에서 `/village/new`를 열면 만들기 대신 앱 설치 안내를 보여 준다.

### 친구

1. `/village/{villageId}`를 연다. 로그인하지 않아도 마을이 보인다.
2. "네컷만화 편지 쓰기"를 누르고 이야기와 이름(From.)을 쓴다.
3. 로그인하지 않았으면 가입 화면으로 간다. 쓴 글은 브라우저에 남겨 두고, 로그인 뒤 마을로 돌아와 이어서 진행한다.
4. 이야기로 하루들 네컷만화 생성을 시작한다. 기존 `POST /api/v1/diaries`를 그대로 쓴다. 만화는 친구의 하루들 기록에도 남고, 하루 생성 횟수를 쓴다.
5. 그리는 동안 화면 구석의 산타가 진행 단계를 알려 준다. 친구는 조각을 고르고 색, 크기, 방향을 정해 자리를 잡는다.
6. 만화가 다 그려지고 조각도 놓였으면 편지를 보낸다. 친구에게는 방금 만든 만화와 "앱에서 내 마을 만들기"를 보여 준다.

## API 계약

공통 사항은 다음과 같다.

- 오류 응답은 기존과 같은 RFC 7807 `ProblemDetail`이고 `code` 필드로 구분한다.
- 시각은 ISO 8601 문자열이다.
- `villageId`, `letterId`는 UUID 문자열이다.
- 개봉 시각 `opensAt`은 `2026-12-25T00:00:00+09:00`, 편지 마감 `closesAt`은 `2026-12-26T00:00:00+09:00`이다. 서버 환경 변수 `HARUDLE_SANTA_VILLAGE_OPENS_AT`, `HARUDLE_SANTA_VILLAGE_CLOSES_AT`으로 바꿀 수 있다. 개봉 시각이 마감 시각보다 앞서지 않으면 서버가 시작하지 않는다.
- 친구가 일기를 지우면 그 편지는 보낸 적 없는 편지처럼 사라진다. 마을의 `pieces`와 `letterCount`, 편지함, 조각 옮기기, 300통 상한과 하루 한 통 제한 계산에서 모두 빠진다.

### 자료 모양

```ts
type MainKind = 'tree' | 'snowman' | 'mailbox' | 'teddy' | 'santa';

type PieceKind =
  | 'cabin' | 'cottage' | 'workshop' | 'gingerhouse'
  | 'tree' | 'fir' | 'snowman' | 'lamp' | 'gifts' | 'reindeer' | 'santa' | 'sleigh'
  | 'fence' | 'sign' | 'drift' | 'teddy' | 'gingerbread' | 'horse' | 'well' | 'globe'
  | 'cake' | 'chimney' | 'candycane' | 'cocoa' | 'cat' | 'dog' | 'penguin' | 'lollipop';

// 부분별 색과 선택. 키는 영문 소문자 1~12자, 값은 16자 이하 문자열, 불리언, 숫자. 최대 6개.
type Look = Record<string, string | boolean | number>;

type PieceSize = 'SMALL' | 'MEDIUM' | 'LARGE';   // 0.8배, 1배, 1.3배

interface Placement { x: number; z: number; yaw: number }   // x -36~36, z -40~16, yaw -π~π. 세 값 모두 필수

interface MainPiece { kind: MainKind; look: Look; yaw: number }

interface VillagePiece {
  letterId: string;
  senderName: string;
  kind: PieceKind;
  look: Look;
  size: PieceSize;
  placement: Placement;
}

// 주인이 옮긴 처음 조각. key는 ^[a-z][a-z0-9-]{0,23}$
interface SceneryPiece { key: string; placement: Placement }
```

처음 조각(기본 풍경: 집, 가로등, 울타리, 산타, 썰매, 표지판, 전나무, 눈 더미)이 무엇이고 기본 자리가 어디인지는 FE만 안다. 서버는 주인이 옮긴 조각의 자리만 조각 열쇠(`key`)별로 저장하고, 어떤 열쇠가 실제 조각인지는 따지지 않는다. FE는 `scenery`에 없는 열쇠의 조각을 기본 자리에 그리고, 모르는 열쇠는 무시한다. FE가 쓰는 열쇠는 `cabin-1`, `workshop`, `cottage`, `cabin-2`, `lamp-1`, `lamp-2`, `sign`, `santa`, `sleigh`, `fence`, `fir-1`, `fir-2`, `fir-3`, `drift-1`, `drift-2`다. 편지가 모이는 곳은 지금처럼 자리가 고정이고 `main.yaw`로 방향만 돌린다.

### 마을 보기 (공개)

`GET /api/v1/public/santa-villages/{villageId}`

로그인 없이 부른다. 토큰을 보내지 않는다.

```json
{
  "villageId": "…",
  "ownerNickname": "연준",
  "main": { "kind": "teddy", "look": { "main": "#a8703f" }, "yaw": 0.22 },
  "pieces": [ { "letterId": "…", "senderName": "유나", "kind": "snowman", "look": {}, "size": "MEDIUM", "placement": { "x": -8, "z": -1.5, "yaw": 0 } } ],
  "scenery": [ { "key": "fence", "placement": { "x": -8.2, "z": 0.6, "yaw": 0.4 } } ],
  "letterCount": 4,
  "opensAt": "2026-12-25T00:00:00+09:00",
  "closesAt": "2026-12-26T00:00:00+09:00"
}
```

없으면 404 `SANTA_VILLAGE_NOT_FOUND`. 주인의 공개 닉네임이 아직 없으면 `ownerNickname`은 `null`이다. `scenery`는 항상 있고 `key` 오름차순이다. 주인이 처음 조각을 옮긴 적이 없으면 빈 배열이다.

### 내 마을 (주인)

- `GET /api/v1/santa-villages/me`: 위와 같은 모양. 없으면 404 `SANTA_VILLAGE_NOT_FOUND`.
- `POST /api/v1/santa-villages`: 본문 `{ "main": MainPiece }`. 201과 마을을 돌려준다. 이미 있으면 409 `SANTA_VILLAGE_ALREADY_EXISTS`. 한 회원에 마을 하나다.
- `PATCH /api/v1/santa-villages/me`: 본문 `{ "main"?: MainPiece, "placements"?: [{ "letterId", "placement" }], "scenery"?: SceneryPiece[] }`. 편지가 모이는 곳을 바꾸거나 친구 조각과 처음 조각을 옮긴다. 200과 바뀐 마을(`scenery` 포함)을 돌려준다. 세 값을 한 트랜잭션으로 모두 적용하거나 모두 적용하지 않는다. 다른 마을의 `letterId`나 친구가 일기를 지운 편지가 섞이면 400 `SANTA_VILLAGE_LETTER_NOT_FOUND`이고 아무것도 바꾸지 않는다.
  - `scenery`는 보낸 `key`의 자리만 저장한다. 있으면 덮어쓰고 없으면 새로 두며, 보내지 않은 `key`는 그대로 둔다. 같은 `key`가 여러 번 오면 마지막 것을 쓴다. 저장한 `key`를 지우는 요청은 없다.
  - 한 요청의 `scenery`는 32개 이하이고, 저장한 뒤 한 마을의 서로 다른 `key`도 32개 이하다. `key` 형식, `placement` 범위(친구 조각과 같은 `Placement` 규칙), 개수를 어기면 400 `VALIDATION_ERROR`이고 아무것도 바꾸지 않는다.

### 편지 보내기 (친구)

`POST /api/v1/santa-villages/{villageId}/letters`

```json
{
  "senderName": "유나",
  "generationId": "…",
  "piece": { "kind": "snowman", "look": { "main": "#2f6d4f" }, "size": "LARGE", "placement": { "x": -8, "z": -1.5, "yaw": 0.3 } }
}
```

- `senderName`은 1~12자다.
- `generationId`는 보내는 사람의 생성이어야 하고 `SUCCEEDED`여야 한다. 아니면 409 `SANTA_VILLAGE_COMIC_NOT_READY`.
- 자기 마을에는 보낼 수 없다. 403 `SANTA_VILLAGE_OWN_VILLAGE`.
- 주인과 보내는 사람 중 한 명이라도 상대를 차단했으면 403 `SANTA_VILLAGE_BLOCKED`. 피드 반응과 팔로우처럼 차단 방향을 가리지 않는다. 같은 `generationId`로 다시 보내도 거절한다. 안내 문구는 차단 사실을 드러내지 않는다.
- 마감 뒤에는 409 `SANTA_VILLAGE_CLOSED`.
- 한 마을의 편지는 300통까지다. 넘으면 409 `SANTA_VILLAGE_FULL`. 친구가 일기를 지운 편지는 세지 않는다.
- 한 사람은 같은 마을에 하루 한 통만 보낸다. 하루는 한국 시간(Asia/Seoul)의 달력 하루이고 자정에 풀린다. 오늘 이 마을에 이미 보냈으면 409 `SANTA_VILLAGE_DAILY_LETTER_LIMIT`이고 편지를 만들지 않는다. 다른 마을에 보낸 편지와 친구가 일기를 지운 편지는 세지 않는다. 300통 상한에도 닿았으면 이 오류를 돌려준다. 같은 사람이 동시에 보내도 한 통만 만든다.
- 같은 `generationId`로 두 번 보내면 처음 만든 편지를 그대로 돌려준다(200). 마감 뒤나 상한에 닿은 뒤에도 같고, 하루 한 통 제한에도 걸리지 않는다.
- 같은 `generationId`를 다른 마을에 보내면 409 `SANTA_VILLAGE_COMIC_ALREADY_SENT`. 만화 하나는 편지 하나다.
- 마을이 없으면 404 `SANTA_VILLAGE_NOT_FOUND`.
- 응답은 201과 `{ "letterId", "piece": VillagePiece }`이다.

### 오늘 보낼 수 있는지 (친구)

`GET /api/v1/santa-villages/{villageId}/letter-allowance`

만화를 그리면 하루 생성 횟수를 쓰므로, FE는 만화를 그리기 전에 이 조회로 하루 한 통 제한에 걸리는지 확인한다. 로그인이 필요하다.

```json
{ "canSendToday": true }
```

- `canSendToday`는 지금 이 회원이 이 마을에 새 편지를 보내면 하루 한 통 제한에 걸리지 않는지만 뜻한다. 자기 마을, 차단, 마감, 300통 상한은 따지지 않는다. 그것들은 편지를 보낼 때 지금처럼 거절한다.
- 마을이 없으면 404 `SANTA_VILLAGE_NOT_FOUND`.

### 편지함 (주인)

`GET /api/v1/santa-villages/me/letters`

```json
{
  "opened": false,
  "opensAt": "2026-12-25T00:00:00+09:00",
  "letters": [
    { "letterId": "…", "senderName": "유나", "title": null, "kind": "snowman", "look": {}, "isNew": true, "createdAt": "…", "comic": null }
  ]
}
```

- `opened`가 `false`면 `title`과 `comic`은 항상 `null`이다. 키는 그대로 있다. 서버는 개봉 전에 만화의 생성 기록을 읽지 않고 이미지 주소도 만들지 않는다. 제목이 응답에 실리면 화면에서 가려도 개발자 도구로 미리 볼 수 있기 때문이다.
- `opened`가 `true`면 `comic`은 `{ "imageUrl", "imageUrlExpiresAt" }`다. 친구가 일기를 지운 편지는 목록에서 빠진다.
- `opened`가 `true`여도 저장소 오류로 이미지 주소를 만들지 못한 편지는 `comic`이 `null`이다. 다른 편지는 그대로 온다. 서버는 편지 ID와 실패 종류만 로그에 남긴다.
- `title`은 생성된 네컷만화의 제목이다. 친구가 쓴 이야기 원문은 이벤트 테이블에 저장하지 않고 응답에도 넣지 않는다. 원문은 암호화된 일기에만 있다.
- `opened`가 `true`여도 `title`은 `null`일 수 있다. 편지에 연결된 일기의 성공한 생성 기록을 찾지 못하거나 그 기록에 제목이 없으면 `null`이다. 성공한 생성 기록을 찾지 못한 편지는 `comic`도 `null`이다.
- 최신 편지가 먼저 온다.

`POST /api/v1/santa-villages/me/letters/seen`: 지금까지 온 편지를 모두 읽음으로 바꾼다. 204.

### 마을 사진 올리기 (회원)

`POST /api/v1/santa-villages/photos`

앱 WebView에서 기기가 만든 마을 사진을 갤러리에 저장할 때 쓴다. 앱의 `image.save` 브리지는 `https://` 주소만 받아 내려받으므로, 웹이 사진을 먼저 올리고 받은 주소를 `image.save`에 넘긴다. 앱 업데이트 없이 동작한다.

- 회원만 부른다. 토큰이 없으면 401 `UNAUTHORIZED`다.
- 본문은 `multipart/form-data`이고 파트 이름은 `photo` 하나다. JPEG(첫 바이트 `FF D8 FF`)이고 8MB(8 × 1024 × 1024바이트) 이하여야 한다.
- 응답은 201과 `{ "imageUrl": "https://…", "expiresAt": "2026-12-10T12:15:00Z" }`다. `imageUrl`은 서명된 S3 조회 주소이고 `expiresAt`(UTC ISO 8601)까지 쓸 수 있다. 유효 시간은 다른 이미지 주소와 같은 `S3_ACCESS_URL_TTL`(기본 15분)이다.
- 파트가 없거나, 비었거나, JPEG가 아니거나, 8MB를 넘으면 400 `SANTA_VILLAGE_PHOTO_INVALID`다.
- 저장소가 구성되지 않았거나(`HARUDLE_GENERATION_ADAPTERS_ENABLED=false`) S3 저장이나 주소 발급이 실패하면 503 `SANTA_VILLAGE_PHOTO_UNAVAILABLE`이다.
- 서버의 multipart 상한(20MB)을 넘는 요청은 산타마을 처리기에 닿기 전에 공용 처리기가 거절한다.

저장 경로와 삭제는 다음과 같다.

- 경로는 `harudle/santa-village-photos/{dev|prod}/{userId}/{무작위 UUID}.jpg`다. 키는 `S3SantaVillagePhotoStorage` 안에서만 만든다. 이 클래스는 덮어쓰기 없는 저장(`If-None-Match: *`)과 이 경로 모양의 키에 대한 조회 주소 발급만 한다. 삭제, 목록, 복사, 태그 호출은 없다.
- 하루 뒤 삭제는 앱 코드가 아니라 S3 수명 주기 규칙이 한다. 규칙 ID는 `santa-village-photos-expire-1d`이고 `harudle/santa-village-photos/` 아래 객체를 하루 뒤 만료하고, 버전 관리로 남는 이전 버전도 하루 뒤 지운다. S3는 만료 시각이 지난 다음 UTC 자정 이후 비동기로 지우므로 실제 삭제는 하루에서 이틀 사이에 일어난다.
- 규칙은 `deploy/scripts/santa_village_photo_lifecycle.sh`로 넣는다. 버킷 수명 주기 설정 전체를 바꾸는 API라서 이 스크립트는 현재 규칙을 읽고, 같은 ID의 규칙만 바꾸거나 더하고, 다른 규칙이 그대로인지 확인한 뒤 쓴다.

```bash
# 1. 합친 설정을 출력만 한다. 다른 규칙이 그대로인지 눈으로 확인한다.
bash deploy/scripts/santa_village_photo_lifecycle.sh <bucket>
# 2. 확인했으면 쓴다. 쓴 뒤 다시 읽어 규칙이 들어갔는지 확인한다.
bash deploy/scripts/santa_village_photo_lifecycle.sh <bucket> --apply
```

`aws`와 `jq`가 필요하고, 실행하는 자격 증명에 `s3:GetLifecycleConfiguration`과 `s3:PutLifecycleConfiguration` 권한이 있어야 한다. 다시 실행해도 결과가 같다. 스크립트 테스트는 `bash deploy/scripts/test_santa_village_photo_lifecycle.sh`다. 가짜 `aws`로 돌고 AWS를 부르지 않는다.

### 링크 미리보기

카카오톡 같은 메신저에 `https://www.harudle.com/village/{villageId}`를 붙이면 하루들 공통 카드 대신 그 마을의 카드가 보인다. 구조는 [피드 공유 미리보기](../backend/docs/feed-open-graph.md)와 같다.

- Frontend Nginx가 알려진 공유 수집기의 `/village/{villageId}` 요청만 `GET /api/v1/public/santa-villages/{villageId}/preview`로 보낸다. 일반 브라우저는 기존 React 화면을 받는다.
- 경로 설정은 `frontend/nginx/default.conf`에 있다. 수집기 목록은 피드의 `$feed_preview_bot`을 함께 쓴다. `/village/{villageId}`의 두 응답에는 `Vary: User-Agent`를 붙인다. 산타마을 부분은 "산타마을 이벤트 전용" 주석으로 표시했다. 이벤트가 끝나면 그 블록들과 `deploy/scripts/test_feed_preview_proxy.py`의 `test_santa_village_*` 테스트를 함께 지운다.
- 백엔드를 먼저 배포한 뒤 Nginx 설정이 들어간 프론트 이미지를 배포한다.
- 수집기는 OG 태그만 담은 HTML을 받는다. 제목은 `{주인 닉네임}님이 편지를 기다리고 있어요`이고, 닉네임이 없으면 `친구가 편지를 기다리고 있어요`다. 설명은 `지금까지 {N}통이 도착했어요. 편지를 쓰면 마을에 조각이 하나 놓여요`이고, 편지가 없으면 `첫 편지를 쓰면 마을에 조각이 하나 놓여요`다. N은 마을 보기의 `letterCount`와 같아서 친구가 지운 일기의 편지는 세지 않는다. 편지 내용은 넣지 않는다.
- `og:url`과 이미지 주소는 `FEED_PUBLIC_BASE_URL`의 도메인으로 만든다. 요청의 Host 헤더를 쓰지 않는다.
- 이 HTML에 브라우저로 직접 들어오면 해시로 허용한 스크립트가 `/village/{villageId}`로 보낸다.
- HTML과 404 `SANTA_VILLAGE_NOT_FOUND`는 `Cache-Control: no-store`다. 편지 수가 바뀌면 다음 수집에 반영된다.
- `og:image`는 `GET /api/v1/public/santa-villages/preview-image`다. 모든 마을이 같은 1200×630 JPEG를 쓰고 `Cache-Control: public, max-age=86400`이다. 파일은 `backend/src/main/resources/santa-village/preview.jpg`다.

## 저장 구조 (BE)

- `santa_villages`: `id`, `owner_user_id`(UNIQUE, users FK, 삭제 시 함께 삭제), `main_kind`, `main_look`(jsonb), `main_yaw`, `scenery`(jsonb, 기본값 `{}`), `created_at`, `updated_at`. `scenery`는 V58에서 더한 열이고 `{ "fence": { "x": -8.2, "z": 0.6, "yaw": 0.4 } }`처럼 조각 열쇠 → 자리인 객체다. 그 전에 만든 마을은 `{}`라서 모든 처음 조각이 기본 자리에 보인다.
- `santa_village_letters`: `id`, `village_id`(FK, 함께 삭제), `sender_user_id`(users FK, 함께 삭제), `sender_name`, `generation_id`(UNIQUE), `diary_id`(diaries FK, 탈퇴로 일기 행이 지워질 때 함께 삭제), `piece_kind`, `piece_look`(jsonb), `piece_size`, `x`, `z`, `yaw`, `seen_at`, `created_at`.
- 회원 탈퇴 시 FK로 함께 지워지므로 탈퇴 코드를 고치지 않는다. 일기를 지울 때는 `diaries.deleted_at`만 채워지고 행이 남아 FK가 동작하지 않는다. 그래서 편지 조회 쿼리가 `deleted_at`이 비어 있는 일기의 편지만 읽는다.

## 격리 원칙

- BE 코드는 `com.harudle.event.santavillage` 패키지에만 둔다. 산타마을 오류 코드와 처리기도 이 패키지(`SantaVillageError`, `SantaVillageExceptionHandler`)에 두어 공용 `ErrorType`과 `GlobalExceptionHandler`는 바꾸지 않는다. 공용 코드에는 `ProblemDetailFactory`에 코드를 직접 받는 생성 메서드 하나만 더한다. 그래서 Swagger 오류 예시에는 공용 오류(검증, 인증)만 나오고, 산타마을 오류 코드는 이 문서가 기준이다. 생성, 닉네임, 이미지 주소는 기존 읽기 전용 포트를 호출한다. 링크 미리보기의 공개 도메인은 기존 `FeedUrlProperties`에서 읽는다. 차단 여부는 `BlockInteractionPolicy.lockAndIsBlocked`로 확인한다. 다른 접촉 쓰기와 같이 회원 쌍을 트랜잭션 동안 잠그고, 차단 기록은 바꾸지 않는다. 사진 저장소는 기존 `s3Client`, `s3Presigner`, `S3StorageProperties` 빈을 받아 쓰기만 하고 제품 저장소 클래스는 바꾸지 않는다.
- FE 코드는 `frontend/web/src/events/santa-village/`에만 둔다. 제품 코드는 라우트 등록, MSW 등록, `three` 의존성, 로그인 뒤 돌아갈 경로만 건드린다.
- Nginx는 `frontend/nginx/default.conf`에 "산타마을 이벤트 전용" 블록만 더한다.
- 이벤트가 끝나면 두 폴더, 마이그레이션 테이블과 Nginx의 산타마을 블록을 지우는 것으로 정리한다. `scenery` 열은 `santa_villages`를 지울 때 함께 지워지므로 따로 정리하지 않는다.
- 사진 수명 주기 규칙은 이벤트 뒤에도 남아 있어도 해가 없다. 지우려면 같은 방식으로 현재 설정을 읽어 `santa-village-photos-expire-1d`만 빼고 쓴다. 두 스크립트(`santa_village_photo_lifecycle.sh`, `test_santa_village_photo_lifecycle.sh`)도 함께 지운다.

## 열린 질문

- 홈 화면에서 이벤트로 들어가는 카드는 이번 범위에 넣지 않았다. 앱 사용자가 `/village/new`를 어떻게 찾을지는 따로 정한다.
- 친구의 만화가 친구 자신의 하루들 기록에도 남는다. 남기지 않으려면 BE에 별도 생성 경로가 필요하다.
- 개봉 시각은 서버 시각(한국 시간) 기준이다. 해외 사용자도 한국 시간 25일 0시에 열린다.
