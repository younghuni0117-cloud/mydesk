# RL Mesh Studio

My Desk의 **학습정보 → AI → 강화학습 → RL Mesh Studio**에서 실행합니다. 정적 호스팅에서 `rl-mesh-studio.html`을 직접 열 수도 있습니다. 프로젝트 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1`을 실행하면 설치나 빌드 없이 로컬에서 사용할 수 있습니다. Studio의 메쉬, 학습 모델, 설정과 이력은 브라우저에서 관리합니다.

## 사용 방법

1. **CAD 형상**에서 형상을 고르고 **강화학습 기반 메쉬 생성**을 한 번 누릅니다. CAD 경계와 Hole에 정합하는 요소를 배치하고, DQN이 안전한 내부 노드 이동 후보와 국부 재메쉬 후보를 고르며, 해석 가능한 연결과 경계 정합성을 검증합니다. 생성 중 모델도 학습합니다.
2. Viewport의 노란 화살표는 실제 내부 노드의 이동을 나타냅니다. CAD 경계와 Hole의 노드는 고정됩니다. 이미 직각 격자가 들어맞는 직선 형상은 내부 노드를 움직이지 않을 수 있습니다. 드래그와 휠로 화면을 이동하고 **Fit View**로 초기 화면을 복원할 수 있습니다.
3. 결과는 같은 실행에서 검증과 내보내기까지 이어집니다. **Pause / Resume**과 **Stop**으로 실행을 제어합니다. 여러 CAD를 연속으로 학습하려면 Advanced Settings의 **적용 후 반복 학습**을 사용합니다.
4. 국부 재메쉬는 인접한 두 Quad의 외곽과 노드 위치를 보존하면서 내부 연결선을 교체합니다. 새 연결이 품질 점수를 높이고 최소 Jacobian을 떨어뜨리지 않을 때 적용합니다. 화면에서는 빨간 점선으로 이전 연결을, 민트색으로 새 연결을 표시합니다. **Filleted L-Shape**에서 확인할 수 있습니다. Advanced Settings에서 국부 재메쉬를 끌 수 있습니다.
5. **Save Model / Load Model**은 가중치, 타깃 네트워크, Replay Buffer, 난수 상태와 진행 이력을 JSON으로 이동할 수 있게 합니다. IndexedDB에서도 복원합니다.
6. **Benchmark**는 같은 조건에서 Baseline, Initial DQN, 학습 모델을 비교합니다. 미학습 평가에서는 학습 Seed와 10,000만큼 떨어진 Seed로 별도의 Random CAD 4종을 사용합니다. 실측 시간은 기준 형상 분석과 품질 검증을 포함합니다.
7. 검증 완료한 생성 메쉬를 **Export Mesh**에서 Abaqus INP, JSON, CSV, SVG로 내보냅니다. INP에서 CPS4, CPE4, S4를 선택할 수 있습니다. INP와 데이터 출력은 생성 요소에 실제로 쓰인 Node ID를 연속 번호로 다시 매깁니다. INP는 `CAD_BOUNDARY` Node Set과 `QUADS` Element Set을 제공합니다.
8. CAD Library의 **Geometry Editor**에서 현재 형상의 매개변수 JSON을 편집할 수 있습니다. **DXF 불러오기**는 ASCII DXF의 닫힌 `LWPOLYLINE` 및 `CIRCLE`을 읽습니다. Bulge 원호와 내부 Hole을 지원합니다. 외곽선 하나가 필요하며, 다른 경계가 그 안에 있는지 확인합니다. 도구는 가져온 형상의 자기 교차, 경계 불연속, 중첩 Hole 및 외부 Hole을 검증합니다.

**Reset Mesh**는 현재 생성 메쉬를 초기화합니다. **Reset Training**은 모델과 학습 이력을 초기화합니다. 기존 My Desk의 메뉴 저장, 콘텐츠, 로컬 저장 키에 별도 변경을 적용하지 않습니다.

## 알고리즘

- CAD는 직선, 원·타원 호, 2차 Bézier 구간으로 보관합니다. 곡선은 목표 크기와 Chord 오차 상한을 기준으로 이산화하며, 경계와 Hole은 고정합니다.
- 직각 CAD는 모든 경계 꼭짓점에 맞추고 양축의 요소 길이 차이를 줄이는 Cartesian 격자를 생성합니다. 볼록 사변형에는 대응하는 구조 격자를 사용합니다. 원과 타원 및 원형·타원형 Hole이 있는 사각판에는 곡선을 따르는 O-grid를 배치하고, 멀리 떨어진 영역을 직사각 격자로 채웁니다.
- 그 외 형상은 경계를 구속한 분할에서 인접 삼각형을 정사각형에 가까운 쌍부터 결합합니다. 후보 패치는 공유 변의 중점을 맞춰 Hanging Node가 생기지 않도록 나눕니다. 내부 격자점을 추가한 분할과 기본 분할 중 정사각형 적합도가 높은 쪽을 선택합니다. 같은 패치에서 큰 품질 손실이 예상되는 후보는 선택 범위에서 제외합니다.
- Agent는 후보 위치, 유효성, 주변 Front·경계·곡률·크기·국부 폭, Coverage와 실제 품질을 정규화한 입력을 사용합니다. 공유 가중치의 작은 신경망이 유효 후보 최대 8개의 Q값을 예측합니다. Epsilon-greedy 탐색, Replay Buffer, 타깃 네트워크, Bellman 타깃을 사용합니다. 추론과 Benchmark 중에는 가중치를 갱신하지 않습니다.
- Reward에는 Coverage, 최소 Scaled Jacobian, 각도, Aspect Ratio, 목표 크기, 경계·인접 요소 정보 및 완료 보상을 사용합니다. 인접 요소 크기 보상은 접한 패치의 대표 요소 크기 비율을 사용합니다. 가중치는 Advanced Settings에서 조정합니다.
- 생성 후 경계 Node를 고정하고 내부 Node의 이동 후보를 평가합니다. 유효한 생성 후보가 소진되면 마지막 Quad 패치를 되돌리고 해당 위치를 제외한 후보를 다시 평가합니다. Step 제한이나 검증 오류로 Coverage가 남으면 실패를 표시하며, 마지막 진행 상태와 미생성 영역을 유지합니다.
- 최종 검증은 요소 방향과 반전, 경계 에지 일치, 내부 에지의 양방향 공유, 중복 요소, 에지 교차와 Hanging Node, CAD 영역 밖과 Hole 안의 요소 중심, 부호 있는 면적을 확인합니다. Coverage는 경계에 구속된 유효 부분 메쉬의 면적을 이산 CAD 영역과 비교합니다. Aspect Ratio는 최대 변 길이를 최소 변 길이로 나눈 값입니다.

## 검증 결과

기준 My Desk 커밋은 `215c3b6`입니다. `node tests/rl-mesh.test.mjs`로 CAD 36종, 시드 고정 Random CAD 48종, 유효 Action Mask, 학습에 따른 가중치 변경, 모델 복원, Quad 품질·출력, 메쉬 실패 처리, 패치 롤백, 메뉴 보존 및 DXF 검증을 재현할 수 있습니다. 기본 설정에서 84개 CAD가 모두 이산 영역 Coverage 100%와 Quad 비율 100%를 달성했습니다. Chromium에서는 홈 진입, 일시정지, 모델 파일·IndexedDB 복원, Contour, S4 INP 다운로드, DXF와 편집기, Step 제한 시 실패 표시를 검증했습니다. 반응형 확인은 1440×960, 320×720, 390×844, 690×820, 844×390 에뮬레이션에서 수행했습니다.

저장소 회귀 테스트 파일 92개 중 89개가 통과했습니다. Neon Jump, RobotDog Travel Rewards, RobotDog에서 실패한 파일 3개는 변경 전 커밋에서도 실패를 재현했습니다. 최종 Studio 테스트 9개와 기존 메뉴 테스트 3개는 별도로 통과했습니다.

정사각형 우선 엔진을 처음 적용했을 때 같은 형상과 기본 설정에서 규칙 기반 생성으로 비교했습니다. 정사각형에 가까운 요소는 종횡비 1.25 이하이면서 네 각이 모두 75–105° 범위에 드는 요소입니다.

| CAD | 평균 종횡비 이전 → 현재 | 평균 Scaled Jacobian 이전 → 현재 | 새 메쉬의 정사각형 근접 비율 |
| --- | --- | --- | --- |
| Rectangle | 1.940 → 1.011 | 0.807 → 1.000 | 100% |
| Square | 2.302 → 1.000 | 0.713 → 1.000 | 100% |
| Circle | 3.310 → 1.234 | 0.467 → 0.961 | 65.0% |
| Circular Hole Plate | 3.706 → 1.452 | 0.494 → 0.933 | 56.5% |
| Multi Hole Plate | 2.714 → 1.747 | 0.596 → 0.893 | 20.0% |
| Extreme Geometry | 3.664 → 3.468 | 0.485 → 0.552 | 0.8% |

## 범위와 한계

- 기하 엔진은 경계, 초기 배치와 연결을 계산합니다. DQN은 요소 생성 순서를 고르고, 곡선 격자 및 비구조 격자에서는 품질이 높아지는 내부 노드 이동 후보도 선택합니다. 직각 구조 격자에서는 이미 경계와 맞는 내부 좌표를 유지합니다. 기존 엔진의 모델과 저장된 메쉬는 브라우저에 보관되며, 새 엔진에서 이전 버전의 CAD와 설정을 불러와 메쉬를 다시 생성할 수 있습니다. 새 학습은 별도 세션을 사용합니다.
- 좁은 통로, 작은 Hole, 곡률 변화가 큰 곡선에서 최소 Scaled Jacobian 0.5와 모든 각도 60–120°를 보장하지 않습니다. Size 설정은 변 분할 및 품질 기준의 목표이며, 임의의 형상에 대해 모든 요소가 최소·최대 크기 범위를 보장하지 않습니다.
- DXF의 일반 SPLINE·INSERT·3D 엔티티, 여러 분리 외곽선, 상용 수준 CAD 편집, PPO·SAC 등 비교 알고리즘은 후속 작업입니다. 현재 편집기는 매개변수 JSON 기반입니다.
- 저장 범위는 현재 브라우저입니다. 장시간 발열 및 성능은 실제 폴더블 하드웨어에서 별도 검증이 필요합니다.

## 변경 파일

| 파일 | 역할 |
| --- | --- |
| `index.html`, `navigation-data.mjs`, `site-navigation.mjs` | 홈 및 공유 사이드바의 신규 메뉴 |
| `rl-mesh-studio.html`, `rl-mesh/studio.css`, `rl-mesh/studio.mjs` | UI, 상태, 반응형 배치와 테마 |
| `rl-mesh/geometry.mjs`, `rl-mesh/import.mjs` | 매개변수 CAD 라이브러리, Random CAD, 검증과 DXF 입력 |
| `rl-mesh/mesh.mjs`, `rl-mesh/blocks.mjs`, `rl-mesh/earcut.mjs`, `rl-mesh/EARCUT-LICENSE` | 기하 기반 후보, Quad 연결·검증, 삼각형 분할 및 ISC 라이선스 |
| `rl-mesh/agent.mjs`, `rl-mesh/worker.mjs` | DQN과 Worker 기반 생성·학습·벤치마크 |
| `rl-mesh/view.mjs`, `rl-mesh/storage.mjs`, `rl-mesh/export.mjs` | Canvas, IndexedDB, Mesh 출력 |
| `tests/rl-mesh.test.mjs` | Studio 및 메뉴 회귀 테스트 |

Earcut의 로컬 사본은 원본 Git blob `e70a244a1b636fceaf86c879c5093ab23afdfec6`과 일치합니다. [mapbox/earcut](https://github.com/mapbox/earcut/blob/main/src/earcut.js)
