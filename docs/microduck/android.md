# Android 기기 자체에서 CPU 학습하기

> **운영 목표 변경:** 사용자가 설치 없는 브라우저 실행을 선택했습니다.
> [새 브라우저 실행 계획과 검증 상태](browser.md)를 먼저 보세요. 아래 Termux/Debian
> 절차는 이전 백엔드 경로의 문서이며 새 기본 사용자 경로가 아닙니다. 새 웹 학습은 아직
> 개발·검증 중이므로 현재 홈페이지에서 바로 학습할 수 있다고 표시하지 않습니다.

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

개발 소스는 GitHub의 `feat/microduck-cpu-preflight` 검토 브랜치에 저장했습니다. `main`에는
병합하지 않았고 GitHub Pages에도 배포하지 않았습니다. 처음 설치할 때는 아래처럼 해당
브랜치를 새 폴더에 받으면 ZIP을 별도로 옮길 필요가 없습니다.

```sh
git clone --branch feat/microduck-cpu-preflight --single-branch https://github.com/younghuni0117-cloud/mydesk.git ~/mydesk-microduck
cd ~/mydesk-microduck
```

이 절차는 기존 MyDesk checkout이나 학습 데이터에 덮어쓰지 않도록 새 폴더를 사용합니다.
ZIP 방식도 제공하며 baseline `11509c5974d5457f4a6ec18be8fa014a5ff5e7fa`에 phase6 overlay를
적용하는 방식입니다. ZIP에는 소스·문서만 있고 mesh·venv·학습 데이터·연결 코드는 없습니다.

## 3. CPU 패키지 설치와 실제 기기 점검

```sh
cd ~/mydesk-microduck
bash tools/microduck_cpu/android-setup.sh
bash tools/microduck_cpu/android-verify.sh
```

설치는 프로젝트 전용 uv/venv, Python 3.12, 공식 RL/BAM 커밋과 ARM64 CPU lock을 사용합니다.
최초 다운로드 후에는 학습에 네트워크가 필요하지 않습니다. ARM64 torchvision wheel은
버전 suffix가 x86과 달라 marker로 나누었으며, 두 아키텍처 모두 CPU 인덱스로 고정했습니다.

기기 점검은 공식 1환경 reset/step/PPO update/PT 복원, 별도 프로세스 재생·ONNX 출력 비교,
그리고 이 서비스의 평지 adapter PPO update를 실제 실행합니다. 첫 Warp CPU 커널 컴파일은
오래 걸릴 수 있습니다. 실패하면 학습 성공으로 표시하지 않고 해당 로그를 남깁니다.
매 점검의 결과는 `.microduck/device-check/<시각>-<PID>/`, 기기 점검의 최종 판정은
`.microduck/android-check.json`에 저장합니다. 새 점검이 시작되면 이전 통과 표시를 해제합니다.

점검은 서비스를 시작하기 전에 실행하세요. 자동 점검은 처음부터 같은 데이터 폴더의 서비스
lock을 확보하며, 서버나 기존 학습/평가가 실행 중이면 물리 점검 전에 거부됩니다. 설치가 통과해도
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
새 홈페이지 소스 배포 후에는 MyDesk Microduck 화면에서 포트와 연결 코드를 입력해 같은
기기 서비스에 연결할 수 있습니다. 브라우저가 로컬 네트워크 접근을 요청하면 허용해야 합니다.
차단되면 위 로컬 주소를 사용하세요. 현재 공개 사이트에 최신 코드가 배포됐다고 가정하지 마세요.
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

## 평가·3D 재생·ONNX

모델 탭에서 checkpoint의 `독립 평가` 또는 `작업 시작·중간·마지막 비교 평가`를 누릅니다.
평가·재생 탭에서 다음 평가의 horizon(1~10초, 기본 5초)과 실행 한도(기본 600초)를 조정할 수
있습니다. Seed는 101/202/303으로 고정하며 checkpoint/Seed마다 새 공식 환경을 만듭니다.
정책·normalizer는 고정하고 자동 reset을 꺼서 낙상 종료 frame을 유지합니다.

