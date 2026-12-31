<p align="center">
  <img src="docs/logo.svg" width="96" height="96" alt="3d-blood logo: a faceted red drop">
</p>

<h1 align="center">3d-blood</h1>

<p align="center"><strong>Games, simulations and a short film in the Blood programming language.</strong></p>

<p align="center"><strong><a href="https://salvi-blood.vercel.app/">Play online</a></strong>: salvi-blood.vercel.app</p>

![The short film: a warrior with a red cape and long hair in the wind, on a cliff above a mountain range](docs/media/hero-warrior-film.webp)

This repository holds 3D and 2D experiments in the [Blood programming language](https://blood-lang.org). Blood compiles to WebAssembly, WebGL2 draws the scene, and each web page is one HTML file. The warrior film and the cloth video are offline renders.

## Contents

- [Gallery](#gallery)
- [In motion](#in-motion)
- [Status](#status)
- [How to play](#how-to-play)
- [How to build](#how-to-build)
- [Research papers](#research-papers)
- [What is not in the repository](#what-is-not-in-the-repository)
- [Third-party notices](#third-party-notices)
- [Rights](#rights)

## Gallery

### 3D games and simulations

| | |
|---|---|
| [![A toy crane truck next to a fallen tower of colored blocks](docs/media/crane-truck.webp)](https://salvi-blood.vercel.app/3d/guindaste/) | [![A fortress of blocks that collapses after shots from a slingshot](docs/media/slingshot.webp)](https://salvi-blood.vercel.app/3d/estilingue/) |
| **[Crane truck](paper-avbd/)**: demolish towers, a bridge and a house with a wrecking ball. | **[Slingshot](slingshot/)**: throw little characters and bring a fortress down. |
| [![A German shepherd that runs between platforms in a park, with bones to collect](docs/media/german-shepherd.webp)](https://salvi-blood.vercel.app/3d/pastor-alemao/) | [![The popcorn seller hero in a colorful fair with striped tents](docs/media/ze-pipoca.webp)](https://salvi-blood.vercel.app/3d/ze-pipoca/) |
| **[German shepherd](german-shepherd/)**: run, jump and collect bones in a 3D platform game. | **[Zé Pipoca](hero-popcorn/)**: a popcorn seller turns hero in a platform game at a fair. |
| [![A toy bulldozer that pushes sand on a beach, between two green flags](docs/media/sand.webp)](https://salvi-blood.vercel.app/3d/areia/) | [![A toy tugboat and rubber ducks in a glass tank with water](docs/media/aquarium.webp)](https://salvi-blood.vercel.app/3d/aquario/) |
| **[Sand](paper-merge-split/)**: drive a toy bulldozer on a beach made of particles. | **[Aquarium](paper-fluid/)**: a toy tugboat in a glass tank with simulated 3D water. |
| [![A green slime on a wooden floor, with coins and dice](docs/media/slime.webp)](https://salvi-blood.vercel.app/3d/slime/) | [![Purple jelly and a caramel pudding on a checked tablecloth](docs/media/jelly.webp)](https://salvi-blood.vercel.app/3d/gelatina/) |
| **[Slime](slime/)**: swallow things, grow and find your way through a room. | **[Jelly](jelly/)**: grab, stretch and throw elastic jellies. |
| [![A bust with long wavy auburn hair](docs/media/hair.webp)](https://salvi-blood.vercel.app/3d/cabelo/) | [![A test dummy that kicks above its hip in a gym](docs/media/trained-character.webp)](https://salvi-blood.vercel.app/3d/boneco/) |
| **[Hair](paper-hair/)**: a salon with strand hair that reacts to wind and motion. | **[Trained character](paper-add/)**: a dummy that walks, runs, punches, kicks and gets up after a fall with learned policies. |
| [![Robots, large spiders and beetles that walk together in a canyon](docs/media/caminhada-3d.webp)](https://salvi-blood.vercel.app/3d/caminhada/) | [![A gas bottle bursts in a large bonfire in a forest clearing](docs/media/fogo-3d.webp)](https://salvi-blood.vercel.app/3d/fogo/) |
| **[Walkers](walk/)**: a robot, a goat, a spider, a beetle and a tall wanderer choose each step in a canyon, with no training. | **[Fire](fire/)**: light a bonfire, throw gasoline, gas bottles and fireworks in it, and put it out with a hose. |

### 3D scenes

| | |
|---|---|
| [![An anatomical heart surrounded by red blood cells](docs/media/heart.webp)](https://salvi-blood.vercel.app/3d/coracao/) | [![A fluffy orange kitten with large eyes on a round cushion](docs/media/cat.webp)](https://salvi-blood.vercel.app/3d/gato/) |
| **[Heart](heart/)**: an anatomical heart that beats among blood cells. | **[Cat](cat/)**: a fluffy kitten that watches you, plays and purrs. |
| [![The crossguard and blade of a worn steel sword](docs/media/sword-realistic.webp)](https://salvi-blood.vercel.app/3d/espada-medieval/) | [![A cartoon sword with pink gems, stuck in a rock](docs/media/sword-cartoon.webp)](https://salvi-blood.vercel.app/3d/espada-encantada/) |
| **[Realistic sword](sword-realistic/)**: a European arming sword of about 1300, in worn steel. | **[Cartoon sword](sword-cartoon/)**: an enchanted toy sword stuck in a stone. |
| [![A personal trainer who does a biceps curl with a dumbbell](docs/media/trainer.webp)](https://salvi-blood.vercel.app/3d/personal-trainer/) | |
| **[Trainer](trainer/)**: a personal trainer who does four dumbbell exercises. | |

### Film, video and valley

| | |
|---|---|
| [![The warrior with a red cape on the cliff](docs/media/warrior-film.webp)](https://salvi-blood.vercel.app/filmes/guerreira.mp4) | [![A long cloth with many colors, twisted between two rings](docs/media/cloth.webp)](https://salvi-blood.vercel.app/filmes/tecido.mp4) |
| **[Warrior film](warrior-film/)**: a 10 second shot. | **[Cloth](paper-cubic-barrier/)**: cloth with contact, simulated offline. |
| [![A waterfall below a dam, in a green valley with pine trees](docs/media/valley.webp)](https://salvi-blood.vercel.app/3d/vale/) | |
| **[Valley](valley-water/)**: open the gate of a lake and see the water run down. | |

### 2D games

| | |
|---|---|
| [![A 2D valley where water falls through two water wheels](docs/media/vale-2d.webp)](https://salvi-blood.vercel.app/2d/vale/) | [![A 2D water tank with a boat, ducks and crates](docs/media/aquario-2d.webp)](https://salvi-blood.vercel.app/2d/aquario/) |
| **[Vale](2d/vale/)**: open the gate, turn the water wheels and fill the basin. | **[Aquário](2d/aquario/)**: a tank with a boat, toys, waves and a drain. |
| [![A yellow crane truck next to a mountain of rubble at sunset](docs/media/demolicao-2d.webp)](https://salvi-blood.vercel.app/2d/demolicao/) | [![A yellow excavator with a claw full of sand and candy](docs/media/areia-2d.webp)](https://salvi-blood.vercel.app/2d/areia/) |
| **[Demolição](2d/demolicao/)**: a crane truck against a city of 2,000 pieces. | **[Areia](2d/areia/)**: dig with a claw and sort candy by color. |
| [![A slingshot shot breaks the gate of a castle with monsters](docs/media/estilingue-2d.webp)](https://salvi-blood.vercel.app/2d/estilingue/) | [![A green slime that hangs from a ceiling above a glass jar](docs/media/slime-2d.webp)](https://salvi-blood.vercel.app/2d/slime/) |
| **[Estilingue](2d/estilingue/)**: throw monsters at a castle of 600 blocks. | **[Gosma](2d/slime/)**: crawl on walls, take three keys and escape by the drain. |
| [![Jellies with faces in a kitchen](docs/media/gelatina-2d.webp)](https://salvi-blood.vercel.app/2d/gelatina/) | [![Colored ribbons and clotheslines cut at night](docs/media/tecido-2d.webp)](https://salvi-blood.vercel.app/2d/tecido/) |
| **[Gelatina](2d/gelatina/)**: grab, stretch and throw jellies of different stiffness. | **[Tecido](2d/tecido/)**: pull, cut and blow ribbons, curtains and clotheslines. |
| [![A woman with long wavy brown hair in front of a mirror](docs/media/cabelo-2d.webp)](https://salvi-blood.vercel.app/2d/cabelo/) | [![A traveler with a red cloak on a rope bridge at dawn](docs/media/caminhada-2d.webp)](https://salvi-blood.vercel.app/2d/caminhada/) |
| **[Cabelo](2d/cabelo/)**: comb, cut and dry 17,000 hairs for three clients. | **[Caminhada](2d/caminhada/)**: a traveler, a wolf, a spider and a beetle choose each step on rough ground, with no recorded animation. |
| [![A cutaway of a wooden house at night with a burning bed](docs/media/fogo-2d.webp)](https://salvi-blood.vercel.app/2d/fogo/) | [![A teal robot kicks a punching bag in a gym at night](docs/media/boneco-2d.webp)](https://salvi-blood.vercel.app/2d/boneco/) |
| **[Fogo](2d/fogo/)**: save a house from the fire with a hose, foam, sand and CO2, or burn 20 materials in the laboratory. | **[Robô](2d/boneco/)**: a robot that walks, runs, punches, kicks and crouches with trained networks. |

## In motion

![A slingshot shot hits the fortress and the blocks fall](docs/media/anim-slingshot.webp)

A demolition in the slingshot game.

![The gate opens and the water goes down the 2D valley through the water wheels](docs/media/anim-vale-2d.webp)

The water of the 2D Vale game.

## Status

- The 3D valley is ready.
- Vale, Aquário, Demolição, Areia, Estilingue, Gosma, Gelatina, Tecido, Cabelo, Caminhada, Fogo and Robô are ready.
- The trained character has limits. It sometimes falls when it runs, and it can need more than one try to get up.

## How to play

The demos open in the browser at [salvi-blood.vercel.app](https://salvi-blood.vercel.app/). Use a desktop browser with WebGL2.

- A controller works in the games.
- The interface is in Brazilian Portuguese.
- The warrior film and the cloth are videos. Play the MP4 files.

## How to build

### Requirements

- The Blood toolchain, version 0.0.26. Each `package.blood` pins this version. See [anomalyco/blood](https://github.com/anomalyco/blood).
- Clang and `wasm-ld`, for the WebAssembly builds.
- Node.js, which puts each page together.

The scripts use `~/.blood/bin/blood`. To use a different file, set the `BLOOD` variable.

### Web pages

Run the `build.sh` of the project. It writes the page to the `dist/` folder of the project.

```sh
bash slingshot/build.sh
```

The `slime` project writes `dist/wip.html` by default. To write the main page, give the output file:

```sh
bash slime/build.sh dist/index.html
```

The page of the trained character needs a trained policy. Export it with `paper-add/tools/export_policy.py` before you build.

The 2D games share one engine. Give the name of the game:

```sh
bash 2d/fluid-engine/build.sh vale
```

### Warrior film

The film also needs Blender (the scripts use version 5.2.5) and FFmpeg. Set the `BLENDER` variable to your Blender file. Run the scripts in this order:

```sh
bash warrior-film/tools/build.sh
bash warrior-film/tools/cape.sh
bash warrior-film/tools/prepare.sh
bash warrior-film/tools/render.sh
```

### Cloth video

The script `paper-cubic-barrier/run.sh` builds, simulates, renders and encodes the video. It uses `~/.blood/bin/blood` and `~/.local/bin/ffmpeg`.

## Research papers

| Paper | Used in |
|---|---|
| Chris Giles, Elie Diaz, Cem Yuksel. [Augmented Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/avbd/). ACM TOG, 2025. | Crane truck, slingshot, jelly |
| Anka He Chen, Ziheng Liu, Yin Yang, Cem Yuksel. [Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/vbd/). ACM TOG, 2024. | Jelly, slingshot |
| Breannan Smith, Fernando de Goes, Theodore Kim. [Stable Neo-Hookean Flesh Simulation](https://graphics.pixar.com/library/StableElasticity/). ACM TOG, 2018. | Jelly, slingshot |
| Miles Macklin, Matthias Müller, Nuttapong Chentanez. [XPBD: Position-Based Simulation of Compliant Constrained Dynamics](https://matthias-research.github.io/pages/publications/XPBD.pdf). MIG, 2016. | Jelly |
| Miles Macklin, Matthias Müller. [A Constraint-based Formulation of Stable Neo-Hookean Materials](https://matthias-research.github.io/pages/publications/neohookean.pdf). MIG, 2021. | Jelly |
| Bernhard Braun, Rene Winchenbach, Jan Bender, Nils Thuerey. [Spatiotemporal FLIP for Fast Free-Surface and Two-Phase Simulation With Very Large Time Steps](https://doi.org/10.1145/3811289). ACM TOG, 2026. | Aquarium |
| Christopher Batty, Florence Bertails, Robert Bridson. [A Fast Variational Framework for Accurate Solid-Fluid Coupling](https://cs.uwaterloo.ca/~c2batty/papers/Batty07.pdf). SIGGRAPH, 2007. | Aquarium, 2D engine |
| Tassilo Kugelstadt, Andreas Longva, Nils Thuerey, Jan Bender. [Implicit Density Projection for Volume Conserving Liquids](https://animation.rwth-aachen.de/publication/0566/). IEEE TVCG, 2019. | Aquarium, 2D engine |
| Simon Clavet, Philippe Beaudoin, Pierre Poulin. [Particle-based Viscoelastic Fluid Simulation](https://doi.org/10.2312/SCA/SCA05/219-228). SCA, 2005. | Slime, 2D engine |
| Nghia Truong, Cem Yuksel, Chakrit Watcharopas, Joshua A. Levine, Robert M. Kirby. [Particle Merging-and-Splitting](https://arxiv.org/abs/2107.08093). IEEE TVCG, 2021. | Sand |
| Jorge Alejandro Amador Herrera, Yi Zhou, Xin Sun, Zhixin Shu, Chengan He, Sören Pirk, Dominik L. Michels. [Augmented Mass-Spring Model for Real-Time Dense Hair Simulation](https://arxiv.org/abs/2412.17144). ICCV, 2025. | Hair, warrior film |
| Gaurav Bhokare, Eisen Montalvo, Elie Diaz, Cem Yuksel. [Real-Time Hair Rendering with Hair Meshes](https://doi.org/10.1145/3641519.3657521). SIGGRAPH, 2024. | Hair, warrior film |
| Cem Yuksel, John Keyser. [Deep Opacity Maps](https://doi.org/10.1111/j.1467-8659.2008.01165.x). Eurographics, 2008. | Hair |
| Stephen Marschner, Henrik Wann Jensen, Mike Cammarano, Steve Worley, Pat Hanrahan. [Light Scattering from Human Hair Fibers](https://www.cs.cornell.edu/~srm/publications/SG03-hair-abstract.html). SIGGRAPH, 2003. | Hair |
| Brian Karis. [Physically Based Hair Shading in Unreal](https://blog.selfshadow.com/publications/s2016-shading-course/karis/s2016_pbs_epic_hair.pdf). SIGGRAPH course, 2016. | Hair |
| Ryoichi Ando. [A Cubic Barrier with Elasticity-Inclusive Dynamic Stiffness](https://doi.org/10.1145/3687908). ACM TOG, 2024. | Cloth, hair, warrior film |
| Robert Bridson, Sebastian Marino, Ronald Fedkiw. [Simulation of Clothing with Folds and Wrinkles](https://www.cs.ubc.ca/~rbridson/docs/cloth2003.pdf). SCA, 2003. | Cloth, warrior film |
| Minchen Li, Danny M. Kaufman, Chenfanfu Jiang. [Codimensional Incremental Potential Contact](https://arxiv.org/abs/2012.04457). SIGGRAPH, 2021. | Cloth, warrior film |
| Helge Wrede, Anton R. Wagner, Sarker Miraz Mahfuz, Wojtek Pałubicki, Dominik L. Michels, Sören Pirk. [Fire-X: Extinguishing Fire with Stoichiometric Heat Release](https://helgewrede.github.io/firex). ACM TOG, 2025. | Fire, Fogo |
| Sören Pirk, Michał Jarząbek, Torsten Hädrich, Dominik L. Michels, Wojtek Pałubicki. [Interactive Wood Combustion for Botanical Tree Models](https://history.siggraph.org/?p=210668). SIGGRAPH Asia, 2017. | Fire, Fogo |
| Ahmad Abdul Karim et al. [Procedural Locomotion of Multi-Legged Characters in Dynamic Environments](https://hal.science/hal-01352977). 2012. | Walkers, Caminhada |
| Stelian Coros, Philippe Beaudoin, Michiel van de Panne. [Generalized Biped Walking Control](https://www.cs.ubc.ca/~van/papers/2010-TOG-gbwc). ACM TOG, 2010. | Walkers, Caminhada |
| Stelian Coros, Andrej Karpathy, Ben Jones, Lionel Reveret, Michiel van de Panne. [Locomotion Skills for Simulated Quadrupeds](https://www.cs.ubc.ca/~van/papers/2011-TOG-quadruped/paper.pdf). ACM TOG, 2011. | Walkers, Caminhada |
| Ziyu Zhang, Sergey Bashkirov, Dun Yang, Yi Shi, Michael Taylor, Xue Bin Peng. [Physics-Based Motion Imitation with Adversarial Differential Discriminators](https://arxiv.org/abs/2505.04961). SIGGRAPH Asia, 2025. | Trained character |

## What is not in the repository

These items are heavy or come from other sources. Make or download them again.

| Item | How to get it again |
|---|---|
| Build products (`build/`) | Run the build scripts. |
| Training checkpoints of the trained character | Train the policy again. See below. |
| Render frames and simulation caches (`out/`) | Run the film scripts or `paper-cubic-barrier/run.sh`. |
| MimicKit code (`paper-add/third_party/`) | Clone [MimicKit](https://github.com/xbpeng/MimicKit) at the commit in the [notices](paper-add/THIRD-PARTY-NOTICES.md). |
| MimicKit data (`paper-add/downloads/`) | Use the download link in the MimicKit README. Extract it to `paper-add/downloads/extract/MimicKit_Data`. |
| Python environment (`paper-add/.venv/`) | Create it from `paper-add/requirements.lock`. |

To train the character again, you need an NVIDIA GPU setup with PyTorch. The trainer loads the native Blood library `paper-add/build/libadd.so`, made from `paper-add/sim`. The runs and their commands are in [TRAINING.md](paper-add/TRAINING.md).

## Third-party notices

- [Jelly](jelly/THIRD-PARTY-NOTICES.md)
- [Crane truck](paper-avbd/THIRD-PARTY-NOTICES.md)
- [Slingshot](slingshot/THIRD-PARTY-NOTICES.md)
- [Slime](slime/THIRD-PARTY-NOTICES.md)
- [Hair](paper-hair/THIRD-PARTY-NOTICES.md)
- [Hair of the warrior film](warrior-film/hair/THIRD-PARTY-NOTICES.md)
- [Trained character](paper-add/THIRD-PARTY-NOTICES.md)

Read the hair notices before a commercial use: hair meshes are protected by patents. The notices of the trained character say that the rights of its motion clips are not stated.

## Rights

This repository is a portfolio only. All rights are reserved: do not copy or reuse the code or the material. Third-party material keeps its own license. See [LICENSE](LICENSE).
