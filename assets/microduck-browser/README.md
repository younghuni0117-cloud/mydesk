# Browser runtime and model assets

Runtime: Google DeepMind, official `@mujoco/mujoco@3.10.0`, Apache-2.0. Source:
https://github.com/google-deepmind/mujoco/tree/3.10.0/wasm .
`mujoco.mjs` is the unmodified upstream `mujoco.js` renamed for static hosting.
`mujoco.wasm.gz` is gzip of the unmodified single-thread CPU binary.
Upstream package integrity and raw SHA-256: `tools/microduck_browser/sources.json`.
Apache-2.0 text is included in this directory.

Model author: **Pollen Robotics**.
Source: https://github.com/pollen-robotics/microduck_rl
Commit: `5cb94acc14fdaeca0e0e2b20e076b18761db0aaf`.
Original MJCF and configuration are Apache-2.0. STL-derived compiled geometry in
`model.mjb.gz` and `model.bin.gz` is distributed here under
**CC BY-NC-SA 4.0**, including the adaptations in this directory.
License: https://creativecommons.org/licenses/by-nc-sa/4.0/
Legal code: https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode
Original scope: [LICENSE-MODELS.md](LICENSE-MODELS.md).

Modifications: official CPU environment compiled by MuJoCo 3.10.0 to MJB;
visual vertices/indices serialized to float32/uint32; binary files gzip-compressed.
No mesh decimation, collision geometry simplification, or mass/inertia changes.
`contract.json` contains the actual model mapping, BAM parameters, canonical reset
and explicitly reduced four-reward browser configuration, not a replay or learned
trajectory. `model.json` records attribution and the actual body/mesh mapping.
`manifest.json` records raw SHA-256 and sizes. Noncommercial use, attribution and
sharing adaptations under the same terms are required. No commercial permission is
implied by publishing these assets in the application repository.

Rebuild on a developer computer after the phase-7 pinned source/bridge verification:
`PYTHONPATH=. .microduck-validation/.venv/bin/python tools/microduck_browser/bundle.py`.
This is a development build command, not an installation step for the mobile user.
Users download the already-built assets through the website. Model data is cached
locally; the UI reports offline cache readiness separately from checkpoint storage.

`training-profiles.json` records the pinned official task's actual 20-second episode
limit and the SHA-256 of the recorded source configuration. Rebuild it with
`PYTHONPATH=. .microduck-validation/.venv/bin/python tools/microduck_browser/export_profiles.py`.
The bundle builder also invokes this exporter. The original `contract.json` is kept
unchanged for legacy snapshot identity. Continuous-v2 derives a separately versioned
contract; it does not imply all official rewards/randomization have been ported.

`reward-profile.json` records six additional upstream state-based reward terms for
opt-in `extended-v3` (10 terms total). It includes actual joint selectors, float32
source posture variances/soft limits, sensor/body mapping, weights, units and source
file hashes from Microduck RL and installed **mjlab 1.3.0**. The default remains v2.
Rebuild using the pinned CPU developer environment:
`PYTHONPATH=. .microduck-validation/.venv/bin/python tools/microduck_browser/export_reward_reference.py`.
The bundle builder invokes this exporter too. The generated numerical reference is
private; a selected regression fixture is under `tests/fixtures/` and is excluded
from the hosted preview. See `docs/microduck/phase-13.md` and the third-party NOTICE.

`contact-profile.json` records actual built-in foot contact/force/self-contact sensor
mapping, foot site IDs and three source rewards for opt-in `contact-v4` (13 total).
V4 also applies the official post-control forward timing, uses the source float32
contact clock, and has a distinct snapshot identity. V1–v3 remain unchanged.
Developer exporter: `tools/microduck_browser/export_contact_reference.py --metadata-only`;
the bundle invokes it. Full fixture regeneration first needs `diagnose_contacts.py`.
See phase-14.md for measured failures and incomplete terrain-height rewards.

`height-profile.json` records the actual 3-rays-per-foot flat terrain sensor and
clearance/swing terms for opt-in `height-v5` (15 active terms). Source hashes,
sense/reward timing and the explicit adapter peak reset are included in identity.
Only the pinned upward horizontal plane is supported. The native CPU exporter is
`tools/microduck_browser/export_height_reference.py` (`--metadata-only` for bundle).
See phase-15.md; this does not imply walking convergence or full engine compatibility.

`base-profile.json` records the four actual source reward formulas and root-link/body
mapping for new default `audit-v6`. It preserves native derived-field reward timing
and versions the corrected clipped-log-ratio derivative. V1–v5 retain old behavior.
The default new learning rate is an empirical 0.0001, not an official convergence
claim. Source exporter: `export_base_reference.py --metadata-only` (bundle invokes it).
CPU Torch math and actual crossed learning experiments are documented in phase-16.md.
