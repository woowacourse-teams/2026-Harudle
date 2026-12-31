# 개인 맞춤 캐릭터

회원이 주인공과 자주 나오는 인물, 반려동물의 외형을 등록하면 일기 생성 때 같은 모습으로 그린다.
이 문서는 API, 생성 흐름 연결, 프롬프트 반영과 운영 설정을 정리한다.

## 구성 요약

```mermaid
flowchart LR
    api["캐릭터 API<br/>/api/v1/me/characters"] --> chars[("user_characters")]
    api -->|외형 설명| translator["변환 LLM<br/>OpenAI 또는 Gemini"]
    claim["일기 생성 접수"] -->|주인공 + 언급된 캐릭터| chars
    claim -->|cast_snapshot| gen[("diary_generations")]
    worker["생성 처리기"] -->|스냅샷| storyboard["스토리보드 LLM<br/>cast_profiles: 이름·관계·별칭"]
    storyboard -->|cast, cast_ids| mapper["서버 매퍼<br/>스냅샷 외형으로 채움"]
    mapper --> image["이미지 모델<br/>CAST 블록 + Hair 줄"]
```

- 외형은 사용자가 자유롭게 쓴 한국어 설명(150자)으로 받는다. 저장할 때 변환 LLM이 이미지 프롬프트의
  외형(소품, 반려동물은 종과 털 색), 머리, 기본 의상 칸에 넣을 영어로 나눠 바꾸고, 그 결과를 저장해 매번 같은 문장을 쓴다.
- 스토리보드 LLM에는 외형을 보내지 않는다. 누가 나오는지만 고르게 하고 외형은 서버가 붙인다.
- 생성 접수 때 고른 후보는 `diary_generations.cast_snapshot`에 남긴다. 실행과 재시도는 프로필을 다시 읽지 않는다.
- 요청 지문은 사용자의 요청(일기 날짜와 원문)만 나타내므로 서버가 고른 후보는 지문에 넣지 않는다.

## API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/v1/me/characters` | 내 캐릭터 목록 |
| POST | `/api/v1/me/characters` | 등록. 회원당 8명, 주인공 1명 |
| PUT | `/api/v1/me/characters/{id}` | 전체 수정. 조회한 `version` 필수, 다르면 409 |
| DELETE | `/api/v1/me/characters/{id}` | 삭제 |

- 이름과 별칭은 20자 이하, 한 줄이며 `< > | ,`를 쓸 수 없다. 같은 회원의 다른 캐릭터와 겹칠 수 없다.
- 외형 설명(`appearance`)은 한 줄, 150자 이하다. 사람은 비우면 기본 모습으로 그리고, 반려동물은 필수다.
- 응답의 `appearanceStatus`가 `APPLIED`일 때만 변환 결과를 그림에 쓴다. `PENDING`은 변환 대기나 실패이며
  다음 저장 때 다시 변환한다. `REJECTED`는 실존 인물 닮게 그리기, 그릴 외형이 없는 설명, 종을 알 수 없는
  반려동물처럼 반영할 수 없는 경우다. 그 밖의 상태는 기본 모습으로 그린다.
- 얼굴, 피부, 체형은 화풍이 고정하므로 빼고, 글자·로고·브랜드는 빼고 일반 물건으로 남긴다.
  빠진 내용과 반영하지 못한 이유는 `appearanceNote`에 한국어 한 문장으로 담는다.
- 머리는 등록 캐릭터에만 적용한다. 미등록 인물이나 머리를 적지 않은 캐릭터는 화풍의 기본 참조 머리를 쓴다.
- 변환에 실패해도 캐릭터 저장은 유지한다.

## 생성 흐름

1. 접수: 최신 프롬프트 버전이 등록 캐릭터를 지원하고 기능이 켜져 있으면 후보를 고른다.
   주인공은 항상 넣고, 다른 캐릭터는 이름이나 별칭이 일기에 처음 나온 순서로 최대 8명까지 넣는다.
2. 실행: 스냅샷이 있으면 등장인물 구조용 스토리보드·이미지 화풍 프롬프트와 `cast` 응답 형식을 쓴다.
   스냅샷이 없거나 프롬프트 버전이 지원하지 않으면 기존 프롬프트와 `cast_continuity` 형식을 그대로 쓴다.
3. 게스트 생성은 등록 캐릭터를 쓰지 않는다.

## 설정

| 환경 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `CHARACTER_PROFILE_GENERATION_ENABLED` | `false` | 생성 접수 때 등록 캐릭터 후보를 고를지 여부 |
| `CHARACTER_TRANSLATION_PROVIDER` | `none` | 외형 설명 변환 제공자: `none`, `openai`, `gemini` |
| `CHARACTER_TRANSLATION_OPENAI_MODEL` | `gpt-6-luna` | `openai`일 때 모델. 키는 `OPENAI_API_KEY`를 쓴다 |
| `CHARACTER_TRANSLATION_GEMINI_MODEL` | `gemini-3.5-flash` | `gemini`일 때 모델. 생성 어댑터의 Gemini 인증 설정을 쓴다 |
| `CHARACTER_TRANSLATION_TIMEOUT` | `20s` | 변환 호출 제한 시간 |

`gemini`는 `HARUDLE_GENERATION_ADAPTERS_ENABLED=true`일 때만 쓸 수 있다. 값을 바꾸면 백엔드 컨테이너를 재생성한다.

## 프롬프트 버전 추가

등록 캐릭터용 스토리보드와 이미지 화풍 프롬프트는 `generation_prompts`의
`cast_storyboard_prompt_text`, `cast_image_style_prompt_text`에 함께 저장한다. 둘 중 하나만 넣을 수 없다.
기존 프롬프트는 그대로 두고, 최신 버전을 복사한 새 행을 추가한다. 새 행은 다음 생성 접수부터 쓰인다.

```bash
deploy/scripts/cast_generation_prompt_sql.sh \
    cast-storyboard-prompt.txt cast-image-style-prompt.txt > add_cast_prompt.sql
```

출력 SQL을 검토한 뒤 해당 환경의 DB에서 실행한다. 마지막 조회의 md5는 파일 원문과 비교한다.
파일 끝의 줄바꿈은 저장하지 않으므로 `printf '%s' "$(cat 파일)" | md5sum`으로 계산한다.

## 적용 순서

1. V47, V48 마이그레이션이 포함된 백엔드를 배포한다. 기능 플래그가 꺼져 있으면 기존 생성은 바뀌지 않는다.
2. `CHARACTER_TRANSLATION_PROVIDER`를 설정해 외형 설명 변환을 켠다. `none`이면 새 변환을 하지 않는다.
   변환이 끝나지 않은 캐릭터(`NONE`, `PENDING`, `REJECTED`)는 기본 모습으로 그리고, 이미 `APPLIED`인 캐릭터는
   저장된 영어 외형을 계속 쓴다.
3. 등록 캐릭터용 프롬프트를 담은 새 프롬프트 버전을 추가한다.
4. `CHARACTER_PROFILE_GENERATION_ENABLED=true`로 바꾸고 백엔드를 재생성한다.
5. 되돌릴 때는 플래그를 끈다. 이미 스냅샷이 남은 대기 작업은 그 프롬프트 버전으로 끝까지 처리한다.

## 개인정보

친구와 가족의 이름, 별칭은 스토리보드 LLM으로, 변환된 외형 문장은 이미지 모델로, 외형 설명 원문은 변환 LLM으로
전송된다. 활성화 전 개인정보처리방침과 외부 전송 고지에 반영한다. 회원 탈퇴 시 캐릭터는 함께 삭제된다.
