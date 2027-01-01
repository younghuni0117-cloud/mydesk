# 4단계: Workshop 호환성 판정과 Android 점검 결과 추출

공식 Workshop 직접 연동은 **미완료**입니다. 고정한 공식 소스에서 직접 연동을 막는 계약을
확인했고, 현재 검증된 공식 엔진 A와 MyDesk CPU 제어·평가 페이지를 유지합니다.
실제 Android 기기에는 접근하지 않았으며 이번에도 Android 작동을 완료로 보고하지 않습니다.

## 공식 Workshop 판정

대상 Arena `69ff0f00a4b88760d8964e39f1d7395ee44cae70`(0.7.0), Challenges
`5cee942d8b434aafd395070facb659034aac3b5e`입니다. 원본을 수정하거나 UI 자산을 복사하지
않고 Git의 고정 object를 읽었습니다. [기계 판독 보고서](evidence/phase-4/workshop-audit.json)에
파일별 SHA-256, 버전, 판단 근거를 보존했습니다. 이 보고서는 **정적 소스 검사이며 공식
Workshop 런타임 CPU 실행 성공을 뜻하지 않습니다**.

| 확인 항목 | 실제 확인 결과 | 영향 |
|---|---|---|
| `arena/constants.py` | 관측 61, 제어 14 | 기존에 측정한 현재 RL 관측 65/제어 15와 다름 |
| `workshop/app.py`의 `launch` | `not has_gpu()`이면 로컬 실행 거절 | GPU 조건만 삭제해서 학습 호환을 보장할 수 없음 |
| `has_gpu` | `nvidia-smi` 실행 파일 존재 검사 | CPU 엔진 검증 여부를 나타내지 않음 |
| Workshop 학습 폼 | 로컬 NVIDIA 또는 HF Jobs 선택 | 현재 CPU 전용 실행 흐름과 다름 |
| Challenges RL/BAM 의존성 | 별도 RL branch, BAM `62bd8ce…` | 측정한 RL/BAM lock과 동일 조합이 아님 |
| Arena/Challenges 루트 라이선스 파일 | LICENSE/COPYING 없음 | 공개 저장소라는 이유만으로 원본 UI 재배포를 허용한다고 간주하지 않음 |

실제 CLI `--help`를 실행하여 [출력](evidence/phase-4/workshop-help.txt)을 저장했습니다.
지원 인자는 challenge, `--arena`, `--port`, `--no-browser`이며 CPU 옵션은 없습니다.
공식 UI/API 전체를 실행하거나 CPU 학습을 시작한 테스트는 아닙니다. HF 로그인·Jobs·원격
학습은 사용하지 않았습니다. 평지 CPU 학습은 앞 단계에서 검증한 공식 엔진 A 그대로이며,
이번 작업은 네이티브 MuJoCo 대체 엔진 B 전환이 아닙니다.

재현 명령(공식 repo를 최초 다운로드한 폴더 지정):

```bash
python tools/microduck_cpu/workshop_audit.py \
  --sources /path/to/microduck-sources \
  --output .microduck/workshop-audit.json
```

검사 도구는 네트워크를 호출하거나 upstream 코드를 실행하지 않습니다. 모델 인터페이스를
맞추려고 기존 checkpoint에서 mouth action을 제거하거나 관측을 잘라내지 않습니다.
직접 연동의 후속 조건은 65/15 지원과 CPU 실행·재생 adapter의 실제 검증, 사용할 UI의 권한
확인입니다. 이 조건이 충족되기 전에는 Workshop 연결 완료로 표시하지 않습니다.

## Android 점검 보고서

설정 탭의 **기기 점검 JSON 저장**과 `bash tools/microduck_cpu/android-report.sh`를 추가했습니다.
인증된 loopback API `/api/device-report`에서 다운로드합니다. 외부로 업로드하지 않습니다.

보고서는 CPU 학습/평가 점검의 기록 상태, 현재 코드·기기·패키지와의 일치 여부, 패키지 버전만
허용 목록으로 추출합니다. 연결 코드, 작업 경로, run ID, 원본 로그, checkpoint, mesh를
포함하지 않습니다. 손상·누락·symlink 점검 파일은 통과로 취급하지 않습니다. 과거 통과
기록도 adapter/공식 커밋/기기 kernel·architecture/설치 패키지가 다르면 현 환경 통과로
표시하지 않습니다. kernel 정보는 비교에만 사용하고 내려받는 보고서에는 넣지 않습니다.

버전 비교를 위해 Android 점검 기록에 `runtime_versions`를 추가했습니다. 이전 형식의 점검
기록은 재점검이 필요하며 학습 데이터나 checkpoint는 삭제하지 않습니다. 학습 adapter의
`common.py`, `engine.py`, `worker.py`를 변경하지 않아 기존 checkpoint 계약은 유지됩니다.
평가 코드와 profile도 변경하지 않았습니다.

## 검증과 남은 조건

- Python 경계/API 테스트 **14개 통과**: 인증 없는 보고서 접근 거절, 연결 코드·경로 제외,
  손상/symlink/오래된 버전 기록 거절 등. 테스트 fixture는 실제 학습 결과로 사용하지 않습니다.
- 기존 내비게이션 unit 테스트 **5개 통과**.
- 실제 로컬 API와 headless Chromium에서 보고서 다운로드, 인증 후 새로고침, 메뉴·탭 동작,
  **320/390/768/1280 px** 학습/설정 화면 가로 넘침 없음, JS 오류 0개를 확인했습니다.
- 점검 도구 Python compile 및 Android 보고서 shell 구문 검사를 통과했습니다.
- 새 PPO 학습이나 보행 성능 실험은 이번 변경의 검증에 포함하지 않았습니다. 앞 단계의
  짧은 학습에서 의미 있는 보행 개선이 확인되지 않았다는 결과는 그대로입니다.
- 기존 전체 내비게이션 브라우저 suite의 baseline breadcrumb 문제는 앞 단계에서 기록한
  미해결 사항이며 이번 단계에서 해당 suite 통과를 주장하지 않습니다.

로그는 [검증 증거 폴더](evidence/phase-4)에 있습니다. 모든 브라우저/API 검증은 Linux
x86_64이며 Android 발열·배터리·백그라운드 생존·WebGL은 미측정입니다. 다음 실제 검증은
휴대폰 Debian 내부에서 `android-check.sh` → `android-check-evaluation.sh` →
`android-report.sh`를 실행한 결과가 필요합니다. 점검은 서버를 종료한 상태에서 수행하세요.
