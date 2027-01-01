# 16단계: 기본 보상·PPO 수치 감사와 조건 분리 실험

## 확인된 원인과 수정 범위

공식 source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`와 실제 mjlab1.3.0의 기본 보상4개를
CPU에서 실행해 비교했습니다. **동일한 입력에서 기존 네 함수의 수식은 맞았습니다.**
128개 입력의 최대오차는 linear5.43e-20, angular2.78e-17, upright3.47e-18,
action_rate1.43e-14입니다. 선형 보상은 z속도도, 각속도 보상은 xy도 포함하는 선정 소스가
기준이며 다른 버전의 일반적인 설명으로 바꾸지 않았습니다.

차이는 입력 시점/프레임이었습니다. 공식 reward manager는 마지막 physics substep의
integration 이전 파생값(cvel/xpos/xquat)을 사용합니다. 기존 브라우저는 integration 이후
qpos/qvel을 사용했습니다. v6는 실제 root-link/body 원점의 cvel→world 속도→body 축 변환과
upright body quaternion을 사용합니다. inertial COM과 link 원점을 구분합니다. action_rate는
기존과 같은 raw action/이전 action입니다. model/mesh/질량/관성/접촉/관측65/행동15는 유지합니다.

Native8개 실제 상태와 WASM의 root-link 입력 최대오차8.89e-16, 네 보상1.12e-16입니다.
실제48-step HOME 물리 시험에서 기존/공식 시점 raw 보상 차이는 최대0.23590이었습니다.
이는 고정 물리 입력 진단이며 보행 정책이나 낙상 원인의 완전한 설명이 아닙니다.

## 실제 PPO gradient 오류

`exp(clamp(logRatio, −30, 30))`를 쓰면서 기존 수동 gradient는 clamp 바깥에서도
미분값을 흘렸습니다. 손실은 제한된 값인데 gradient는 그 손실의 미분과 달랐습니다.
v6는 clamp 바깥 gradient를0으로 하여 정의한 손실의 PyTorch autograd와 맞춥니다.
극단 확률비를 강제로 만든 수치 fixture에서3회 update 후 기존 actor 최대오차0.00678018,
log-std0.00695275가 재현됐고 수정 후 actor5.56e-17/log-std0입니다.

일반 입력에서는 기존/수정 actor 모두5.56e-17 이내로 일치했습니다. GAE의 종료/timeout,
ELU 다층 신경망/Gaussian/clipped policy loss/entropy/critic loss, 세 Adam group의 모멘트와
bias correction을 동일한 CPU float64 입력·mini-batch 순서로 대조했습니다. Welford 정규화는
64개 관측에서 Torch population variance와 최대1.23e-14 차이였습니다.

이것은 **정의한 독립 JS PPO 수학의 감사**입니다. rsl_rl 전체 trainer와 같다는 주장은
아닙니다. 공유 Welford/clip10·epsilon1e-6, population advantage normalization, group별
norm1 clipping과 개별 optimizer, 축소 rollout/epoch, 관측/critic/noise 차이가 남습니다.
수치 fixture는 학습 성과나 실제 로봇 궤적이 아닙니다. oracle은 CPU Torch autograd/Adam을
실제 실행해 만들며 모델 가중치 초기값은 JS와 동일하게 주어 초기화 차이를 분리합니다.

## 3 Seed 교차 실험: 어떤 변경이 영향을 주었나

실제 WASM/BAM/PPO에서 Seed1/2/3, 각각12 update/288 환경 step/Adam24로 다섯 조건을
실행했습니다. 환경 reset은 canonical 하나이며 Seed는 NN 초기화/행동 난수에 적용합니다.
다양한 물리 초기조건 평가나 장시간 수렴 시험이 아닙니다. 독립 평가 최대5초,
정책/normalizer hash 불변을 확인합니다. 원자료는 `evidence/phase-16/ablation.json`입니다.

| 조건 | 학습률 | Seed1 낙상 시간(s) | Seed2 | Seed3 |
|---|---:|---:|---:|---:|
| 기존v5 | 0.001 | 0.96 | 0.78 | 0.76 |
| gradient만 수정 | 0.001 | 0.96 | 0.78 | 0.76 |
| 기본 보상 입력만 수정 | 0.001 | 0.96 | 1.00 | 0.72 |
| 두 수정 모두 | 0.001 | 0.96 | 1.00 | 0.72 |
| 두 수정 모두 | 0.0001 | 2.56 | 1.52 | 2.46 |

모든15개 조건에서 확률비 clamp 횟수는0이었습니다. gradient 수정 유무가 같은 평가를
냈으며 **발견한 극단값 오류를 이 시험의 낙상 원인으로 단정할 수 없습니다.**
기본 보상 시점 수정만으로도 결과가 조금 달라졌지만 보행을 얻지는 못했습니다.

학습률을 낮춘 조건의 logRatio 변화 폭은 약0.19~0.32로, 같은 조건0.001의 약3.30~5.36보다
작았습니다. 낮은 학습률의 몸체 전진속도 MAE는0.10015/0.10015/0.10086m/s입니다.
낙상까지 시간은 늘었지만 **전부5초 전에 넘어졌으며 보행 성공은 미달**입니다.
단순 이동 거리/air_time 보상이나 짧은 유지 시간을 보행 습득으로 처리하지 않습니다.

## 새 학습 기본v6와 저장 호환

수학 오류를 고친 `audit-v6`를 새 학습 기본으로 사용합니다. 측정된 시작값으로 학습률
0.0001을 제안하며 UI에서1e-6~0.01 범위로 수정할 수 있습니다. 프로필을 고르면 초기
학습률을 채웁니다(v6 0.0001, 이전 프로필0.001). 이는 공식 기본값이나 수렴 보장이 아닙니다.
재개는 화면의 새 학습률 대신 저장한 checkpoint의 optimizer/학습률을 유지합니다.

기존v1~v5는 계약·identity·gradient 동작을 그대로 보존해 재현/재개합니다. v6는 별도
`browser-audit-v6:...` identity와 source mapping/수정 알고리즘 계약으로 구분합니다.
이전 정책을 옮기려면 명시적 warm start를 쓰며 actor/log-std/normalizer만 복사하고
바뀐 보상에 맞춰 critic/Adam/counter/RNG를 새로 시작합니다.

15개 활성 보상과 v5의 실제 terrain ray/센서 cache·명시적 peak reset을 유지합니다.
공식 전체 환경/PT/ONNX/Workshop/실물 호환은 아닙니다. Worker 재시작은 기존처럼
canonical 물리/센서 상태에서 정책·optimizer를 재개하며 물리 snapshot 복원은 아닙니다.
상세 패널에 실제 저장 학습률·확률비 제한 횟수·최대|logRatio|를 추가했습니다.
폴드 내부 화면의 메인 한눈 배치는 유지합니다. 값이 없던 옛 로그는 N/A입니다.

## 통합 검증과 추가1,152-step 평가

v1 48-step/v2 288-step/v3 120-step/v4 1,152-step/v5 1,152-step hash를 이전과 정확히
재현했습니다. 기존 알고리즘 분기를 유지하며 진단 필드는 checkpoint hash를 바꾸지 않습니다.
v6 실제48 update/1,152 step/Adam96에서15개 항목합=총보상, 가중치 변화/음수 비용,
47개 rollout 경계 연속성을 확인했습니다. v6 backup을 새 컨텍스트에서 불러와
1,176 step/Adam98·저장된 학습률0.0001로 이어갔습니다. 물리는 초기화하며 재시작1회를 기록합니다.

Seed1/학습률0.0001의1,152-step 정책은 목표5초 독립 평가에서 **2.68초에 낙상**했습니다.
초기는1.02초였습니다. 경로 길이0.11980m, 평균 속력0.04470m/s, 몸체 전진속도 MAE0.10270m/s,
air_time 기여도0입니다. 낙상까지 시간은 늘었지만 속도 추종/걸음 형성을 얻지 못했습니다.
대체로 제자리 유지에 가까운 결과이며 **보행 성공은 여전히 미달**입니다.
평가 Reward5.7750→21.0841 증가만으로 성공 처리하지 않습니다. 원자료는 `audit-ui.json`입니다.

별도 재개 시험에서 화면의 새 프로필을v2/학습률0.001로 바꾼 뒤 이어서 학습해도,
저장한v6/0.0001이 유지되고1,176 step/Adam98로 이어짐을 확인했습니다
(`resume-learning-rate.json`). 새 학습 설정이 기존 optimizer를 조용히 바꾸지 않습니다.

CPU 기준의 root-link 속도는 `mjOBJ_XBODY` 원점을 사용합니다. inertial COM의
`mjOBJ_BODY`와 구분하여 공식 EntityData의 link 속도와 대조했습니다.

새 기본v6/0.0001의 전체 UI 회귀도48→72 step/Adam4→6, 오프라인 새로고침·재개,
14,657,529-byte gzip 저장/가져오기, 독립 평가3D, 정상/강제 중단과 기기 보고서로 통과했습니다
(`ui.json`). 8개 CSS viewport(720×720/840×540 등)의 한눈 배치와 패널/메뉴 접근도
유지했습니다(`layout.json`). 실기기 Fold8 검증으로 해석하지 않습니다.

Base metadata CPU 재생성의 byte-for-byte 일치도 확인했습니다. 격리 시험 서버에서
새 기본v6/0.0001로 실제48 step/Adam4와 actor 변화를 확인했고(`trial-runtime.json`),
새 module/metadata200과 개발용 probe/fixture·private 경로/학습 API404를 loopback와
비루프백에서 확인했습니다(`trial-http.json`). main/GitHub Pages는 병합하지 않고 초안 PR과
본인 전용 시험 주소에만 반영합니다.

## 재현

개발자 전용이며 휴대폰에 Python/Linux를 설치하는 절차가 아닙니다.

```sh
node tools/microduck_browser/make_ppo_audit.mjs
.microduck-validation/.venv/bin/python tools/microduck_browser/audit_ppo.py
.microduck-validation/.venv/bin/python tools/microduck_browser/export_base_reference.py
node --test tests/microduck-ppo-autograd.test.mjs tests/microduck-base-rewards.test.mjs
python scripts/verify-microduck-continuous.py --suite audit
python scripts/verify-microduck-continuous.py --suite audit-ui
```

`base-profile.json`만 재생성할 때는 exporter의 `--metadata-only`를 사용하며 bundle이 호출합니다.
개발용 교차 실험/fixture는 시험 서버에 배포하지 않습니다. 모든 실제 검증은 Linux Chromium과
native CPU이며 Fold8 실기기 성능·발열·절전은 미검증입니다. 장시간/다중 물리 초기조건,
critic/관측·정규화의 공식 trainer 정합성, CPU2/4/8, GitHub 실제 자산 첨부/재다운로드 및
정식 main 반영은 별도 검증입니다.
