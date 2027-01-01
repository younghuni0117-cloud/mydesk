# 13단계: 공식 상태 보상 6개 추가 및 항목별 검증

## 제공 범위

설정에서 선택하는 `extended-v3`는 기존4개 보상에 공식 소스의6개 상태 기반 함수를
추가합니다. 기본값은 `continuous-v2`로 유지합니다. 공식 전체 보행 환경이나 Workshop
엔진을 그대로 실행하는 경로가 아니라, 공식 모델/MuJoCo CPU WASM/BAM을 사용하는
독립 JavaScript PPO 경로입니다. 설치 없이 기기 Worker에서 계산하며 모델·관측65개·
행동15개·물리0.005초×4·20초 episode 한도는 v2와 같습니다.

공식 Microduck RL commit `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`와 실제 설치된
**mjlab 1.3.0**의 함수·기본값·선택자를 CPU Python 환경에서 실행해 읽었습니다.
`reward-profile.json`에 원본 파일 hash, 파라미터, 관절·sensor/body mapping을 보관하며
원본 모델을 바꾸지 않았습니다. `export_reward_reference.py`는 source HEAD와 CPU Torch를
검증합니다. 개발용 Python 환경이며 휴대폰에 설치할 필요가 없습니다.

| 추가 항목 | 공식 weight | 원시 함수와 입력 |
|---|---:|---|
| pose | +1 | 실제 선택된 다리10관절의 기준 자세 오차, 명령 속도별 분산을 사용한 지수값 |
| body_ang_vel | −0.05 | trunk의 world-frame 각속도 x/y 제곱합, (rad/s)² |
| dof_pos_limits | −1 | 실제 soft limit(비율0.9) 바깥 거리합(rad), head_yaw 제외14관절 |
| mouth_tracking | +1 | 입 명령 대비 Gaussian 혼합, std0.15/0.035, fine weight0.5 |
| head_pose_tracking | +2 | 실제 neck_pitch/head_pitch/head_yaw/head_roll의 Gaussian 평균, std0.5 |
| angular_momentum | −0.02 | 실제 `robot/root_angmom` sensor의 벡터 제곱합, (kg·m²/s)² |

보상 기여도는 원시 함수값×weight×제어주기0.02초입니다. 자세 보상의 분산은 실제
원본 float32 tensor를 제곱한 값까지 보존합니다. cvel은 local qvel로 대체하지 않습니다.
Native reward manager의 decimation 후 forward 이전 시점과 맞추어 cvel/sensordata의
한 physics substep 지연을 유지합니다. 원래4개 함수의 근사와 timing은 변경하지 않았으며,
따라서 전체 native trajectory/관측/보상의 완전한 일치를 주장하지 않습니다.

미이식7개는 air_time, foot_clearance, foot_swing_height, foot_slip, self_collisions,
body_pose_tracking, head_pose_bias입니다. 마지막2개는 선정 설정의 weight0입니다.
발 접촉·스윙 센서를 임의 값으로 만들어 채우지 않았습니다. plain15-servo 모델만 지원하며
passive backlash 모델은 대상이 아닙니다. [출처·라이선스](third-party/NOTICE.md)를 보존합니다.

## 저장·화면·호환

- v3는 `browser-rewards-v3:...` identity로 구분하며 보상 파라미터와 소스 hash도 계약에
  포함합니다. 기존 contract.json과 v1/v2 identity는 변경하지 않습니다.
- 재개는 저장한 프로필을 유지합니다. 모델 패널의 warm start는 설정에서 선택한 새 프로필로
  별도 작업을 만듭니다. 보상 구성이 달라지면 actor/log-std/normalizer만 복사하고 critic도
  새로 초기화합니다. 동일 보상 구성에서는 기존처럼 critic도 복사합니다. 어느 경우든
  optimizer/counter/RNG는 새로 시작하며 lineage에 복사 범위를 기록합니다.
- 상세·로그에 마지막 실제 rollout의 항목별 원시 평균/weight/가중 step 평균을 표시합니다.
  완료 episode 항목 합계와 독립 평가 항목 합계도 각각 기록합니다. 옛 로그에 값이 없으면
  N/A입니다. 서로 다른 보상의 총 Reward 절대값으로 성능을 비교하지 않습니다.
- 주요 지표/그래프/3D 배치를 유지하고 표는 상세 패널에서 스크롤합니다. 캐시는 shell.v6,
  기존 학습 DB와 모델 캐시는 유지합니다. 새 Worker에서 재개하면 신경망/optimizer를
  복원하지만 물리는 canonical 초기 자세에서 다시 시작합니다.

## 실제 수치 검증

모든 측정은 **Linux Chromium**입니다. 폴드8 CPU 처리량·발열·절전 검증을 뜻하지 않습니다.
원자료는 `evidence/phase-13/`에 보관합니다.

- 공식 Torch 함수128개 동일 입력과 JS 함수 대조: 최대 절대오차1.11×10⁻¹⁶.
  원시 비용≥0, 음수 weight의 기여도≤0도 검사했습니다. 이 입력 fixture는 학습 성과가 아닙니다.
- 기존 native BAM trajectory에서 뽑은8개 실제 물리 상태를 native/WASM에서 각각 forward:
  world cvel 오차0, angular momentum 최대오차1.36×10⁻²⁰, 새6개 보상 오차0.
  대조용 Worker/fixture는 시험 웹 서버에 배포하지 않습니다.
