#!/usr/bin/env bash
# One entry point AFTER installation; the Python suite holds the service lock throughout.
set -euo pipefail
task_project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$task_project"
if [[ "$(uname -m)" != aarch64 ]] || ! getconf GNU_LIBC_VERSION >/dev/null 2>&1; then
  echo 'Android ARM64의 Debian(proot) 안에서 실행해야 합니다.' >&2
  echo 'Termux에서: proot-distro login debian' >&2
  echo '설치 순서: docs/microduck/android.md' >&2
  exit 1
fi
task_python="$task_project/.microduck-validation/.venv/bin/python"
if [[ ! -x "$task_python" ]]; then
  echo '이 프로젝트에 CPU 패키지가 아직 설치되지 않았습니다.' >&2
  echo '먼저 실행: bash tools/microduck_cpu/android-setup.sh' >&2
  exit 1
fi
export MYDESK_ANDROID=1
exec "$task_python" -m microduck_service.device_suite "$@"
