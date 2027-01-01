# 12단계: 연속 rollout과 명시적인 프로필 호환

## 변경 이유

기존 v1 브라우저 smoke는 매 24 control step(0.48초)에 환경을 초기화했습니다. 이 경계는
PPO batch 수집 길이이며 실제 episode 종료가 아닙니다. 그래서 긴 episode를 학습할 수
없었고, 보행 성능 평가와 구분해야 했습니다. 새 기본 프로필 `continuous-v2`는 PPO update
사이에서도 물리 상태·BAM 지연 큐/이전 torque·관측 이력·episode 보상을 유지합니다.
넘어짐, 추가 평지 범위 제한, episode 한도에서만 reset합니다. 비정상 물리는 오류로 중단합니다.

공식 task `Mjlab-Velocity-Flat-MicroDuck`의 실제 `episode_length_s`는 **20.0초**입니다.
고정 source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`를 읽는 CPU 설정 함수를 실행해
확인했고 기존 공식 설정 dump도 같은 값입니다. `training-profiles.json`에 원 커밋,
설정 dump SHA-256, task와 값을 기록했습니다. 개발용 `export_profiles.py`로 재생성합니다.
model/MuJoCo binary, timestep0.005초, 4 substep, 65 observation/15 action과 실제 BAM
계산은 유지합니다. **공식 전체 환경을 이식한 것은 아니며 보상은 여전히 4개입니다.**

## 호환·warm start·저장

- 기존 `legacy-smoke-v1`과 `browser-smoke-v1:...` identity는 그대로 유지합니다.
  과거 checkpoint를 이어서 학습하면 새 프로필 선택값과 관계없이 원래 프로필을 사용합니다.
- 새 연속 프로필은 `browser-continuous-v2:...` identity와 20초/rollout-reset=false 계약으로
  구분합니다. 다른 계약을 optimizer 포함 full resume으로 몰래 불러오지 않습니다.
- 모델 패널의 `선택 정책으로 v2 새 학습`은 **warm start**입니다. 검증된 동일 관측/행동
  구조의 actor/critic/log-std와 normalizer만 복사하고, Adam/counters/RNG는 새로 만듭니다.
  원래 run/hash를 lineage로 남기고 기존 run을 덮어쓰지 않습니다.
- 현재 checkpoint는 신경망/optimizer/normalizer/RNG를 보관합니다. **MuJoCo 전체 물리 상태는
  저장하지 않으므로 중단·새 Worker 재개 시 초기 자세에서 시작합니다.** 실행 중 rollout
  사이의 연속성과 프로세스 재시작의 물리 연속성을 혼동하지 않습니다. 재개 reset 횟수를
  보관하고, 중단된 미완료 episode를 완료/낙상 통계로 집계하지 않습니다.
- episode 보상/길이/낙상/범위 이탈/timeout은 현재 Worker 실행 세션 기준이며 여러 rollout에
  걸쳐 누적합니다. 완료 episode가 없으면 평균은 N/A입니다. 타임아웃의 nextValue는 reset
  이전 마지막 관측에서 계산하고 실제 종료와 timeout의 GAE 처리를 구분합니다.

rollout마다 실제 qpos/qvel/ctrl, BAM 이전 torque·queue, 이전 action/속도 관측, 마찰/댐핑,
물리 time, control/reset counter의 fingerprint를 저장합니다. PPO update가 이 상태를
변경하지 않았는지 확인하고, 다음 rollout 시작 hash/counter와 비교합니다. 이 기록은
미리 만든 좌표나 애니메이션이 아닙니다. UI의 학습 조작·그래프·3D 한눈 배치는 유지하고
새 프로필/평가 시간은 설정 패널에, warm start는 모델 패널에 넣었습니다.

## 독립 평가

v2는 기본 최대5초, 설정으로1~20초를 요청할 수 있습니다. 실제 낙상/범위/episode 종료 시
일찍 끝나며 실제 duration과 종료 사유를 저장합니다. v1은 기존 환경 한도1초를 유지합니다.
정책/normalizer가 평가 전후 바뀌지 않았는지 hash를 검사합니다. 단일 canonical 초기조건
평가이며 다양한 seed/초기조건 평가 완료를 뜻하지 않습니다. 학습 Seed는 NN 초기화·action
난수에 적용하며 환경 reset은 고정 상태입니다.

v2의 전진 추종 오차는 명령과 같은 **몸체 축** 속도를 사용하고 `body-forward-v2` 지표
버전을 기록합니다. 이전 기록의 world-x 오차는 그대로 두며 축/프로필을 표시합니다.
수평 순이동과 실제 누적 경로 길이를 따로 저장합니다. v2 평균 속력은 경로 길이/실제 시간,
v1 기록의 기존 정의는 유지합니다. 다른 지표 버전·프로필·horizon의 Reward를 단순 비교하지
않습니다. 3D는 저장된 독립 평가 trace이며 실시간 학습 장면이 아닙니다.

## 실제 검증

Linux Chromium에서 실제 WASM/BAM/PPO/IndexedDB를 사용했습니다. 원본 결과는
`evidence/phase-12/continuous.json`, `ui.json`에 있습니다.

- v1 48-step hash `c30f7750…`와 재개72-step hash `6b3a99e6…`를 이전 단계와 정확히 재현.
  새 화면 기본값이 v2여도 v1 재개가 유지됨을 확인했습니다.
- v1→v2 warm start의 초기 weights/log-std/normalizer 배열이 원본과 동일하고 Adam0,
  step0임을 확인. 새 run에서 실제 PPO update 후24 step/Adam2, 원본 hash 보존.
- v2 실제12 update/288 step/Adam24. **11개 rollout 경계**의 끝/시작 state hash와 reset
  counter가 일치했습니다. 첫 경계 뒤 실제 물리 time은0.48초로 이어졌습니다.
- 실제 낙상 episode 길이39/44/63/53/65 step. 초기 reset1+낙상5=총6회로, rollout 경계를
  이유로 reset하지 않았습니다. 마지막 미완료 episode24 step은 평균에 포함하지 않았습니다.
- v2 backup을 새 컨텍스트에서 불러온 뒤 실제 추가 update로312 step/Adam26. optimizer는
  이어지고 물리 time은0에서 시작하며 `physicsResumeResets=1`로 기록했습니다.
- 실제 MuJoCo의 짧은 timeout fixture(검사용0.08초)에서4 control step 후 truncated=true,
  terminated=false와 reset 후 counter/time0을 확인했습니다. **프로덕션20초 동안 버틴
  정책을 검증한 것은 아닙니다.** fixture는 별도 developer Worker이며 시험 서비스에
  배포하지 않습니다. 메인 화면 CSP를 완화하지 않았습니다.
- 기본 v2 화면의 실제48→72 step, 오프라인 재개·저장/가져오기·독립 평가·정상/강제 중단·
  기기 보고서 회귀 검증 통과. 컴포넌트 profile/collector4개, PPO5개, 패키지3개, 메뉴6개 통과.

추가 회귀 결과: v2의72-step 정책으로 만든14,596,253-byte 패키지를 새 브라우저에서
확인표와 함께 검증/복원하고 실제96 step/Adam8까지 이어갔습니다. 한 바이트 손상 거부와
원래 run 보존도 확인했습니다(`backups.json`). 720×720/840×540 등을 포함한8개 viewport의
무스크롤 배치와 패널 접근도 유지됐습니다(`layout.json`). native 설정 exporter를 다시 실행해
`training-profiles.json`이 byte-for-byte 동일하게 재생성되는 것도 확인했습니다.

### 288-step 정책의 독립 평가: 목표5초

| 지표 | 초기 정책 | 288-step 정책 |
|---|---:|---:|
| 실제 종료 시간(s) | 1.10 | 1.02 |
| 종료 사유 | 낙상 | 낙상 |
| 수평 순이동(m) | 0.11133 | 0.11225 |
| 수평 경로 길이(m) | 0.11398 | 0.11961 |
| 몸체 전진 속도 MAE(m/s) | 0.09410 | 0.23085 |
| 평가 Reward | 3.37614 | 3.50011 |

Reward는 조금 올랐지만 더 일찍 넘어졌고 속도 오차도 커졌습니다. **보행 성능은 미달**입니다.
288 step은 시뮬레이션5.76초에 해당하는 짧은 smoke이며 수렴 실험이 아닙니다. 이번에
제거한 강제 reset 이외의 원인을 확정할 자료는 부족합니다. 13개 보상이 비활성화된 환경,
한 초기조건, 매우 짧은 데이터, actuator/noise·normalizer·PPO 차이는 남은 검증 요소입니다.
현재4개 보상의 이론적 정지·정자세 상태에서도 속도 추종 항은 exp(-0.1)≈0.9048이므로
정지에 높은 보상을 줄 수 있습니다. 이는 함수 형태의 분석이며 실제 원인으로 확정하지
않습니다. 공식 보상 항목의 이식과 동일 조건 장시간 평가가 후속 작업입니다.

## 재현과 제공 범위

개발자 검증 명령(휴대폰 설치/실행 명령 아님):

```sh
python scripts/verify-microduck-continuous.py
MICRODUCK_EVIDENCE_DIR=docs/microduck/evidence/phase-12 python scripts/verify-microduck-browser-ui.py
MICRODUCK_BACKUP_EVIDENCE_DIR=docs/microduck/evidence/phase-12 python scripts/verify-microduck-continuous.py --suite backups
MICRODUCK_LAYOUT_EVIDENCE_DIR=docs/microduck/evidence/phase-12 python scripts/verify-microduck-continuous.py --suite layout
```

신·구 프로필을 혼동하지 않도록 기존 identity는 바꾸지 않습니다.
기존 저장 데이터와 한눈 대시보드를 보존하며 시험 주소에만 반영합니다. main/정식 홈페이지
병합은 하지 않습니다. 실제 Fold8 성능·발열·절전, GitHub 실제 자산 첨부/재다운로드,
공식 전체 보상, CPU2/4/8 환경 성능, 장시간 유의미한 보행 성능은 여전히 미검증입니다.
