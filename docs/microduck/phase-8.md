# 8단계: 설치 없는 실제 브라우저 학습 화면

## 구현 범위

`microduck-browser.html`은 MyDesk의 기존 레이아웃·메뉴를 사용하는 정적 페이지입니다.
사용자 기기에 Termux/Linux/Python/npm을 설치하지 않습니다. 별도 학습 API 없이
공식 단일 스레드 MuJoCo WASM + BAM + 실제 JavaScript PPO를 dedicated Worker에서
실행합니다. 공식 소스 `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`, MuJoCo 3.10.0,
65 observation / 15 action 계약을 유지합니다. 모델·충돌·질량·관성을 임의로 단순화하지
않았습니다. 초기 다운로드는 WASM 약 2.46MB + 모델 약 40.11MB이며 시각화는 약 4.31MB
추가입니다. 모델의 압축 해제 크기는 93,120,493바이트입니다. 실제 실행 메모리는 더 큽니다.

새 작업 / 저장 후 중단 / 강제 중단 / 호환 저장에서 재개, 실제 loss·가중치 변화·처리량·보상
차트, 기기 내 작업 목록, gzip 백업 파일 저장/가져오기, 초기/마지막 정책 독립 평가와 실제
mesh/pose 재생을 구현했습니다. 임의 shell 실행·외부 학습 API·CUDA·WebGPU를 사용하지
않습니다. Web Locks로 같은 origin의 여러 탭에서 동시 Microduck 연산을 차단합니다.
1 environment, 1 Worker, update당 24 step, update 1~1000회, 실행 한도 10~600초입니다.
중단 요청은 현재 rollout/update를 마친 뒤 반영되며 강제 종료는 Worker.terminate입니다.

작업은 전용 IndexedDB `mydesk.microduck.browser.v1`에 원자적으로 저장합니다. 초기/마지막
checkpoint에는 actor/critic, Adam, 정규화 통계, RNG, 누적 step/update와 설정이 들어갑니다.
매 update 저장하며 이전 중간 checkpoint 전부를 유지하는 방식은 아닙니다. 전체 rollout의
물리 상태를 저장하지 않으므로 재개 시 canonical reset하며, optimizer/normalizer/counters는
이어집니다. PT/ONNX/SB3 ZIP 파일과 호환되지 않습니다. 복원 전 전체 schema·배열·유한값·
설정·카운터를 확인하고 SHA-256을 검증합니다. 잘못된 restore는 기존 policy를 일부 변경하지
않습니다. 가져온 작업은 새 ID로 저장하여 기존 작업을 덮어쓰지 않습니다. 저장 실패 시 오류를
표시하며 마지막 완료 transaction만 복구할 수 있습니다.

Service Worker scope는 `microduck-browser.html` 접두사(해당 화면과 전용
`microduck-browser.html.worker.mjs`)만 제어합니다. 다른 MyDesk 페이지를
제어하지 않습니다. 화면 코드·라이브러리를 별도 캐시하고 모델/WASM/mesh는 다운로드 후
검증하여 Cache API에 보관합니다. 학습 중 외부 서비스·계정이 필요하지 않습니다. 브라우저가
데이터를 삭제하거나 캐시를 회수하면 다시 다운로드해야 합니다. 탭 종료·Android 절전 직전
저장 성공은 보장하지 않으며 마지막 완료 update로 돌아갑니다. hidden 전환 시 정상 중단을
요청합니다. 기기 내 자동 저장과 사용자가 다운로드하는 백업, 아직 없는 GitHub 동기화를
화면에서 분명히 구분합니다. 소스 코드를 GitHub에 올리는 것과 학습 결과를 자동 백업하는
것은 다른 기능입니다.

## 검증 프로필의 한계

이 화면은 **축소된 실험 프로필**입니다. 공식 전체 환경·보행 성능 완료를 주장하지 않습니다.
- 공식 함수의 weight/std를 사용한 속도/각속도/upright/action-rate 4개 보상만 활성화.
- 나머지 13개 보상 비활성화, observation noise 끔, action delay 고정3 (공식3~6).
- 관절 속도 관측 1 step lag, target hard-limit clipping 추가.
- 물리 0.005초 × 4 substep = 50Hz 제어. 최대 episode 1초.
- 각 24-step rollout 시작 시 reset. 이 인위적 경계를 완료 episode로 집계하지 않음.
- 독립 JS PPO: 관절별 std 초기0.1, Welford, unclipped critic MSE. 공식 RSL과 다름.