평가 기록을 선택하고 checkpoint/Seed를 고른 다음 `선택 기록 3D 불러오기`를 누르세요.
실제 공식 mesh와 저장된 MuJoCo body pose를 읽습니다. 드래그는 카메라 회전, 두 손가락은
확대이며 재생·정지·처음·frame 선택을 제공합니다. 화면은 학습 중 실시간 장면이 아니라
표시된 checkpoint의 독립 평가 기록입니다. 멈춤/숨김 상태에서는 불필요한 재렌더링을 줄입니다.

원본 visual mesh 515,228 triangle의 geometry binary는 약 8.84 MiB입니다. 최초 불러오기는
기기 성능에 따라 시간이 걸릴 수 있습니다. 모델을 임의로 간소화하지 않았습니다. browser의
WebGL 표시는 학습/물리 연산과 별도이며, Android에서의 렌더 성능은 아직 측정하지 않았습니다.
WebGL이 불가능하면 가상 로봇으로 대체하지 않고 오류를 표시합니다.

`ONNX 검증·내보내기`는 CPU 공식 exporter를 사용한 뒤 같은 실제 관측에 대한 PyTorch/ONNX
출력을 비교합니다. 모든 Seed 검증이 끝난 파일만 다운로드 링크를 제공합니다. 관측 순서·
normalizer·joint mapping·action scaling metadata를 포함하지만 실물 로봇 배포는 미검증입니다.
ONNX는 여전히 PPO 재개 파일로 사용하지 않습니다.

평가 파일은 `.microduck/evaluations/<evaluation_id>/`에 저장합니다. `result.json`, model manifest와
geometry binary, 각 checkpoint/Seed의 trace JSON·pose binary, 검증된 ONNX를 보존합니다.
학습과 평가는 한 번에 하나만 실행하며 완료된 재생 기록을 보는 것은 새 학습 작업이 아닙니다.
평가 중단 시 완료된 episode만 유지하고 전체 완료로 표시하지 않습니다.

`android-check-evaluation.sh`는 이전 기기 점검에서 생성한 실제 checkpoint를 평가하며 결과를
`.microduck/android-evaluation-check.json`에 저장합니다. 이는 CPU 평가/pose/export 점검입니다.
실제 휴대폰 Chrome에서 모델을 불러와 WebGL과 카메라·재생을 직접 확인해야 합니다.

## 기존 2단계 설치에서 갱신

작업을 저장 후 중단하고 로컬 서버를 종료한 뒤 같은 프로젝트 폴더에 최신 overlay ZIP의
소스 파일을 적용하세요. `.microduck/` 데이터·연결 코드·체크포인트는 ZIP에 없으므로 덮어쓰지
않습니다. 이번 단계는 기존 training adapter 파일/계약을 변경하지 않아 이전 호환 checkpoint를
평가·재개할 수 있습니다. 의존성 lock은 2단계와 같으며 새 패키지를 추가하지 않았습니다.

## 현재 범위

학습/중단/재개/실제 로그/모바일 제어와 고정 Seed 평가·공식 모델 3D 재생·CPU ONNX 검증을
제공합니다. 공식 Workshop 직접 연동은 버전 계약 문제로 남아 있습니다. 실제 Android
실행·지속 실행·렌더 성능 및 의미 있는 평지 보행 습득은 아직 검증 완료 상태가 아닙니다.

## 4단계 갱신과 기기 점검 결과 저장

서버와 학습/평가 작업을 종료하고 최신 소스를 같은 프로젝트 폴더에 적용하세요.
`.microduck/`는 유지합니다. 패키지 lock과 기존 checkpoint 계약은 변경하지 않았습니다.
기기 점검의 버전 일치 검사를 추가했으므로 이전 형식의 점검 기록은 다시 생성해야 합니다.

