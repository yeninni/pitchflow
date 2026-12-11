# PITCHFLOW KBO 전체 서비스

## 기존 PostgreSQL 볼륨으로 실행

저장소 루트에서 실행합니다. 프론트엔드 빌드는 호스트 Node.js에서 수행합니다. Compose는 기존 PostgreSQL, FastAPI 및 정적 화면과 API를 같은 주소에서 제공하는 Nginx를 실행합니다.

```bash
npm --prefix frontend ci
npm --prefix frontend run build
chmod -R a+rX frontend/dist
docker compose up -d --build
curl --fail --retry 6 --retry-all-errors http://127.0.0.1:3000/api/v1/health
```

브라우저에서 `http://127.0.0.1:3000/`을 엽니다. 포트를 바꾸려면 `PITCHFLOW_PORT=3005 docker compose up -d`를 사용합니다. PostgreSQL과 화면이 호스트 루프백에 바인딩되고 FastAPI는 Compose 내부 네트워크에서 접근합니다. DB의 사용자·비밀번호·DB명은 기존 볼륨을 만든 설정과 일치해야 합니다. 최초 구축은 README의 마이그레이션 및 승인된 입력 적재 절차를 따릅니다.

Overview의 **두산 선수**에서 **곽빈**을 검색한 뒤 구종별 구속과 히트맵을 확인합니다. **이 투수의 3D 리플레이**를 열면 DB에서 운동 파라미터를 조회하고 사용 가능한 투구를 재생합니다. **두산 경기**는 해당 시즌 두산의 최근 경기부터 표시하며 날짜를 지정할 수 있습니다.

## 공개 집계 활성화

KBO 선수명과 범위를 명시한 파생 집계의 공개 허가가 확보되면 아래 형태의 승인 범위 파일을 저장소 밖에 준비합니다. `reference`에는 공개할 수 있는 승인 참조를 넣습니다.

```json
{"kind":"kbo-player-aggregates","reference":"권리자가 승인한 공개 참조","scopes":{"2025":["OB"]}}
```

```bash
python -m etl.export_kbo_player_aggregates /path/to/approval.json /path/to/new-kbo-aggregates
PITCHFLOW_KBO_AGGREGATES=/path/to/new-kbo-aggregates \
  frontend/scripts/build-pages.sh /path/to/pages-build /path/to/existing-summary.json
```

추출은 읽기 전용이며 `index.json → 시즌/index.json → 시즌/구단/index.json → 선수.json` 순서로 로드합니다. 필드는 투수, 구종별 건수, 실측 구속 표본 수와 평균·최고 구속입니다. 개별 경기·투구, 위치 및 벡터는 이 산출물의 일부가 아닙니다. Pages 빌드는 허용된 필드와 경로를 검사합니다. 환경변수를 지정하지 않으면 기존 공개 집계 범위가 유지됩니다. 원본 또는 궤적 재배포는 이 승인과 별개로 [공개 리플레이 연동](pages_deployment.md#공개-리플레이-연결)을 사용합니다.

## 아키텍처와 검증

- [데이터 파이프라인 아키텍처](architecture.md) 및 [PostgreSQL ERD](erd.md)
- [데이터 품질과 원본 대사](kbo_results.md) 및 [API 계약](api_contract.md)
- 검증 명령은 `RUN_DB_TESTS=1 KBO_REAL_DIR=<KBO 경로> STATCAST_REAL_DIR=<MLB 경로> python -m pytest -q`입니다.
- 실제 DB에서 2025 두산 투수 28명과 투구 22,028구로 집계 파일을 내부 검증했습니다. 투수·구종별 PostgreSQL 집계 `EXPLAIN (ANALYZE, BUFFERS)` 1회는 실행 87.783ms, 계획 2.079ms 및 129개 그룹이었습니다.
- Compose 실행 후 `CHROMIUM_PATH=/usr/bin/chromium PITCHFLOW_UI_ARTIFACTS=data/ui-verification/local-kbo node frontend/tests/doosan.smoke.mjs`로 선수 검색, 경기 분석과 3D 자동 재생을 확인합니다.
