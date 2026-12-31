# 공식 소스와 라이선스

공식 RL 코드·MJCF·설정 출처: Pollen Robotics,
https://github.com/pollen-robotics/microduck_rl,
commit `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`.
Apache License 2.0 원문은 `Microduck-RL-LICENSE.txt`에 보존했습니다.
`evidence/config/`의 공식 설정 dump는 이 소스를 실행해 얻었으며, 로컬 adapter의
설정 변경은 각 실제 작업의 `env.yaml`/`agent.yaml`에 따로 기록합니다.

해당 저장소의 지정된 STL 자산은 Pollen Robotics의 CC BY-NC-SA 4.0입니다.
https://creativecommons.org/licenses/by-nc-sa/4.0/
원문의 `LICENSE-MODELS.md`가 적용 범위를 정합니다. 모델/mesh를 이 overlay에
포함하거나 수정·재배포하지 않습니다. 최초 설치 과정에서 원저장소를 직접 clone합니다.

3D Viewer는 실행 시 공식 MuJoCo 모델에서 전체 visual mesh 좌표/indices를 추출해 로컬에만
저장합니다. 이 파생 geometry에는 CC BY-NC-SA 4.0, 저작자·원본 URL·커밋·변환 내용을
manifest에 명시하고 UI에도 표시합니다. MuJoCo 컴파일 좌표를 직렬화하고 Three.js에서
표시용 normal을 계산하며 mesh를 decimation하지 않습니다. 생성된 geometry/pose/ONNX는
overlay ZIP이나 Git에 포함하지 않습니다.

MuJoCo/mjlab/Warp/rsl_rl/BAM 등 설치 패키지의 라이선스는 각 원배포에 유지됩니다.
Arena/Workshop 코드는 이 변경에 복사하지 않았습니다.
