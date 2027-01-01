# 20단계: critic 추가 관측·별도 정규화 검증

## 무엇을 바꿨나

actor 관측65D/정규화/NN 구조와15개 보상·가중치/목표속도0.1m/s를 고정하고 critic만 비교합니다.
actor 가중치는 실제 PPO로 계속 학습합니다. 모델/MJCF/mesh/질량/관성/접촉/BAM,
MuJoCo3.10.0 CPU WASM,물리0.005초×4=제어0.02초도 동일합니다.
source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`/native mjlab1.3.0을 사용했습니다.

- baseline: 기존v6 공유65D normalizer/critic, 초기 Gaussian std1.0.
- split-native: actor는 기존 그대로, critic만 별도65D source식 normalizer 사용.
- privileged-native: split-native에 실제 critic-only15개 입력을 추가한80D adapter.

각각 Seed1/2/3,2,304 control step/96 PPO update/Adam192,총20,736 학습 control step입니다.
lr0.0001/rollout24/mini-batch12/epoch1/std 초기값1.0을 모두 고정합니다.
19단계의std1.0 조건을 기준으로 사용합니다. 아직 홈페이지 기본std0.1을 변경한 것은 아닙니다.
초기 actor/기존 critic 가중치·정책 RNG를 같게 유지합니다.80D critic의 추가15열은0으로
시작하고 나머지 층/65개 입력 가중치를 복사합니다. 공식 전체 NN 초기화와 같다는 뜻은 아닙니다.

## 원본 입력 대조와 adapter 차이

선정 공식 critic-only 함수의 입력/단위는 다음과 같습니다.

| 항목 | 차원 | 실제 변환/단위 |
|---|---:|---|
| base_lin_vel | 3 | root-link 원점 선속도를 몸체 좌표로 변환,m/s |
| foot_height | 2 | 공식 발 site/terrain ray clearance,m |
| foot_air_time | 2 | 실제 contact clock의 공중 시간,s |
| foot_contact | 2 | found>0을0/1로 변환 |
| foot_contact_forces | 6 | 발 좌/우 xyz force에sign(x)·log1p(abs(x)); raw force N |

원본 safe wrapper는 높이/공중시간/힘의 NaN/±Inf를0으로 처리합니다. 같은 입력64cases와
별도 nonfinite case를 실제 source 함수에 전달해 JS와 비교했습니다. 최대오차4.44e-16입니다.
수치 fixture는 단위 검사이며 가상의 학습/보행 수치로 사용하지 않습니다.

실제 native/WASM MuJoCo 고정 물리 상태 대조도 수행합니다. root 속도8상태 최대오차
5.55e-17,contact/force8상태3.55e-15,terrain ray12상태2.98e-8m입니다.
발 높이 오차는15단계의 float32 native ray 검증과 정확히 같으며 기존2e-6m 허용 기준을
유지합니다. read-only critic sensing이 물리 fingerprint를 바꾸지 않음을 확인합니다.

80D adapter 순서는 **[기존actor65,linear3,height2,air2,contact2,signed-log-force6]**입니다.
공식 critic은 base_lin_vel이 맨 앞이고 발 항목이 명령 사이에 들어갑니다. 원본 순서는 fixture와
`source-oracle.json`에 기록했습니다. 이 adapter는 공식 full critic의 순서/전체 관측이 아닙니다.
기존65D 부분도 actor 기준 IMU/관절 속도 지연·고정 명령을 유지합니다. 공식 critic의 현재
joint velocity/별도 IMU 경로/noise·randomization과 차이가 남습니다.

추가 입력은 제어 후 `mj_forward`로 갱신한 derived fields/실제 ray/센서 값에서 읽습니다.
air는 실제 physics substep contact clock을 사용하고 reset에서0으로 초기화합니다.
이것은 기존 reward의 직전 sense 높이 cache와 구분한 **관측 시점**입니다. 네이티브 manager
전체의 동적 cache/관측 시점까지 같다고 주장하지 않습니다. 평평한 검증 지면만 지원합니다.

## 정규화 수치와 PPO 유지

critic source식은 `(x-mean)/(sqrt(population variance)+0.01)`이며 출력 clipping은 없습니다.
로컬 rsl_rl의 실제 per-sample CPU update를 대조했습니다. count로 만든 갱신 비율이float32라는
원본 동작도 반영합니다.64개 입력의 최대오차5.55e-17입니다. 실제 공식 대규모 batch update와
동일한 샘플 배치/스케줄을 재현했다는 뜻은 아닙니다. actor는 기존 Welford/epsilon1e-6/±10을 유지합니다.

PPO의 critic forward 입력만 저장한 criticObs로 바꾸고 GAE/종료·timeout bootstrap/actor Gaussian/
확률비 clipping/entropy/세 optimizer/group norm 등은 유지합니다. 분리만 하고 기존 수식을
그대로 쓴 split-legacy 통제 단위 검사에서는 actor/critic/Adam/RNG/checkpoint hash가 기존
PPO와3 update 동안 정확히 같습니다(추가 상태를 제외한 기존 hash 대상 값 비교). 다른 입력/normalizer가 실제로 들어간 경우만 값이 달라집니다.
전체 rsl_rl의 clipped value loss/5epoch/adaptive lr/privileged observation 이식은 아닙니다.

## 저장과 재현

개발용 도구에만 `CriticPPO`를 추가하고 production BrowserPPO/environment/UI/SW는 변경하지
않았습니다. 현재 홈페이지 v1~v7 checkpoint 재개/옵션/기본값/기존 저장 DB는 그대로입니다.

실제 가중치/Adam/RNG와 actor·critic 각각의normalizer mean/variance/count/formula를
`.microduck-validation/phase-20/checkpoints/`에 gzip으로 보존합니다.
`mydesk-developer-critic-ablation-v1` 개발용 파일이며 홈페이지 가져오기/PT/ONNX가 아닙니다.
추가 normalizer 상태까지 포함한 별도 checkpoint hash와mode/차원을 검사해 혼합 복원을 막습니다.
기존 기본 checkpoint hash 수식은 변경하지 않았습니다. 잘못된 mode/variance는 상태 변경 전에
거부합니다. 단위 검사에서는 복원 후 다음 PPO update까지 원본과 정확히 일치합니다.
실험에서는 실제 gzip 재읽기/정책·optimizer 복원과 독립 평가 결과 일치도 확인합니다.
물리/센서 snapshot 복원이 아니라 canonical reset에서의 정책 평가입니다.

```sh
.microduck-validation/.venv/bin/python tools/microduck_browser/export_critic_reference.py
node tests/microduck-critic.test.mjs
python scripts/verify-microduck-continuous.py --suite critic-ablation
python tools/microduck_browser/summarize_critic_ablation.py
```

개발자 명령이며 휴대폰 설치 절차가 아닙니다. 모든 학습 측정은 Linux Chromium CPU이고
Fold8 실기기/2·4·8 병렬/장시간 수렴/다중 물리 초기조건 성공률은 미검증입니다.
초기·중간1,152·최종 평가를 별도 물리 인스턴스에서 수행하고 정책/정규화 hash 불변을 확인합니다.

## 실측 결과

| 조건 | Seed1 최종 평가(s) | Seed2 | Seed3 | 최종 조건 충족 착지/교대 |
|---|---:|---:|---:|---|
| baseline 공유65D | 1.60 낙상 | 5.00 비낙상 | 5.00 비낙상 | 모두0/0 |
| 별도65D source식 정규화 | 2.24 낙상 | 2.92 낙상 | 5.00 비낙상 | 모두0/0 |
| 추가80D+별도 정규화 | 2.08 낙상 | 4.52 낙상 | 5.00 비낙상 | 모두0/0 |

추가80D 조건의 최종 upright-prefix 전진속도는0.02191/0.01035/0.002366m/s였습니다.
목표0.1m/s에 이르지 못했고 평균 정책의 조건 충족 착지/교대는 전 조건0입니다.
5초 비낙상을 보행 성공으로 취급하지 않습니다. 한 Seed의 낙상 시간이 늘었다는 이유로
추가 관측/정규화가 전체적으로 개선됐다고 결론 내리지 않습니다.

탐색 중 완료 episode prefix의 착지/교대 합은 baseline41/32/38회·6/2/7회,
별도65D36/37/39회·6/5/7회,추가80D41/37/35회·6/6/4회였습니다.
Gaussian 탐색에서 접촉 전환은 방문하지만 최종 평균 정책에 반복 보행으로 정착하지 않았습니다.
각 숫자는 episode 합이며 연속 걸음이나 물리 초기조건별 성공률이 아닙니다.

기준 세 Seed의 SHA는19단계std1.0 결과와 정확히 같습니다. 추가 normalizer는 각2,304개
실제 학습 샘플을 처리했고,0으로 시작한 추가 입력 가중치의 최대 절대값은
Seed별0.007273/0.005749/0.006182로 실제 갱신됐습니다. 단순히 입력 차원만 표시한 것은 아닙니다.
PPO ratio clamp는 전 조건0입니다. 실제9개 checkpoint gzip 총97,669,366bytes를 로컬에 보존했고
재읽기/normalizer·optimizer 복원/hash/복원 평균 정책 평가 일치를 통과했습니다.
GitHub에는 코드·설정·검증·hash 보고서를 저장하고 실제 archive는 업로드하지 않았습니다.

## 결론과 후속 범위

이 예산에서는 별도 정규화와 critic-only 관측 추가만으로 전진 보행을 얻지 못했습니다.
따라서 추가80D를 검증된 보행 기본값으로 제공하지 않으며 홈페이지의 기본v6/실험용v7을 유지합니다.
이번 검증은 critic 입력의 실제 연결과 계산·저장·복원,짧은 학습 반응을 확인한 것입니다.
장시간 효과/보편적인 실패 원인/충분한 학습량을 입증한 것은 아닙니다.

후속은 조건을 계속 늘리기보다 고정 설정으로 학습량을 늘린 bounded trial과 주기적 독립 평가를
수행해 개선 추세를 확인하는 것입니다. 공식 학습 레시피의 전체 critic·value clipping·batch·
adaptive lr·noise 차이는 남아 있으므로 짧은 예산의 결과만으로 수렴 가능성을 확정하지 않습니다.
실제 Fold8 처리량/발열/절전·실용적 학습 시간을 먼저 실측해야 장시간 운영 계획을 정할 수 있습니다.

기존 MyDesk 기능/메뉴/robotdog/Python 서비스/저장 DB와 무스크롤 배치는 수정하지 않았습니다.
main/정식 홈페이지는 변경하지 않았습니다. source oracle/critic/PPO/autograd/profile 검사,
syntax/diff 검사를 통과했습니다. 최신 실측은 `evidence/phase-20/critic-ablation.json`,
요약 `critic-summary.json`,함수 대조 `source-oracle.json`,로컬 archive 증거 `checkpoint-manifest.json`입니다.

격리 trial HTML/새 보고서/라이선스200,개발 실험·critic 코드·fixture·실제 체크포인트·API404를
loopback/비루프백에서 확인했습니다(`trial-http.json`). 원본 모델 archive는 서버에 제공하지 않습니다.
