# 19단계: 공식 초기 탐색값1.0과 브라우저0.1의 통제 비교

## 범위

공식 선택 버전의 Gaussian 초기 std1.0을 브라우저 기본0.1과 비교합니다.
이번에는 초기 탐색 크기만 바꾸고15개 보상/가중치/폭,65D 관측,critic,공유 normalizer,
PPO 학습률0.0001/rollout24/mini-batch12/epoch1/gradient 수학을 고정합니다.
모델/MJCF/mesh/질량/관성/접촉/BAM, 물리0.005초×4substep=제어0.02초도 동일합니다.
원본 source는 `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`, MuJoCo3.10.0 CPU WASM입니다.

두 값의15개 log-std를 각각log(0.1)/log(1.0)으로 초기화하며 같은 Seed의 초기 actor/critic은
동일합니다. 공식은 action별 std를 직접 학습하지만 브라우저는 log-std를 학습하는 차이를
유지합니다. **공식 초기값 하나를 시험한 것이며 공식 rsl_rl 전체 trainer 이식이 아닙니다.**
critic 추가 관측/별도 normalizer/공식 epoch·adaptive lr·DR·클리핑 차이는18단계에 기록했습니다.

3개 NN/행동 Seed1/2/3×두 조건,각2,304 control step/96update/Adam192입니다.
총13,824 학습 control step과 별도 초기/중간1,152/최종 독립 평가를 수행합니다.
초기 물리 상태는 canonical reset 하나이며 Seed는 다중 물리 초기조건을 뜻하지 않습니다.
평가 action은 고정 정책 평균값이며 Gaussian sample을 재생하지 않습니다.
같은 Seed의 두 초기 평균 정책 평가가 정확히 같음을 검사합니다.

## 실제 입력/동작 진단

신경망 sample action에 대해 `default_joint_position + action_scale*action`을 계산하고,
실제 환경의 각 joint limit으로 목표가 잘리는 좌표/step/관절별 횟수를 읽기 전용으로 기록합니다.
이 값은 **관절 target clipping**이며 Gaussian log-ratio clipping이나 관측 ±10 clipping과 다릅니다.
토크 포화·발 접촉 힘을 추측하는 지표도 아닙니다. 계측이 action/난수/normalizer를 바꾸지 않습니다.
실제 optimizer update 후 물리 fingerprint가 유지되는지 확인합니다.

독립 평가의 upright prefix 전진속도/실제 접촉·ray 기반 착지/교대와 종료를 따로 기록합니다.
분류 정의(첫tilt0.5rad 이전,air0.08초/clearance0.01m,반대 발 접촉)는17단계와 같습니다.
높은 reward/낙상까지 시간/탐색 중 잠깐 발 들기를 보행 성공으로 처리하지 않습니다.

## 저장과 재현

최종 실제 checkpoint/Adam/normalizer/RNG/config를
`.microduck-validation/phase-19/checkpoints/`에 로컬 gzip으로 보존합니다.
`mydesk-developer-std-ablation-v1` 개발용 형식이며 홈페이지 가져오기/PT/ONNX 형식이 아닙니다.
두 조건의 물리/보상 계약이 같으므로v6 policy identity를 유지하지만 developer schema와 초기값
metadata로 분리합니다. 변경된 source reward identity를 만드는18단계와 구분합니다.

Node에서 실제 gzip을 다시 읽고 restore/hash를 검사합니다. Worker에서도 복원된 정책의
독립 평가가 원본과 정확히 같은지 확인합니다. 정책·optimizer·normalizer·RNG를 복원하며
물리/센서 state는 reset입니다. 원격 GitHub 가중치 업로드/다운로드 완료를 뜻하지 않습니다.

```sh
python scripts/verify-microduck-continuous.py --suite std-ablation
python tools/microduck_browser/summarize_std_ablation.py
```

개발용 명령이며 휴대폰 설치 절차가 아닙니다. 원자료 `evidence/phase-19/std-ablation.json`,
요약 `std-summary.json`, 로컬 파일 hash/복원 증거 `checkpoint-manifest.json`을 보존합니다.
모든 실험은 Linux Chromium single-thread CPU이고 Fold8 실기기는 아닙니다.
짧은2,304step은 수렴/필요 학습량/성공률을 판정하는 충분한 예산으로 간주하지 않습니다.

## 결과

