# Microduck 홈페이지 운영 설정

사용자가 보행 수렴 실험을 중단하고 실제 사용 설정과 정식 홈페이지 반영을 요청해 적용한 구성입니다.
학습·저장·복원·메뉴·화면 기능만 점검하며, 여기서 걷기까지 검증하거나 성공을 보장하지 않습니다.

실행 주소: https://younghuni0117-cloud.github.io/mydesk/microduck-browser.html
메뉴: MyDesk → 강화학습 체험 → Microduck CPU RL.

## CPU 기본 설정

| 항목 | 홈페이지 기본값 | 근거/구분 |
|---|---|---|
| 엔진/장치 | MuJoCo3.10.0/BAM/독립JS PPO,CPU Worker | 공식 물리 모델,기기에서 연산 |
| 환경 수 | 1 | 휴대폰 single-thread CPU |
| 네트워크 | ELU512/256/128 | 선정 공식 recipe |
| 초기 action std | 1.0 | 선정 공식 recipe |
| 학습률 | 0.001 | 선정 공식 초기값; 브라우저는 fixed lr |
| PPO epoch | 5 | 선정 공식 recipe |
| rollout | 256 control step | CPU 1환경용 배치 조정 |
| mini-batch | 64×4 | 공식4mini-batch 수 유지,CPU batch 조정 |
| gamma/GAE lambda/clip/entropy | 0.99/0.95/0.2/0.01 | 선정 공식 값 |
| 목표 | 1,000,000 환경step | 짧은 시험 대신 장시간 학습 목표 |
| 세션 한도 | 600초;선택10~3,600초 | 한도에서 마지막 완료 update 저장 후 재개 |
| 물리/제어 | 0.005초×4=0.02초 | 선정 공식 모델 설정 |
| 보상/명령 | 실제15항목/목표vx0.1m/s | v6 검증된 보상 계약 유지 |

공식 원자료는 `evidence/config/official-agent.yaml`,모델 source는
`5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`입니다. 공식GPU4096환경/환경당24step 배치를
그대로 복사한 것은 아닙니다. CPU1환경에서 rollout256을64개씩4개 mini-batch로 나눕니다.
공식과 동일한 전체 training recipe/처리량/학습 결과라고 표시하지 않습니다.
고정lr·공유critic/Welford·unclipped value loss·관측/noise/DR 등의 차이가 남습니다.

기본 목표는 매회초기화하지 않고 run에 저장합니다. 재개는 저장 목표에서 남은 update만 계산하고
배치 경계에서 끝나므로 최대255step 초과할 수 있습니다. 목표 변경은 입력 후 설정의
‘선택 작업에 목표 step 적용’으로 명시적으로 수행합니다. 정책/optimizer는 바꾸지 않습니다.
세션 한도는 update 경계에서 검사해 현재 update 처리 시간만큼 초과할 수 있습니다.
매 update(기본256step×5epoch) 완료 시 원자적으로 checkpoint를 저장합니다.
최대최근10,000update metric을 보존하고,오래된 기록 정리 횟수는 상세에 표시합니다.

## 사용

1. 홈페이지 메뉴 또는 위 주소를 열고 첫 모델 다운로드가 끝날 때까지 기다립니다.
2. 새 목표step/설정 확인 후 ‘새 학습’을 누릅니다.처음부터 걷는 모습이 나오는 것을 요구하지 않습니다.
3. 화면과 별도로 Worker가CPU 학습하고 실제 기록을 저장합니다.탭전환/절전/닫기는 중단 요인입니다.
4. ‘저장 후 중단’ 또는 세션 한도로 끝난 뒤 ‘이어서 학습’을 누르면 기존 optimizer/normalizer/
   학습std·학습률·목표로 계속합니다.물리 상태는 초기화합니다.
5. 학습 중에는 실제 환경 snapshot이 오른쪽에 표시됩니다.화면 정지는 학습을 멈추지 않습니다.
   저장 정책 평가/최근 기록은 별도 독립 rollout을 재생합니다.[실시간 표시 안내](live-view.md).
6. 모델·저장 화면의 gzip 백업은 선택 사항입니다.GitHub 첨부 없이도 기기 내 저장·학습을 사용할 수 있습니다.

새기본은 별도 `cpu-training-v8` identity로 구분합니다.기존v1~v7 파일/DB/학습방식은 유지하고,
기존 작업을 재개하면 저장된 설정을 사용합니다.새 기본값을 기존 모델에 조용히 덮어쓰지 않습니다.
CPU용v8은 최신 홈페이지에서 가져와야 하며 과거 앱은 모르는profile로 거부합니다.
새기본 복원 버튼은 새학습 입력만 바꾸고 저장 작업은 수정하지 않습니다.

## 기능 점검 범위

실제512step/Adam40→저장·가져오기→1,024step/Adam80→오프라인1,536step,
목표 명시적 변경/복원·저장된lr/5epoch/64mini-batch·실제3D를 짧게 확인했습니다.
기존v6의48-step SHA도 이전과 정확히 같습니다.원자료는 `evidence/production/runtime.json`입니다.
8개CSS viewport에서 무스크롤 주요 조작/3D와 dialog/작은화면 fallback도 점검합니다.
이것은 보행 수렴/장시간 성능 검증이나 Fold8 실기기 검증이 아닙니다.

정식 배포는 기존 GitHub Pages(main,/root)를 유지하며,기존 기능/메뉴/robotdog 저장 데이터를
제거하지 않습니다.개인 토큰/임의shell/API서버를 정적 홈페이지에 추가하지 않습니다.

## 정식 반영 확인

PR2를 main으로 병합한 `e6f532724805ee2696cc8cd60acbe00f6d0ea036`의 GitHub Pages build가
built/error없음인 것을 확인했습니다. 실제 홈페이지의 Microduck 메뉴와v8기본100만step/
std1/rollout256을 확인하고,새 브라우저 저장소에서CPU한update(256step/Adam20)를 실행했습니다.
가중치 최대변화0.01756857/page error0으로 실제 연산·저장을 확인했습니다(`live.json`).
이 기능 검사는 보행 습득 검사가 아닙니다. 이후배포기록 문서만 추가하며 runtime은 같습니다.

예전 개인 시험 주소와 정식 홈페이지는 저장 origin이 다릅니다.시험 주소에서 만든 작업이 있다면
gzip으로 내보내고 정식 홈페이지의 모델·저장에서 가져오면 됩니다.기존 기기 저장소를 지우지 않습니다.
