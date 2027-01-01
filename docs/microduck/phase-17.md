# 17단계: 정지·낙상 이동을 분리한 보행 근거와 탐색 실험

## 무엇을 확인했나

낙상까지 시간이 늘거나 전체 이동 거리가 커져도 전진 보행을 뜻하지 않습니다.
큰 기울기 이후 넘어지며 이동한 거리를 제외하고, 몸체 축 전진 속도와 실제 발 접촉 전환을
분리했습니다. 모델/mesh/접촉/질량/관성/BAM 및 v6의15개 보상 함수·가중치는 바꾸지 않았습니다.
모든 action은 기존 신경망/Gaussian과 실제 PPO에서 나오며 미리 정한 발 궤적이나 보행
규칙으로 로봇을 움직이지 않습니다.

새 `LocomotionAudit`는 **읽기 전용 평가 통계**입니다. 기울기0.5rad를 처음 넘기기 전의
prefix만 분석합니다. 실제 control-step 접촉 found와 직전 ray clearance를 사용합니다.
이전에 접촉했던 발이 공중에0.08초 이상 있고 clearance0.01m 이상이며 그동안 반대 발이
지지한 뒤 착지해야 조건 충족 착지로 셉니다. 좌/우 순차 착지를 교대로 세고 동시 착지는
교대 순서를 만들지 않습니다. 초기 낙하, 짧은 접촉 떨림, 양발 비행은 조건 충족 걸음으로
세지 않습니다. 한 번 큰 기울기가 생기면 이후 잠깐 일어서도 prefix를 다시 열지 않습니다.

여기서 지지는 found>0인 접촉 기준이며 하중 지지 힘의 판정은 아닙니다.
이 값은 공식 성공 판정이나 보편적인 gait detector가 아닙니다. 임계값은 명시한 분석 정의이고
optimizer/Reward/action에 사용하지 않습니다. 50Hz control 표본과 센서의 시간 지연 때문에
짧은 substep 이벤트는 놓칠 수 있습니다. 회복·달리기·비행 gait의 검수 기준도 아닙니다.
이전 기록/센서가 없는 프로필은 N/A이며 가상의0 걸음 데이터로 채우지 않습니다.

## 동일 예산 탐색·rollout 비교

실제 CPU WASM/MuJoCo/BAM/PPO에서3개 policy Seed×4개 조건, 각각 **2,304 control step**을
실행했습니다. 총27,648 학습 control step이며 별도 초기/중간/최종 독립 평가도 수행했습니다.
학습률0.0001/mini-batch12/epoch1/공식 고정 모델·명령을 유지합니다.

- baseline: 초기 Gaussian std0.1, rollout24.
- std만0.05 또는0.2로 변경(15개 action 모두 같은 초기 std, scale1 기준 rad).
- rollout만96으로 변경(std0.1 유지).

24-step 조건은96 PPO update,96-step 조건은24 update이며 양쪽 모두 Adam192입니다.
전체 sample·gradient mini-batch 예산은 같지만 GAE/advantage 수집 길이·정책 갱신 시점·난수
소비 순서는 달라집니다. 동일 Seed는 완전히 동일한 noise trace를 뜻하지 않습니다.
환경은 canonical 초기조건 하나이며 Seed는 NN/행동 난수입니다. 다중 물리 초기조건이나
장시간 수렴 실험이 아닙니다. 단일 환경/CPU Worker로 순차 실행했고 화면 FPS로 physics를
제한하지 않았습니다. 중간 평가는 별도 물리 인스턴스에서 수행해 학습 상태를 reset하지 않았습니다.

### 최종 독립 평가: 최대5초

