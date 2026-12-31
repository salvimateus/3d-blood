# Training

## Where the work runs

- Physics, observations, reward signals, reference sampling, termination and reset run in Blood on the CPU (`sim/`, built as `build/libadd.so`), with 12 threads at low priority.
- PyTorch on the GPU holds only the learning (`tools/train.py`): policy, value network, ADD discriminator and PPO.
- The same Blood source builds the WebAssembly of the game. After 90 control steps the two builds give the same bits.

## Measured speed

| What | Speed |
|---|---|
| Blood environment alone, 4096 bodies, 12 threads | 88,300 control steps per second |
| Blood environment alone, 1 thread | 12,500 control steps per second |
| Full training (environment and learning), 4096 bodies | about 60,000 samples per second |

The target was 20,000 control steps per second, so Newton is not used for training.

## Estimate for the first skill (walk, ADD)

The log of the authors for ADD spinkick (`data/logs/add_humanoid_spinkick_log.txt`) has 210 million samples in 2.0 h. Their test episodes are full from about 130 million samples.

At 60,000 samples per second, 200 million samples take about 55 minutes. The run has a limit of 3 hours.

## Plan for the playable character

One ADD policy that follows a reference, for all skills. The game chooses the reference clip, bends it toward the stick and changes clips.

Reasons:

- The observation of ADD already holds the future poses of the reference, so the policy is a tracker. A clip change is only a change of its input.
- One policy per skill needs a safe hand-over between policies that never saw the states of each other.
- A command input (speed and heading) needs a reward for the task in addition to the imitation, and it cannot select a stunt.

Clips: idle (the rest pose of MimicKit), walk, run, jump, spinkick, cartwheel, get up face up, get up face down.

The environment adds in this run what the player causes: curved reference paths, clip changes, starts from a fallen body and random shoves. The first walk run has none of these.

Estimate given before the start: 600 to 900 million samples, 3 to 4.5 hours. The total with the first skill is below the limit of 12 hours.

## Commands

All from `/home/salvi/www/salvi/labs/3d-blood/paper-add`. A run survives the terminal. It saves `output/<name>/model.pt` every 50 iterations and when it stops.

Look at the progress:

```
tail -f output/multi/train.log
```

Plot the curves of a run:

```
.venv/bin/python tools/plot.py output/multi/log.jsonl media/multi-curves.png
```

Stop (saves first):

```
./stop.sh multi
```

Resume (the same line as the start; it continues from the checkpoint):

```
./train.sh multi --clips idle:1.5:a,walk:3:at,run:2.5:at,jump:1,spinkick:0.8,cartwheel:0.8:c,getup_faceup:1:cg,getup_facedown:1:cg --augment 1 --push 0.005 --samples 1000e6 --hours 4.5
```

Test a checkpoint (10 s episodes, by clip):

```
.venv/bin/python tools/evaluate.py output/multi/model.pt idle:1.5:a,walk:3:at,run:2.5:at,jump:1,spinkick:0.8,cartwheel:0.8:c,getup_faceup:1:cg,getup_facedown:1:cg --augment 1
```

Put a checkpoint in the page:

```
.venv/bin/python tools/export_policy.py --model output/multi/model.pt --clips idle:1.5:a,walk:3:at,run:2.5:at,jump:1,spinkick:0.8,cartwheel:0.8:c,getup_faceup:1:cg,getup_facedown:1:cg --roles idle=idle,walk=walk,run=run,jump=jump,stunt_x=spinkick,stunt_y=cartwheel
./build.sh
```

## First skill: walk (ADD)

`./train.sh walk --clips humanoid_walk --samples 200e6 --hours 3`, stopped at 108.8 million samples after 38 minutes of training time.

| Million samples | Training time | Test episode (limit 10 s) | Body position error |
|---|---|---|---|
| 13 | 4 min | 1.3 s | 0.181 m |
| 39 | 13 min | 2.5 s | 0.108 m |
| 66 | 21 min | 10 s, all 256 test bodies | 0.083 m |
| 105 | 33 min | 10 s | 0.051 m |

