# Third-party notices

## MimicKit (Apache License 2.0)

- Source: https://github.com/xbpeng/MimicKit, commit `a2c41528c2a34b638611f6c618e4a59f0e151179` (2026-11-18), copy in `third_party/MimicKit`.
- Ported with changes: the environment (`sim/src/env.blood`, `sim/src/motion.blood`) and the ADD/PPO learner (`tools/train.py`).
- The license text is in `third_party/MimicKit/LICENSE`.

## MimicKit data: character model, motion clips, pretrained models and training logs

- Source: the SharePoint link of the MimicKit README (`MimicKit_Data.zip`, downloaded without a login).
- The root of the archive holds an Apache License 2.0 file (`downloads/extract/MimicKit_Data/LICENSE`).
- The archive does not state the origin or the rights of each motion clip. Use the clips and the policies trained on them for a private experiment only. Do not publish `dist/index.html`.
- The folder `motions/humanoid/sie` has a CC BY-NC 4.0 license. No file of that folder is used.

## MuJoCo 3.12.0 (Apache License 2.0)

- The Blood simulator reimplements its constraint model and its implicit integrator. No MuJoCo code or binary is in the page. The Python package is the reference of the tests.

## Newton 1.6.1 (Apache License 2.0)

- Used only to build the reference model and the reference rollout. Nothing of it is in the page.

## Paper

- Ziyu Zhang et al., "Physics-Based Motion Imitation with Adversarial Differential Discriminators", SIGGRAPH Asia 2025, https://arxiv.org/abs/2505.04961.
