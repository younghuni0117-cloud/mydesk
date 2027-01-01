# 3단계: 독립 평가·공식 모델 3D 재생·CPU ONNX 검증

고정 Seed 평가, 실제 MuJoCo 모델의 mesh/pose를 사용하는 모바일 Viewer, 출력 일치를 검증한
CPU ONNX 다운로드를 추가했습니다. 기존 학습 adapter/worker/common 파일과 checkpoint 계약을
변경하지 않아 2단계에서 만든 실제 checkpoint를 그대로 평가·재개했습니다.

**실제 Android 기기는 여전히 미검증입니다.** 아래 실행·렌더링 검증은 Linux x86_64 CPU와
headless Chromium/SwiftShader에서 수행했습니다. [Android 실행 문서](android.md)에 기기용
추가 점검을 제공하며, 휴대폰의 실제 WebGL 성능·발열·절전 내구성은 별도 확인이 필요합니다.

## 평가 방법과 실제 물리 상태

Seed는 **101/202/303**으로 고정합니다. 각 checkpoint/Seed마다 새로운 공식 1환경을 만들고
원래 학습 설정의 물리·actuator·관측·reward를 사용합니다. 정책은 deterministic mean 출력,
normalizer는 고정하며 PPO update는 호출하지 않습니다. ONNX 변환 후 Seed reset을 수행해
export 과정이 평가 난수 스트림을 바꾸지 않도록 했습니다.

실제 지원되는 `auto_reset=False`로 마지막 낙상/timeout 상태를 보존합니다. 정책 가중치·
normalizer가 평가 후 정확히 동일하고 원본 PT의 SHA-256이 바뀌지 않았음을 검사합니다.
평가 profile에는 Seed/horizon/학습 설정 fingerprint/평가 코드 SHA-256을 기록합니다.
서로 다른 설정의 Reward를 같은 스케일로 합치지 않습니다. 시작 시 checkpoint와 현재
critical runtime 버전도 대조합니다.

제공 지표는 world X 변위(m), XY path distance(m), 변위/실제 episode 시간(m/s), body-frame
목표 전진 속도 MAE(m/s), episode 길이, 공식 가중 step reward의 합, 낙상/비정상 상태,
비낙상 horizon 유지 여부입니다. 표는 **Seed별 지표의 평균**입니다. 비낙상 유지율은
보행 성공률이 아닙니다. NaN 상태의 물리/Reward 지표는 N/A로 남깁니다.

## 실제 모델 Viewer

- 공식 엔진의 compiled MuJoCo 모델에서 visual group 0~2를 추출합니다. 지면 포함
  **17 body / 68 geom / 515,228 triangle**, geometry binary **9,269,472 bytes (약 8.84 MiB)**입니다.
- STL/관절/질량·관성/충돌/모터를 임의 모델로 바꾸지 않았습니다. 표시용 mesh를 decimation하지
  않았고 physics 모델은 그대로입니다. 무한 평면의 화면 표시는 20 m 창으로 제한합니다.
- 실제 MuJoCo Warp qpos를 독립 native MuJoCo data에 복사하고 `mj_forward`로 display pose를
  계산합니다. 저장할 때 실제 Warp body 위치와 비교하며, 이번 최대 차이는
  **4.470348358154297e-08 m**였습니다(검증 한도 1e-5 m).
- 2 control step마다 기록하고 시작/종료 frame을 추가 보존합니다. physics는 5 ms × 4,
  제어는 20 ms, 일반 pose 기록 간격은 40 ms입니다. 화면 FPS가 물리/학습 속도를 제한하지 않습니다.
- Viewer는 로컬 vendored Three.js로 이 mesh와 **기록된 frame만** 표시합니다. world Z up,
  metre, quaternion wxyz → Three.js 순서 변환을 사용합니다. 회전/줌·로봇 중심 카메라·
  0.5×/1×/2× 재생·정지·처음·frame 선택을 제공합니다.
- 렌더링은 최대 15 FPS로 제한하고 pause/숨김 탭에서는 불필요한 렌더를 줄입니다. 이 수치는
  목표 상한이며 실제 휴대폰 FPS 보장이 아닙니다. WebGL 불가 시 오류를 표시합니다.
- 화면에 checkpoint/Seed/SHA를 표시합니다. 현재 학습의 실시간 장면으로 꾸미지 않습니다.

geometry는 모델 저작자 Pollen Robotics, 원본 URL/커밋, CC BY-NC-SA 4.0, 변환 내용을
manifest/UI에 표시합니다. runtime에만 생성하며 Git/소스 ZIP에 모델·pose binary를 넣지 않습니다.

## CPU ONNX

공식 runner exporter로 normalizer를 포함한 `65 → 15` 모델을 CPU에서 내보냅니다. 실제
observation 순서·joint names·HOME·action scaling 및 원본 checkpoint SHA를 metadata에 기록합니다.
각 Seed의 실제 관측마다 PyTorch와 ONNX Runtime `CPUExecutionProvider` 출력을 비교하고,
세 Seed 검증이 끝난 파일만 atomic rename과 `verified=true`로 다운로드를 허용합니다.
pending 파일이나 미검증 ONNX는 API에서 차단합니다. ONNX는 PPO 재개 파일이 아닙니다.

