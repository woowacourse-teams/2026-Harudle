# 하루들 서버 운영 기록

현재 접속 방법과 서버 ID는 [서버 접속 안내](server-access.md)에서 확인한다.
12월 AWS 계정 이전으로 11월 기록에 있는 서버 주소와 ID가 모두 바뀌었다.
12월 29일 점검 이전의 기록은 `15cd37701` 커밋의 루트 `AGENTS.md`에서 옮겼다.

## 2026-12-29 AWS 계정 이전 후 접속 확인

12월에 Dev와 Prod의 앱과 DB를 새 AWS 계정으로 옮겼다. 아래는 12월 29일에 확인한 값이다.

| 환경 | 앱 도메인 | 앱 공인 IP | 앱 사설 IP | 백엔드가 사용하는 DB 주소 |
| --- | --- | --- | --- | --- |
| Dev | `dev.harudle.com` | `43.202.80.17` | `10.61.0.154` | `10.61.100.90:5432` |
| Prod | `harudle.com`, `www.harudle.com` | `3.36.176.30` | `10.62.0.13` | `10.62.100.180:5432` |

- 세 도메인의 DNS 조회 결과가 각 앱 서버의 공인 IP와 일치했다.
- Amazon Linux 2023 서버 4대에 Session Manager로 접속했다. 각 서버에서 확인한 ID가 EC2 조회 결과와 일치했다.
  접속 계정은 모두 `ssm-user`였다. 점검 후 세션 4개를 종료했다.
- 실행 중인 백엔드의 `DEPLOY_ENV`, `DB_HOST`, `DB_PORT`를 확인했다.
  두 환경 모두 해당 DB 컨테이너가 연결을 받는 사설 IP와 포트가 일치했다.
  두 DB 컨테이너는 `healthy`였다. DB 계정으로 로그인하거나 SQL을 실행하지는 않았다.
- 확인 당시 [모니터링 대상 파일](monitoring/targets.json)과 [모니터링 안내](monitoring/README.md)에는 이전 서버 ID가 남아 있었다.
  같은 날 AWS에서 확인한 Dev와 Prod 대시보드와 서버별 경보는 새 서버 ID를 사용했다.

## 2026-10-23 앱 이전과 DB 분리

- Dev 앱을 새 서버로 옮겼다. 구축 중에는 `harudle-dev2`로 불렀고, AWS 이름은 `harudle-dev`로 지정했다.
  앱에서 별도 서버 `harudle-dev-db`의 PostgreSQL에 사설 IP로 접속했다.
  백엔드와 프론트엔드 컨테이너 모두 `healthy`였다.
- 팀은 Prod도 RDS에서 별도 EC2의 PostgreSQL로 옮기고 앱 `.env`에 DB 사설 IP를 설정했다고 알렸다.
  두 환경의 DB 주소와 서버 사양은 AWS EC2 API로 확인했다.
  Prod 앱과 DB 컨테이너는 `healthy`였다. Prod 앱에서 DB 계정으로 직접 접속하는 시험은 하지 않았다.
- 당시 Dev의 Ubuntu 설정은 이후 서버 교체로 달라졌다.

## 2026-11-03 OpenAI 이미지 설정 준비

