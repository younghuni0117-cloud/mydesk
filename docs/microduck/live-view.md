# 학습 중 실제 3D 표시

홈페이지에서 새 학습/이어서 학습을 시작하면 오른쪽이 **실시간 학습 · 3D**로 전환됩니다.
Worker가 실행 중인 실제 MuJoCo 환경의 body xpos/xquat를 읽어 표시합니다. Gaussian 탐색 행동,
넘어짐과 episode reset도 그 환경에서 발생한 값입니다. 저장 정책의 별도 평균 행동 평가와 다릅니다.

- 기본 약4회/초로 최근 snapshot만 표시합니다.초기/종료상태는 추가 전송할 수 있습니다.
- ‘화면 정지’는 표시만 멈추며 학습은 계속합니다.‘표시 재개’로 다시 받습니다.
- 학습을 멈출 때는 위쪽 ‘저장 후 중단’을 사용합니다.
- ‘카메라 초기화’는 시점만 바꾸며 로봇의 물리 상태나 정책을 reset하지 않습니다.
- PPO 가중치 갱신 중에는 물리 step이 진행되지 않으므로 마지막 실제 상태가 잠시 유지됩니다.
- 중단 뒤는 ‘학습 마지막 상태’로 남습니다.저장 정책 평가/최근 기록은 ‘독립 평가’로 명확히 바뀝니다.
- 설정의 ‘학습 중 실시간3D 표시’를 끄면 표시 비용을 줄이고 CPU학습만 계속할 수 있습니다.

시뮬레이션 시간은 실제 시간보다 빠르거나 느릴 수 있고 episode reset에서 다시0이 됩니다.
표시 step은 진행 중인 rollout의 환경step이며 왼쪽 저장 지표는 완료된PPO update 기준입니다.
오래 열린 기존 탭은 저장 후 중단하고 새로고침하세요.실시간 제목이 보이지 않으면 새 버전의
오프라인 cache 설치가 끝난 뒤 한 번 더 새로고침합니다.실행 중 강제 새로고침은 하지 않습니다.

## 구현과 비용

`live-snapshots.mjs`는 정해진 실제 body mapping으로 Float32 pose를 복사할 뿐 물리/NN/RNG를
호출·수정하지 않습니다.샘플링은wall-clock 기준250ms,미확인packet은1개로 제한합니다.
UI도최근수신/마지막표시 상태만 유지하고 mesh는 한 번 읽어 재사용합니다.느린 화면 때문에
기다리거나 training step을 FPS에 맞춰 제한하지 않습니다.보간/예정된 발 궤적은 사용하지 않습니다.
실시간 snapshot 자체를 DB/모델에 계속 저장하지 않으며 기존 checkpoint 저장은 유지합니다.

실시간 렌더링은 원본 mesh를 그대로 쓰고 pixel ratio≤1/anti-alias 끔으로 부하를 줄입니다.
독립 평가 재생은 기존 품질을 유지합니다.원본geometry/질량/접촉이나 학습 설정은 바꾸지 않았습니다.
3D실패는 표시만 중단하며 실제 학습을 실패로 바꾸지 않습니다.새 작업/평가/강제중단 뒤
늦게 도착한 옛 Worker의 메시지나 옛 model-load 결과가 현재 화면을 덮어쓰지 않도록 구분합니다.

짧은 실제1024-step 쌍에서 표시켜짐/꺼짐의 checkpoint SHA와 마지막 물리fingerprint가 같았습니다.
켜짐31개 pose의복사 누적4.7ms,전체측정wall24.08초,꺼짐21.19초였습니다.
이것은 Linux Chromium/SwiftShader 소프트웨어 렌더링의 한쌍 기능검사이며 초기화/JIT/렌더링/
표시정지/CPU경쟁이 포함됩니다.순수복사시간은 렌더링·전송을 포함하지 않습니다.
휴대폰 처리량이나 일반적인부하 비율을 보장하지 않으며,화면표시 때문에 같은시간에 학습하는
step수가 줄 수 있습니다.조정전8Hz/고해상도 비교도 `before-render-tuning.json`에 별도 보존합니다.

실제Worker packet과canvas body좌표의 일치,움직임 변화,학습중표시,화면정지/재개,옛Worker무시,
평가전환/처음frame,실시간8개 CSS viewport/정상중단도 확인했습니다.
원자료는 `evidence/live-view/runtime.json`과`layout-stop.json`입니다.Fold8하드웨어와 보행 수렴은
검사하지 않았습니다.실행·표시 검증을 보행 성능 검증으로 표시하지 않습니다.

```sh
node --test tests/microduck-live-snapshots.test.mjs
python scripts/verify-microduck-continuous.py --suite live-view
python scripts/verify-microduck-continuous.py --suite live-layout
```

개발자 명령이며 사용자가 설치해야 하는 절차가 아닙니다.

## 현재 모션 중심 화면
왼쪽은 로봇만, 오른쪽은 모든 조작과 지표를 표시합니다. 실시간 표시를 켜면 각 실제
20ms control step 뒤 wall-clock 대기를 넣어 빠른 학습이 낙상 과정을 건너뛰어 보이지 않게 합니다.
계산이 느린 기기에서는 실제 시간보다 느립니다. 종료 상태는 강제 전송하고 reset 전180ms 유지합니다.
이는 추가 물리 동작이나 낙상 애니메이션이 아닙니다. 기존 환경의 낙상 종료 기준 이후 바닥까지
쓰러지는 추가 시뮬레이션은 실행하지 않습니다. PPO 갱신 중 마지막 상태 유지도 그대로입니다.
표시를 끄면 이 대기 없이 학습합니다. 목표20Hz snapshot/최대30FPS 렌더링이며 기기 성능에 의존합니다.

화면 갱신은 requestAnimationFrame(60Hz 화면에서 목표60FPS)을 사용하고 현재 control 상태를
최대50Hz 전송합니다. 실제 제어 주기20ms는 유지하며 없는 중간 동작을 만들지 않습니다.
초원은 시각화 재질이며 물리 마찰/평지 설정은 그대로입니다. 좁은 화면에서도 조작은 오른쪽입니다.

화질 보완: 실시간도 antialias와 최대 devicePixelRatio2 사용. 로봇독 grassTexture의
동일 seed481/256px 텍스처 및 #819d59 바닥색을 사용하고 가리던 흰 terrain 표시를 제외합니다.
사진을 참고해 표시 재질만 아이보리/오렌지/골드/짙은 회색으로 조정했습니다.
원본 mesh에 포함되지 않은 사진의 세부 부품이나 질감까지 재현한 것은 아닙니다.
오른쪽 위 ‘학습 모델 실행’은 선택한 저장 checkpoint로 독립 rollout을 계산하고 자동 재생합니다.
