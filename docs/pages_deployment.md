# GitHub Pages 배포

GitHub Pages는 Vite 정적 프론트만 서비스한다. 소스 파일, Parquet, CSV, PostgreSQL 연결 정보는 배포 아티팩트에 포함하지 않는다. 프론트는 해시 경로를 사용하므로 다음 URL을 직접 열거나 새로고침할 수 있다.

```text
https://<owner>.github.io/<repo>/#/tracking?league=KBO&season=2026
```

해시가 없는 경로(`/pitchflow/players` 등)로 직접 들어오면 GitHub Pages가 배포 루트의 `404.html`을 대신 응답하고, 그 안의 스크립트가 같은 경로와 쿼리를 해시 URL(`/pitchflow/#/players`)로 옮긴다. `frontend/public/404.html`이 빌드 산출물 루트에 포함된다.

## 연결 순서

1. 데이터 공개 범위와 원천 권한을 확인한다. 읽기 전용 FastAPI를 승인된 HTTPS 호스트에 배치하고 PostgreSQL은 해당 서버에서만 접근하도록 구성한다.
2. 백엔드 프로세스에 `CORS_ORIGINS='["https://<owner>.github.io"]'`, `PUBLIC_UI_ONLY=true`를 지정한다. CORS는 경로를 제외한 정확한 origin을 사용한다. `PUBLIC_UI_ONLY`에서 격리 상세 요청은 404로 처리된다. 공개 API 앞단의 요청 제한과 인증은 호스팅 프록시에서 구성한다.
3. 저장소의 **Settings → Pages → Source**를 GitHub Actions로 설정한다. 저장소 변수 `VITE_API_BASE`에 `https://<api-host>/api/v1`을 지정한다. 브라우저에서 읽는 공개 주소이므로 자격 증명을 넣지 않는다.
4. **Actions → Publish frontend to GitHub Pages**를 수동 실행한다. 워크플로가 Pages 하위 경로를 받아 번들을 생성한다.

라이브 API 방식을 채택했다. 로컬 개발에서는 Vite의 동일 출처 프록시를 사용한다. API 주소 설정과 React 라우팅을 분리했으므로 승인된 스냅샷을 추가할 때 API 클라이언트 계층에서 교체할 수 있다.

## 로컬에서 빌드 형식 확인

```bash
PAGES_BASE=/pitchflow/ VITE_API_BASE=http://127.0.0.1:8101/api/v1 npm --prefix frontend run build
PAGES_BASE=/pitchflow/ npm --prefix frontend run preview -- --host 127.0.0.1 --port 3001
```

위 예시에서는 백엔드 CORS에 `http://127.0.0.1:3001`을 정확히 허용한다. 실제 Pages 워크플로는 HTTPS API 주소를 요구한다.

## 공개 스냅샷 배포 기록