| 조건 | Seed1 실제 시간(s) | Seed2 | Seed3 | 조건 충족 발 교대 |
|---|---:|---:|---:|---:|
| std0.1 / rollout24 | 0.82 낙상 | 1.48 낙상 | 1.58 낙상 | 모두0 |
| std0.05 / rollout24 | 1.22 낙상 | 1.18 낙상 | 5.00 비낙상 | 모두0 |
| std0.2 / rollout24 | 2.60 낙상 | 5.00 비낙상 | 2.62 낙상 | 모두0 |
| std0.1 / rollout96 | 1.22 낙상 | 1.38 낙상 | 2.92 낙상 | 모두0 |

5초를 유지한 두 정책도 걷지는 않았습니다. std0.2/Seed2의 prefix 전진 속도는
0.00147m/s, 순이동0.00771m, 양발 지지99.2%입니다. std0.05/Seed3은−0.000157m/s,
순이동0.00087m, 양발 지지99.6%였습니다. 나머지에서도 조건 충족 착지/교대는0입니다.
완료된 학습 episode의 prefix 집계에서도 조건 충족 착지0이었습니다. 미완료 episode는
이 episode 집계에서 제외하며 전체 학습 Reward rate는 모든2,304 step을 포함합니다.

baseline/Seed1의1,152-step checkpoint hash는16단계 `93b60d27…`와 정확히 일치했습니다.
이 시점의2.68초 유지가2,304-step 후0.82초로 줄어드는 등 결과는 단조롭게 개선되지 않았습니다.
분석/중간 평가가 물리 상태나 신경망/normalizer/RNG를 바꾸지 않았는지 fingerprint/hash로
확인했습니다. **더 큰 탐색이나 긴 rollout만으로 전진 보행을 얻었다고 볼 수 없습니다.**
기본v6/std0.1/rollout24는 유지합니다. Fold8 실기기 결과가 아닌 Linux Chromium 측정입니다.

원자료: `evidence/phase-17/exploration.json`, `reward-attribution.json`.
각 조건의 초기·중간·최종 평가, prefix 속도·지지 비율·접촉·보상 항목을 구분해 보존합니다.

## 보상 기여도 해석

선정 공식 linear tracking은 목표0.1m/s/std√0.1/weight2입니다. 다른 성분을 고정한
**단일 함수의 가상 입력**에서 정지vx0은1.80967 reward/s, 목표vx0.1은2.0 reward/s입니다.
차이는0.19033/s입니다. 이 계산은 실제 보행 trajectory나 안정적인 정지 물리 상태가 아닙니다.

실제 최종 평가 prefix의 머리+입+관절 자세 기여는 약2.74~3.56 reward/s,
linear tracking은1.57~1.87 reward/s였습니다. 실제5초 비낙상 정책에서도 전진하지 않은 채
높은 보상을 받았습니다. 정지 근처에서 높은 점수를 얻는 구조와 작은 속도 추종 marginal gain은
확인됐지만 **정지가 유효한 보행보다 유리하다고 확정한 비교는 아닙니다.** 이번에 유효한
보행 정책을 얻지 못했기 때문입니다. 보상 크기만으로 gradient 영향이나 실패 원인도
단정할 수 없습니다. 가중치를 임의로 바꿔 성공으로 처리하지 않았습니다.

후속으로는 이 자료를 기준으로 공식 함수의 한 항목씩 통제한 weight/폭 비교 또는 필요한
학습량·관측/critic 차이를 검증해야 합니다. 탐색 폭만 더 키우거나 학습 시간만 늘리는 결론은
내리지 않습니다. Reward 상승·비낙상·낙상 이동과 전진 보행을 구분합니다.

## 제품 반영: 실험용v7과 저장 호환

기본은v6/학습률0.0001/std0.1/rollout24 그대로입니다. **설정 → v7 탐색·rollout 실험**에서
초기 std0.05/0.1/0.2와 rollout24/48/96을 선택할 수 있습니다. v7의 physics/보상/PPO 수학은
v6와 같습니다. 가변 rollout을 모르는 이전 UI가24로 조용히 재개하지 않도록 별도
`browser-exploration-v7:...` identity로 구분합니다. 기존v1~v6 계약/파일은 유지합니다.
이전 버전에서는 v7 파일을 거부하므로 최신 시험 페이지에서 불러와야 합니다.

