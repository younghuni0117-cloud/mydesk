# Current visual adaptation (dog36)

The MuJoCo diagnostic PNG's RGB colours are no longer displayed on the floor. A user-requested muted earth/stone palette based on original height/slope replaces the unnatural colours. Barkour uses the same natural palette. Geometry, native dimensions and physical heights remain as documented below. Render sampling is finer to capture the small MuJoCo features. The extra background ground plane is removed; this presentation is an adaptation, not a claim of pixel-identical MuJoCo rendering.

# Public heightmaps for Mydesk Robotdog

Source: Google DeepMind, [MuJoCo](https://github.com/google-deepmind/mujoco/tree/c2975e2f37b98f902c24e281518788cc1dd812fe), revision `c2975e2f37b98f902c24e281518788cc1dd812fe`.

- `barkour.png`: [`mjx/mujoco/mjx/test_data/barkour_v0/assets/hfield_240_280.png`](https://github.com/google-deepmind/mujoco/blob/c2975e2f37b98f902c24e281518788cc1dd812fe/mjx/mujoco/mjx/test_data/barkour_v0/assets/hfield_240_280.png), original 280 × 240 RGB.
- `mujoco.png`: [`test/user/testdata/hfield.png`](https://github.com/google-deepmind/mujoco/blob/c2975e2f37b98f902c24e281518788cc1dd812fe/test/user/testdata/hfield.png), original 32 × 32 RGBA.

Copyright Google DeepMind / MuJoCo contributors. Distributed under the upstream [Apache License 2.0](LICENSE). Original PNGs are retained unchanged. No Bullet/DeepLoco assets are redistributed.

Current dog34 presentation: original PNGs retain native 280×240 and 32×32 samples. Barkour restores upstream hfield dimensions (40.2×40 m, 0.05 m height range) and neutral default material from barkour_v0_mjx.xml; no grass, meadow texture or green colour is applied. The easy variant uses the same original map at 0.02 m height and is explicitly an adapted option. The MuJoCo fixture restores its 1×1 m, 0.05 m height range and its source PNG colours. A colour-sampled vertex approximation represents the original texture. Existing mirrored repetition/smooth interpolation and the browser triangulated render/contact approximation remain; these are not pixel-identical MuJoCo engine renders.

The earlier dog32/33 version downsampled Barkour to 71×61 and rescaled height/width; those changes have been superseded. Original source position offsets are translated to put the robot at the terrain origin. Numeric data is regenerated with scripts/build-robotdog-heightmaps.py (Pillow). All data is local; there are no external terrain requests at runtime.

Barkour reference: Caluwaerts et al., *Barkour: Benchmarking Animal-level Agility with Quadruped Robots*, 2023, https://arxiv.org/abs/2305.14654.

Bundled numeric data loads synchronously as a local ES module in the main thread and training Worker. Runtime requires no remote heightmap request, PNG decoder or new dependency.