2026-12-09 UTC, 정적 집계판을 `gh-pages`의 루트에서 배포했다. 빌드 커밋은 `f8a8cb474fa2b2e9d668a6400bd8587043738622`이며 GitHub Pages 배포 작업이 성공했다. `main`과 기존 작업 브랜치는 그대로 유지했다. [공개 사이트](https://yeninni.github.io/pitchflow/) · [배포 작업](https://github.com/yeninni/pitchflow/actions/runs/48273078879)

이 배포에서는 리그·시즌별 투구 집계와 ETL 상태별 집계만 사용한다. 상세 선수·경기·투구 및 3D는 승인된 데이터와 별도 API를 연결하는 기존 모드에서 제공한다. 공개 HTML, CSS/JS와 `summary.json`은 실제 사이트에서 개발 아티팩트와 바이트 단위로 대조했다.

```bash
build_dir="$(mktemp -d)"
PAGES_BASE=/pitchflow/ VITE_DATA_MODE=snapshot npm --prefix frontend run build -- --outDir "$build_dir"
python -m etl.export_public_summary "$build_dir/summary.json"
touch "$build_dir/.nojekyll"
```

공개 집계는 실제 PostgreSQL의 읽기 전용 트랜잭션으로 생성한다. 파일의 기준 시각과 다운로드 출처는 화면에 표시된다.

공개 주소의 Chromium 검증에서 시즌별 차트 렌더링과 KBO에서 MLB로의 전환을 확인했다.

## 정적 상세 데모와 소스 버전 확인

현재 공개 사이트는 `gh-pages` 브랜치 루트의 정적 파일을 배포합니다. 전체 API 모드는 위의 승인된 서버에 연결합니다. 정적 모드는 API 요청을 보내지 않으며 다음 공개 자료를 사용합니다.

- **Overview / Data Engineering** · PostgreSQL에서 읽기 전용으로 추출한 KBO와 MLB의 시즌·처리 집계.
- **Player Lab / Matchup / Game Analysis** · Retrosheet의 2024 월드시리즈 5경기, 투구 결과 코드 1,256건. 선수·타자·경기를 선택할 수 있으며 경기별 건수는 261 / 227 / 258 / 251 / 259건입니다. 구종·구속·공간 좌표는 제공되지 않습니다. [원천 이용 조건](https://www.retrosheet.org/notice.txt)
- **Pitch Tracking / 실제 데이터** · 연구진 자체 촬영 3개 표본의 연속 55프레임에서 실제 공 중심의 2D 영상 좌표를 재생합니다. 경기 기록이나 선수와 식별자를 공유하지 않고, 화면의 재생 속도에서 물리적 구속을 계산할 수 없습니다. [카메라 자료](https://doi.org/10.5281/zenodo.24597201)
- **실측 트래킹 기반 3D** · API 모드와 정적 모드의 실제 데이터 탭은 같은 WebGL2 렌더러를 사용합니다. 정적 모드에서는 열람 권한이 있는 API 응답 파일을 로컬에서 선택합니다. `GET /api/v1/pitches/{id}/trajectory?league=KBO` 응답 한 건 또는 최대 다섯 건의 배열을 받습니다. 재생, 1개 포인터 회전, 2개 포인터 확대·축소, 카메라 프리셋과 WebGL2 미지원 시 2D 측면 자동 전환을 제공합니다. [트래킹 자료 범위](source_audit.md)

### 파일 없이 실행되는 3D 시뮬레이션

Overview의 **3D 투구 데모 열기** 또는 Pitch Tracking 메뉴에서 바로 열립니다. **3D 시뮬레이션**과 **실제 데이터**는 서로 다른 탭에 있습니다. 홈 화면과 Player Lab은 저장소의 기본 실루엣을 사용하며 Vite가 Pages 하위 경로에 맞는 이미지 주소를 생성합니다.

- 야구장, 마운드, 투수판, 홈플레이트, 참고 스트라이크존과 야구공을 Three.js에서 그립니다. 기본 실루엣은 직접 만든 PNG이며 3D 장면은 외부 모델이나 텍스처를 내려받지 않습니다.
- 포심·슬라이더·커브·체인지업을 같은 가상 릴리스 위치에서 홈플레이트 앞면으로 이동시킵니다. 구종별 시간, 끝점과 등가속도는 시연을 위한 입력값입니다. 실제 구종 분포나 선수별 트래킹으로 해석할 수 없습니다. 공은 화면에서 식별하기 쉽도록 크게 표시합니다.
- 자유·포수·투수·측면 시점, 드래그, 핀치 확대·축소와 속도 조절을 지원합니다. WebGL 초기화 또는 컨텍스트 오류 시 2D 측면·포수 보기에서 재생할 수 있습니다.
- 브라우저 스모크 테스트는 녹색 내야와 공 이동의 실제 캔버스 픽셀, 자산의 URL 및 이미지 디코딩, 구종 변경, 카메라 동작, WebGL 초기화 오류와 컨텍스트 손실을 확인합니다.

### 정적 빌드 재현

아래의 `summary.json`은 전체 DB가 준비된 작업 공간에서 생성합니다. GitHub Pages 아티팩트는 커밋된 소스에서 빌드하며 `build-info.json`에 소스 커밋과 트리 해시를 남깁니다.

```bash
summary="$(mktemp)"
python -m etl.export_public_summary "$summary"
npm --prefix frontend ci
build_dir="$(mktemp -d)"
frontend/scripts/build-pages.sh "$build_dir" "$summary"
```

출처가 고정된 공개 JSON을 재생성하려면 원본을 로컬에 내려받고 다음 명령을 실행합니다. 두 내보내기 명령은 원본 SHA-256을 검증합니다.

```bash
curl -fL https://www.retrosheet.org/events/2024post.zip -o /tmp/2024post.zip
curl -fL 'https://zenodo.org/records/24597201/files/baseball_pitch_ball_detection_dataset.zip?download=1' -o /tmp/pitchflow-camera.zip
python -m etl.export_retrosheet_demo /tmp/2024post.zip frontend/public/retrosheet-2024-ws.json
python -m etl.export_camera_demo /tmp/pitchflow-camera.zip frontend/public/research-camera-flight.json
```

공개 테스트는 정적 파일을 서비스하는 URL에서 Node.js와 Playwright로 실행합니다. 테스트할 실데이터 궤적 파일 경로는 선택적으로 지정합니다. 해당 파일은 Git 및 Pages에 포함하지 않습니다.

```bash
PITCHFLOW_PUBLIC_URL=https://yeninni.github.io/pitchflow/ node frontend/tests/public-demo.smoke.mjs
PITCHFLOW_PUBLIC_URL=https://yeninni.github.io/pitchflow/ PITCHFLOW_TRAJECTORY_JSON=/tmp/authorized-trajectory.json node frontend/tests/public-demo.smoke.mjs
```

### 2026-12-10 UTC 실행 기록

| 단계 | 실제 확인 결과 |
|---|---|
| 공개 자료 추출 | 원본 SHA-256 검증 후 월드시리즈 5경기 1,256구 및 카메라 표본 3개 55프레임을 생성했습니다. |
| PostgreSQL / API 회귀 | 실제 KBO Parquet와 MLB CSV 및 기존 PostgreSQL을 사용했습니다. `RUN_DB_TESTS=1 STATCAST_REAL_DIR=data/inbox KBO_REAL_DIR=data/kbo/hf-e2cd82b064902a4d42de128de6bf9043e62c6d80 python -m pytest -q` 결과 53개 통과, Starlette 의존성 폐기 예정 경고 1개. |
| 전체 API 화면 | `npm --prefix frontend run test:smoke`로 실제 KBO·MLB 값 대조, 6페이지 이동, 실제 KBO 투구 두 건의 3D·2D와 재생, 브라우저 기록 및 빈 화면·오류 화면을 확인했습니다. |
| 정적 화면과 모바일 | Chromium 156.0.8078.79 및 WebKit 26.5에서 375×667, 390×844, 430×932, 820×1180을 확인했습니다. 각 해상도에서 선수·맞대결·경기 필터, 2D 영상 재생, 실제 KBO 궤적 파일의 3D·2D 재생과 오버플로 여부를 확인했습니다. 두 엔진에서 WebGL 미지원 시 2D 자동 전환을 확인했습니다. |
| 제스처 | Chromium의 터치 드래그 및 핀치 확대·축소, WebKit의 드래그 및 터치 포인터 이벤트 핸들러를 검증했습니다. 테스트는 Linux 브라우저 엔진의 터치·해상도 에뮬레이션입니다. |

### 기본 3D 시뮬레이션 릴리스 검증

- 개선 전 실제 Pages 모바일 화면에서 3D 캔버스와 프로필 이미지가 기본으로 생성되지 않았으며, 실데이터 JSON 선택 입력이 표시되는 것을 확인했습니다.
- 정적 빌드의 Chromium 156과 WebKit 26.5에서 375×667, 390×844, 430×932, 820×1180으로 테스트했습니다. 파일 없이 내야와 공의 실제 3D 픽셀, 이미지 로딩, 구종 비교, 재생과 시점 전환을 확인했습니다. 컨텍스트 손실과 초기화 실패 시 2D에서 계속 재생할 수 있었습니다.
- 기존 KBO·MLB 전체 API 화면의 스모크 테스트와 실데이터 PostgreSQL 회귀 테스트 53개가 통과했습니다. 데이터베이스 마이그레이션과 원본 적재는 실행하지 않았습니다.

## 공개 리플레이 연결

공개 사이트의 Pitch Tracking은 `public-replay.json`을 같은 배포 경로에서 읽습니다. 현재 기본 설정은 `college`이며 별도 대학 야구 공개 자료를 사용합니다. KBO·MLB 공개 모드에서도 기존 3D 시뮬레이션과 공개 연구용 2D 영상 궤적을 열 수 있습니다. **실제 데이터** 탭의 **고급 옵션 · 승인된 JSON 열기**는 기존 로컬 파일 재생 기능입니다.

승인 설정이 포함된 배포에서는 실제 데이터 탭이 기본으로 열리고, 시즌·구단·투수·경기·구종의 조회와 투구 자동 재생에 API 모드와 같은 화면을 사용합니다. 연결 오류는 사용자에게 표시됩니다. 가상 궤적의 표시는 기존 시뮬레이션 탭에서 유지됩니다.

### 승인된 HTTPS API

[전용 배포 설정](../deploy/compose.replay.yml)은 HTTPS Caddy와 읽기 전용 FastAPI를 구성합니다. 현재 Pages 브랜치의 빌드 스크립트를 그대로 사용하며, 이 API는 Pitch Tracking에 필요한 일곱 조회 경로만 제공합니다.

1. 공개 허가된 행으로만 구성한 전용 PostgreSQL 스키마와 읽기 전용 계정을 준비합니다. `games`, `players`, `pitches`, `tracking_data`, `pitch_context`는 기존 API가 사용하는 컬럼과 호환되는 테이블 또는 뷰여야 합니다. API 프로세스의 DB 검색 경로는 해당 스키마로 제한됩니다. PostgreSQL은 공개 포트를 열 필요가 없습니다.
2. 전용 환경 파일에 `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REPLAY_PUBLIC_SCHEMA`, `REPLAY_PUBLIC_APPROVAL`을 설정합니다. 승인 근거와 외부에 표시할 참조 이름은 공개 가능한 값만 사용합니다. `CORS_ORIGINS='["https://yeninni.github.io"]'`처럼 Pages의 정확한 origin을 지정합니다. DB 연결에 필요한 TLS 설정은 그 DB 운영 환경에 맞춥니다.
3. API 호스트 DNS와 80/443 연결이 준비된 서버에서 다음을 실행하고, Pages origin으로부터 `GET /api/v1/ui/catalog?league=KBO`가 응답하는지 확인합니다.

```bash
PITCHFLOW_REPLAY_ENV=/absolute/path/replay.env REPLAY_HOST=replay.example.org \
  docker compose -f deploy/compose.replay.yml up -d --build
```

4. 사용할 공개 연결 설정 파일은 다음 형식입니다. 승인 문서 참조와 호스트는 실제 운영 값으로 지정합니다.

```json
{"version":1,"mode":"api","approval":"공개 승인 문서 참조","baseUrl":"https://replay.example.org/api/v1"}
```

### 승인된 정적 스냅샷

`{"version":1,"mode":"snapshot","approval":"공개 승인 문서 참조","entries":[...]}` 형식으로 승인된 `GET /api/v1/pitches/{id}/trajectory` 응답을 최대 200건 제공합니다. 경기·투수 구분에는 해당 응답의 `game_id`, `pitcher_id`, 홈·원정 및 수비 구단 코드가 쓰입니다. 브라우저는 실제 제공된 표본 안에서만 조회·비교합니다. 빌드 도구는 파일 크기, 항목 형식, ID 중복과 유한한 운동 좌표를 검사하고 리플레이에 쓰이는 필드만 포함합니다. 원천 승인 범위는 배포 운영자가 확인합니다.

API 설정 또는 스냅샷 설정을 빌드에서 활성화할 때는 다음과 같이 승인된 설정 파일을 별도로 전달합니다.

```bash
PITCHFLOW_PUBLIC_REPLAY_CONFIG=/absolute/path/approved-replay.json \
  frontend/scripts/build-pages.sh "$build_dir" "$summary"
```

**현재 운영 상태**에서 선수별 KBO 운동 벡터의 공개 재배포 권한은 확인되지 않았으며, 승인된 외부 API 호스트·DNS·DB 접속 설정은 제공되지 않았습니다. 로컬의 기존 PostgreSQL을 바탕으로 HTTPS 연동을 검증하고, 기본 공개 설정에는 기존에 승인된 자료만 사용합니다. [원천 이용 범위](source_audit.md)

## 공개 포트폴리오 데이터

기본 공개 경로는 KBO 시즌 집계입니다. 대학 야구 데모 탭은 별도 TrackMan 표본을 제공합니다. Overview, Player Lab, Pitch Tracking, Matchup, Game Analysis, Data Engineering의 공개 데이터 흐름은 같은 21경기 3,344구를 사용합니다. 3,339구가 3D입니다. 선수 검색은 익명 ID를 사용하며 MLB의 2024 월드시리즈 탭에서는 Retrosheet에 기록된 실명으로 검색할 수 있습니다. KBO의 공개 페이지는 기존 시즌 집계 범위를 유지합니다. [원천 및 공개 허가](source_audit.md#미국-대학-야구-trackman-v3-공개-실측-2026-12-11-utc)

스냅샷을 다시 생성할 때 공식 ZIP을 개발 환경에 저장하고 다음 명령을 실행합니다. 추출기는 CSV의 고정 체크섬과 경기/투구 복합키, 운동 벡터의 플레이트 교차점을 검사합니다. 공개 사용자는 데이터를 자동으로 받습니다.

```bash
curl --fail --location 'https://data.mendeley.com/public-api/zip/xfnz6mkdzm/download/3' -o /tmp/pitchflow-college-v3.zip
python -m etl.export_college_demo /tmp/pitchflow-college-v3.zip frontend/public/college-scrimmages.json
```

배포는 커밋된 정규화 산출물을 사용하므로 운영 페이지가 원천 다운로드 서버에 의존하지 않습니다. `portfolio-evidence.json`은 로컬 `127.0.0.1:8100` FastAPI, 기존 PostgreSQL 및 최종 pytest JUnit 결과로 갱신합니다. SQL은 읽기 전용입니다. HTTP p95는 예열 후 경로별 7회 관측이고 공개 네트워크 성능과 별개입니다.

```bash
python -m etl.export_portfolio_evidence path/to/pytest-junit.xml frontend/public/portfolio-evidence.json
```

전체 KBO/MLB API 모드에는 사용 권한을 갖춘 데이터와 실행 환경이 필요합니다. 공개 KBO/MLB 상세 모드에 추가로 필요한 항목은 재게시 범위에 대한 권리자의 승인, 승인된 행만 연결한 PostgreSQL 스키마와 읽기 권한, Pages origin을 허용하는 HTTPS 호스트와 DNS입니다. 기존 승인 API 구성을 쓰려면 이 문서의 공개 리플레이 연결 절차를 따릅니다.

배포 후 `frontend/tests/portfolio.smoke.mjs`를 실제 Pages 주소에서 실행하면 여섯 페이지와 3D/2D 전환, MLB 실명 검색을 검증하고 화면별 PNG를 저장합니다.

```bash
PITCHFLOW_PUBLIC_URL=https://yeninni.github.io/pitchflow/ PITCHFLOW_VISUAL_DIR=/tmp/pitchflow-screenshots \
  node frontend/tests/portfolio.smoke.mjs
```
