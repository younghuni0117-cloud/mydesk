#!/usr/bin/env bash
set -euo pipefail
task_project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$task_project"
if [[ "$(uname -m)" != aarch64 ]] || ! getconf GNU_LIBC_VERSION >/dev/null 2>&1; then
  echo 'ARM64 Debian(proot) 안에서 실행하세요.' >&2
  exit 1
fi
export MYDESK_ANDROID=1
exec "$task_project/.microduck-validation/.venv/bin/python" -m microduck_service.device_evaluation_check
