# PITCHFLOW

PITCHFLOW는 두 사람이 공동 개발하는 야구 트래킹 데이터 엔지니어링 프로젝트입니다. KBO Play-by-Play를 기본으로 분석하며 MLB Statcast를 보조 데이터로 제공합니다. 출처별 어댑터가 데이터를 검증해 PostgreSQL에 적재하고, FastAPI와 React가 리그를 구분해 조회합니다.

## 현재 상태

- **KBO** · 2023–2026 정규시즌 2,880경기와 실제 투구 882,451건을 적재했습니다. 고정 원본 882,837행에서 투구 없는 타석 386행을 분리했습니다.
- **MLB** · 2025년 4월 1–7일 87경기, 실제 투구 25,358건을 보존했습니다. 원본 DB 행 25,477개에는 자동 볼·스트라이크 119건이 포함됩니다.
- **검증 기록** · [KBO 적재 및 측정 결과](docs/kbo_results.md), [출처·이용 권한](docs/source_audit.md), [MLB 비파괴 마이그레이션](docs/migration_plan.md)

- `etl/` · 날짜별 CSV, 원본 Parquet, 품질 검증, 오류 격리, UPSERT 및 이력
- `backend/` · PostgreSQL Alembic 마이그레이션, FastAPI 조회 경로 40개
- `contracts/` · 두 팀원이 공유하는 OpenAPI 3.1 계약
- `frontend/` · KBO 기본 선택, MLB 전환, 시즌·구단·투수 및 벡터 분석
- `tests/` · 합성 fixture를 사용하는 테스트와 별도 실데이터 정합성 테스트

## 로컬 실행

Python 3.12, Docker Compose 및 Node.js 22 이상을 사용합니다.

```bash
cp .env.example .env
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
make db
make migrate
npm --prefix frontend ci
```

`make api`와 `make frontend`를 별도 터미널에서 실행합니다. API 문서는 `http://localhost:8100/docs`, React 화면은 `http://localhost:3000`입니다. 포트를 변경하려면 `make api API_PORT=8101`과 `API_PROXY_TARGET=http://127.0.0.1:8101 make frontend`처럼 함께 설정합니다. 이미 초기화한 PostgreSQL 볼륨은 생성 당시 사용자와 DB로 연결합니다.

## KBO 고정 데이터 적재