Debian(proot) 내부의 MyDesk 프로젝트에서 다음 순서로 실행합니다. 이미 설치한 기기는
`android-setup.sh`를 다시 실행할 필요가 없습니다. 점검 중 별도 서버를 실행하지 마세요.

```bash
bash tools/microduck_cpu/android-check.sh
bash tools/microduck_cpu/android-check-evaluation.sh
bash tools/microduck_cpu/android-report.sh
```

각 점검이 성공한 다음 명령으로 진행하세요. 마지막 명령은 학습을 실행하지 않고
`.microduck/android-report.json`을 생성합니다. 실패한 경우에도 보고서를 생성할 수 있으며
누락된 점검은 `no_record`, 현재 코드/기기/패키지와 불일치하는 기록은 현재 통과로 처리하지
않습니다. 중간 오류의 자세한 원인은 해당 작업의 로컬 로그를 확인해야 합니다.

서버 시작 후 설정 탭의 **기기 점검 JSON 저장**으로도 휴대폰 브라우저에서 다운로드할 수
있습니다. 보고서에는 연결 코드·원본 로그·경로·모델을 포함하지 않으며 자동 전송하지 않습니다.
이 보고서는 CPU 점검 기록이며 WebGL·절전 내구성·보행 성공을 증명하지 않습니다.

공식 Workshop 직접 연동은 현재 고정 버전의 61/14 정책 계약, NVIDIA 실행 검사 및
의존성 차이 때문에 미완료입니다. 이번 패키지는 기존 65/15 공식 모델과 MyDesk CPU
제어·평가를 유지합니다. [4단계 보고서](phase-4.md)에 재현 가능한 소스 검사와 근거가 있습니다.


## 5단계: 설치 상태를 모를 때와 자동 점검

개발 환경의 Linux 검증은 휴대폰에 설치됐다는 뜻이 아닙니다. 제공 ZIP을 적용한 **휴대폰의
Debian 내부 프로젝트 폴더**에서 다음 한 명령으로 설치 여부 안내와 CPU 자동 점검을 시작합니다.

```bash
bash tools/microduck_cpu/android-verify.sh
```

전용 Python이 없으면 `android-setup.sh`를 먼저 실행하라는 안내를 표시하고 종료합니다.
일반 Termux에서 실행하면 Debian으로 들어가는 명령과 문서 경로를 안내합니다. Termux와
Debian 자체가 아직 없으면 이 문서의 1번부터 준비해야 합니다. 이 스크립트가 휴대폰 앱이나
Debian을 원격으로 설치하지는 않습니다.

설치가 있으면 다음 실제 검사를 자동으로 이어서 실행합니다.

1. 공식 CPU reset/step/PPO 가중치 갱신과 PT 저장·복원
2. 별도 프로세스 복원·실제 정책 재생·CPU ONNX 출력 비교
3. MyDesk 평지 adapter의 실제 PPO update 및 초기/갱신 checkpoint 저장
4. 초기/갱신 checkpoint를 고정 Seed로 독립 평가하고 ONNX 출력 비교

각 과정이 통과해야 다음으로 진행하며, 이번 자동 점검은 보행 성공률을 합격 기준으로
사용하지 않습니다. 초기/갱신 정책이 넘어져도 물리·저장·추론 흐름의 smoke test와
보행 습득 여부는 구분합니다. 평가 결과는 작업/평가 탭에서 확인할 수 있습니다.

기본값은 **과정별 1,200초**, **2,048 MiB RSS**입니다. 공식 probe/replay는 자식 프로세스를
포함한 RSS를 0.1초마다 측정하고 한도 초과 시 해당 process group을 강제 종료합니다.
adapter/평가는 기존 worker 감시를 사용하므로 RSS는 worker 기준이며 정상 중단 유예가
최대 60초 추가됩니다. 모두 커널 메모리 상한이 아닌 감시 기반이며 순간 초과나 Android
OS의 강제 종료를 막을 수 없습니다. 초기 JIT가 느리면 다음처럼 한도를 지정할 수 있습니다.

