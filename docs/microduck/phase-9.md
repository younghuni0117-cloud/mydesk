# 9단계: 폴드8 접속용 격리된 시험 화면 제공

기존 홈페이지는 `https://younghuni0117-cloud.github.io/mydesk/`이고 main 루트에서 배포됩니다.
이번 단계는 기존 사이트를 건드리지 않는 **본인 전용 Cloud HTTPS 미리보기**입니다.
main 병합이나 공개 홈페이지 배포, 영구 Sites 배포를 하지 않았습니다. 실제 링크는 이
대화에만 제공하며 소스에 환경별 hostname을 하드코딩하지 않습니다. Cloud 런타임의
3000 HTTP portal을 사용하고 `/run/codex/preview.py`로 깨어날 때 자동 재시작을 등록했습니다.

## 격리와 실행 위치

`prepare_preview.py`는 Service Worker의 실제 의존성 목록과 고정 자산 manifest에서 공개
파일만 `.microduck-validation/phone-preview/`에 복사합니다. 소스 저장소 루트나 `.microduck`
작업 폴더를 HTTP root로 쓰지 않습니다. 시험용 안내와 초기 2 update 기본값을 복사본에
적용합니다. 원래 페이지 기본값 10과 물리·신경망·보상·저장 계약은 바꾸지 않습니다.

`preview_server.py`는 파일 허용 목록에 든 정적 파일만 제공합니다. 숨김 경로·디렉터리 목록·
미등록 파일을 404로 처리하고, symlink를 통한 root 밖 접근도 제한합니다. `/api` 학습
서비스는 제공하지 않습니다. 다른 MyDesk HTML 메뉴는 쿼리를 보존하여 기존 홈페이지로
이동합니다. 학습과 평가는 페이지를 연 **사용자의 기기 Worker**에서 계산하며 서버는
파일만 제공합니다. 미인증 HTTPS 요청은 Cloud portal에서 401로 차단됨을 확인했습니다.
이 응답은 인증된 사용자의 실제 화면 접속이나 폴드8 검증 성공을 의미하지 않습니다.

실제 응답은 loopback과 컴퓨터의 non-loopback 주소에서 모두 확인했습니다. 모델 gzip은
40,107,492 bytes, Content-Type application/gzip으로 제공되며 HTTP Content-Encoding을
별도로 붙이지 않아 브라우저가 정확히 한 번 압축 해제합니다. root의 본인 인증, HTTPS,
캐시/서비스 워커는 Cloud portal 및 브라우저 정책의 적용을 받습니다.

## 기기 점검 보고서

화면에 `기기 점검 결과 저장` 버튼을 추가했습니다. 보고서 schema는
`microduck-browser-device-report-v1`입니다. user agent/플랫폼, 브라우저가 보고하는 논리
프로세서 수와 대략적 메모리, secure context, WASM/Worker/IndexedDB/gzip/Web Locks/서비스
워커 제어 여부, 고정 엔진·모델 hash, 마지막 저장한 run 설정·metrics·step/update·Adam t·
normalizer count와 평가 요약을 JSON에 담습니다. 가중치, 평가 pose, 로그인 정보, 브라우저
내 다른 앱 데이터는 포함하지 않습니다. 이 파일은 브라우저 저장소의 마지막 완료 기록이며
실행 중 CPU 점유율/실제 물리 RAM/배터리/온도를 측정하지 않습니다. 기기명이 Fold8인지,
물리 기기에서 실행됐는지 자동 판정하지 않습니다. 실제 기기 검수는 사람이 확인해야 합니다.

UI 변경을 전달하기 위해 해당 화면만 제어하는 Service Worker shell cache를 v2로 올렸습니다.
모델 cache와 IndexedDB key/schema는 유지하여 기존 작업을 초기화하지 않습니다.

## 검증

개발용 Chromium에서 **실제 제공 중인 시험 정적 root**를 대상으로 다음을 실행했습니다.
휴대폰에 설치하거나 실행할 명령은 아닙니다.

```sh
MICRODUCK_WASM_ORIGIN=http://127.0.0.1:3000 \
MICRODUCK_EVIDENCE_DIR=docs/microduck/evidence/phase-9 \
node scripts/verify-microduck-browser-ui.cjs
```

원본 결과: `evidence/phase-9/ui.json`, `serving.json`, `mobile-ui.png`.

- 실제 PPO 48 step → 네트워크 차단 후 새로고침 → 72 step, Adam t 4→6.
- 실제 actor 최대 변화 약 0.00200136, 재개 update 약 0.00200782.
- 초기/마지막 정책 각각 독립 평가 51 frame, 실제 모델/pose 재생.
- gzip 백업 약 14.6MB 가져오기, 정상 중단, 강제 종료 후 저장된 상태 유지.
- 기기 보고서 다운로드·schema·실제 counters/Adam 및 가중치/pose 미포함 확인.
- 320/390/768/1280px 가로 overflow 없음, JS page error 없음.
- `.git/config`, `.microduck/`, `/api/status`, 디렉터리 목록 및 허용 목록 파일 모두 404.
- 기존 홈페이지의 글 링크 쿼리 보존 302, Worker/모델/화면 200.

기존 프로필과 같은 평가 수치를 재현했습니다. 보상은 3.34829→3.82189로 올랐지만 전진
속도 MAE는 0.06941→0.19722m/s로 커졌습니다. 보행 성능 개선으로 판정하지 않습니다.

**아직 미검증:** 폴드8의 실제 접속·CPU 처리량·메모리·발열·절전·인증된 HTTPS에서의
오프라인 재접속. Cloud 서버의 로컬 Chromium 성공을 폴드8 성공으로 표시하지 않습니다.
휴대폰 사용 순서는 [시험 안내](phone-trial.md)입니다. GitHub 학습 결과 자동 저장,
공식 전체 환경 보상 이식과 장시간 보행 검증은 별도 후속 단계입니다.
