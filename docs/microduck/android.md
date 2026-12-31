# Android 기기 자체에서 CPU 학습하기

모바일 Chrome은 설정·모니터링 화면이고, 실제 학습은 같은 휴대폰의 Termux → Debian(proot)
→ Python 프로세스에서 실행합니다. 다른 PC, GPU, HF Jobs, 외부 계정은 사용하지 않습니다.
현재 확인된 것은 Linux x86_64의 실제 작동과 Linux ARM64 의존성 해결입니다.
**실제 Android 기기에서의 설치·Warp CPU JIT·PPO 작동은 아직 미검증입니다.**

일반 Termux의 Android/Bionic Python에 manylinux wheel을 바로 설치하지 마세요.
제공 경로는 **64비트 ARM Android + Debian glibc + Python 3.12**입니다.
Linux 측정에서 단일 worker가 약 1.3 GiB RSS를 사용했습니다. Android OS와 proot 여유를
고려해 RAM 8 GB 이상, 저장 공간 8 GB 이상 여유를 권장하나 실제 기기 요구량·처리량을
보장하는 수치는 아닙니다. 32비트 기기는 제공 프로파일의 대상이 아닙니다.

## 1. Termux에서 Debian 준비

Termux 터미널에서 실행합니다. Android root 권한은 필요하지 않습니다.

```sh
pkg update
pkg install proot-distro git
proot-distro install debian
proot-distro login debian
```

이후 명령은 **Debian 내부**에서 실행합니다.

```sh
apt update
apt install --no-remove python3 python3-venv git ca-certificates build-essential libgl1 libegl1 libgomp1 unzip
```

작업 폴더는 Debian의 홈처럼 Termux 앱 내부 저장소에 두세요. `/sdcard`에서 직접 설치하면
실행 권한·symlink·파일 잠금이 맞지 않을 수 있습니다. 모델 백업 사본만 공유 저장소로 옮기면 됩니다.

## 2. 개발 파일 받기

이번 작업은 로컬 커밋이며 GitHub Pages에 배포하지 않았습니다. 따라서 기존 `main`을
clone하는 것만으로 새 기능을 얻을 수 없습니다. 함께 제공한 **Android overlay ZIP**을
아래의 새 checkout에 적용합니다. ZIP에는 소스·문서만 있고 로봇 mesh·venv·학습 데이터는 없습니다.

```sh
git clone https://github.com/younghuni0117-cloud/mydesk.git ~/mydesk-microduck
cd ~/mydesk-microduck
git checkout 11509c5974d5457f4a6ec18be8fa014a5ff5e7fa
# 다운로드한 mydesk-microduck-android-overlay.zip의 실제 경로를 사용합니다.
unzip /실제/다운로드/경로/mydesk-microduck-android-overlay.zip
```

Termux에서 Android 다운로드 파일을 읽으려면 Termux의 저장소 접근 설정이 필요할 수 있습니다.
파일을 Debian 홈으로 복사한 뒤 위 경로를 바꾸세요. 이 절차는 기존 휴대폰의 MyDesk
checkout이나 학습 데이터에 덮어쓰지 않도록 새 폴더를 사용합니다.

## 3. CPU 패키지 설치와 실제 기기 점검

```sh
cd ~/mydesk-microduck
bash tools/microduck_cpu/android-setup.sh
bash tools/microduck_cpu/android-check.sh
```

설치는 프로젝트 전용 uv/venv, Python 3.12, 공식 RL/BAM 커밋과 ARM64 CPU lock을 사용합니다.
최초 다운로드 후에는 학습에 네트워크가 필요하지 않습니다. ARM64 torchvision wheel은
버전 suffix가 x86과 달라 marker로 나누었으며, 두 아키텍처 모두 CPU 인덱스로 고정했습니다.

기기 점검은 공식 1환경 reset/step/PPO update/PT 복원, 별도 프로세스 재생·ONNX 출력 비교,
그리고 이 서비스의 평지 adapter PPO update를 실제 실행합니다. 첫 Warp CPU 커널 컴파일은
오래 걸릴 수 있습니다. 실패하면 학습 성공으로 표시하지 않고 해당 로그를 남깁니다.
매 점검의 결과는 `.microduck/device-check/<시각>-<PID>/`, 기기 점검의 최종 판정은
`.microduck/android-check.json`에 저장합니다. 새 점검이 시작되면 이전 통과 표시를 해제합니다.

