# How to put the hair on another head

> Follow these steps to move the hair system from the mannequin to a GLB head of an external generator. No tool does the conversion yet: steps 2 to 5 need new code, and each step says where.

## Contract of the character

All values are in meters, in head space: +y up, +z front, origin at the center of the skull. The pivot of the head is `PIVOT` in `src/demo/frame.blood`.

| Data | Format | Producer for the mannequin | Consumer |
|---|---|---|---|
| Skin distance fields | `src/hair/field.blood`: field count, then origin (3), cell, size (3), frame, values | `build_fields` in `src/demo/head.blood` | `hair.step`, `rest_room`, `setSkin`, `render_strand` |
| Scalp map | 256 x 160 texels, 8 floats: root (3), length factor, normal (3), seed | `build_maps` in `src/demo/build.blood` | renderer, `render_strand` |
| Guide grooms | one state buffer for each style, `set_particle`, 20 points, root first | `build_grooms`, `grow` in `src/demo/styles.blood` | `hair.step` |
| Interpolation maps | for each style and texel: guide ids (3), lock, weights (3), spare | `hair.nearest`, `hair.weigh` | renderer, `render_strand` |

## 1. Prepare the mesh in Blender

1. Import the GLB.
2. Join the head, neck and shoulders into one mesh. Remove the eyes, teeth and inner surfaces.
3. Close each hole. The distance sign is wrong near an open edge.
4. Apply all transforms. Make the head face -y in Blender, which is +z here.
5. Scale the head until the distance from chin to crown is about 0.23 m.
6. Move the object until the center of the skull is at the origin.
7. Paint a vertex group with the name `scalp`. Give it weight 1 inside the hair area and 0 outside. Paint a soft band of 5 to 10 mm at the hairline.

## 2. Make the distance fields

1. Sample two grids from the mesh. Use `mathutils.bvhtree.BVHTree.find_nearest` for the distance, and a ray parity test for the sign. A point inside is negative.
2. Head field (frame 0): the box of the skull, face and upper neck, with 2 cm of margin and a cell of 3 mm.
3. Body field (frame 1): the neck and shoulders, with a cell of 4 mm.
4. The two fields must overlap on the neck by 2 to 3 cm.
5. Write one little endian f32 buffer in the format of `field.blood`, x fastest. Convert each Blender point (x, y, z) to (x, z, -y).
6. Load the buffer in place of the call to `build_fields`: in `web/worker.js` for the page, and in `src/film/film.blood` for the export.

## 3. Make the scalp map

The map is a square in (u, v): u goes around the head, v goes from the hairline (0) to the crown (1). Equal areas of the square must cover equal areas of the scalp, or the density is not even.

1. Choose the skull center. In `src/demo/styles.blood` it is `SCALP_CENTER`.
2. For each azimuth, find the lowest elevation where a ray from the center hits a `scalp` vertex with a weight of 0.5 or more. This replaces the table in `hairline`.
3. `scalp_point` then casts the rays against the head field in place of `head_distance`.

## 4. Fit the grooms

1. `grow` pushes each point out with `push_skin`, which calls `bust_distance`. Point `push_skin` at the new fields.
2. Examine the constants of `grow` and `clear_face`. They are for a face of the size of the mannequin: face width, shoulder height (y below -0.085), parting position.
3. Set the parting of each style in `parting`.

## 5. Fit the colliders and the drawing

1. The skin fields are the colliders of the character. No ellipsoid fit is necessary.
2. Use `src/hair/colliders.blood` only for other objects, such as a hand: 9 floats each.
3. In `web/shaders/shadow.glsl` and `light_projection`, adjust the light box if the character is much larger or smaller.
4. Replace the mannequin mesh and `web/shaders/bust.*` with the GLB mesh and its material. The shader paints the face of the mannequin from rest positions, so do not use it on another head.

## 6. Check

1. Run `blood test src/demo/hair_tests.blood`. The tests of penetration use `head_part` and `body_part`: point them at the new fields.
2. In the page console, run `hairDebug.inside()`. The render points inside must be below 0.1%, and the guide points must be 0.
3. Examine the hairline, the ears and the back of the neck from four sides, at rest and with full wind.
