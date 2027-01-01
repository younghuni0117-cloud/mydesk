# Microduck CPU 1단계 실측 보고

**결론: 조사한 공식 RL 커밋은 CPU에서 reset → 물리 step → 실제 PPO update → PT 저장·복원 → 별도 프로세스 재생·추가 update를 통과했습니다. 엔진은 A를 우선 채택합니다.**
이는 사전 검증 완료이며 MyDesk 플랫폼 전체 구현이나 평지 보행 습득 완료가 아닙니다.
Workshop 호환 버전 조합과 사용자 PC 운영 환경은 아직 확정하지 않았습니다.

## 기존 MyDesk와 검증 범위

- 저장소: `younghuni0117-cloud/mydesk`, 기준 `11509c5974d5457f4a6ec18be8fa014a5ff5e7fa`.
- 기존 운영: GitHub Pages 정적 HTML/JavaScript. 로컬 실행은 Python 정적 HTTP 서버.
  기존 Python 학습 백엔드나 루트 package/pyproject manifest는 없습니다.
- 메뉴는 `site-navigation.mjs`와 기존 공유 내비게이션 문서를 통해 구성됩니다.
  브라우저 저장소 및 Supabase 기반 기존 데이터 경로가 있으나 수정하지 않았습니다.
- 학습 연산을 GitHub Pages에 올릴 수 없으므로 별도 로컬 Python 서비스가 필요합니다.
  향후 기본 운영은 localhost로 제한하고 정적 페이지와 로컬 서비스의 origin 차이를 해결해야 합니다.
- 이번 변경은 검증 도구·보고서·생성물 ignore 규칙입니다. 기존 UI, 메뉴, 학습 기능,
  저장 키, 공유 데이터, 배포 설정을 바꾸지 않았습니다. 홈페이지 메뉴는 아직 추가하지 않았습니다.
- 실행 위치는 선택된 Cloud **CPU** 환경입니다. 사용자 PC의 OS·설치 권한·CPU·RAM·
  영구 작업 경로는 아직 확인되지 않았으며, 이 측정값을 사용자 PC 성능으로 간주하지 않습니다.

환경은 Linux x86_64, Python 3.12.14입니다. CPU affinity는 3개지만 cgroup quota는
`200000/100000`으로 **2코어 상당**, 메모리 한도는 **8 GiB**입니다.
의존성은 프로젝트 전용 venv에 설치했습니다. 기존 OS/Python 패키지를 교체하지 않았습니다.

## 소스 고정과 라이선스

