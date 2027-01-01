# 21단계: 고정 설정10배 학습량과 독립 평가 곡선

## 범위와 예산

조건을 추가하는 대신19~20단계의 기준v6/std1.0을 고정하고 각 Seed의 학습량을
2,304→23,040 control step으로10배 늘립니다. Seed1/2/3을 CPU Worker 한 개에서 순차 실행합니다.
총69,120 학습 control step/Seed별960 PPO update/Adam1920입니다.
새 설정을 보행 기본값으로 선정한 것은 아니며 홈페이지 기본은v6/std0.1을 유지합니다.

같은 source `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`,MuJoCo3.10.0 CPU WASM,
실제 모델/mesh/질량/관성/접촉/BAM,물리0.005초×4=제어0.02초,65D 관측/15D 행동,
15개 보상/가중치/폭/목표속도0.1m/s를 유지합니다. critic은 기준공유65D입니다.
PPO lr0.0001/rollout24/mini-batch12/epoch1,초기std1.0 외에 새 변경을 섞지 않습니다.
원본 Gaussian의 std 직접 학습과 브라우저 log-std 차이,critic/normalizer/DR/optimizer/value loss 등
공식 full trainer와의 차이는 여전히 남습니다. 새 규칙/보행 궤적/학습하지 않은 애니메이션은 없습니다.

훈련은 연속 rollout을 유지하고 실제 종료에서만 reset합니다. 별도 물리 인스턴스에서 평가하므로
중간 평가가 훈련의 actuator/관측/난수/센서 이력을 끊지 않습니다. 각 PPO update 후 물리
fingerprint를 검사합니다. 물리 상태와 normalizer/NN hash를 바꾸는 평가라면 실패로 처리합니다.

학습 단계wall 한도는 Seed당900초,개발 suite 전체1800초입니다. 한도 초과/오류는 마지막 완료
archive까지만 보존하고 목표 학습량 완료로 표시하지 않습니다. 중간 checkpoint를 매번
Node에 전달·재읽기·restore/hash 검사 후 다음 학습으로 넘어갑니다. 중간 결과 JSON도 즉시 저장합니다.
개발용 작업은 loopback 시험 서버에서 실행하며 홈페이지 탭의 사용자 데이터와 섞지 않습니다.

## 평가·체크포인트 계획

각 Seed에서 초기 정책과2,304/4,608/9,216/13,824/23,040step 정책을 같은 canonical reset에서
최대5초 평가합니다.2,304-step SHA는19단계 동일 Seed/std1 결과와 정확히 일치해야 합니다.
모든 checkpoint를 실제로 복원하고 같은 평균 정책 평가가 재현되는지 확인합니다.

최종 정책은 **별도20초 평가**로 canonical 상태와 초기 몸체 pitch를-0.02/+0.02rad 변화시킨
세 초기조건에서 확인합니다. quaternion은 원래 자세에 pitch 회전을 합성하며 관절 초기각/
행동 target/명령/보상/terrain은 동일합니다. 작은 초기 tilt 스트레스 시험이며 포괄적인
randomization/실물 robustness/성공률 검사가 아닙니다. eval 조건은 학습 중 초기화에 쓰지 않습니다.
policy Seed와 물리 초기조건을 별도 필드로 기록합니다.

5초 곡선과20초 스트레스 결과를 섞어 하나의 평균으로 비교하지 않습니다. 최종 평가는
시간 한도/fell_over/out_of_bounds를 구분하고 정책/normalizer를 동결한 평균 행동만 사용합니다.
학습 reward와 독립 평가의 upright-prefix 전진속도·착지/교대를 분리합니다.5초 또는20초
비낙상만으로 보행 성공을 선언하지 않습니다. 분류 기준은17단계의 읽기 전용 audit를 유지합니다.

## 저장과 처리량

실제 checkpoint15개의 가중치/Adam/normalizer/RNG/identity 및 고정config를
`.microduck-validation/phase-21/checkpoints/`에 gzip으로 보존합니다.
`mydesk-developer-long-trial-v1` 개발용 형식이며 홈페이지 가져오기/PT/ONNX 파일이 아닙니다.
물리 snapshot은 포함하지 않습니다. GitHub에는 코드·설정·실측·hash 보고서를 저장하고
원본 gzip을 업로드한 것으로 표시하지 않습니다. 서버에도 원본 archive를 노출하지 않습니다.

처리량은 실제 rollout+PPO+물리 검사+협력 yield의 wall time으로 계산합니다.
평가/압축/디스크·브라우저 bridge 전송은 제외하므로 전체 작업 시간보다 짧습니다.
숫자는 이 Linux Chromium에서의 측정이며 Fold8의 속도/발열/절전/수렴 ETA가 아닙니다.
학습 step을 viewer FPS에 맞춰 제한하지 않으며 실험 중 렌더링을 하지 않습니다.

