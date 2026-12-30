# KBO 데이터 출처 감사

조사일 2026-12-09 UTC. 공개 사이트의 일정·기록, 이용약관, 저장소 README·파일 목록·스키마 설명과 데이터 카드를 확인했다. 처음에는 KBO 및 중계 사이트의 직접 입수를 보류했다. 이후 사용자가 지정한 CC BY 4.0 구조화 데이터셋의 게시본만 별도로 확인해 내려받았다.

| 출처 | 확인한 범위와 필드 | 자동 수집 · 저장/가공 · 재배포 |
|---|---|---|
| KBO 공식 | 공개 일정 및 선수 타격 기록 화면을 확인했다. 경기 일정과 시즌 집계에 접근할 수 있었다. 이 조사에서 공개 투구 단위 다운로드, 구종·구속·좌표 피드, 공식 API 이용권은 확인하지 못했다. [경기 일정](https://www.koreabaseball.com/Schedule/Schedule.aspx) · [선수 기록](https://www.koreabaseball.com/Record/Player/HitterBasic/Basic1.aspx) | 제16조의 자동화 수집 조항에서 사전 서면 동의 또는 공식 API 없이 대량·반복 수집을 금지한다. 수집 데이터의 재판매·재배포·타 플랫폼 연동·2차 가공도 제한한다. PITCHFLOW 적재·가공에 적용되는 별도 허가는 미확인이다. [KBO 이용약관](https://www.koreabaseball.com/Etc/Policy.aspx) |
| 네이버 스포츠 | 공개 KBO 페이지와 서비스 이용약관에 접근했다. 현재 투구별 공식 다운로드, API 사용 허가 및 직접 공급되는 필드 사양은 확인하지 못했다. [네이버 스포츠](https://m.sports.naver.com/kbaseball/index) | 약관에 사전 허락 없는 자동화 수단으로 사람이 이용하도록 제공된 서비스를 부적절하게 사용하는 행위에 대한 제한이 있다. 스포츠 데이터의 자동 수집·영구 저장·재배포 허가를 확인하지 못했다. [네이버 이용약관](https://policy.naver.com/policy/service.html) |
| KBO_VISION | README는 네이버 기반으로 2024–2025 및 일부 2026년 투구 단위, 구종, 구속, 위치를 설명한다. 25분할 존은 파생 범주다. 파일 목록에서 과거 CSV/JSON 이름을 확인했으며 실제 파일은 받지 않았다. [프로젝트 문서](https://github.com/dabinj/KBO_VISION) | 루트 라이선스 파일과 원출처 데이터 이용 허가를 확인하지 못했다. |
| kbo_pbp_naver_sports / Hugging Face | README와 데이터 카드는 2023–2026년 정규시즌 투구별 공개본, 구종, km/h 구속, ft 좌표를 설명한다. 카드상 `plate_z`는 궤적으로 계산한 값이다. 2023년과 2024년 이후의 기준면이 다르다. [수집 사례](https://github.com/slothman3878/kbo_pbp_naver_sports) · [데이터 카드](https://huggingface.co/datasets/slothman3878/kbo_playbyplay) | 카드의 CC BY 4.0 표기와 원자료에 별도 권리·약관이 적용될 수 있다는 고지를 함께 확인했다. 원출처의 저장·가공·재배포 허가는 미확인이다. |
| kbo-pitch-data | README는 2026년 롯데 정규시즌 참가 경기와 31열 월별 CSV를 설명한다. 문서에 원본 구종 기반 코드, 중계 구속 `speed_kmh`, 화면 정규화 좌표가 있다. CSV 및 Drive 폴더 내용은 받지 않았다. [프로젝트 문서](https://github.com/ekim56korea/kbo-pitch-data) · [필드·단위](https://github.com/ekim56korea/kbo-pitch-data/blob/main/docs/STATCAST_COMPARISON.md) | 외부 폴더 게시와 원출처의 수집·저장·가공·재배포 허가는 별개다. 루트 라이선스 및 원출처 허가를 확인하지 못했다. |

## 다운로드한 공개 게시본

- **저작자:** slothman3878. **제목:** KBO Play-by-Play, 2023–2026 (v0). **라이선스 표기:** CC BY 4.0. 카드에 따르면 네이버 스포츠 문자중계에서 파생한 구조화 이벤트이며, 일부 경기는 Daum 스포츠 문자중계로 복구됐다. 원문 중계 텍스트는 게시본에 포함되지 않았다고 명시한다. [데이터 카드](https://huggingface.co/datasets/slothman3878/kbo_playbyplay) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 공개된 파생 게시본 4개를 리비전 `e2cd82b064902a4d42de128de6bf9043e62c6d80`으로 고정했다. 자료형 명세와 체크섬도 보관했다. 검증 소스 저장소는 `95dced9c843eebe76d09da1712426b96eaef936a`을 확인했으며 수집 코드는 실행하지 않았다. [고정 데이터셋](https://huggingface.co/datasets/slothman3878/kbo_playbyplay/tree/e2cd82b064902a4d42de128de6bf9043e62c6d80/v0) · [검증 코드 리비전](https://github.com/slothman3878/kbo_pbp_naver_sports/tree/95dced9c843eebe76d09da1712426b96eaef936a)
- 게시본의 CC BY 표기를 근거로 Cloud 로컬 개발 DB에서 다운로드·프로파일링·변환·집계를 수행했다. 데이터 카드는 원천 자료에 별도 권리와 이용약관이 적용될 수 있다고 명시한다. 중계 사이트 직접 자동 수집, 원천 자료 저장, 외부 데이터 서비스 배포, 원본·파생 데이터 재게시의 독립적인 권한은 이 조사에서 확인하지 못했다. 데이터 파일은 저장소에서 제외했다.
- 관측 결과는 2,880경기, 882,837행, 48컬럼이다. 투구 없는 386행은 원본에 보관했으며 882,451구를 적재했다. 원본 구종, km/h 구속, ft 좌표·추적 위치, ft/s 및 ft/s² 벡터를 실제 Parquet에서 확인했다. `plate_z`는 궤적으로 계산된 값이다. 필드별 자료형과 결측률, 시즌별 통계는 [프로파일](kbo_profile.json)에서 확인할 수 있다.

## 정적 공개 데모용 재배포 검토, 2026-12-10 UTC

| 공개 자료 | 권리 근거 | 검증 범위 |
|---|---|---|
| Retrosheet 2024 포스트시즌 이벤트 파일 | Retrosheet는 제품 개발과 데이터 이전을 포함한 이용을 허용합니다. 명시된 영문 저작권 문구를 모든 관련 화면과 JSON에 표시합니다. [원천 이용 조건](https://www.retrosheet.org/notice.txt) | `2024post.zip` SHA-256 `346a0bc2a02fd64b843b6b0355bd6f88b701d0d24d7b21c0b059bfa6a4bcd7a0`. 2024 월드시리즈 5경기, 투구 결과 1,256건. [다운로드](https://www.retrosheet.org/events/2024post.zip) · [형식](https://www.retrosheet.org/eventfile.htm#3) |
| Sumon 외의 카메라 실험 공 중심 라벨 | 원저자가 자체 촬영한 영상과 라벨에 CC BY 4.0을 적용합니다. 자체 촬영 라벨만 선택하고 출처, 저자, 라이선스와 변경 범위를 표시합니다. [Zenodo 레코드](https://doi.org/10.5281/zenodo.24597201) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `baseball_pitch_ball_detection_dataset.zip` SHA-256 `82d241cea3fdcf9d8f7562979d4d3fb4385481c39a9b5473390fec8880acb528`. 3개 연속 비행 구간의 단일 공 중심 55개. 공개 JSON에는 프레임 번호와 정규화한 원본 2D 공 중심만 있습니다. |
| KBO Play-by-Play 원천과 Baseball Savant 트래킹 | 이번 확인에서도 선수별 측정 벡터의 공개 재배포 권한을 입증할 수 없었습니다. 리그·시즌 집계는 기존 공개 범위를 따릅니다. | 상세 투구와 운동 벡터는 전체 API 또는 열람 권한이 있는 사용자의 로컬 JSON에서 이용합니다. |
| 기타 트래킹 후보 | `Baseball Trackman data 2020 to 2021 with different CORs`의 Zenodo 레코드는 파일 접근이 제한됩니다. Driveline OpenBiomechanics는 몸 동작 중심이고 데이터 이용에 별도 제한이 있습니다. | 이 출처에서 공개 사이트에 필요한 공의 3D 위치·속도·가속도 자료를 확보하지 못했습니다. [TrackMan 연구 레코드](https://doi.org/10.5281/zenodo.6359465) · [OpenBiomechanics 데이터 라이선스](https://github.com/DrivelineResearch/openbiomechanics/blob/main/LICENSE-DATA.md) |

Retrosheet는 볼·스트라이크 등 실제 결과 코드를 제공하며 구종과 트래킹 벡터는 제공하지 않습니다. 플레이가 나뉠 때 반복되는 이전 코드, 견제 및 투구 없는 타이머 판정을 제거했습니다. 카메라 좌표의 원점은 영상 좌상단입니다. 미터·구속·3D로 변환할 수 있는 캘리브레이션은 제공되지 않습니다. 원본 MLB 중계·웹 영상·사진과 해당 라벨은 추출 대상에서 제외했습니다.

## 미국 대학 야구 TrackMan V3 공개 실측, 2026-12-11 UTC

- Nathan David Pifer의 *Optical Tracking Data from College Baseball Scrimmages*, v3. 저장소 라이선스와 DataCite 등록은 CC BY 4.0이며 데이터 카드에 관련 구단의 제공 허가가 명시되어 있습니다. 21개 연습 경기의 선수 ID, 구단 ID, 경기 날짜가 익명화되어 있습니다. 공개 화면에서도 ID를 유지하며 Retrosheet나 프로 리그에 연결하지 않습니다. [데이터와 이용 조건](https://data.mendeley.com/datasets/xfnz6mkdzm/3) · [연구 방법](https://pmc.ncbi.nlm.nih.gov/articles/PMC11547889/)
- 공식 Download All ZIP에서 CSV만 읽었습니다. 핀 고정 SHA-256은 `7b7b8974107be6181dcf1880d609034ef9f7556f9fb13aec021a52d37cd0c190`입니다. 141개 컬럼, 투구 3,344구, 투수 32명, 타자 50명. 실측 궤적은 3,339구이며 5구는 벡터가 결측입니다.
- 원천의 연속된 `PitchNo`와 시작값 1로 21경기를 구분했습니다. 날짜가 같은 경기는 각각 구별합니다. 계측이 없는 5행의 `1900-01-04` 표기는 경기 순번으로 올바른 경기 레코드에 연결했습니다. 점수는 초·말별 `RunsScored`의 관측 합계입니다. 공식 최종 점수와 선수 실명은 제공되지 않습니다.
- `RelSpeed`는 mph에서 km/h로, `RelSide`, `RelHeight`, `PlateLocSide`, `PlateLocHeight`는 ft에서 cm로 변환했습니다. 원천 다항식의 좌표는 depth / vertical / lateral입니다. lateral의 부호를 뒤집어 원천 플레이트 좌우와 일치시켰습니다. 다항식의 1차 계수가 초기 속도이고 2차 계수의 두 배가 가속도입니다. ft 계열을 SI로 변환하고 앞면 17in 교차점에서 종료합니다. 원본 앞면 위치와의 오차는 중앙값 0.134cm, 95백분위 0.397cm이고 2cm 기준을 넘은 투구는 0구입니다. 릴리스 좌표는 원본 값을 사용합니다. 존은 참고 고정 범위이며 신체 동작은 표시하지 않습니다. [필드 용어](https://support.trackmanbaseball.com/hc/en-us/articles/5089413493787-V3-FAQs-Radar-Measurement-Glossary-Of-Terms)
- 공개 JSON은 컬럼 선별, 경기·날짜 정규화, 단위 변환, 집계, 궤적 계산을 거친 결과입니다. 원본 CSV와 제3자 사진은 배포에 포함하지 않았습니다. KBO 및 MLB 상세 원본의 권한 상태는 최신 감사에서 변경되지 않았습니다.

## 곽빈 공개 선수 기록 · 2026-12-11

| 항목 | 공개 범위와 출처 |
| --- | --- |
| 선수명, 영문명, 소속 구단 | Wikidata Q31180692의 구조화 데이터와 구단 항목 Q487215를 확인했다. 구조화 데이터는 CC0이다. [고정 판본](https://www.wikidata.org/w/index.php?title=Q31180692&oldid=2537556298) · [이용 조건](https://www.wikidata.org/wiki/Wikidata:Licensing) |
| KBO 정규시즌 성적 | 한국어 위키백과 곽빈 문서의 정규시즌 등판 기록 7개에서 등판·승패·평균자책점·이닝·탈삼진만 선별했다. 이닝 분수는 저장 시 아웃 수로 변환했다. 선수 페이지와 JSON에서 기여자 이력, 고정 판본, CC BY-SA 4.0을 표시한다. KBO 공식 누적 기록은 동일 값의 대조와 상세 화면 링크에 사용했다. [기록의 고정 판본](https://ko.wikipedia.org/w/index.php?title=%EA%B3%BD%EB%B9%88&oldid=42966921) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [KBO 공식 기록](https://www.koreabaseball.com/Record/Player/PitcherDetail/Total.aspx?playerId=68220) |
| 평균 구속 | 별도 공개 허용 출처를 확인하지 못했다. 기존 투구 자료에서 계산할 수 있으나 선수별 파생 통계의 공개 범위는 확인되지 않았다. |
| 구종별 사용 비율 | 같은 이유로 미게시했다. 구종별 건수와 분모 합계를 모두 승인의 범위에 포함해야 한다. |
| 상세 투구 좌표 | 개별 좌표 및 구간 집계 히트맵에 사용할 공개 허용 출처까지 확인되지 않았다. 원본 행과 구간 집계의 허용 범위는 각각 판단한다. |
| 3D 재구성 궤적 | 개별 투구별 파생 좌표·벡터 재전송을 허용하는 근거가 확인되지 않았다. 기존 3D 계산 경로는 유지한다. |

공공데이터포털의 프로야구 선수·투수 검색 결과와 Kaggle의 후보를 확인했다. CC0 표기 자료 *Korean Baseball Pitching Data (1982–2021)*는 Sports Reference를 가공한 구단 합계다. *KBO Player Stats 1982–2026*은 KBO 기록실 수집을 명시하며 CC BY-NC-SA 4.0을 표기한다. 둘 다 곽빈의 투구별 좌표·벡터를 제공하는 독립 승인 출처로 채택하지 않았다. [구단 합계](https://www.kaggle.com/datasets/mattop/korean-baseball-pitching-data-1982-2021) · [시즌 기록 후보](https://www.kaggle.com/datasets/netsong/kbo-player-stats-19822025) · [KBO 이용약관](https://www.koreabaseball.com/Etc/Policy.aspx)

### 공개 선수 목록 확대 · 2026-12-13

두산 이영하(10시즌)·최원준(9시즌), 삼성 원태인(8시즌), LG 임찬규(14시즌)를 추가했다. 이름·소속은 Wikidata CC0 항목을 확인했다. 시즌 기록은 한국어 위키백과 고정 판본의 CC BY-SA 4.0 데이터에서 기존 곽빈과 같은 6개 항목을 선별했다. 추가 41개 시즌의 등판·승·패·평균자책점·이닝·탈삼진을 각 선수의 KBO 공식 통산 기록과 대조했다. 총 5명·48개 정규시즌 기록을 제공한다. 페이지와 라이선스 파일에 선수별 원문과 기여자 이력을 표시한다. [공개 데이터 라이선스](../frontend/public/kbo-player-profiles.LICENSE.txt)

### 10개 구단 투수로 확대 · 2026-12-31

KT 고영표와 소형준, 키움 안우진, 한화 문동주, NC 구창모, 롯데 박세웅, KIA 이의리, SSG 김건우와 문승원을 추가했다. 기존과 같은 6개 항목을 한국어 위키백과 고정 판본(CC BY-SA 4.0)에서 선별했다. 소속과 투구손은 같은 판본의 선수 정보에서, 영문명은 Wikidata(CC0)에서 가져왔다. 추가 73개 시즌을 더해 총 14명, 121개 정규시즌 기록을 제공한다.

- **산술 검증:** 자책점과 이닝으로 평균자책점을 다시 계산했고, 시즌 합계를 문서의 통산 행과 대조했다. 73개 시즌 중 2개 값이 어긋났다.
- **정정:** 어긋난 두 선수만 KBO 공식 기록 화면을 열람해 확인했다. 소형준 2021년 탈삼진은 86이 아닌 85, 박세웅 2024년 평균자책점은 4.79가 아닌 4.78이다. 두 값은 공식 기록에 맞췄다. 나머지 7명은 공식 기록과 직접 대조하지 않았다.
- **제외:** 류현진, 양현종, 김광현은 문서의 기록표에 최근 시즌이 없어 추가하지 않았다.
- **투구 데이터:** `slothman3878/kbo_playbyplay`의 최신 리비전은 여전히 `e2cd82b06490`이다. 2026 정규시즌까지 반영된 현재 집계를 유지한다.

### Pitch Lab, Scouting Report, Data Quality 공개 범위 · 2026-12-31

세 화면의 투구 단위 자료는 이미 공개한 대학 TrackMan V3(CC BY 4.0, 익명 ID)에서만 생성했다. KBO와 MLB는 기존에 공개한 집계 건수만 사용하며 선수별 투구, 좌표, 벡터는 싣지 않는다. 합성 데이터는 쓰지 않았다. 원본 CSV에 있는 타석 방향과 아웃 수는 현재 공개 JSON에 없어 추정하지 않고 N/A로 표시한다. PDF에 포함되는 글꼴 SUIT는 SIL OFL 1.1이다.
