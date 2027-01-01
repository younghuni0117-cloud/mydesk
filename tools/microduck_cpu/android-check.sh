#!/usr/bin/env bash
set -euo pipefail
task_project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$task_project"
if [[ "$(uname -m)" != aarch64 ]] || ! getconf GNU_LIBC_VERSION >/dev/null 2>&1; then
  echo 'ARM64 Debian(proot) 안에서 실행하세요.' >&2
  exit 1
fi
export MYDESK_ANDROID=1
task_python="$task_project/.microduck-validation/.venv/bin/python"
task_results="$task_project/.microduck/device-check/$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p "$task_results"
"$task_python" -c 'from microduck_service.common import write_json; write_json(".microduck/android-check.json", {"status":"running"})'
"$task_python" tools/microduck_cpu/probe_a.py "$task_results/official" --cache "$task_project/.microduck/cache"
"$task_python" tools/microduck_cpu/replay_a.py "$task_results/official/updated.pt" "$task_results/replay" --cache "$task_project/.microduck/cache"
"$task_python" -m microduck_service.device_check --results "$task_results"
echo '기기 CPU smoke test 완료. 장시간 보행 성능·Android 절전 내구성은 별도 평가가 필요합니다.'