점검은 서비스를 시작하기 전에 실행하세요. 같은 데이터 폴더의 서비스 lock을 사용하므로
이미 실행 중인 서비스가 있으면 마지막 adapter 점검이 거부됩니다. 설치가 통과해도
실제 기기 점검이 실패하면 아직 Android 학습 경로가 검증된 것이 아닙니다.

## 4. 서비스와 모바일 화면 열기

```sh
bash tools/microduck_cpu/android-start.sh
```

터미널에 로컬 주소와 연결 코드가 표시됩니다. **같은 휴대폰**의 Chrome에서 다음 주소를 열고
코드를 입력합니다.

```text
http://127.0.0.1:8765/microduck-rl.html
```

연결 코드는 로컬 접근을 제한하는 비밀값이며 외부 서비스 로그인이나 계정이 아닙니다.
브라우저에는 HttpOnly/SameSite 쿠키로 유지하고 모델·optimizer는 브라우저에 저장하지 않습니다.
GitHub Pages의 Microduck 메뉴는 안내 페이지이며, 학습하려면 위 로컬 주소로 이동해야 합니다.
서버는 127.0.0.1에만 바인딩합니다. 포트 포워딩이나 외부 공개는 이 단계에 포함하지 않습니다.

처음에는 **1환경·1스레드·10 iteration·600초**로 시작하세요. 공식 네트워크와 BAM 모델은
그대로이며, 모바일 시작값은 epoch/minibatch 각 1입니다. 2/4/8환경은 기기 실측 후 조정합니다.
학습 탭은 실제 로그만 읽고 episode가 끝나지 않았으면 Mean Reward를 N/A로 표시합니다.

브라우저 탭을 새로고침·닫아도 Python worker는 별도 프로세스로 실행됩니다. 다만 Android가
Termux/proot를 강제 종료하거나 절전으로 중지하면 계속 계산된다고 보장할 수 없습니다.
필요하면 Termux 자체에서 `termux-wake-lock`을 사용하고 작업 후 `termux-wake-unlock`으로 해제합니다.
두 명령은 Debian 내부가 아닌 Termux에서 실행합니다. wake lock도 Android 강제 종료를 막는
보장은 아닙니다. 기기 배터리 설정·화면 꺼짐·발열에 따른 실제 지속 실행을 따로 확인해야 합니다.

## 저장·중단·재개

```text
.microduck/
  access-code
  cache/
  runs/<run_id>/
    config.json
    provenance.json
    env.yaml / agent.yaml
    status.json / process.json
    metrics.jsonl / process.log
    checkpoints/checkpoint-XXXXXXXX.pt
    checkpoints/checkpoint-XXXXXXXX.json
```

`저장 후 중단`은 현재 PPO update가 끝난 뒤 atomic checkpoint를 저장합니다. 60초 동안
응답하지 않으면 해당 process group만 강제 종료합니다. `강제 중단` 또는 메모리 한도 초과 감지 시
즉시 종료하므로 마지막 저장 checkpoint 이후의 진행을 잃을 수 있습니다. RSS는 0.5~1초 주기로
점검하며 커널 수준의 강제 메모리 상한은 아닙니다. 시간 한도는
초기화 시간까지 포함하며 정상 중단 유예가 최대 60초입니다. 한 작업만 실행할 수 있습니다.

`이어서 학습`은 같은 코드·환경·PPO·Seed 설정의 가중치/optimizer/normalizer/학습 카운터를
복원합니다. iteration 입력은 **추가로 학습할 수**입니다. `가중치로 시작`은 가중치와
normalizer만 유지하고 optimizer·카운터는 새로 시작합니다. 물리 episode는 새로 reset하므로
중단 직전 physics/RNG 상태의 bitwise 연속 실행을 보장하지 않습니다.

서비스를 재시작하면 저장된 PID의 생성 시각과 실제 worker 명령을 확인해 재연결합니다.
종료된 PID를 학습 중으로 꾸미지 않습니다. PT는 모델 탭에서 백업할 수 있습니다.
Termux 앱 삭제 시 앱 내부 저장 데이터도 삭제될 수 있으므로 필요한 파일은 따로 보관하세요.

## 이번 단계의 범위

학습/중단/재개/실제 로그/모바일 제어를 제공했습니다. 공식 Workshop 직접 연동, 독립 평가
배터리, 3D Viewer, adapter checkpoint의 검증된 ONNX 내보내기는 아직 제공하지 않습니다.
이번 PPO 테스트는 평지 보행을 학습했다는 성능 판정이 아닙니다.
