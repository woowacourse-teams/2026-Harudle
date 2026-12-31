# 하루들 백엔드

Java 21과 Spring Boot 4.1.0 기반의 하루들 백엔드 애플리케이션입니다.

## 기술 스택

- Java 21 (Amazon Corretto)
- Spring Boot 4.1.0
- Spring Web MVC
- Spring Data JPA
- Flyway
- Spring Security
- Spring Security OAuth2 Client & Resource Server
- PostgreSQL 18
- Gradle 9.5.1
- JUnit 6.0.3, AssertJ, Testcontainers

## 사전 준비

- Amazon Corretto 21
- Docker와 Docker Compose 2.2 이상

Gradle은 별도로 설치할 필요가 없습니다. 저장소에 포함된 Gradle Wrapper를 사용합니다.

## 문서

- [백엔드 문서와 ADR 목록](docs/README.md)
- [릴리스 절차](docs/releases.md)와 [버전별 변경 내역](CHANGELOG.md)
- [API 명세](<docs/명세/하루들 API 명세.md>)
- [일기 원문 암호화와 키 관리](docs/diary-source-text-encryption.md)
- [피드별 OG 공유 미리보기와 선택 CDN 연결](docs/feed-open-graph.md)

## 도메인 패키지

백엔드는 기능과 데이터 소유권을 기준으로 다음 네 개의 최상위 도메인 패키지로 구성합니다.

```text
com.harudle
├── auth
├── diary
├── generation
└── share
```

| 패키지 | 역할 | 소유 데이터 |
| --- | --- | --- |
| `auth` | 사용자 조회, 카카오와 구글 로그인, Access/Refresh Token 발급·갱신·폐기 | `users`, `oauth_accounts`, `refresh_tokens` |
| `diary` | 일기 저장, 월간 히스토리와 상세 조회, 소프트 삭제 | `diaries` |
| `generation` | 일일 생성 횟수, 멱등성, AI 생성 상태, 실패 및 고아 작업 복구 | `daily_generation_usage`, `generation_prompts`, `comic_generations` |
| `feed` | 완성된 만화의 공개 게시·상세 조회와 피드 주소 공유 | `feeds` |
| `share` | 기존 공유 링크 데이터와 일기 삭제 시 정리 코드 | `share_links` |
| `event.santavillage` | 2026 크리스마스 산타마을 이벤트. 이벤트가 끝나면 패키지와 테이블을 지운다 | `santa_villages`, `santa_village_letters` |

각 도메인은 구현 규모에 따라 `domain`, `application`, `presentation`, `infrastructure` 하위 패키지로 확장합니다.
AI와 S3 같은 외부 시스템 연동은 독립 도메인으로 만들지 않고 `generation.infrastructure`의 어댑터로 둡니다. 보안 설정,
예외 처리와 같은 횡단 관심사는 도메인에 포함하지 않고 별도의 공통 영역에서 관리합니다.

현재 각 도메인의 `package-info.java`는 클래스가 없는 빈 디렉터리를 Git에 추적하고 역할을 표시하기 위한 임시 파일입니다.
해당 패키지에 실제 구현 클래스가 추가되면 대응하는 `package-info.java`를 삭제합니다.

## 만료된 Refresh Token 정리

만료된 Refresh Token은 기본적으로 매일 한국 시간 새벽 4시에 DB에서 삭제합니다.
`REFRESH_TOKEN_CLEANUP_CRON`의 기본값은 `0 0 4 * * *`이고,
`REFRESH_TOKEN_CLEANUP_ZONE`의 기본값은 `Asia/Seoul`입니다.
예약 실행을 끄려면 `REFRESH_TOKEN_CLEANUP_CRON=-`로 설정합니다.
설정을 바꾸면 백엔드를 재시작해야 합니다.

실행 시작 시각과 만료 시각이 같거나 이미 만료된 토큰만 삭제합니다.
로그인 세션과 푸시 등록 정보는 삭제하지 않습니다.
성공 로그의 `event=refresh_token_cleanup_run`에서 `deletedCount`와 `durationMs`를 확인합니다.
실패하면 삭제 트랜잭션을 취소하고 `event=refresh_token_cleanup_failed`를 기록합니다.
다음 예약 시각에 다시 실행합니다.

## 로컬 실행

예시 환경 변수 파일을 복사하고 `DB_PASSWORD`에 추측하기 어려운 로컬 비밀번호를 설정합니다.

```shell
cp .env.example .env
```

Windows PowerShell에서는 다음 명령을 사용할 수 있습니다.

```powershell
Copy-Item .env.example .env
```

PostgreSQL을 실행합니다. Docker Compose는 `backend/.env`를 자동으로 읽으며 데이터베이스 포트는 로컬
인터페이스에만 바인딩됩니다.

```shell
docker compose up -d
```

애플리케이션을 실행합니다.

```shell
./gradlew bootRun
```

Windows PowerShell에서는 다음 명령을 사용할 수 있습니다.

```powershell
.\gradlew.bat bootRun
```

기본 데이터베이스 접속 정보는 다음과 같습니다.

| 환경 변수 | 기본값 |
| --- | --- |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `5432` |
| `DB_NAME` | `harudle` |
| `DB_USERNAME` | `harudle` |
| `DB_PASSWORD` | 기본값 없음, 필수 |

애플리케이션은 실행 디렉터리의 `.env` 파일을 선택적으로 읽습니다. IntelliJ에서 애플리케이션을 직접 실행할 때는 Working
directory를 `backend`로 지정하거나 Run Configuration에 환경 변수를 설정합니다. 운영 환경에서는 `.env` 파일 대신 배포
환경의 Secret 또는 환경 변수로 모든 데이터베이스 접속 정보를 주입합니다.

PostgreSQL 18부터 데이터 볼륨은 `/var/lib/postgresql`에 마운트됩니다. 이전 설정으로 만든 개발용 볼륨을 초기화해도 되는
경우 다음 명령으로 삭제한 뒤 컨테이너를 다시 생성할 수 있습니다.

```shell
docker compose down -v
docker compose up -d
```

이 명령은 기존 로컬 데이터베이스 데이터를 삭제하므로 필요한 데이터가 있다면 먼저 백업합니다.

## Google 로그인 설정

앱 실행 전에 `.env`의 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`에 Google Cloud의 웹 애플리케이션
OAuth 클라이언트 값을 넣습니다. 카카오 키와 JWT Secret도 기존처럼 필요합니다. 구글 키에는 기본값이 없으므로
이 설정이 없으면 앱을 시작할 수 없습니다. 실제 키는 Git에 올리지 않습니다.

로컬 클라이언트의 승인된 리디렉션 URI에는 다음 값을 등록합니다.

```text
http://localhost:8080/login/oauth2/code/google
```

`BACKEND_BASE_URL=http://localhost:8080`으로 실행한 뒤 브라우저에서
`http://localhost:8080/oauth2/authorization/google`에 접속하면 구글 로그인이 시작됩니다.
콜백은 구글이 인증 결과를 돌려주는 주소이므로 직접 접속해서 로그인을 시작하지 않습니다.
성공 후 이동할 주소는 `FRONTEND_SUCCESS_REDIRECT`, 실패 시 주소는 `FRONTEND_FAILURE_REDIRECT`로 설정합니다.
프론트엔드가 실행되지 않아도 백엔드 인증 처리는 가능하지만, 이동한 화면은 열리지 않을 수 있습니다.

구글 재인증을 거친 회원 탈퇴 결과는 로그인과 별도로 `/withdrawal/callback`에 전달합니다.
`FRONTEND_SUCCESS_REDIRECT`와 같은 프로토콜, 호스트, 포트를 사용하고 경로는
`/withdrawal/callback`으로 바꿉니다. 로그인 주소의 쿼리와 fragment는 이어받지 않습니다.
성공 시 `withdrawal=success`, 실패나 인증 취소 시 `withdrawal=failed`를 붙입니다.
추가 환경 변수나 Google에 등록한 백엔드 콜백 주소 변경은 필요하지 않습니다.
프론트엔드의 탈퇴 전용 콜백 페이지와 함께 반영해야 합니다.

요청 범위는 `openid`, `email`, `profile`입니다. Spring Security가 인증 결과를 검증한 뒤 기존 로그인 성공
처리기로 전달합니다. 구글 계정은 `GOOGLE`과 구글의 사용자 식별자 `sub`로 찾으며, 이메일이 같아도 카카오
계정과 합치지 않습니다. 신규 회원의 `name`에는 구글 이름을 저장하고, 이름이 없으면 자동 닉네임을 사용합니다.
공개 `nickname`은 항상 자동 생성합니다. 소셜 이름은 최초 가입 때만 저장하고, 재로그인 때는 기존 이름을 유지합니다.

