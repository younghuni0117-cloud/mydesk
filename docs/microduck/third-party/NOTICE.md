# 공식 소스와 라이선스

브라우저 전환의 `microduck-browser/bam-m6.mjs`는 BAM의 제어/마찰 수식을 JavaScript로
이식했습니다. 원본은 Rhoban/bam commit `7aa9bb8c2d6d926fb60972e3de121893a3d7d6ec`,
copyright 2025 Marc Duclusaud & Grégoire Passault, Apache-2.0입니다.
원문은 `BAM-LICENSE.txt`에 보존했습니다. 수정 사항은 단일 Microduck 환경의 배열 계산,
전압 강하·전류 제한·m6 마찰 계산의 JavaScript 구현과 유한값 검증입니다.
브라우저 원본/대조 계산은 선택한 Microduck 코드의 per-joint 모터 설정을 사용합니다.

공식 MuJoCo WASM 패키지는 Google DeepMind `@mujoco/mujoco@3.10.0`, Apache-2.0입니다.
출처: https://github.com/google-deepmind/mujoco/tree/3.10.0/wasm .
`tools/microduck_browser/sources.json`에 패키지 무결성을 고정했습니다. 8단계부터 설치 없는 사용을 위해 단일 스레드 JS/WASM과 실제 컴파일 모델·visual geometry를
`assets/microduck-browser/`에 배포합니다. SHA-256, 원문 라이선스 및 변환 내용은 해당
디렉터리의 README/manifest에 기록합니다. JS 이름 변경과 바이너리 gzip 외에 런타임을 수정하지 않았습니다.

공식 RL 코드·MJCF·설정 출처: Pollen Robotics,
https://github.com/pollen-robotics/microduck_rl,
commit `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`.
Apache License 2.0 원문은 `Microduck-RL-LICENSE.txt`에 보존했습니다.
`evidence/config/`의 공식 설정 dump는 이 소스를 실행해 얻었으며, 로컬 adapter의
설정 변경은 각 실제 작업의 `env.yaml`/`agent.yaml`에 따로 기록합니다.

해당 저장소의 지정된 STL 자산은 Pollen Robotics의 CC BY-NC-SA 4.0입니다.
https://creativecommons.org/licenses/by-nc-sa/4.0/
원문의 `LICENSE-MODELS.md`가 적용 범위를 정합니다. 기존 Python overlay는 모델을 포함하지 않고 원저장소에서 받습니다.
8단계 브라우저 자산에는 원본을 컴파일·직렬화한 파생 모델을 CC BY-NC-SA 4.0으로
포함합니다. 출처·원 커밋·라이선스 링크·변환 사실을 자산 README, manifest, 화면에 표시하며
모델을 단순화하지 않았습니다. 비상업적 이용과 동일 조건 공유가 적용됩니다.

3D Viewer는 실행 시 공식 MuJoCo 모델에서 전체 visual mesh 좌표/indices를 추출해 저장합니다. 이 파생 geometry에는 CC BY-NC-SA 4.0, 저작자·원본 URL·커밋·변환 내용을
manifest에 명시하고 UI에도 표시합니다. MuJoCo 컴파일 좌표를 직렬화하고 Three.js에서
표시용 normal을 계산하며 mesh를 decimation하지 않습니다. 기존 Python overlay ZIP은 geometry/pose/ONNX를 포함하지 않습니다.
브라우저 배포에는 실제 geometry만 포함하고 학습·평가 pose나 ONNX를 미리 넣지 않습니다.

MuJoCo/mjlab/Warp/rsl_rl/BAM 등 설치 패키지의 라이선스는 각 원배포에 유지됩니다.
Arena/Workshop 코드는 이 변경에 복사하지 않았습니다.

