# 설치 없는 Microduck 웹 학습으로 전환

**최신: 12단계**에서 새 학습의 기본을 v2 연속 rollout으로 변경했습니다. 기존 v1은
원래 계약으로 재개하고, 명시적 warm start로만 v2에 옮깁니다. 보상은 아직4개이며
보행 성능은 미달입니다. [현재 동작과 실측](phase-12.md)을 우선 참고하세요.

8단계에서 실제 학습 화면 `microduck-browser.html`을 구현했습니다.
CPU WASM/PPO·기기 저장·새로고침 재개·독립 평가/3D·백업 가져오기를 실제 브라우저로
검증합니다. 공식 전체 환경이나 Fold8 실기기 검증·GitHub 자동 저장 완료는 아닙니다.
구현과 측정 범위는 [8단계 보고서](phase-8.md)를 참고하세요.

사용자는 기존 로봇독처럼 **홈페이지를 열고 → 같은 기기 CPU로 학습 → 웹 저장 후 이어서
학습**하는 방식을 선택했습니다. Termux/리눅스/Python을 사용자가 설치하지 않는 것이
우선입니다. 원래 명세의 ‘브라우저 탭과 독립된 백엔드 실행’ 조건은 이 선택으로 변경합니다.
탭 종료·Android 절전·메모리 회수에 따른 중단 가능성을 허용하되 마지막 정상 checkpoint에서
재개하는 방식입니다. 종료 순간의 저장 성공은 보장하지 않고 학습 중 주기적 저장이 필요합니다.

## 목표 구조

MyDesk 정적 페이지 → 브라우저 Worker → 공식 MuJoCo CPU WebAssembly → 공식 모델/검증된
actuator·환경 이식 → JavaScript PPO → 기기 웹 저장·GitHub 백업 → 평가/replay입니다.
사용자에게 npm·Node·Python 설치를 요구하지 않습니다. 개발용 검증 도구가 이들을 사용하는
것과 사용자 실행 환경은 구분합니다. 처음 엔진·모델을 웹에서 받는 것은 필요할 수 있습니다.

기존 로봇독은 `robotdog-worker.mjs`의 JavaScript 물리/PPO와 기기 저장·웹 동기화 구조입니다.
Microduck의 화면/worker/저장 흐름은 이를 참고하지만 로봇독의 자체 물리 모델로 Microduck을
대체하지 않습니다. 현재 로봇독의 원격 모델 저장은 Supabase이며 GitHub 모델 저장과는
다릅니다. 기존 로봇독 모델/저장소에 새 데이터를 덮어쓰지 않습니다. GitHub 백업 요구는
유지하며 브라우저용 인증/저장 경로는 별도 구현·검증해야 합니다.

## 선택한 엔진과 남은 이식

Google DeepMind 공식 `@mujoco/mujoco@3.10.0`의 단일 스레드 WASM을 검증합니다.
원본 npm tarball의 SHA-512와 JS/WASM SHA-256을 고정했습니다. 단일 스레드이므로
SharedArrayBuffer나 GitHub Pages에서 직접 지정하기 어려운 COOP/COEP header를 요구하지
않습니다. 물리는 CPU WASM에서 계산하며 WebGPU 학습을 사용하지 않습니다.

이 경로는 MuJoCo 네이티브 CPU 기반의 **브라우저 이식 엔진**입니다. 기존 Python/MjLab/Warp
엔진과 같은 실행물이나 동일 결과라고 주장하지 않습니다. 공식 Microduck source는 계속
`5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`로 고정하고 15 actuator 계약을 유지합니다.

원본 XML의 position actuator와 공식 학습의 BAM 모터는 다릅니다. 원본 XML의 reset/step만
통과했다고 학습 엔진 검증을 통과한 것이 아닙니다. BAM 전류 제한·전압 강하·마찰 및 실제
관절/접촉 피드백, command/observation delay, 65 관측·15 action mapping, 공식 reward와
종료/timeout 처리를 이식·검증해야 합니다. 기존 PT를 브라우저 checkpoint로 그대로 쓰지
않습니다. 짧은 축소 검증 프로필에서 optimizer/normalizer를 포함한 IndexedDB 복원과
페이지를 다시 연 새 Worker의 실제 추가 PPO 갱신은 통과했습니다. 전체 환경의 저장·평가
계약과 PT 변환 호환성은 따로 검증해야 합니다.

실제 MuJoCo rollout → PPO 가중치 변화 → 저장/복원 → 독립 평가까지 통과하기 전에
정식 보행 학습 완료로 표시하지 않습니다. 정적 오리 애니메이션이나 임의 학습 수치는 없습니다.
엔진 검증은 [7단계](phase-7.md), 실제 화면 검증은 [8단계](phase-8.md)에 기록합니다.
이 구현은 기능 branch/초안 PR이며 홈페이지 main에 배포하지 않았습니다. 앞 단계의 Python 서비스는 보존하되 선택한 기본 사용자 경로가 아닙니다.