The curves are in `media/walk-curves.png`, with those of the authors for spinkick. The estimate was about 55 minutes for 200 million samples.

## Comparison of the simulators

| Comparison, one control step | Median difference of a joint |
|---|---|
| Blood vs MuJoCo 3.12 C, same model, with contacts and limits | 0.0000017 rad |
| Newton 1.6.1 rollout vs MuJoCo 3.12 C, from the same states | 0.013 rad |

The pretrained ADD and DeepMimic spinkick policies of the authors (trained in Isaac Gym) fall in Newton after 31 and 35 control steps of 300. They cannot serve as a reference for motion.

## Movement first: a character that obeys

The 8-clip run (`output/multi`, stopped at 21 million samples) did not train commands as a player gives them. It was replaced.

- The command enters the policy through the reference: the observation holds its next three poses. The ADD reward scores the tracking of them.
- The reference is made from the command by one Blood function (`steer` in `sim/src/steer.blood`). The training and the game call the same function.
- In training, the commands are random: stand (30%), turn in place (10%), walk (35%) and run (25%), with small and sharp turns, and a new one every 1 to 4 s.
- A task reward scores the speed and the heading that the command asks.

### First run (`output/move`, stopped at 82 million samples)

It could not stand and did not learn to run. A test with one command type at a time (`tools/command_test.py`) showed the causes:

- Stand was 13% of the samples. A stop from a run asked for an instant brake from 3.56 m/s to a static pose. The rest pose has no passive stability: with the exploration noise, motors that only hold it let the body fall.
- The leash kept the reference within 0.35 m of the body, and the speed reward was almost zero far from the target. Little pushed the body to run.
- The metric also misled: a body that fell took no more commands, so the average speed error rose as more run commands were survived. The test now restarts fallen bodies and counts a fall as a failed command.

### Second run (`output/move2`)

Changes: a stop from a run and a run from a stand pass through 0.6 s of walk; more stand samples; a speed reward with a wide part; task weight 0.6; leash 0.6 m; lower turn rates. It starts from the weights of the first run.

```
./train.sh move2 --clips idle:3:a,walk:3:at,run:2:at --augment 2 --task 0.6 --push 0.003 --start output/move/model.pt --samples 600e6 --hours 4
./stop.sh move2
tail -f output/move2/train.log
.venv/bin/python tools/acceptance.py output/move2/model.pt idle:3:a,walk:3:at,run:2:at
ADD_LIB=output/move2/libadd.so .venv/bin/python tools/command_test.py output/move2/model.pt
```

The acceptance test runs at each checkpoint (every 50 iterations) with 256 bodies for 60 s:

| Number | Limit |
|---|---|
| Heading error 1 s after a new command (mean) | below 15 degrees |
| Speed error 1.5 s after a new walk or run command (mean) | below 0.3 m/s |
| Slower than 0.3 m/s 1.5 s after a stop, with a fall as a failure | 95 percent of the stops |
| No fall in 60 s | 95 percent of the bodies |

The run does about 65,000 samples per second with no render on the CPU. While it runs, `tools/publish_wip.py --watch output/move2/pid` writes the latest checkpoint to `dist/wip.html` every 30 minutes. `dist/index.html` changes only for a policy that passes the numbers.

### Third run (`output/move3`, the present one)

`move2` (stopped at 122 million samples) stopped falling but did not learn the speed: its walk speed fell by 0.15 m/s for each 100 million samples. Causes, measured on its checkpoint:

- A body that stood still under a walk command earned 0.60 of 1.00 of the command reward. The speed paid less than the risk of a fall.
- Under a run command, the discriminator reward (0.05) and the speed part (0.08) were near zero and flat.
- The leash was tight in 93% of the walk steps and in all run steps, and the discriminator lost only 0.15 of 1.5 for that lag.
- The facing was good when settled (2 degrees). The heading error is the delay after a turn command.

Changes: the speed reward is relative to the asked speed, with a linear part; standing under a walk command now earns about nothing; the velocity is averaged; the heading term has a slope at large errors; task weight 1.5. The leash is unchanged, because the reward no longer depends on the position.

