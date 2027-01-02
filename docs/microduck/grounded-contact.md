# v9 전신 지면 충돌과 낙상 확인

새 학습의 기본은 `cpu-grounded-v9`입니다. 공식 원본 MJB/Mesh/질량/관성/관절/구동기는
그대로 사용하며 MyDesk에서 충돌 필터를 바꾼 독립 환경입니다. 공식 설정과 동일하지 않습니다.
원본의 일부 몸체는 자기 충돌만 있어 낙상 때 지면을 통과했습니다. 기존 bit는 보존하면서
별도 지면 전용 bit1048576을 plane contype와 로봇 geom conaffinity에 추가합니다.
MuJoCo broadphase의 body_contype/body_conaffinity도 갱신합니다. 원래 자기 충돌은 유지합니다.
시각화 mesh도 지면과 충돌하며 MuJoCo mesh 충돌은 convex hull을 쓰므로 오목한 부품에는
보수적인 접촉이 생길 수 있습니다. 바닥 margin2mm, solref(.01,1); 유한 시간 간격의
soft contact이므로 모든 초기조건/과도상태에서 수학적인 침투0을 보장하지는 않습니다.
로봇을 화면에서만 올리거나 좌표를 자르지 않습니다.

v1~v8 재개/평가는 원래 물리를 보존합니다. v9는 별도 identity로 직접 resume 호환을
차단합니다. 기존 가중치를 옮기려면 설정에서 v9를 선택하고 ‘모델·저장 → 선택 프로필로
새 학습’을 사용합니다. 기존 작업을 남기고 actor/logstd/normalizer만 복사하며 critic,
optimizer, counter, 난수는 새로 시작합니다. 새 물리에서 성능은 다시 평가해야 합니다.

실시간 표시를 켜고 낙상 종료가 발생하면 마지막 실제 상태를 강제 전송한 후 reset 전에
최소3초 유지합니다. CPU 부하/탭 스케줄링에 따라 화면 유지가 더 길어질 수 있습니다. 물리/NN/RNG는 이 대기에서 변경하지 않습니다. 표시를 끄면 대기 없이
학습합니다. 낙상 종료 기준을 넘긴 뒤 쓰러지는 동작을 임의로 추가하지 않습니다.
평가 재생은 종료 후 마지막 프레임을 유지합니다.

검증: `python scripts/verify-microduck-continuous.py --suite grounded`는 실제 CPU WASM
환경에서 HOME/옆기울임/앞기울임 초기조건을4초씩 실행합니다. 종료 후에도 물리를 진행하는
개발용 접촉 검사이며 학습 정책 성능 검사가 아닙니다. 실제 원본 mesh vertices를 body pose로
변환해 지면 최저 높이를 측정합니다. `evidence/grounded/physics.json`에 원자료를 보존합니다.
`--suite grounded-ui`는 v9 PPO256step → 저장 →512step 재개와 실제 낙상3초 대기를 확인합니다.
Linux Chromium 검사이며 폴드8 실기기 성능/보행 수렴 검사와 다릅니다.

검사 결과: 세 초기조건의0.2초 간격 mesh 최저점은 모두 지면 위1.09mm 이상이었습니다.
v9 실제 PPO 가중치 변화0.01711849, Adam20→40,256→512step 재개를 확인했습니다.
소프트웨어 렌더링 환경의 UI 수신 phase 간격은14.187초였으며 설정 대기3초보다 길었습니다.
따라서 유지시간을 정확히3초 또는 실제 폰에서 동일하다고 보장하지 않습니다.