CC BY 4.0으로 게시된 slothman3878의 구조화 Parquet v0를 사용합니다. 게시본의 원천 자료에는 별도 이용약관이 적용될 수 있습니다. 로컬 파일은 Git에서 제외합니다. [데이터 카드](https://huggingface.co/datasets/slothman3878/kbo_playbyplay) · [라이선스](https://creativecommons.org/licenses/by/4.0/)

```bash
revision=e2cd82b064902a4d42de128de6bf9043e62c6d80
kbo_dir="data/kbo/hf-$revision"
mkdir -p "$kbo_dir"
for season in 2023 2024 2025 2026; do
  name="kbo_pbp_$season.parquet"
  curl --fail --location --output "$kbo_dir/$name"     "https://huggingface.co/datasets/slothman3878/kbo_playbyplay/resolve/$revision/v0/$name"
done
python -m etl.run --league KBO --start 2023-01-01 --end 2026-12-31   --parquet "$kbo_dir/kbo_pbp_2023.parquet" --parquet "$kbo_dir/kbo_pbp_2024.parquet"   --parquet "$kbo_dir/kbo_pbp_2025.parquet" --parquet "$kbo_dir/kbo_pbp_2026.parquet"
python -m etl.profile_kbo "$kbo_dir" data/kbo/profile.json
python -m etl.run --league KBO --start 2025-03-22 --end 2025-03-22
```

어댑터는 리비전의 4개 파일명·SHA-256·48개 자료형을 검사합니다. 제공 파일의 경기일만 분할 적재합니다. 별도 KBO CSV는 `--league KBO --csv ... --kbo-manifest ...`를 사용해 공급자, 권한 근거, 순번 정의, 원본 컬럼 매핑과 단위를 등록합니다. 픽셀·정규화·불명 좌표는 원본에만 보존합니다. [어댑터 계약](etl/adapters/kbo_csv.py)

## MLB Statcast 적재

Baseball Savant Statcast Search에서 시즌 `2025`, 시즌 유형 `Regular Season`을 선택하고 날짜를 지정합니다. 검색 결과의 **Download Individual Pitch Data**를 사용합니다. 최초 검증에 사용한 분할 범위는 4월 1일, 4월 2–4일, 4월 5–7일입니다. 25,000행 내보내기 제한에 도달한 파일은 더 작은 기간으로 나눕니다. [Baseball Savant Statcast Search](https://baseballsavant.mlb.com/statcast_search)

```bash
python -m etl.run --start 2025-04-01 --end 2025-04-07 \
  --csv data/inbox/statcast-2025-04-01.csv \
  --csv data/inbox/statcast-2025-04-02_04.csv \
  --csv data/inbox/statcast-2025-04-05_07.csv

python -m etl.run --start 2025-04-01 --end 2025-04-07
```

두 번째 명령은 날짜별 최근 성공 원본을 재처리합니다. CSV를 지정해 수정본을 적재하면 기존 복합키는 유지되고 변경된 값이 갱신됩니다. 날짜가 불명확한 여러 날 CSV는 중단되며, 단일 날짜 CSV는 잘못된 날짜 행을 격리합니다. 헤더가 있는 0행 파일은 단일 날짜로 실행할 때 `empty`로 기록합니다.

공식 내보내기를 수집 경계로 사용하고 파일 적재부터 자동화합니다. MLB 이용약관의 자동 스크립트 수집 제한을 확인해 라이브 pybaseball 수집과 네트워크 재시도는 이번 단계에서 실행하지 않았습니다. 원본 파일과 로컬 로그는 `data/`에 보관하며 Git에서 제외합니다. [MLB Terms of Use](https://www.mlb.com/official-information/terms-of-use)

## 분석과 품질 검증

Pitch Lab(`#/pitch-lab`), Scouting Report(`#/scouting`), Data Quality(`#/quality`)는 로컬에서 DB를, 공개 사이트에서 생성된 정적 파일을 읽습니다.

```bash
alembic upgrade head
python -m etl.quality --league KBO   # 품질 규칙 18개 실행과 결과 저장
python -m etl.export_analysis        # frontend/public/data 재생성
```

## 테스트

```bash
make contract
python -m pytest -q
RUN_DB_TESTS=1 python -m pytest -q
RUN_DB_TESTS=1 STATCAST_REAL_DIR=data/inbox   KBO_REAL_DIR=data/kbo/hf-e2cd82b064902a4d42de128de6bf9043e62c6d80 python -m pytest -q
npm --prefix frontend test
npm --prefix frontend run build
PITCHFLOW_PUBLIC_URL=http://127.0.0.1:3001/pitchflow/ npm --prefix frontend run test:analysis
```

로컬 API와 React가 실행 중이고 실제 CSV가 적재된 환경에서는 브라우저 대조도 실행할 수 있습니다.

```bash
cd frontend
npx playwright install chromium
npm run test:smoke
```

설치된 Chromium을 쓸 때는 `CHROMIUM_PATH`를 지정합니다. 스모크 테스트에서 빈 상태와 API 오류는 합성 응답으로만 확인합니다.

DB 테스트는 임시 PostgreSQL 스키마를 생성해 합성 fixture를 격리합니다. `STATCAST_REAL_DIR`을 지정하면 별도로 실제 CSV의 복합키, 측정값, SQL/API 집계를 대조합니다.

## 문서

- [프로젝트 명세](PROJECT_SPEC.md) · [팀 협업](docs/collaboration.md) · [API 계약 사용법](docs/api_contract.md)
- [실행 및 테스트 기록](docs/development_log.md) · [측정 기록](docs/benchmark.md)
- [투구 터널링](docs/pitch_tunneling.md) · [전력분석 보고서](docs/scouting_report.md) · [데이터 품질](docs/data_quality.md) · [ETL 단계](docs/etl_pipeline.md) · [배포](docs/deployment.md) · [작업 현황](TASKS.md)
- [아키텍처](docs/architecture.md) · [데이터 사전](docs/data_dictionary.md) · [ERD](docs/erd.md)


## 화면과 정적 배포

Overview, Player Lab, Pitch Tracking, Matchup, Game Analysis, Data Engineering을 실제 DB에 연결합니다. KBO는 최신 적재 시즌이 기본이며 MLB도 헤더에서 선택할 수 있습니다. 공유 가능한 주소는 `#/tracking?league=KBO&season=2026&pitch=<pitch_id>` 형식입니다.

- [UI 명세](PITCHFLOW_UI_SPEC.md) · [구현 및 좌표 검증](docs/ui_delivery.md)
- [GitHub Pages와 별도 HTTPS API 배포](docs/pages_deployment.md)
- 보조 테이블 `pitch_context`에 원본의 카운트와 점수를 연결하려면 `alembic upgrade head` 후 기존 로컬 원본을 아래와 같이 사용합니다.

```bash
python -m etl.ui_context --league KBO --start 2023-01-01 --end 2026-12-31 "$kbo_dir"/kbo_pbp_*.parquet
python -m etl.ui_context --league MLB --start 2025-04-01 --end 2025-04-07   data/inbox/statcast-2025-04-01.csv data/inbox/statcast-2025-04-02_04.csv data/inbox/statcast-2025-04-05_07.csv
```

기존 투구·트래킹 테이블은 조회만 합니다. 보조 필드가 없으면 화면에 N/A로 표시합니다.

[공개 데모](https://yeninni.github.io/pitchflow/)는 미국 대학 야구의 TrackMan 실측 21경기 3,344구를 사용합니다. 익명 투수와 타자를 검색하고, 구종·구속·좌표를 분석하고, 3,339개의 재구성 궤적을 파일 없이 재생할 수 있습니다. 이 자료는 CC BY 4.0입니다. [공개 데이터 및 재현 절차](docs/pages_deployment.md#공개-포트폴리오-데이터)

KBO 탭은 시즌 집계를, MLB 탭은 Retrosheet의 2024 월드시리즈 선수·맞대결·경기 기록을 제공합니다. 카메라 실험의 실제 투구 2D와 가상 3D 시뮬레이션도 열 수 있습니다. 승인된 JSON 재생은 **고급 옵션**에서 브라우저 안에서 동작합니다. 기존 전체 API 모드는 KBO·MLB PostgreSQL과 연결되며, 지원되는 투구를 최대 5구까지 비교할 수 있습니다. [모드별 연결 및 공개 조건](docs/pages_deployment.md#공개-리플레이-연결)

[KBO 전체 서비스 실행과 승인 집계 스냅샷](docs/local-kbo.md)

[Windows 설치 및 EC2·Pages 운영 인계](docs/windows-ec2-release.md)