```sh
python scripts/verify-microduck-continuous.py --suite long-trial
.microduck-validation/.venv/bin/python tools/microduck_browser/summarize_long_trial.py
```

개발자용 명령이며 휴대폰 설치 절차가 아닙니다. 원자료 `evidence/phase-21/long-trial.json`,
실시간 저장된 `milestones.json`/`final-evaluations.json`,요약 `long-summary.json`,
실제 숫자로 그린 `learning-curves.png`,로컬 archive 증거 `checkpoint-manifest.json`을 보존합니다.
23,040step은 이전보다 큰 bounded trial이며 충분한 수렴 학습량/보행 성공을 보장하는 예산은 아닙니다.

## 웹 백업 형식 연결

미리 정한 Seed1의 최종23,040-step checkpoint 한 개를 기존 웹 백업 형식으로 변환합니다.
최고 성능 모델을 사후 선택한 것이 아니며, 보행 성공 모델로 배포하는 것도 아닙니다.
단순 포맷 변환으로 NN/Adam/normalizer/RNG의SHA와 수치를 그대로 유지합니다.
초기 snapshot은 같은 Seed·코드로 재생성하고19단계 실제 초기SHA와 일치해야 합니다.
작업에는 실제960개 학습 metric만 넣으며 rollout 평균 보상은 실제15개 항목 평균의 합으로
계산합니다. 데이터가 없는 평가 trace/metric을 가상으로 채우지 않습니다.

`package_long_trial.mjs`는 실제 작업을 `microduck-browser-run-v1`과 기존 gzip+manifest로 만들고
해제/압축 크기 제한·SHA·restore를 검사합니다. 개발용 다른 critic80D 파일에는 적용하지 않습니다.
별도 UI 검사에서 새 브라우저 context에 가져와20초 평가/실제3D 재생/한 update 재개를 검증합니다.
초기값 폼이0.1이어도 재개는 저장된 학습std/학습률/optimizer를 유지해야 합니다.
물리는 canonical reset이며 원래 연속 훈련의 물리 상태에서 그대로 이어가는 것은 아닙니다.

받아온 백업의 과거 steps/s는 Linux에서 기록한 값입니다. Fold8에서 실제 update를 수행하기
전까지 이를 현재 휴대폰 처리량으로 해석하지 마세요. 홈페이지 새 학습 기본값은 변경하지 않습니다.

GitHub 원격 보관 검증은 **이 한 쌍**에 한해 기존 미공개 draft506075478의 상태를 먼저 확인하고
중복 파일을 덮어쓰지 않는 방식으로 진행합니다. 초안을 공개 발행하거나 main을 병합하지 않습니다.
다시 내려받은 gzip/manifest 전체 해시가 로컬 검증 파일과 같을 때만 원격 저장 검증으로 기록합니다.
홈페이지가 자동 동기화/토큰 업로드 기능을 갖게 된다는 뜻은 아니며 기존 수동 첨부 방식은 유지합니다.

## 실측 결과: 학습량10배만으로 보행을 얻지 못함

각23,040step/960update/Adam1920,총69,120step을 한도 안에서 완료했습니다.
각 Seed의2,304-step SHA는19단계와 모두 정확히 같습니다. 완료된15개 원본 checkpoint gzip은
총161,595,797bytes이며 전부 재읽기·restore/hash와 복원 평가 일치를 통과했습니다.

| 학습 step | Seed1 평가 시간(s) | Seed2 | Seed3 | 조건 충족 착지/교대 |
|---|---:|---:|---:|---|
| 2,304 | 1.60 낙상 | 5.00 비낙상 | 5.00 비낙상 | 모두0/0 |
| 4,608 | 3.16 낙상 | 5.00 비낙상 | 3.34 낙상 | 모두0/0 |
| 9,216 | 0.96 낙상 | 1.76 낙상 | 5.00 비낙상 | 모두0/0 |
| 13,824 | 5.00 비낙상 | 0.78 낙상 | 1.42 낙상 | 모두0/0 |
| 23,040 | 1.14 낙상 | 0.84 낙상 | 2.14 낙상 | 모두0/0 |

최종 canonical upright-prefix 전진속도는-0.05085/-0.07332/+0.02734m/s였습니다.
목표+0.1m/s에 못 미치며 제자리 유지/후진·낙상으로,반복 보행을 보여주지 못했습니다.
학습 reward의 누적 episode 평균은 상승했지만 독립 평가의 전진/교대는 개선되지 않았습니다.
![실제CPU 학습/독립평가 곡선](evidence/phase-21/learning-curves.png)

Gaussian 탐색 중 완료 episode prefix의 조건 충족 착지는311/310/350회,
교대41/29/49회였지만 최종 평균 정책의 교대는0입니다. 이 집계는episode 합이며 연속 걸음 수나
불완료 partial episode를 모두 포함하는 통계가 아닙니다. ratio clamp는 세 Seed 모두0이었습니다.

### 별도20초 최종 초기조건 스트레스

