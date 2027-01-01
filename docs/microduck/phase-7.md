# 7단계: 설치 없는 브라우저 CPU 학습의 실제 실행 검증

사용자가 **설치 없이 사용하고 웹 저장 후 재개**하는 방식을 선택했습니다. 기존 Python
백엔드 독립 실행 조건은 변경하며 Termux/Debian 설치를 기본 사용 경로로 요구하지 않습니다.
[브라우저 설계](browser.md)를 반영하고, 이번 단계에서는 새 학습 화면을 꾸미기 전에
공식 물리·BAM 모터·PPO·브라우저 저장/재개를 실제로 검증했습니다.

**짧은 축소 검증 프로필의 실행 성공이며 전체 공식 보행 환경/보행 성능/폴드8 검수 완료는
아닙니다.** 기존 MyDesk와 로봇독 코드·저장 데이터는 변경하지 않았고 홈페이지 배포도 하지
않았습니다. 기존 Python 경로는 보존하지만 새 기본 사용자 경로가 아닙니다.

## 실제 검증 결과

환경은 개발용 Linux x86_64, headless Chromium 156이며 실제 학습 연산은 브라우저의
Dedicated Worker에서 수행합니다. Python 서버는 정적 파일만 제공하고 학습 API가 없습니다.
WebAssembly 물리와 JavaScript backpropagation/Adam은 CPU에서 계산합니다.

| 검사 | 실제 결과 |
|---|---|
| 공식 엔진 | Google DeepMind `@mujoco/mujoco@3.10.0`, 단일 스레드. SRI/파일 SHA 고정 |
| 원본 모델 | Pollen 고정 커밋의 변경 없는 XML/STL 41파일, 실제 git object/hash 확인 |
| 원본 XML 상태 | nq 22 / nv 21 / actuator 15 / 총 질량 0.820658 kg |
| 원본 XML 물리 | 1,000 step 유한 상태. 질량·관성·초기 qpos·초기 8 step의 native/WASM 오차 0 |
| BAM 모터 수식 | 실제 Python BAM reference 96개 × 15관절. 브라우저에서 최대 오차 약 1.78e-15 |
| BAM 폐루프 | 공식 환경에서 export한 compiled model, HOME 고정 목표 100 step. qpos 오차 2.78e-16, qvel 1.75e-14 |
| 실제 PPO | 65 관측/15 출력, ELU 512/256/128 actor/critic. 실제 물리 rollout 24 step씩 3회 갱신 |
| 가중치 변화 | 갱신별 actor max abs delta 약 0.00200136 / 0.00200891 / 0.00200782 |
| 저장·복원 | 실제 IndexedDB transaction. 가중치/Adam/normalizer/RNG 상태 SHA 일치, 복원 추론 오차 0 |
| 새 Worker 재개 | 기존 Worker 종료·페이지 이동 후 새 Worker가 48→72 step, update 2→3, Adam 4→6으로 실제 계속 갱신 |
| 브라우저 보안 헤더 | crossOriginIsolated=false. SharedArrayBuffer/COOP/COEP를 요구하지 않음 |

증거는 [실행 JSON](evidence/phase-7/wasm-physics.json), [BAM 대조](evidence/phase-7/bam-math.json),
[실행 로그](evidence/phase-7/wasm-physics.log), [PPO 수치 검사](evidence/phase-7/ppo-unit.log)에 있습니다.
MLP ELU backpropagation/가우시안 score를 중앙 차분으로 대조하고, GAE의 종료/timeout bootstrap,
checkpoint 차원/optimizer 손상 거절까지 4개 component 검사를 통과했습니다. 이 수치 검사
fixture를 실제 학습 결과로 사용하지 않았습니다.

원본 XML 검사는 원본 timestep **0.002초**의 position actuator입니다. BAM/PPO 검사는
선정된 공식 환경의 **0.005초 × decimation 4 = 0.02초(50 Hz)**를 사용합니다. 두 검사를
같은 물리/actuator 설정으로 혼동하지 않습니다. HOME 고정 대조는 모터 bridge 검증용이며
규칙 기반 보행이나 학습 결과 애니메이션이 아닙니다.

## PPO 검증 프로필의 정확한 범위

