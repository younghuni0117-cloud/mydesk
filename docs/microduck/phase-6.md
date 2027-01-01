# 6단계: 홈페이지 기기 연결과 GitHub draft 백업

홈페이지에서 같은 기기의 CPU 서비스에 연결하는 코드와 checkpoint 백업을 구현했습니다.
인증·실제 PPO·다운로드는 Linux의 **별도 HTTPS origin → HTTP loopback API**로 검증했습니다.
GitHub draft 생성은 성공했으나 **ZIP 첨부에서 HTTP 401이 발생해 원격 모델 저장은 미완료**입니다.
폴드8 실기기와 실제 배포된 GitHub Pages의 로컬 네트워크 권한은 아직 미검증입니다.
이번 홈페이지 소스를 실제 사이트에 배포하지 않았습니다.
소스는 [검토 브랜치](https://github.com/younghuni0117-cloud/mydesk/tree/feat/microduck-cpu-preflight)에
저장했습니다. 기존 main 병합과 홈페이지 배포는 하지 않았습니다.

## 기기 연결

`android-start.sh`는 `127.0.0.1`에만 서버를 띄우고
`https://younghuni0117-cloud.github.io` origin의 명시적 연결을 허용합니다. 일반 Python
서버 실행은 기본적으로 이 연결이 꺼져 있고 `--homepage-origin`으로 HTTPS origin 하나를
지정해야 합니다. 경로·wildcard·HTTP origin은 허용하지 않습니다.

홈페이지에서 포트와 터미널의 연결 코드를 입력하면 API가 30분짜리 bearer를 발급합니다.
bearer는 origin에 묶이고 서버 재시작/해제/만료 시 사용할 수 없습니다. 동시에 최대 8개
연결입니다. 입력한 원본 연결 코드는 저장하지 않고 지웁니다. 기기 세션은 탭의
sessionStorage에만 보관하여 새로고침을 지원합니다. GitHub Pages의 같은 계정 hostname에
있는 다른 경로도 같은 origin이므로 해당 origin의 코드 전체를 신뢰하는 설정입니다.
경로별 보안 격리라고 주장하지 않습니다.

홈페이지는 쿠키를 보내지 않고 bearer/CSRF를 사용하며 로컬 화면은 기존 HttpOnly/SameSite
쿠키를 유지합니다. 홈페이지가 로컬 쿠키만으로 인증되는 경우, 다른 origin의 bearer,
잘못된 Host와 허용하지 않은 preflight를 거절합니다. CORS는 정확한 origin 하나만 응답하고
Allow-Credentials/wildcard를 쓰지 않습니다. 기존 CSP에는 loopback 연결만 추가했습니다.
임의 원격 API 주소 입력은 지원하지 않습니다.

연결 전 홈페이지는 자동으로 loopback API를 호출하지 않습니다. JSON/체크포인트/ZIP/ONNX/
실제 3D pose·geometry 모두 같은 인증 경로를 사용합니다. 연결 해제는 bearer를 폐기하지만
이미 시작한 학습을 중단하지 않습니다. PNA preflight 허용 응답만으로 모든 브라우저에서
동작한다고 가정하지 않습니다. 실패하면 권한/서비스/포트 안내와 로컬 화면 대체 경로를 제공합니다.
이번 HTTPS 검사 origin도 loopback이었으므로 실제 public→loopback 정책 통과를 주장하지 않습니다.

## 백업과 GitHub 저장

모델 탭에서 학습/평가를 저장 후 중단하고 checkpoint의 **백업 ZIP 만들기**를 선택합니다.
ZIP에는 원본 `checkpoint.pt`(optimizer/normalizer 포함), config, checkpoint 계약/버전,
최근 학습 지표(최대 2 MiB tail의 2,000개), 해당 SHA의 완료 평가와 파일별 SHA manifest를
넣습니다. 원본 로그·연결 코드·GitHub 인증·venv/cache·mesh는 제외합니다. 경로/schema,
checkpoint SHA 및 현재 adapter/config 호환성을 확인합니다. PT 최대 256 MiB, 로컬 백업
100개와 저장 공간 한도를 적용하고 압축 없이 스트리밍 생성합니다. 이 과정에서 PT를
역직렬화하지 않습니다. 새 기기에 ZIP을 자동 가져오는 기능은 이번 범위에 포함하지 않았습니다.

GitHub 저장은 휴대폰 백엔드의 공식 `gh` CLI 인증을 사용합니다. 홈페이지에 GitHub 토큰을
넣지 않습니다. 저장소는 `owner/repository` 형식으로 제한합니다. 연결 GitHub 도구에 binary
Release 첨부 기능이 없어 이 작업은 CLI를 사용합니다. 독립 백엔드 프로세스가 하나씩 처리하며
서비스 재시작 후 PID/명령/생성 시각으로 상태를 재확인합니다. 외부 호출에 시간 한도를 두고
임의 shell 명령을 받지 않습니다. 실패해도 로컬 ZIP은 유지합니다.

항상 **draft Release**로 저장하며 공개 발행·기존 asset 덮어쓰기는 제공하지 않습니다.
공개 저장소의 draft도 저장소 쓰기 권한 보유자는 열람할 수 있고, 사용자가 직접 publish하면
공개될 수 있습니다. 첨부 후 크기를 확인하고 다시 내려받은 ZIP의 SHA가 일치하며 여전히
draft일 때만 `verified_draft`로 표시합니다. GitHub 실패가 로컬 학습을 막지는 않습니다.

## 실제 결과

- [홈페이지 검사](evidence/phase-6/homepage.json): Chromium **156.0.8078.79**, 명시적 연결 전
  API 요청 0개. 연결/새로고침/해제와 실제 1환경 PPO 완료, actor 최대 변화 **0.0010000020**.
  PT·ZIP 다운로드 SHA 일치, 실제 저장 평가의 **515,228 triangle** 공식 모델과 frame 0 pose
  표시, 보고서 다운로드, 320/390/768/1280px 화면 넘침 없음, JS 실행 오류 0개.
- Python 경계 **23개**, transport unit **2개** 통과. 기존 내비게이션 unit과 로컬 화면 회귀
  결과도 증거 폴더에 보존합니다. 테스트 fixture를 실제 학습 결과로 사용하지 않았습니다.
- [GitHub 실제 검사](evidence/phase-6/github.json): 기존 MyDesk 저장소 draft 생성 성공.
  ZIP 첨부는 `uploads.github.com`의 **HTTP 401 Bad credentials**로 실패했습니다. repository
  API 쓰기와 asset 호스트 인증 성공은 별개였습니다. draft는 미공개, 첨부 asset은 0개입니다.
  이를 모델 저장 성공으로 보고하지 않습니다. 로컬 ZIP **4,898,856 bytes**의 manifest와 실제
  연결 코드 제외를 검증했고, 다른 공개 경로에 모델을 저장하는 우회는 하지 않았습니다.

학습 adapter/worker/common, 평가 코드/profile과 CPU lock은 변경하지 않았습니다.
공식 Workshop, Android 지속 실행 및 실제 보행 개선은 미완료입니다. 기존 전체 내비게이션
브라우저 suite의 baseline breadcrumb 문제도 해결된 것으로 표시하지 않습니다.
