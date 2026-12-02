# 마인드맵 편집기 — layout3

작업 화면은 전체 너비를 사용하며 모든 화면 크기에서 왼쪽 메뉴는 기본적으로 접힌 서랍이다. 상단에는 맵 선택, 새 맵, **이름 변경**, 맵 삭제가 있다. 이름 변경 버튼은 맵 삭제 바로 앞에 배치한다. 이름은 모달의 저장으로 확정하며 취소·Escape는 변경하지 않는다. 상세 글과 저장 버튼은 페이지 하단에 유지한다.

## 박스와 편집

- 한 줄 박스의 기본 높이는 58px에서 **38px**로 줄였다. 패딩은 7px/12px이며 내용이 여러 줄이면 필요한 높이만큼 늘어난다. 글을 숨기거나 자르지 않는다.
- 박스 글은 짙은 `#24384f`, 굵기 600으로 표시한다. 도구·상세 글의 대비도 높인다.
- 짧은 터치·클릭·박스 더블클릭은 편집을 시작하지 않는다. 박스 길게 누르기(550ms), 오른쪽 버튼 또는 Shift+F10으로 메뉴를 열고 **글 편집**을 선택한다. Enter는 메뉴를 열며 메뉴 버튼은 키보드 Enter로 실행할 수 있다. 편집 중에는 일반 텍스트 선택/붙여넣기 메뉴를 허용한다.
- 새 박스도 자동으로 키보드를 열지 않는다. 빈 공간 길게 누르기로 새 박스를 만들거나 선택 박스의 메뉴로 하위 박스를 만든다. 실제 빈 공간을 두 번 클릭하는 기존 추가 단축 동작도 유지한다.
- 선택 박스 오른쪽 손잡이를 끌거나 팝업의 **가로폭** 슬라이더로 100–600px 사이에서 너비를 조절한다. 기본 180px, 기존 데이터의 너비가 없으면 동일한 기본값이다. 너비는 박스별로 저장한다. 손잡이는 화면 줌과 반대로 스케일하여 확대·축소 후에도 터치 영역이 유지된다. 키보드 좌우 방향키로도 조절한다.

## 상위·하위 이동

기존 연결 배열 `[상위 id, 하위 id]`의 저장 순서를 사용한다. 상위 박스를 끌거나 방향키로 움직이면 모든 자손의 **시작 좌표에 동일한 이동량**을 더한다. 하위 박스를 끌면 그 박스와 자손만 움직이고 상위·형제·연결되지 않은 박스는 유지한다. 너비 변경은 다른 박스의 좌표를 옮기지 않는다. 연결선은 실제 박스 너비·높이에 맞춰 다시 그린다.

여러 상위에서 공유하는 하위 박스는 한 번만 이동한다. 기존 순환 연결은 삭제하거나 재구성하지 않고 방문 집합으로 무한 순회를 방지한다. 새 연결 메뉴는 선택 박스를 상위로 사용하며, 새 순환 관계를 만들려는 연결은 거절한다. 기존 연결 해제와 삭제/되돌리기는 유지한다.

팝업을 숨긴 직후 브라우저가 빈 화면에 보낸 합성 더블클릭으로 박스가 잘못 생기는 문제를 재현하고 수정했다. 실제 빈 공간에서 연속된 두 번의 포인터 탭을 확인해야 추가한다.

## 저장 보존

`mydesk.mindmap.v2` 컬렉션과 맵/박스 ID, 제목, 글, 상세 글, 색상, 연결, 좌표를 유지한다. 선택적 `node.width`만 추가하며 스키마 번호나 저장소 키를 바꾸지 않는다. v1 이관은 기존 방식대로 원래 `mydesk.mindmap.v1`을 수정하지 않고 복사한다. 잘못된 저장본은 덮어쓰지 않는다. 이름 변경은 제목만 바꾸며 다른 맵과 상세 글 초안을 유지한다.

위치·너비·박스 글·이름은 자동 저장한다. 하단 상세 글은 저장 버튼으로 확정하며 미저장 초안은 같은 탭의 선택/맵 전환 중 유지한다. 기기 간 공유 방식은 변경하지 않는다. 달력·로봇 및 다른 앱의 저장소는 수정하지 않는다.

HTML/controller에는 `layout3` 릴리스 표식을 추가했다. 이전 HTML과 새 컨트롤러가 섞이면 저장 데이터를 읽거나 쓰기 전에 같은 페이지의 캐시 회피 주소로 한 번 이동한다. 반복 이동 방지가 있으며 데이터 초기화는 사용하지 않는다.

## 검증

