# 18단계: 속도 추종 보상 통제 비교와 관측 계약 감사

## 범위와 방법

17단계의 baseline을 고정하고 선형 속도 추종 보상 한 항목씩만 변경했습니다.
모델/MJCF/mesh/질량/관성/BAM/접촉/관측65D/행동15D/나머지14개 보상/PPO 수학은 동일합니다.
공식 선택 버전 source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`와 MuJoCo3.10.0 CPU WASM을
사용합니다. 미리 만든 걸음 궤적이나 규칙 제어는 없습니다. 이 단계는 개발용 실험이며
홈페이지 프로필/기본값/기존 작업 데이터와 저장 형식은 변경하지 않았습니다.

- baseline: linear weight2, std√0.1 ≈0.316228m/s.
- weight만4: std√0.1 유지.
- std만√0.02 ≈0.141421m/s: weight2 유지.

두 변경값은 **MyDesk 실험값**이며 공식 기본값이 아닙니다. std는 Gaussian 정책의 탐색
표준편차가 아니라 `exp(-제곱 속도오차/std²)`의 보상 폭입니다. vx/vy/vz 오차를 함께 사용합니다.
각 조건3개의 NN/행동 Seed1/2/3, 각각2,304 control step/96 PPO update/Adam192입니다.
총20,736 학습 control step이며 초기/중간1,152/최종 독립 평가는 별도로 실행합니다.
학습률0.0001, 초기 action std0.1, rollout24,mini-batch12,epoch1, 목표vx0.1m/s를 고정했습니다.
Seed는 물리 초기조건 randomization이 아니며 canonical reset 하나에서 평가합니다.
짧은 실험이므로 보상 변경의 장시간 효과나 수렴 가능성을 판정하지 않습니다.

평가는 모든 정책을 **같은v6 물리/공식 보상**에서 실행합니다. 같은 trace에 변경된 자기 보상도
따로 계산하지만 조건 간 절대 보상 합을 성공 비교로 쓰지 않습니다. policy/normalizer hash가
평가 전후 같은지, 별도 물리 인스턴스 평가가 학습 상태를 바꾸지 않는지 확인합니다.
읽기 전용 관측 진단은 실제 action sample의 정규화 관측 범위·clipping 수를 기록하며
normalizer를 추가 갱신하거나 난수를 소비하지 않습니다.

## 저장 및 복원

각 조건의 실제 최종 가중치/Adam/normalizer/RNG/학습 설정과 변경된 물리·보상 계약을
`.microduck-validation/phase-18/checkpoints/`에 로컬 gzip으로 보존합니다.
개발용 `mydesk-developer-reward-ablation-v1` 형식이며 홈페이지 가져오기/공식 PT/ONNX 파일이
아닙니다. 변경 조건은 별도 identity로 기본v6 체크포인트와 혼합 재개를 막습니다.
변경 identity도 검증된v6 gradient 수학을 사용하며 공식 프로필과 호환된다는 뜻은 아닙니다.

실제 gzip을 다시 읽어 Float64Array/optimizer를 복원하고 SHA를 비교합니다.
Worker에서도 복원한 정책의 canonical 평가 결과가 원본과 정확히 같은지 확인합니다.
복원은 정책/학습 상태만이며 물리·센서 state는 reset합니다. GitHub에 가중치를 업로드한 것은
아니고, public evidence에는 체크포인트 hash/파일 크기/복원 결과만 저장합니다.
raw archive는 hosted trial의 허용 파일에 없고 원격 다운로드 API도 없습니다.

## 관측·알고리즘 계약 차이

선정 공식 task의 저장 YAML과 로컬 rsl_rl source를 읽어 해시와 차이를
`observation-contract.json`에 기록했습니다. YAML의 Python 태그는 실행하지 않았습니다.

- 공식 critic은 actor 외에 `base_lin_vel`, `foot_height`, `foot_air_time`, `foot_contact`,
  `foot_contact_forces`를 입력받습니다. 브라우저 critic은 actor와 같은65D만 사용합니다.
- 공식 actor/critic은 별도 empirical normalizer를 사용합니다. 선정 rsl_rl 구현은
  `(x-mean)/(sqrt(var)+1e-2)`이며 이 모듈 자체 출력 clipping은 없습니다.
  브라우저는 공유 per-sample Welford, `sqrt(var+1e-6)`, ±10 clipping입니다.
- 공식 초기 Gaussian std1.0과 브라우저0.1은 다릅니다. 공식 `std_type=scalar`는
  **action별15개 std를 직접 학습**한다는 뜻이며 하나의 공통 scalar가 아닙니다.
  브라우저는15개 log-std를 학습합니다.17단계는0.05/0.1/0.2만 시험했으므로
  공식1.0 탐색을 검증했다고 볼 수 없습니다.
- 공식 actor의 IMU noise/0~1 control-step delay/IMU misalignment가 브라우저에는 없습니다.
  joint velocity의1 control-step 지연은 유지합니다. 명령/물리 randomization도 다릅니다.
- 공식 PPO5epoch/4mini-batch/adaptive lr/clipped value loss와 브라우저의
  1epoch/mini-batch12/fixed lr/unclipped value loss는 다릅니다.

정적 비교는 인과 실험이 아닙니다. critic 정보 차이·탐색/정규화 차이를 확인했지만,
그중 하나가 보행 실패 원인이라고 확정하지 않습니다. 전체 rsl_rl trainer 동등성도 주장하지 않습니다.

## 실측 결과

| 조건 | Seed1 낙상 시간(s) | Seed2 | Seed3 | 최종 조건 충족 착지/교대 |
|---|---:|---:|---:|---|
| baseline | 0.82 | 1.48 | 1.58 | 모두0/0 |
| linear weight4 | 0.92 | 1.84 | 1.28 | 모두0/0 |
| linear std√0.02 | 0.88 | 1.88 | 1.30 | 모두0/0 |

모두 최대5초 이전에 넘어졌습니다. 완료된 학습 episode의 upright prefix에서도 조건 충족
착지/교대는0입니다. 중단된 partial episode 전체를 포함하는 통계라는 뜻은 아닙니다.
최종 upright-prefix 전진속도는 baseline -0.04079/-0.03929/+0.02763m/s,
weight4 -0.06085/-0.03870/-0.04944m/s, 좁은 폭 -0.03847/-0.03336/-0.03920m/s입니다.
목표+0.1m/s와 다르고 지속 보행을 보여주지 못했습니다. 하나의 낙상 시간/보상 증가를 개선이나
성공으로 처리하지 않습니다. 3 Seed의 작은 실험이며 통계적 유의성/보편적 실패의 증명도 아닙니다.

baseline 세 Seed의 최종 체크포인트 SHA가17단계와 모두 정확히 일치했습니다.
읽기 전용 관측 계측과 별도 평가가 학습 수치에 영향을 주지 않았음을 확인했습니다.
2,304개의 실제 action sample×65좌표/조건에서 정규화 입력이±10 경계에 닿은 수는 전 조건0입니다.
이는 이번 actor 학습 trace에서 clipping을 관측하지 않았다는 뜻이며 normalizer가 공식과
동일하거나 평가·장시간 학습에서도 clipping이 없다는 뜻은 아닙니다.

실제9개 체크포인트 gzip 총97,284,052 bytes를 로컬에 저장하고 전부 재복원해 SHA를 확인했습니다.
정책을 복원한 독립 평가 결과도 각 원본과 정확히 같았습니다. 모델 업데이트/optimizer 변화는
원자료에 기록했습니다. gzip의 원격 GitHub 업로드/첨부는 수행하지 않았습니다.

## 결론과 다음 우선순위

이번 예산에서 추종 가중치2배/폭 축소만으로 전진 보행을 얻지 못했습니다.
이 두 변경값을 새 공식값이나 기본값으로 제공하지 않으며 기본v6/실험용v7을 유지합니다.
짧은2,304-step 실험으로 충분한 보행 학습량을 검증했다고 볼 수 없습니다.
보상을 더 키우거나 화면 기능을 늘리는 접근을 반복할 근거도 없습니다.

다음 검증 우선순위는 공식 초기 탐색std1.0과 현재0.1을 동일 예산에서 비교하고,
그 결과와 별개로 공식 critic의 추가 관측·별도 정규화 이식을 분리 검증하는 것입니다.
한 번에 탐색·critic·보상을 모두 바꾸지 않습니다. 이후 실제 처리량으로 감당 가능한 긴 학습량을
정하고 개선 추세를 평가해야 합니다. Fold8 처리량/발열/절전은 실기기 확인이 필요합니다.

## 재현과 제공 범위

```sh
node --test tests/microduck-reward-ablation.test.mjs
python scripts/verify-microduck-continuous.py --suite reward-ablation
.microduck-validation/.venv/bin/python tools/microduck_browser/audit_observation_contract.py
python tools/microduck_browser/summarize_reward_ablation.py
```

개발자용 명령이며 휴대폰 설치 절차가 아닙니다. 실제 학습 결과는
`evidence/phase-18/reward-ablation.json`, 요약은 `reward-summary.json`, 체크포인트 증거는
`checkpoint-manifest.json`, 계약 감사는 `observation-contract.json`입니다.
원본 gzip은 무시된 로컬 작업 경로에 있고 GitHub에는 코드·설정·실측·hash 보고서를 저장합니다.
모든 측정은 Linux Chromium single-thread CPU이고 Fold8 실기기는 아닙니다.
UI/runtime/model/SW 변경이 없으므로17단계의 화면·오프라인 동작을 유지합니다.
기존 메뉴/robotdog/Python 서비스·데이터는 수정하지 않았습니다. main/정식 홈페이지는 변경하지
않았고, hosted trial에는 개발 실험/체크포인트/API를 노출하지 않습니다.

격리 trial의 HTML/새 보고서200과 개발용 실험 HTML/Worker·체크포인트·evidence manifest·API404를
loopback/비루프백에서 확인했습니다(`trial-http.json`). 실제 체크포인트는 웹 서버를 통해
제공하지 않습니다. 학습 관측/보상 통제 단위 검사와 기존 PPO·autograd·프로필 검사가
통과했습니다. 이번 변경은 개발용 도구·문서·검증 원자료만이며 UI/runtime/model/SW diff는 없습니다.