이번 최대 절대 출력 오차는 **4.470348358154297e-07**였습니다. 허용 검사는 `atol=1e-5,
rtol=1e-4`입니다. 이는 관측/정규화/신경망 출력 계약 검증이며 실물 robot의 servo dynamics,
controller mapping, 50 Hz timing, sim-to-real 배포 검증은 아닙니다.

## 실측 결과: 개선 미달

원래 2단계의 2-update smoke checkpoint를 사용했습니다. 평가 horizon **1초**, 고정 Seed
3개, 총 9 episode입니다. 기본 UI horizon은 5초이며 아래는 짧은 검증 조건입니다.

| Checkpoint | 학습 환경 step | X 변위 평균(m) | 속도 MAE(m/s) | 길이 평균(s) | 낙상 | 비낙상 유지 | 평가 Reward |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 작업 시작 0 | 0 | 0.1111 | 0.1104 | 1.00 | 33.3% | 66.7% | 6.8881 |
| 중간 1 | 8 | 0.1203 | 0.1302 | 0.68 | 100% | 0% | 3.6809 |
| 마지막 2 | 16 | 0.1283 | 0.1437 | 0.72 | 100% | 0% | 3.9924 |

**보행 성능 개선을 확인하지 못했습니다.** 변위만 늘어도 낙상과 속도 오차가 나빠졌습니다.
episode 길이가 달라 Reward 절대값만으로 판단하지 않았습니다. 3 Seed/1초의 작은 표본이며
안정 보행이나 일반화 성공률을 뜻하지 않습니다. 16개 transition과 epoch 1의 smoke 학습은
수렴을 판단할 학습량이 아닙니다. 현 단계에서 reward/actuator/normalizer를 임의 수정하지 않았습니다.
실제 기기 CPU 경로 확인 후 자원 한도를 둔 장기 학습과 더 긴 독립 평가가 필요합니다.

## 검증 증거

`evidence/phase-3/`에 원본 지표와 테스트 결과를 보존했습니다.

- 3 checkpoint × 3 Seed 평가/terminal pose, 실제 515k mesh binary layout/해시 검사 통과.
- 같은 checkpoint를 별도 프로세스에서 다시 평가하여 **지표와 pose binary SHA가 정확 일치**.
  export를 수행한 평가와 export 없는 평가도 동일했습니다.
- 모든 episode에서 정책/normalizer 및 원본 checkpoint 유지, CPU ONNX 출력 비교 통과.
- 평가 중 학습 생성 차단, 정상 평가 중단의 부분 결과 유지, 강제 종료 후 실제 process 종료 확인.
- 실행 중 평가 worker가 서비스 재시작 후 **같은 PID**로 재연결되고 정상 중단되는 검사 통과.
- Chromium에서 실제 3D mesh 표시, 마지막 trunk pose의 위치/회전과 binary의 정확 일치,
  frame 진행·정지·처음·카메라 조작, 320/390/768/1280px 화면과 JS page error 0 확인.
- 기존 실제 PPO 새 학습/optimizer 재개/warm start/정상·강제 중단/메모리 제한 회귀 검사 통과.
- 인증·CSRF·Host/Origin·경로/미검증 파일 차단 등 unit **11개**, 기존 메뉴 unit **5개** 통과.
  기존 내비게이션 browser suite의 과거 breadcrumb 불일치는 [2단계 보고](phase-2.md)에 기록했습니다.

폰 WebGL 성능이나 장기 학습 속도의 측정값을 만들지 않았습니다. 초기 Viewer 검사는
350 ms 고정 대기에서 software renderer가 준비되지 않아 실패했고, 실제 frame 진행 조건을
기다리도록 바꿔 렌더/재생을 검증했습니다. backend physics/성능 수치를 이에 맞춰 변경하지 않았습니다.

## API·저장·운영

`POST /api/evaluations`, 목록/상세/중단 API, 인증된 evaluation file 다운로드를 추가했습니다.
학습과 평가를 합쳐 **한 번에 작업 1개**만 실행합니다. UI 상태와 연결해 실행 중에는 추가
학습/평가를 시작할 수 없습니다. 평가도 기존 RSS/시간/디스크 감시와 process group 정리를 사용합니다.

```text
.microduck/evaluations/<evaluation_id>/
  config.json / process.json / status.json / process.log
  result.json
  model.json / model.bin
  checkpoint-XXXXXXXX-seed-101.json / .bin
  checkpoint-XXXXXXXX-seed-202.json / .bin
  checkpoint-XXXXXXXX-seed-303.json / .bin
  checkpoint-XXXXXXXX.onnx   # 요청 및 출력 검증 통과 시
```

raw 모델/trace는 정적 서버 경로에 노출하지 않고 인증 API의 제한된 파일 이름으로만 제공합니다.
평가 기록은 최대 100개이며 새 작업 전 512 MiB 여유 공간을 요구합니다. 완료되지 않은 평가를
전체 완료로 표시하지 않고, 완료된 episode의 기록만 재생 목록에 노출합니다.

## 전달과 남은 범위

[Android 문서](android.md)의 업데이트 절차와 `android-check-evaluation.sh`를 추가했습니다.
코드/문서/검증 결과를 최신 overlay ZIP으로 전달하며 GitHub에는 배포하지 않았습니다.
공식 Workshop 직접 연동의 61/14 ↔ 65/15 버전 계약 문제는 계속 남아 있습니다.
실제 Android 실행·화면 꺼짐/절전/발열과 의미 있는 평지 보행 습득도 완료로 표시하지 않습니다.
