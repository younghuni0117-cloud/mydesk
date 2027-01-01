# 2단계: Android 로컬 CPU 학습 서비스와 모바일 제어

사용자가 Android 기기 자체의 Python 백엔드를 선택하여, **Termux → Debian(proot) → CPU
Python worker → 같은 기기의 localhost 웹 UI** 구조를 구현했습니다. 브라우저에서 학습하지
않으며 외부 PC·GPU·HF Jobs·로그인 서비스에 의존하지 않습니다.

**실제 Android 하드웨어는 아직 검증하지 않았습니다.** 이번 실행 검증은 기존 Linux x86_64
Cloud CPU에서 수행했습니다. ARM64 Linux의 CPU wheel 해결과 Android에서 실제 실행되는지는
별개입니다. [Android 설치·기기 점검](android.md)을 먼저 따라야 합니다.

## 구현한 범위

- 기존 정적 MyDesk에 `microduck-rl.html` 독립 경로와 Microduck CPU RL 메뉴 추가.
  공유 메뉴·캐시에도 중복 없이 보충하고 기존 링크·사용자 메뉴를 유지합니다.
- 320/390/768/1280px 대응 화면: 학습 설정, 작업 목록, 실제 상태·손실·CPU/RSS·ETA·로그,
  실제 episode 평균 Reward 그래프, checkpoint 저장·재개·warm start, 환경/설치 안내.
- 로컬 Python HTTP API와 별도 process group의 공식 PPO worker. 한 번에 작업 1개,
  정상 중단·강제 종료·시간/RSS/디스크 점검, atomic checkpoint와 JSON 상태 저장.
- 서비스 재시작 시 PID 생성 시각과 실제 명령을 확인하여 worker에 재연결.
  종료된 프로세스를 학습 중으로 표시하지 않고 마지막 checkpoint를 명시합니다.
- 로컬 파일의 연결 코드, HttpOnly/SameSite 쿠키, CSRF header와 Host/Origin 검증.
  127.0.0.1 전용 바인딩, 임의 shell·경로·외부 checkpoint 입력 차단.
  학습 데이터와 숨김 폴더는 정적 파일로 노출하지 않습니다.
- 모바일 기본값: 1환경·1스레드·10 iteration·10분·RSS 2048 MiB·PPO epoch/minibatch 각 1.
  전체 batch/mini-batch 유효성을 검사하며 1/2/4/8 환경 선택을 제공합니다.

## 공식 엔진과 adapter

엔진은 A입니다. 공식 RL `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`와 BAM 고정 커밋,
MuJoCo 3.10.0, mjlab 1.3.0, mujoco-warp 3.8.1, Warp 1.12.0, rsl_rl 5.0.1,
PyTorch 2.9.1 CPU를 유지했습니다. worker는 CPU-only torch와 실제 runtime 버전을 검사합니다.

모델/XML/mesh/질량·관성/관절 순서/actuator 코드를 대체하지 않았습니다. 공식 65관측/15출력,
512/256/128 신경망, 5 ms physics × 4 decimation, BAM 동역학·지연·관측 구조를 사용합니다.
rollout·return·optimizer update는 공식 runner의 `learn()`이 수행하며 adapter는 실제 logger
callback에서 metrics를 기록하고 checkpoint I/O를 로컬 atomic 저장으로 연결합니다.

초기 평지 과제를 위해 명령 전진 속도를 고정하고 lateral/yaw/head/body 명령을 0으로,
mouth 명령은 공식 closed 값으로 고정했습니다. 복잡한 curriculum·외부 밀기·질량/CoM 등
event randomization을 제거하고 reset·encoder 초기화·필수 BAM field expansion은 유지했습니다.
BAM 내부의 공식 voltage/friction 특성 및 관측 noise/delay는 유지합니다. 이 변경은
`env.yaml`에 기록되며 완전히 무작위화가 없는 환경이나 공식 기본 레시피와 동일하다고
표시하지 않습니다. 공식 reward 함수·초기 가중치를 사용하고 명시적 사용자 override만 적용합니다.
5 m 반경 이탈은 별도 종료 항목이며 낙상·NaN·timeout의 공식 구분도 유지합니다.

새 모델, optimizer/normalizer 포함 재개, 가중치/normalizer만 유지하는 warm start를 나눴습니다.
checkpoint에는 코드 커밋·adapter 버전과 실제 코드 SHA-256·설정 fingerprint·runtime 버전·
학습 step을 기록합니다. 재개는 환경·PPO·Seed 계약 일치를 요구합니다. 다른 adapter 코드의
checkpoint는 조용히 호환된다고 처리하지 않습니다. 물리/RNG 상태를 bitwise 재개하는 방식은 아닙니다.

