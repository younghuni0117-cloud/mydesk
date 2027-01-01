# 브라우저 실행 개발 검증 도구

**휴대폰 사용자를 위한 설치 절차가 아닙니다.** 사용자 목표는 홈페이지에서 설치 없이
실행하는 것입니다. 여기의 Python/Node는 개발 환경에서 모델·WASM·기준 계산을 준비하고
검증할 때만 사용합니다. 현재 홈페이지 기능과 CPU 설정은 docs/microduck/production.md를 참고하세요.
아래 초기 probe 설명은 개발 이력이며 사용자에게 설치를 요구하지 않습니다.

엔진은 공식 `@mujoco/mujoco@3.10.0` 단일 스레드 CPU WASM입니다. npm tarball SRI와
추출 파일 SHA-256은 `sources.json`에 고정했습니다. 원본 모델/컴파일된 모델/WASM binary는
로컬 검증 폴더에만 두며 Git에 포함하지 않습니다. 모델 및 데이터 라이선스는
`docs/microduck/third-party/NOTICE.md`를 확인하세요.

이전 CPU 검증의 잠긴 개발용 venv와 공식 source checkout을 재사용하는 명령입니다.
최초 엔진 다운로드 이후 검사는 네트워크 없이 로컬 정적 파일만 사용합니다.

```bash
python tools/microduck_browser/fetch_engine.py
.microduck-validation/.venv/bin/python tools/microduck_browser/reference.py \
  --source .microduck-validation/microduck_rl \
  --output .microduck-validation/browser/native-reference.json
.microduck-validation/.venv/bin/python tools/microduck_browser/bam_reference.py \
  --output .microduck-validation/browser/bam-reference.json
.microduck-validation/.venv/bin/python tools/microduck_browser/export_bam_bridge.py \
  --output .microduck-validation/browser/bridge
.microduck-validation/.venv/bin/python tools/microduck_browser/prepare.py \
  --source .microduck-validation/microduck_rl \
  --package .microduck-validation/browser/npm/package \
  --output .microduck-validation/browser/site \
  --bam-reference .microduck-validation/browser/bam-reference.json \
  --bam-bridge-dir .microduck-validation/browser/bridge --ppo-smoke
node tests/microduck-browser-ppo.test.mjs
node scripts/verify-microduck-bam.mjs
.microduck-validation/.venv/bin/python scripts/verify-microduck-wasm.py
```

`verify-microduck-wasm.py`의 서버는 loopback에 정적 파일만 제공합니다. 학습 HTTP API나
Python 학습 worker가 아닙니다. 실제 계산은 Chromium의 Dedicated Worker에서 수행합니다.
검사는 SharedArrayBuffer/COOP/COEP 없이 실행하며, 실제 기기나 보행 수렴을 대신하지 않습니다.

원본 XML의 position actuator 검증, 공식 compiled model의 BAM 폐루프 비교, 실제 PPO와
IndexedDB/새 Worker 재개를 분리 기록합니다. PPO는 명시한 축소 smoke profile입니다.
공식 전체 reward/관측 noise/랜덤 delay 환경과 같다는 의미가 아닙니다. 다음 단계 UI가
완료되었다고 표시하지 않습니다. 자세한 결과는 `docs/microduck/phase-7.md`에 있습니다.

## 선택형 v3 보상 검증

고정된 native CPU venv의 mjlab1.3.0/공식 Microduck 환경에서 실제 보상 함수와 mapping을
읽습니다. 휴대폰 설치 명령이 아닙니다. 원본 checkout HEAD/CPU Torch/모델 hash를 검증하며,
메타데이터는 공개 자산, 대조 fixture는 개발 검증에만 사용합니다.

```sh
PYTHONPATH=. .microduck-validation/.venv/bin/python tools/microduck_browser/export_reward_reference.py
node --test tests/microduck-state-rewards.test.mjs tests/microduck-browser-profiles.test.mjs
python scripts/verify-microduck-continuous.py --suite rewards
```

`--suite rewards`는 실제 WASM의 필드 대조, 기존hash,10-term PPO,동일 예산 비교,
v3 백업/새 Worker 재개를 실행합니다. 기본 프로필은 v2이며 공식 전체 환경이 아닙니다.
새 수식의 출처/라이선스는 `docs/microduck/third-party/NOTICE.md`에 기록합니다.