운영 서버의 키와 콜백 등록은 [배포 안내](../deploy/README.md#google-로그인-설정)를 따릅니다.

## Apple 로그인 설정 연결

기본값은 `APPLE_LOGIN_ENABLED=false`이며, 이때 Apple 키 없이 기존 Google과 Kakao 설정을 사용합니다.
`true`로 켜려면 `APPLE_CLIENT_ID`(Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`,
`APPLE_PRIVATE_KEY_PATH`(실행 중인 서버에서 읽을 수 있는 `.p8` 파일 경로)를 설정합니다.
실제 개인 키는 Git에 올리지 않습니다. 생성기는 등록 시 키를 한 번 읽으므로 키 파일 교체 후에는 재시작합니다.

시작 경로는 `/oauth2/authorization/apple`, 콜백은 `${BACKEND_BASE_URL}/login/oauth2/code/apple`입니다.
실제 Apple 인증에는 Apple 계정에 등록한 HTTPS 도메인의 `BACKEND_BASE_URL`을 사용합니다.
`openid`, `email`을 요청하고 Apple 요청에만 `response_mode=form_post`를 추가합니다.
토큰 요청 시에는 5분짜리 `client_secret`을 새로 생성하며, 사용자 인증 토큰의 검증은 Spring이 처리합니다.

Apple을 켠 HTTPS 환경에는 `SESSION_COOKIE_SAME_SITE=none`, `SESSION_COOKIE_SECURE=true`를 함께 설정합니다.
두 조건이 맞지 않으면 앱 시작 시 거절합니다. Apple을 끄면 기존 기본값 `lax`를 사용할 수 있습니다.
로그인 시작 주소와 콜백의 호스트를 맞춰야 원래 세션 쿠키를 사용할 수 있습니다.
`POST /login/oauth2/code/apple`만 일반 CSRF 검사에서 제외하며, 세션의 `state` 확인은 유지합니다.
기존 refresh와 logout 및 게스트 API의 CSRF 보호와 refresh_token 쿠키 설정은 유지합니다.
Apple의 `user_cancelled_authorize`는 사용자 취소로 분류합니다.

브라우저에서는 HTTPS 로그인 시작 응답의 `JSESSIONID`가 `SameSite=None; Secure`인지 확인하고,
Apple POST 콜백에 같은 세션의 쿠키가 전송되는지 확인합니다. Google과 Kakao 로그인도 함께 확인합니다.
서버 자동 테스트는 이 브라우저 쿠키 전송 동작과 실제 Apple 인증 성공까지 증명하지는 않습니다.

## Gemini Client 인증

외부 생성 어댑터를 활성화하면 `GEMINI_AUTH_MODE`로 Client 생성 방식을 선택합니다.
기본값인 `express`는 기존 Vertex AI Express API Key 방식을 사용합니다. `vertex`는 GCP 프로젝트와
위치를 지정하고 Application Default Credentials(ADC)로 인증합니다.
인증 모드를 생략하거나 빈 값·공백으로 설정하면 `express`를 사용합니다. 모드 이름의 앞뒤 공백과
대소문자 차이는 허용하며, 지원하지 않는 이름은 애플리케이션 시작 시 설정 오류로 거절합니다.

| 설정 | `express` | `vertex` |
| --- | --- | --- |
| `GOOGLE_API_KEY` (또는 `GEMINI_API_KEY`) | 필수 | 사용하지 않음 |
| `GOOGLE_CLOUD_PROJECT` | 사용하지 않음 | 필수 |
| `GOOGLE_CLOUD_LOCATION` | 사용하지 않음 | 기본값 `global` |
| `GOOGLE_APPLICATION_CREDENTIALS` | 사용하지 않음 | WIF credential configuration 파일의 절대 경로 |

인증 모드에 따라 `GeminiClientFactory` 구현체를 선택하며, 기존 생성 서비스의 `ObjectProvider`와
`StoryboardGenerator` / `DiaryImageGenerator` 인터페이스는 유지됩니다. 모델과 이미지 생성의 HTTP 설정은
기존 값을 사용합니다. 스토리보드 전용 제한 시간과 재시도 설정은 아래 HTTP 취소 연결 절을 참고합니다.

```mermaid
flowchart LR
    A[GEMINI_AUTH_MODE] --> B{인증 모드}
    B -->|express| C[ExpressGeminiClientFactory / API Key]
    B -->|vertex| D[VertexGeminiClientFactory / project + location + ADC]
    C --> E[스토리보드 전용 Client와 Models]
    D --> E
    C --> G[이미지용 Client와 Models]
    D --> G
    E --> F[StoryboardGenerator]
    G --> H[DiaryImageGenerator]
```

Nano Banana 2.1을 표준 Vertex AI에서 사용하려면 다음 환경 변수를 설정합니다. 기존 S3 및 생성
프롬프트 설정도 필요합니다.

```dotenv
HARUDLE_GENERATION_ADAPTERS_ENABLED=true
GEMINI_AUTH_MODE=vertex
GOOGLE_CLOUD_PROJECT=your-gcp-project-id
GOOGLE_CLOUD_LOCATION=global
GOOGLE_APPLICATION_CREDENTIALS=/var/run/harudle/gcp-wif.json
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
```

EC2에서는 기존 인스턴스 역할을 허용하는 GCP Workload Identity Federation 공급자와 서비스 계정
권한을 구성하고, AWS용 `external_account` credential configuration 파일을 생성합니다.
프로젝트의 서비스 계정에는 Vertex AI 호출 권한(예: `roles/aiplatform.user`), 허용한 외부 주체에는
해당 서비스 계정의 `roles/iam.workloadIdentityUser` 권한이 필요합니다. 이 파일에는 서비스 계정의
private key를 넣지 않습니다. Java Google Auth 라이브러리가 ADC 파일을 읽어 AWS 임시 자격 증명을
교환하고 GCP 액세스 토큰을 갱신합니다. 별도의 토큰 저장·갱신 코드는 필요하지 않습니다.

EC2 IMDSv2용 파일은 `--aws`와 `--enable-imdsv2`를 함께 지정해 생성합니다.
아래 `PROJECT_NUMBER`는 프로젝트 ID가 아닌 숫자 프로젝트 번호이며, 나머지 자리에는 구성한
Pool·Provider ID와 서비스 계정 이메일을 넣습니다.

```bash
gcloud iam workload-identity-pools create-cred-config \
  "projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID" \
  --service-account="SERVICE_ACCOUNT_EMAIL" \
  --aws \
  --enable-imdsv2 \
  --output-file="gcp-wif.json"
```

생성된 JSON의 `credential_source.imdsv2_session_token_url` 값이
`http://169.254.169.254/latest/api/token`인지 확인합니다. 이 항목이 없으면 IMDSv2 토큰 없이
메타데이터를 조회하므로 `Http tokens=required`인 EC2에서 401 응답으로 인증에 실패할 수 있습니다.
파일 생성 옵션은 [Google의 AWS WIF 공식 안내](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-other-clouds)를 참고합니다.

컨테이너에서는 호스트의 credential configuration 파일을 읽기 전용으로 마운트하고
`GOOGLE_APPLICATION_CREDENTIALS`를 컨테이너 내부 경로로 지정합니다. 현재 Compose에는 이
마운트가 `/etc/harudle/gcp/gcp-wif.json`에서 `/var/run/harudle/gcp-wif.json`으로 설정돼 있습니다.
백엔드는 UID `10001`로 실행되므로 이 사용자가 호스트 파일을 읽을 수 있어야 합니다.
컨테이너에서 EC2 IMDS에 접근할 수 있어야 합니다.
Docker bridge 네트워크에서는 [배포 가이드의 EC2 IMDSv2 설정](../deploy/README.md)에 따라
`Metadata response hop limit`을 `2`로 설정하고 `Http tokens=required`를 유지합니다.
GCP WIF 리소스와 서비스 계정 권한은 서버 설정에서 확인합니다.

`backend/.env`를 Spring 설정으로 읽는 것만으로는 ADC의 환경 변수가 설정되지 않습니다.
`GOOGLE_APPLICATION_CREDENTIALS`는 Java **프로세스 환경 변수**로 주입해야 합니다. IntelliJ에서는
Run Configuration에 지정하고, PowerShell에서는 다음과 같이 실행합니다.

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS='C:\credentials\gcp-wif.json'
.\gradlew.bat bootRun
```

Docker의 `env_file`에 지정한 변수는 프로세스 환경으로 전달됩니다. WIF 파일 없이 로컬 개발을 할
때는 `gcloud auth application-default login`으로 생성한 ADC를 사용할 수도 있습니다. Vertex 모드에서
ADC를 찾을 수 없으면 애플리케이션 시작에 실패하며 Express 인증으로 전환하지 않습니다.

공식 안내: [AWS 연동 WIF](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-other-clouds),
[Nano Banana 2.1 모델](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/nano-banana-2-1).

## 피드 푸시 Firebase 설정

Firebase 프로젝트가 준비되면 해당 프로젝트에서 Cloud Messaging을 활성화하고 백엔드에 아래 환경 변수를 지정합니다.
Firebase 프로젝트를 만들기 전에는 기본값으로 SDK 초기화를 건너뜁니다.

```dotenv
HARUDLE_PUSH_FCM_ENABLED=true
FIREBASE_PROJECT_ID=your-firebase-project-id
GOOGLE_APPLICATION_CREDENTIALS=/var/run/harudle/gcp-wif.json
HARUDLE_PUSH_WORKER_COUNT=4
```

`HARUDLE_PUSH_WORKER_COUNT`는 동시에 FCM 발송 작업을 처리하는 워커 수입니다. 기본값은 `4`이며 1 이상이어야 합니다.
푸시 스케줄러 스레드 수도 같은 값을 씁니다. 값을 바꾸면 백엔드를 다시 시작합니다.

`HARUDLE_PUSH_SENDER=fake`로 두면 Firebase를 초기화하지 않고, `HARUDLE_PUSH_FAKE_LATENCY_MIN`부터
`HARUDLE_PUSH_FAKE_LATENCY_MAX`(기본 `400ms`~`600ms`) 사이를 기다린 뒤 성공으로 처리하는 가짜 발송기를 씁니다.
dev 부하 테스트 전용이며 `DEPLOY_ENV=dev`가 아니면 앱 시작에 실패합니다. 기본값은 `fcm`입니다.

`GOOGLE_APPLICATION_CREDENTIALS`는 Google 기본 인증 정보(ADC)를 읽을 수 있도록 백엔드 프로세스에
설정합니다. EC2에서는 위에서 마운트한 WIF 파일을 사용하고, 연결된 서비스 계정에 FCM 전송 권한이
있어야 합니다. 로컬에서는 `gcloud auth application-default login`으로 만든 ADC도 사용할 수 있습니다.
인증 파일과 비밀 키는 저장소에 커밋하지 않습니다. 웹 클라이언트의 Firebase 설정, VAPID 키와
알림 권한 요청은 별도로 준비해야 합니다. 현재 SDK 설정만으로는 실제 푸시가 발송되지 않습니다.

### 좋아요와 댓글 푸시

새 피드 푸시와 같은 `notification_outbox`와 워커 4개로 좋아요와 댓글 푸시를 보냅니다. 인앱 알림은 그대로 기록하며,
푸시 발송 결과와 인앱 알림의 읽음 상태는 서로 영향을 주지 않습니다.

- **좋아요**: 인앱 LIKE가 새로 기록되면 `(피드 작성자, 피드)`의 `like_push_digests` 묶음에 넣습니다. 열린 묶음이 없으면
  첫 좋아요 시각부터 `harudle.push.like-digest.window`(기본 `10m`) 뒤로 기기별 `LIKE_DIGEST` 작업을 예약합니다.
  워커가 처음 점유할 때 개수와 가장 최근 작성자를 고정하고 묶음을 `SENT` 또는 `SKIPPED`로 닫습니다.
  취소된 좋아요, 탈퇴 회원, 수신자와 차단 관계인 회원, 수신자 본인의 좋아요는 세지 않습니다.
  `harudle.push.fcm.enabled=false`면 묶음과 작업을 만들지 않습니다.
- **댓글**: 피드 작성자와 유효한 댓글을 단 참여자 모두에게 인원 제한 없이
  인앱 COMMENT와 기기별 `COMMENT_CREATED` 작업을 댓글마다 예약합니다. 댓글 작성자 본인, 탈퇴 회원,
  댓글 작성자나 피드 작성자와 차단 관계인 회원은 뺍니다. 참여자에게 보이는 인앱 문구는 `참여한 피드에 댓글을 남겼습니다.`입니다.
  수신자 목록은 UUID 배열 하나(`= ANY(...)`)로 보내므로 JDBC 바인드 값 한도(65,535)와 무관합니다.
  `harudle.push.fcm.enabled=false`면 인앱 알림만 저장하고 푸시 작업은 만들지 않습니다.
- 푸시에는 제목과 본문, `data`의 `type`, `eventId`, `feedId`(좋아요는 `likeCount`)만 넣습니다. 댓글 내용과 일기 원문은 넣지 않으며,
  닉네임은 발송할 때 `PublicNicknameReader`로 닉네임만 다시 읽습니다. 좋아요에서 닉네임을 쓸 수 없으면 여러 명은
  `3명이 좋아요를 눌렀어요.`처럼 인원만 적고, 한 명이면 보내지 않습니다. 댓글 닉네임이 비어 있으면 보내지 않고
  `NICKNAME_UNAVAILABLE`로 다시 시도합니다. 닉네임 조회 중 오류가 나면 알림 종류와 관계없이 `NICKNAME_LOOKUP_FAILED`로
  다시 시도합니다. 프로필 이미지 서명 주소는 만들지 않습니다.
- 재시도 기한 24시간의 기준은 `notification_outbox.deadline_base_at`입니다. 새 피드는 게시 시각, 댓글은 댓글 시각,
  좋아요는 묶음 발송 예정 시각입니다. 점유한 작업이 발송 전에 기한을 넘겨도 주기 만료와 같은 경로로 끝내며,
  `LIKE_DIGEST`면 열린 묶음도 닫습니다.
- 끝난 작업과 닫힌 좋아요 묶음은 `FinishedPushCleanupScheduler`가 매일 05:00(KST)에 지웁니다. 끝난 지
  `harudle.push.cleanup.retention`(기본 `7d`)이 지난 행만 1,000행씩 나눠 지우고, 보내지 않은 작업이 남은 묶음은 남깁니다.
  `harudle.push.cleanup.cron`을 `-`로 두면 끕니다.
- 피드와 회원 쌍 가드 잠금은 서비스가 얻고, 푸시 저장소는 좋아요 묶음과 작업만 잠급니다. 취소 시각과 묶음 종료 시각은
  서비스와 같은 `serviceClock`에서 정합니다.
- 여러 트랜잭션은 피드 → 회원 쌍 가드 → 세션과 기기 등록 → 좋아요 묶음 → 작업 순서로만 잠급니다. 탈퇴의 FK 연쇄 삭제처럼
  순서를 통제할 수 없는 교착 상태(`40P01`)는 `DeadlockRetryingTransactions`가 좋아요, 댓글, 차단, 기기 등록 해제,
  로그아웃, 묶음 고정, 기한 만료, 탈퇴 DB 삭제 트랜잭션을 처음부터 최대 3번 실행해 처리합니다. 이미 트랜잭션 안에서 부르면 다시 실행하지 않습니다.
- 잠금 대기 제한 `INTERACTION_LOCK_TIMEOUT`(기본 `2s`)은 PostgreSQL `deadlock_timeout`(기본 `1s`)보다 길게 둡니다.
  같거나 짧으면 교착 상태가 `40P01` 대신 잠금 시간 초과(`55P03`, `503 DATABASE_LOCK_TIMEOUT`)로 끝나 재시도되지 않습니다.

배포 전 확인과 이전 배포본으로 되돌리는 절차는 [배포 안내](../deploy/README.md#좋아요와-댓글-푸시)를 따릅니다.

### 팔로우 푸시

`HARUDLE_PUSH_FCM_ENABLED=true`와 `HARUDLE_PUSH_FOLLOW_ENABLED=true`일 때 새 팔로우의 수신 기기에
`FOLLOW_CREATED` 작업을 예약합니다. `HARUDLE_PUSH_FOLLOW_ENABLED`의 기본값은 `false`입니다.
이미 처리에 들어간 같은 방향의 작업이 최근 10분 안에 갱신됐다면 새 관계만 저장합니다. 워커는 발송 직전에 팔로우 관계와
발신자 정지 상태를 확인합니다. 팔로우 시각을 기준으로 24시간까지 재시도하며 Android, iOS, 웹에도 전달 대기 기한을
지정합니다. 모바일과 웹의 알림 탭 지원을 배포하고 실기기 검증을 마친 뒤, 지원 버전에서 알림을 눌러 프로필을 열 수 있습니다.

자세한 동작은 [팔로우 알림 ADR](<docs/adr/푸시 알림/2026-12-05-팔로우 알림을 어떻게 푸시로 보낼 것인가-아이큐.md>)과
[배포 안내](../deploy/README.md#팔로우-푸시)를 따릅니다.

## Qwen 스토리보드 어댑터

`QwenStoryboardGenerator`는 기존 `StoryboardGenerator`를 구현합니다. Gemini와 Qwen 모두
`StoryboardResponseSchema`, `StoryboardJsonCodec`, `StoryboardResponseMapper`로 네 컷 JSON을 검증하고
같은 `GeneratedStoryboard`를 반환합니다. 따라서 생성된 스토리보드는 기존 이미지 프롬프트 렌더러로
전달할 수 있습니다. Gemini SDK의 `propertyOrdering` 변환은 Gemini 어댑터에서 처리합니다.

Qwen HTTP 호출과 SSE 파싱은 별도 구현체인 `QwenChatClient`가 담당합니다. 현재는 공통
`ChatCompletionClient` 인터페이스를 추가하지 않습니다. 다른 Provider는 `StoryboardGenerator` 구현을
추가하고, 같은 호출 규격을 공유할 실제 구현체가 생기면 클라이언트 인터페이스를 추출할 수 있습니다.

HTTP 400 응답과 JSON 및 SSE 오류의 `error.code`가 `DataInspectionFailed` 또는
`data_inspection_failed`이면 `AI_CONTENT_BLOCKED`로 분류합니다. 기존 콘텐츠 차단 안내를 사용하고
보조 AI를 호출하지 않습니다. HTTP 400 본문은 최대 2MiB까지만 해석하며, 크기를 넘거나 읽기와
JSON 해석에 실패하면 기존 HTTP 오류 분류를 유지합니다. 오류 응답 원문은 예외와 로그에 남기지 않습니다.
차단 코드의 기준은 [Qwen 공식 오류 문서](https://www.alibabacloud.com/help/en/model-studio/error-code)를 따릅니다.

기본 설정은 `qwen3.8-max`, 추론 활성화, `thinking_budget=1024`, `max_tokens=8192`, `json_object`,
메인·보조 역할별 요청 제한 시간은 기본 60초입니다. `QwenStoryboardSettings`로 모델명, 추론 예산과 출력
한도를 변경합니다. `json_object`에서는 기존 시스템 프롬프트 뒤에 공통 출력 스키마를 붙입니다.

스토리보드 Provider는 `STORYBOARD_PROVIDER`로 선택합니다. 값은 소문자 `gemini`, `qwen`, `openai` 중 하나이며
기본값은 `gemini`입니다. dev에서 Qwen 스토리보드와 기존 Gemini 이미지 생성을 연결하려면 서버의
`.env`에 다음 값을 설정하고 변경된 백엔드로 컨테이너를 재생성합니다.

```dotenv
STORYBOARD_PROVIDER=qwen
STORYBOARD_FALLBACK_PROVIDER=none
STORYBOARD_PRIMARY_TIMEOUT=60s
QWEN_TOKEN_PLAN_API_KEY=<sk-sp- 전용 키>
QWEN_STORYBOARD_MODEL=qwen3.8-max
QWEN_THINKING_BUDGET=1024
QWEN_MAX_OUTPUT_TOKENS=8192
```

현재 배포 Compose의 `env_file: .env`로 위 변수가 전달됩니다. Gemini 이미지 생성에 필요한 인증·모델,
S3 설정도 함께 사용합니다. API 키는 서버 환경에 주입하고 Git에는 저장하지 않습니다.
Qwen을 메인 또는 보조로 선택했을 때 Qwen 설정을 검증하며, 잘못된 Provider 값이나 필수 키 누락은 시작 시 거절합니다.
설정 변경은 애플리케이션 재시작 후 적용됩니다.

기본 클라이언트는 Token Plan 전용 엔드포인트와 `sk-sp-` 키를 사용합니다. 키는 실행 환경에서 주입하며
예외와 로그에 응답 원문이나 키를 남기지 않습니다. HTTP 상태, 타임아웃, 통신 실패, 잘린 출력과 응답
검증 실패를 기존 `AiGenerationErrorType`으로 변환합니다. 클라이언트 자동 재시도는 비활성화되어 있습니다.
추론 토큰이 응답에 없으면 알 수 없는 값으로 유지하며 최종 답변 토큰을 임의로 계산하지 않습니다.

Qwen 호출은 `generation_stage_completed` 로그에 `provider=qwen`, `stage=storyboard`, 모델,
성공 여부·오류 종류, 생성 시간과 토큰을 기록합니다. 응답을 완전히 수신하면 HTTP 헤더·첫 추론·첫 최종 답변·완료
수신 시간도 기록합니다. 토큰 집계는 기존 생성 완료 저장 경로로 전달하며, 실패 응답에서 이미 받은 사용량은
지표에만 기록합니다. 키·일기·응답·추론 원문을 로그에 포함하지 않습니다.

지표는 `harudle.qwen.stage.calls`, `harudle.qwen.stage.duration`, `harudle.qwen.tokens`,
`harudle.qwen.response.duration`이며 모델과 단계별로 확인합니다. 기존 Gemini 이미지 생성 시간과
Qwen 스토리보드 생성 시간을 각각 비교할 수 있습니다. 종료 시 Qwen HTTP 실행기와 연결 풀을 정리합니다.

보조 없이 Qwen만 선택할 수도 있고, 아래 설정으로 메인 실패 시 다른 Provider를 한 번 호출할 수도 있습니다.

### OpenAI 스토리보드 어댑터

`OpenAiStoryboardGenerator`도 같은 `StoryboardGenerator`를 구현합니다. Qwen과 같은 공통 프롬프트, 응답 스키마와
검증을 사용하며 Qwen 전용 캡션 지침은 붙이지 않습니다. `OpenAiChatClient`가
`POST https://api.openai.com/v1/chat/completions`를 SSE 스트리밍으로 한 번 호출합니다. API 키로 직접 호출하며
이미지 대체 생성과 같은 `OPENAI_API_KEY`를 사용합니다. 요청에는 `store: false`를 넣어 OpenAI에 응답 저장을
요청하지 않습니다.

기본 설정은 `gpt-6-luna`, `reasoning_effort=medium`, `max_completion_tokens=8192`, `json_object`입니다.
공통 `StoryboardResponseSchema`는 OpenAI 엄격 모드의 조건(모든 객체의 `additionalProperties: false`)을
만족하지 않으므로 `json_schema` 대신 `json_object`를 사용하고 시스템 프롬프트 뒤에 출력 스키마를 붙입니다.
엄격 모드를 쓰려면 공통 스키마를 먼저 바꿔야 합니다.

```dotenv
STORYBOARD_PROVIDER=gemini
STORYBOARD_FALLBACK_PROVIDER=openai
STORYBOARD_PRIMARY_TIMEOUT=60s
STORYBOARD_FALLBACK_TIMEOUT=60s
OPENAI_API_KEY=<서버에만 저장하는 API 키>
OPENAI_STORYBOARD_MODEL=gpt-6-luna
OPENAI_STORYBOARD_REASONING_EFFORT=medium
OPENAI_STORYBOARD_MAX_OUTPUT_TOKENS=8192
```

OpenAI를 메인 또는 보조로 선택했을 때만 OpenAI 스토리보드 설정을 검증합니다. 키가 비어 있거나 공백·제어 문자를
포함하면 시작 시 거절합니다. 선택하지 않으면 키가 비어 있어도 시작에 영향이 없습니다. `OPENAI_STORYBOARD_REQUEST_TIMEOUT`은
Qwen의 같은 속성처럼 바인딩만 유지하며, 서버의 호출에는 역할별 `STORYBOARD_PRIMARY_TIMEOUT`·`STORYBOARD_FALLBACK_TIMEOUT`이
적용됩니다. 2026-11-17 로컬에서 `gpt-6-luna`로 실제 호출 1회를 시험했으며 4컷 스토리보드가 공통 검증을 통과했고
약 29초가 걸렸습니다. 긴 일기나 응답 지연을 고려해 보조 제한 시간을 정합니다.

HTTP 400 응답과 스트림 오류의 `error.code`가 `content_policy_violation` 또는 `content_filter`이면
`AI_CONTENT_BLOCKED`로 분류합니다. 모델의 거절 응답(`refusal`)과 `finish_reason=content_filter`도 같습니다.
`finish_reason=length`는 `OUTPUT_TRUNCATED`이며, 그 밖의 HTTP 상태와 통신 오류는 Qwen과 같은 기준으로
`AiGenerationErrorType`과 상세 실패 유형으로 변환합니다. 오류 응답과 거절 문구 원문은 예외와 로그에 남기지 않습니다.
OpenAI의 `completion_tokens`에는 추론 토큰이 포함되므로 최종 답변 토큰은 그 차이로 계산합니다.

호출은 `generation_stage_completed` 로그에 `provider=openai`, `stage=storyboard`, 모델, 결과와 토큰,
HTTP 헤더·첫 최종 답변·완료 수신 시간을 기록합니다. OpenAI는 추론 과정을 스트리밍하지 않으므로 첫 추론 시간은 없습니다.
지표는 `harudle.openai.stage.calls`, `harudle.openai.stage.duration`, `harudle.openai.tokens`,
`harudle.openai.response.duration`입니다. 이미지 대체 생성 지표(`harudle.image.*`)와 이름이 겹치지 않습니다.
CloudWatch 수집 대상인 호출 결과와 소요 시간 계열은 첫 호출이 증가분 집계에서 빠지지 않도록 시작 시 0으로 등록합니다.

### 스토리보드 대체 설정과 오류 분류

메인 Provider는 기존 `STORYBOARD_PROVIDER`로 선택합니다. 보조 선택값은 `none`, `gemini`, `qwen`, `openai`이며
기본값 `none`은 보조를 사용하지 않는 설정입니다. 메인과 보조를 같은 Provider로 지정하면 시작 시 거절합니다.

```dotenv
STORYBOARD_PROVIDER=gemini
STORYBOARD_FALLBACK_PROVIDER=qwen
STORYBOARD_PRIMARY_TIMEOUT=60s
STORYBOARD_FALLBACK_TIMEOUT=60s
QWEN_TOKEN_PLAN_API_KEY=<sk-sp- 전용 키>
```

각 제한 시간은 1ms 이상, 2,147,483,647ms 이하로 검증합니다. 보조가 지정되면 전체 예산은 두 제한 시간의
합이고, 단독 선택에서는 메인 제한 시간만 사용합니다.

`ClaimedDiaryGenerationService`가 `StoryboardGenerationService`를 통해 메인과 선택적인 보조를 호출합니다.
Gemini·Qwen·OpenAI 스토리보드 Client는 메인일 때 `STORYBOARD_PRIMARY_TIMEOUT`, 보조일 때
`STORYBOARD_FALLBACK_TIMEOUT`과 내부 재시도 없는 설정을 사용합니다. Gemini 이미지 Client는 기존
`GEMINI_REQUEST_TIMEOUT`·`GEMINI_RETRY_ATTEMPTS`를 유지합니다. 기존 `QWEN_REQUEST_TIMEOUT` 속성은
호환성을 위해 바인딩을 유지하지만 서버의 스토리보드 호출에는 역할별 제한 시간이 우선합니다.

`AiGenerationException.providerFailureType()`은 어댑터가 SDK 오류를 정규화한 상세 정보입니다.
`NETWORK_ERROR`, `TRANSIENT_SERVER_ERROR`, `AUTH_CONFIGURATION_ERROR`, `REQUEST_REJECTED`, `CANCELLED`,
`UNKNOWN`을 구분합니다. 일시적 서버 오류는 500·502·503이며, 408·504·명시적 deadline 초과와 429는
기존 `TIMEOUT`·`RATE_LIMITED` 오류 타입으로 전달합니다. 미분류 오류는 일시적 오류로 추측하지 않습니다.
기존 `AiGenerationErrorType`, API 응답 코드와 DB 실패 코드는 유지합니다. Gemini의 일반 interrupted I/O는
스레드 인터럽트 상태에 따라 timeout과 취소를 구분합니다. 실제 대체 여부 판단은 아래 조합 서비스가 담당합니다.

### 스토리보드 Provider 조합 서비스

`StoryboardGenerationService`는 메인과 선택적인 보조 `StoryboardGenerator` 포트를 주입받습니다.
각 어댑터는 한 번의 생성을 담당하며, 조합 서비스가 호출 순서와 대체 여부를 결정합니다. 서비스는 생성 요청마다
하나의 전체 시간 예산을 시작하고, 같은 입력을 각각의 새 호출 컨텍스트로 전달합니다.

메인이 성공하면 해당 스토리보드와 토큰 사용량을 그대로 반환합니다. 메인의 `TIMEOUT`, `RATE_LIMITED`,
`OUTPUT_TRUNCATED`, `RESPONSE_PROCESSING_ERROR`는 보조 호출 대상입니다. `PROVIDER_ERROR`는 상세 분류가
`NETWORK_ERROR` 또는 `TRANSIENT_SERVER_ERROR`인 경우에만 대체합니다. 인증·설정 오류, 요청 거절, 명시적
취소, 내부 오류와 미분류 오류는 대체하지 않습니다. 호출자 스레드의 인터럽트 상태도 대체를 중단합니다.

메인 실패 후 대기 없이 보조를 한 번 호출합니다. 각 Provider의 동일 호출 재시도는 없으며, 보조가 실패하면
그 보조 오류를 최종 오류로 전달합니다. 보조가 없으면 메인 결과 또는 오류를 유지합니다. 보조의 결과를 선택하면
그 결과의 토큰만 반환하고 메인 사용량을 합산하지 않습니다. 전체 예산이 소진되면 보조 Provider를 호출하지 않으며,
전체 제한 시간 이후 도착한 결과도 거절합니다. 메인과 보조 설정에 맞는 구현체가 필요하며 같은 구현체를 중복
주입하면 조합을 거절합니다.

`StoryboardGenerationConfiguration`은 `geminiStoryboardGenerator`·`qwenStoryboardGenerator`·`openaiStoryboardGenerator` Bean 이름으로
메인과 보조 포트를 선택합니다. 선택한 Provider만 스토리보드 어댑터를 초기화하며, 보조가 `none`이면 메인만
사용합니다. 조합 서비스의 성공 결과를 기존 이미지 생성·저장·완료 처리에 전달하고, 대체 호출까지 실패했을 때
최종 오류를 DB에 저장합니다. 이미지 생성 실패는 스토리보드 대체 호출을 유발하지 않습니다.

요청 실행기는 이름이 `storyboard-attempt-`로 시작하는 가상 스레드를 호출마다 생성하고 애플리케이션 종료 시
정리합니다. 메인 작업의 취소가 늦어져도 보조가 같은 작업 스레드의 종료를 기다리지 않도록 구성합니다.

### 스토리보드 Provider 사용 기록

최종 스토리보드를 만든 Provider와 요청 모델명을 `diary_generations.storyboard_provider`와
`storyboard_model`에 저장합니다. 메인 실패 후 보조가 성공하면 보조 정보를 저장하며, 이미지 생성·저장 단계에서
실패해도 스토리보드의 Provider 정보는 최종 실패 기록에 남깁니다. 이미 확정된 생성 기록의 정보는 늦은 결과로
덮어쓰지 않습니다. 스토리보드 자체가 실패했거나 과거 기록의 정보를 알 수 없으면 두 컬럼은 `null`입니다.

V23 마이그레이션이 nullable 컬럼과 두 값이 함께 저장되도록 하는 제약을 추가합니다. 관리자 생성 이력 API
`GET /api/v1/admin/generations`에서도 `storyboardProvider`·`storyboardModel`을 조회할 수 있습니다.
추가 ENV는 없으며, 실제 요청에 사용하는 어댑터의 모델 설정을 기록합니다.

`storyboard_attempt_completed` 로그는 Provider·모델·시도 순서·메인/보조 역할·성공 여부·소요 시간과 오류
분류를 기록합니다. `storyboard_fallback_triggered` 로그는 메인·보조 Provider와 대체 사유를 기록합니다.
두 이벤트는 기존 MDC의 `generationId`로 연결하며 일기·프롬프트·응답·예외 메시지 원문을 포함하지 않습니다.

```sql
SELECT id, status, storyboard_provider, storyboard_model, token_usage,
       completed_at - created_at AS total_duration
FROM diary_generations
ORDER BY created_at DESC;
```

### 요청별 제한 시간과 취소 실행기

`StoryboardAttemptRunner`는 `StoryboardGenerator`를 한 번 호출합니다. `StoryboardGenerationBudget`을
한 생성 작업에서 공유하면 각 호출의 제한 시간은 Provider별 설정과 전체 남은 시간 중 작은 값으로 정해집니다.
메인 60초·보조 60초에서는 전체 120초이며, 작업 대기·요청 준비·응답 수신·검증 시간도 포함합니다.
실행기 내부에서 재시도하거나 보조 Provider를 선택하지 않습니다.

실행기는 복사한 `StoryboardGenerationRequest`에 요청별 `StoryboardAttemptContext`를 전달합니다.
기존 두 문자열 생성자는 컨텍스트 없이 그대로 사용할 수 있습니다. 어댑터는 컨텍스트의 남은 시간을 확인하고
`onCancellation`에 해당 HTTP 요청만 취소하는 함수를 등록할 수 있습니다. 이 함수는 신속하게 반환해야 하며,
HTTP 요청이 끝나면 반환된 등록 객체를 닫아 취소 함수를 해제합니다. 이미 취소된 컨텍스트에 등록한 함수는
즉시 실행되므로, 늦게 만들어진 HTTP 요청도 취소할 수 있습니다.

제한 시간 초과는 `TIMEOUT`, 호출자 인터럽트는 `CANCELLED`로 전달하며 호출자의 인터럽트 상태를 유지합니다.
취소 함수 실행 후 해당 작업을 인터럽트하고, 제한 시간을 넘긴 결과는 반환하지 않습니다. 다른 요청의 컨텍스트와
공유 실행기를 취소하지 않습니다. 호출자의 MDC를 작업 스레드에 전달하고 완료·실패 시 이전 MDC를 복원합니다.

### Provider HTTP 취소 연결

Gemini는 스토리보드 전용 `Client`·`Models`와 이미지용 `Client`·`Models`를 이름으로 구분해 주입합니다.
Express와 Vertex 모두 같은 인증 팩토리에 전용 HTTP 옵션을 전달합니다. 스토리보드 SDK 설정은 `attempts=1`과
빈 재시도 상태 코드 목록입니다. SDK 1.65.0에서는 시도 횟수만 1로 설정하면 일부 HTTP 오류 뒤에 대기가 남으므로
상태 코드 목록도 비워 즉시 오류를 전달합니다.

`GeminiStoryboardCallScope`는 동기 SDK 호출 동안만 요청 컨텍스트를 연결하고, 전용 OkHttp 리스너의
`callStart`에서 해당 `Call.cancel()`을 등록합니다. Call 생성 시에는 변경하지 않고, HTTP 완료·실패 시 등록을
해제합니다. SDK 호출이 실패해도 이전 스레드 컨텍스트를 복원합니다. 요청별 `HttpOptions.timeout`에는
컨텍스트의 남은 시간을 밀리초로 올림해 넣으며, 0ms가 무제한으로 처리되지 않도록 최소 1ms를 사용합니다.

Qwen은 `QwenChatClient`가 만든 Call에 취소 함수를 등록하고 남은 시간을 해당 Call의 timeout에 적용합니다.
OpenAI의 `OpenAiChatClient`도 같은 방식으로 취소 함수와 남은 시간을 연결합니다.
본문·SSE 읽기가 끝나거나 실패하면 등록을 해제합니다. 직접 생성하는 클라이언트의 컨텍스트 없는 호출은
생성자에 전달한 HTTP Client의 제한 시간을 사용합니다. 서버에서는 역할별 제한 시간으로 Client를 구성합니다.
세 Provider 모두 취소 컨텍스트의 `TIMEOUT`·`CANCELLED`를 유지하며, 늦은 응답의 검증 오류가
응답 처리 오류로 덮어쓰지 않도록 검사합니다.

`SingleAttemptHttpTransport`는 연결 재시도와 리디렉션을 비활성화하고 요청 본문을 재전송하지 않도록 표시합니다.
OkHttp의 `503 + Retry-After: 0` 자동 후속 호출도 방지합니다. 이 설정은 이미지 Client에 적용하지 않습니다.
테스트는 로컬 HTTP 서버에서 지연된 헤더·본문 취소, 동시 요청 격리, 오류 응답·연결 실패의 실제 전송 횟수를 확인합니다.

외부 생성 어댑터를 비활성화하면 조합 서비스와 실행기를 초기화하지 않습니다. 이미지 생성에는 이 실행기를 적용하지 않습니다.

### 탈퇴 후 남은 이미지 확인

탈퇴할 때 삭제할 이미지 목록과 회원 DB 삭제를 함께 저장한 뒤 S3와 R2 삭제를 시도합니다.
파일 삭제와 목록 제거가 성공한 작업만 목록에서 사라집니다. 실패하거나 아직 처리되지 않은 작업은
`withdrawal_image_cleanup_tasks`에 남습니다. 자동 재시도나 정기 실행은 하지 않습니다.

운영자가 필요할 때 아래 조회로 남은 작업을 확인하고 수동 정리합니다. 목록에는 이미 삭제됐지만
목록 제거에 실패한 파일도 있을 수 있습니다. 실제 파일 삭제 여부를 확인한 뒤 해당 목록을 제거합니다.
S3 일기 이미지 작업은 기존 삭제 코드와 같이 원본과 썸네일까지 함께 확인해야 합니다.
이미지 경로는 일반 로그나 조회 결과 공유에 포함하지 않고, 필요한 경우에만 삭제 작업 테이블에서 확인합니다.

```sql
SELECT storage, count(*) AS pending_count, min(created_at) AS oldest_created_at
FROM withdrawal_image_cleanup_tasks
GROUP BY storage;
```

### 피드 S3 이미지 주소 캐시

`S3_URL_CACHE_ENABLED=true`로 설정하고 백엔드를 다시 시작하면 피드 목록과 상세의 S3 서명 주소를
백엔드 프로세스에서 재사용합니다. 기본값은 `false`입니다. 피드 데이터와 접근 권한은 매번 기존대로
조회합니다. R2 대체 조회가 설정된 환경에서는 응답마다 첫 이미지의 S3 존재를 확인하며 R2 주소는
요청마다 발급합니다. 피드 게시, 일기와 관리자 조회는 기존 발급 방식을 사용합니다.

- 환경과 버킷이 고정된 인스턴스에서 이미지 키별로 Caffeine에 최대 500개를 보관합니다. 약 8MB는
  부하 시험에서 관찰할 메모리 예산입니다.
- 응답 만료는 서명과 같은 자격의 만료 중 이른 시각입니다. 남은 시간이 1분과 시계 오차 여유 5초의
  합 이하이면 갱신합니다. 자격 만료를 모르면 주소를 발급하되 보관하지 않습니다.
  보관한 주소는 각각의 만료 5초 전에 캐시에서 제거합니다. 조회는 제거 시점을 연장하지 않습니다.
  `S3_ACCESS_URL_TTL`이 65초 이하이면 캐시를 켜도 기존 S3 발급 경로를 사용합니다.
- 같은 키의 갱신은 하나만 실행합니다. 발급에 실패하면 같은 키의 재시도를 5초간 쉬고, 갱신이 실패하거나
  대기가 끝났을 때 시계 오차 여유를 빼고도 유효한 이전 주소가 있으면 반환합니다.
- 기본 상한은 서명 실행 4개, 실행 대기열 64개, 응답 대기 요청 64개입니다. 실패 대기 상태도 제한합니다.
  캐시가 적용된 피드 응답은 S3 존재 확인, R2 조회와 서명 대기에 `S3_URL_CACHE_WAIT_TIMEOUT`을
  한 번만 적용합니다. 기본 `1s`는 기능 검증용 상한이며, 주소를 준비하면 즉시 반환합니다.
  같은 설정만큼 대기열에서 기다린 작업은 서명 전에 건너뜁니다. 응답 대기가 끝나도 이미 시작한
  발급은 계속 진행합니다. 조회 응답에서 주소를 발급하지 못한 사진의 주소와 만료 시각은 `null`입니다.

재시작하면 빈 캐시에서 요청을 받습니다. 배포 전 실제 자격 만료 제공 여부와 빈 캐시의 초기 응답을 확인하고,
첫 페이지 반복과 여러 페이지 순환을 각각 같은 조건에서 캐시 전후로 측정해 대기 상한을 정합니다.
[지표 확인 방법](../deploy/monitoring/README.md#피드-s3-주소-캐시-지표)을 참고합니다.

### 관리자 엽서 인쇄 이미지

관리자 생성 이력에서 고른 만화를 행사용 엽서 프레임과 합성해 인쇄할 수 있도록
`GET /api/v1/admin/generations/{generationId}/postcard-image`가 이미지 접근 주소와 만화 제목을 반환합니다.
합성과 인쇄는 관리자 브라우저에서 하며 백엔드는 이미지를 처리하지 않습니다.

- 생성에 성공했고 일기가 삭제되지 않은 경우에만 응답합니다. 그 밖에는 `404 GENERATION_NOT_FOUND`입니다.
- 인쇄 화질을 위해 같은 폴더의 원본(`image.png`, `image.jpg`, `image.webp` 순)을 저장소에서 확인해
  있으면 원본 주소를, 없으면 상세 이미지 주소를 발급합니다. 응답에 저장소 키는 담지 않습니다.
- 관리자는 이 경로로 신고되지 않은 사용자의 만화도 볼 수 있습니다. 행사 운영 목적 밖에서는 사용하지 않습니다.

## 테스트

```shell
./gradlew test
```

일반 `test`와 서버 `bootJar`는 기존 원문 전환 도구를 컴파일하지 않습니다. 전환 도구를 빌드하고
검증할 때만 `backend/`에서 다음 명령을 별도로 실행합니다.

```shell
./gradlew maintenanceJar maintenanceTest
```

도구 코드는 `src/maintenance/java`, 전용 테스트는 `src/maintenanceTest/java`에 있습니다.
산출물은 `build/maintenance/harudle-diary-source-maintenance.jar`입니다. 전용 DB 테스트도 Docker가 필요합니다.
서버에는 완료 검사와 공통 암호화 코드를 유지하고, 수동 전환 코드는 넣지 않습니다.
[유지보수 이미지 준비와 실행](../deploy/README.md#기존-원문지문의-온라인-전환-423)을 따릅니다.

통합 테스트는 Testcontainers가 PostgreSQL 컨테이너를 실행하므로 Docker가 필요합니다. Docker를 사용할 수 없는
환경에서는 `@Testcontainers(disabledWithoutDocker = true)`가 설정된 테스트만 자동으로 건너뛰어집니다.
Docker 실행을 필수로 요구하는 테스트는 엔진이 준비되어 있어야 실행할 수 있습니다.

Spring 통합 테스트는 `TestcontainersConfiguration`을 `@Import`하여 PostgreSQL 컨테이너를 Spring Bean으로
사용합니다. 컨텍스트 설정이 같은 테스트 클래스는 캐시된 Spring 컨텍스트와 컨테이너를 함께 재사용합니다.
컨테이너는 컨텍스트가 종료될 때 다른 Bean이 정리된 뒤 종료됩니다. 테스트별 mock, 프로필 또는 추가 설정이
다르면 별도 컨텍스트와 컨테이너가 생성됩니다.
암호화 저장 테스트도 `ServiceIntegrationTestSupport`의 기본 실행 환경을 공유합니다. 외부 AI와 이미지 저장소의
대역은 실제 생성 검증 메서드 안에서만 만들고, 전용 실행기는 검증이 끝나면 종료합니다. reader의 작성 차단
설정 검증은 별도 컨텍스트를 사용하고, DB 전체를 초기화하는 키 최초 준비와 스키마 변경 검증은 격리를 유지합니다.

일반 서비스 통합 테스트는 `ServiceIntegrationTestSupport`의 공통 JWT mock을 사용합니다. 실제 Bean을 사용한
MockMvc 통합 테스트는 `@MockMvcIntegrationTest`로 프로필 이미지 URL과 MVC 설정을 공유합니다. 카테고리 JPA
테스트는 `CategoryJpaTestConfiguration`에 실제 생성·조회·수정 서비스를 함께 등록하여 컨텍스트를 재사용합니다.
목적이 같은 테스트는 `support` 패키지의 공통 지원 클래스를 사용합니다.

| 지원 클래스 | 대상 |
| --- | --- |
| `FeedInteractionPersistenceTestSupport` | 댓글·알림·좋아요 영속성 테스트 (MockMvc, 프로필 조회 spy, 푸시 예약 mock) |
| `FeedPersistenceTestSupport` | 피드 게시·조회·삭제 영속성 테스트 (카테고리·프로필·좋아요 조회와 푸시 예약 mock) |
| `AuthJpaTestSupport` | 회원·인증·프로필 `@DataJpaTest` (외부 경계만 mock) |

추가 mock, spy 또는 고정 Clock이 필요한 테스트는 해당 설정을 유지합니다. 설정을 묶은 그룹은
`IntegrationTestContextConfigurationTest`가 같은 컨텍스트 캐시 키를 쓰는지 확인합니다.

같은 MVC 컨텍스트를 공유하는 테스트는 실제 CSRF Cookie와 Header를 사용합니다. Spring Security 테스트의
`csrf()` post-processor는 공유 필터의 토큰 저장소를 세션 방식으로 바꿀 수 있어 Cookie 기반 테스트에 영향을 줍니다.

DB를 공유하는 테스트는 트랜잭션 롤백 또는 명시적인 fixture 삭제로 데이터를 정리해야 합니다. 다른 스레드에서
커밋하는 동시성 테스트도 생성한 데이터를 정리합니다. `Flyway.clean()`이나 이전 스키마를 검증하는 테스트는
공통 컨테이너 대신 클래스별 컨테이너를 사용하여 Spring 통합 테스트의 DB와 격리합니다.
이런 테스트가 매번 같은 상태의 DB를 준비한다면 `MigrationTemplateDatabase`를 사용합니다. 상태별로 처음 한 번만
준비 코드를 실행해 PostgreSQL 템플릿 DB로 저장하고, 다음 테스트부터는 템플릿을 복사해 같은 상태에서 시작합니다.
Flyway 이력까지 복사되며, role처럼 클러스터 전체에 속한 객체는 복사되지 않으므로 테스트가 직접 정리합니다.

테스트 클래스를 여러 JVM에 나눠 동시에 실행하려면 `testMaxParallelForks`를 지정합니다. JVM마다 컨텍스트 캐시와
DB 컨테이너를 따로 가지므로 테스트 간 DB 격리는 같고, 메모리와 Docker 사용량은 JVM 수만큼 늘어납니다.
지정하지 않으면 JVM 하나로 실행하며, PR CI는 `2`를 사용합니다.

```shell
./gradlew test -PtestMaxParallelForks=2
```

로컬 메모리가 부족하면 다음처럼 테스트 JVM의 컨텍스트 캐시 크기를 줄이고 필요한 그룹만 실행할 수 있습니다.
캐시에서 제거된 컨텍스트는 연결된 컨테이너도 종료합니다. 작은 캐시는 재초기화 횟수를 늘릴 수 있으므로,
옵션을 지정하지 않은 CI 실행은 Spring의 기본 캐시 크기 32를 사용합니다.

```shell
./gradlew test -PtestContextCacheMaxSize=4 \
  --tests 'com.harudle.category.service.CategoryCreateServiceTest' \
  --tests 'com.harudle.category.service.DefaultCategoryReaderTest'
```

`testContextCacheMaxSize`와 `testMaxParallelForks`는 양의 정수여야 합니다. Docker 엔진이 준비되어 있는지는 테스트 전에 `docker info`로
확인합니다. Docker Desktop 자체가 시작 단계에서 종료되는 경우에는 테스트 실행과 별도로 Desktop 로그를 확인합니다.

Testcontainers의 PostgreSQL로 애플리케이션을 직접 실행하려면 다음 명령을 사용합니다.

```shell
./gradlew bootTestRun
```

### GitHub Actions 빌드 캐시

PR CI는 `gradle/actions/setup-gradle`로 Gradle 실행 파일, 의존성과 컴파일 결과를 저장하고 복원합니다.
`cache-read-only: false`로 PR 실행에서도 결과를 저장하므로, 같은 PR을 다시 실행할 때 사용할 수 있습니다.
다른 PR에 저장된 캐시는 공유되지 않습니다. 새 PR은 병합 대상 브랜치와 기본 브랜치에 저장된 캐시도 찾습니다.

PR 검증과 수동 테스트는 다음 명령을 실행합니다.

```shell
./gradlew --no-daemon --console=plain --build-cache test --rerun -PtestMaxParallelForks=2
```

PR CI는 테스트 클래스를 JVM 2개에 나눠 실행합니다. 수동 실행에서 메모리가 부족하면 이 옵션을 빼고 실행합니다.
PR CI는 위 일반 테스트 외에 `maintenanceTest`도 별도로 실행합니다.
일기 원문 암호화 배포 검사는 일반 테스트와 의존 관계가 없으므로 `Backend Crypto Checks` Job에서 동시에 실행합니다.
이 Job은 키 사전 검사와 배포 선택 스크립트, 부하 테스트 도구의 PostgreSQL 복구 테스트, 서버 JAR과 전환 도구 JAR의
실제 실행 검증을 수행합니다. Gradle 캐시는 `Backend Test` Job만 저장하고 이 Job은 읽기만 합니다.
두 JAR의 실제 실행 검증을 통과하면 전환 도구 JAR, 체크섬과 실제 빌드 및 PR 원본 커밋 정보를 다운로드 산출물로
제공합니다. 다운로드 기간이 끝나면 사라질 수 있으므로 복구에 필요한 원본과 이미지는 별도 보관해야 합니다.

`--build-cache`는 입력이 같은 컴파일 결과를 재사용합니다. `test --rerun`은 테스트를 매번 실행하게 하며,
컴파일 작업은 다시 실행하도록 강제하지 않습니다. 소스나 의존성이 바뀌면 필요한 컴파일을 다시 수행합니다.

#### 병합 후 공통 캐시 생성

`develop-backend`에 백엔드 소스, Gradle 설정, Wrapper 또는 `test.yml` 변경이 들어오면
같은 `backend-test` Job에서 다음 명령을 실행합니다.

```shell
./gradlew --no-daemon --console=plain --build-cache classes testClasses
```

소스와 테스트 코드를 컴파일하고 결과를 해당 브랜치의 캐시에 저장합니다. 이 실행에서는 테스트, Docker 준비,
WebP 설치와 프론트엔드 검증을 생략합니다. 백엔드 문서나 프론트엔드만 바뀐 push는 공통 캐시를 만들지 않습니다.
PR 검증과 캐시 생성은 이벤트별로 실행 그룹을 나눠 서로 취소하지 않도록 합니다.

`develop-backend` 대상의 새 PR은 이 캐시를 가져올 수 있습니다. `dev`, `stage`, `main`에는
별도의 공통 캐시를 만들지 않습니다. 캐시를 만드는 시간도 추가되므로, 후속 PR에서 줄어든 시간과 함께 비교합니다.

#### 캐시 재사용 확인

같은 커밋의 첫 실행이 성공한 뒤 GitHub Actions에서 해당 실행을 다시 실행합니다.
`Set up Gradle`의 복원 로그와 `Post Set up Gradle`의 저장 결과를 확인하고, 다음 Gradle 로그를 확인합니다.

```text
> Task :compileJava FROM-CACHE
> Task :compileTestJava FROM-CACHE
> Task :test
```

`test`가 `FROM-CACHE`나 `UP-TO-DATE`로 생략되지 않았는지도 확인합니다.
공통 캐시는 병합 후 `Backend Compile Cache` 실행에서 저장 성공을 확인하고, 해당 브랜치 대상의 새 PR에서
처음 가져온 캐시 키와 위 컴파일 로그를 확인합니다. 입력이 바뀐 작업은 다시 컴파일할 수 있습니다.
캐시 저장과 복원을 포함한 Backend Test Job 전체 시간을 비교해야 실제 시간 절감 여부를 알 수 있습니다.
새 캐시를 처음 만드는 실행은 복원할 결과가 없을 수 있습니다. AWS CodeBuild의 S3 캐시는 별도 설정입니다.

## 기본 정책

- JPA의 Open Session in View는 비활성화되어 있습니다.
- Hibernate는 스키마를 자동 변경하지 않고 시작 시 스키마를 검증합니다.
- 인증 구현 전까지 Spring Security의 기본 보안 설정이 적용되어 모든 API가 보호됩니다.

## 이미지 생성의 OpenAI 대체 호출

### 메인 이미지 제공자 선택

`IMAGE_PROVIDER`로 이미지 생성을 담당할 제공자를 선택합니다. 기본값은 `gemini`입니다.
OpenAI를 바로 호출해 결과를 확인하려면 다음 값을 설정하고 백엔드를 재시작하거나 컨테이너를 재생성합니다.

```dotenv
IMAGE_PROVIDER=openai
IMAGE_FALLBACK_PROVIDER=none
OPENAI_API_KEY=서버에만-저장하는-API-키
```

`OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_TIMEOUT`, `OPENAI_IMAGE_QUALITY`는 아래 기본 설정을 함께 사용합니다.
이미지 비율도 기존 `GEMINI_IMAGE_ASPECT_RATIO`를 사용합니다. 이미지 단계만 바뀌며 스토리보드는 기존
`STORYBOARD_PROVIDER` 설정을 따릅니다. 메인과 대체 제공자가 모두 OpenAI이면 시작 시 설정 오류로 거절합니다.

| IMAGE_PROVIDER | IMAGE_FALLBACK_PROVIDER | 이미지 생성 방식 |
| --- | --- | --- |
| `gemini` | `none` | Gemini만 사용합니다. |
| `gemini` | `openai` | Gemini가 429 또는 시간 초과로 실패하면 OpenAI를 한 번 호출합니다. |
| `openai` | `none` | Gemini 이미지 호출 없이 OpenAI를 바로 사용합니다. |

Gemini만 사용하도록 되돌리려면 `IMAGE_PROVIDER=gemini`와 `IMAGE_FALLBACK_PROVIDER=none`을 설정합니다.

### Gemini 실패 시 OpenAI 대체 호출

Gemini 이미지 생성이 429 또는 시간 초과로 실패하면 OpenAI Images API를 직접 호출할 수 있습니다.
일반 생성과 관리자 이미지 복구에 같은 처리를 적용합니다. Codex SDK와 별도 worker는 사용하지 않습니다.
기본값은 비활성화이며, 다음 환경 변수로 켭니다. 키는 프론트엔드나 저장소에 넣지 않습니다.

```dotenv
IMAGE_PROVIDER=gemini
IMAGE_FALLBACK_PROVIDER=openai
OPENAI_API_KEY=서버에만-저장하는-API-키
OPENAI_IMAGE_MODEL=gpt-image-2.5-flare
OPENAI_IMAGE_TIMEOUT=180s
OPENAI_IMAGE_QUALITY=medium
```

모델은 Flare와 고정 버전 `gpt-image-2.5-flare-2026-09-08`을 지원합니다.
이미지 비율은 Gemini와 같은 `GEMINI_IMAGE_ASPECT_RATIO`를 사용합니다.
OpenAI 전용 크기 환경 변수는 없습니다. `1:1`은 `1024x1024`, `9:16`은 `864x1536`,
`16:9`는 `1536x864`로 변환하며 Gemini에서 허용하는 나머지 비율도 그대로 유지합니다.
두 제공자의 실제 픽셀 수까지 같다는 뜻은 아닙니다.
품질은 `low`, `medium`, `high`, `xhigh`, `max`, `auto`를 지원합니다.
제한 시간은 1초 이상, 300초 이하입니다. 활성화 상태에서 키나 설정이 잘못되면 앱 시작이 실패합니다.

```mermaid
flowchart TD
    input["스토리보드, 그림체 지시문, 참조 이미지"] --> provider{"IMAGE_PROVIDER"}
    provider -->|gemini| gemini["Gemini 이미지 생성"]
    provider -->|openai| openai["OpenAI Flare 직접 호출"]
    gemini -->|성공| storage["기존 이미지 저장"]
    gemini -->|429 또는 시간 초과| fallback{"OpenAI 대체 호출 설정"}
    fallback -->|활성화| openai
    fallback -->|비활성화| failure["생성 실패 처리"]
    openai -->|성공| storage
    openai -->|실패| failure
    gemini -->|그 밖의 오류| failure
```

두 제공자는 같은 스토리보드와 참조 이미지를 사용합니다. OpenAI 요청에는 그림체와 참조 사용 지시,
스토리보드를 하나의 지시문으로 합칩니다. 참조 이미지는 Base64 data URL로 담아
`POST https://api.openai.com/v1/images/edits`로 보내며, PNG 응답을 기존 저장 처리에 전달합니다.
지시문은 최대 32000자, 입력 JSON은 최대 20MiB, 응답 JSON은 최대 28MiB,
변환한 PNG는 최대 20MiB로 제한합니다. 참조 형식은 PNG, JPEG, WebP를 지원합니다.

메인이 Gemini이고 대체 호출을 켜면 Gemini와 OpenAI는 각각 한 번만 호출하며 자동 재시도와 리다이렉트를 사용하지 않습니다.
기본 호출 제한 시간의 합은 Gemini 180초와 OpenAI 180초로 360초입니다.
입력 준비와 응답 변환, 저장 시간은 별도이며 일기 전체 작업에는 기존 처리 제한 시간이 적용됩니다.
시간 초과나 취소 시 백엔드 HTTP 요청을 취소하지만 OpenAI 측 작업과 과금 취소를 보장하지 않습니다.
작업 취소와 그 밖의 Gemini 오류는 대체 호출을 시작하지 않습니다.
`IMAGE_FALLBACK_PROVIDER=none`이면 기존 Gemini 재시도 설정을 유지합니다.

호출 수는 `harudle.image.fallback.calls`, 소요 시간은 `harudle.image.provider.duration`에
`provider=openai`로 기록합니다. 응답 검증 실패는 `harudle.image.response.failures`에 고정된 `reason`으로
기록하며 `event=openai_image_response_rejected` 로그에도 같은 값을 남깁니다. 키, 참조 이미지, 응답 본문과
파서 예외 원문은 기록하지 않습니다. 초기 수집 때 0을 읽을 수 있도록 OpenAI 지표는 생성기 등록 때 준비합니다.
수집 설정과 대시보드 적용 순서는 [OpenAI 지표 안내](../deploy/monitoring/README.md#openai-이미지-대체-생성-지표)를 따릅니다.
서버 동시 실행 수는 기존 `GENERATION_WORKER_CONCURRENCY`를 따릅니다.
관리자 복구는 별도 요청이므로 이 값이 모든 OpenAI 호출의 공통 동시 실행 상한은 아닙니다.

기존 `IMAGE_FALLBACK_PROVIDER=codex` 설정은 지원하지 않습니다.
전환 시 Codex worker 환경 변수 대신 위 설정을 넣고 백엔드를 재시작하거나 컨테이너를 재생성합니다.
활성화 전에 [원문 정책 대조](<docs/adr/약관과 동의/2026-10-25-약관과 개인정보처리방침 대조 기록-작성자 미기재.md>)의 외부 처리 업체 확인 항목을 검토합니다.
환경별 OpenAI 사용 여부, 전송하는 스토리보드와 그림체 지시문, 참조 이미지, 처리 국가와 보유기간을
확인하고 필요한 위탁과 국외 이전 고지, 동의 등 처리 근거가 실제 정책에 반영됐는지 기록합니다.
OpenAI 프로젝트의 Flare 사용 권한과 결제를 확인하고, 소수의 실제 요청으로 그림체와 생성 시간,
비용을 확인한 뒤 활성화합니다. `none`으로 되돌린 뒤 재생성하면 대체 호출이 꺼집니다.

API 형식은 [OpenAI 공식 문서](https://developers.openai.com/api/reference/resources/images/methods/edit)를 따릅니다.

## iOS Apple 네이티브 로그인 (개발 중)

기존 웹 로그인 설정의 `APPLE_LOGIN_ENABLED=true`와 Apple 개인 키를 사용한다.
iOS Bundle ID는 Apple Developer에 등록된 `com.harudle.app`을 사용한다.
웹 Services ID는 기존 `APPLE_CLIENT_ID` 설정을 그대로 사용한다.

웹뷰에서 먼저 `GET /api/v1/auth/csrf`를 호출하고 반환된 토큰을 두 POST의
`X-XSRF-TOKEN` 헤더로 보낸다. 같은 웹뷰의 쿠키와 세션을 유지한다.
`POST /api/v1/auth/apple/native/nonce`의 `nonce`를 RN에 전달하고 Apple 로그인
요청의 nonce로 변형 없이 사용한다. RN에서 반환된 `authorizationCode`와
`identityToken`을 웹뷰가 `POST /api/v1/auth/apple/native/login`에 JSON으로 보낸다.
성공 시 204 응답과 기존 Refresh Token 쿠키를 받는다. 이후 기존 `/auth/refresh`를
호출한다. nonce는 5분 동안 유효하고 실패를 포함해 로그인 시도 시 소모된다.
실패 또는 취소 후 재시도할 때는 새 nonce를 발급받는다.

RN에서 받은 ID 토큰은 nonce 검증에 사용한다. 인증 코드는 Apple에서 교환하고,
두 토큰의 서명과 발급자, 대상 앱, 만료 시각 및 사용자 식별자를 확인한다.
실제 Apple 서버와 iOS 개발 빌드의 통합 검증 전에는 배포하지 않는다.
