# Current presentation (dog37)

At the user’s request, Legged districts now use Mydesk’s original meadow colour, grass texture and decorative grass. This replaces the dog35 teal bands. Only appearance changes; the native heights, independent 8×8 m districts and source attribution below remain unchanged.

# Current delivery: three standalone training districts (dog35)

The 200-tile arena is removed. Only native row-1 stairs (column 9), slope (column 1) and obstacles (column 17) are shipped, 80×80 samples each, with local 8×8 m coordinates. The builder still evaluates the upstream seeded sequence at build time to preserve the exact previously used random obstacle heights, then discards all other tiles. No full-arena geometry or height data is downloaded or rendered. Teal height bands and side lighting are a requested visibility adaptation, not upstream material colours. Original heights and the BSD source/licence files below are retained.

## Original source attribution and generation history

# Public rough-terrain training arena

Layout: ETH Zurich / NVIDIA [legged_gym](https://github.com/leggedrobotics/legged_gym/tree/8fa29acc6fd1910c3d9659eef6310bdd301cde0a), BSD-3-Clause. Source `terrain.py` and `legged_robot_config.py` are retained unchanged in source/. Copyright and redistribution terms: LEG_GYM_LICENSE and the source headers.

Height generators: [Isaac Lab](https://github.com/isaac-sim/IsaacLab/tree/b50d014a5fbf1f06fee96b7760bf4659396e7b20), revision `b50d014a5fbf1f06fee96b7760bf4659396e7b20`, BSD-3-Clause. Source `hf_terrains.py` and `hf_utils.py` retained unchanged. ISAACLAB_LICENSE contains the redistribution terms. Copyright 2022–2026 Isaac Lab Project Developers.

Reproduction: `python3 scripts/build-training-arena.py` (numpy + scipy). The builder extracts and executes the upstream Python function bodies unchanged, bypassing only the Isaac Sim mesh decorator. No Isaac Gym / proprietary simulator package is redistributed. The layout follows legged_gym defaults: 10 difficulty rows × 20 type columns; 8 m square tiles; .1 m horizontal and .005 m vertical sampling; proportions .1 smooth slope, .1 rough slope, .35 descending pyramid stairs, .25 ascending pyramid stairs, .2 discrete obstacles. Difficulty is row/10; stairs .05+.18*d high, .31 m requested width (3 discrete samples), 3 m central platform; slopes .4*d; obstacles .05+.2*d high, 20 rectangles of 1–2 m. Seed 20261203 fixes randomized geometry.

This is the legged_gym layout generated using current public Isaac Lab generators, not a bit-identical export from proprietary Isaac Gym, nor a verified identification of the user's unlinked video. Exact upstream integer heights are retained in arena.mjs (lossless run-length encoding), without aesthetic smoothing or height scaling. Coordinates move the origin to the first row's descending stairs tile centre. District choices change only this coordinate origin and preserve the common terrain.

Native .1 m triangle samples are used for physical height, sensors and nearby rendering. Distant rendering uses THREE.LOD at .4/.8 m, so the overview simplifies small surface details. This browser heightfield approximates vertical risers by a single .1 m slanted triangle strip; it is not the upstream PhysX triangle-wall solver. The plane outside the 80×160 m arena is flat. The source simulator's neutral grey test-ground presentation replaces all meadow grass, meadow colour and meadow textures. Many robots in the original videos are GPU-parallel environments: this page still trains one robot, and does not display decorative copies as if they were independently learning.