공식 Workshop은 선택한 버전에서 61/14 및 challenge 중심 계약을 사용하므로 이 단계에서
연결하지 않았습니다. 모바일 페이지는 공식 Workshop을 흉내 낸 정적 화면이 아니라 실제
공식 학습 프로세스를 제어하는 로컬 adapter 화면입니다. Workshop 호환 조합 선정과 최종 UI
연동은 다음 단계로 남겼으며, 공식 Workshop 전체를 대체 완료한 것으로 보지 않습니다.

## 실제 검증 결과

모든 아래 PPO 검증은 Linux x86_64 CPU에서 실행했습니다. 짧은 smoke test이며 보행 능력
평가나 Android 처리량 벤치마크가 아닙니다. 원본 수치는 `evidence/phase-2/`에 보존했습니다.

| 사례 | 실제 결과 |
| --- | --- |
| 새 학습 | 2 PPO update, 16 환경 step, actor weight 최대 변화 0.0020013484 |
| 재개 | 부모의 actor/normalizer/optimizer 정확 일치 후 32 환경 step까지 추가 update |
| Warm start | 초기 actor/normalizer는 부모와 정확 일치, optimizer state는 비운 상태로 1 update |
| 정상 중단 | 실행 중 중단 요청 후 16 환경 step checkpoint 저장, 실제 worker 종료 |
| 강제 종료 | 해당 process group 종료 확인, 저장되지 않은 checkpoint를 생성했다고 표시하지 않음 |
| 메모리 한도 | RSS 512 MiB 시험에서 실제 프로세스 종료, `메모리 한도 초과` 사유 기록 |
| 서비스 재시작 | 같은 worker PID로 재연결, 이후 정상 중단 및 checkpoint 저장 |
| 모바일 UI | 320/390/768/1280px 가로 넘침 없음, 탭·메뉴·인증 후 reload 통과, JS page error 0 |
| API 경계 | 설정/경로/코드 계약/인증/CSRF/Origin/Host/비공개 파일 차단 테스트 통과 |

짧은 테스트에 완료 episode가 없으면 Mean Reward/episode length는 null이며 UI는 N/A입니다.
손실·step·가중치 변화는 실제 logger/optimizer 상태에서 읽었습니다. Reward 그래프를 채우기 위한
가상 수치를 만들지 않았습니다. 학습 처리량 ETA는 최근 rollout/update 기준이며 초기 컴파일,
체크포인트 비용·Android throttling·수렴 시간을 보장하지 않습니다.

RSS 제한은 worker/서비스의 0.5~1초 주기 watchdog으로 감지 후 종료하는 방식이며 kernel quota가
아닙니다. 시간 한도·정상 중단은 iteration 경계까지 기다리고 최대 60초 후 강제 종료합니다.
테스트 worker는 모두 종료했습니다. OS/proot 자체의 강제 종료 이후 지속 실행은 보장하지 않습니다.

내비게이션 단위 테스트 5개와 모바일 연결·메뉴 테스트가 통과했습니다. 기존
`scripts/verify-navigation.cjs`는 메뉴 생성/수정/재정렬·게시글 이동 검사를 진행한 뒤
`#blog-breadcrumb`에서 timeout이 발생했습니다. 기준 커밋의 `shell.js`도 해당 breadcrumb를
header shortcut 생성 시 제거하므로 기존 테스트와 기존 UI 사이의 불일치입니다. 이 UI를 임의로
복구하거나 기존 테스트의 검증을 약화시키지 않았으며, 해당 suite의 이후 절차는 미검증입니다.

## 재현과 전달

- [Android 설치·실행](android.md): 설치/기기 smoke/서비스 실행 스크립트 3개 제공.
- 개발 환경: `.microduck-validation/.venv/bin/python -m microduck_service.server`.
- API 통합: `scripts/verify-microduck-service.py`, 서비스 재시작: `scripts/verify-microduck-restart.py`.
- 모바일 브라우저: `scripts/verify-microduck-mobile.cjs` (기존 Playwright/Chromium 사용).
- unit: `python -m unittest discover -s tests -p test_microduck_service.py` 및
  `node --test tests/navigation.test.mjs`.
- ARM64/x86_64 동시 lock 해결, frozen/offline 재설치, Python/JavaScript/Bash 구문 검사 통과.

GitHub에 push하거나 사이트를 배포하지 않았습니다. 제공하는 overlay ZIP은 기준 MyDesk
checkout에 이번 두 단계의 개발 파일을 적용하는 용도이며 학습 데이터·연결 코드·로봇 자산은
포함하지 않습니다. 공식 모델/mesh는 최초 설치 때 원저장소에서 받습니다.

## 남은 단계

실제 Android 기기의 공식 CPU smoke 및 adapter 점검, 화면 꺼짐/절전/발열/프로세스 종료에 대한
기기 실측, 공식 Workshop 호환성 선정, 독립 Seed 평가, 실제 모델 3D 재생, 평가 비교 및 검증된
adapter ONNX export가 남았습니다. 현재 결과를 평지 보행 성능 달성이나 전체 플랫폼 완료로
표시하지 않습니다.
