# Retarget preparation

How the exported skeleton is built, so that its motion can go to a humanoid character with a standard skeleton. The retarget itself is a later task.

## Files of a take

- `<name>.bvh`: the skeleton and the motion. Units are metres. Rotations are in degrees.
- `<name>.json` (from the page: `tomada-contatos.json`): frame rate, foot contacts, balls and the world position of each joint. Its coordinates are those of Blender (Z up).

## Axes

| | In Blender after the import | In the BVH file |
|---|---|---|
| Up | +Z | +Y |
| Forward of the character in the rest pose | +X | +X |
| Left of the character | +Y | -Z |

The import options of `tools/blender_import.py` give these axes: forward `-Z`, up `Y`, scale 1.

## Rest pose

The rest pose is a T-pose: legs straight, arms horizontal to the sides, palms without a roll, facing +X. All joint frames have the axes of the world in this pose: no bone has a roll or a local axis of its own. The channel order of each joint is Z, X, Y (`R = Rz Rx Ry` in the axes of the file).

## Bones

The names are the closest to the usual humanoid names. "Offset" is the position of the joint from its parent, in the Blender axes, in the rest pose.

| Bone | Parent | Offset x, y, z (m) | Length of the offset (m) | Usual humanoid bone |
|---|---|---|---|---|
| Hips | root | 0, 0, 0 | 0 | Hips |
| Chest | Hips | 0, 0, 0.2362 | 0.2362 | Spine (share the rotation over Spine, Chest, UpperChest) |
| Head | Chest | 0, 0, 0.2239 | 0.2239 | Neck (share the rotation with Head) |
| RightUpperArm | Chest | -0.0240, -0.1831, 0.2435 | 0.3056 | RightUpperArm (the shoulder bone stays at rest) |
| RightLowerArm | RightUpperArm | 0, -0.2748, 0 | 0.2748 | RightLowerArm |
| RightHand | RightLowerArm | 0, -0.2589, 0 | 0.2589 | RightHand |
| LeftUpperArm | Chest | -0.0240, 0.1831, 0.2435 | 0.3056 | LeftUpperArm |
| LeftLowerArm | LeftUpperArm | 0, 0.2748, 0 | 0.2748 | LeftLowerArm |
| LeftHand | LeftLowerArm | 0, 0.2589, 0 | 0.2589 | LeftHand |
| RightUpperLeg | Hips | 0, -0.0849, 0 | 0.0849 | RightUpperLeg |
| RightLowerLeg | RightUpperLeg | 0, 0, -0.4215 | 0.4215 | RightLowerLeg |
| RightFoot | RightLowerLeg | 0, 0, -0.4099 | 0.4099 | RightFoot |
| LeftUpperLeg | Hips | 0, 0.0849, 0 | 0.0849 | LeftUpperLeg |
| LeftLowerLeg | LeftUpperLeg | 0, 0, -0.4215 | 0.4215 | LeftLowerLeg |
| LeftFoot | LeftLowerLeg | 0, 0, -0.4099 | 0.4099 | LeftFoot |

End sites: top of the head 0.29 above `Head`; tip of each hand 0.09 along the arm; toe of each foot 0.133 forward and 0.045 below the ankle.

Sizes: hip joint height 0.82 m in the standing pose (the root is at 0.88 m), leg 0.83 m, upper arm plus lower arm 0.53 m, mass of the simulated body 50 kg.

## What a retarget must handle

- The hands are rigid: the simulator has no wrist joint and no fingers. `RightHand` and `LeftHand` never rotate relative to the lower arm.
- There is one spine joint and one neck joint. Spread their rotations over the bones of the target.
- There are no shoulder (clavicle) bones and no toes.
- Elbows and knees turn about one axis only.
- Scale the root path by the ratio of the leg lengths, then use the foot contacts of the sidecar to lock the feet of the target.