두 환경의 서버에 설정을 저장했지만 API 키는 비어 있었다. 대체 생성은 꺼져 있었다.
원본 백업과 컨테이너 상태는 [환경 파일 준비 기록](README.md#2026-11-03-환경-파일-준비-상태)에 있다.

## 2026-11-04 Dev 원문 암호화 준비

Dev 앱이 Amazon Linux 2023 ARM64와 SSH 계정 `ec2-user`를 사용하는 것을 확인했다.
원문 암호화 키와 검증 파일을 준비했다. DB는 V43 상태였고 V44 적용과 실제 원문 전환은 하지 않았다.
[키 준비와 백업 검증 결과](../backend/docs/diary-source-text-integration.md#2026-11-04-dev-키-준비와-백업-검증-기록)는 다음 날 서버를 교체하기 전의 기록이다.

## 2026-11-05 앱과 DB 서버 교체

Dev와 Prod의 앱 서버와 DB 서버 4대를 교체했다. 고정 공인 IP 4개는 새 서버에 다시 연결했다.
사설 IP는 모두 바뀌었다. 두 앱의 `.env`에서 `DB_HOST`를 각 환경의 새 DB 사설 IP로 바꿨다.

```mermaid
flowchart LR
    subgraph dev["dev 환경"]
        devBackend["harudle-dev<br/>앱 EC2"] -->|"사설 IP / 5432"| devDb[("harudle-dev-db<br/>10.0.100.70")]
    end
    subgraph prod["prod 환경"]
        prodBackend["harudle-prod<br/>앱 EC2"] -->|"DB 사설 IP"| prodDb[("harudle-prod-db<br/>10.0.100.146")]
    end
```

앱은 같은 환경의 DB에 사설 IP로 연결했다. 관리자는 SSH 터널로 접속했다.
아래 DB 공인 IP는 외부에서 DB에 직접 접속할 수 있다는 뜻이 아니다.

| 항목 | dev | prod |
| --- | --- | --- |
| CodeDeploy 배포 그룹 | `harudle-dev` | `harudle-prod` |
| `DEPLOY_ENV` | `dev` | `prod` |
| Spring 활성 프로필 | `prod` | `prod` |
| Compose | `compose.prod.yaml` + `compose.dev.yaml` | `compose.prod.yaml` |
| 앱 EC2 | `harudle-dev` / `t4g.small` / 사설 IP `10.0.0.233` | `harudle-prod` / `t4g.small` / 사설 IP `10.0.0.39` |
| DB EC2 | `harudle-dev-db` / `t4g.small` / PostgreSQL | `harudle-prod-db` / `t4g.small` / PostgreSQL |
| DB 공인 IP | `54.116.226.98` | `43.202.26.248` |
| DB 사설 IP | `10.0.100.70` | `10.0.100.146` |
| DB 연결 대상 | `.env`의 `DB_HOST=10.0.100.70`, 포트 `5432` | `.env`의 `DB_HOST=10.0.100.146`, 포트 `5432` |
| 앱 루트 볼륨 `/` | `vol-04168830fc9e54269` / 20GiB | `vol-0d822e69c6847b8db` / 20GiB |
| DB 루트 볼륨 `/` | `vol-09c6bfa4624f33903` / 20GiB | `vol-0429a6ceab7faadac` / 20GiB |
| DB 데이터 디스크 | `vol-079e2259ecef5ae0c` / `/srv/harudle/db-data` | `vol-054247052e6a3f58e` / `/srv/harudle/db-data` |
| DB 백업 stanza | `harudle-dev-al2023` | `harudle-prod-al2023` |
| 기존 계정 S3 버킷 | `techcourse-project-2026` | `techcourse-project-2026` |
| 생성 이미지 prefix | `harudle/generated/diary-images/dev` | `harudle/generated/diary-images/prod` |
| 참조 이미지 prefix | `harudle/references/generation/dev` | `harudle/references/generation/prod` |
| 앱 로그 그룹 | `/harudle/dev/backend`, `/harudle/dev/frontend-nginx` | `/harudle/prod/backend`, `/harudle/prod/frontend-nginx` |

새 앱 서버는 `/etc/harudle/expected-bucket`에서 환경별 버킷 이름을 읽는다.
기존 버킷을 허용하는 조건은 [S3 버킷 검사](README.md#s3-버킷-검사)에 있다.
이미지 저장 경로를 바꿔도 DB에 저장된 기존 파일 경로는 그대로 남는다.
프로필 이미지는 `harudle/profile-images/{DEPLOY_ENV}/{회원ID}/{UUID}.webp`에 저장했다.
교체한 파일의 삭제 요청은 `profile_image_cleanup_tasks`에 기록하고 DB 변경이 확정된 뒤 처리했다.
현재 사용 중인 파일은 제외했다. 삭제에 실패하면 해당 회원이 다음에 이미지를 변경할 때 다시 시도했다.

### 서버와 백업 설정

- 4대 모두 AMI `ami-0e576970884d94ada`(Amazon Linux 2023 ARM64)로 만들었다.
  커널은 `6.1.189-236.400.amzn2023.aarch64`다.
- DB 데이터 볼륨은 20GiB 암호화 gp3이며 인스턴스를 종료해도 남도록 설정했다.
  각 DB 서버의 `/srv/harudle/db-data`에 마운트한다.
- 백업은 pgBackRest를 사용한다. 저장 경로는 Dev `/harudle/db-backup/dev-al2023-20261105`,
  Prod `/harudle/db-backup/prod-al2023-20261105`다. 두 서버 모두 매일 04:00(KST)에 백업 타이머가 실행된다.
- 당시 DB TLS 인증서에는 이전 DB 사설 IP만 들어 있었다. 새 IP로 인증서를 다시 발급하기 전에
  `sslmode`에서 인증서의 호스트까지 검사하도록 설정하면 접속이 실패할 수 있다.
- Prod 앱 Host Nginx 설정은 `/etc/nginx/conf.d/harudle-prod.conf`이며 점검 페이지가 있다. `/usr/share/nginx/harudle-maintenance/ON` 파일이
  있으면 켜지고, 파일을 지우면 꺼진다. 기본 상태는 꺼짐이다.

## 계정 이전 전 Dev 앱 서버 구축과 확인 결과

- `dev.harudle.com`은 새 앱 서버의 공인 IP `15.164.84.71`로 변경했다.
  공인 IP는 바뀔 수 있으므로 서버 작업 전 현재 연결 대상을 확인한다.
  기존 Dev 앱 서버 `54.117.6.110`은 AWS Name 태그가 `harudle-delete-me`로 변경돼 남아 있었다.
  기존 RDS의 삭제 여부는 확인하지 않았다.
- 앱 서버는 Amazon Linux 2023 ARM64이고, `/swapfile`에 Swap 2GiB를 적용했다.
  파일 권한은 `600`이며 `/etc/fstab`에 등록했다. 재부팅 시험은 하지 않았다.
- Docker와 Compose, Host Nginx와 Certbot을 설치했다. 호스트 Java는 Corretto 21,
  Node.js는 24, pnpm은 11.20.0이다. 실제 앱은 배포 이미지 안의 런타임을 사용한다.
  현재 프론트엔드는 React 정적 파일을 제공하는 Nginx이며 Node.js SSR 전환은 적용하지 않았다.
- `/opt/harudle/.env`는 기존 Dev 값을 복사한 뒤 DB 주소를 사설 IP로 변경했다.
  소유자는 `root:root`, 권한은 `600`이다. 구축 당시 `HARUDLE_PUSH_FCM_ENABLED=false`와
  `FIREBASE_PROJECT_ID=harudle-2ef80`을 설정했다. 이후 푸시 설정은 아래 12월 기록에 있다.
- WIF 파일은 기존 Dev에서 `/etc/harudle/gcp/gcp-wif.json`으로 복사했다.
  소유자는 `root:10001`, 권한은 `640`이다. 백엔드 사용자 `10001:10001`이 읽을 수 있고,
  컨테이너의 `/var/run/harudle/gcp-wif.json`에 읽기 전용으로 마운트된다.
  파일이 없으면 컨테이너 생성이 실패한다. 파일 내용과 비밀번호, 개인키는 저장소나 로그에 남기지 않는다.
- Host Nginx 설정은 `/etc/nginx/conf.d/harudle-dev.conf`다. `nginx.conf`의 `conf.d/*.conf` 포함으로 적용된다.
  HTTP는 HTTPS로 전환하고, HTTPS 요청은 `127.0.0.1:3000`으로 전달한다.
  업로드 제한은 `25m`, 연결 제한은 10초, 송수신 제한은 기존 Dev와 같은 300초다.
  Host와 사용자 IP, 원래 HTTPS 여부를 전달한다. 저장소 예시의 240초와 실제 호스트 설정을 구분한다.
- Certbot 인증서 발급과 갱신 시험에 성공했고 자동 갱신 타이머를 활성화했다.
  화면 HTTPS `200`, 관리 포트의 Prometheus 응답 `200`, 두 컨테이너의 `healthy`를 확인했다.
  로그인과 일기 생성은 별도로 시험하지 않았다.
- 앱은 DB 사설 IP `10.0.100.70:5432`에 직접 연결한다.

## 팀이 공유한 운영 배포 과정

```text
GitHub main
  → CodePipeline Source
  → CodeBuild: linux/arm64 Backend / Frontend Docker 이미지 빌드
  → 배포 Artifact: 이미지 tar.gz + SHA-256 + Compose + appspec + 스크립트·설정
  → CodeDeploy → EC2 CodeDeploy Agent
      BeforeInstall    : ARM64 / Docker / Compose / jq / 서버 .env 확인
      AfterInstall     : 이미지 체크섬 검증 → docker load
      ApplicationStart : 배포 환경·writer 승인 검사 → 후보 키 검증 증거 → 승인 재확인 → DB 완료 검사 → Compose 컨테이너 교체 (--no-build)
      ValidateService  : 컨테이너 health + Frontend /health + 관리 포트 지표 확인
```

CodeBuild가 이미지를 `docker save`로 묶어 전달하고 EC2가 로드한다.
배포 시점의 설정은 [배포 안내](README.md#codepipeline-배포)와 [배포 단계](../appspec.yml)에서 확인할 수 있다.

## 계정 이전 전 서버 지표 수집과 대시보드

- 새 Dev 앱 서버에는 Agent를 설치하고 `cloudwatch-agent.host.json`을 적용했다.
  메모리 사용률과 여유 비율, Swap 사용률, 루트 디스크 사용률을 1분마다 수집한다.
  Dev Java와 API 지표 수집 설정은 적용 완료다. `cloudwatch-agent.dev.json`으로
  새 서버의 Java RSS와 Prometheus 앱 지표를 수집하며, CloudWatch 지표 도착도 확인했다.
  이전 Dev 서버에서는 앱용 Agent 설정만 제거하고 호스트 자원 수집은 유지했다.
- Dev DB EC2에도 Agent를 설치하고 `cloudwatch-agent.db.json`을 적용했다.
  메모리와 Swap, 루트 및 `/srv/harudle/db-data`의 사용률과 남은 용량을 1분마다 수집한다.
  새 앱 서버와 DB 서버의 메모리, Swap 및 DB 디스크 여유 공간이 CloudWatch에 도착한 것을 확인했다.
- `DASHBOARD-harudle-dev`의 앱 대상은 `i-0bf4f4130d31eb443`, DB 대상은
  `i-073fa344c2badcf20`이다. RDS 그래프는 EC2와 데이터 EBS 지표로 교체했다.
  데이터 EBS는 `vol-079e2259ecef5ae0c`다. 앱과 DB를 함께 덮어쓰던 공통 InstanceId 선택기는 제거했다.
  DB 전체 연결 수는 별도 수집이 필요하며 앱의 HikariPool 지표와 구분한다.
  대시보드 변경이 개별 경보의 대상도 바꾸는 것은 아니다.
- Prod DB EC2 `i-01412b89da45b5f42`에도 `cloudwatch-agent.db.json`을 적용하고
  Agent 자동 시작과 `running`을 확인했다. 데이터 디스크는 Dev와 같은 `/srv/harudle/db-data`다.
  CloudWatch에서 메모리 여유 비율, Swap 사용률, 두 디스크 여유 공간의 실제 데이터 도착을 확인했다.
  `DASHBOARD-harudle-prod`의 RDS 그래프를 이 DB EC2와 데이터 EBS
  `vol-054247052e6a3f58e`의 지표로 교체했다. 기존 Prod 앱 그래프는 유지했다.

위 내용은 당시의 수집 확인 결과다. [모니터링 안내](monitoring/README.md)의 적용 절차를 사용할 때는
먼저 [현재 서버 ID](server-access.md#접속할-서버-선택)와 수집 대상을 대조한다.

## 2026-12-03 푸시 발송 설정 확인

- Dev와 Prod의 서버 환경 변수와 실행 중인 백엔드 컨테이너에서 모두 `HARUDLE_PUSH_FCM_ENABLED=true`를 확인했다.
  두 환경은 같은 Firebase 프로젝트를 사용했다.
- 두 서버 모두 `HARUDLE_PUSH_SENDER`와 `HARUDLE_PUSH_WORKER_COUNT`를 지정하지 않았다.
  발송 방식은 기본값 `fcm`, 동시에 발송하는 작업 수는 기본값 `4`였다.
- Prod 발송 기록으로 600건을 60초 안에 보내려면 동시 작업 수가 6개 필요하다고 계산했다.
  Dev 부하 시험 전이라 두 서버에 이 값을 적용하지 않았다. 가짜 발송기 설정도 적용하지 않았다.
  자세한 근거는 [푸시 발송 워커 설정](README.md#푸시-발송-워커-설정)에 있다.

## OpenAI 지표 적용 범위

기존 기록에는 아래 작업의 확인 날짜가 없다.

- 이미지 생성 지표는 Dev와 Prod의 수집 설정과 대시보드 생성 도구에 추가했다. 서버와 AWS에는 별도로 적용해야 했다.
- 스토리보드 생성은 수집 설정에 호출 결과와 시간 지표만 추가했다. 서버 `.env`, 수집 프로그램과 대시보드에는 적용하지 않았다.
  스토리보드 생성 시 일기 원문을 외부로 보내므로 전환 전 [외부 전송 고지와 적용 절차](README.md#openai-스토리보드-대체-생성-전환)를 확인한다.