공식 모터 모델의 전압 강하·금속/플라스틱별 supply current 제한·m6 마찰과 실제 MuJoCo
접촉/constraint feedback을 사용합니다. 모델 geometry/질량/관성/관절을 임의 오리 모델로
대체하지 않았습니다. 관측 65/action 15 순서와 HOME는 선택한 공식 코드와 실제 model에서
읽었습니다. profile은 다음 차이가 있는 독립 브라우저 구현입니다.

- 지원 보상 `track_linear_velocity`, `track_angular_velocity`, `upright`, `action_rate_l2`의
  실제 함수/기본 가중치/std를 읽어 사용하고 나머지 13개는 **이 smoke에서 명시적으로 0**으로
  둡니다. 이를 공식 전체 기본 보상이라고 표시하지 않습니다.
- 관측 noise는 끄고 joint velocity 관측 lag 1을 둡니다. action lag는 공식 3~6 physics step
  범위의 하한 **3**으로 고정하고 HOME target으로 버퍼를 초기화합니다. 전체 랜덤 지연/관측
  pipeline과 같은 것으로 검증하지 않았습니다.
- 공식 action scale 1.0/HOME offset을 읽고 hard joint target limit clipping을 추가했습니다.
- 대각 가우시안의 관절별 초기 std 0.1, Welford normalizer/clip 10, Adam, GAE, PPO clipping을
  사용합니다. 공식 RSL-RL의 scalar 초기 std 1.0/normalizer/value loss와 동일 구현이 아닙니다.
  rollout 24, minibatch 12, epoch 1, lr 0.001로 실제 신경망을 갱신했습니다.
- 고정 Seed/초기 상태, 속도 0.1m/s, 1초 episode horizon의 짧은 검증입니다. 낙상 각도는
  원본 설정에서 읽고 timeout bootstrap을 구분합니다. 보행 개선은 평가하지 않았습니다.

저장 형식은 `microduck-browser-ppo-probe-v1`이며 model/profile identity가 일치해야 복원합니다.
Python PT나 공식 ONNX를 그대로 읽지 않고 기존 모델을 덮어쓰지 않습니다. 물리 상태는
재개 시 초기화하므로 중단 직전 physics의 bitwise 연속 실행을 뜻하지 않습니다.

## 로딩과 성능 관측

초기 `MjVFS.addBuffer`로 큰 binary를 넘기는 검사에서는 120초 기다림 한도에 도달했습니다.
진행 지점을 기록한 뒤 MuJoCo가 노출하는 Emscripten MEMFS의 bulk `writeFile` 경로를 사용해
같은 파일을 읽도록 바꿨습니다. 파일 SHA와 모든 물리/학습 대조값은 그대로 통과했습니다.

최종 단일 실행에서 원본 XML 1,000 step은 약 **4,509 physics step/s**, 원본 엔진/모델 로드는
약 **6.69초**였습니다. compiled 모델 로드는 약 **0.47초**, 최초 두 PPO 갱신/IndexedDB 검사는
모델 로드를 제외하고 약 **0.66초**였습니다. 원본 입력 모델은 25,814,263 bytes, 개발용
compiled model은 93,120,493 bytes입니다. 현재 원본/compiled asset과 WASM은 Git에 배포하지
않습니다. 실제 배포에서는 다운로드/캐시/메모리를 별도로 관리·검증해야 합니다.

이 값은 개발 컴퓨터의 단일 관측으로 캐시/JIT/프로필 차이가 있습니다. 학습 step/s와
physics step/s를 혼동하거나 폴드8 ETA/수렴 시간으로 대신하지 않습니다. Android 메모리,
발열/절전·백그라운드·장시간 지속 학습은 여전히 미측정입니다.

## 다음 구현 조건

핵심 브라우저 실행·PPO·저장·새 Worker 재개 관문은 통과했습니다. 전체 기본 reward와
관측/지연 이식, 반복 가능 독립 평가, 리소스 제한과 저장 실패 처리, 기존 MyDesk 화면 통합,
브라우저용 GitHub 인증/백업과 실제 폴드8 확인은 남아 있습니다. 로컬 IndexedDB 성공을
GitHub 저장 성공으로 표시하지 않습니다. 사용자에게 리눅스 설치를 다시 요구하는 것으로
이 단계를 마무리하지 않습니다.