새 std는 새 정책에만 적용합니다. warm start는 부모의 학습된 log-std를 복사하며 lineage에
이를 기록합니다. 재개는 저장된 rollout/학습률/학습된 std/optimizer를 유지하고 현재 화면의
새 학습 설정을 적용하지 않습니다. physics/센서 state는 기존처럼 초기화합니다.
각 rollout은 mini-batch12로 나누어지고 실제 step/Adam 카운터와 ETA를 사용합니다.
허용되지 않은 rollout/std는 거부하며 이전 프로필은24/std0.1로 고정합니다.

상세·로그 패널에 독립 평가의 prefix 전진 속도·조건 충족 착지/교대·지지 비율을 표시합니다.
다른 작업을 고르거나 새 학습을 시작하면 이전 결과를 지워 다른 정책의 기록을 현재 결과처럼
보이지 않게 합니다. 메인 조작/지표/그래프/실제3D의 한눈 배치는 유지합니다.

## 재현

개발자 전용이며 휴대폰 설치 명령이 아닙니다.

```sh
node --test tests/microduck-locomotion-audit.test.mjs tests/microduck-browser-profiles.test.mjs
python scripts/verify-microduck-continuous.py --suite exploration
python scripts/verify-microduck-continuous.py --suite exploration-ui
node tools/microduck_browser/verify_exploration_package.mjs
```

모든 검증은 실제 single-thread CPU WASM/독립 JS PPO입니다. 개발용 실험/probe/fixture는
hosted trial에 배포하지 않습니다. 코드·모델/mesh·출처 라이선스는 유지합니다.
장시간·다중 물리 초기조건 보행, Fold8의 처리량/발열/절전, GitHub 실제 자산 첨부/재다운로드,
CPU2/4/8, 공식 Workshop/PT/ONNX/실물 호환과 정식 main 반영은 여전히 별도 검증입니다.

## 회귀·화면·시험 페이지 확인

기본v6 UI에서 실제48→72step/Adam4→6, gzip 저장·새 컨텍스트 복원·오프라인 재개,
정상 중단·강제 중단 후 마지막 저장 보존·동일 origin 연산 잠금을 통과했습니다.
48-step SHA `dfb8135f…649e0`,72-step `d9c58512…2c9cb`는16단계와 정확히 같습니다.
독립 평가 중 정책 hash도 유지했고 JS page error는 없었습니다.

720×720,840×680,768×600,840×540,720×540,960×720,720×960,1280×800의8개
CSS viewport에서 주요 조작/지표/그래프/실제3D가 문서 스크롤 없이 들어갔습니다.
설정·모델·상세는 dialog이며 더 작거나 짧은 화면은 스크롤로 전환합니다.
이는 Linux Chromium 화면 검사이며 Fold8 실기기 화면·발열·절전 검증을 대신하지 않습니다.

실제v7/192-step archive14,378,938 bytes를 GitHub 수동 보관 패키지로 만들고 manifest/hash를
검사했습니다.16단계의 실제 profile parser가 새v7 identity를 거부함도 확인했습니다.
원격 GitHub 자산 업로드·재다운로드 검증은 수행하지 않았습니다.

격리된 최신 시험 서버에서 기본v6/48step/Adam4 및 동일 SHA를 확인했습니다.
HTML/새 audit module은200, 개발용 exploration/fixture/private/API 경로는404입니다.
저장 데이터·작업 파일을 제공하는 학습 API는 없습니다. main/정식 홈페이지는 변경하지 않았습니다.
원자료는 `ui.json`, `layout.json`, `configuration-ui.json`, `package-compatibility.json`,
`trial-http.json`, `trial-runtime.json`과 같은 디렉터리의 실제 화면 캡처에 있습니다.