| Seed | canonical | pitch-0.02rad | pitch+0.02rad |
|---|---:|---:|---:|
| 1 | 1.14s 낙상 | 0.98s 낙상 | 20.00s timeout/비낙상 |
| 2 | 0.84s 낙상 | 0.80s 낙상 | 0.88s 낙상 |
| 3 | 2.14s 낙상 | 3.34s 낙상 | 1.60s 낙상 |

아홉 조건 모두 조건 충족 착지/교대0입니다. Seed1의+0.02rad 상태는20초를 버텼지만
upright-prefix 전진속도약0.000387m/s로 전진 보행이 아닙니다. 초기조건에 따라 정지 근처에서
버티는 결과를1/9 보행 성공이라고 표시하지 않습니다.

## 처리량과 웹 연결 실측

training-only wall은Seed별253.44/229.51/224.51초,처리량90.91/100.39/102.62control step/s였습니다.
평가/압축/전송/디스크 시간을 뺀 Linux Chromium 실측이며 Fold8 수치로 환산하지 않습니다.
수렴 시간/실용적인 휴대폰 학습 시간도 보장하지 않습니다.

미리 정한Seed1 최종 정책 SHA `c12b1906…e9e9f94`를 기존 웹 백업으로 변환했습니다.
gzip14,578,262bytes/해제36,633,563bytes로 기존32/80MiB 제한 안이며 실제manifest/hash 검사를
통과했습니다. 재생성한 초기 snapshot도19단계 초기SHA와 같습니다.

새 Chromium context의 기존 UI에서 가져온 정책을 실제20초 한도로 평가한 결과,1.14초 낙상/
Reward7.4496696639가 연구 실행과 일치했습니다. 실제58개 MuJoCo body pose frame을3D로
재생했습니다. 미리 만든 영상/보행 애니메이션이 아닙니다. 이후1update 재개가23,064step/
Adam1922로 이어졌고 폼의새lr0.001 대신 저장lr0.0001/학습된std를 유지했습니다.
물리 reset1회가 명시됐고 새 가중치SHA가 바뀌었으며 page error는 없었습니다.
이 재개 검사는 별도 UI작업이고 연구 원본23,040-step checkpoint를 덮어쓰지 않았습니다.

## 결론

이 고정 설정·예산에서 학습량만10배 늘려도 보행 목표를 달성하지 못했습니다.
원인 하나를 확정한 실험은 아니며 장시간 수렴 불가의 증명도 아닙니다. 홈페이지 기본값은
유지하고 이 연구용 checkpoint를 검증된 보행 모델로 표시하지 않습니다.
같은 설정을 무작정 더 오래 돌리기보다 공식 학습 checkpoint의 호환 warm start 경로,
전체 trainer 차이와 Fold8 실제 처리량을 먼저 확인해야 합니다. ONNX 추론 파일을 그대로
optimizer 포함 PPO 재개 파일로 취급해서는 안 됩니다.

기존 MyDesk 메뉴/기능/robotdog/Python 서비스/DB/화면 배치는 변경하지 않았습니다.
코드·실측 보고서는 작업 브랜치/초안PR에 보존하며 main/정식 홈페이지를 병합·공개하지 않습니다.

## GitHub 모델 첨부 시도 결과: 미완료

코드·실측·웹 가져오기/재개 검증을 `77f5246`으로 먼저 commit/push한 뒤 기존 미공개 초안에
검증된 웹 gzip14.6MB와manifest 한 쌍을 첨부하려 했습니다. 업로드 endpoint
`uploads.github.com`이HTTP401 `Bad credentials`를 반환해 중단됐습니다.
일반 GitHub API로 초안을 다시 읽어draft=true/Assets0개임을 확인했습니다.
따라서 **모델 원격 저장·재다운로드 검증은 완료하지 못했습니다.** 코드/보고서 push 성공과
모델 파일 업로드 성공을 구분합니다. 초안을 발행하거나 main을 변경하지 않았습니다.

실제 학습·원본15개 archive·웹 호환gzip/manifest·UI 검증은 로컬에 그대로 보존합니다.
`browser-package.json`의 경로에서 두 파일을 받을 수 있으며 기존 GitHub 웹 초안에서 수동
첨부할 수 있습니다. 업로드용 인증 경로가 확보되기 전에는 원격 저장 완료로 표시하지 않습니다.
실측 오류/첨부 확인은 `remote-backup.json`,사용 절차는 `github-browser-backup.md`에 있습니다.

최종 loopback/비루프백 접속 점검도 통과했습니다. HTML/보고서200,개발 학습·업로드 도구/
원본 checkpoint/비공개 패키지 metadata/API404를 확인했습니다(`trial-http.json`).
앞선 동일 점검은 자동 승인 검토의 사용량 한도로 실행되지 않았고,후속 정상 승인 요청에서
실제로 실행·통과했습니다. GitHub 업로드401은 별개 인증 오류이며 해결됐다고 표시하지 않습니다.