## 접촉/낙상 진단 (14단계)

개발용 `diagnose_contacts.py`는 공식 BAM/native MuJoCo와 실제 mjlab CPU zero-action
3초 진단을 실행해 private contact-diagnostic.json을 남깁니다. `export_contact_reference.py`는
실제 내장 센서/site mapping과3개 보상 설정을 읽고128개 함수/600개 센서 시간/8개 물리
대조 fixture를 생성합니다. metadata만 필요하면 `--metadata-only`이며 bundle이 사용합니다.
`python scripts/verify-microduck-continuous.py --suite contacts`로 실제 WASM/PPO/재개를 검증합니다.
보행 성능은 미달이며 자료는 `docs/microduck/phase-14.md`에 기록합니다.

## Terrain height (15단계)

개발용 `export_height_reference.py`는 source 함수192개 연속 계산과 실제 CPU Warp의12개
terrain-height 상태를 대조 fixture로 생성합니다. `--metadata-only`는 배포용 설정만 생성하며
bundle에서 호출합니다. `--suite heights`는 실제 WASM ray/센서 시점/물리 보존 및 v5 PPO·
호환·백업 재개를 검사합니다. 범위/명시적 reset 차이는 `docs/microduck/phase-15.md`에 있습니다.

## 수치 감사 (16단계)

`make_ppo_audit.mjs`→`audit_ppo.py`는 같은 NN/관측/행동/mini-batch 순서의 CPU Torch
oracle을 생성합니다. 극단 확률비에서 기존 gradient 오류를 재현하고 v6 수정과 비교합니다.
`export_base_reference.py`는 실제4개 source 함수/객체 mapping 대조를 생성합니다.
`--suite audit`는 실제 교차 조건15개, `--suite audit-ui`는 호환/저장/학습률 재개를 검사합니다.
모두 개발용이며 폴드8 설치 명령이 아닙니다. 범위/한계는 phase-16.md에 있습니다.

## 탐색·보행 근거 (17단계)

`--suite exploration`은 실제3 policy seed×4조건을 각2,304 control step/Adam192로 비교합니다.
`--suite exploration-ui`는 v7의96-step/std0.2 생성·복원·저장 설정 재개와 평가 표시를 검사합니다.
`verify_exploration_package.mjs`는 위 UI에서 생성한 실제 파일을 수동 GitHub 패키지 형식으로
검증하고16단계 parser가 새 버전을 거부하는지 확인합니다. 업로드는 하지 않습니다.
LocomotionAudit는 읽기 전용 기록 분류이며 gait controller나 공식 성공 판정이 아닙니다.

### 속도 추종 보상 통제 실험 / 관측 계약 감사

`python scripts/verify-microduck-continuous.py --suite reward-ablation`은 실제 CPU WASM/PPO에서
3 Seed×3조건×2,304step을 순차 실행합니다. 선형 추종 weight만2→4 또는 std만√0.1→√0.02로
바꾸며, 모든 정책을 같은v6 평가 보상·물리 조건에서 다시 평가합니다. 기본v6/v7 설정은 바꾸지
않습니다. 결과는 `docs/microduck/evidence/phase-18/`, 실제 가중치/Adam/normalizer/RNG와
변경 config는 무시되는 `.microduck-validation/phase-18/checkpoints/`에 gzip으로 보존합니다.
개발용 schema/identity이며 홈페이지 가져오기·공식 PT/ONNX 호환 파일이 아닙니다.
파일 생성/복원 확인은 GitHub 원격 업로드 확인을 뜻하지 않습니다.

`.microduck-validation/.venv/bin/python tools/microduck_browser/audit_observation_contract.py`는
저장한 공식 YAML을 실행하지 않는 BaseLoader로 읽어 actor/critic·정규화·탐색/PPO 차이를
기록합니다. 공식 std_type=scalar는 action별 std15개 직접 학습이며 단일 공통 std가 아닙니다.
이 명령은 개발용이며 폴드8 설치 절차가 아닙니다.

### 초기 탐색std0.1/1.0 통제 비교

