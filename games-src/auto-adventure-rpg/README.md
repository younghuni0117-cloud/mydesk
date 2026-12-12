# Auto Adventure RPG

MyDesk에서 제공하는 독립 Vite/Three.js 게임 모듈. MyDesk 홈 카드와 공통 메뉴에서 실행할 수 있다. GitHub Pages 운영 구성은 기기 저장을 사용한다.

## 실행과 검증

Node.js 22.12 이상에서 `npm ci`, `npm run dev`, `npm test`, `npm run build`를 사용한다. 개발 서버의 게임 경로는 `/auto-adventure-rpg/`이며 빌드 산출물은 `dist/`에 생성된다. 모험을 시작하면 캐릭터가 자동으로 이동하고 싸운다. 레벨업과 갈림길은 직접 선택한다. 사망하거나 클리어하면 캠프에서 장비를 정비할 수 있다.

- `src/game-meta.js`의 `game`에 표시 이름, 버전, 분류, 설명, 게임 경로, 홈 경로와 표지 파일을 정의한다.
- `public/cover.webp`는 자체 제작한 Three.js 숲 장면으로 만든 게임 목록용 표지다.
- `src/combat.js`는 고정 시뮬레이션 스텝, 전투와 AI, 진행과 결과를 처리한다.
- `src/profile.js`는 영구 데이터, 장비 계산·생성·정비와 동료를 관리한다.
- `src/scene.js`와 `src/style.css`는 3D 씬, 투사체·위험 표시 및 반응형 화면을 구성한다.
- `src/main.js`는 화면과 입력, 기기 저장, 오디오 및 렌더링 생명주기를 연결한다.

## MyDesk 연동 지점

빌드 산출물 전체를 MyDesk와 같은 사이트의 `/auto-adventure-rpg/`에서 제공한다. `dist/game.json`은 게임 목록에 필요한 이름, 설명, 실행 경로, 표지 경로를 포함한다. `index.html`, `assets/`, `cover.webp`, `game.json`을 같은 디렉터리 구조로 유지한다. 게임 경로의 끝에는 슬래시를 사용한다.

MyDesk가 하위 경로에 설치된 경우 실제 경로를 빌드에 반영할 수 있다.

```sh
VITE_MYDESK_GAME_PATH=/desk/games/adventure/ VITE_MYDESK_HOME=/desk/ npm run build
```

운영 등록은 기존 MyDesk의 게임 레지스트리·라우팅 방식에 맞춘다. 테스트 호스트는 이 파일 구성과 실행·복귀 흐름의 검증에 사용했다.

### MyDesk 계정 저장 어댑터

기본 빌드는 기기 저장을 사용한다. 기존 MyDesk 서버에 연동할 때 그 서버의 동일 출처 저장 경로를 지정해 빌드한다.

```sh
VITE_MYDESK_SAVE_PATH=/api/games/auto-adventure-rpg/save npm run build
```

이 경로는 MyDesk의 기존 로그인 세션으로 인증한다. 현재 프로젝트에는 이 API의 운영 서버 구현이 포함되어 있지 않다.

| 요청 | 계약 |
| --- | --- |
| GET | 세션 사용자에 해당하는 `{ account, revision, snapshot, operationId }` 반환. 신규 계정은 `revision: 0`, `snapshot: null` |
| PUT | `{ account, baseRevision, operationId, snapshot }` 전달. 커밋 성공 시 `{ account, revision, operationId }` 반환. 새 커밋의 버전은 기존 버전 + 1 |
| 오류 | 세션이 유효하지 않으면 401 또는 403, 버전 충돌은 409 또는 412. 성공 응답 및 오류에 리다이렉트를 사용하지 않음 |

서버는 요청 본문의 계정 값을 인증 근거로 사용하지 않는다. 세션에서 확정한 계정 식별자와 본문의 계정이 같은지 검증한 뒤 사용자별 레코드에 접근한다. 같은 세션의 CSRF 방어 및 요청 크기·스키마 유효성 검사를 적용하고 `account + operationId` 중복 판정, 버전 비교, 스냅샷 저장을 원자적으로 처리한다. 동일 요청 ID 재전송에는 최초 커밋의 응답을 반환한다. 클라이언트 스냅샷의 골드·장비 등 게임 상태를 신뢰할 수 있는지는 운영 서버의 게임 데이터 검증 수준에 따른다.

브라우저는 계정별 미전송 데이터를 버전·요청 ID와 함께 관리한다. 인증된 최신 저장 없이 기존 게스트 저장을 자동으로 계정에 넣지 않는다. 네트워크 실패 시 재시도하며, 충돌한 기기의 로컬 진행은 사용자가 최신 클라우드 기록을 선택하기 전까지 보존한다. 계정이 확인되지 않을 때는 클라우드 모드의 로컬 초안을 읽지 않는다.

구현·검증과 잔여 명세는 [개발 기록](STATUS.md)에 있다.
