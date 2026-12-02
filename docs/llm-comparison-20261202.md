# LLM comparison publication · 2026-12-02

- Post: `llm-model-comparison-20261202`
- Title: 주요 LLM 모델별 성능 및 활용 분야 비교
- Existing location: 학습정보 > AI (`menu_id=ai`, `category=ai`, `topic=LLM 기술 정보`). No menu/schema/auth changes.
- Public route: https://younghuni0117-cloud.github.io/mydesk/blog.html?post=llm-model-comparison-20261202
- Coverage: 54 model variants, 61 official/independent reference URLs, 17 editable HTML tables. Benchmarks remain separated by dataset version, mode and known evaluation conditions. Ratings and recommended memory budgets are editorial, not measured results.

## Files

- `scripts/build-llm-comparison.mjs`: reproducible dated article/data generator. Publication is separate; no credentials.
- `docs/data/llm-comparison-20261202.json`: public factual/editorial snapshot and prepared article. Model variants keep separate rows and unknown fields.
- `scripts/check-llm-comparison.py`: model/score/reference integrity, numeric scope safeguards, safe markup, balanced tables and local anchors.
- `blog.css`: comparison-only scoped styles, overflow regions, sticky table headers, readable rating colors and scoped dark preference.
- `blog.html`: stylesheet cache version only.

## Validation

- `node --check scripts/build-llm-comparison.mjs`: pass.
- `node scripts/build-llm-comparison.mjs --check`: deterministic snapshot match.
- `python3 scripts/check-llm-comparison.py`: pass; 54 variants, 61 sources, 17 tables / 327 rows; 150,855 UTF-8 body bytes.
- `node --test tests/navigation.test.mjs tests/mindmap-layout.test.mjs tests/sticky.test.mjs`: all three test files pass.
- `git diff --check`: pass.
- Supabase insert and separate SELECT returned the expected id/title/menu and body MD5 `0bf2dfa1090ee717caca162fb0798400`. Duplicate title count: 1. Anonymous public REST returned HTTP 200 with the exact prepared body; public article route returned HTTP 200. Created at 2026-12-02 08:29:10 UTC.

## Limits

Actual browser/device visual QA is unavailable in this environment (no configured browser/computer-use runtime). Static HTML/CSS validation and public HTTP/API access do not prove a rendered PC/mobile layout. Responsive overflow and narrow-screen/dark styles are implemented; Fold/Edge visual review remains needed. No models were downloaded or run for performance measurements. Unknown release dates, training token counts, exact API benchmark conditions and measured minimum execution RAM stay explicitly unknown. Hardware guidance assumes short context and one request, not maximum advertised context. The existing user edit to `robotdog-arm.mjs` is outside this task and remains untouched.
