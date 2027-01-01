# 11단계: 설치 없는 GitHub 초안 백업 준비와 무결성 복원

사용자는 같은 휴대폰에서 학습하고 GitHub에 결과를 보관하기를 요청했습니다. 현재 연결
GitHub 도구에는 release binary 첨부 기능이 없으며 이전 Python CLI 업로드는 401로
실패했습니다. 토큰을 홈페이지에 입력하거나 휴대폰에 CLI를 설치하는 방식을 기본으로
돌리지 않습니다. 이 단계는 **파일 생성 → GitHub 웹에서 직접 초안 첨부 → 파일 비교/복원**
경로입니다. 자동 업로드·동기화 완료와 구분합니다.

## 구현과 실제 원격 상태

`mydesk` 저장소에 브라우저 형식 전용 draft Release를 만들었습니다. 기존 Python PT용
초안은 변경하지 않았습니다. 브라우저 대상은 `microduck-browser/github-target.json`에
고정합니다. 실제 생성 응답에서 draft=true, 자산 없음인 상태를 확인했습니다. 원격 파일
업로드와 재다운로드 검증은 별도이며, 빈 초안 생성만으로 결과 저장 완료로 표시하지 않습니다.
대상은 공개 저장소의 draft이므로 저장소 쓰기 권한 보유자는 열람할 수 있습니다. 공개 발행은
하지 않습니다. GitHub 로그인은 GitHub 웹에서만 수행하며 홈페이지에 토큰을 넣지 않습니다.

`모델·저장` 패널에 다음을 추가했습니다.

1. 선택한 실제 저장 checkpoint를 검증해 gzip 패키지 생성·다운로드. 가중치뿐 아니라
   optimizer/normalizer/RNG/config/metrics/기록된 평가를 포함하며 PT/ONNX와 다릅니다.
2. 파일명·바이트 수·압축 파일 SHA-256·정책 checkpoint SHA·학습 counters·코드/정책 계약·
   대상 초안이 들어간 작은 JSON 확인표 다운로드.
3. 정확한 GitHub 초안 링크와 수동 첨부/미공개 저장 안내. 링크 열기를 업로드 성공으로
   취급하지 않고 항상 GitHub 직접 조회 여부를 표시.
4. 선택한 파일을 원래 확인표의 크기와 SHA-256으로 비교. 파일이 실제 GitHub에서 온
   것인지는 브라우저가 증명하지 못하므로 선택 파일 일치와 원격 API 검증을 구분.
5. 같은 기기에서 데이터가 사라졌거나 다른 origin/기기로 옮긴 경우, 작은 확인표부터
   가져온 뒤 백업 파일을 검증해 새 run으로 복원. 정책 hash/identity·step/update·원래
   run ID가 확인표와 일치하는지 검사하고 PPO import validation도 적용. 기존 run은 보존.

백업은 별도 IndexedDB `mydesk.microduck.browser.backups.v1`에 compressed Blob+확인표로
원자적으로 보관합니다. 실행 데이터베이스/robotdog key를 변경하거나 migration하지 않습니다.
새 schema의 백업 때문에 기존 checkpoint를 지우지 않습니다. archive 최대32MiB, 해제된
JSON 최대80MiB, 확인표 최대64KiB입니다. 저장 실패는 실제 오류로 표시하고 기존 데이터를
유지합니다. 파일 생성/비교 중 학습 시작·재개를 막고, Worker가 없으면 Stop/강제 중단을
활성화하지 않아 파일 처리와 계산 중단을 혼동하지 않도록 했습니다.

## 원격 검증 도구

`tools/microduck_browser/verify_github_backup.py --manifest <확인표>`는 Codex/개발 환경용입니다.
휴대폰 설치/실행 명령이 아닙니다. 설정된 초안과 확인표가 일치하는지, 실제 release가
미공개인지, 백업과 확인표 두 asset의 정확한 파일명·크기·완료 상태를 읽습니다. 자산이 있으면 인증된 GitHub
API로 다시 받아 SHA-256을 계산하고 원격 확인표의 내용도 비교한 뒤 마지막으로 draft 상태를 재확인합니다. 파일이 없으면
`not_uploaded`, 인증/조회 실패면 `unverified`, 모든 원격 검사를 통과한 경우에만
`verified_draft`를 출력합니다. 브라우저에는 이 도구의 결과를 믿고 자동으로 원격 성공을
표시하는 기능을 넣지 않았습니다. 도구가 만든 보고서의 출처를 브라우저가 검증하지 않기
때문입니다. GitHub로 파일을 쓰거나 release를 발행/수정하는 기능도 없습니다.

## 검증 범위

패키지 컴포넌트 검증은 optimizer/normalizer를 포함한 왕복 hash 보존, 한 바이트 손상·크기
불일치 거부, 경로/주소/credential 주입 거부, 변경된 checkpoint 거부를 검사합니다. 이 fixture는
학습 증거로 쓰지 않습니다. 실제 브라우저 검증은 기존 WASM/PPO가 만든 checkpoint를 사용해
파일 생성·DB 보관·재다운로드·확인표/파일 비교·신규 컨텍스트 복원을 확인합니다. 결과와
제약은 `evidence/phase-11/`에 기록합니다.

**미완료:** 자동 GitHub 업로드, 실제 폴드8 파일 첨부/동작, 사용자 파일의 GitHub 원격
재다운로드 검증, 공식 전체 보상/장시간 보행 검증. 이번 백업 경로를 공식 보행 성능 달성이나
원격 저장 완료로 표현하지 않습니다. 첫 화면의 한눈 배치는 유지하고 새 기능은 기존 모델
패널 안에 넣습니다. main/정식 홈페이지는 변경하지 않습니다.

### 실제 결과

- 실제 WASM/PPO UI 회귀: 48→72 step, Adam 4→6, 정상/강제 중단·오프라인 재개·평가·
  백업/보고서 유지. 원본 `ui.json`.
- 72-step 실제 정책 패키지: 14,582,209 bytes. DB에 보관한 gzip을 새로고침 뒤 다시 받아
  byte-for-byte 동일함을 확인. 생성 전후 기존 run 개수/정책은 유지.
- 완전히 새 브라우저 컨텍스트에서 확인표만 먼저 읽고, 한 바이트 손상 파일 거부 후 원본
  파일을 검증해 새 run ID로 복원. 초기 optimizer/normalizer hash 보존.
- 복원 정책의 실제 추가 PPO: 72→96 step, Adam 6→8, actor 최대 변화
  0.0019878172079641487. 원본 `backups.json`.
- 프런트엔드의 GitHub API 요청은 0개. 첨부를 자동으로 수행하거나 로그인 정보를
  가져오지 않음. GitHub 링크는 실제 draft 생성 응답의 URL과 같음.
- 실제 GitHub 읽기 전용 확인 결과: draft=true, 지정한 자산 없음,
  `state=not_uploaded`, `remoteVerified=false`. 이 경우 종료 코드2는 미검증 상태를
  나타내며 성공으로 바꾸지 않음. 원본 `github.json`.
- 패키지 컴포넌트 3개, PPO 5개, 메뉴 6개 통과. UI JS 오류 없음.

실측은 모두 Linux Chromium 기준이며 폴드8 실기기 결과가 아닙니다. GitHub에서 실제
첨부 후 다시 받는 성공 경로는 자산이 아직 없어 실행하지 못했습니다. 이 제한을 남겨둔
채 설치 없는 수동 저장/무결성 복원 경로를 제공합니다. 자동 업로드 성공을 주장하지 않습니다.
