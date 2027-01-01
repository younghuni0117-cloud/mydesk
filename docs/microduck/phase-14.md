# 14단계: 낙상 진단과 공식 접촉 보상 3개

## 낙상 진단 결과

공식 고정 모델·MuJoCo3.10.0·실제 BAM 수식으로 3초 동안 HOME 관절 목표값만 유지했습니다.
이는 신경망 정책이나 보행 제어기가 아닌 물리 검사용 입력입니다. 기존 모델의 지면·발
collision geometry/질량/마찰은 바꾸지 않았습니다. 선정 walk 모델은 발이 지면과 충돌하고
일부 몸체 geometry는 자기 충돌 전용입니다. 넘어졌을 때 몸체가 지면 아래로 내려간다고
해서 모델 전체에 지면 충돌이 없다고 해석하지 않습니다.

| 물리 경로 | 첫 낙상(s) | native/WASM qpos 최대오차 | qvel 최대오차 |
|---|---:|---:|---:|
| 기존 브라우저와 같은 연속 mj_step | 2.12 | 7.83×10⁻¹⁵ | 5.12×10⁻¹³ |
| 제어 주기마다 forward 추가 | 2.10 | 4.37×10⁻¹⁴ | 1.45×10⁻¹² |

공식 mjlab CPU 환경도 별도 실행했습니다. 진단 중 reset이 낙상 궤적을 가리지 않도록
종료 조건만 비활성화하고 zero action을 150 control step 적용했으며 **약1.38초에 낙상**했습니다.
기본 BAM 전압 범위6.5~8.2V/강하0~0.2 등 공식 경로와 고정7.5V/강하0.1 브라우저 경로,
Warp float32와 native/WASM float64, 관측·delay 등의 차이가 있으므로 두 경로가 같은
환경이라고 주장하지 않습니다. 이번에는 여러 noisy 초기조건이나 실제 학습된 공식 정책의
안정성을 검사한 것이 아닙니다. 원자료는 `native-contact-diagnostic.json`입니다.

공식 `ManagerBasedRlEnv.step`은 decimation 후 보상/종료를 계산하고 **forward를 호출한 뒤**
다음 control step으로 넘어갑니다. 기존 브라우저에는 이 경계 forward가 없었습니다.
이 시점 차이는 실제 궤적에 영향을 주지만 위 시험에서는 낙상을 해결하지 못했습니다.
따라서 낙상의 유일한 원인으로 단정하거나 보행이 개선됐다고 표시하지 않습니다.

## 접촉 센서와 공식 보상 이식

공식 compiled model에 이미 포함된 `mjSENS_CONTACT`의 좌/우 발 found·force와 자기 충돌
found를 실제 `sensordata`에서 읽습니다. 주소/차원/객체/센서 설정과 실제 발 site ID를
`contact-profile.json`에 고정합니다. raw MuJoCo contact 수를 임의 기준으로 다시 분류하지
않고 선정 공식 센서의 reduction/num_slots 의미를 유지합니다.

