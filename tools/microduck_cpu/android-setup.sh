#!/usr/bin/env bash
# Run INSIDE Termux proot-distro Debian, never in native Android Python.
set -euo pipefail
task_project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
if ! getconf GNU_LIBC_VERSION >/dev/null 2>&1; then
  echo 'Debian(glibc) 내부에서 실행하세요. 일반 Termux/Bionic에는 Linux wheel을 설치하지 않습니다.' >&2
  exit 1
fi
if [[ "$(uname -m)" != aarch64 ]]; then
  echo '이 설치 스크립트의 대상은 Android ARM64 Debian입니다.' >&2
  exit 1
fi
command -v git >/dev/null || { echo 'Debian에 git 설치가 필요합니다.' >&2; exit 1; }
if [[ ! -x "$task_project/.microduck-validation/uv-bootstrap/bin/uv" ]]; then
  python3 -m venv "$task_project/.microduck-validation/uv-bootstrap"
  "$task_project/.microduck-validation/uv-bootstrap/bin/python" -m pip install 'uv==0.13.9'
fi
export PATH="$task_project/.microduck-validation/uv-bootstrap/bin:$PATH"
export UV_CACHE_DIR="$task_project/.microduck-validation/uv-cache"
uv python install 3.12
uv run --no-project --python 3.12 python "$task_project/tools/microduck_cpu/prepare.py"
uv sync --python 3.12 --frozen --project "$task_project/.microduck-validation"
"$task_project/.microduck-validation/.venv/bin/python" -c 'import torch,mujoco; assert torch.version.cuda is None; assert not torch.cuda.is_available(); print("CPU packages:",torch.__version__,mujoco.__version__)'
echo '패키지 설치 완료. 실제 물리·PPO 점검: bash tools/microduck_cpu/android-check.sh'