| 초기 action std | Seed1 최종 평가(s) | Seed2 | Seed3 | 최종 조건 충족 착지/교대 |
|---|---:|---:|---:|---|
| 0.1 | 0.82 낙상 | 1.48 낙상 | 1.58 낙상 | 모두0/0 |
| 1.0 | 1.60 낙상 | 5.00 비낙상 | 5.00 비낙상 | 모두0/0 |

std1.0의 최종 upright-prefix 전진속도는0.02955/0.008293/0.000226m/s입니다.
목표0.1m/s에 도달하지 않았고 평균 행동 정책에서 교대 착지는 없었습니다.
5초 비낙상 두 결과를 보행 성공률2/3이라고 표시하지 않습니다.
기준0.1 세 Seed의 체크포인트 SHA는18단계와 모두 일치했습니다.
초기 평균 정책 평가도 같은 Seed의 두 조건에서 정확히 같았고 최종 RNG 상태도 쌍별로 같았습니다.

차이는 **탐색 중** 확인됐습니다. 완료된 학습 episode의 upright prefix에서std1.0은 조건 충족
착지41/32/38회,교대6/2/7회를 기록했습니다. std0.1은 둘 다0입니다.
이는 Gaussian 표본 행동으로 발 들기·착지 전환에 방문했다는 근거이며, 학습된 평균 정책이
반복 보행을 재현한다는 뜻은 아닙니다. episode별 합이며 한 번의 연속 걸음 수가 아닙니다.
완료되지 않은 partial episode 전체를 포함하는 집계도 아닙니다.

탐색 중 관절 target clipping 좌표 비율은std0.1에서1.83/1.68/1.39%,
std1.0에서35.65/35.46/35.67%였습니다. 한 좌표라도 잘린 control step 비율은
std0.1에서26.35/25.04/20.70%, std1.0에서99.96/100/100%입니다.
제한에 잘리는 목표가 크게 늘었다는 관측이며, 이것만으로 실패 원인이나 torque 포화라고
단정하지 않습니다. 실제 학습에서 관측±10 clipping과PPO ratio±30 clamp는 전 조건0입니다.

실제 체크포인트6개 gzip 총64,767,026 bytes를 로컬에 보존하고 전부 다시 읽어
정책·Adam·normalizer·RNG restore/hash를 검증했습니다. 복원된 평균 정책 평가도 원본과
정확히 같았습니다. 원격 GitHub 모델 첨부/재다운로드는 수행하지 않았습니다.

## 해석과 다음 검증

이번 짧은 예산에서 큰 탐색은 접촉 전환을 방문하게 했지만 평균 정책의 전진 보행으로
정착하지 못했습니다. 따라서 "탐색이 전혀 안 된다"와 "방문한 행동을 학습 정책이 유지하지
못한다"를 구분할 근거가 생겼습니다. critic 정보/정규화/학습량 중 하나가 원인으로 확정된 것은
아닙니다. 보상 수치를 올려 성공 처리하거나std1.0을 검증된 보행 기본값으로 제공하지 않습니다.
홈페이지는 기본v6/std0.1과 기존 실험용v7 옵션을 그대로 유지합니다.

다음은 공식 critic의 추가 관측/별도 normalizer를 우선 읽기 전용으로 대조하고,
독립된 프로필에서 한 항목씩 이식해 학습을 비교하는 단계입니다. actor/critic/보상을 한꺼번에
바꾸지 않으며 지속 보행 여부는 별도 평가로 확인해야 합니다. 장시간 수렴이나Fold8에서의
실용적인 학습 시간은 아직 검증하지 않았습니다.

이번 코드는 개발용 실험·요약·문서만 추가하고 UI/runtime/model/SW는 변경하지 않았습니다.
기존 MyDesk 기능/저장 데이터/화면 배치를 유지합니다. main/정식 홈페이지는 변경하지 않습니다.

검증: 실제6조건 학습/정책 freeze/복원 평가 일치, 기존 PPO·autograd·프로필 검사와 syntax 검사를
통과했습니다. 격리 trial의 HTML/보고서200과 개발용 실험/Worker/원본 체크포인트/manifest/API404를
loopback/비루프백에서 확인했습니다(`trial-http.json`). GitHub에는 코드·설정·실측·hash 보고서만
반영하며 로컬 원본 archive는 서버 허용 파일에 포함하지 않습니다.