추가3개는 Microduck source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`, 실제 mjlab1.3.0
설정과 함수에서 읽었습니다. 코드 라이선스는 Apache-2.0이며 원문/출처는 기존 NOTICE에
보완했습니다. 모델/mesh CC BY-NC-SA4.0 조건도 그대로입니다.

| 보상 | 공식 weight | 실제 원시 함수 |
|---|---:|---|
| air_time | +3 | 명령 크기>0.01일 때 현재 공중 시간이 엄격히0.125~0.300초 사이인 발 개수 |
| foot_slip | −0.1 | 명령 크기>0.01일 때 접촉 중인 발 site의 world xy 속도 제곱합((m/s)²) |
| self_collisions | −1 | history 없는 선정 센서의 found 합(접촉 수) |

기여도는 함수값×weight×0.02초입니다. air_time은 착지 때 지급하는 다른 구현으로 대체하지
않았습니다. 실제 contact sensor source와 같은 physics substep 갱신/float32 시계·누적을
사용합니다. reset에서 시간/공중·접촉 이력을 지웁니다. 미완료 episode를 완료 통계로 세지
않으며 Worker 재시작은 기존처럼 초기 물리 자세와 센서 이력에서 시작합니다.

발 속도는 공식 mjlab의 `cvel + angular × (site position − subtree COM)` 수식으로
계산합니다. 초기 대조에서 WASM `mj_objectVelocity`에 일반 JS 출력 배열을 전달하면
출력이0으로 남는 문제를 발견해 그 구현을 채택하지 않았습니다. 실제 site/cvel/COM
데이터를 쓰는 공식 수식으로 바꾼 뒤 native 값과 검증했습니다. 가짜0 속도로 보상을
계산하거나 미끄러짐이 없다고 표시하지 않습니다.

## v4 선택형 프로필과 호환

`contact-v4`는 기존 v3의10개에 위3개를 더해13개 보상을 사용하며 공식 control-boundary
forward를 적용합니다. 따라서 보상만 변경한 A/B 실험은 아닙니다. identity는 별도
`browser-contacts-v4:...`이며 센서 mapping/가중치/시계/forward 계약을 포함합니다.
기본값은 여전히 v2이며 기존 v1/v2/v3 계약·checkpoint identity는 바꾸지 않습니다.
재개는 저장 프로필을 유지하고 보상이 다른 warm start는 actor/log-std/normalizer만 복사,
critic/Adam/counter/RNG는 새로 시작합니다.

발 높이 raycast 기반 foot_clearance와 foot_swing_height는 아직 이식하지 않았습니다.
body_pose_tracking/head_pose_bias도 선정 설정 weight0으로 비활성화합니다.13개라는 수가
공식 전체 환경/Workshop/PT/실물 호환을 뜻하지 않습니다. 원래4개 기본 보상의 근사,
noise·delay·randomization/학습 구현 차이도 남습니다.

메인 한눈 배치를 유지하고 설정에서 v4를 선택합니다. 상세 패널에 실제13개 항목 기여도와
최근 step 좌우 접촉/공중시간/자기 충돌을 표시합니다. 이전 로그에 없으면 N/A입니다.
화면은 실제 저장된 metric을 쓰며 보상 수치만으로 보행 성공을 판정하지 않습니다.

## 수치 검증

Linux Chromium이며 폴드8 실기기가 아닙니다. 원자료는 `evidence/phase-14/`입니다.

- 공식 CPU 함수128개 입력과 JS 추가3개 보상을 비교해 오차10⁻¹² 이내를 확인.
- 실제 source의600 physics substep 접촉 이력과 JS float32 clock/공중·접촉 시간을 정확히
  대조하고 reset0도 확인. 경계0.125/0.300초의 strict 비교와 명령0 gating도 검사했습니다.
- native/WASM8개 실제 물리 상태에서 접촉·접촉력 최대오차1.74×10⁻¹⁴,
  발 world 속도2.78×10⁻¹⁷, 추가 보상6.94×10⁻¹⁸.
- 동일 초기 상태의3초/600 physics step에서 위 표의 실제 qpos/qvel 오차를 확인했습니다.

## 실제 PPO·호환·평가 결과

기존v1 48-step hash `c30f7750…`, v2 288-step `7628f4d4…`, v3 120-step hash를
이전 단계와 정확히 재현했습니다. v3→v4 warm start에서 critic 초기화/원본hash 보존과
실제24-step update를 확인했습니다. v4는 Seed1/48 update/1,152 step/Adam96을 실행해
매 update 실제 actor 변화,13개 항목합=총 Reward(오차10⁻¹² 이내), 음수 비용 부호와
47개 rollout 경계의 물리·접촉시계 fingerprint 연속성을 확인했습니다.

v4 백업을 새 브라우저 컨텍스트에 가져와 추가 update 후1,176 step/Adam98로 재개했습니다.
물리/접촉 이력은 초기화하고 `physicsResumeResets=1`로 기록하며, optimizer 재개와
물리 snapshot 복원을 혼동하지 않습니다. 평가 전후 policy/normalizer hash도 같습니다.

목표5초 독립 평가(고정 초기조건1개)에서 결과는 다음과 같습니다.

| v4 정책 | 실제 시간(s) | 순이동(m) | 경로 길이(m) | 몸체 전진속도 MAE(m/s) | 결과 |
|---|---:|---:|---:|---:|---|
| 초기 | 1.02 | 0.10969 | 0.11164 | 0.08883 | 낙상 |
| 1,152-step 후 | 0.66 | 0.10444 | 0.12356 | 0.28332 | 낙상 |

**보행 성능은 미달이며 짧은 실험에서는 악화됐습니다.** 평가 air_time 기여도는0→0.06으로
생겼지만 더 일찍 넘어져 발을 잠깐 띄운 것을 보행 성공으로 해석하지 않습니다. 총 평가
Reward도5.76893→2.60685입니다.13개 함수를 계산했다는 사실과 학습 성능 달성은 별개입니다.
원자료는 `contacts.json`이며 길어진 학습이나 여러 Seed의 수렴 결과는 아닙니다.
따라서 기본 프로필은 v2로 유지하고 v4를 실험용 선택지로 제공합니다. 보상과 forward가
함께 바뀐 실험이므로 어떤 변경이 악화를 일으켰는지는 분리 실험이 필요합니다.

추가 회귀에서 기본v2의48→72 step 오프라인 새로고침/재개, gzip 저장·가져오기,
독립 평가/실제 mesh 재생, 정상/강제 중단과 기기 보고서를 통과했습니다(`ui.json`).
배포용 contact metadata를 CPU exporter로 다시 생성해 byte-for-byte 일치도 확인했습니다.
8개 CSS viewport(720×720/840×540 등)의 주요 영역 무스크롤 배치와 패널/메뉴 접근도
통과했습니다(`layout.json`). 실제 Fold8의 주소창·절전·발열 검증을 뜻하지 않습니다.
생산 v4 환경 경로의3초 HOME 궤적도 native의 boundary-forward 궤적과 위 오차로 일치합니다.

실제 격리 시험 서버에서 v4 48 step/Adam4/13개 항목과 실측 좌우 접촉값을 확인했습니다
(`trial-runtime.json`). 새 모듈·metadata는200, developer probe/fixture/private 입력과
학습 API는404이며 loopback와 비루프백 응답을 확인했습니다(`trial-http.json`).
기존 main/GitHub Pages는 병합하지 않고 초안 PR·본인 전용 시험 주소에만 반영합니다.

## 재현

개발자 전용이며 휴대폰 설치 명령이 아닙니다.

```sh
.microduck-validation/.venv/bin/python tools/microduck_browser/diagnose_contacts.py
.microduck-validation/.venv/bin/python tools/microduck_browser/export_contact_reference.py
node --test tests/microduck-contact-rewards.test.mjs tests/microduck-browser-profiles.test.mjs
python scripts/verify-microduck-continuous.py --suite contacts
```

소스/모델은 고정하며 개발용 probe와 private diagnostic 입력은 hosted trial에 배포하지
않습니다. 배포용 metadata만 필요하면 exporter의 `--metadata-only`를 사용합니다.
실제 Fold8 성능·발열·절전, 다중 초기조건 평가/장시간 수렴, GitHub 자산 실제 첨부와
재다운로드, 남은 발 높이 보상, CPU2/4/8 성능 및 정식 main 반영은 후속 검증입니다.
