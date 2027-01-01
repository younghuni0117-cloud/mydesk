# 15단계: 실제 terrain ray와 발 높이 보상 2개

## 선정 소스와 지원 범위

Microduck RL `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`, mjlab1.3.0,
MuJoCo3.10.0 CPU 모델을 유지합니다. 공식 `foot_height_scan`은 발 site마다 중심1개와
반경0.04m 원의2개를 합친 **3개 ray**를 사용합니다. yaw 정렬, 아래 방향, 최대1m,
geom group0, 부모 body 제외, 최소 clearance reduction입니다. 실제 ray offset/direction,
site/geom ID와 함수·센서 파일hash를 `height-profile.json`에 기록합니다.

실제 pinned 모델에서 group0에 포함된 geometry는 위를 향하는 수평 지면 plane1개입니다.
브라우저는 공식 MuJoCo WASM `mj_ray`를 실제 호출해 거리/hit/miss를 계산합니다.
발 높이를 상수나 애니메이션에서 만들지 않습니다. 검증한 단일 수평 plane 외의 geometry,
기울어진 지면, 다른 ray 패턴은 거부합니다. 일반 rough terrain 구현 완료를 뜻하지 않습니다.
부모 제외/group filtering/max-distance와 all-miss fallback을 유지합니다. 이 모델의 down-ray
hit normal은 위 방향이므로 일반 backface/복잡한 지형 지원으로 확대 해석하지 않습니다.

## 공식 센서 시점과 보상

공식 env.step은 physics decimation → reward/termination → forward → sense → observation
순서입니다. 그래서 reward가 읽는 ray 높이는 **직전 control sense 결과**이고, 현재 접촉·
발 속도는 마지막 physics substep에서 파생된 값입니다. v5도 reset에서 센싱하고 매 control
끝 forward 뒤 다음 높이를 센싱하며, 현재 보상에는 저장한 직전 높이를 사용합니다.
이 높이 cache와 swing peak를 rollout fingerprint에 포함해 PPO update 경계에서 유지합니다.

| 추가 항목 | 공식 초기 weight | 계산 |
|---|---:|---|
| foot_clearance | −2 | 명령 크기>0.01일 때 Σ\|height−0.02m\|×발 xy 속력, 원시 단위m²/s |
| foot_swing_height | −0.25 | 공중 최고 높이를 유지하고 첫 접촉 때 Σ(peak/0.02m−1)², 무차원 |

원시 함수값×weight×0.02초를 합산합니다. swing의 peak/error/합산은 native float32 연산을
명시적으로 맞추며, first contact는 실제 접촉 시간>0이고 control_dt+원본abs_tol보다 작을
때입니다. 명령 gating과 착지 뒤 peak0도 유지합니다. 임의의 보행 주기나 발 궤적을 넣지 않습니다.

**명시적 차이:** 선정 원본 `feet_swing_height` 클래스에는 reset hook이 없습니다.
v5는 episode 간 낙상 전 peak가 넘어오지 않도록 환경 reset에서 peak를0으로 초기화합니다.
이는 원본과 같다고 주장하지 않는 adapter 수정이며 metadata의
`native_swing_reset_hook=false`, `peak_reset_on_environment_reset=true`로 계약에 넣습니다.
Worker 재시작 시 물리/접촉 시간/높이 cache도 다시 초기화하고 정책·optimizer·normalizer를
재개합니다. 물리 snapshot 저장/복원 기능은 아닙니다.

## 선택형 v5와 호환

`height-v5`는 기존 v4의13개에 위2개를 더해 선정 초기 설정의 **활성15개** 보상을 계산합니다.
weight0 body_pose_tracking/head_pose_bias는 계속 비활성화합니다. 공식 전체 관측/noise/
randomization·PPO·Workshop·실물과 동일한 환경이라는 뜻은 아닙니다. 기존4개 기본 보상의
근사와 고정 delay 등도 남습니다. 기본값은 v2로 유지합니다.

v1~v4 identity/계약은 바꾸지 않으며 v5는 `browser-heights-v5:...`로 구분합니다. 재개는
저장 프로필을 자동 유지합니다. 보상이 다른 warm start는 actor/log-std/normalizer만 복사하고
critic/Adam/counter/RNG를 초기화한 별도 run으로 만듭니다. 실제 설정과 lineage를 보관합니다.

메인 지표/그래프/실제 독립 평가3D 한눈 배치를 유지합니다. 설정에서 v5를 선택하며 상세
패널에서15개 보상과 직전 센싱 기준의 실제 발 높이를 확인합니다. 이전 기록에 높이가 없으면
N/A입니다. Reward 절대값을 다른 프로필과 같은 척도로 비교하지 않습니다.

## 수치 대조

모든 검증은 Linux Chromium/개발용 native CPU 환경이며 Fold8 실기기가 아닙니다.

- 실제 source 함수의192개 연속 입력: clearance 최대 절대오차1.39×10⁻¹⁷,
  swing 비용과 연속 peak state는 float32 기준 정확히 일치. 명령0/landing/reset도 검사.
  이 입력 fixture는 학습된 동작이나 성공률 자료가 아닙니다.