`python scripts/verify-microduck-continuous.py --suite std-ablation`은 같은v6 물리·보상·관측·PPO에서
초기 Gaussian std만 바꿔3 Seed×두 조건×2,304step을 실행합니다. 공식 초기값1.0만 비교하며
공식 std 직접 학습/critic/normalizer/전체 trainer와 동등하다는 뜻은 아닙니다.
실제 관절 목표 clipping도 읽기 전용으로 기록합니다. 로컬 archive는
`.microduck-validation/phase-19/checkpoints/`, 공개 실측은 `evidence/phase-19/`입니다.
`python tools/microduck_browser/summarize_std_ablation.py`로 archive hash를 재검증하고 요약합니다.
개발용 schema이며 홈페이지 프로필/초기값/기존 저장 파일은 변경하지 않습니다.

### Critic 입력·정규화 비교

`export_critic_reference.py`는 실제 source critic-only5개 함수와 rsl_rl 정규화의CPU fixture를
생성합니다. `node tests/microduck-critic.test.mjs`는 source 대조/정규화/기존수식 분리 no-op/
80D 가중치·RNG/optimizer·추가 normalizer 복원 및 다음 update 일치를 검사합니다.
`python scripts/verify-microduck-continuous.py --suite critic-ablation`은 실제 native/WASM 고정 상태
대조 후3 Seed×공유65D/별도65D정규화/추가80D관측을 학습 비교합니다. actor·보상·초기std1은
유지합니다.80D 순서는 adapter이며 공식 full critic 호환 파일이 아닙니다.
`python tools/microduck_browser/summarize_critic_ablation.py`로 로컬 archive/hash와 결과를 요약합니다.
원자료 `evidence/phase-20/`,실제모델 `.microduck-validation/phase-20/checkpoints/`.
홈페이지 추가 설치·기본값 변경이나 원격 모델 업로드 절차가 아닙니다.

### 고정 설정10배 학습량

`python scripts/verify-microduck-continuous.py --suite long-trial`은 같은v6/std1/공유65Dcritic에서
3 Seed×23,040step을 순차 실행합니다.2,304/4,608/9,216/13,824/23,040step마다 실제 모델을
저장·복원 검증하고5초 독립평가합니다. 최종은20초 canonical/pitch±0.02rad 초기조건도 따로
평가합니다. Seed당 training wall900초/suite1800초 한도이며 마지막 archive/중간 JSON을 보존합니다.
원자료 `evidence/phase-21/`,원본 모델 `.microduck-validation/phase-21/checkpoints/`.
`.microduck-validation/.venv/bin/python tools/microduck_browser/summarize_long_trial.py`는 실제
archive/hash와 학습 곡선을 확인하고PNG를 만듭니다. Fold8 설치 절차/보행 수렴 보장이 아닙니다.

연구용 Seed1 최종 모델을 기존 브라우저 형식으로 연결하려면 `node tools/microduck_browser/package_long_trial.mjs`
후 `python scripts/verify-microduck-continuous.py --suite long-ui`를 사용합니다. 실제 가져오기·평가·재개를
검증하며 실험80Dcritic에는 적용하지 않습니다. `store_long_backup.py`는 이 검증을 통과한 한 쌍만
기존 미공개 draft에 첨부하고 재다운로드 SHA를 확인하는 개발자용 도구입니다. 공개 발행/덮어쓰기나
홈페이지 자동 업로드 기능은 아닙니다. 원격 접근 권한이 있어야 하며 파일명/경로/초안 상태를 검증합니다.

정식 홈페이지 반영의 재현 가능한 짧은 기능 검사는 `node scripts/verify-microduck-live.cjs`입니다.
새 브라우저 저장소에서 메뉴/기본값/CPU한update만 확인하며 서버 사용자 데이터나 보행 성능은
검사·변경하지 않습니다. `evidence/production/live.json`에 실제 결과를 기록합니다.

실시간3D 기능검사는 `python scripts/verify-microduck-continuous.py --suite live-view`,
실제학습중8개viewport/정상중단 검사는 `--suite live-layout`입니다.표시 켜짐/꺼짐의 동일
checkpoint·물리상태를 대조하며 보행성능 검사가 아닙니다. `evidence/live-view/`에 실제값을 보존합니다.