독립 평가는 학습과 별도 Worker 작업으로 고정 초기 자세에서 최대 1초를 계산합니다.
정책과 normalizer는 고정하며 가중치를 갱신하지 않습니다. deterministic 초기조건 하나이며
seed 집합·다양한 초기조건 평가 완료를 뜻하지 않습니다. 수평 이동·평균 수평 속력·전진 속도
MAE·보상·낙상/범위 이탈을 저장합니다. 몸체 pose는 실제 MuJoCo qpos의 기구학에서 얻으며
미리 만든 학습 애니메이션을 포함하지 않습니다. 3D는 저장된 평가 trace 재생입니다.

## 검증 방법과 결과

개발용 Linux x86_64 Chromium에서 정적 HTTP 서버만 실행하고 실제 페이지를 조작합니다.
학습·저장·재개·평가 API를 mock하지 않습니다. 개발자 검증 명령은
`python scripts/verify-microduck-browser-ui.py`이며 휴대폰에 실행할 명령이 아닙니다.
원본 결과는 `evidence/phase-8/ui.json`, 화면은 `evidence/phase-8/mobile-ui.png`에 있습니다.

- 2회 실제 PPO update: 48 environment step. 새로고침 뒤 추가 update: 72 step.
- Adam t 4→6. 첫 actor 최대 변화 약 0.00200136, 재개 update 약 0.00200782.
- checkpoint hash가 phase-7 계산과 동일하게 재현됨.
- gzip 백업 약 14.6MB 생성, typed array·hash·optimizer를 검증해 새 작업으로 가져옴.
- 정상 중단은 완료 update를 저장, 강제 중단 뒤 저장 checkpoint의 추가 변경 없음.
- 320/390/768/1280px 가로 overflow 없음. 실제 mesh triangles/pose frame 재생 확인.
- checkpoint와 평가가 일치하며 평가가 학습 step/weights를 변경하지 않음.
- 네트워크를 끄고 화면 새로고침 → 호환 checkpoint 복원 → 실제 72 step까지 갱신 통과.
- 실행 중 Worker가 획득한 origin 전역 계산 잠금을 다른 실행 주체가 얻지 못함을 확인.
- 컴포넌트 검증: PPO 5개, 메뉴 6개, 기존 pairing transport 2개 통과.

고정 초기조건의 독립 평가 결과 (1초, 51 frame):

| 항목 | 초기 정책 | 72 step 정책 |
|---|---:|---:|
| 수평 이동 (m) | 0.06693 | 0.09341 |
| 전진 속도 MAE (m/s) | 0.06941 | 0.19722 |
| 평가 Reward | 3.34829 | 3.82189 |
| 낙상/범위 이탈 | 없음 | 없음 |

보상은 올랐지만 속도 오차가 커졌습니다. 보행 개선은 입증되지 않았습니다.
이 값은 Linux 개발 환경에서 얻은 결과이며 휴대폰 처리량이나 성공률을 뜻하지 않습니다.

초기/학습 후 보상 상승만으로 보행 개선을 판정하지 않습니다. 실제 평가 수치는 원본 JSON을
확인해야 합니다. 짧은 평가에서 목표 속도 추종 오차가 커질 수 있으며 이 경우 보행 성능은
미달입니다. 모든 수치는 개발 환경 측정이며 **Fold8 실기기 CPU·메모리·발열·Android 절전은
미검증**입니다. 2/4/8 환경 벤치마크·공식 전체 보상·Workshop 직접 호환·GitHub 결과 자동 저장·
장시간 유의미한 보행 성능은 남은 작업입니다. 홈페이지 main 배포와 이 기능 branch의 구현은
분리합니다.

## 기존 기능·출처

기존 메뉴의 알려진 `microduck-rl.html` 기본 링크만 새 화면으로 변경합니다. 사용자 지정
label/href는 유지하고 기존 Python 페이지는 링크와 안내를 붙여 보존합니다. 기존 robotdog
코드와 데이터 키는 수정하지 않았습니다. 메뉴 테스트는 새 링크 이관·사용자 설정 보존을
검증하며, 기존 전체 메뉴 브라우저 회귀의 breadcrumb 실패를 우회하지 않습니다.

배포 모델은 CC BY-NC-SA 4.0의 출처 표시·비상업·동일 조건 공유를 따릅니다.
`assets/microduck-browser/README.md`, `LICENSE-MODELS.md`, `model.json`, 화면에 Pollen
Robotics 출처·커밋·라이선스·컴파일/직렬화 사실을 표시합니다. MuJoCo/BAM/MJCF 코드의
Apache-2.0 조건과 모델 라이선스를 구분합니다. 전체 설명은 `third-party/NOTICE.md`입니다.