- 실제 Warp CPU terrain sensor와 WASM의12개 실제 모델 상태(기본/낙상/지면 아래/1m 초과):
  높이 최대오차2.98×10⁻⁸m, ray 거리2.23×10⁻⁸m. hit/miss 분류 일치.
- 생산 v5 환경에서150 control step/3초 동안 보상 높이=직전 sense cache임을 매번 검사.
  추가 ray/보상 계산 후 qpos는 기존 boundary-forward native 궤적과 최대4.38×10⁻¹⁴ 이내.
  이는 고정 HOME 물리 검증이며 학습하지 않은 해당 입력은 여전히 넘어집니다.

원자료: `evidence/phase-15/height-physics.json`, 개발용 numerical fixture.
모델·geometry·질량·관성·접촉 설정은 바꾸지 않았습니다.

## 실제 PPO·호환·저장과 독립 평가

v1 48-step/v2 288-step/v3 120-step hash를 이전 단계와 정확히 재현했고 v4의1,152-step
hash도 `fbb80c6d…`와 일치했습니다. v4→v5 warm start의 원본hash·critic 초기화와 실제
24-step update를 확인했습니다. 기존 정책의 원래 프로필 재개를 바꾸지 않습니다.

v5는 Seed1/48 PPO update/1,152 환경 step/Adam96을 실행했습니다. 모든 update에서
실제 actor 가중치 변화,15개 항목합=총보상(오차10⁻¹² 이내), 두 비용의 음수 부호,
47개 rollout 경계의 물리/접촉/높이 cache/peak fingerprint 연속성을 확인했습니다.
완료 episode35개는 전부 낙상으로 끝났으며 짧은 기능 시험이지 보행 습득 시험 통과가 아닙니다.
새 컨텍스트에 백업을 가져온 뒤 실제 추가 update로1,176 step/Adam98을 확인하고
`physicsResumeResets=1`로 물리/센서 재시작을 기록했습니다. 평가 중 정책/normalizer는
hash가 바뀌지 않았습니다. 원자료는 `heights.json`입니다.

목표5초의 고정 초기조건1개 독립 평가 결과입니다.

| v5 정책 | 실제 시간(s) | 순이동(m) | 경로 길이(m) | 몸체 전진속도 MAE(m/s) | 결과 |
|---|---:|---:|---:|---:|---|
| 초기 | 1.02 | 0.10969 | 0.11164 | 0.08883 | 낙상 |
| 1,152-step 후 | 0.38 | 0.10500 | 0.10976 | 0.36267 | 낙상 |

**보행 성능은 미달이며 이 짧은 실험에서 악화됐습니다.** 평가 Reward도5.75397→1.12074로
감소했습니다. air_time 기여도0→0.36을 얻었지만 더 빨리 넘어져 보행 개선으로 해석하지
않습니다. 원래4개 기본 보상의 근사·학습 구현·관측 정규화 차이와 매우 짧은 데이터 등이
남아 있으며, 이번 실험만으로 원인을 확정하지 않습니다. 활성 보상 개수와 보행 성능 달성은
구분합니다. 기본값은 v2로 유지하며 장시간/다중 초기조건 성능은 검증하지 않았습니다.

기본v2 전체 화면 회귀도 실제48→72 step/Adam4→6, 오프라인 새로고침·재개,
14,596,748-byte gzip 백업 저장/가져오기, 독립 평가3D, 정상/강제 중단, 기기 보고서로
통과했습니다(`ui.json`). 높이 metadata CPU 재생성도 byte-for-byte 일치했습니다.
새 프로필이 기본값이나 이전 작업의 재개 계약을 바꾸지 않음을 확인했습니다.

8개 CSS viewport(720×720/840×540 등)에서 주요 영역 무스크롤과 dialog/메뉴 접근을
유지했습니다(`layout.json`). 실제 Fold8 주소창·발열·절전 검증을 뜻하지 않습니다.
시험 서버의 새 runtime/metadata200과 developer probe/fixture/private 경로·학습 API404를
loopback/비루프백에서 확인했습니다(`trial-http.json`). 실제 격리 시험 페이지에서도
v5 48 step/Adam4/15개 항목과 actor 가중치 변화를 확인했습니다(`trial-runtime.json`).
main/GitHub Pages는 바꾸지 않고 초안 PR과 본인 전용 시험 주소에만 반영합니다.

## 재현

개발자 전용이며 휴대폰 설치 명령이 아닙니다.

```sh
.microduck-validation/.venv/bin/python tools/microduck_browser/export_height_reference.py
node --test tests/microduck-height-rewards.test.mjs tests/microduck-browser-profiles.test.mjs
python scripts/verify-microduck-continuous.py --suite heights
```

source HEAD/CPU Torch/모델hash/mjlab 버전을 검사합니다. exporter의 `--metadata-only`는
배포용 설정만 생성하며 bundle이 사용합니다. 전체 reference 생성 때만 native CPU 센서와
source 보상 함수를 실행합니다. 개발용 probe와 fixture는 hosted trial에 배포하지 않습니다.

Fold8 처리량·발열·절전, 장시간/다중 초기조건 보행, GitHub 자산 실제 첨부·재다운로드,
CPU2/4/8 성능과 정식 main 반영은 별도 검증입니다. 코드·모델 라이선스/출처는 유지합니다.