13단계의 `microduck-browser/state-rewards.mjs`는 선택한 Microduck RL과 **MjLab Developers,
mjlab 1.3.0**의 Apache-2.0 보상 수식을 JavaScript 배열 계산으로 이식했습니다.
MjLab 출처: https://github.com/mujocolab/mjlab/tree/v1.3.0 . 원문 라이선스는
`MjLab-LICENSE.txt`에 보존합니다. 선택 함수와 실제 소스 파일 SHA-256, 기본값·가중치·
관절 선택은 `assets/microduck-browser/reward-profile.json`에 기록했습니다. 변경은
단일 plain 15-servo 모델의 수식 계산, 실제 MuJoCo cvel/sensor 입력과 브라우저 로깅입니다.
접촉/발 관련 함수와 passive backlash 모델을 이식했다고 주장하지 않습니다.

14단계의 `microduck-browser/contact-rewards.mjs`는 같은 mjlab1.3.0 ContactSensor의 공중/
접촉 시간 갱신과 feet_air_time/feet_slip/self_collision_cost, EntityData의 cvel→site
속도 변환을 단일 환경 JS로 이식했습니다. 원 함수/센서 source hash와 설정·mapping은
`contact-profile.json`에 기록합니다. 변경은 JS 배열과 float32 명시 처리, MuJoCo 실제
sensordata/cvel/site/subtree COM 입력, browser reset/진단 로깅입니다.

15단계의 `microduck-browser/height-rewards.mjs`는 같은 mjlab1.3.0의 terrain-height/ray
설정과 feet_clearance/feet_swing_height를 이식했습니다. 실제 MuJoCo ray의 scalar 결과,
검증된 단일 수평 plane, JS 배열/float32 계산과 sensor cache 시점을 사용합니다. 원본에
없는 episode reset peak 초기화를 adapter에 명시적으로 추가했습니다. 설정/원본hash/차이는
height-profile.json과 phase-15.md에 기록하며 기존 MjLab-LICENSE.txt를 유지합니다.

16단계 `microduck-browser/base-rewards.mjs`는 MjLab Developers/mjlab1.3.0의 기본4개
보상과 EntityData root-link 속도 변환을 JS로 이식합니다. 실제 파생값 시점을 보존하며
함수 source hash/객체 mapping은 base-profile.json에 기록합니다. 기존 MjLab-LICENSE.txt가
적용됩니다. 독립 JS PPO의 clamp 미분 수정은 PyTorch CPU autograd로 별도 대조한 자체 코드이며
공식 rsl_rl trainer 전체의 이식을 뜻하지 않습니다.

17단계 LocomotionAudit는 MyDesk의 읽기 전용 평가 분류입니다. 실제 접촉/ray/몸체 기록을
사용하며 임계값은 공식 Reward나 보행 제어기로 표시하지 않습니다. v7의 공식 모델/BAM/15개
보상 출처와 라이선스는 v6와 같고, 초기 탐색·rollout 선택은 별도 실험 설정입니다.

20단계 개발용 `critic-inputs.mjs`는 mjlab1.3.0의 critic 관측 변환과 Microduck RL의
nonfinite safe wrapper를 단일 MuJoCo CPU 환경의 JS 배열로 이식합니다. 원 함수/파일 해시는
`tests/fixtures/microduck-critic-reference.json`에 기록합니다. 기존 Apache-2.0 고지를 유지합니다.
`critic-ppo.mjs`의 critic 정규화는 rsl_rl5.0.1 EmpiricalNormalization의 수식을 JS로 이식했고
per-sample CPU float64/float32-rate 갱신을 대조했습니다. Copyright(c)2021-2026 ETH Zurich/
NVIDIA CORPORATION; Copyright(c)2020 Preferred Networks, Inc. BSD-3-Clause 원문은
`RSL-RL-LICENSE.txt`에 보존합니다. 독립 MyDesk PPO에 별도 critic 입력/상태를 연결한 실험이며
원본 rsl_rl 전체 알고리즘이나 공식 critic 관측 순서·지연·randomization의 이식은 아닙니다.
