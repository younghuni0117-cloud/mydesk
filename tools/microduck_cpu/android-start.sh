#!/usr/bin/env bash
set -euo pipefail
task_project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$task_project"
export MYDESK_ANDROID=1
exec "$task_project/.microduck-validation/.venv/bin/python" -m microduck_service.server --show-code --homepage-origin https://younghuni0117-cloud.github.io