```
./train.sh move3 --clips idle:3:a,walk:3:at,run:2:at --augment 2 --task 1.5 --push 0.003 --start output/move2/model.pt --samples 600e6 --hours 4
./stop.sh move3
tail -f output/move3/train.log
```

The page loop now watches it: `tools/publish_wip.py --watch output/move3/pid`.

### Fourth run (`output/move4`, published)

The run clip is out of this policy. Command:

```
./train.sh move4 --clips idle:2:a,walk:3:at --augment 2 --task 1.5 --push 0.003 --start output/move3/published.pt --samples 400e6 --hours 2
```

Two rules changed after the training started, and the pass below uses the new ones:

- The arena edge is a wall at 12 m: a command that leads out makes the character stand. Before, he turned back by himself at 9 m, and 65% of the falls occurred there.
- The acceptance test does not measure command obedience within 1 m of the wall. It still counts the falls there.

Result at 39 million samples of `move4` (new rules): 20 s without a fall 91.3%, settled heading error 5.4 degrees, walk 95.8%, stop 99.2%, turn in place 92.1%. The training log uses the old rules and shows 83% for the same checkpoint.

### Run (`output/run`, `output/runcmd`, not published)

- `run` (run clip only, 100 million samples): 4 m/s under commands, but it falls on each turn or change of gait.
- `runcmd` (from `run`, with commands, 80 million samples): 2.5 m/s. With `tools/switch_test.py` and `HOLD=0` (the walk policy takes over when the reference leaves the run), 6 of 51 bodies fall on the stop after a run and 4 of 51 on the change back to a walk.
- `runcmd2` (from `runcmd`, 1 hour, 235 million samples, not published). The walk brake after a run now lasts until the body is slower than 1.8 m/s (`BRAKE_SPEED`), and `--augment 10` gives the command mix of the run policy.

```
./train.sh runcmd2 --clips idle:1:a,walk:2:at,run:3:at --augment 10 --task 1.5 --push 0.003 --start output/runcmd/model.pt --samples 400e6 --hours 1
ADD_LIB=output/runcmd2/libadd.so .venv/bin/python tools/run_test.py output/move4/published.pt output/runcmd2/model.pt
```

| Limit (rules in `tools/run_test.py`) | `runcmd` | `runcmd2` | Needed |
|---|---|---|---|
| Run straight | 2.52 m/s | 2.09 m/s | 2.5 m/s |
| Stop after a run, no fall | 84.8% | 100% | 95% |
| Back to a walk, no fall | 97.4% | 100% | 95% |
| 20 s of random walk and run, no fall | 10.7% | 58.8% | 90% |
| Turn while running, no fall | 78.2% | 100% | 90% |

In the random test, 92% of the first falls come within 1.5 s of a new command and 76% within 1.5 s of a turn of more than 90 degrees. The run speed fell during the training while the falls fell.

Then, with no training, the reference got a wider arc while it runs or changes gait (`TURN_ACCEL`, `SHIFT_TURN_RATE`, `SHIFT_SECONDS` in `sim/src/tune.blood`). With the values in the source: random test 82.6% (four other seeds: 83.9% on average), and a turn while running takes 1.53 s for 90 degrees and 2.10 s for 180 degrees (medians; before: 1.43 s and 1.87 s, `tools/turn_time.py`). Slower turns gave 85.5% at most, with 2.6 s for 180 degrees. The limit of 90% was not reached, so the page has no run.

### Last run training (`output/runcmd3`, in `dist/wip.html` only)

```
./train.sh runcmd3 --clips idle:1:a,walk:2:at,run:3:at --augment 10 --task 2.5 --push 0.003 --start output/runcmd2/model.pt --samples 600e6 --hours 1
ADD_LIB=output/runcmd3/libadd.so .venv/bin/python tools/select_run.py output/move4/published.pt <checkpoints>
.venv/bin/python tools/export_policy.py --model output/move4/published.pt --run-model output/runcmd3/model_000750.pt --clips idle:3:a,walk:3:at,run:2:at --roles idle=idle,walk=walk,run=run --gait corre --notice "Corrida em teste: ele ainda cai às vezes."
./build.sh dist/wip.html
```

