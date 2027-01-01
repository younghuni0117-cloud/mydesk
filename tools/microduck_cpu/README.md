# Microduck CPU 사전 검증

MyDesk 기존 페이지를 변경하지 않는 1단계 검증 도구입니다. 플랫폼 전체 구현이나
보행 정책 완성을 의미하지 않습니다. 실측 보고서는 [단계 보고서](../../docs/microduck/phase-1.md)를 참고하세요.

설치 프로파일은 **Linux x86_64/aarch64 / Python 3.12 / uv**를 포함합니다. 실제 실행은
x86_64에서 검증했고 aarch64는 의존성 해결을 확인했습니다. Android/Termux Debian 실행은
[기기 점검 절차](../../docs/microduck/android.md)가 필요합니다. 전역 Python이나 기존 브라우저 저장 데이터를 수정하지 않습니다.

## 초기 준비

저장소 루트에서 실행합니다. 최초 준비·설치만 인터넷이 필요합니다.

```sh
python tools/microduck_cpu/prepare.py
uv sync --frozen --project .microduck-validation
```

`sources.json`의 공식 커밋을 내려받고, 검증 사본의 PyTorch 인덱스만 CPU 인덱스로
변경합니다. 물리 모델·BAM·PPO 코드는 바꾸지 않습니다. `uv.lock`은 이 CPU 프로파일의
전체 해결 결과이며 공식 RL lockfile의 버전 제약을 사용합니다. Challenge/Workshop
커밋은 조사 대상이며, 이 세 저장소의 조합이 호환된다는 의미는 아닙니다.

STL은 Pollen Robotics의 CC BY-NC-SA 4.0 자산이며 공식 소스에서 직접 받습니다.
MyDesk에는 원본 모델/mesh나 Workshop 코드를 재배포하지 않습니다.

## 오프라인 CPU 검사

```sh
.microduck-validation/.venv/bin/python tools/microduck_cpu/model_audit.py \
  .microduck-validation/microduck_rl .microduck-validation/results/model-audit.json
.microduck-validation/.venv/bin/python tools/microduck_cpu/benchmark_a.py \
  .microduck-validation/results/benchmarks
.microduck-validation/.venv/bin/python tools/microduck_cpu/replay_a.py \
  .microduck-validation/results/benchmarks/1/updated.pt \
  .microduck-validation/results/replay \
  --cache .microduck-validation/results/benchmarks/cache
.microduck-validation/.venv/bin/python tools/microduck_cpu/probe_a.py \
  .microduck-validation/results/resume \
  --checkpoint .microduck-validation/results/benchmarks/1/updated.pt \
  --cache .microduck-validation/results/benchmarks/cache
.microduck-validation/.venv/bin/python tools/microduck_cpu/dump_config.py \
  .microduck-validation/results/config
```

`benchmark_a.py`는 1/2/4/8 환경을 **순차 실행**하며, 각각 24 zero-action 제어 step과
24-step PPO rollout 1회, optimizer update, PT 저장 및 새 runner 복원을 검사합니다.
신경망은 공식 512/256/128 구조를 유지하고 테스트에서만 epoch/minibatch를 각 1로
줄입니다. 공식 기본값 5 epoch/4 minibatch에서의 장시간 성능과 구분해야 합니다.
`--timeout` 기본값은 프로세스당 900초이며 Linux process group을 정리합니다.
처리량의 분모는 physics step이 아닌 **환경 제어 transition**입니다.

학습 코드에서 CUDA 장치를 숨기고 CPU-only torch를 확인합니다. 외부 logger를 쓰지
않으며 HF는 offline, W&B는 disabled로 설정합니다. 검증 실행은 네트워크가 차단된
sandbox에서도 통과했습니다. Warp wheel에는 CUDA 관련 라이브러리가 포함되지만
실제 선택 장치는 `cpu`이고 CUDA 드라이버·GPU는 사용하지 않습니다.

`replay_a.py`는 별도 프로세스에서 actor/critic/optimizer/normalizer를 정확 비교한 뒤,
Seed 101로 24 제어 step을 headless 재생합니다. 공식 exporter의 ONNX와 PyTorch 출력을
매 step 비교합니다. `replay.json`은 실제 위치/관절 상태 기록이며 렌더 영상은 아닙니다.
PT 파일은 Python 객체를 포함하므로 이 도구가 생성한 신뢰 가능한 체크포인트만 사용하세요.

이 폴더의 probe/benchmark/replay는 사전 검증 CLI입니다. 새 로컬 API·작업 관리·모바일
화면은 `microduck_service`와 [Android 실행 문서](../../docs/microduck/android.md)를 참고하세요.
[고정 Seed 평가·3D Viewer·검증된 CPU export](../../docs/microduck/phase-3.md)는 별도 서비스에서 제공합니다.

설치 후 Android의 실제 CPU 전체 점검은 `bash tools/microduck_cpu/android-verify.sh`를
권장합니다. 서비스 lock·시간·RSS 감시와 실패/중단 기록을 포함해 위 probe/replay와
adapter 학습·독립 평가를 순차 실행합니다. [자동 점검 보고서](../../docs/microduck/phase-5.md)를
참고하세요. 위 개별 사전 검증 CLI를 직접 실행하면 통합 점검의 전체 lock/자원 감시가
자동 적용되지는 않습니다.
ONNX 생성은 실물 로봇 배포 검증을 의미하지 않습니다. 생성물은 로컬에 보관하고 Git에서는 가상환경·커널 캐시·PT/ONNX를 제외합니다.
