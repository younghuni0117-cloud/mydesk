# 홈페이지 실행 · Fold8 CPU 학습 · 선택 백업

현재 사용 경로는 **설치 없는 웹 브라우저**입니다.
https://younghuni0117-cloud.github.io/mydesk/microduck-browser.html
MyDesk의 ‘강화학습 체험 → Microduck CPU RL’에서 엽니다.

학습은 접속한 기기의CPU Worker에서 실제 MuJoCo/BAM/PPO로 실행하며,기본 저장은
브라우저 IndexedDB입니다.Linux/Termux/Python 설치나 GitHub 로그인이 학습의 전제 조건이 아닙니다.
GitHub Pages는 화면·공개 모델 파일만 제공하고 학습을 서버에서 수행하지 않습니다.

새 기본 CPU 학습은 목표100만step/초기std1.0/lr0.001/5epoch/rollout256/mini-batch64×4이며,
세션당기본10분 후 저장하고 이어갑니다.공식 설정 재사용과CPU조정/남은차이는
[운영 설정](production.md)에 구분했습니다.보행 완성은 여기서 검증하지 않습니다.

사용 순서와 탭·절전/로컬 저장 한계는 [사용법](phone-trial.md)을 참고하세요.
첫 다운로드 완료 뒤에는 기기 내 캐시/저장소가 유지되는 동안 오프라인으로 실행할 수 있습니다.
기기나브라우저가 저장소를 지우면 복원용gzip 백업이 필요합니다.

GitHub는 **선택한 결과의 백업 장소**입니다.[수동 보관](github-browser-backup.md)하며
업로드에는 별도 GitHub 인증이 필요하지만 학습에는 필요하지 않습니다.기존 미공개 초안에
모델을 자동 첨부하는 CLI 검증은401로 미완료인 상태이며,이를 저장 성공으로 표시하지 않습니다.

예전 로컬 Python/인증loopback API 경로는 선택형 도구로 보존합니다.기록은
[6단계](phase-6.md),[브라우저 전환](browser.md),[개인 시험 환경](phase-9.md)에 있으며
사용자에게 Linux설치를 요구하는 현재 절차가 아닙니다.Fold8 실제 처리량/발열/절전은 미검증입니다.