- `node --test tests/mindmap-layout.test.mjs`: 방향성 자손 이동, 공유 자손 중복 방지, 독립 노드 보존, 기존 순환 그래프 종료, 새 순환 감지, 기본/제한 너비.
- `NODE_PATH=/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules node scripts/verify-mindmap.cjs`: 실제 Chromium에서 38px 높이·글자 굵기, 클릭/더블클릭 시 편집 방지, 메뉴로만 편집, 키보드 메뉴/이름 변경, 마우스/터치 리사이즈, 줄바꿈과 연결선, 부모/자손 이동, 이름 변경 저장/취소, 재접속 후 너비·상세 글 복원, 여러 맵, 삭제 확인/되돌리기, 실제 두 손가락 확대, 다섯 화면 크기, 기존 저장본/다른 앱 보존, 이전 HTML 캐시 복구를 확인한다. 데이터 API는 합성 읽기 응답으로 대체하고 실제 사용자 맵은 읽지 않는다.

## Laptop viewport fit

The mindmap workspace uses the actual `100dvh` height with a fixed-size shared header and a min-height-zero flex/grid canvas, rather than a guessed viewport height plus overflowing detail content. Footer height is automatic; the preserved detail editor is a collapsed `<details>` panel that expands within a bounded scroll area. The canvas fills remaining space, and window/viewport resizing recomputes the view. No map data, node coordinates or connection credentials are changed.

`fitMapView` centers the complete rendered node bounds in the available canvas area, reserving actual bottom-toolbar height and padding. The previous 25% fit floor no longer cuts off large maps. Manual zoom now supports 1% to 300% for compatibility with fitted large maps. Bounds tests use laptop, wide desktop and portrait sizes. Connection/layout/sync tests: 12 pass. Actual notebook browser layout was not interactively tested in this environment.

### Definite-height correction

The first flex/grid conversion could leave the percentage-height grid without a definite containing height, collapsing its flexible canvas. Main now has a CSS fallback height and an explicit pixel height measured from the visual viewport minus the rendered shared header; header/window/visual-viewport resizing refreshes it. The canvas has a visible minimum height, and fit skips unmeasured tiny viewports so initial zero dimensions cannot shrink all nodes to an effectively invisible scale. A metadata-only server read confirmed both maps and finite normal coordinate bounds are present; no data or credentials were changed. Zero-viewport fit regressions are tested. Actual browser reproduction was unavailable because this chat does not offer desktop control.

## Double click and drop parenting

A double click/double tap enters node text editing, while a single click still selects. Release-time node tap tracking handles pointer-capture retargeting so desktop and touch input can use the same gesture. The visible right resize marker is reduced to a 3×9px graphic while retaining a larger invisible interaction target and inverse zoom scaling.

Dropping a moving node on an unrelated node highlights that destination, replaces incoming parent edges to the moved root with the new parent edge, retains descendant links, and positions the moved subtree alongside its parent. Self/descendant drops and new cycles are rejected. One pre-drag undo snapshot covers both movement and parenting. Positions, text and data schemas otherwise remain unchanged. Graph/layout/connection/synchronization tests pass 14/14. Existing older manual browser fixtures describe pre-sync/no-double-click editing behavior and are not validation of this update; live desktop/touch gestures remain unverified in this environment.

## AI 기술 체계도 (aiMap1)

