# Docker deployment

이 구성은 EC2 호스트 Nginx가 HTTPS를 종료하고, Docker Compose의 프론트 Nginx로 요청을 전달하는 구조입니다.

```text
Internet -> host Nginx/Certbot -> 127.0.0.1:3000
                                 -> frontend Nginx
                                    -> React static files
                                    -> /api/* -> backend:8080 -> DB EC2 PostgreSQL/S3/Gemini
```

## 만료된 Refresh Token 정리

백엔드는 기본적으로 매일 한국 시간 새벽 4시에 만료된 Refresh Token을 삭제합니다.
서버 `.env`의 `REFRESH_TOKEN_CLEANUP_CRON`과 `REFRESH_TOKEN_CLEANUP_ZONE`으로 실행 시각을 바꿉니다.
기본값은 각각 `0 0 4 * * *`와 `Asia/Seoul`입니다.
`REFRESH_TOKEN_CLEANUP_CRON=-`로 설정하면 예약 실행을 끕니다.
변경 후에는 백엔드 컨테이너를 재생성해야 합니다.
CloudWatch 앱 로그에서 `event=refresh_token_cleanup_run`의 `deletedCount`와 `durationMs`를 확인합니다.
실패 로그는 `event=refresh_token_cleanup_failed`이며 다음 예약 시각에 다시 실행합니다.
기존 만료 토큰이 많이 쌓였다면 첫 실행 전 대상 건수와 DB 부하를 확인합니다.

## EC2 최초 설정

앱 서버는 Amazon Linux 2023 ARM64입니다. 패키지는 `dnf`로 설치하며 Ubuntu의 `apt`, `sites-available` 방식은 사용하지 않습니다.

