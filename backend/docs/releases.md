# 백엔드 릴리스

백엔드 릴리스는 **운영에 배포한 코드에 버전 이름과 변경 내역을 남기는 기록**입니다. 절차는
[프론트엔드 릴리스](../../frontend/web/docs/releases.md)와 같고, 버전 파일과 태그 이름만 다릅니다.
`main`에 코드가 합쳐지면 기존 AWS 파이프라인이 배포합니다. GitHub의 **Backend Release** 버튼은 AWS 배포가
끝난 뒤 **백엔드 개발자가 직접** 실행하며, AWS 배포를 시작하지 않습니다.

| 용어           | 의미                                                    | 확인할 곳                                                    |
| -------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| 백엔드 버전    | 백엔드 개발자가 정의한 유의적 버전                      | `backend/build.gradle`의 `version`                           |
| 변경 내역      | 그 버전에 포함된 주요 변경                              | [CHANGELOG.md](../CHANGELOG.md)                              |
| 커밋 SHA(40자) | AWS가 빌드, 배포한 정확한 소스 상태                     | 성공한 운영 CodePipeline 실행의 Source revision              |
| Git 태그       | 버전 이름이 가리키는 커밋                               | GitHub의 Tags, `backend-vX.Y.Z`                              |
| GitHub Release | 버전, 커밋, 변경 내역, 배포 기록을 함께 보여주는 페이지 | [저장소 Releases](https://github.com/woowacourse-teams/2026-Harudle/releases) |

## 버전은 언제 올려야 하는가?

PR마다 버전을 올리지 않고, 운영에 내보낼 변경을 모았을 때 올립니다. 첫 버전은 `1.0.0`입니다.

**버전을 수정하는 시점은 `develop-backend`에 모인 변경을 하나의 릴리스 후보로 정하고 `dev`에서 QA하기 전입니다.**
릴리스 후보의 `version`과 changelog를 함께 수정해 `dev` 배포에 포함시키고, QA를 통과한 버전을 `main`에 반영합니다.
QA 중 수정이 필요하면 같은 버전을 유지한 채 고쳐서 다시 반영합니다. `dev` 배포만으로 Git 태그나 GitHub Release를
만들지는 않습니다.

| 버전              | 증가 기준                                                 | 하루들 백엔드에서의 예시                                                 |
| ----------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Major** `2.0.0` | 유지하기로 한 기존 API, 데이터와 호환되지 않는 변경       | 기존 API 응답 필드 제거, 기존 데이터를 이전 없이 쓸 수 없는 스키마 변경 |
| **Minor** `1.1.0` | 기존 동작을 유지하면서 기능 추가                          | 새 API, 새 설정과 기능 플래그, 하위 호환 마이그레이션                   |
| **Patch** `1.0.1` | 기존 기능의 오류 수정이나 작은 개선                       | 오류 수정, 검증 보강, 로그와 지표 추가                                  |

여러 종류가 섞이면 가장 높은 등급을 적용합니다. Minor를 올리면 Patch를 `0`으로, Major를 올리면 Minor와 Patch를
`0`으로 초기화합니다. 동작을 유지하는 리팩터링, 의존성, 빌드 변경을 릴리스할 때는 Patch를 적용합니다. 문서만
바뀌거나 프론트만 바뀌어 백엔드 결과물이 그대로라면 백엔드 버전은 유지합니다.

**한 번 릴리스한 버전은 다른 코드에 재사용하지 않습니다. 이미 만든 태그를 지우거나 다른 커밋으로 옮기지도 않습니다.**

## dev 반영 전 버전 검사

`develop-backend → dev` PR에서 [Backend Release Guard](../../.github/workflows/backend-release-guard.yml)가
[check-backend-release.mjs](../../.github/scripts/check-backend-release.mjs)를 실행합니다. 운영(`main`)에 아직 없는
백엔드 변경이 있으면 다음을 확인합니다.

- `backend/build.gradle`의 버전이 `main`의 버전보다 높은지
- `CHANGELOG.md`에 그 버전의 `## X.Y.Z` 항목이 정확히 하나 있고 불릿이 있는지

비교 기준을 `dev`가 아니라 `main`으로 잡으므로, QA 중 수정처럼 이미 올린 버전을 유지하는 PR도 통과합니다.
백엔드 변경으로 보는 파일은 [backend-release-rules.mjs](../../.github/scripts/backend-release-rules.mjs)가 정합니다.
운영 이미지를 만드는 `src/main`, `build.gradle`, `settings.gradle`, `gradle/`, `gradlew`, `Dockerfile`,
`docker-entrypoint.sh`만 대상이며 `.md` 문서는 뺍니다. 이 경로에서 다른 곳으로 옮긴 파일도 원래 경로의 삭제로 봅니다. 테스트, 유지보수 도구(`src/maintenance`), 검색 평가(`src/searchEval`), 부하 시험
(`load-test`), `deploy/` 설정은 버전 대상이 아닙니다. 버전을 유지하는 예외 라벨은 두지 않습니다.

현재는 관찰 기간이라 ruleset의 필수 체크가 아닙니다. 실패해도 병합은 막히지 않으며, 릴리스 1~2회 동안 오탐이 없으면
ruleset `dev-integration`의 필수 체크에 `Backend Release Guard`를 추가합니다.

로컬에서는 저장소 루트에서 다음 명령으로 같은 검사를 실행합니다.

```bash
git fetch origin main develop-backend
node .github/scripts/check-backend-release.mjs origin/develop-backend
node --test .github/scripts/test_backend_release.mjs
```

## 릴리스 담당자가 하는 일

1. 릴리스할 버전을 `backend/build.gradle`의 `version`에 적고, [CHANGELOG.md](../CHANGELOG.md)에 정확히
   `## 1.0.0` 형식의 제목과 변경 내역을 불릿으로 작성합니다. 새 항목은 맨 위에 추가합니다.
2. 기존 브랜치 흐름대로 `develop-backend → dev → main`에 변경을 반영합니다. `main`에 머지됐다는 사실만으로는
   아직 릴리스 기록을 만들지 않습니다.
3. AWS에서 **운영 배포가 성공했고 주요 동작이 정상인지** 확인합니다. 성공한 CodePipeline 또는 CodeDeploy 실행에서
   Source revision의 **전체 커밋 SHA 40자리**와 실행 기록 URL을 가져옵니다. 현재 `main`의 최신 커밋을 추측해서
   입력하지 않습니다.
4. GitHub **Actions → Backend Release → Run workflow**를 열고 실행 브랜치로 `main`을 선택합니다. `commit`에 AWS의
   SHA, `deployment_url`에 성공한 배포 실행 URL을 입력합니다. URL에는 비밀번호나 임시 인증 토큰을 넣지 않습니다.
   `deployment_verified`를 체크한 뒤 실행합니다.
5. 실행이 끝나면 Actions 로그와 Releases에서 `backend-vX.Y.Z`가 입력한 커밋을 가리키고 변경 내역이 맞는지 확인합니다.

GitHub Actions에 수동 실행 버튼이 나타나려면 [워크플로](../../.github/workflows/backend-release.yml)가 기본 브랜치
`main`에 먼저 반영되어 있어야 합니다.

## 릴리스 버튼을 누르면 실행되는 일

`backend-release.yml`이 [prepare-backend-release.mjs](../../.github/scripts/prepare-backend-release.mjs)를 실행합니다.
스크립트는 **입력한 배포 커밋에 들어 있는** `build.gradle`과 `CHANGELOG.md`를 읽습니다.

릴리스를 만들기 전에 다음을 검사합니다.

- SHA가 40자리 형식이고, 해당 커밋이 `main` 이력에 포함되는지
- 배포 기록 URL이 인증 정보가 없는 HTTPS 주소인지
- `build.gradle`에 최상위 `version = 'X.Y.Z'` 줄이 정확히 하나 있고, 이미 릴리스한 다른 백엔드 버전보다 높은지
- 같은 버전 태그가 다른 커밋에 붙어 있지 않은지
- changelog에 해당 버전 제목이 정확히 하나 있고 변경 내역 불릿이 있는지

검사를 통과하면 입력한 커밋에 `backend-vX.Y.Z` Git 태그를 만들고, 버전, 커밋, 배포 URL, 변경 내역을 담은 GitHub
Release를 게시합니다. 이미 같은 커밋에 태그가 있으면 다시 사용하며, Release가 이미 있으면 덮어쓰지 않습니다.

스크립트가 확인하는 것은 **입력 형식과 Git 기록의 일치 여부**입니다. AWS 배포의 실제 성공 여부, AWS의 Source revision과
입력 SHA가 같은지, Major, Minor, Patch 판단이 옳은지는 담당자가 확인합니다. 버튼은 Docker 이미지를 저장하거나 서버를
이전 버전으로 되돌리지 않습니다.

## 릴리스 기록을 읽을 때

- GitHub Release는 **성공한 운영 배포에 대해 남긴 기록**입니다. 이후 롤백이 있었다면 가장 최근 Release가 지금 서버의
  버전과 다를 수 있습니다. 현재 운영 상태는 배포 기록으로 확인합니다.
- Git 태그는 그 버전의 **소스 커밋**을 찾는 기준입니다. `git show backend-v1.0.0:backend/build.gradle`로 해당 시점의
  버전을 볼 수 있습니다. 실제 롤백에는 이전 배포 이미지를 찾고 다시 실행하는 절차가 별도로 필요합니다.
- 이 저장소는 프론트와 백엔드가 Releases 목록을 공유합니다. 두 워크플로 모두 저장소 전체의 `Latest` 표시는 붙이지
  않으므로, `backend-v*`와 `frontend-v*` 이름으로 구분합니다.

태그만 생성된 뒤 워크플로가 실패했다면 같은 입력으로 다시 실행할 수 있습니다. 기존 태그가 다른 커밋에 있거나 더 높은
버전이 이미 릴리스됐다면 새 버전을 정해야 합니다. 게시 후 문제가 발견돼도 태그는 유지하고, 릴리스 기록에 문제와 롤백
사실을 남긴 뒤 수정 버전을 새로 배포합니다.
