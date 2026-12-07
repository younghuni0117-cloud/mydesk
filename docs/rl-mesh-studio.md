# RL Mesh Studio

My Desk의 **학습정보 → AI → 강화학습 → RL Mesh Studio**에서 실행합니다. 정적 호스팅에서 `rl-mesh-studio.html`을 직접 열 수도 있습니다. 프로젝트 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1`을 실행하면 설치나 빌드 없이 로컬에서 사용할 수 있습니다. Studio의 메쉬, 학습 모델, 설정과 이력은 브라우저에서 관리합니다.

## 사용 방법

1. **CAD 형상**에서 난이도별 형상을 고르고 **Generate Mesh**를 누릅니다. **Random CAD**는 Advanced Settings의 복잡도와 Seed를 사용하며, 같은 설정으로 같은 형상을 생성합니다.
2. Viewport에서 드래그로 이동하고 휠이나 확대 버튼으로 크기를 조절합니다. 터치에서는 두 손가락 확대를 지원합니다. **Fit View**로 초기 화면을 복원할 수 있습니다. 표시 모드에서 CAD, Wireframe, Node, Front와 실제 품질 Contour를 선택할 수 있습니다.
3. **Start Training**은 선택 CAD, 라이브러리 순환, Random CAD 또는 난이도 순서로 지정한 Episode 수를 실행합니다. 학습 시각화를 끄면 Worker가 학습하며 진행 카운터와 Episode 그래프를 갱신합니다. **Pause / Resume**과 **Stop**은 생성과 학습에 모두 적용됩니다.
4. 첫 방문에서는 규칙 기반 **Baseline**으로 생성합니다. 한 번 이상 가중치 업데이트를 완료하면 **DQN Inference**를 사용합니다. **Save Model / Load Model**은 가중치, 타깃 네트워크, Replay Buffer, 난수 상태와 진행 이력을 JSON으로 이동할 수 있게 합니다. IndexedDB에서도 복원합니다. 중간에 중지하면 당시 모델과 완료 Episode 이력을 저장하고, 다음 학습은 새 Episode에서 시작합니다.
5. **Benchmark**는 같은 조건에서 Baseline, Initial DQN, 학습 모델을 비교합니다. 미학습 평가에서는 학습 Seed와 10,000만큼 떨어진 Seed로 별도의 Random CAD 4종을 사용합니다. 실측 시간은 기준 형상 분석과 품질 검증을 포함합니다.
6. 검증 완료한 생성 메쉬를 **Export Mesh**에서 Abaqus INP, JSON, CSV, SVG로 내보냅니다. INP에서 CPS4, CPE4, S4를 선택할 수 있습니다. INP와 데이터 출력은 생성 요소에 실제로 쓰인 Node ID를 연속 번호로 다시 매깁니다. INP는 `CAD_BOUNDARY` Node Set과 `QUADS` Element Set을 제공합니다.
7. CAD Library의 **Geometry Editor**에서 현재 형상의 매개변수 JSON을 편집할 수 있습니다. **DXF 불러오기**는 ASCII DXF의 닫힌 `LWPOLYLINE` 및 `CIRCLE`을 읽습니다. Bulge 원호와 내부 Hole을 지원합니다. 외곽선 하나가 필요하며, 다른 경계가 그 안에 있는지 확인합니다. 도구는 가져온 형상의 자기 교차, 경계 불연속, 중첩 Hole 및 외부 Hole을 검증합니다.

**Reset Mesh**는 현재 생성 메쉬를 초기화합니다. **Reset Training**은 모델과 학습 이력을 초기화합니다. 기존 My Desk의 메뉴 저장, 콘텐츠, 로컬 저장 키에 별도 변경을 적용하지 않습니다.

## 알고리즘

- CAD는 직선, 원·타원 호, 2차 Bézier 구간으로 보관합니다. 곡선은 목표 크기와 Chord 오차 상한을 기준으로 이산화하며, 경계와 Hole은 고정합니다.
- Earcut으로 경계를 구속하는 삼각형 분할을 만들고 긴 변을 인접 삼각형과 함께 나눕니다. 각 분할 단계에서 내부 대각선을 Delaunay 기준으로 재연결합니다. 예비 삼각형은 작업 가능한 영역과 경계 연결을 제공하는 구조입니다. Worker가 Front에서 후보를 선택할 때마다 중점과 후보 중심점을 사용해 실제 Quad 세 개를 생성합니다. 동일한 변의 중점을 공유합니다.
- Agent는 후보 위치, 유효성, 주변 Front·경계·곡률·크기·국부 폭, Coverage와 실제 품질을 정규화한 입력을 사용합니다. 공유 가중치의 작은 신경망이 유효 후보 최대 8개의 Q값을 예측합니다. Epsilon-greedy 탐색, Replay Buffer, 타깃 네트워크, Bellman 타깃을 사용합니다. 추론과 Benchmark 중에는 가중치를 갱신하지 않습니다.
- Reward에는 Coverage, 최소 Scaled Jacobian, 각도, Aspect Ratio, 목표 크기, 경계·인접 요소 정보 및 완료 보상을 사용합니다. 인접 요소 크기 보상은 접한 패치의 대표 요소 크기 비율을 사용합니다. 가중치는 Advanced Settings에서 조정합니다.
- 생성 후 경계 Node를 고정하고 내부 Node의 이동 후보를 평가합니다. 유효한 생성 후보가 소진되면 마지막 Quad 패치를 되돌리고 해당 위치를 제외한 후보를 다시 평가합니다. Step 제한이나 검증 오류로 Coverage가 남으면 실패를 표시하며, 마지막 진행 상태와 미생성 영역을 유지합니다.
- 최종 검증은 요소 방향과 반전, 경계 에지 일치, 내부 에지의 양방향 공유, 중복 요소, 에지 교차와 Hanging Node, CAD 영역 밖과 Hole 안의 요소 중심, 부호 있는 면적을 확인합니다. Coverage는 경계에 구속된 유효 부분 메쉬의 면적을 이산 CAD 영역과 비교합니다. Aspect Ratio는 최대 변 길이를 최소 변 길이로 나눈 값입니다.

## 검증 결과

기준 My Desk 커밋은 `215c3b6`입니다. `node tests/rl-mesh.test.mjs`로 CAD 36종, 시드 고정 Random CAD 48종, 유효 Action Mask, 학습에 따른 가중치 변경, 모델 복원, Quad 품질·출력, 메쉬 실패 처리, 패치 롤백, 메뉴 보존 및 DXF 검증을 재현할 수 있습니다. 기본 설정에서 84개 CAD가 모두 이산 영역 Coverage 100%와 Quad 비율 100%를 달성했습니다. Chromium에서는 홈 진입, 일시정지, 모델 파일·IndexedDB 복원, Contour, S4 INP 다운로드, DXF와 편집기, Step 제한 시 실패 표시를 검증했습니다. 반응형 확인은 1440×960, 320×720, 390×844, 690×820, 844×390 에뮬레이션에서 수행했습니다.

저장소 회귀 테스트 파일 92개 중 89개가 통과했습니다. Neon Jump, RobotDog Travel Rewards, RobotDog에서 실패한 파일 3개는 변경 전 커밋에서도 실패를 재현했습니다. 최종 Studio 테스트 9개와 기존 메뉴 테스트 3개는 별도로 통과했습니다.

Multi Hole Plate에서 Seed 42, 목표 크기 12, 3 Episode를 적용했을 때 DQN을 2,596회 갱신했습니다. 각 정책의 성공률과 Coverage는 모두 100%였습니다. 표의 최소값은 평가 형상 전체에서 가장 낮은 요소의 값입니다.

| Policy | Multi Hole Plate 평균 / 최소 Scaled Jacobian | 미학습 Random CAD 4종 평균 / 최소 Scaled Jacobian |
| --- | --- | --- |
| Baseline | 0.596 / 0.253 | 0.577 / 0.074 |
| Initial DQN | 0.655 / 0.160 | 0.611 / 0.061 |
| Trained DQN | 0.602 / 0.259 | 0.583 / 0.083 |

학습 후 두 평가에서 최소 Jacobian과 누적 Reward는 Baseline 및 초기 DQN보다 높았습니다. 평균 Jacobian은 Baseline을 넘었고 초기 DQN보다 낮았습니다. 품질 기준 미달 요소 수도 개선되지 않았습니다. Coverage와 성공률은 세 정책에서 같았습니다.

## 범위와 한계

- 구속 삼각 분할을 바탕으로 하는 all-quad 방식입니다. Agent의 선택은 각 패치의 삽입 순서, 중심점 및 생성 후 내부 Node 이동을 바꿉니다. Quad 개수와 전역 연결 구조는 주로 기하 엔진이 결정합니다. 생성 이후 Quad 연결 구조를 다시 탐색하는 재구성과 경계층에 특화된 전역 최적화는 후속 작업입니다.
- 좁은 통로, 작은 Hole, 곡률 변화가 큰 곡선에서 최소 Scaled Jacobian 0.5와 모든 각도 60–120°를 보장하지 않습니다. Size 설정은 변 분할 및 품질 기준의 목표이며, 임의의 형상에 대해 모든 요소가 최소·최대 크기 범위를 보장하지 않습니다.
- DXF의 일반 SPLINE·INSERT·3D 엔티티, 여러 분리 외곽선, 상용 수준 CAD 편집, PPO·SAC 등 비교 알고리즘은 후속 작업입니다. 현재 편집기는 매개변수 JSON 기반입니다.
- 저장 범위는 현재 브라우저입니다. 장시간 발열 및 성능은 실제 폴더블 하드웨어에서 별도 검증이 필요합니다.

## 변경 파일

| 파일 | 역할 |
| --- | --- |
| `index.html`, `navigation-data.mjs`, `site-navigation.mjs` | 홈 및 공유 사이드바의 신규 메뉴 |
| `rl-mesh-studio.html`, `rl-mesh/studio.css`, `rl-mesh/studio.mjs` | UI, 상태, 반응형 배치와 테마 |
| `rl-mesh/geometry.mjs`, `rl-mesh/import.mjs` | 매개변수 CAD 라이브러리, Random CAD, 검증과 DXF 입력 |
| `rl-mesh/mesh.mjs`, `rl-mesh/earcut.mjs`, `rl-mesh/EARCUT-LICENSE` | 기하 기반 후보, Quad 연결·검증, 삼각형 분할 및 ISC 라이선스 |
| `rl-mesh/agent.mjs`, `rl-mesh/worker.mjs` | DQN과 Worker 기반 생성·학습·벤치마크 |
| `rl-mesh/view.mjs`, `rl-mesh/storage.mjs`, `rl-mesh/export.mjs` | Canvas, IndexedDB, Mesh 출력 |
| `tests/rl-mesh.test.mjs` | Studio 및 메뉴 회귀 테스트 |

Earcut의 로컬 사본은 원본 Git blob `e70a244a1b636fceaf86c879c5093ab23afdfec6`과 일치합니다. [mapbox/earcut](https://github.com/mapbox/earcut/blob/main/src/earcut.js)