- 3초 고정 HOME target의 실제 물리 검사에서 모든 값은 finite였지만 **2.12초에 낙상**했습니다.
  이 검사는 학습하지 않은 일정 관절 목표값이며 보행 정책/규칙 기반 보행으로 제공하지 않습니다.
  낙상 뒤에도 관찰용으로3초까지 계산한 기록을 남겼으며 안정화 성공으로 처리하지 않았습니다.
- v1 48-step hash `c30f7750…`, v2 288-step hash `7628f4d4…`가 이전 단계와 완전히 일치.
- v2→v3 warm start에서 actor/normalizer 동일, critic 새 Seed 초기값, Adam0과 원본hash
  보존을 확인. 실제 추가 PPO24 step 및 별도 v3 5-update/120-step smoke를 통과했습니다.
- 아래 실험의 모든 update에서 actor가 실제 바뀌었고 항목 기여도 합=rollout Reward를
  오차10⁻¹² 이내로 확인했습니다. 평가는 정책/normalizer hash를 바꾸지 않았습니다.

v3의1,152-step 백업을 새 브라우저 컨텍스트에서 가져와 원본hash·Adam96을 복원했습니다.
실제 추가 update 후1,176 step/Adam98, 새 가중치hash와10개 항목 로그를 확인했고,
`physicsResumeResets=1`로 canonical 물리 재시작을 기록했습니다. 다양한 보상 프로필의
파일을 optimizer 포함 동일 계약 재개와 warm start로 구분합니다.

기본v2 전체 화면 회귀도 실제48→72 step, 오프라인 새로고침·재개,14,596,731-byte
백업 다운로드·가져오기, 정상 중단·강제 종료 후 저장hash 보존, 기기 보고서로 통과했습니다.
처음 동시 실행에서 다운로드 대기30초 제한을 넘겨 단독 재실행했고, 다운로드 대기 예산을
120초로 명시했습니다. 최초 실패를 성공 기록으로 덮어 해석하지 않습니다. 실제 오류가 없는
단독 검증 결과를 `ui.json`에 보관합니다. 8개 CSS viewport의 한눈 배치와 패널 접근도
통과했습니다(`layout.json`). 실기기 Fold8 결과는 아닙니다.

새 항목 로그가 포함된 기본v2 GitHub 수동 백업 경로도14,596,785-byte 패키지/확인표를
만들어 Blob 재저장 일치, 새 컨텍스트 복원, 한 바이트 손상 거부,72→96 step/Adam6→8을
통과했습니다(`backups.json`). 실제 GitHub 자산 업로드나 원격 재다운로드 검증은 아닙니다.

## 동일 예산 평가: 수렴·보행은 미달

Seed1, 각각48 PPO update/1,152 환경 step(시뮬레이션23.04초), Adam96, canonical
초기조건1개, 독립 평가 목표5초입니다. 낙상하면 일찍 종료합니다. 다양한 seed 평가나
장시간 수렴 실험이 아니며 Linux의 시험 실행 시간으로 휴대폰 ETA를 추정하지 않습니다.

| 조건 | 실제 평가 시간(s) | 수평 순이동(m) | 경로 길이(m) | 몸체 전진속도 MAE(m/s) | 결과 |
|---|---:|---:|---:|---:|---|
| 초기 정책(두 프로필 공통 동작) | 1.10 | 0.11133 | 0.11398 | 0.09410 | 낙상 |
| v2 1,152-step 정책 | 1.02 | 0.11454 | 0.12451 | 0.22926 | 낙상 |
| v3 1,152-step 정책 | 0.98 | 0.12567 | 0.13934 | 0.12982 | 낙상 |

완료 학습 episode는 v2 23개, v3 26개입니다. v3는 v2보다 속도 오차가 작았지만 초기
정책보다 크고 더 일찍 넘어졌습니다. **보행 성능 개선이나 성공을 확인하지 못했습니다.**
프로필별 평가 Reward는 v2 초기3.37614→학습2.89899, v3 초기6.36522→학습5.24754로
기록하되 서로 다른 척도임을 명시합니다. 짧은 데이터, 미이식 접촉 보상, 관측/noise/delay·
normalizer/PPO 차이가 남아 있으며 이번 자료만으로 낙상의 원인을 확정하지 않습니다.

## 재현

개발자 전용 명령이며 휴대폰 설치 명령이 아닙니다.

```sh
PYTHONPATH=. .microduck-validation/.venv/bin/python tools/microduck_browser/export_reward_reference.py
node --test tests/microduck-state-rewards.test.mjs tests/microduck-browser-profiles.test.mjs
python scripts/verify-microduck-continuous.py --suite rewards
MICRODUCK_EVIDENCE_DIR=docs/microduck/evidence/phase-13 python scripts/verify-microduck-browser-ui.py
MICRODUCK_LAYOUT_EVIDENCE_DIR=docs/microduck/evidence/phase-13 python scripts/verify-microduck-continuous.py --suite layout
```

격리 시험 서버에서도 v3 실제48 step/Adam4/10개 항목과 가중치 변화를 확인했습니다
(`trial-runtime.json`). loopback/비루프백의 새 모듈·라이선스200, 개발 fixture·개인 경로·
학습 API404를 확인했습니다(`trial-http.json`). 웹 서버는 정적 파일만 제공하며 CPU 계산은
브라우저 Worker에서 수행합니다.

이번 변경은 draft PR과 본인 전용 시험 페이지에만 제공합니다. 실제 폴드8 점검,
GitHub 자산 실제 첨부·재다운로드, 남은 접촉/보행 보상과 독립 다중 초기조건 평가,
장시간 보행 성능, CPU2/4/8 환경 비교는 후속 검증입니다. main 병합은 하지 않습니다.