| 조사 대상 | 커밋 | 이번 검증 |
| --- | --- | --- |
| [microduck_rl](https://github.com/pollen-robotics/microduck_rl) | `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf` | 실제 CPU 학습·저장·재생 |
| [microduck-challenges](https://github.com/pollen-robotics/microduck-challenges) | `5cee942d8b434aafd395070facb659034aac3b5e` | 설정·AGENTS·의존성 조사 |
| [microduck-arena](https://github.com/pollen-robotics/microduck-arena) | `69ff0f00a4b88760d8964e39f1d7395ee44cae70` | Workshop 코드·가이드·의존성 조사 |
| [Rhoban BAM](https://github.com/Rhoban/bam) | `7aa9bb8c2d6d926fb60972e3de121893a3d7d6ec` | 공식 RL lock의 actuator 의존성 |

RL과 Challenges의 루트 AGENTS.md를 읽었습니다. Arena 루트에는 AGENTS.md가 없습니다.
현재 범위는 평지 velocity task이며 Sprint 등 challenge 학습은 실행하지 않았습니다.

RL 코드/XML은 Apache-2.0, RL의 지정된 STL은 Pollen Robotics의 **CC BY-NC-SA 4.0**입니다.
원문은 해당 커밋의 `LICENSE` 및 `LICENSE-MODELS.md`입니다. Arena/Challenges는 조사한
루트에서 프로젝트 전체 LICENSE를 찾지 못했으므로 UI 코드를 MyDesk에 복사·재배포하지
않았습니다. 하위 자산의 별도 라이선스를 전체 코드의 라이선스로 간주하지 않습니다.
원본 모델·mesh·Workshop 코드는 이번 MyDesk 변경에 포함하지 않습니다.

세 저장소의 최신 커밋을 조사했다는 사실이 이 조합의 호환성을 뜻하지 않습니다.
Challenges의 lock은 별도 RL branch/BAM commit을 가리킵니다. 완성 단계에서는
Workshop과 학습 정책의 관측/출력 계약이 맞는 조합을 추가로 선정해야 합니다.

## 공식 엔진 CPU 검증

- `mjlab==1.3.0`, `mujoco==3.10.0`, `mujoco-warp==3.8.1`, `warp-lang==1.12.0`,
  `rsl-rl-lib==5.0.1`, `torch==2.9.1+cpu`, `torchvision==0.24.1+cpu`.
- 공식 RL lockfile의 registry 버전을 제약으로 적용하고 CPU 인덱스를 사용하는 별도
  [프로파일과 lockfile](../../tools/microduck_cpu/README.md)을 보존했습니다.
- `CUDA_VISIBLE_DEVICES=''`, CPU-only torch의 `torch.version.cuda is None`,
  `torch.cuda.is_available() == False`를 확인했습니다. Warp 선택 장치는 `cpu`입니다.
  Warp wheel의 bundled CUDA toolkit 표시는 CUDA 연산을 실행했다는 뜻이 아닙니다.
- HF는 offline, W&B는 disabled, logger는 TensorBoard로 설정했습니다.
  학습 검증은 네트워크가 차단된 sandbox에서 실행했습니다. HF Jobs·로그인·원격 학습·
  GPU를 실행하지 않았습니다.
- 실제 `train Mjlab-Velocity-Flat-MicroDuck --help` 결과를 저장했습니다.
  `--gpu-ids {None}`와 CPU 장치 선택 경로는 설치된 CLI/소스에 존재합니다.
  존재하지 않는 `--device cpu` 학습 옵션을 만들지 않았습니다.
- 검증 사본에서 패키지 인덱스만 CPU로 변경했습니다. 공식 환경·reward·BAM·PPO 코드는
  수정하지 않았습니다. 테스트 파라미터는 환경 수, Seed, logger, epoch/minibatch뿐입니다.

처음에는 최신 간접 의존성의 `mujoco-core`와 MuJoCo 3.10.0 바이너리가 충돌했습니다.
공식 lock의 버전 제약으로 해결했습니다. 읽기 전용 HOME 때문에 캐시 생성도 실패하여
프로젝트 아래의 XDG/Matplotlib/Warp 캐시를 지정했습니다.

첫 harness는 logger 초기화 전 저장과 학습이 끝난 동일 runner로 복원하는 문제가 있었습니다.
공식 설정 `upload_model=False` 및 **새 runner 복원**으로 수정했습니다. 후자의 실패는
inference tensor인 normalizer를 제자리 갱신할 수 없다는 PyTorch 오류였습니다.
최종 benchmark와 별도 프로세스 검증은 통과했습니다. 이전 실패 로그도 `evidence/attempts/`에 보존했습니다.

## 실제 모델 계약

- 선택 task: `Mjlab-Velocity-Flat-MicroDuck`, layout `mouth-v1`.
- Actor **65D**, action **15D**. 과거 61D/14D를 추정 적용하지 않았습니다.
  Critic은 별도 80D이며 학습 로그에서 확인됩니다.
- Action 순서: 왼쪽 hip_yaw/hip_roll/hip_pitch/knee/ankle → neck_pitch/head_pitch/
  head_yaw/head_roll → mouth → 오른쪽 hip_yaw/hip_roll/hip_pitch/knee/ankle.
- 물리 timestep **0.005 s**, decimation **4**, 정책 제어 주기 **0.020 s (50 Hz)**.
- 공식 walk XML에서 질량 합계 **0.820658 kg**, 액추에이터 **15개**를 읽었습니다.
  관절 한계·초기 자세·XML actuator gain/bias·질량/관성·collision mask·마찰은
  `evidence/model-audit.json`에 기록했습니다. XML 기본 PD와 학습 시 BAM은 구분합니다.
- 학습 시 실제 BAM은 `m6`, plastic XL330 10개/metal XL330 5개로 초기화됐습니다.
  지연·voltage/friction 특성은 공식 구성에서 유지했습니다.
- `evidence/config/official-contract.json` 및 YAML에 공식 observation/action 설정,
  reward 함수·초기 가중치·curriculum·termination·PPO 기본값을 보존했습니다.
  가중치만 보고 penalty 부호를 해석하지 말고 함수와 함께 읽어야 합니다.

XML 기본 모터에 한해 1,000 native MuJoCo physics step에서 유한값을 확인했습니다.
측정값 약 **18,010 physics step/s**는 BAM 학습 환경이나 PPO 처리량이 아닙니다.

## 1/2/4/8 환경 실측

각 프로세스는 Seed 1, 공식 512/256/128 네트워크, zero-action 제어 24 step,
PPO rollout 24 step, **epoch 1 / minibatch 1**, PT 저장·새 runner 복원을 실행했습니다.
원본 reward/DR/curriculum은 이 사전 smoke test에서 유지했습니다. 평지 초기 운영용으로
명령을 고정하고 복잡한 curriculum을 제외하는 설정은 아직 구현하지 않았습니다.
커널 컴파일을 포함한 첫 검증은 약 165초였으며 아래 프로세스는 공유된 커널 캐시를 사용했습니다.

| 환경 수 | PPO learn 구간 환경 step/s | 프로세스 peak RSS GiB | 평균 CPU % (1코어=100) |
| --- | ---: | ---: | ---: |
| 1 | 12.59 | 1.33 | 98.1 |
| 2 | 16.60 | 1.35 | 98.8 |
| 4 | 27.59 | 1.33 | 98.8 |
| 8 | 46.53 | 1.33 | 98.7 |

RSS/CPU는 0.2초 주기로 프로세스를 샘플링했습니다. CPU %는 초기화 포함 프로세스
전체 구간 평균이며 시스템 전체 CPU 점유율이 아닙니다. learn 시간에는 해당 1-iteration
실행의 logging/자동 checkpoint/export 비용이 포함됩니다. 반복 측정·오차 범위는 없습니다.
이 작은 표본은 공식 기본 **5 epoch / 4 minibatch**의 장시간 throughput을 보장하지 않습니다.
이 테스트 설정을 단순 외삽하면 100만 step은 4환경 약 10.1시간, 8환경 약 6.0시간이나,
이는 운영 ETA나 수렴 시간 약속이 아닙니다. 운영 설정으로 재측정해야 합니다.

4환경은 초기 자원 균형 검토값으로 유지하고 8환경은 처리량 후보로 남깁니다.
사용자 PC가 확인되면 여유 코어/메모리와 실제 운영 PPO 설정으로 다시 결정합니다.
A의 기능 검증이 통과했고 별도 처리량 목표가 아직 없으므로 **B로 전환하지 않았습니다**.
B의 Gymnasium/SB3 이식은 구현·검증되지 않았습니다.

## 가중치·복원·재생·export 증거

- 1환경 actor `mlp.0.weight` 최대 절대 변화: **0.0006666667759418488**.
  다른 환경에서도 actor/critic 실제 weight tensor 변화를 각각 기록했습니다.
- PT는 optimizer와 observation normalizer를 포함합니다. SHA-256/크기는
  `evidence/checkpoints.json`, 상세 변화는 각 `probe-a.json`에 기록했습니다.
- 별도 Python 프로세스가 1환경 `updated.pt`를 읽어 actor/critic/optimizer/normalizer를
  **정확 비교**한 후 Seed 101로 24 control step(0.48초)을 headless 재생했습니다.
  실제 root pose와 관절 좌표는 `evidence/replay/replay.json`에 있습니다.
- 공식 exporter를 CPU에서 실행하고, 같은 실제 관측에 대한 ONNX Runtime
  `CPUExecutionProvider`와 PyTorch 출력을 매 step 비교했습니다.
  입력 `[1,65]`, 출력 `[1,15]`, 최대 절대 오차 **1.1920928955078125e-06**.
  실물 actuator/controller와의 호환·ONNX 배포 완료를 의미하지 않습니다.
- 또 다른 프로세스에서 같은 checkpoint로 추가 PPO update를 실행했습니다.
  `common_step_counter` **48 → 72**, 신경망 weight 추가 변화를 확인했습니다.
  원본 runner의 1-iteration `iter` 필드는 0이므로 임의로 증가시켜 보고하지 않았습니다.

PT/ONNX/커널 캐시는 현재 Cloud 작업 공간에 보관하고 Git에서 제외했습니다.
로그의 Git 사본은 ANSI 색상과 줄 끝 공백만 제거했습니다. 원본 `.raw.log`는 로컬에 보존했습니다.
사용자 PC의 영구 데이터 경로에 설치된 상태는 아닙니다. 이 검증은 렌더 영상,
완전한 episode 평가, 초기/중간/최종 성능 비교, 보행 성공률 검증을 포함하지 않습니다.

## Workshop 연동 판단과 다음 단계

선택 Arena의 `arena/workshop/app.py`는 `nvidia-smi` 존재 여부로 로컬 시작을 제한합니다.
그러나 그 검사만 제거하면 된다고 판단할 수 없습니다. `arena/constants.py`는
**61 관측 / 14 출력**이고 Workshop publish/evaluation 경로도 이 계약을 사용합니다.
이번 공식 RL은 **65/15**입니다. Workshop은 challenge 중심이며 flat velocity task의
local training ticket도 추가로 연결해야 합니다. iframe/CSP/인증·origin 검증은 미수행입니다.

다음 구현은 사용자 PC의 OS/권한/영구 작업 경로를 확인한 후, 호환되는 Workshop/RL
조합을 선정하거나 이 65/15 계약을 처리하는 로컬 adapter 범위를 확정하는 것입니다.
그 다음 평지 전용 설정, 프로세스 관리·Stop, 로그 API, 고정 Seed 평가·실제 3D 재생,
MyDesk 메뉴/대시보드를 순서대로 붙여야 합니다. 이번 단계에서 UI를 완성한 것으로
표시하거나 가상 수치·대체 오리 애니메이션을 만들지 않았습니다.

검증 도구 재현 방법은 [tools/microduck_cpu/README.md](../../tools/microduck_cpu/README.md)에 있습니다.
준비 스크립트와 frozen lock의 오프라인 재설치, Python 구문 검사, Git whitespace 검사를 통과했습니다.
기존 앱 실행 코드를 바꾸지 않아 기존 UI 회귀 suite는 실행하지 않았습니다.