Docker, Docker Compose 2.24.4 이상, `jq`를 설치합니다. 검증 컨테이너의 로그 설정을 완전히
교체하는 [`!override`는 Compose 2.24.4 이상](https://docs.docker.com/reference/compose-file/merge/#replace-value)이 필요합니다.
`BeforeInstall`은 도구가 없으면 기존 배포 파일을 정리하기 전에 중단합니다.

CodeDeploy가 사용하는 고정 경로에 운영 환경 파일을 만들고 실제 값으로 교체합니다. 이 파일은 Git에 커밋하거나 CodeBuild 아티팩트에 포함하지 않습니다.

```bash
sudo mkdir -p /opt/harudle
sudo vi /opt/harudle/.env
sudo chmod 600 /opt/harudle/.env
```

EC2에서는 `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`을 설정하지 않습니다. S3 접근에는 인스턴스의 `ec2-project` IAM Role을 사용합니다.

`.env.docker.example`은 운영 환경 예시입니다. 개발 서버에서는 다음 표의 dev 값을 사용합니다. 두 환경 모두 `SPRING_PROFILES_ACTIVE=prod`를 사용하더라도 이미지 환경은 `DEPLOY_ENV`로 구분합니다.

서버 `.env`의 기존 `SHARE_PUBLIC_BASE_URL`을 `FEED_PUBLIC_BASE_URL`로 교체하고, 해당 환경의 프론트 피드 페이지 주소를 설정합니다. 운영 환경 예시는 다음과 같습니다.

일기 원문 암호화 배포 전에는 각 환경의 `/opt/harudle/.env`에 독립적인 32바이트 Base64
`DIARY_SOURCE_TEXT_KEY_BASE64`와 신뢰할 수 있는 `/etc/harudle/diary-key-checks.json`을 준비해야 합니다.
후보 이미지가 기존 검증 자료를 복호화하고 HMAC을 확인한 뒤, #423 전환 완료 `ready`까지
성공해야 컨테이너를 교체합니다. 미완료면 #442 호환 앱을 계속 제공하며 후보 CLI로 전환합니다.
같은 ID에 다른 32바이트 키를 넣어 검증이 실패하면 기존 컨테이너를 교체하지 않습니다. 앱 자체도
`prod` 프로필이거나 배포 모드 환경 변수가 있으면 앱 시작 시 같은 검증을 요구합니다.
키와 검증 자료는 배포마다 재생성하지 않습니다.
키는 JWT 키와 재사용하지 않습니다. 암호문을 쓰기 시작한 뒤의 복구 대상은 먼저 성공시켜 둔
암호화 호환 `reader` 배포본입니다. #423 완료 이후에는 v1-only reader를 새 복구 기준으로
성공·보존하고 이전 평문 호환 배포본을 복구 목록에서 제외합니다. 전환 순서와 키 교체·복구 조건은
[일기 원문 암호화 운영 안내](../backend/docs/diary-source-text-encryption.md)를 따릅니다.

배포·키 변경·복원·이미지 정리는 동시에 수행하지 않으며, 검증 시작부터 교체 완료까지 `.env`,
Compose, canary와 후보 이미지 태그를 바꾸지 않습니다. 검증과 교체는 파일을 다시 읽으므로 이
운영 전제를 지키지 않으면 검증한 입력과 실제 컨테이너 입력이 달라질 수 있습니다. 앱 시작 검증은
잘못된 키로 쓰기를 시작하는 것을 막지만 교체 후의 시작 실패까지 무중단으로 복구하지는 않습니다.

JVM 설정은 `JAVA_OPTS`를 사용합니다. `JAVA_TOOL_OPTIONS`, `JDK_JAVA_OPTIONS`, `_JAVA_OPTIONS`는
JVM이 값을 stderr에 자동 출력하므로 배포의 최종 환경과 런타임 entrypoint에서 비어 있지 않으면
거절합니다. 배포 전 검증은 종료 0과 정확한 `{"verified":true}` 한 줄을 함께 확인합니다. `-version`,
`--dry-run`처럼 Main을 실행하지 않고 정상 종료하는 Java 옵션을 검증 성공으로 처리하지 않습니다.
one-off 검증에만 JVM 통합 로그를 끄며 실제 앱의 GC 로깅 설정은 유지합니다.

```dotenv
FEED_PUBLIC_BASE_URL=https://www.harudle.com/feeds
```

`prod` 프로필은 이 값에 로컬 기본값을 적용하지 않습니다. 누락·빈 값·잘못된 URL이면 백엔드 애플리케이션 시작이 실패합니다. 개발 서버도 `prod` 프로필을 사용하므로 개발 프론트의 `/feeds` 주소를 명시해야 합니다.

| 항목 | dev | prod |
| --- | --- | --- |
| CodeDeploy 배포 그룹 | `harudle-dev` | `harudle-prod` |
| `DEPLOY_ENV` | `dev` | `prod` |
| `S3_BUCKET` (기존 계정) | `techcourse-project-2026` | `techcourse-project-2026` |
| `S3_BUCKET` (새 계정) | `harudle-dev-<계정번호>-seoul` | `harudle-prod-<계정번호>-seoul` |
| `S3_GENERATED_PREFIX` | `harudle/generated/diary-images/dev` | `harudle/generated/diary-images/prod` |
| `S3_REFERENCE_PREFIX` | `harudle/references/generation/dev` | `harudle/references/generation/prod` |

`HARUDLE_GENERATION_PROMPT_BOOTSTRAP_IMAGE_ASSET_OBJECT_KEY`에는 해당 환경의 기준 이미지 prefix 아래에 복사하고 검증한 **실제 파일 key**를 설정합니다. 예제의 실제 파일명은 `05-reference-style-asset.png`이며 DB 프롬프트가 참조하는 06 기준 이미지도 함께 이전해야 합니다. 이 설정만 바꿔도 기존 DB의 프롬프트나 일기 이미지 key가 변경되지는 않습니다. 기존 이미지·기준 이미지 복사 검증과 DB 참조 전환을 완료한 뒤 새 설정으로 배포합니다. 자세한 전환 순서는 [이미지 저장소 분리 절차](../docs/image-storage-isolation.md)를 따릅니다.

위 네 변수는 `.env`에 `이름=값`으로 각각 한 번씩 적습니다. 따옴표와 CRLF는 지원하지만 `export 이름=값`, `이름: 값`, 값 없는 선언은 거절합니다. 변수 치환이나 줄 끝 주석은 사용하지 않습니다. prefix 끝에는 `/`를 붙이지 않습니다. 초기화용 기준 이미지 key는 배포 검사의 필수값이 아니며, 프롬프트 초기화 기능을 사용할 때 설정합니다.

`DEPLOYMENT_GROUP_NAME`은 CodeDeploy가 제공합니다. `.env`에 넣지 않습니다. 배포 대상과 `.env`의 네 값이 다르거나 값이 빠지면 컨테이너 실행 전에 중단합니다.

이미지 설정은 서버 `.env`에서 관리합니다. 검사는 `.env` 선언과 Docker Compose가 해석한 최종 `backend.environment`의 네 값을 모두 배포 대상과 비교하므로, Compose의 `environment`나 추가 `env_file`이 값을 바꾸어도 컨테이너 실행 전에 중단합니다. Compose JSON과 파싱 오류 원문은 출력하지 않습니다. 별도 Spring·Java 옵션으로 덮어쓴 값은 추적하지 않으므로 다른 위치에 이미지 설정을 중복해서 넣지 않습니다.

#### S3 버킷 검사

1. 새 앱 서버에서는 배포 파일과 별도로 `/etc/harudle/expected-bucket`을 준비합니다. 표의 `<계정번호>`를 앞자리 0을 포함한 AWS 계정 번호 12자리로 바꿉니다. 버킷 이름만 한 줄로 저장합니다. 파일은 root가 소유하고 권한은 `600`으로 설정합니다.
2. `/opt/harudle/.env`의 `S3_BUCKET`에 같은 이름을 한 번만 지정합니다. 이미지 경로는 기존과 같습니다.
3. 배포 검사에서는 CodeDeploy 그룹에 맞는 이름인지 확인합니다. 서버 파일, `.env`, Compose가 해석한 버킷이 모두 같아야 통과합니다. 서버 파일이 비어 있거나 여러 줄이거나 심볼릭 링크이면 배포가 중단됩니다.

이 파일이 없는 기존 서버는 `techcourse-project-2026`만 허용합니다. 검사 코드를 바꿔도 이미지나 DB 기록은 그대로 유지됩니다.

Docker bridge 네트워크 안의 백엔드가 EC2 Instance Metadata Service(IMDSv2)에서 IAM Role 자격 증명을 받을 수 있도록, EC2 인스턴스의 `Metadata response hop limit`을 `2`로 설정해야 합니다. AWS 콘솔에서 인스턴스를 선택하고 `Actions > Instance settings > Modify instance metadata options`에서 변경합니다. `Http tokens`는 `required`로 유지합니다.

EC2의 이미지 로드와 컨테이너 실행은 아래 CodePipeline 배포 절차를 사용합니다.

피드 S3 주소 캐시는 기본적으로 꺼져 있습니다. 검증 환경에서 켜거나 끌 때 서버 `.env`의
`S3_URL_CACHE_ENABLED`를 바꾸고, 같은 배포 설정과 이미지로 백엔드 컨테이너를 재생성합니다.
컨테이너를 다시 시작하는 것만으로는 변경한 환경 변수가 반영되지 않습니다. 캐시를 끄면 기존 서명 경로로
돌아가고, 다시 켜면 빈 캐시에서 시작합니다. 대기 설정의 적용 기준과 재시작 후 확인 항목은
[백엔드 안내](../backend/README.md#피드-s3-이미지-주소-캐시)를 따릅니다.

## 푸시 발송 워커 설정

FCM이 켜져 있으면(`HARUDLE_PUSH_FCM_ENABLED=true`) 백엔드 앱 안의 푸시 워커가 `notification_outbox`의 작업을 보냅니다.

| 환경 변수 | 기본값 | 역할 |
| --- | --- | --- |
| `HARUDLE_PUSH_WORKER_COUNT` | `4` | 백엔드 한 대에서 동시에 FCM 발송 작업을 처리하는 워커 수입니다. 푸시 스케줄러 스레드 수도 같은 값을 씁니다. 1 이상이어야 하며, 1 미만이면 앱 시작에 실패합니다. |

각 워커는 작업 점유와 결과 저장 때 DB 연결을 잠깐 사용합니다. FCM 응답을 기다리는 동안에는 연결을 잡지 않습니다.
워커 수는 Hikari 연결 풀 크기(현재 기본값 10)보다 작게 두어 일반 API의 연결 몫을 남깁니다.
값을 바꾸면 백엔드 컨테이너를 재생성합니다. 수치의 근거와 변경 전 확인 절차는
[워커 수 재산정 기록](<../backend/docs/adr/푸시 알림/2026-12-03-푸시 워커 수를 발송 기록으로 다시 정함-이산.md>)을 따릅니다.

### dev 부하 테스트용 가짜 발송

dev에서 워커 수에 따른 서버 자원과 DB 연결 사용을 잴 때는 FCM 대신 가짜 발송기를 씁니다.
가짜 발송기는 Firebase를 초기화하지 않고, 정한 범위에서 무작위로 기다린 뒤 작업을 `SENT`로 처리합니다.
FCM 오류와 전송량 제한은 흉내 내지 않습니다.

| 환경 변수 | 기본값 | 역할 |
| --- | --- | --- |
| `HARUDLE_PUSH_SENDER` | `fcm` | 발송 방식입니다. `fcm` 또는 `fake`입니다. `HARUDLE_PUSH_FCM_ENABLED=true`일 때만 검사하며, 다른 값이면 앱 시작에 실패합니다. `HARUDLE_PUSH_SENDER=`처럼 빈 값이면 발송기가 만들어지지 않아 원인이 드러나지 않는 객체 없음 오류로 시작에 실패하므로, 쓰지 않을 때는 줄을 지우거나 `fcm`으로 둡니다. |
| `HARUDLE_PUSH_FAKE_LATENCY_MIN` | `400ms` | 가짜 발송 한 건의 최소 대기 시간입니다. 0 이상이어야 합니다. |
| `HARUDLE_PUSH_FAKE_LATENCY_MAX` | `600ms` | 가짜 발송 한 건의 최대 대기 시간입니다. 최소값보다 작으면 앱 시작에 실패합니다. |

기본 대기 범위는 prod 발송 기록에서 잰 한 건 처리 시간(평균 약 0.4초, p95 약 0.58초)입니다.
`fake`는 `DEPLOY_ENV=dev`에서만 허용하며, 그 밖의 환경에서는 앱 시작에 실패합니다.
워커와 댓글, 좋아요 작업은 `HARUDLE_PUSH_FCM_ENABLED=true`일 때만 동작하므로 두 값을 함께 바꿉니다.

```dotenv
HARUDLE_PUSH_FCM_ENABLED=true
HARUDLE_PUSH_SENDER=fake
HARUDLE_PUSH_WORKER_COUNT=4
HARUDLE_PUSH_LIKE_DIGEST_WINDOW=1m
```

`HARUDLE_PUSH_WORKER_COUNT`는 시험할 워커 수로 바꿉니다. 기본 좋아요 묶음 시간 10분은 시험이 끝난 뒤에 닫히므로
시험하는 동안 `1m`으로 줄입니다. 부하 시험 도구는 이 값이 60초를 넘으면 기기를 등록하지 않고 멈춥니다.

가짜 발송 중에는 dev의 실제 회원 기기 작업도 FCM 없이 `SENT`로 처리되어 팀원의 dev 알림이 실제로 가지 않습니다.
테스트 시간을 팀에 미리 알립니다. 테스트가 끝나면 바꾼 값을 테스트 전 값으로 되돌리고 백엔드 컨테이너를 재생성합니다.
2026-12-03 확인 기준 dev는 `HARUDLE_PUSH_FCM_ENABLED=true`이고 `HARUDLE_PUSH_SENDER`와 `HARUDLE_PUSH_WORKER_COUNT`는
설정하지 않았습니다. `HARUDLE_PUSH_LIKE_DIGEST_WINDOW`는 바꾸기 전 값을 확인해 둡니다. 시험이 끝나면 넣은 줄은 빼고,
원래 있던 줄은 확인해 둔 값으로 되돌립니다.

## 이미지 생성 작업 처리기 설정

작업 처리기는 기존 백엔드 앱 안에서 DB의 `PENDING` 작업을 찾아 실행합니다.
회원과 게스트 생성 API는 일기와 대기 작업을 저장한 뒤 생성 상태를 반환합니다.
처리기는 앱 시작 시 항상 등록됩니다. 별도로 켜는 설정은 없습니다.
실제 이미지를 생성하려면 생성 어댑터를 구성합니다. 어댑터가 준비되지 않으면 신규 접수를 거절하며 작업도 선점하지 않습니다.

| 환경 변수 | 기본값 | 역할 |
| --- | --- | --- |
| `GENERATION_WORKER_CONCURRENCY` | `1` | 백엔드 한 대의 동시 실행 수와 미완료 작업의 접수 상한입니다. 1 이상이어야 합니다. |
| `GENERATION_WORKER_POLL_INTERVAL` | `5s` | 대기 작업을 확인하는 간격입니다. 1ms 이상이어야 합니다. |
| `GENERATION_PENDING_TIMEOUT` | `120s` | 작업을 저장한 뒤 선점되기까지의 제한 시간입니다. 양수여야 합니다. |
| `GENERATION_PENDING_CLEANUP_INTERVAL` | `5s` | 대기 만료를 확인하는 간격입니다. 1ms 이상이어야 합니다. |

기본 설정에서는 저장한 지 120초 이상 지난 `PENDING` 작업을 5초 간격으로 확인합니다.
기존 대기 작업 인덱스로 대상 ID를 최대 100개 조회합니다. ID 조회에는 행 잠금을 걸지 않습니다.
각 작업은 별도 트랜잭션에서 행을 잠근 뒤 상태와 저장 시각을 다시 확인합니다.
대기 중인 만료 작업은 `GENERATION_PENDING_TIMEOUT` 오류로 실패 처리하고 일기를 숨깁니다.
원래 사용 날짜의 회원 생성 횟수도 한 번 돌려줍니다. 실패 기록과 일기 숨김, 사용량 복구는 함께 저장하거나 함께 취소합니다.
이미 선점되거나 종료된 작업은 변경하지 않습니다. 실제 실패 저장은 확인 간격과 DB 처리 시간에 따라 늦어질 수 있습니다.

확인 간격마다 실행할 수 있는 자리만큼 작업 확인을 시작합니다. 실행 스레드를 배정받은 뒤
기한이 지나지 않은 대기 작업 하나를 조회합니다. 잠금을 잡은 뒤에도 기한을 확인하고 선점합니다.
기한이 지난 작업은 실행하지 않고 만료 정리에 맡깁니다. 상태 저장과 잠금 해제가 끝나면 기존 이미지 생성 코드를 호출합니다.
이 동시 실행 제한은 일반 작업과 부하 테스트 작업을 합한 수에 적용합니다.
새 요청은 DB의 `PENDING`과 `PROCESSING`의 합이 동시 실행 수보다 적을 때만 접수합니다.
상한에 도달하면 `503 GENERATION_CAPACITY_EXCEEDED`로 거절하고 사용량과 게스트 체험 횟수는 차감하지 않습니다.
같은 요청의 재전송은 기존 작업을 반환합니다. 이미 실행 중인 작업에는 기존 처리 제한 시간을 적용합니다.
현재는 백엔드 한 대를 기준으로 합니다. 여러 대로 늘릴 때는 전체 동시 실행 수와 접수 상한을 함께 다시 정합니다.
부하 테스트도 같은 대기열과 `SKIP LOCKED` 선점을 사용합니다.
일반 API는 실제 AI를 사용하며, 부하 테스트 API가 접수한 생성 ID는 메모리에서 가짜 AI 실행기에 연결합니다.
대기 중 만료된 테스트 작업은 만료 저장이 커밋된 뒤 메모리 연결을 지웁니다. 저장이 취소되면 연결을 유지합니다.
테스트 실행기는 dev에서만 등록됩니다. 부하 테스트 API도 실행기 준비 여부를 확인합니다.
대기 상태를 지원하는 V28 마이그레이션을 적용한 뒤 실행합니다.
테스트 연결은 요청을 받은 백엔드 프로세스에서만 유지됩니다. 재시작 후 남은 테스트 작업은 일반 작업과 구분할 수 없습니다.
부하 테스트는 백엔드 한 인스턴스에서 실행합니다.

서버 `.env` 값을 바꾼 뒤에는 환경 검증이 포함된 `application_start.sh` 훅으로 백엔드
컨테이너를 재생성해 적용합니다. 기존 실행 중인 컨테이너에는 변경된 환경 변수가 반영되지 않습니다.
동시 실행 수를 늘릴 때는 백엔드 메모리 제한 `1200m`, 이미지 처리 메모리, AI 호출 제한을 함께 확인합니다.
기본값은 초기 실행을 위한 값이며, 적정 운영값은 dev 성능 검증 후 정합니다.

선점 후 AI 호출에 필요한 생성 기록과 일기를 읽다가 일시적인 DB 오류가 나면 한 번 즉시 다시 조회합니다.
Spring이 `TransientDataAccessException`으로 분류한 경우에만 적용하며, 입력 조회 전체에서 한 번으로 제한합니다.
재조회 후에도 실패하면 기존 실패 저장 절차를 따릅니다. 일기가 없거나 삭제된 경우는 바로 실패 처리합니다.
AI 호출과 결과 저장 중 발생한 오류에는 이 재조회 규칙을 적용하지 않습니다.

대기 시간, `PENDING`과 `PROCESSING` 작업 수, 접수 상한으로 거절한 횟수를 지표로 제공합니다.
선점 저장이 성공한 작업만 대기 시간에 집계합니다. 작업 수는 수집 시점에 DB에서 조회합니다.
지표 이름과 수집 설정 적용, 대시보드 확인 방법은 [모니터링 운영 안내](monitoring/README.md#비동기-생성의-대기와-접수-거절)를 따릅니다.

앱 종료가 시작되면 새 선점을 멈추고 이미 실행 중인 생성 작업을 최대 6분 기다립니다.
Spring의 종료 단계에서 기다리므로, 작업이 DB와 AI 연결을 사용하는 동안 해당 자원을 유지합니다.
생성 처리기는 HTTP 종료 단계 뒤에 두며, 다른 실행기가 종료되기 전에 먼저 완료를 기다립니다.
작업이 먼저 끝나면 6분을 채우지 않고 다음 종료 절차로 넘어갑니다. 6분이 지나면 작업 중단과 앱 종료를 진행합니다.

| 종료 설정 | 값 | 적용 위치 |
| --- | --- | --- |
| 생성 작업 완료 대기 | 6분 | `DiaryGenerationConfiguration`의 생성 처리기 종료 단계 |
| 백엔드 컨테이너 종료 유예 | 7분 | `compose.yaml`, `deploy/compose.prod.yaml`. dev도 운영 Compose 값을 사용합니다. |
| 배포 시작 훅 제한 | 600초 | `appspec.yml`의 `ApplicationStart` |

생성 완료 대기는 스토리보드 120초와 이미지 호출 180초를 고려하고, 변환과 S3 저장, DB 저장에 60초의 여유를 둔 초기값입니다.
스토리보드 120초는 보조 제공자까지 사용할 때의 설정이며, 실제 이미지 호출이 항상 180초 걸린다는 뜻은 아닙니다.
모든 작업이 6분 안에 끝난다는 보장은 없습니다. 현재 컨테이너 교체 방식에서는 긴 완료 대기가 배포도 늦출 수 있습니다.
서버 중단으로 남은 처리 중 작업에는 기존 시간 초과 정리 규칙을 적용하며 자동 재시도는 추가하지 않습니다.

### dev 부하 테스트 후 재시작 확인

**k6와 dev 백엔드를 멈추고, 별도 명령으로 미완료 테스트 작업을 지운 뒤 백엔드를 켭니다.**
테스트 ID는 메모리에만 남습니다. DB의 테스트 대기 작업을 그대로 두고 다시 켜면 실제 AI가 호출될 수 있습니다.
정리 명령은 앱이 꺼진 상태에서 사용할 수 있습니다. 선택한 이유는 [중단된 테스트 작업 정리 ADR](<../backend/docs/adr/비동기 일기 생성/2026-10-21-중단된 부하 테스트 작업을 어떻게 정리할 것인가-캐모.md>)에 기록했습니다.

1. k6를 종료합니다. dev 사용 시간을 팀과 맞추고 정리 중 다른 배포나 백엔드 시작을 하지 않습니다.
2. dev EC2에서 백엔드 컨테이너를 중단합니다. 컨테이너 설정을 읽어야 하므로 `down`으로 삭제하지 않습니다.

```bash
cd /opt/harudle
sudo docker compose --project-name harudle --env-file .env \
  --file compose.prod.yaml --file compose.dev.yaml stop backend
```

3. `peak1`을 정리할 테스트 실행 이름으로 바꾸고 아래 명령을 실행합니다.

```bash
sudo python3 /opt/harudle/load-test/cleanup_stopped.py peak1 --client-stopped
```

4. 명령이 성공하고 출력의 `remainingTestWork`가 0이면 기존 재시작이나 배포 절차를 진행합니다. 같은 컨테이너를 켤 때는 위 Compose 명령의 `stop backend`를 `start backend`로 바꿉니다. 이미지와 환경 변수 변경은 기존 배포 훅으로 적용합니다.

명령은 지정한 실행의 미완료 테스트 작업과 연결된 일기를 지우고 차감한 생성 횟수를 돌려줍니다.
일반 회원과 게스트의 작업, 완료된 테스트 데이터는 유지합니다. S3 파일은 삭제하지 않습니다.
실행 중인 백엔드, prod 설정, 준비 때와 다른 DB 주소는 거절합니다. Docker, Python과 기존 `runs/` 파일이 필요합니다.
다른 실행의 미완료 테스트 작업이 남으면 지정한 실행을 정리한 뒤 오류로 끝납니다. 백엔드는 중단한 채 해당 실행도 정리합니다.

`application_start.sh`와 앱 시작 코드는 이 명령을 자동으로 실행하지 않습니다. 정리 명령도 백엔드를 직접 켜거나 끄지 않습니다.
자동 재시작이 먼저 이뤄지면 실제 AI 호출 가능성은 남으므로, 갑자기 꺼진 경우에도 실행 상태부터 확인합니다.
출력 항목과 오류 처리, 완료 데이터 정리는 [부하 테스트 안내](../backend/load-test/README.md#dev-백엔드를-재시작해야-할-때)를 따릅니다.

## CodePipeline 배포

CodeBuild는 백엔드와 프론트엔드 ARM64 이미지를 빌드한 뒤 이미지 압축본, `appspec.yml`, 운영 Compose 파일과 배포 스크립트를 하나의 CodePipeline 아티팩트로 만듭니다. CodeDeploy는 EC2에서 이미지를 로드하고 `/opt/harudle/compose.prod.yaml`로 컨테이너를 재기동합니다. EC2에서는 Gradle이나 Node 빌드를 수행하지 않습니다.

`DEPLOY_ENV=dev`인 인스턴스는 `compose.dev.yaml`도 적용합니다. 두 환경의 CloudWatch 로그·지표 수집과 배포 전 IAM 조건은 [모니터링 운영 안내](monitoring/README.md)에 정리했습니다. 모니터링 설정 파일은 아티팩트로 전달되지만 호스트 CloudWatch Agent에는 배포 후 환경별 설정을 별도로 추가해야 합니다.

CodeBuild 프로젝트는 다음 설정을 사용합니다.

```text
Source: CodePipeline
Environment: Amazon Linux 2023 / AArch64 Standard 3.0 or 4.0 / Small
Privileged mode: enabled
Service role: codebuild-project
Buildspec: buildspec.yml
CloudWatch log group: /aws/codebuild/harudle-dev-bulid
```

2026-11-10 AWS 콘솔 확인 기준으로 `harudle-dev-pipeline`은 `stage`, `harudle-prod-pipeline`은 `main`을 배포합니다. `develop-backend`·`develop-frontend` → `dev`로 통합한 뒤 `dev` → `stage`를 병합하면 dev 서버 배포가 시작됩니다. dev 서버 배포 성공을 확인한 후 `stage` → `main`을 승격합니다.

`buildspec.yml`은 빌드 호스트 아키텍처와 관계없이 최종 이미지를 `linux/arm64`로 생성하고 이미지 아키텍처를 검증합니다. x86 빌드 환경에서는 QEMU/binfmt를 등록하므로 Docker 교차 빌드를 위해 Privileged mode가 반드시 필요합니다.

### 원문 암호화 최초 적용과 복구 배포본

CodeBuild의 `DIARY_SOURCE_TEXT_RELEASE_MODE`는 기본값이 `reader`입니다. 빌드할 때
선택값을 `diary-source-text-release-mode` 파일로 묶고, 배포 훅은 해당 Compose override를
마지막에 적용합니다. 서버 `.env`를 바꿔도 복구 배포본의 정책이 writer로 바뀌지 않습니다.

| 배포본 | 신규 일기 작성 | 기존 상세·동일 요청 재조회 | 보관 목적 |
| --- | --- | --- | --- |
| #442 `reader` A | 신규 claim 503 | v0·v1·HMAC 지원 | 최초 호환 배포 및 전환 전 복구 기준 |
| #442 `writer` B | v1 암호문·HMAC으로 저장 | v0·v1 지원 | 온라인 배치 중 서비스 유지 |
| #423 `reader` C | 신규 claim 503 | v1만 지원 | finalize 후 성공·보존할 새 복구 기준 |
| #423 `writer` D | v1 암호문·HMAC으로 저장 | v1만 지원 | C 성공 이후 정상 운영 |

1. 키·검증 자료를 아래 절차로 준비하고 서버 밖의 암호화된 보관소에 함께 백업합니다.
2. `reader`로 빌드한 A를 dev, prod에 각각 배포합니다. 조회·이미지 접근과 작성 차단을 확인하고
   CodeDeploy가 `Succeeded`인지 확인합니다. 커밋, CodeDeploy revision의 S3 bucket/key/version,
   이미지 ID, 담당자와 확인 시각을 운영 기록에 남기고 아티팩트를 보존합니다.
3. 아래 실제 복원 조건과 prod 승인을 마친 뒤 같은 검토된 코드에서
   `DIARY_SOURCE_TEXT_RELEASE_MODE=writer`를 명시해 B를 빌드·배포합니다.
   최초 전환에서는 A 확인 없이 writer로 직행하지 않습니다. 이후 정상 빌드도 writer를 명시합니다.
4. #423 전환은 아래 후보 CLI로 따로 수행합니다. v0가 남아 있으면 #423 앱을 먼저 교체하지 않습니다.
   finalize 뒤 C를 성공·보존하고, prod는 C 원본 참조를 반영한 승인을 갱신한 뒤 D를 엽니다.
   완료 후 장애 복구는 C 또는 이후의 v1-only reader를
   선택하고 #442의 평문 호환 A/B를 승인 복구 목록에서 제외합니다. 암호화 미지원 구버전도 금지합니다. 과거 배포본의 훅은 이 검사를 포함하지 않으므로
   새 코드만으로 모든 구버전 수동 배포를 차단할 수는 없습니다.

자동 롤백이 필요한 배포는 그룹 설정뿐 아니라 그 배포의 override도 확인합니다.
[CodeDeploy 롤백은 이전 revision을 새 배포로 재실행](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-rollback-and-redeploy.html)합니다.
성공 후 `docker image prune`을 실행하므로 복구를 기존 `:local` 태그나 dangling 이미지에 의존하지 않습니다.
`HARUDLE_GENERATION_ADAPTERS_ENABLED=false`는 이미지 URL 조회에도 영향을 주므로 reader를 대신하지 않습니다.

### prod writer 승인

prod writer의 사전조건은 **dev 서버 밖 백업을 실제로 격리 복원하고 검토한 기록**과 **prod 키링/canary
백업 및 호환 reader 원본 보존 확인**입니다. 실행자와 검토자는 서로 다른 사람이 기록을 검토합니다.
dev 복원 성공을 prod 키 자체의 복원 성공으로 기록하지 않습니다. prod 복원 가능성도 별도로 확인합니다.

<details>
<summary>실제 복원 연습의 완료 항목과 기록</summary>

1. dev의 v1 테스트 일기와 성공한 생성 요청을 포함하는 DB 백업, 같은 세대의 키링과 canary를
   서버 밖 암호화 보관소에서 가져와 별도의 복원 DB와 앱에 복원합니다. live `.env`를 기본값으로
   사용하지 않고 복원 대상 DB 주소와 키링/canary를 명시합니다. 원래 canary의 환경은 변경하지 않습니다.
2. 복원 환경이 prod RDS·S3를 변경하지 않으며 생성·정리 스케줄러나 AI 호출 같은 외부 부작용이
   발생하지 않도록 점검합니다. 키 누락/손상에 실패하는지 먼저 확인한 후 신뢰된 쌍으로 복원합니다.
3. `verify`, `verify-data`의 checked > 0 및 failed = 0, 본인 상세, 완료된 동일 요청의 재조회와
   타인 접근 거절을 확인합니다. 이미 성공한 요청 재조회로 AI 생성을 다시 실행하지 않았는지도 확인합니다.
4. 실행자·검토자·시각, 키 ID 목록, 키링/canary 백업 세대, DB 백업 식별자, 후보 이미지 ID와 reader
   원본 위치, 각 명령·조회 결과를 변경 이력이 남는 운영 기록에 남깁니다. 원문·키·암호문·지문·SQL
   진단과 인증 토큰은 기록하지 않습니다. CI 통과나 체크리스트 복사는 실제 수행의 증거가 아닙니다.
5. 별도 dev 전환 리허설에서 reader 503 시작부터 writer 실제 생성 확인까지의 시간과 복구 시간을
   측정합니다. 팀이 허용한 점검 창·공지 기준을 확정한 뒤 prod 전환을 시작합니다. 현재 시간은 미측정입니다.

</details>

`/etc/harudle/diary-writer-approval.json`은 root 소유 600의 운영자 승인서입니다. 현재 prod canary의
SHA-256과 승인된 복원·백업 기록 및 reader 원본 참조를 묶습니다. canary 등록/복원으로 파일이
변경되면 승인을 다시 검토합니다. 참조는 비밀값 없는 변경 불가 기록 식별자를 사용하며, reader는
S3 bucket/key/VersionId 또는 보존한 불변 키와 체크섬 등 실제 재배포 가능한 원본을 가리켜야 합니다.

<details>
<summary>미승인 템플릿 — 복사만으로 writer를 열 수 없음</summary>

```json
{
  "formatVersion": 1,
  "environment": "prod",
  "canarySha256": null,
  "devRestoreVerified": false,
  "devRestoreRecord": null,
  "prodBackupVerified": false,
  "prodBackupRecord": null,
  "readerRevision": null,
  "approvedAt": null,
  "approvedBy": null
}
```

모든 확인을 실제 완료한 후 검토자가 승인 시각(UTC ISO 8601)과 신원, 기록 식별자 및 현재 canary
해시를 작성합니다. 비밀 키는 넣지 않습니다. 배포 훅은 prod writer에서 승인서의 필드·타입·권한과
canary 해시를 검증하며 미승인/누락이면 교체 전에 거절합니다. 승인서는 실제 외부 복원·보관·API
확인의 자동 증명이 아닌 운영자의 확인서입니다. reader와 dev에는 이 prod 승인서를 요구하지 않습니다.

</details>

**현재 실제 사용자 v1 데이터의 dev/prod DB 백업 복원·전환 실측·prod 승인은 미수행입니다.** 이 상태를 승인 완료로
간주하지 않습니다. CodeBuild의 writer 선택만으로 운영 전환을 완료했다고 기록하지 않습니다.

### 원문 암호화 V44 잠금과 점검 배포

V44의 CHECK 추가는 기존 `diaries` 전체 검사와 강한 테이블 잠금을 수반합니다. 사용자 수를 일기
행 수로 대신하거나 작은 테스트 통과만으로 운영 잠금 시간을 추정하지 않습니다. 적용 이력이 있는
암호화 SQL의 내용은 유지하며, 최신 큐 V28과 회원탈퇴 V38 및 후속 V39~V43과 겹치지 않도록 번호를 V44로 옮겼습니다.
이전 암호화 V28 또는 V38의 적용 이력이 있으면 바로 배포하거나 이력을 고치지 말고
[별도 전환 조건](../backend/docs/diary-source-text-encryption.md#형식과-인증)을 먼저 확인합니다.
잠금 정책은 별도 Flyway 연결 설정에서 관리합니다.

Flyway 전용 비풀링 연결은 잠금 대기 5초, 개별 SQL 실행 60초를 제한합니다. 일반 JPA/Hikari
연결의 timeout을 변경하지 않습니다. 이 값은 **정책상 제한**이며 예상 실행 시간이나 전체 잠금
보유 시간의 상한이 아닙니다. 여러 SQL의 시간과 롤백·연결 장애 시간은 별개입니다. 점검 전 장기
트랜잭션·writer를 배출하고 dev의 대표 행 수로 측정해 허용 시간을 승인합니다. 시간 초과 시 V44
트랜잭션 롤백과 실제 schema/history를 확인하고 blocker를 해결한 후 재실행합니다. Flyway repair,
제약 제거, timeout 무제한 확대로 우회하지 않습니다. 실패한 writer 배포를 정상으로 기록하지 않습니다.

온라인 대규모 전환이 필요하면 NOT VALID 추가와 VALIDATE를 **별도 커밋**으로 나누는 새 마이그레이션
계획을 검토합니다. 같은 SQL 트랜잭션에 붙이면 먼저 얻은 강한 잠금이 검증 끝까지 유지됩니다.
기존 SQL 뒤에 새 VALIDATE만 추가하는 것으로 이미 실행된 V44의 검사 시간을 줄일 수는 없습니다.
[PostgreSQL ALTER TABLE](https://www.postgresql.org/docs/18/sql-altertable.html),
[세션 timeout](https://www.postgresql.org/docs/18/runtime-config-client.html)을 기준으로 합니다.

### 기존 원문·지문의 온라인 전환 (#423)

배치는 자동으로 실행하지 않습니다. #442 호환 앱은 계속 제공하고, **서버와 별도로 준비한 유지보수 이미지**의
`/app/maintenance.jar`에서 `DiarySourceTextBackfillMain`을 실행합니다. 일반 서버 이미지에는 이 진입점과
행 전환 코드가 없으며, 정상 CodeBuild도 전환 코드를 컴파일하지 않습니다.

유지보수 이미지는 검토한 빌드 환경에서 만들고, 체크섬을 확인해 EC2에 전달하고 로드합니다.
일반 CodeDeploy 산출물이나 AfterInstall로 로드한 서버 이미지에서 전환 도구를 찾지 않습니다.
**서버 EC2에서는 Gradle이나 Docker 빌드를 하지 않습니다.**

<details>
<summary>유지보수 JAR 확인, 이미지 준비와 EC2 전달</summary>

PR CI는 일반 서버 테스트와 `maintenanceTest`, 서버 JAR과 도구 JAR의 실제 실행 검증을 수행합니다.
JAR 실행 검증은 `Backend Crypto Checks` Job에서 일반 테스트와 동시에 실행합니다.
두 Job이 모두 성공한 실행에서 `diary-source-maintenance-<PR 원본 SHA>-<실행 차수>` 다운로드 산출물을 확인합니다.
다음 네 파일을 `backend/build/maintenance/`에 놓습니다.

- `harudle-diary-source-maintenance.jar`: 수동 전환 도구입니다.
- `checksums.sha256`: JAR의 SHA-256 값입니다.
- `commit.txt`: CI가 실제 빌드한 소스 커밋입니다.
- `head-commit.txt`: 리뷰한 PR 원본 커밋입니다. PR 통합 테스트에서는 실제 빌드 커밋과 다를 수 있습니다.

실행한 CI와 PR 원본 커밋이 검토 대상과 같은지 확인합니다. **소스는 `head-commit.txt`가 아니라
`commit.txt`의 실제 빌드 커밋으로 준비**합니다. 다운로드 보존 기간이 끝나거나 PR 통합 커밋이
사라질 수 있으므로, 소스 원본과 JAR 및 체크섬, 커밋 기록도 서버 밖에 별도 보존합니다.
도구를 직접 빌드하고 검증할 때는 [전용 Gradle 명령](../backend/README.md#테스트)을 사용합니다.

다음 명령은 ARM64 이미지를 만들 수 있고 `sha256sum`을 사용할 수 있는 검토용 빌드 환경의
저장소 루트에서 실행합니다. 실제 빌드 커밋의 깨끗한 소스를 준비한 뒤 실행하는 예입니다.

```bash
reviewed_commit="$(git rev-parse HEAD)"
test "$(cat backend/build/maintenance/commit.txt)" = "$reviewed_commit"
(cd backend/build/maintenance && sha256sum -c checksums.sha256)
docker buildx build --platform linux/arm64 --target maintenance --load \
  -t "harudle-diary-maintenance:${reviewed_commit}" backend
git archive --format=tar "$reviewed_commit" | gzip > diary-source-maintenance-source.tar.gz
docker save "harudle-diary-maintenance:${reviewed_commit}" | gzip > diary-source-maintenance-image.tar.gz
sha256sum diary-source-maintenance-image.tar.gz > diary-source-maintenance-image.tar.gz.sha256
```

이미지 압축 파일과 그 체크섬 파일을 EC2의 통제된 작업 디렉터리에 전달합니다. 그 디렉터리에서
다음과 같이 검증하고 로드합니다. 마지막 태그에는 기록한 실제 빌드 커밋을 넣습니다.

```bash
sha256sum -c diary-source-maintenance-image.tar.gz.sha256
gzip -dc diary-source-maintenance-image.tar.gz | sudo docker load
sudo docker image inspect --format '{{.Id}}' 'harudle-diary-maintenance:<실제-빌드-커밋>'
```

출력된 이미지 ID와 원본 소스, JAR, 압축 파일의 체크섬 및 보관 위치를 운영 기록에 남깁니다.
**CI 다운로드 산출물만으로 장기 복구 보관을 마친 것으로 판단하지 않습니다.** 검증한 유지보수 이미지와
해당 백업의 키링 및 검증 파일을 서버 밖에 보관하고, 과거 v0 백업의 실제 복원 가능성을 확인해야 합니다.

</details>

실행 중 backend는 #442 코드일 수 있으므로 `docker exec`로 배치를 실행하지 않습니다.
유지보수 이미지 ID는 `docker image inspect --format '{{.Id}}'`로 확인해 운영 기록에 남깁니다.
`:local`이나 임의 태그는 runner의 입력으로 허용하지 않습니다. 보관 태그를 사용하더라도 실행은
항상 기록한 `sha256:<64hex>` ID로 고정합니다. 배포와 이미지 정리 작업을 병행하지 않습니다.

**최초 전환 전에 runner도 별도로 준비합니다.** 새 서버 앱은 전환 완료 전에는 시작 검사를 통과하지 못하므로,
먼저 새 앱의 배포를 시도해 runner를 받는 방식으로 준비하지 않습니다.
검토한 실제 빌드 커밋의 소스를 서버의 통제된 작업 디렉터리에 전달하고, 아래 세 파일만 root 소유와
권한 755로 미리 설치합니다. 다음은 전달한 소스 경로를 지정한 뒤 실행하는 예입니다.

```bash
: "${reviewed_source_dir:?검토한 실제 빌드 커밋의 소스 경로를 지정하세요}"
sudo install -d -o root -g root -m 755 /opt/harudle/maintenance
sudo install -o root -g root -m 755 \
  "$reviewed_source_dir/deploy/scripts/run_diary_source_text_backfill.sh" \
  "$reviewed_source_dir/deploy/scripts/compose_environment.sh" \
  "$reviewed_source_dir/deploy/scripts/diary_key_verification.sh" \
  /opt/harudle/maintenance/
```

서버 `.env`, 배포 모드 파일과 Compose 파일은 `/opt/harudle`의 기존 검증된 설정을 그대로 사용합니다.
일반 CodeDeploy도 이후 배포에서 같은 세 파일을 설치합니다. **전환 중에는 배포와 자동 재시작을 통제해
수동 설치한 파일이나 기존 설정이 덮어써지지 않게 합니다.** 실행할 파일의 커밋과 설치 기록을 함께 남깁니다.
runner는 같은 Compose env_file/environment/JAVA_OPTS와 readonly canary를 유지하고,
마지막 override에서 유지보수 image와 로그 driver `none`만 지정합니다. 포트를 열거나 기존 앱을
재시작하지 않으며, 이미지 자동 pull이나 빌드는 하지 않습니다. 진입점은 LOADER_MAIN으로 강제하고
`/app/maintenance.jar`를 사용합니다. 일반 키 검증과 배포의 `ready`는 서버의 `/app/app.jar`를 사용합니다.

**배치가 사용하는 활성 키를 현재 서비스가 복호화할 수 있어야 합니다.** 현재 구성은 dev/prod 각각의
EC2에서 Compose backend를 실행하는 방식입니다. 실행 중 #442 앱은 시작할 때 키링을 메모리에
읽으므로, 호스트 `.env`를 바꿔 후보 CLI의 키링을 준비해도 기존 앱에는 반영되지 않습니다.
배치 후보에 최종 적용되는 활성 키 ID가 해당 환경에서 상세·재조회를 제공하는 모든 앱의 키링에
이미 있어야 합니다. 호스트 설정 파일만 수정한 상태를 이 사전조건의 충족으로 기록하지 않습니다.

새 키를 사용할 때는 구키와 기존 활성 키를 유지한 채 새 키를 키링과 canary에 등록하고, **먼저 모든
호환 앱을 그 키링으로 재배포**합니다. 각 앱의 키 검증·배포 성공과 기존 조회를 확인·기록한 뒤
활성 키를 바꾸고 후보 CLI 배치를 진행합니다. v0가 남아 있는 단계의 키링 재배포는 #442 호환
버전으로 수행하며, 키 반영을 위해 #423 엄격한 앱을 먼저 교체하지 않습니다.
runner와 canary 검증은 후보 프로세스의 설정을 확인할 뿐 실행 중인 모든 앱의 메모리 키링을
자동 조회하거나 증명하지 않습니다. 배포 책임자가 해당 환경의 실제 실행 앱과 위 선행 배포 기록을
확인해야 하며, 키 값을 inspect·로그·운영 기록에 출력하지 않습니다.

```bash
# dev EC2 예시. candidate_image에 검토하고 로드한 유지보수 이미지의 전체 sha256 ID를 넣습니다.
candidate_image='sha256:<검증한-64자리-hex>'
sudo bash /opt/harudle/maintenance/run_diary_source_text_backfill.sh dev \
  --candidate-image="$candidate_image" status
sudo bash /opt/harudle/maintenance/run_diary_source_text_backfill.sh dev \
  --candidate-image="$candidate_image" migrate --batch-size 100 --max-batches 1
```

운영 EC2에서는 첫 인자를 `prod`로 지정합니다. 서버 설정의 `DEPLOY_ENV`·이미지 prefix와
다르면 중단합니다. DB 대상은 별도 설정이므로 작업 전 해당 서버의 DB_HOST/DB_NAME이
의도한 환경의 PostgreSQL인지 운영자가 확인합니다. 현재 dev/prod는 각각 별도 DB EC2를 사용합니다. 이 절차에서 DB role이나 접속 허용 설정을 변경하지 않습니다.
키·DB 접속 정보를 셸 인자나 출력에 넣지 않습니다.

- `status`는 저장 버전과 미처리 상태를 집계합니다. 종료 0은 조회 성공이며 전환 완료가 아닙니다.
- `migrate`는 v0를 행별로 전환합니다. 종료 0은 현재 v0 처리 완료, 1은 실패, 2는 진행 중 상태나 처리 한도 등으로 미완료입니다.
- `verify`는 모든 행을 인증 복호화하고 연결된 HMAC을 확인합니다. 성공해도 DB 완료 조건을 확정한 것은 아닙니다.
- `finalize`는 전수 검증과 v0 0건 확인 후 v1 전용 제약과 기본값 제거를 확정합니다.
- `ready`는 DB 구조 정보로 완료 조건만 확인합니다. 사용자 테이블의 COUNT나 JOIN은 실행하지 않습니다.
  성공 결과는 `{"command":"ready","ready":true}`이며, 상세 건수는 `status`로 확인합니다.

`--batch-size`는 migrate/verify/finalize에서 기본 100, 1~1,000이고 `migrate` 전용 `--max-batches`는 기본 1, 1~10,000입니다.
미처리 상태를 확인하며 제한된 `migrate`를 반복합니다. `PROCESSING`은 잠금 후 건너뛰므로
종료된 뒤 재실행합니다. 실패한 행의 변경은 롤백하고, 이미 전환한 v1은 다시 암호화하지 않습니다.
한도를 늘리기 전에 실제 처리 시간·DB 대기·실패 건수를 확인합니다.

```bash
sudo bash /opt/harudle/maintenance/run_diary_source_text_backfill.sh dev \
  --candidate-image="$candidate_image" verify
sudo bash /opt/harudle/maintenance/run_diary_source_text_backfill.sh dev \
  --candidate-image="$candidate_image" finalize
sudo bash /opt/harudle/maintenance/run_diary_source_text_backfill.sh dev \
  --candidate-image="$candidate_image" ready
```

runner는 stdout 전체를 비공개로 받은 뒤 명령별 고정 JSON 필드·숫자·boolean 타입만 확인해
새 JSON 한 줄로 출력합니다. JVM/launcher 진단, stderr와 Compose 렌더 내용은 출력하지 않습니다.
작업을 시작하지 못하거나 중단한 경우 종료 코드 1과 함께 `command`, `errorCode` 두 필드만 출력할 수 있습니다.
원본 예외를 정제해 공개하는 방식이 아니며, runner는 아래 코드만 허용합니다.

<details>
<summary>전환 도구의 실패 코드와 다음 확인</summary>

| 코드 | 확인할 대상 |
| --- | --- |
| `CONFIGURATION_INVALID` | 명령, 옵션, 환경 설정 형식과 필수 항목 |
| `KEY_VERIFICATION_FAILED` | 신뢰한 키링과 검증 파일, 환경 일치 |
| `DATABASE_CONNECTION_FAILED` | 의도한 DB 접속 경로와 접근 가능 여부 |
| `DATABASE_OPERATION_FAILED` | 스키마, 권한, DB 상태와 커밋 결과 |
| `ISOLATION_LEVEL_UNSUPPORTED` | `migrate` 연결이 `READ_COMMITTED`인지 |
| `UNEXPECTED_FAILURE` | 프로세스 상태를 확인하고 새 연결에서 실제 반영 상태 조사 |

키 값, DB 비밀번호, 원문이나 SQL 진단을 운영 기록에 복사하지 않습니다. 알 수 없는 코드나 중복 필드,
다른 명령의 응답은 runner가 거절합니다. 행별 실패가 집계된 정상 결과 JSON은 기존 필드를 유지하고
종료 코드 1로 실패를 알립니다. 실패 코드는 롤백 완료를 증명하는 값이 아닙니다.

</details>

최종화는 전수 검증 후 `NOT VALID` 설치, 일반 조회와 쓰기를 허용하는 잠금에서의 제약 검증,
기본값 제거를 각각 커밋합니다. 스키마와 제약 정보를 먼저 확인하고, `ACCESS EXCLUSIVE NOWAIT`는
제약 설치와 기본값 제거에만 사용합니다. 전체 행 집계와 검증은 이 강한 잠금에서 제외합니다.
명령 전체에는 세션 advisory lock을 유지합니다. `NOT VALID` 설치 뒤부터 새로 저장하거나 변경하는
v0를 거절하며, 중간 상태에서는 `ready`가 실패합니다. 이미 커밋한 단계는 보존하고 `finalize`를 재실행합니다.

강한 잠금을 즉시 얻을 수 없으면 실패합니다. SQL 실행과 트랜잭션 유휴 대기를 각각 1초로 제한하지만
전체 잠금 1초를 보장하지는 않습니다. 실제 조회 대기와 허용 예산은
[격리 복원 DB 측정 절차](../backend/docs/diary-source-text-finalize-measurement.md)로 확인합니다.
전체 명령 시간과 일반 조회를 막는 잠금 시간은 구분하며, 운영 규모의 실측은 아직 수행하지 않았습니다.
`ready`를 제외한 명령의 기본 필드는 command, legacyRows, encryptedRows, unsupportedRows,
processingLegacyRows, orphanRows, finalized입니다. migrate는 attempted/migrated/skippedProcessing/failed/orphanMigrated,
verify/finalize는 checked/failed를 추가합니다. orphanRows는 모든 버전의 생성 기록 없는 일기 수이며
그 자체로 오류 건수는 아닙니다. status의 encryptedRows는 버전별 집계이며 암호문 인증 성공 건수가 아닙니다.

원문·키·암호문·지문 값을 담은 실패 덤프를 만들지 않습니다. 잘못된 SHA, 인증 실패, 지원하지 않는
버전이나 SQL 실패가 나오면 수치만 기록하고 통제된 절차로 원인을 조사합니다. 실패를 평문 읽기,
canary 재생성, 수동 지문 덮어쓰기로 우회하지 않습니다. 모든 배치가 끝나면 finalize/ready를 확인하고
새 v1-only reader C를 성공·보존한 후 writer D를 배포합니다.

[온라인 전환과 재실행](../backend/docs/diary-source-text-encryption.md#기존-데이터의-온라인-전환),
[과거 백업의 보존·폐기와 실제 운영 기록](../backend/docs/diary-source-text-backup-policy.md)을 따릅니다.
**이 저장소 작업에서는 실제 dev/prod 배치 실행·백업 복원·폐기를 수행하지 않았습니다.**

### 키 검증 자료의 명시적 관리

이 파일은 환경·키 ID별 공개 검증용 암호문과 HMAC입니다. 사용자 원문·비밀 키는 포함하지
않지만 변조되면 잘못된 키를 신뢰할 수 있으므로 root가 관리합니다. 일반 배포는 읽기 전용으로
마운트한 파일의 키 `verify` 후 별도 DB `ready` 검사를 통과해야 합니다. `verify`와 `register`는
DB에 연결하지 않습니다. `initialize`는 최초 준비 조건을, `verify-data`는 실제 v1 원문을 JDBC로
검사합니다. 배포의 `ready`는 서버 JAR의 `DiarySourceTextReadinessMain`에서 JDBC로 DB 구조 정보만
확인합니다. 정확한 검증 완료 v1 CHECK와 NOT NULL, 기본값 제거를 같은 구조 잠금 안에서 검사합니다.
어느 명령도 Spring context나 Flyway, AI 클라이언트를 시작하지 않으며 외부 로그 전송과 진단 원문 출력을 막습니다.
배포 훅은 종료 0과 정확한 `{"command":"ready","ready":true}` 결과를 함께 요구합니다.
추가 필드, 중복 키, 다른 타입과 예전 집계 형식은 거절합니다. JVM이 Main을 실행하지 않고
종료 0만 반환한 경우에도 교체를 허용하지 않습니다. 키 검증의 성공 JSON 검사도 유지합니다.

| 명령 | 용도 | 허용하지 않는 사용 |
| --- | --- | --- |
| `initialize` | 정상 기존 스키마와 현재 v0만 있는 최초 설치에서 canary 생성 | 운영 canary 분실·손상 복구, v1·미지원 버전이 있는 DB의 재초기화 |
| `verify` | 기존 canary의 모든 키·환경·ID와 암복호화/HMAC 확인 | 파일 생성·복구·DB 데이터 전환 |
| `register` | 기존 모든 canary를 검증한 뒤 새 키 ID만 추가 | 구키 삭제·동일 ID의 키 변경·누락 파일 재생성 |
| `verify-data` | 현재 DB의 v1 전체를 인증 복호화하고 checked/failed만 집계 | canary 생성·v0 변환·배치 CLI의 전체 지문 검증 대체 |

#### 최초 initialize 조건

먼저 운영자가 모든 실제 writer와 진행 중인 작성 요청·worker를 중지·배출합니다. 현재 EC2·Compose
구성에서 이를 확인할 수 없으면 backend를 정지하고 배포·재시작을 통제합니다. 후보 컨테이너에
reader 설정을 넣는 것만으로 기존 앱과 다른 writer가 멈췄다고 판단하지 않습니다.

`initialize`는 `public.diaries`의 SHARE 잠금을 얻은 뒤 schema와 저장 버전을 확인합니다.
현재 v1이 한 건이라도 있거나 버전이 null/미지원이면 최종 canary를 생성하지 않고 거절합니다.
DB 연결·권한·schema 상태가 불명확한 경우도 빈 DB로 취급하지 않습니다.

정상 V44 이전 첫 업그레이드는 지원합니다. 필수 열과 `source_text VARCHAR(300) NOT NULL`,
성공한 Flyway V1 이력과 암호화 V44 미적용을 확인한 경우입니다. 모든 이력 버전은 실제 배포본의
SQL 파일에 포함되어 있어야 하며, 암호화 적용 여부는 후속 SQL 번호와 분리해 판단합니다.
테이블이나 Flyway 이력이 준비되지 않은 새 DB는 먼저 검토된 기존 schema 준비 절차를 마쳐야 합니다.
이 명령이 schema를 만들거나 Flyway를 대신 실행하지는 않습니다.

현재 v1 0건은 최초 설치의 충분한 증거가 아닙니다. 과거 v1이 삭제되었거나 보존 DB 백업에 남아
있을 수 있습니다. 운영 canary를 잃은 환경은 현재 v1 0건이어도 아래 복구 절차를 사용합니다.
초기화는 임시 파일을 준비하고 DB 검사 트랜잭션의 커밋 성공을 확인한 뒤 최종 canary를 기존 파일
덮어쓰기 없이 공개합니다. 실패·커밋 불명확 상태의 임시 파일을 최종 이름으로 바꿔 신뢰하지 않습니다.

검토한 후보 이미지와 배포 파일을 로드한 뒤 배포 묶음 루트에서 실행하는 예입니다. `.env`는 root 소유 600,
검증 파일은 root:10001 소유 640이며 컨테이너 UID/GID 10001이 부모 경로를 통과할 수 있어야 합니다.

```bash
sudo bash <<'SH'
set -euo pipefail
set +x
export DEPLOYMENT_GROUP_NAME=harudle-dev # 운영은 harudle-prod
source deploy/scripts/compose_environment.sh
configure_compose /opt/harudle
install -d -m 0750 -o root -g 10001 /etc/harudle
override="$(mktemp)"
trap 'rm -f -- "$override"' EXIT
cat > "$override" <<'YAML'
services:
  backend:
    volumes: !override
      - type: bind
        source: /etc/harudle
        target: /var/run/harudle
    logging: !override
      driver: none
YAML
operation=initialize # 위 최초 준비 조건을 충족할 때만 사용. 신규 키 추가는 register
if ! docker compose "${COMPOSE_ARGS[@]}" --file "$override" run --rm --no-deps -T \
  --user 0:0 --env LOADER_MAIN=com.harudle.diary.infrastructure.crypto.DiarySourceTextKeyCheckMain \
  --entrypoint sh backend -c \
  'exec java ${JAVA_OPTS:-} -Xmx128m -Xlog:disable -Dloader.main="$LOADER_MAIN" -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher "$1"' \
  sh "$operation" >/dev/null 2>&1; then
  echo '키 검증 자료 관리 실패: 기존 키와 백업을 확인하세요.' >&2
  exit 1
fi
chown root:10001 /etc/harudle/diary-key-checks.json
chmod 640 /etc/harudle/diary-key-checks.json
SH
```

#### 운영 canary 분실·손상 복구

canary 검사는 앱 시작과 배포 전에 실행합니다. 실행 중 앱의 파일 유실을 계속 감시해 자동으로
쓰기를 중단하는 기능은 아닙니다. 분실·손상·키 불일치를 발견하면 운영자가 신규 쓰기를 차단하고
진행 중 요청을 배출합니다. 기존 writer가 계속 실행되거나 안전하게 배출할 수 없으면 backend를
정지합니다. 파일 복원 전에는 reader 재배포도 canary 검사에서 실패할 수 있습니다.

1. 마지막으로 신뢰한 **같은 백업 세대의 키링과 canary를 함께 복원**합니다. 암호화 설정만 복원하며
   오래된 `.env`의 DB 주소 등 다른 설정까지 무심코 되돌리지 않습니다. 현재 DB와 보존 중인 과거
   DB 백업이 참조하는 모든 구키를 포함해야 합니다. 백업 위치·세대·키 ID 목록·검토자를 기록합니다.
2. 파일 소유권·권한을 확인하고 `verify`를 통과시킵니다. canary를 새로 만드는 것은 복구가 아닙니다.
3. 복원한 키로 `verify-data`를 수행해 현재 DB의 모든 v1 인증 복호화를 확인합니다. v0는 건너뛰므로
   checked=0 또는 failed=0만으로 최초 설치나 전체 DB 암호화 완료를 증명하지 않습니다.
4. DB 단계에 맞는 reader로 키 검증·본인 상세·동일 요청 재조회를 확인한 뒤 writer를 엽니다.
   전환 중 v0가 남아 있으면 #442 호환 reader로 배치를 이어가며, 완료 후에는 ready를 통과한 #423
   v1-only reader C를 사용합니다. canary 복원이 배치 verify/finalize/ready를 대신하지 않습니다.
   실제 DB 백업도 격리 복원해 해당 키로 검증하고, v0 백업은 전환을 마친 뒤 서비스에 연결합니다.
5. 신뢰된 키링/canary 쌍을 확보하지 못하거나 실제 v1 검증에 실패하면 중단합니다. 파일 삭제 후
   initialize, 임시 파일 이름 변경, 잘못된 키로 canary 재생성으로 우회하지 않고 별도 복구를 진행합니다.

복원한 canary가 설치된 뒤 배포 묶음 루트에서 실행하는 예입니다. 원시 JVM/SQL 진단은 숨기고,
허용된 두 집계 필드만 다시 출력합니다. 첫 `verify` 실패 시 데이터 검증도 진행하지 않습니다.

```bash
sudo bash <<'SH'
set -euo pipefail
set +x
export DEPLOYMENT_GROUP_NAME=harudle-dev # 운영은 harudle-prod
source deploy/scripts/compose_environment.sh
configure_compose /opt/harudle
override="$(mktemp)"
trap 'rm -f -- "$override"' EXIT
cat > "$override" <<'YAML'
services:
  backend:
    logging: !override
      driver: none
YAML
run_key_command() {
  docker compose "${COMPOSE_ARGS[@]}" --file "$override" run --rm --no-deps -T \
    --env LOADER_MAIN=com.harudle.diary.infrastructure.crypto.DiarySourceTextKeyCheckMain \
    --entrypoint sh backend -c \
    'exec java ${JAVA_OPTS:-} -Xmx128m -Xlog:disable -Dloader.main="$LOADER_MAIN" -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher "$1"' \
    sh "$1"
}
if ! run_key_command verify >/dev/null 2>&1; then
  echo '복원한 키 검증 자료를 확인할 수 없습니다.' >&2
  exit 1
fi
status=0
result="$(run_key_command verify-data 2>/dev/null)" || status=$?
if ! counts="$(jq -cse '
  select(length == 1) | .[0] |
  select(type == "object" and (keys | sort) == ["checked", "failed"]) |
  select([.checked, .failed] | all(type == "number" and . >= 0 and floor == .)) |
  {checked, failed}
' <<<"$result" 2>/dev/null)"; then
  echo '실제 v1 데이터 검증에 실패했습니다. 비공개 진단과 복구 자료를 확인하세요.' >&2
  exit 1
fi
printf '%s\n' "$counts"
if [[ "$status" != 0 ]]; then
  echo '실제 v1 데이터 검증에 실패했습니다. 쓰기를 재개하지 마세요.' >&2
  exit 1
fi
SH
```

키 추가 때마다 기존 키·활성 키를 유지하고 `register`한 뒤 모든 호환 앱에 키링을 먼저
반영·재배포합니다. 키 검증과 조회 확인 후 활성 키를 바꿉니다. 실행 중 앱의 키링은 시작 시 메모리
상태이므로 호스트 `.env`만 수정한 것으로 반영 완료를 판단하지 않습니다.

#### 키 등록과 컨테이너 재시작

앱 시작의 키 목록 검사는 배포 전과 동일하게 완전 일치를 유지합니다. 신키 등록 뒤 새 canary를
읽는 구키 전용 앱은 시작을 거절합니다. 부분 일치를 허용하면 신키 일기가 이미 저장된 뒤 그 일기를 읽을
수 없는 구키 전용 앱도 시작할 수 있어, 이 오류를 숨기는 방향으로 검사를 완화하지 않습니다.

1. 기존 키링/canary와 복구 reader 원본을 보존하고, 모든 writer·진행 요청·worker를 중지·배출합니다.
   CodeDeploy·수동 배포·컨테이너/호스트 재시작 자동화를 정지하고, backend를 실제로 stop합니다.
   후보 reader의 설정만으로 기존 컨테이너가 정지했다고 판단하지 않습니다.
2. 기존 활성 키와 구키를 유지한 후보 키링으로 register합니다. 변경 후 키링/canary를 같은 백업
   세대로 서버 밖에 보존합니다. 운영 canary를 분실한 경우는 register가 아닌 복원 절차를 따릅니다.
3. 전체 키링으로 컨테이너를 **재생성**하고 verify/verify-data와 상세·재조회를 확인합니다. 기존
   컨테이너의 restart는 환경 변수를 갱신하지 않습니다. 파일 단위 bind mount도 atomic 파일 교체를
   즉시 반영한다고 가정하지 않습니다. 모든 서비스 인스턴스의 새 키링 반영을 확인합니다.
4. 위 단계 이후 새 활성 키를 선택하고 승인서를 갱신한 뒤 writer를 엽니다. 활성 키 변경만으로
   과거 행이 재암호화되지는 않습니다. 신키 일기가 생긴 이후에는 그 키가 없는 복구본을 사용하지 않습니다.

등록 과정은 점검 구간이며 무중단을 보장하지 않습니다. 디렉터리 동기화 실패 등으로 명령이 실패해도
최종 파일이 이미 공개됐을 수 있습니다. 파일을 지우거나 초기화를 반복하지 말고 신뢰 자료와 실제
행을 대조합니다. register 재실행은 기존 값을 검증하고 부모 디렉터리를 다시 동기화합니다. 초기화
공개 후의 오류는 파일시스템 상태와 백업을 별도로 확인하며, 전원 손실 리허설을 수행했다고 기록하지 않습니다.

구키는 현재 DB뿐 아니라 보존 중인 과거 DB 백업의 복원에 필요한 기간까지 보관합니다.
실행자·확인 시각·checked/failed·키 ID·키링/canary 백업 세대·DB 백업 식별자는 기록하되
원문·키 값·암호문·지문·SQL 진단은 기록하지 않습니다. **실제 사용자 v1 데이터를 포함한 dev/prod DB 복구와 백업 복원은 이 저장소
작업에서 수행하지 않았습니다.** 기존 v0 전환은 위 [온라인 전환 절차](#기존-원문지문의-온라인-전환-423),
과거 평문/SHA의 보존·폐기는 [백업 정책](../backend/docs/diary-source-text-backup-policy.md)을 따릅니다.

실제 준비와 복원 확인의 범위는 [dev 키 백업 기록](../backend/docs/diary-source-text-integration.md#2026-11-04-dev-키-준비와-백업-검증-기록)을 따른다.
개인 백업의 키 복원과 canary 검증은 팀원 두 명의 독립 접근이나 실제 v1 데이터 복원 완료를
대신하지 않는다. 팀 공동 보관소 식별자, 갱신 담당자와 대체 담당자, 백업 세대 및 개별 접근과
복원 결과는 비밀값 없이 팀 Notion에 관리한다. 미확인 항목을 완료로 표시하지 않는다.

### Docker 빌드 최적화

CodeBuild 호스트와 EC2는 모두 ARM64입니다. 백엔드는 CodeBuild의 Corretto 21로
JAR를 만든 뒤 Dockerfile의 `codebuild` 타깃으로 실행 이미지만 포장합니다.
최종 이미지는 기존처럼 `--platform linux/arm64`로 생성합니다. 기본 Docker 타깃은
소스에서 빌드하므로 기존 `docker compose build`도 사용할 수 있습니다.

프론트엔드의 PostHog 빌드 인자는 의존성 설치 이후에 선언하므로 분석 설정만
바뀌었을 때 `pnpm install` 레이어까지 무효화하지 않습니다. PR에서 타입 검사,
린트, 형식 검사, 테스트와 배포용 빌드를 실행합니다. CodeBuild는 새 프론트엔드
이미지가 필요할 때 `pnpm build`만 실행합니다. 백엔드는 이전 클래스와 분석 상태를
복원하고 `clean` 없이 빌드합니다.

이미지는 `docker-container` 빌더에서 Docker 형식 tar로 직접 내보냅니다.
CodeBuild Docker daemon에 이미지를 로드하고 다시 `docker save`하는 단계를 줄입니다.
압축하기 전에 tar의 manifest와 이미지 설정을 읽어 예상 태그 및 `linux/arm64`를
검증하고, `gzip -1`로 압축한 뒤 gzip 무결성과 체크섬을 확인합니다.
CodeBuild 이미지에는 Docker/buildx, Corretto 21, `jq`, `tar`, `gzip`과 GNU coreutils가 필요합니다.
`install.runtime-versions.java: corretto21`을 지원하는 ARM64 표준 이미지를 사용합니다.

아티팩트 이름은 기존과 같은 `backend-image.tar.gz`, `frontend-image.tar.gz`이므로
CodeDeploy의 이미지 로드 절차를 그대로 사용합니다. 개선 효과는 CodeBuild 빌드와
아티팩트 내보내기·압축 구간의 시간을 기존 실행과 비교해서 확인합니다.

이미지 내보내기 설정은 [Docker 공식 문서](https://docs.docker.com/build/exporters/oci-docker/)를 참고합니다.

### CodeBuild 빌드 캐시

백엔드는 CodeBuild의 Corretto 21로 빌드합니다. Docker는 빌드가 끝난 JAR를
실행 이미지에 넣습니다. 프론트엔드는 빌드 입력이 이전과 같으면 검증된 이미지를
재사용하고, 다르면 `pnpm build`로 새 이미지를 만듭니다.

빌드는 다음 순서로 진행합니다.

1. 이번에 받은 백엔드 코드를 `/root/.cache/harudle-gradle/workspace`로 복사합니다.
2. 이전 빌드의 클래스 파일과 Gradle 기록을 가져옵니다.
3. `bootJar -x test`를 실행합니다. 바뀐 소스와 영향을 받는 클래스만 다시 컴파일합니다.
4. 새 JAR를 `backend/build/codebuild/app.jar`에 놓고 Docker의 `codebuild` 타깃으로 포장합니다.
5. 두 이미지의 태그, ARM64 여부, 압축 파일을 검사합니다. 성공하면 이전 빌드 기록을 새 기록으로 바꿉니다.

작업 폴더는 매번 같은 경로를 사용합니다. 이번 소스는 새로 복사하고, 이전 소스를
캐시에서 가져오지는 않습니다. 기본 Docker 타깃도 유지해서 `docker compose build`를
사용할 수 있습니다.

#### 저장하는 파일

| 대상 | 저장 위치와 내용 |
| --- | --- |
| Gradle 실행 파일 | `home/wrapper/dists` |
| 다운로드한 라이브러리 | `home/caches/modules-2` |
| Gradle 준비 파일 | 스크립트 실행 결과, 변환 결과, Java 분석, 파일 해시, 접근 기록, `home/native` 실행 파일 |
| 이전 컴파일 결과 | 프로젝트 `.gradle`, 운영 클래스, 리소스, 생성 소스, 헤더, 컴파일 분석 파일 |
| 빈 폴더 목록 | `incremental/directories`. 복원할 때 같은 출력 폴더를 다시 만듭니다. |
| 프론트엔드 이미지 | `/root/.cache/harudle-frontend`의 압축 이미지, 체크섬, 입력 지문 |

위 경로의 기준은 `/root/.cache/harudle-gradle`입니다. 이전 컴파일 결과는 최근에 성공한
한 세트만 보관합니다. Gradle 설정, Wrapper, Java 버전, OS, CPU 종류가 바뀌면 그 결과를
사용하지 않고 다시 빌드합니다. Gradle도 입력 파일의 변경을 확인합니다.

완성된 JAR, JDK, Docker 레이어, 프론트엔드 테스트 결과, 보고서, Daemon 로그는 저장하지
않습니다. `build/libs`를 복원하지 않으므로 JAR는 매번 새로 만듭니다. 클래스 파일을 또
저장하는 Gradle Build Cache와 Configuration Cache도 켜지 않습니다.

프론트엔드 캐시는 최근 성공 이미지 한 개만 보관합니다. 프론트엔드 파일 내용,
PostHog 빌드 인자, Docker 베이스 이미지가 같고 압축 파일 검증을 통과할 때만
재사용합니다. 캐시가 없거나 맞지 않으면 새 이미지를 만듭니다. `.dockerignore`를
바꾼 경우에는 입력 지문 계산 범위도 함께 점검해야 합니다.
이미지를 재사용했다면 로컬 프론트엔드 캐시 교체를 건너뜁니다. 새로 빌드하고 빌드
전후 입력이 같다면 기존 캐시의 지문과 체크섬이 같아도 새 이미지를 저장합니다.
캐시 교체 직전에 기존 지문을 지우고 새 지문을 마지막에 저장해, 교체 중 실패한
캐시를 재사용하지 않게 합니다.

Gradle의 프로젝트 기록과 빈 출력 폴더를 함께 복원해야 컴파일을 생략할 수 있습니다.
프로젝트의 잠금 메타데이터도 보존하고, 의존성 캐시의 `modules-2.lock`만 제거합니다.
컴파일이나 이미지 생성이 실패하면 이전 성공 기록을 유지합니다. 캐시 저장만 실패한
경우에는 검사를 마친 이미지로 계속 진행합니다.

#### CodeBuild 설정

1. Corretto 21을 지원하는 Amazon Linux 2023 AArch64 Standard 3.0 또는 4.0 이미지를 사용합니다.
2. **Edit > Artifacts > Additional configuration**에서 Cache type을 **Amazon S3**로 선택합니다.
3. 기존 캐시 버킷과 팀 폴더 경로를 사용합니다. 예시는 `harudle/build-cache`입니다.
4. 변경한 `buildspec.yml`이 들어 있는 커밋으로 빌드합니다.

CodeBuild 역할에는 해당 캐시 경로의 `s3:GetObject`, `s3:PutObject`와 버킷의
`s3:GetBucketLocation`, `s3:GetBucketAcl` 권한이 필요합니다. 고객 관리 KMS 키를 쓰면
복호화와 데이터 키 생성 권한도 필요합니다.

`cache.key`는 넣지 않아 매 빌드 후 같은 캐시를 갱신합니다. dev와 prod가 같은 CodeBuild
프로젝트를 쓰면 이 캐시도 공유합니다. 소스가 다르면 Gradle이 변경된 부분을 확인합니다.
프론트엔드 입력이 dev와 prod에서 번갈아 다르면 이미지 한 개만 저장하므로 캐시가
계속 빗나갈 수 있습니다.
새 저장 경로로 바꾸기 때문에 첫 빌드에서는 캐시가 없을 수 있습니다.

#### 시간과 용량 확인

로그에서 아래 값을 확인합니다.

| 로그 이름 | 뜻 |
| --- | --- |
| `backend_incremental_state_restored` | 이전 컴파일 결과를 가져왔는지 |
| `backend_incremental_restore_seconds` | 가져온 결과를 작업 폴더에 복사한 시간 |
| `backend_gradle_bootjar_seconds` | Gradle 시작부터 JAR 생성까지 걸린 시간 |
| `backend_incremental_save_seconds` | 새 컴파일 결과를 저장한 시간 |
| `backend_docker_export_seconds` | 백엔드 Docker 이미지 생성과 tar 내보내기 시간 |
| `frontend_image_reused` | 저장된 프론트엔드 이미지를 사용했는지. `true`면 프론트엔드 Docker 빌드와 압축을 생략 |
| `frontend_image_cache_prepared` | 새 프론트엔드 이미지를 로컬 캐시 경로에 준비했는지. S3 업로드 완료를 뜻하지 않음 |
| `frontend_docker_export_seconds` | 새 프론트엔드 이미지 생성과 tar 내보내기 시간. `pnpm build` 포함. 이미지 재사용 시에는 출력하지 않음 |
| `backend_image_gzip_seconds` | 백엔드 이미지 tar 압축 시간 |
| `frontend_image_gzip_seconds` | 새 프론트엔드 이미지 tar 압축 시간. 이미지 재사용 시에는 출력하지 않음 |

`compileJava UP-TO-DATE`는 컴파일을 생략했다는 뜻입니다. 파일을 바꾼 경우에는 실제로
얼마나 다시 컴파일했는지도 확인합니다. 복원 성공 로그만으로 속도가 빨라졌다고 판단하지
않습니다.

Gradle의 자세한 시간은 아티팩트의 `build-artifacts/backend-gradle-profile`에서 봅니다.
시작, 설정, `compileJava`, `bootJar` 시간을 각각 확인할 수 있습니다. 저장 후 출력하는
`du -sh`는 압축 전 사용량입니다. 실제 저장 용량은 S3 캐시 파일 크기로 확인합니다.

같은 빌드 이미지와 컴퓨팅 크기에서 비교합니다. 첫 빌드, 소스 일부 변경, 리소스만 변경,
백엔드 변경 없음의 경우를 나눠 봅니다. S3에서 캐시를 받는 시간과 올리는 시간을 포함한
전체 CodeBuild 시간이 줄어야 효과가 있는 것입니다.

캐시 복원과 실패 처리는 다음 명령으로 확인할 수 있습니다.

```bash
bash deploy/scripts/test_codebuild_backend.sh
```

참고 문서는 [CodeBuild S3 캐시](https://docs.aws.amazon.com/codebuild/latest/userguide/caching-s3.html),
[지원 런타임](https://docs.aws.amazon.com/codebuild/latest/userguide/available-runtimes.html),
[Gradle 증분 컴파일](https://docs.gradle.org/current/userguide/java_plugin.html#sec:incremental_compile),
[Gradle 캐시 폴더](https://docs.gradle.org/current/userguide/directory_layout.html),
[빌드 시간 보고서](https://docs.gradle.org/current/userguide/inspect.html#sec:profiling_build)입니다.

CodeDeploy 애플리케이션은 EC2/온프레미스 플랫폼과 현재 위치 배포를 사용합니다. 배포 그룹 서비스 역할은 `codedeploy-project`이며, 에이전트를 직접 설치한 EC2에서는 Systems Manager 에이전트 구성 값을 `Never`로 설정합니다.

배포 수명주기는 다음과 같습니다.

```text
BeforeInstall    -> Docker/Compose/jq와 .env 파일 확인 후 기존 배포 파일 정리
AfterInstall     -> 체크섬 검증 후 ARM64 Docker 이미지 로드
ApplicationStart -> 이미지 환경·배포 모드 검사, 후보 키 verify와 전환 ready 후 compose up --no-build
ValidateService  -> 두 컨테이너 health 및 프론트 /health 확인
```

이미지 환경과 배포 모드는 `configure_compose`에서 검사하고, 이어서 후보 이미지로 키 검증과
DB ready를 수행합니다. 둘 중 하나라도 실패하면 컨테이너 재생성을 시작하지 않습니다. 이 검사는
S3나 DB를 수정하지 않으며 배치를 자동 실행하지 않습니다.

배포 묶음 루트에서 서버의 `.env`를 확인하는 명령입니다. 대상 서버에 맞게 `harudle-dev` 또는 `harudle-prod`를 지정합니다. 개발 서버에는 `compose.dev.yaml`도 설치되어 있어야 합니다.

```bash
DEPLOYMENT_GROUP_NAME=harudle-dev bash -c '
  source deploy/scripts/compose_environment.sh
  configure_compose /opt/harudle
'
```

핵심 테스트는 임시 `.env`와 Compose 파일로 정상 설정, 환경 불일치, 필수값 누락·중복, 지원하지 않는 선언, Compose 최종 환경 덮어쓰기와 오류 메시지의 값 비노출을 확인합니다. Bash, Docker Compose v2와 `jq`가 필요하며, `docker compose config`만 사용하므로 컨테이너 실행, Docker daemon, Python, AWS 인증은 필요하지 않습니다.

```bash
bash deploy/scripts/test_image_environment.sh
```

호스트 Nginx 설정 예시를 적용합니다. 서버는 Amazon Linux 2023이며 `/etc/nginx/conf.d/*.conf`만 읽습니다.
`sites-available`, `sites-enabled` 디렉터리는 없으므로 심볼릭 링크를 만들지 않습니다.
파일 이름은 prod `harudle-prod.conf`, dev `harudle-dev.conf`입니다.

```bash
sudo cp deploy/nginx/harudle.conf.example /etc/nginx/conf.d/harudle-prod.conf
sudo nginx -t
sudo systemctl reload nginx
```

HTTP 연결 확인 후 Certbot으로 인증서를 설정합니다.

```bash
sudo certbot --nginx -d harudle.com -d www.harudle.com
```

## 좋아요와 댓글 푸시

V49부터 좋아요와 댓글 알림도 기존 `notification_outbox`와 푸시 워커로 보냅니다. 인앱 알림 기록은 그대로입니다.

| 환경 변수 | 기본값 | 역할 |
| --- | --- | --- |
| `HARUDLE_PUSH_LIKE_DIGEST_WINDOW` | `10m` | 피드마다 첫 좋아요부터 모으는 시간입니다. 0보다 커야 합니다. |
| `HARUDLE_PUSH_CLEANUP_CRON` | `0 0 5 * * *` | 끝난 푸시 작업 정리 시각입니다. `-`이면 예약 실행을 끕니다. |
| `HARUDLE_PUSH_CLEANUP_ZONE` | `Asia/Seoul` | 정리 시각의 시간대입니다. |
| `HARUDLE_PUSH_CLEANUP_RETENTION` | `7d` | 끝난 뒤 보관하는 기간입니다. 0보다 커야 합니다. |
| `INTERACTION_LOCK_TIMEOUT` | `2s` | 좋아요, 댓글, 차단, 게시 요청의 잠금 하나를 기다리는 한도입니다. DB의 `deadlock_timeout`(기본 `1s`)보다 길어야 교착 상태가 재시도됩니다. |
| `DEADLOCK_RETRY_ATTEMPTS` | `3` | 교착 상태(`40P01`)로 중단된 트랜잭션의 총 시도 횟수입니다. |
| `DEADLOCK_RETRY_BACKOFF_MIN`, `DEADLOCK_RETRY_BACKOFF_MAX` | `10ms`, `50ms` | 다시 시도하기 전 무작위 대기 범위입니다. |

- `HARUDLE_PUSH_FCM_ENABLED=false`인 환경에서는 좋아요 묶음(`like_push_digests`)과 `LIKE_DIGEST` 작업을 만들지 않습니다.
  댓글도 인앱 알림만 저장하고 `COMMENT_CREATED` 작업은 만들지 않습니다. 나중에 FCM을 켜도 그전 댓글 알림은 나가지 않습니다.
- 재시도 기한 24시간의 기준은 `notification_outbox.deadline_base_at`입니다. 새 피드는 게시 시각, 댓글은 댓글 시각,
  좋아요는 묶음 발송 예정 시각입니다.
- 끝난 작업(`SENT`, `CANCELLED`, `FAILED`)과 닫힌 좋아요 묶음(`SENT`, `SKIPPED`)은 보관 기간이 지나면 매일 지웁니다.
  묶음은 보내지 않은 작업이 남아 있으면 지우지 않습니다. 1,000행씩 나눠 지우고, 결과는 `event=push_cleanup_run` 로그에
  `deletedJobs`, `deletedDigests`로 남습니다. 실패하면 `event=push_cleanup_failed`를 남기고 다음 날 다시 실행합니다.
  DB 백업 타이머(04:00)와 겹치지 않도록 기본 시각을 05:00으로 둡니다. FCM이 꺼진 환경에서도 실행합니다.
- 환경 변수를 바꾸면 백엔드 컨테이너를 재생성합니다.

### V50 배포 전 확인

V50은 정리에 쓰는 부분 인덱스 두 개를 `notification_outbox`와 `like_push_digests`에 만듭니다. Flyway는 한 트랜잭션으로
실행하므로 인덱스를 만드는 동안 두 표의 쓰기(워커 상태 변경, 새 알림 예약)가 기다립니다. V49와 같은 기준으로
`notification_outbox` 전체 행이 **10만 행 이하**이면 그대로 배포합니다. 넘으면 V50을 트랜잭션 밖
`CREATE INDEX CONCURRENTLY`로 바꿔 격리 복원 DB에서 실행 시간을 먼저 잽니다. 첫 정리 실행은 그동안 쌓인 끝난 행을 한 번에
지우므로, 행이 많다면 첫 실행 뒤 `event=push_cleanup_run` 로그의 소요 시간을 확인합니다.

### V49 배포 전 확인

V49는 `notification_outbox`에 기본값이 있는 `deadline_base_at`을 추가하고, `PENDING`과 `PROCESSING` 작업만 피드 게시
시각으로 채웁니다. 이미 끝난 작업은 다시 쓰지 않습니다. Flyway는 스크립트 전체를 한 트랜잭션으로 실행하므로,
**마이그레이션 전체가 `notification_outbox`의 `ACCESS EXCLUSIVE` 잠금 아래에서 실행됩니다**. 첫 `ALTER TABLE`이 얻은
잠금을 이벤트 종류 CHECK 교체(전체 행 검사), 미발송 행 `UPDATE`, 미발송 기한 인덱스 생성(전체 행 읽기)을 지나 커밋까지
유지합니다. 그동안 워커 점유와 새 피드 예약은 기다립니다.

배포 전에 대상 DB에서 전체 행 수와 미발송 작업 수를 확인합니다.

- 전체 행 수가 **10만 행 이하**이고 미발송 작업이 **1만 행 이하**이면 그대로 배포합니다. 이 규모에서 CHECK 검사와
  인덱스 생성은 개별 SQL 60초 제한보다 훨씬 짧습니다.
- 어느 쪽이든 넘으면 V49를 그대로 배포하지 않습니다. CHECK 교체와 인덱스를 별도 마이그레이션으로 나누고, 인덱스는
  트랜잭션 밖에서 `CREATE INDEX CONCURRENTLY`로 만듭니다. 격리 복원 DB에서 실행 시간을 먼저 잽니다.
- Flyway 잠금 대기 5초 안에 `ALTER TABLE` 잠금을 얻어야 하므로 워커의 짧은 점유 트랜잭션 외에 긴 트랜잭션이 없는지도
  확인합니다.

```sql
SELECT count(*) AS total FROM notification_outbox;
SELECT status, count(*) FROM notification_outbox GROUP BY status;
SELECT pid, now() - xact_start AS running, state, left(query, 80)
FROM pg_stat_activity WHERE datname = current_database() AND xact_start IS NOT NULL ORDER BY running DESC;
```

### 이전 배포본으로 되돌릴 때

V49 이전 배포본은 `event_type`을 보지 않고 작업을 점유하므로, 남은 댓글과 좋아요 작업을 **새 피드 알림 문구로 잘못
보냅니다**. 이전 배포본의 새 피드 예약은 `deadline_base_at` 기본값 덕분에 그대로 동작합니다. DB 스키마는 되돌리지 않습니다.

1. 이전 배포본을 배포하기 **직전**에 아래 SQL로 미발송 댓글과 좋아요 작업을 취소하고 열린 묶음을 닫습니다.
   `UPDATE` 결과의 행 수를 운영 기록에 남깁니다.
2. 이전 배포본은 댓글과 좋아요 작업을 새로 만들지 않습니다. 다만 SQL 실행과 컨테이너 교체 사이에 현재 배포본이 만든
   작업이 남을 수 있으므로, 이전 배포본의 컨테이너가 시작된 직후 같은 SQL을 한 번 더 실행합니다. 워커의 첫 주기 확인은
   시작 후 `harudle.push.worker.interval`(기본 30초) 뒤이므로 그 전에 실행합니다. 새 피드 게시가 워커를 바로 깨울 수 있어
   이 간격은 보장이 아닙니다. 위험을 없애려면 되돌리는 동안 `HARUDLE_PUSH_FCM_ENABLED=false`로 워커를 끈 뒤
   SQL을 실행하고 다시 켭니다.

```sql
BEGIN;
UPDATE notification_outbox
SET status = 'CANCELLED', lock_token = NULL, locked_until = NULL, sent_at = NULL, updated_at = CURRENT_TIMESTAMP
WHERE event_type IN ('COMMENT_CREATED', 'LIKE_DIGEST') AND status IN ('PENDING', 'PROCESSING');
UPDATE like_push_digests SET status = 'SKIPPED', closed_at = CURRENT_TIMESTAMP WHERE status = 'OPEN';
COMMIT;
```

취소한 작업은 다시 보내지 않습니다. 인앱 알림 목록은 영향을 받지 않습니다. 다시 V49 이후 배포본으로 올리면 다음 좋아요와
댓글부터 정상으로 예약합니다.

## 팔로우 푸시

서버 `.env`에 `HARUDLE_PUSH_FOLLOW_ENABLED=true`를 추가하면 설정을 켠 뒤 새로 생성된 팔로우의 기기 발송
작업을 예약합니다. 기본값은 `false`이며, 전체 FCM 설정인 `HARUDLE_PUSH_FCM_ENABLED=true`도 필요합니다.

1. 팔로우 작업을 읽을 수 있는 백엔드를 기본 설정으로 먼저 배포합니다. 개발 환경에서 기존 피드, 좋아요, 댓글의 발송을
   확인한 후 이 배포본을 복구 후보로 보관합니다.
2. 알림 탭을 지원하는 모바일과 웹을 준비합니다. 개발 환경에서 팔로우 발송을 켜고 개발 웹에 연결한 검증용 앱과
   테스트 계정 두 개로 팔로우, 해제, 차단을 확인합니다. 앱이 백그라운드에 있을 때와 종료된 앱을 알림으로 열었을 때
   올바른 프로필로 이동하는지 확인합니다. 탭 처리가 추가되기 전 앱 버전도 알림으로 기존 시작 화면이 열리는지 확인합니다.
3. 검증을 마치면 적용할 환경의 `.env`를 수정하고 백엔드 컨테이너를 재생성합니다. 기존 작업과 `FOLLOW_CREATED`
   작업의 상태를 각각 확인합니다. 발송 결과 `SENT`는 FCM이 요청을 접수한 상태입니다. 기기 표시와 알림 탭은
   실기기에서 확인합니다.

```sql
SELECT event_type, status, count(*)
FROM notification_outbox
GROUP BY event_type, status;
```

### 팔로우 푸시 마이그레이션

- V54는 `user_follows.event_id`와 `notification_outbox.follow_actor_user_id`를 추가하고, 유형별 발송 대상을 검사하는
  제약을 `NOT VALID`로 설치합니다. 새 쓰기부터 제약을 적용합니다.
- V55는 발신자 기준 탈퇴 정리와 재팔로우 제한에 쓰는 부분 인덱스 `idx_notification_outbox_follow_actor`를
  `CREATE INDEX CONCURRENTLY`로 만듭니다.
- V56은 기존 작업을 읽어 V54의 대상 제약과 외래 키를 검증합니다. 기존 행 검증을 별도 트랜잭션으로 옮겨 V54의
  강한 잠금 시간을 줄입니다.

Flyway의 잠금 대기 5초와 SQL 실행 60초 제한이 적용됩니다. 운영과 비슷한 규모의 복원 DB에서 각 단계를 확인합니다.
V55가 중단되면 `pg_index.indisvalid`와 Flyway의 V55 성공 기록을 함께 확인한 뒤 재실행 여부를 판단합니다.
[PostgreSQL 인덱스 동시 생성](https://www.postgresql.org/docs/18/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY) ·
[PostgreSQL 제약 조건 검증](https://www.postgresql.org/docs/18/sql-altertable.html)

### 팔로우 푸시 배포본을 되돌릴 때

우선 팔로우 기능 설정을 끄고, 새 작업 유형을 읽을 수 있는 배포본으로 되돌립니다. 팔로우 기능 설정은 새 예약에
적용되므로 급하게 발송을 중단하려면 전체 FCM 워커도 멈춥니다. 새 유형을 모르는 이전 워커는 `FOLLOW_CREATED`를
읽다가 작업 점유에 실패해 다른 푸시도 지연시킬 수 있습니다.

이전 워커까지 되돌려야 하면 먼저 모든 백엔드 인스턴스에서 신규 팔로우 작업 예약과 FCM 워커 실행을 멈춥니다.
환경 변수로 멈출 때는 `HARUDLE_PUSH_FOLLOW_ENABLED=false`와 `HARUDLE_PUSH_FCM_ENABLED=false`를 적용해
컨테이너를 재생성합니다. 아래 SQL로 이미 예약된 팔로우 작업을 취소한 뒤, 미발송 건수가 0인지 확인합니다.

```sql
UPDATE notification_outbox
SET status = 'CANCELLED',
    lock_token = NULL,
    locked_until = NULL,
    sent_at = NULL,
    updated_at = CURRENT_TIMESTAMP
WHERE event_type = 'FOLLOW_CREATED'
  AND status IN ('PENDING', 'PROCESSING');
```

미발송 `FOLLOW_CREATED` 작업 수가 0이면 복원 DB에서 호환성을 확인한 이전 배포본으로 되돌리고 필요한 FCM 기능을
다시 켭니다. SQL 마이그레이션은 적용한 상태로 둡니다. FCM이 이미 접수한 메시지는 기기에 표시될 수 있습니다.

## 추천 주제 푸시

매일 한국 시간 오후 8시에 그날의 추천 주제를 푸시를 켠 모든 기기로 한 번 보냅니다. 등록된 주제가 없으면 예비 주제를 씁니다.
8시에 백엔드가 꺼져 있었거나 작업 생성에 실패하면 1분마다 다시 시도하며, 오후 9시부터는 보내지 않습니다.

| 환경 변수 | 기본값 | 역할 |
| --- | --- | --- |
| `HARUDLE_PUSH_DAILY_TOPIC_ENABLED` | `false` | 매일 발송 작업을 만들지 정합니다. `HARUDLE_PUSH_FCM_ENABLED=true`도 필요합니다. |
| `DAILY_TOPIC_REGISTRATION_TOKEN` | 빈 값 | 주제 등록 API 전용 토큰입니다. 비어 있으면 등록을 모두 `401`로 거절하고, 32자 미만이면 앱 시작에 실패합니다. |

값을 바꾸면 백엔드 컨테이너를 재생성합니다. 토큰은 `openssl rand -hex 32`로 만들고 dev와 prod에 다른 값을 씁니다.
토큰을 가진 사람은 전체 회원에게 보낼 문구를 정할 수 있으므로, 유출되면 바로 바꿉니다.
오후 8시와 9시 사이에 발송 설정을 켜면 다음 실행에서 그날의 푸시를 바로 보냅니다.

### 주제 등록

```bash
curl -X PUT "https://dev.harudle.com/api/v1/internal/daily-topics/2027-01-05" \
  -H "Authorization: Bearer $DAILY_TOPIC_REGISTRATION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"topic":"예상치 못하게 웃었던 순간","message":"오늘 예상치 못하게 웃었던 순간을 네컷만화로 남겨보세요!"}'
```

| 응답 | 상황 |
| --- | --- |
| `201` | 새로 등록했습니다. |
| `200` | 같은 날짜에 같은 내용이 이미 있습니다. |
| `409 DAILY_TOPIC_ALREADY_REGISTERED` | 같은 날짜에 다른 내용이 이미 있습니다. 덮어쓰지 않습니다. |
| `409 DAILY_TOPIC_REGISTRATION_CLOSED` | 해당 날짜의 오후 8시가 지났습니다. 같은 내용이어도 거절합니다. |

수정 API는 없습니다. 잘못 등록한 주제는 해당 날짜 오후 8시 전에 DB에서 지우고 다시 등록합니다.

```sql
DELETE FROM daily_topics WHERE topic_date = DATE '2027-01-05' AND dispatched_at IS NULL;
```

### 켜기 전 확인

1. 기본 설정으로 백엔드를 먼저 배포하고 기존 푸시의 발송을 확인합니다. V60은 `daily_topics`와 새 작업 유형을 추가하고,
   V61은 기존 작업을 검증합니다.
2. 알림을 누르면 `/diary-write`를 여는 앱을 출시합니다. 이전 앱은 알림을 눌러도 시작 화면만 엽니다.
3. 수신 동의 문구가 매일 보내는 작성 권유를 포함하는지 확인합니다.
4. dev에서 켜고 실기기로 표시와 이동을 확인한 뒤 prod에 적용합니다. dev도 푸시를 켠 모든 기기로 보냅니다.

작업은 다른 푸시와 같은 큐를 씁니다. 대상 기기가 많으면 8시 직후에 생긴 댓글과 좋아요 푸시가 뒤에서 기다립니다.
발송에 걸린 시간은 다음 SQL로 확인합니다.

```sql
SELECT event_id, status, count(*), max(sent_at) - min(available_at) AS elapsed
FROM notification_outbox
WHERE event_type = 'DAILY_TOPIC'
GROUP BY event_id, status;
```

### 추천 주제 배포본을 되돌릴 때

이전 워커는 `DAILY_TOPIC`을 읽지 못해 다른 푸시도 지연시킬 수 있습니다. 먼저 `HARUDLE_PUSH_DAILY_TOPIC_ENABLED=false`와
`HARUDLE_PUSH_FCM_ENABLED=false`를 적용해 컨테이너를 재생성하고, 남은 작업을 취소한 뒤 되돌립니다. 마이그레이션은 그대로 둡니다.

```sql
UPDATE notification_outbox
SET status = 'CANCELLED', lock_token = NULL, locked_until = NULL, sent_at = NULL, updated_at = CURRENT_TIMESTAMP
WHERE event_type = 'DAILY_TOPIC' AND status IN ('PENDING', 'PROCESSING');
```

## 운영 명령

배포 묶음 루트에서 대상 그룹을 명시하고 설치된 Compose 파일로 조회합니다. 개발 서버에서는 `harudle-dev`를 사용합니다.

```bash
DEPLOYMENT_GROUP_NAME=harudle-prod bash -c '
  source deploy/scripts/compose_environment.sh
  configure_compose /opt/harudle
  docker compose "${COMPOSE_ARGS[@]}" ps
  docker compose "${COMPOSE_ARGS[@]}" logs --tail=100 backend frontend
'
```

컨테이너 재기동이 필요하면 환경 검증이 포함된 `application_start.sh` 훅을 사용합니다. 이 검증은 배포 스크립트의 실수를 방지하며, 사람이 직접 실행하는 Docker/AWS 명령의 권한을 제한하지는 않습니다.

## Kakao OAuth 설정

이 구성은 `feat/kakao-oauth`의 운영 `JwtEncoder`와 `JwtDecoder`를 사용합니다. `.env`의 카카오 키와 JWT Secret을 설정하고, 카카오 개발자 콘솔의 Redirect URI에 다음 값을 등록합니다.

```text
https://www.harudle.com/login/oauth2/code/kakao
```

JWT HMAC Secret은 최소 32바이트 난수를 Base64로 인코딩해서 설정합니다.

```bash
openssl rand -base64 32
```

운영 환경에서는 `SESSION_COOKIE_SECURE=true`, `REFRESH_COOKIE_SECURE=true`를 유지합니다. 컨테이너 Nginx는 `/api/**`, `/oauth2/**`, `/login/oauth2/**` 요청을 백엔드로 전달합니다.

## 약관 수락의 단계적 적용

LEGAL_REQUIRE_TERMS_ACCEPTANCE의 기본값은 false다. 문서·수락 API와 프론트가 함께 준비되고, 정책·시행일·기존 회원 안내를 확정한 뒤 환경별로 true로 설정해 적용한다. 백엔드만 먼저 배포할 때는 false를 유지한다. 변경 후에는 기존 환경 변수와 마찬가지로 백엔드 컨테이너를 재생성해야 한다.

동의 시각을 과거 가입일로 채우거나 운영 데이터를 자동 삭제하는 작업은 포함하지 않는다. 필수 적용을 끄더라도 수락 기록은 보존한다. 상세 순서는 [약관 열람과 수락](<../backend/docs/adr/약관과 동의/2026-10-25-약관 열람과 명시적 동의 정책-작성자 미기재.md>)을 따른다.

## Apple 개인 키와 배포 설정

키는 Git에 넣지 않고 서버에 별도로 설치합니다. `/secure/path/AuthKey.p8`은 전달받은 키 경로로 바꿉니다.
아래 권한은 백엔드 실행 그룹(`10001`)이 키를 읽을 수 있게 합니다.

```bash
sudo install -d -o root -g 10001 -m 0750 /etc/harudle/secrets/apple
sudo install -o root -g 10001 -m 0640 /secure/path/AuthKey.p8 /etc/harudle/secrets/apple/AuthKey.p8
```

dev와 prod Compose는 이 폴더를 `/var/run/harudle/apple/`에 읽기 전용으로 연결합니다.
서버 `/opt/harudle/.env`에 `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`와 아래 값을 설정합니다.

```dotenv
APPLE_LOGIN_ENABLED=true
APPLE_TOKEN_ENCRYPTION_KEY=<32바이트 암호화 키의 Base64 값>
APPLE_PRIVATE_KEY_PATH=/var/run/harudle/apple/AuthKey.p8
SESSION_COOKIE_SAME_SITE=none
SESSION_COOKIE_SECURE=true
```

Apple에 `${BACKEND_BASE_URL}/login/oauth2/code/apple` HTTPS 콜백을 등록하고 로그인 시작 호스트와 맞춥니다.
설정 후 배포 훅으로 백엔드를 재생성합니다. 준비 전에는 `APPLE_LOGIN_ENABLED=false`를 유지합니다.

애플 토큰 암호화 키는 JWT 키와 별도로 환경별로 생성해 안전하게 보관합니다. 키 형식이 올바르지 않으면
서버 시작 시 `apple_token_key_invalid` 경고를 남깁니다. 토큰 저장에 실패해도 로그인은 허용하며,
`apple_token_save_failed` 로그의 `reason`으로 키, 토큰 누락과 DB 오류를 구분합니다. 키를 변경하거나 잃어버리면 기존
토큰을 복호화할 수 없으므로 기존 토큰의 처리 방법을 마련한 뒤 변경합니다.

Apple 설정에서 연결 해제 또는 계정 삭제 알림을 받으려면 Primary App ID의 Sign in with Apple 설정에
`https://{서비스 호스트}/api/v1/public/apple/notifications`를 등록합니다. Apple 앱 그룹마다 알림 주소는
하나만 등록할 수 있으므로 dev와 prod가 같은 그룹을 사용한다면 각 환경으로 알림이 전달되는 구성을 먼저 정합니다.
서버는 Apple 서명과 앱 식별자를 검증합니다. 설정 방법은 [Apple 안내](https://developer.apple.com/help/account/capabilities/enabling-server-to-server-notifications)를 따릅니다.

## 카카오 회원 탈퇴 설정

서버 `/opt/harudle/.env`의 `KAKAO_ADMIN_KEY`에 현재 `KAKAO_REST_API_KEY`와 같은 카카오 앱의 관리자 키를
설정합니다. 카카오 앱 관리자 키 설정에서 연결 끊기 API를 허용합니다. 관리자 키는 서버에서만 사용하고 공개하지 않습니다.
설정을 바꾼 뒤 백엔드 컨테이너를 재생성합니다.

## Google 로그인 설정

배포 전에 해당 서버의 `/opt/harudle/.env`에 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`을 설정합니다.
키에는 기본값이 없으므로 누락되면 백엔드가 시작되지 않습니다. 기존 Compose의 `env_file`로 주입되며,
환경 변수를 바꾼 뒤에는 배포 훅으로 백엔드 컨테이너를 재생성해야 합니다.

Google Cloud의 웹 애플리케이션 OAuth 클라이언트에는 해당 환경의
`${BACKEND_BASE_URL}/login/oauth2/code/google`을 승인된 리디렉션 URI로 등록합니다.
`BACKEND_BASE_URL=https://www.harudle.com`인 운영 환경의 주소는 다음과 같습니다.

```text
https://www.harudle.com/login/oauth2/code/google
```

로컬 클라이언트에 `http://localhost:8080/login/oauth2/code/google`만 등록되어 있다면 운영 콜백은 사용할 수
없습니다. 환경별 클라이언트와 등록 주소를 확인하고, dev 서버에는 실제 dev 도메인에 맞는 값을 사용합니다.
요청 범위는 `openid`, `email`, `profile`이며, `GOOGLE_API_KEY`로 설정하는 Gemini 인증과는 별도입니다.
로그인 시작 경로는 `/oauth2/authorization/google`입니다. 성공과 실패 시에는 기존 프론트엔드 리다이렉트
설정을 사용합니다. 위의 HTTPS 쿠키와 프록시 설정도 그대로 적용합니다.

## 요청 지연을 확인하는 로그

백엔드는 요청 완료 로그에 S3와 R2 확인 횟수, URL 서명 시간, 피드 데이터 조회 시간을 남깁니다. 프론트엔드 Nginx는 같은 응답 추적 ID와 프록시 시간을 JSON으로 기록합니다. 호스트 Nginx의 실제 HTTPS 설정과 CloudWatch 필터는 별도로 적용합니다. [적용과 확인 순서](monitoring/request-latency.md)를 참고합니다.

## OpenAI 이미지 대체 생성 전환

### 2026-11-03 환경 파일 준비 상태

2026-11-03에 dev와 prod의 `/opt/harudle/.env`에 OpenAI 설정을 저장했다.
모델은 `gpt-image-2.5-flare`, 제한 시간은 `180s`, 품질은 `medium`이다.
`OPENAI_API_KEY`는 비어 있고 `IMAGE_FALLBACK_PROVIDER=none`으로 비활성화 상태다.
두 환경 모두 원본을 권한 `600`으로 백업했으며 컨테이너는 재시작하거나 재생성하지 않았다.

### 활성화 절차

메인 이미지 제공자는 `IMAGE_PROVIDER`로 선택합니다. 기본값은 `gemini`입니다.
OpenAI를 메인으로 시험하려면 `IMAGE_PROVIDER=openai`, `IMAGE_FALLBACK_PROVIDER=none`과 유효한
`OPENAI_API_KEY`를 설정합니다. 이 모드에서는 Gemini 이미지 오류를 기다리지 않고 OpenAI를 바로 호출합니다.
Gemini를 메인으로 유지하면서 대체 호출만 켜려면 `IMAGE_PROVIDER=gemini`,
`IMAGE_FALLBACK_PROVIDER=openai`를 사용합니다. 스토리보드 제공자 설정은 별도입니다.

활성화 전에 [원문 정책 대조](<../backend/docs/adr/약관과 동의/2026-10-25-약관과 개인정보처리방침 대조 기록-작성자 미기재.md>)의 외부 처리 업체 항목을 확인합니다.
환경별 활성 업체와 OpenAI에 전송하는 스토리보드, 그림체 지시문, 참조 이미지, 처리 국가와 보유기간을
확인하고 필요한 위탁과 국외 이전 고지, 동의 등 처리 근거를 실제 정책과 맞춥니다.
확인 결과를 운영 기록에 남긴 뒤 키와 활성화 설정을 적용합니다.

서버 `/opt/harudle/.env`에 `IMAGE_FALLBACK_PROVIDER=openai`와 `OPENAI_API_KEY`를 설정합니다.
모델 기본값은 `OPENAI_IMAGE_MODEL=gpt-image-2.5-flare`, 호출 제한 시간은
`OPENAI_IMAGE_TIMEOUT=180s`, 품질은
`OPENAI_IMAGE_QUALITY=medium`입니다. 이미지 비율은 기존 `GEMINI_IMAGE_ASPECT_RATIO`를 함께 사용합니다.
OpenAI 전용 크기 설정은 없습니다. `env_file`로 읽으므로 Compose 서비스 추가는 필요 없습니다.

기존 `IMAGE_FALLBACK_PROVIDER=codex`는 새 코드에서 지원하지 않습니다.
전환 전에 환경 파일을 바꾸고 기존 배포 절차로 백엔드 컨테이너를 재생성합니다.
이 변경 자체가 실행 중인 서버 환경 파일이나 컨테이너를 바꾸지는 않습니다.
기존 Codex worker를 운영하고 있다면 진행 중인 요청이 끝난 뒤 별도 운영 절차로 중지합니다.

대체 호출 모드에서는 Gemini 429 또는 시간 초과 상황에서 Flare가 한 번 호출되는지 확인합니다.
OpenAI 메인 모드에서는 Gemini 이미지 호출 없이 생성되는지 확인합니다.
일반 생성과 관리자 복구의 결과를 확인하고 `provider=openai` 지표와 오류 로그를 확인합니다.
수집 설정과 대시보드는 [OpenAI 지표 안내](monitoring/README.md#openai-이미지-대체-생성-지표)에 따라 별도로 적용합니다.
키와 요청 본문을 출력하지 않습니다. Gemini만 사용하도록 되돌리려면 `IMAGE_PROVIDER=gemini`와
`IMAGE_FALLBACK_PROVIDER=none`으로 바꾸고 백엔드를 재생성합니다. 자세한 입력 제한과 설정은 [백엔드 안내](../backend/README.md#이미지-생성의-openai-대체-호출)를 따릅니다.

## OpenAI 스토리보드 대체 생성 전환

스토리보드 메인이 실패했을 때 OpenAI `gpt-6-luna`를 한 번 호출하도록 켤 수 있습니다. 이미지 대체 생성과는
별도 설정이며 키만 같은 `OPENAI_API_KEY`를 사용합니다. 이 변경 자체는 서버 환경 파일이나 컨테이너를 바꾸지 않습니다.

활성화 전에 [원문 정책 대조](<../backend/docs/adr/약관과 동의/2026-10-25-약관과 개인정보처리방침 대조 기록-작성자 미기재.md>)의
외부 처리 업체 항목을 확인합니다. 스토리보드 대체 생성은 이미지 대체 생성과 달리 **사용자가 쓴 일기 원문**을
OpenAI에 보냅니다. 요청에는 `store: false`를 넣지만, 처리 국가와 보유기간, 위탁과 국외 이전 고지, 동의 등
처리 근거를 실제 정책과 맞추고 확인 결과를 운영 기록에 남긴 뒤 적용합니다.

서버 `/opt/harudle/.env`를 백업한 뒤 다음 값을 설정하고 기존 배포 절차로 백엔드 컨테이너를 재생성합니다.

```dotenv
STORYBOARD_PROVIDER=gemini
STORYBOARD_FALLBACK_PROVIDER=openai
STORYBOARD_FALLBACK_TIMEOUT=60s
OPENAI_API_KEY=<서버에만 저장하는 API 키>
OPENAI_STORYBOARD_MODEL=gpt-6-luna
OPENAI_STORYBOARD_REASONING_EFFORT=medium
OPENAI_STORYBOARD_MAX_OUTPUT_TOKENS=8192
```

`STORYBOARD_FALLBACK_PROVIDER=openai`인데 키가 비어 있으면 백엔드가 시작하지 않습니다. 키와 활성화 값을 함께 넣습니다.
메인과 보조 제한 시간의 합이 스토리보드 전체 예산입니다. 로컬 실제 호출 1회는 약 29초였으므로 기본 보조 60초에서
시작하고, 대체 호출 시간과 시간 초과 비율을 보고 조정합니다. 이미지 대체 생성까지 켜면 스토리보드와 이미지 제한
시간이 모두 한 작업에 더해지므로 생성 처리 제한 시간과 종료 대기 6분 안에 들어오는지 함께 확인합니다.

재생성 후 컨테이너 `healthy`와 관리 포트 지표 응답을 확인합니다. 대체 호출 확인은 메인 실패가 있어야 하므로
dev에서 짧은 `STORYBOARD_PRIMARY_TIMEOUT`으로 시험한 뒤 원래 값으로 되돌립니다. 로그에서
`storyboard_fallback_triggered`와 `generation_stage_completed provider=openai stage=storyboard`를,
DB에서 `diary_generations.storyboard_provider='openai'`를 확인합니다. 지표 수집은
[OpenAI 스토리보드 지표](monitoring/README.md#openai-스토리보드-대체-생성-지표)에 따라 별도로 적용합니다.
되돌리려면 `STORYBOARD_FALLBACK_PROVIDER=none`으로 바꾸고 백엔드를 재생성합니다.
설정과 오류 분류는 [백엔드 안내](../backend/README.md#openai-스토리보드-어댑터)를 따릅니다.