- 신규 독립 맵 `ai-technology-map-v1`, 영문명 AI Technology Map. 9개 주요 분야를 포함한 256개 노드와 255개 부모→자식 연결. 기존 공유 라이브러리에 맵 하나만 원자적으로 append하며 기존 맵과 activeId는 유지한다. 방문할 때마다 재삽입하지 않으므로 사용자 편집/삭제를 존중한다.
- 기본 화면에는 AI 루트와 9개 주요 분류만 표시한다. 새 계층형 맵은 한 번 클릭/터치로 분기 펼침·접힘, 두 번 클릭/터치로 글 편집. 명시적 `＋/− 하위 개수` 버튼도 제공한다. 기존 맵의 한 번 클릭 선택 동작은 유지하며, 원하는 경우 같은 분기 버튼으로 접을 수 있다.
- `collapsedIds`, `layoutMode`, `layoutBaseline`은 선택적 맵 필드다. 새 맵에서 펼침·접힘 시 표시 노드만 계층 배치하며 수동 이동 오프셋을 유지한다. 기존 맵 좌표는 자동 재배치하지 않는다. 숨겨진 자손도 상위 드래그 시 함께 이동한다. 접힌 부모에 자식 추가 시 자동으로 펼친다.
- 노드별 `nodeType`으로 알고리즘, 모델 구조, 모델 계열, 학습 방법, 플랫폼, 응용 등을 구별한다. 상세 글은 공란/`descriptionStatus: unwritten`으로 시작하고 하단 편집기에 미작성 안내를 표시한다. 설명을 입력하고 저장하면 written으로 바뀐다. 임의의 기술 설명을 만들지 않는다.
- BC/모방학습은 RL 알고리즘과 구분한 관련 학습 기술 분기에 배치한다. GA/CEM/CMA-ES는 독립 최적화 분기에 둔다. 계층은 완전한 배타적 분류가 아니므로 여러 영역에서 쓰이는 기술은 문맥별 별도 노드로 나타난다.
- 향후 비계층 관계를 위한 `relations: []` 필드만 마련했다. 관계선/검색/필터/알고리즘 상세 설명은 이번 1차 범위에 포함하지 않는다.
- 저장·기기 연결·접근 권한·기존 스키마는 유지한다. 새로 연결된 기기는 기존 동기화 poll로 추가 맵과 펼침 상태를 수신한다. 데이터가 기기마다 강제 공개되는 구조로 변경하지 않는다.
- Node 단위 테스트는 분기 상태, 편집 위치 오프셋, 기존 좌표 보존, 숨은 자손 이동, 저장 직렬화, 실제 seed의 기기 간 동기화를 포함한다. 현재 환경에 `cua_repl.js`가 없어 실제 브라우저/폴드 기기 터치 검증은 하지 못했다.

### 기술 끝단 설명 박스 (explanation1)

`mindmap-ai-explanations.mjs`는 기존 AI 맵의 196개 기술 끝단에 한국어 정의 박스를 각각 연결한다. 설명은 명시적으로 두 줄이며, 420px 너비에서 화면 글꼴에 따라 자연스럽게 추가 줄바꿈된다. 박스는 기존 편집기로 수정·이동·너비 조절할 수 있다. 추가 후 452개 노드/451개 연결로 기존 500개 제한 내에 있다.

- 원래 기술 노드·상세 글·폭·좌표와 기존 연결은 수정하지 않는다. 새 노드 ID는 `<기술ID>-explanation`이며 재적용해도 중복 생성하거나 사용자 설명을 덮어쓰지 않는다.
- 설명을 가진 기술은 처음에는 접어 두어 기술 박스의 `＋ 1`로 설명을 펼친다. 기존 상위 분류의 펼침 상태는 유지한다. 새 설명은 `nodeType: explanation`, `explains: 기술ID`로 구분한다.
- 서버 등록 시 revision 비교로 동시 수정을 감지하고, AI 맵만 변경한다. 다른 맵과 activeId는 유지한다. 별도 저장소·권한·기기 연결 방식은 추가하지 않는다.
- 요약은 개념 이해용이며 실제 구현법·수식·API 또는 학습 성공을 보장하는 설명이 아니다. 플랫폼·모델 계열의 라이선스와 기능은 개별 버전을 확인한다.

내용 검토 참고: [scikit-learn 지도학습](https://scikit-learn.org/stable/supervised_learning.html), [군집화](https://scikit-learn.org/stable/modules/clustering.html), [차원 축소](https://scikit-learn.org/stable/modules/decomposition.html), [이상 탐지](https://scikit-learn.org/stable/modules/outlier_detection.html), [Spinning Up RL 분류](https://spinningup.openai.com/en/latest/spinningup/rl_intro2.html), [PPO](https://spinningup.openai.com/en/latest/algorithms/ppo.html), [SAC](https://spinningup.openai.com/en/latest/algorithms/sac.html), [Transformer 원 논문](https://arxiv.org/abs/1706.03762), [FNO 원 논문](https://arxiv.org/abs/2010.08895), [PhysicsNeMo](https://docs.nvidia.com/physicsnemo/latest/index.html), [pymoo](https://www.pymoo.org/algorithms/list.html), [에이전트와 워크플로](https://www.anthropic.com/research/building-effective-agents). 직접 인용 없이 짧은 한국어 설명으로 작성했다.

### 分기 확장 시 화면 유지 (branchView1)

하위 펼침/접힘은 `fit()`을 호출하지 않는다. 계층 재배치 전후의 선택 부모 좌표 차이만 화면 이동량에 보정하여 누른 박스의 화면 위치와 현재 배율을 유지한다. 뷰포트 ResizeObserver도 연결선/현재 transform만 갱신해 푸터 줄바꿈 같은 크기 변화가 자동 전체 보기를 다시 실행하지 않게 한다. 전체 보기는 기존 버튼과 초기 진입·맵 선택 시 유지한다. 노드/연결/접힘 상태/웹 저장 방식은 그대로다.
