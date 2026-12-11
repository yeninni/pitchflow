# Windows 설치와 공개 운영

## Windows 10/11

Git, Python 3.12 x64 및 py 런처, Node.js 22 이상, WSL2 기반 Docker Desktop을 설치하고 Docker Desktop을 시작합니다. PowerShell에서 저장소 루트를 열고 실행합니다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Install-Pitchflow.ps1
```

이 명령은 기존 DB 볼륨을 보존하고 마이그레이션, 고정 리비전 Parquet 다운로드·SHA-256 검사, ETL·경기 문맥 적재, 프론트엔드 빌드, Compose 시작을 수행합니다. `-SkipData`는 다운로드·적재 생략, `-ReprocessData`는 해당 리비전 재처리입니다. 다운로드·로컬 처리의 이용 조건을 확인한 환경에서 실행합니다. 두산 분석과 곽빈 재생은 기존 전체 서비스 흐름을 사용합니다.

## AWS EC2 운영

필요한 계정과 값은 AWS 계정/리전, EC2 생성 권한, SSM 세션 권한 및 인스턴스 역할 `AmazonSSMManagedInstanceCore`, DNS 편집 권한과 API FQDN, 인증서 연락 이메일입니다. Ubuntu 24.04 x86_64, 2 vCPU·4 GiB, 암호화된 gp3 EBS 30 GiB를 시작점으로 권장합니다. 보안 그룹은 TCP 80/443을 공개하고 운영 접속은 Systems Manager로 합니다. 데이터베이스와 FastAPI에는 공개 포트 매핑이 없습니다.

1. Docker Engine 및 Compose 플러그인, certbot을 설치하고 저장소를 체크아웃합니다. Elastic IP를 배정하고 DNS A 레코드를 설정합니다.
2. `deploy/ec2/{db,api}.env.example`을 같은 경로의 `db.env`, `api.env`로 복사합니다. DB 관리자와 API 읽기 전용 비밀번호를 각각 생성해 권한을 `0600`으로 설정합니다. `REPLAY_PUBLIC_APPROVAL`은 상세 기록·재구성 궤적에 대한 승인 참조입니다. 기존 전체 DB의 복사본을 운영 컨테이너에 가져오지 않습니다.
3. `docker compose -f deploy/ec2/compose.yml up -d db` 후 승인된 배포본을 독립 스키마 `kbo_approved`에 복원합니다. API가 참조하는 게임·선수·투구·트래킹·카운트·출처 메타데이터는 같은 스키마에 있어야 합니다. 승인된 자료만 들어 있는지 검증한 후 소유자 권한으로 `grant-reader.sql`을 실행합니다. `\prompt`에서 API 읽기 전용 비밀번호를 입력합니다.
4. Nginx 시작 전에 `sudo certbot certonly --standalone -d api.example.com`으로 초도 인증서를 발급합니다. `nginx.conf.example`을 `nginx.conf`로 복사해 실제 도메인으로 바꾸고, `deploy/ec2/acme`를 생성합니다. `docker compose -f deploy/ec2/compose.yml up -d --build`로 시작합니다. 갱신은 호스트 certbot의 webroot 방식을 이 ACME 디렉터리에 연결하고 deploy hook에서 Nginx를 reload합니다. EBS 백업과 인증서 갱신 테스트를 설정합니다.
5. `curl -fsS -H 'Origin: https://yeninni.github.io' 'https://api.example.com/api/v1/ui/catalog?league=KBO'`로 카탈로그와 응답 헤더의 CORS를 점검합니다. 허용된 API는 Pitch Tracking 조회용 경로입니다. 전체 운영 관리자 API는 별도입니다.

## Pages 자동화

GitHub 관리자에게 Settings → Pages → Source를 **GitHub Actions**로 변경할 권한이 필요합니다. 기존 브랜치 사이트는 설정 전까지 기존 배포를 사용합니다. Environment **kbo-publication**을 만들고 지원되는 저장소 플랜에서는 승인자를 설정합니다. Repository variable `PITCHFLOW_PAGES_AUTOMATION=1`은 워크플로 실행 스위치입니다.

- 선수별 파생 통계 승인 후 기존 `etl.export_kbo_player_aggregates`로 승인 범위의 JSON만 추출합니다. ZIP 루트에 `index.json`과 시즌 하위 디렉터리가 오도록 압축합니다. 권한 있는 스토리지의 HTTPS 다운로드 주소는 환경 secret `KBO_APPROVED_ARCHIVE_URL`, 승인 ZIP의 SHA-256은 환경 variable `KBO_APPROVED_ARCHIVE_SHA256`에 설정합니다. 예약 재배포용 서명 URL의 만료를 관리합니다.
- 상세 및 3D 승인이 있다면 환경 변수 `KBO_PUBLIC_API_BASE=https://api.example.com/api/v1`, `KBO_PUBLIC_REPLAY_APPROVAL=<공개 가능한 승인 참조>`를 설정합니다. 집계만 승인되면 두 API 변수를 비워 둡니다.
- **Publish approved KBO frontend**를 수동 실행해 최초 배포와 KBO 탭을 확인합니다. 매주 같은 승인 ZIP과 체크섬을 다시 확인합니다. 갱신 승인본이 생기면 주소와 체크섬을 함께 변경합니다. 승인이 철회되면 관련 값을 제거하고 즉시 다시 배포하며 공개 스토리지의 파일도 회수합니다.
- 히트맵 공개 범위는 빈 크기와 최소 표본 수 승인 후 별도 적용합니다. 현 자동 집계는 이름·건수·구속 요약을 지원합니다. 상세 투구와 재구성 좌표는 승인 전용 API 경로를 사용합니다. [발송용 권리 문의 초안](rights-request-ko.md)
