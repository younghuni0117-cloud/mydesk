# 5단계: Android용 순차 CPU 자동 점검

휴대폰 설치 상태를 사용자가 판단하지 않아도 다음 명령을 안내받을 수 있도록
`android-verify.sh`를 추가했습니다. 일반 Termux에서는 Debian 진입을 안내하고,
Debian에서 전용 Python이 없으면 설치 명령을 안내합니다. 설치된 경우 실제 CPU 점검을
한 번에 이어서 수행합니다. Termux/Android 앱을 원격으로 설치하는 기능은 아닙니다.

```bash
bash tools/microduck_cpu/android-verify.sh
```

실제 Android에 연결된 도구나 기기 실행 기록은 확보하지 못했습니다. 아래 검증은 개발용
Linux x86_64 CPU 결과입니다. 설치 여부가 불명확한 기기를 설치 완료로 표시하지 않으며,
Android 최종 검수는 여전히 미완료입니다.

## 실행 흐름과 제한

1. 웹 서비스와 같은 파일 lock을 먼저 확보하고, 살아 있는 기존 학습/평가가 없는지 확인합니다.
2. 공식 1환경 reset/step/PPO update/PT 저장·복원을 수행합니다.
3. 새 프로세스에서 PT를 복원하고 실제 정책 rollout 및 CPU ONNX 출력 비교를 수행합니다.
4. MyDesk 평지 adapter에서 실제 PPO update와 초기/갱신 checkpoint 저장을 수행합니다.
5. 두 checkpoint를 각각 Seed 101/202/303에서 독립 평가하고 CPU ONNX 출력을 검증합니다.

기본 과정별 시간 한도는 1,200초, RSS 한도는 2,048 MiB입니다. CLI에서 시간은
30~1,800초, RSS는 512~16,384 MiB 범위로 바꿀 수 있습니다. 작은 rollout을 검증하며
성능 좋은 보행을 학습하는 작업은 아닙니다. 각 과정이 통과해야 다음 과정으로 진행합니다.

공식 probe/replay에는 자식 프로세스를 포함한 RSS/CPU 샘플링(0.1초), 시간/저장 공간 감시와
process group 정리를 추가했습니다. 자원 정보를 읽을 권한이 없으면 검사를 실패 처리합니다.
adapter/평가는 기존 worker 자원 감시를 사용하며 정상 중단 유예가 최대 60초 있습니다.
감시는 커널 메모리 제한이 아니므로 순간 RSS 초과나 OS의 강제 종료는 막지 못합니다.

Ctrl-C/SIGTERM은 취소 요청으로 받고, launch 도중에 신호가 와도 launch 결과를 확보한 뒤
자신이 만든 프로세스를 정리합니다. 일반 중단 시 현재 점검의 미저장 계산은 잃을 수 있습니다.
점검 프로세스 자체가 SIGKILL/전원 차단으로 사라지면 마지막 `running` 기록이 남을 수 있으며,
이는 실시간 프로세스 상태가 아니라 기록된 상태입니다.

서버 lock 획득에 실패할 때 파일 descriptor가 닫히지 않던 문제도 수정했습니다.
점검은 기존 `.microduck/`의 학습 데이터를 지우지 않습니다. 처음 시작할 때 과거 기기 통과
표시만 무효화하며, 학습 통과 후 평가만 실패한 경우 두 결과를 따로 유지합니다.

## 결과와 개인정보

원본 증거는 `.microduck/device-check/<ID>/suite.json`과 단계별 로그에 저장합니다.
생성된 학습/평가는 기존 `runs/`, `evaluations/`에 보존되어 웹에서 확인할 수 있습니다.
최신 진행 기록은 `device-suite.json`, 공유 가능한 보고서는 `android-report.json`입니다.

내보내기는 실패 단계, 알려진 실패 사유, 유한한 시간/RSS/CPU/처리량/ONNX 오차 수치만
허용 목록으로 추출합니다. 경로, 연결 코드, 원본 오류/로그, run ID, 모델 파일은 포함하지
않습니다. 공식 커밋, adapter hash, Python 패키지 버전과 별도로 진단 도구 자체 hash도
보존하며, 현재 환경과 일치하지 않는 suite 기록을 현재 검증으로 표시하지 않습니다.

학습 `common.py`/`engine.py`/`worker.py`와 평가 코드/profile은 변경하지 않았습니다.
기존 호환 checkpoint와 dependency lock을 유지했고, 새 패키지나 외부 API 호출을 추가하지
않았습니다. 공식 Workshop 직접 연동은 [4단계의 제약](phase-4.md) 그대로 미완료입니다.

## 검증 증거

[증거 폴더](evidence/phase-5)에 실제 실행과 경계 테스트 결과를 보존합니다.
최종 소스에서 전체 CPU suite를 실행하고, 별도의 실제 실패 실행으로 메모리 한도·신호
중단·프로세스 정리를 검증합니다. 단위 테스트의 프로세스 fixture는 학습 결과로 사용하지
않습니다. 초기 cold-cache 결과는 최종 취소 처리 보완 전 측정임을 파일에 명시했습니다.

- 최종 소스의 warm-cache 전체 suite **통과**, 약 **170.28초**. 평지 PPO actor 가중치
  최대 변화 **0.0010000020**, 초기/갱신 정책 각각 3 Seed로 총 **6 episode** 독립 평가.
  평가 ONNX 최대 절대 오차는 각각 **8.75e-8 / 2.98e-7**이며 모두 허용 오차 이내였습니다.
- 실제 공식 probe를 RSS 512 MiB로 실행한 별도 실패 검사에서 `memory_limit`/`failed` 기록,
  기존 통과 상태 해제 및 관련 활성 프로세스 없음 확인.
- 실제 probe가 시작된 상태에서 suite에 SIGTERM을 보내 `interrupted` 기록과 프로세스 정리 확인.
- 실제 자식 프로세스를 사용한 시간 한도·하위 프로세스 RSS 검사, 파일 lock 선점 거절,
  인증/비공개 파일/오래된 기록/정보 제외 처리 등 **Python 테스트 19개 통과**.
- 기존 내비게이션 unit **5개 통과**. 로컬 API+headless Chromium의 320/390/768/1280px
  학습/설정 화면, 보고서 다운로드·탭·메뉴·인증 후 새로고침 통과, JS 오류 0개.
- Python compile 및 새 Android shell 구문 검사 통과. 기존 전체 내비게이션 브라우저 suite의
  baseline breadcrumb 문제는 이전 단계에서 기록한 미해결 사항이며 해당 suite 통과를 주장하지 않습니다.

공식 첫 실행은 JIT 컴파일을 포함해 약 **158.90초**, 최대 sampled tree RSS는
**1,335.38 MiB**, PPO 구간 처리량은 **6.89 환경 step/s**였습니다. 별도 replay는
약 **28.68초**, ONNX 최대 절대 오차 **1.19e-6**으로 설정 허용 오차를 통과했습니다.
이는 해당 Linux cold-cache 실행의 측정값이며 Android 처리량·학습 ETA로 대신 사용할 수 없습니다.

이번 smoke test를 보행 성능 개선이나 Android 장시간 작동의 성공으로 판단하지 않습니다.
휴대폰에서는 [Android 안내](android.md)에 따라 설치 후 자동 점검을 실행하고,
별도로 실제 Chrome의 3D 모델·카메라·재생과 화면 꺼짐/절전/발열 영향을 확인해야 합니다.