The selection took `model_000750.pt` (98 million samples). Frozen test: run straight 2.66 m/s, the three scripted cases 100% with no fall, random test 82.8% (four other seeds: 83.9% on average). The random test is below 90%. The user accepted this result, so `dist/index.html` now has this run (the page without it is `dist/index-move4.html`). A turn while running takes 1.53 s for 90 degrees and 2.40 s for 180 degrees (medians).

In the game only, not in the training or in `tools/run_test.py`: within `RUN_BRAKING` (2.5 m) of the arena edge the run control gives a walk. Without it, a run passed the limit of the hall and the game started again in the middle.

## 2D robot: rough-ground run (`2d/creature-engine/output/move_down`, not used)

The page keeps `2d/creature-engine/output/move/model.pt`. The run started from it, with half of the episodes on ground that goes down (`DOWNHILL=0.5`), for 1 hour (410 million samples). Frozen test (`tools/test2d.py`), present policy, then new policy. Rough ground is NOT passed by either one.

| Measure | Present | New | Limit |
|---|---|---|---|
| Flat, no fall in 20 s | 97.5% | 97.9% | 95% |
| Flat commands: stand, walk, run | 99.3, 98.8, 99.0% | 99.3, 96.3, 100% | 85% |
| Rough, no fall in 20 s | 72.5% | 79.5% | 90% |
| Sole within 8 degrees | 89.6% | 96.1% | 90% |
| Sole deeper than 1 cm | 0.75% | 0.90% | below 0.1% |
| Crouch from a stand, from a walk | 100, 24% | 87.5, 13.5% | 90% |
| Kick from a stand, from a walk | 100, 100% | 100, 99% | 90% |
| Punch from a stand, from a walk | 100, 100% | 100, 100% | 90% |
| Walks in the game to the box with no fall | 86/100 | 83/100 | |

The new policy stays in `output/move_down/model.pt`. The game walks and the crouch decided against it.

## 2D robot: jump (`2d/creature-engine/output/skill_jump`, not used)

15 minutes, 106 million samples, from the movement policy. NOT passed: the body does not leave the ground. Frozen test: from a stand 0%, from a walk 1.5% (limit 90%). The lower foot rises 0.03 m (median) and the pelvis stays at 0.88 m. It moves forward, so it steps over small gaps: gap of 0.1 to 0.5 m from a stand 70%. In the game (`tools/jump_course.py`, 50 tries each): 0.4 m box 0 from a walk and 0 from a run; 0.45 m gap 31 from a walk and 6 from a run. The page has no jump.

The first try did not start: the 2x exploration noise of the 3D jump indexed actions that a planar body does not have. The noise now applies only to the 3D body.

## Where the work stopped

The user stopped the work here. No training runs.

- Passed, 3D: walk and turn, punch (100%), kick (99.5%).
- Passed, 2D robot: movement on flat ground (no fall 97.5%), punch (100%), kick (100%), hard contact with the bags (overlap 0.00 cm in `tools/bag_test.py`).
- NOT passed, 3D: run (random test 82.8%, limit 90%, accepted by the user), crouch, jump, get-up (73.8% at the first try).
- NOT passed, 2D robot: rough ground, crouch (stand 100%, walk 24%), jump (no flight).
- Not done: 2D get-up (stopped before the planned 30 minutes at 59 million samples, no frozen test; checkpoint in `2d/creature-engine/output/skill_getup/model.pt`; test in `tools/getup2d.py`), jump diagnosis, the animal, the second tries of the 3D crouch and jump, the extra 3D get-up, the portability document.

The 2D build to publish is `2d/boneco/dist/next.html`: no jump; the course ends with a ramp of 0.3 m up, a flat and a long ramp down, with no box and no gap. `tools/course_test.py`, to the end and back: 97/100 with no fall. A stair of two steps of 0.1 m gave 85/100 and was left out.
