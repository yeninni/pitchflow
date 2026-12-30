# ETL 단계 기록

`etl/run.py`는 날짜 하나를 처리할 때 `raw_storage`, `extract`, `transform`, `validation`, `postgresql`의 시작과 종료, 입력과 출력 건수를 `etl_stage_runs`에 남깁니다. 적재가 실패해 되돌려져도 단계 기록은 남습니다. 어댑터가 변환과 행 규칙을 함께 실행하므로 규칙 검사 시간은 `transform`에 들어가고, `validation`은 격리와 중복 행을 가려내는 단계입니다.

`0006` 이전 실행에는 단계 기록이 없습니다. 화면은 이 경우와 원천, 내보내기, 대시보드처럼 실행 기록이 없는 단계를 "기록 없음"으로 표시합니다.

`etl/export_analysis.py`는 `frontend/public/data`를 새로 만듭니다. `manifest.json`, `players/index.json`, `reports/`, `tunneling/`, `quality/`로 나뉘며 화면은 선택한 투수의 파일만 읽습니다.