```bash
bash tools/microduck_cpu/android-verify.sh --max-seconds 1800 --memory-mb 2048
```

시간을 늘린다고 필요한 RAM이 줄어들지는 않습니다. 메모리 부족이면 다른 앱을 정리하고
기기 실제 가용량을 확인하세요. 점검 중 Ctrl-C/SIGTERM은 현재 점검의 프로세스를 정리하고
중단 상태를 기록합니다. Termux 자체 강제 종료나 전원 차단에서는 마지막 `running` 기록이
남을 수 있으며 이는 **과거 기록 상태**이고 현재 계산 중임을 보장하지 않습니다.

결과는 `.microduck/device-check/<ID>/suite.json` 및 단계별 로그, 최신 요약은
`.microduck/device-suite.json`, 공유 가능한 허용 목록 보고서는 `.microduck/android-report.json`입니다.
실패 단계와 한도 초과 사유·측정 RSS/CPU/처리량을 보고서에 남기며, raw 로그·경로·연결
코드·checkpoint는 내보내지 않습니다. 새 점검이 시작되면 이전 통과를 무효화하고, 평가만
실패했다면 CPU 학습 통과와 평가 실패를 각각 보존합니다.

자동 점검 후 서버를 시작하고 설정 탭에서 보고서를 내려받을 수 있습니다. 새 인터넷
다운로드 단계는 추가하지 않았습니다. 공식 Workshop, Android 화면 꺼짐/절전 내구성,
휴대폰 WebGL 및 의미 있는 보행 습득은 이 자동 점검으로 완료 처리하지 않습니다.

## 6단계: 홈페이지 연결과 GitHub 백업

최신 소스를 기기에 적용한 뒤 `bash tools/microduck_cpu/android-start.sh`를 실행하면
MyDesk origin에 대한 기기 연결을 허용합니다. 새 홈페이지 소스가 실제 배포된 다음,
같은 휴대폰의 MyDesk Microduck 화면에서 기본 포트 8765와 터미널 연결 코드를 입력하세요.
연결은 탭 단위 30분이며 재시작/해제/만료 시 다시 연결해야 합니다. HTTPS 홈페이지에서
loopback 접근을 브라우저가 차단하면 로컬 주소로 전환합니다. 폴드8에서 실제 권한 동작은
아직 미검증이며 보안 설정을 끄도록 요구하지 않습니다.

GitHub 저장을 쓰려면 Debian 내부에서 별도 초기 인증을 합니다.

```bash
apt install --no-remove gh
gh auth login --hostname github.com
```

화면의 GitHub 인증 안내를 따르고 저장할 저장소에 쓰기 권한이 있는 계정을 선택하세요.
이 인증은 GitHub 백업에만 필요합니다. ChatGPT에 연결한 GitHub 인증이 휴대폰의 gh에
자동 복사되지는 않습니다. 토큰은 홈페이지 입력창·URL·Git 파일에 넣지 마세요.

모델 탭에서 학습/평가를 저장 후 중단하고 checkpoint의 `백업 ZIP 만들기`를 누릅니다.
로컬 ZIP 다운로드를 먼저 확인한 다음 `GitHub draft에 저장`을 요청합니다. draft는
자동으로 공개하지 않지만 저장소 쓰기 권한 보유자는 볼 수 있습니다. 같은 저장소에서
계속 보관하거나 자신의 비공개 저장소를 지정할 수 있습니다. GitHub 실패 시 원본 학습
파일과 로컬 ZIP은 유지하며 `저장 실패`를 표시합니다.

개발 환경에서는 GitHub draft 생성까지 성공했으나 ZIP 첨부 인증이 HTTP 401로 실패했습니다.
따라서 원격 저장·재다운로드 검증 완료로 보고하지 않습니다. 기기에서 정상 gh 인증으로
동일 작업을 확인해야 하며 성공을 미리 보장하지 않습니다. [6단계 보고서](phase-6.md)에
실제 성공/실패 범위와 남은 브라우저·GitHub 검증을 기록했습니다.
