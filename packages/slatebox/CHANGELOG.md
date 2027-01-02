# Changelog: slatebox

All notable changes to the `slatebox` npm package (`npx slatebox`: the installer and CLI for a self-hosted Slatebox) are recorded here. Releases are tagged `slatebox@X.Y.Z` in
[Slatebox/slatebox](https://github.com/Slatebox/slatebox) and published to npm as
[`slatebox`](https://www.npmjs.com/package/slatebox).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this package
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Sections are generated from
[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) that touch this package, by
[git-cliff](https://git-cliff.org) when a release is cut with `scripts/release.mjs` (see
[docs/releasing.md](../../docs/releasing.md)). Notes written by hand under [Unreleased] become that
release's highlights.

## [Unreleased]

## [0.9.39] - 2027-01-02

### Highlights

- New installs get Slatebox 2.106.0 (`ghcr.io/slatebox/slatebox@sha256:d750d3fb…`, built and signed by GitHub from the
  v2.106.0 tag), in place of 2.105.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.106.0 image ([87b20bab](https://github.com/Slatebox/slatebox/commit/87b20bab57e797879915bf5f0643bb13ade657dd))

## [0.9.38] - 2027-01-02

### Highlights

- New installs get Slatebox 2.105.1 (`ghcr.io/slatebox/slatebox@sha256:ef136913…`, built and signed by GitHub from the
  v2.105.1 tag), in place of 2.104.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.105.1 image ([7f976955](https://github.com/Slatebox/slatebox/commit/7f97695505fd8129331083f6897b6430b34bd462))

## [0.9.37] - 2027-01-02

### Highlights

- New installs get Slatebox 2.104.0 (`ghcr.io/slatebox/slatebox@sha256:3a9fb3d0…`, built and signed by GitHub from the
  v2.104.0 tag), in place of 2.103.0.

### Fixed

- **slatebox:** install the signed 2.104.0 image ([9039be60](https://github.com/Slatebox/slatebox/commit/9039be609209d0847744f76af60dc480a7edf3c1))

## [0.9.36] - 2027-01-01

### Highlights

- New installs get Slatebox 2.103.0 (`ghcr.io/slatebox/slatebox@sha256:5d4630c7…`, built and signed by GitHub from the
  v2.103.0 tag), in place of 2.101.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.103.0 image ([84b80066](https://github.com/Slatebox/slatebox/commit/84b8006614c10aa7f294bbd43c24d00f0befc825))

## [0.9.35] - 2026-12-31

### Highlights

- New installs get Slatebox 2.101.1 (`ghcr.io/slatebox/slatebox@sha256:27fc0499…`, built and signed by GitHub from the
  v2.101.1 tag), in place of 2.100.0. Its settings and commands are the same.

#### Fixed

- An install made with `--no-auto-updates` stays without automatic updates when you upgrade it. Turn them on with `npx slatebox updates enable`.

### Fixed

- **slatebox:** --no-auto-updates is kept by every later command ([b61d5b7b](https://github.com/Slatebox/slatebox/commit/b61d5b7b3d22a9e17eab6067cc8dd23b1c8d7bf9))
- **slatebox:** --no-auto-updates is kept where nothing else changes, and on the data of an install put away ([498264c8](https://github.com/Slatebox/slatebox/commit/498264c806b0fc580665253a3074df6e54615b7e))
- **slatebox:** install the signed 2.101.1 image ([2df7e9db](https://github.com/Slatebox/slatebox/commit/2df7e9db1e194e2332bc2456fa9fd25e29700e23))

## [0.9.34] - 2026-12-31

### Highlights

- New installs get Slatebox 2.100.0 (`ghcr.io/slatebox/slatebox@sha256:761cb5cc…`, built and signed by GitHub from the
  v2.100.0 tag), in place of 2.99.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.100.0 image ([94baec60](https://github.com/Slatebox/slatebox/commit/94baec6003d30898dbe5dcb8466490061ceb6e2e))

## [0.9.33] - 2026-12-31

### Highlights

- New installs get Slatebox 2.99.0 (`ghcr.io/slatebox/slatebox@sha256:4d1b0876…`, built and signed by GitHub from the
  v2.99.0 tag), in place of 2.97.0. Its settings and commands are the same.

#### Fixed

- `migrate` and `import` finish a move that stopped on its way live, instead of offering to discard it, and the report names the slates whose
  link has to be made again.

### Added

- **team-move:** quiz answers, scores and hidden lines move with a team, and a move that stopped can be finished ([bde46b6b](https://github.com/Slatebox/slatebox/commit/bde46b6bafee7901521d0f8aef0de383f8717c6d))

### Fixed

- **slatebox:** install the signed 2.99.0 image ([7b6f2742](https://github.com/Slatebox/slatebox/commit/7b6f2742cbcc4752114060e4fa92d9f1521b8359))

## [0.9.32] - 2026-12-31

### Highlights

- New installs get Slatebox 2.97.0 (`ghcr.io/slatebox/slatebox@sha256:49951c9d…`, built and signed by GitHub from the
  v2.97.0 tag), in place of 2.92.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.97.0 image ([dac361a1](https://github.com/Slatebox/slatebox/commit/dac361a13861475078d18852eae3b5fd5160629c))

## [0.9.31] - 2026-12-30

### Highlights

- New installs get Slatebox 2.92.0 (`ghcr.io/slatebox/slatebox@sha256:80f0b90b…`, built and signed by GitHub from the
  v2.92.0 tag), in place of 2.87.3.

### Fixed

- **team-move:** a moved person's place goes only to a confirmed address ([09ccf389](https://github.com/Slatebox/slatebox/commit/09ccf3896083209d9b3078a7389ccfe84dae2cd9))
- **slatebox:** the installer knows the setting for link tools ([a3ed893e](https://github.com/Slatebox/slatebox/commit/a3ed893e3a498cbf88541345cf5c851b6175f2e1))
- **slatebox:** install the signed 2.92.0 image ([28fc3345](https://github.com/Slatebox/slatebox/commit/28fc334557bee4b9764d9a679b44620e942571ac))

## [0.9.30] - 2026-12-28

### Highlights

- New installs get Slatebox 2.87.3 (`ghcr.io/slatebox/slatebox@sha256:876840c6…`, built and signed by GitHub from the
  v2.87.3 tag), in place of 2.86.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.87.3 image ([11809b8d](https://github.com/Slatebox/slatebox/commit/11809b8d710b9d7427df6b09e652261cdd0ac584))

## [0.9.29] - 2026-12-28

### Highlights

- New installs get Slatebox 2.86.0 (`ghcr.io/slatebox/slatebox@sha256:374f57ea…`, built and signed by GitHub from the
  v2.86.0 tag), in place of 2.85.1.

### Fixed

- **slatebox:** install the signed 2.86.0 image ([4d05cba9](https://github.com/Slatebox/slatebox/commit/4d05cba9931cbcbfd20fa6afb9c1ac1763650dcf))

## [0.9.28] - 2026-12-28

### Highlights

- New installs get Slatebox 2.85.1 (`ghcr.io/slatebox/slatebox@sha256:b7b877a4…`, built and signed by GitHub from the
  v2.85.1 tag), in place of 2.83.2.

### Fixed

- **slatebox:** install the signed 2.85.1 image ([c9db382c](https://github.com/Slatebox/slatebox/commit/c9db382c342e41463a0c2ee382f37fb94edc738d))

## [0.9.27] - 2026-12-27

### Highlights

- New installs get Slatebox 2.83.2 (`ghcr.io/slatebox/slatebox@sha256:1a13339c…`, built and signed by GitHub from the
  v2.83.2 tag), in place of 2.83.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.83.2 image ([36e029c1](https://github.com/Slatebox/slatebox/commit/36e029c19c3b081075513d788e9b62b9990bd5e9))

## [0.9.26] - 2026-12-27

### Highlights

- New installs get Slatebox 2.83.1 (`ghcr.io/slatebox/slatebox@sha256:97fe1f74…`, built and signed by GitHub from the
  v2.83.1 tag), in place of 2.82.0. Its settings and commands are the same.

#### Highlights

- `slatebox status` names the backup an upgrade made as the last backup too. Where it finds none, it says in which folder it
  looked, as `slatebox backup --to` can write anywhere.

### Fixed

- **slatebox:** status names the backup an upgrade made, and says where it looked when it finds none ([b47e6749](https://github.com/Slatebox/slatebox/commit/b47e6749b55c22bcec0abaae936d1f52f3547156))
- **team-export:** the page, the docs and the command say what a team's file does not hold ([40c3a9bf](https://github.com/Slatebox/slatebox/commit/40c3a9bf0e7d483bc506555ff5722dd3a4219b98))
- **slatebox:** install the signed 2.83.1 image ([2a58c20b](https://github.com/Slatebox/slatebox/commit/2a58c20b624bad3b08e9e65a3e728bd0bf18cf33))

## [0.9.25] - 2026-12-27

### Highlights

- New installs get Slatebox 2.82.0 (`ghcr.io/slatebox/slatebox@sha256:8f546ac0…`, built and signed by GitHub from the
  v2.82.0 tag), in place of 2.80.2.

### Fixed

- **slatebox:** install the signed 2.82.0 image ([056c6fcd](https://github.com/Slatebox/slatebox/commit/056c6fcd3567cea18529bbc6162823f133008f73))

## [0.9.24] - 2026-12-27

### Highlights

- New installs get Slatebox 2.80.2 (`ghcr.io/slatebox/slatebox@sha256:0a90dbfe…`, built and signed by GitHub from the
  v2.80.2 tag), in place of 2.80.0.

### Fixed

- **slatebox:** install the signed 2.80.2 image ([6965ed92](https://github.com/Slatebox/slatebox/commit/6965ed9275764d12c9c64c2e18d7a8cd696078c9))

## [0.9.23] - 2026-12-26

### Highlights

- New installs get Slatebox 2.80.0 (`ghcr.io/slatebox/slatebox@sha256:53bea282…`, built and signed by GitHub from the
  v2.80.0 tag), in place of 2.78.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.80.0 image ([3e3f197e](https://github.com/Slatebox/slatebox/commit/3e3f197e78e494ce8d12e2a1a10135f7e85d6405))

## [0.9.22] - 2026-12-26

### Highlights

- New installs get Slatebox 2.78.0 (`ghcr.io/slatebox/slatebox@sha256:351a15fa…`, built and signed by GitHub from the
  v2.78.0 tag), in place of 2.76.3. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.78.0 image ([bc2ccf83](https://github.com/Slatebox/slatebox/commit/bc2ccf83069524a8490619460fda21f4a26e0a1e))

## [0.9.21] - 2026-12-26

### Highlights

- New installs get Slatebox 2.76.3 (`ghcr.io/slatebox/slatebox@sha256:0a7369af…`, built and signed by GitHub from the
  v2.76.3 tag), in place of 2.76.1. Its settings and commands are the same.

#### Highlights

- Slatebox needs 2 GB of memory. The plan says so in one sentence when this computer's Docker, or the server, has less;
  nothing is refused.
- On Kubernetes the size `small` may now use 2 GB (2.5 GB with single sign-on); it still asks its node for 1 GB. An
  install that runs gets this at its next upgrade or change, if the namespace has room for it; if not, it stays as it is
  and the plan says what to raise. A size of your own is not changed. In the Helm chart, `resources.memoryLimit` sets
  another limit.

### Added

- **slatebox:** the plan says when a machine has too little memory ([e1e41e2a](https://github.com/Slatebox/slatebox/commit/e1e41e2a610048dd9096ef294cad4ec597140af9))

### Fixed

- **slatebox:** on Kubernetes the small size may use 2 GB, so its first start isn't stopped ([20e32269](https://github.com/Slatebox/slatebox/commit/20e3226908992dfbd93705626fc9d707fe7f7806))
- **slatebox:** on Kubernetes the higher limit is only taken where the namespace has room for it ([847320ff](https://github.com/Slatebox/slatebox/commit/847320ff10a879baaf645472bda9c0d7941af823))
- **slatebox:** on Kubernetes the plan says so when the namespace's memory rules can't be read ([a007f04b](https://github.com/Slatebox/slatebox/commit/a007f04bfc1ce3a6cdc61d442d29f5e8aafad932))
- **slatebox:** install the signed 2.76.3 image ([b7a96d76](https://github.com/Slatebox/slatebox/commit/b7a96d761a738db715f676d1e5dc9d609aabc67a))

## [0.9.20] - 2026-12-26

### Highlights

- New installs get Slatebox 2.76.1 (`ghcr.io/slatebox/slatebox@sha256:b75c5599…`, built and signed by GitHub from the
  v2.76.1 tag), in place of 2.76.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.76.1 image ([af17ae5d](https://github.com/Slatebox/slatebox/commit/af17ae5d57b378a644ef37d72bca3dbcd00b359e))

## [0.9.19] - 2026-12-25

### Highlights

- New installs get Slatebox 2.76.0 (`ghcr.io/slatebox/slatebox@sha256:4d4d3079…`, built and signed by GitHub from the
  v2.76.0 tag), in place of 2.75.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.76.0 image ([2664ff67](https://github.com/Slatebox/slatebox/commit/2664ff67ec60bc14f8f8477b6cbb4d1dd70bd755))

## [0.9.18] - 2026-12-25

### Highlights

- New installs get Slatebox 2.75.0 (`ghcr.io/slatebox/slatebox@sha256:f6ab7a41…`, built and signed by GitHub from the
  v2.75.0 tag), in place of 2.74.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.75.0 image ([c0691994](https://github.com/Slatebox/slatebox/commit/c0691994bd79aba01f2667a929341cd28c8c3bc9))

## [0.9.17] - 2026-12-25

### Highlights

- New installs get Slatebox 2.74.1 (`ghcr.io/slatebox/slatebox@sha256:2fe26afd…`, built and signed by GitHub from the
  v2.74.1 tag), in place of 2.74.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.74.1 image ([9f935f12](https://github.com/Slatebox/slatebox/commit/9f935f123f7744f8171bbd06d841a46437aa28ad))

## [0.9.16] - 2026-12-25

### Highlights

- New installs get Slatebox 2.74.0 (`ghcr.io/slatebox/slatebox@sha256:430eda26…`, built and signed by GitHub from the
  v2.74.0 tag), in place of 2.73.2. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.74.0 image ([81e6f82d](https://github.com/Slatebox/slatebox/commit/81e6f82d06ae93990ca12ead1b50e398a3e6f722))

## [0.9.15] - 2026-12-25

### Highlights

- New installs get Slatebox 2.73.2 (`ghcr.io/slatebox/slatebox@sha256:80380f6f…`, built and signed by GitHub from the
  v2.73.2 tag), in place of 2.73.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.73.2 image ([a101273f](https://github.com/Slatebox/slatebox/commit/a101273f2e442aad7e8f3f3d1dc9624677327852))

## [0.9.14] - 2026-12-25

### Highlights

- New installs get Slatebox 2.73.1 (`ghcr.io/slatebox/slatebox@sha256:959b44c1…`, built and signed by GitHub from the
  v2.73.1 tag), in place of 2.71.1.

### Fixed

- **slatebox:** install the signed 2.73.1 image ([1b941cd4](https://github.com/Slatebox/slatebox/commit/1b941cd42fe55dd2b44408932f1c2bb8934378ad))

## [0.9.13] - 2026-12-25

### Highlights

- New installs get Slatebox 2.71.1 (`ghcr.io/slatebox/slatebox@sha256:c1c1c318…`, built and signed by GitHub from the
  v2.71.1 tag), in place of 2.70.20. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.71.1 image ([c033c48f](https://github.com/Slatebox/slatebox/commit/c033c48f22bd9ebc59b6ce26db5ae37f88e9ced4))

## [0.9.12] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.20 (`ghcr.io/slatebox/slatebox@sha256:856fa97c…`, built and signed by GitHub from the
  v2.70.20 tag), in place of 2.70.18. Its settings and commands are the same.

### Fixed

- **slatebox:** say the one-container image is about 700 MB to download, not about 1 GB ([680a9546](https://github.com/Slatebox/slatebox/commit/680a95467678be0dff82a8ec4e4dd4920ae891e8))
- **slatebox:** install the signed 2.70.20 image ([b0c6ae9c](https://github.com/Slatebox/slatebox/commit/b0c6ae9c73a344325df31b105fa4a6b25a40b51a))

## [0.9.11] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.18 (`ghcr.io/slatebox/slatebox@sha256:ec12ff3f…`, built and signed by GitHub from the
  v2.70.18 tag), in place of 2.70.17. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.18 image ([72615bca](https://github.com/Slatebox/slatebox/commit/72615bcabf6b02efa4bb191a0c1c5591c8abbdc8))

## [0.9.10] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.17 (`ghcr.io/slatebox/slatebox@sha256:08771da2…`, built and signed by GitHub from the
  v2.70.17 tag), in place of 2.70.16. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.17 image ([ba20d72e](https://github.com/Slatebox/slatebox/commit/ba20d72e9c3c2f9f46a62bda40476bca9b086be8))

## [0.9.9] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.16 (`ghcr.io/slatebox/slatebox@sha256:158df2c2…`, built and signed by GitHub from the
  v2.70.16 tag), in place of 2.70.15. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.16 image ([27484b32](https://github.com/Slatebox/slatebox/commit/27484b3218ab69358b3d582b9c74a9ebf2f77a91))

## [0.9.8] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.15 (`ghcr.io/slatebox/slatebox@sha256:a3bcd451…`, built and signed by GitHub from the
  v2.70.15 tag), in place of 2.70.14. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.15 image ([69a920ed](https://github.com/Slatebox/slatebox/commit/69a920ed2885cdac47786b2e3d8bfd37263a3707))

## [0.9.7] - 2026-12-24

### Highlights

- New installs get Slatebox 2.70.14 (`ghcr.io/slatebox/slatebox@sha256:eee5cc8d…`, built and signed by GitHub from the
  v2.70.14 tag), in place of 2.70.13. Its settings and commands are the same.

### Added

- **slates:** restoring a version or importing says when pictures or drawings could not be kept ([79276beb](https://github.com/Slatebox/slatebox/commit/79276bebbdbb5529c74d12ae9e0ff206dee6c076))

### Fixed

- **slatebox:** install the signed 2.70.14 image ([6e900dfa](https://github.com/Slatebox/slatebox/commit/6e900dfa3253f313f3fde5d9531757fca857e0b1))

## [0.9.6] - 2026-12-23

### Highlights

- New installs get Slatebox 2.70.13 (`ghcr.io/slatebox/slatebox@sha256:791284b4…`, built and signed by GitHub from the
  v2.70.13 tag), in place of 2.70.12. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.13 image ([b48d525c](https://github.com/Slatebox/slatebox/commit/b48d525c7b306d8e67016a5cf314a1b359ae2a7f))

## [0.9.5] - 2026-12-23

### Highlights

- New installs get Slatebox 2.70.12 (`ghcr.io/slatebox/slatebox@sha256:6d0b7727…`, built and signed by GitHub from the
  v2.70.12 tag), in place of 2.70.10. Its settings and commands are the same.

#### Highlights

- `slatebox migrate` and `slatebox import` say what stays behind.
- `slatebox migrate` keeps the passphrase of an archive in `~/.slatebox/move-keys/`, no longer beside the archive. Archives made before still import.
- When both servers are new enough (2.70.11 isn't yet), quiz answers move with the team in an encrypted file, and people's quiz scores too, each to its own person. `slatebox export` without `--passphrase` leaves them out and says so, and the report counts the quizzes that still need answers. Commands up to 0.9.4 move the team without the scores.

### Added

- **slatebox:** a moved team's passphrase is kept apart from its archive, and the command tells the server so ([bc9684fa](https://github.com/Slatebox/slatebox/commit/bc9684fa0052917b85cc9554c2857d635862f527))

### Fixed

- **slatebox:** the move report and the notes say only what the server can do ([8d34a758](https://github.com/Slatebox/slatebox/commit/8d34a75872e2c8293c9be871305704677ef9e338))
- **slatebox:** install the signed 2.70.12 image ([1dd93106](https://github.com/Slatebox/slatebox/commit/1dd93106a29fd1fde7901bbac71a1e6a357c3b90))

## [0.9.4] - 2026-12-23

### Highlights

- New installs get Slatebox 2.70.10 (`ghcr.io/slatebox/slatebox@sha256:a4218394…`, built and signed by GitHub from the
  v2.70.10 tag), in place of 2.70.9. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.10 image ([de0168b0](https://github.com/Slatebox/slatebox/commit/de0168b0a11ae3c632748f4cf60a46ba7646e3d8))

## [0.9.3] - 2026-12-23

### Highlights

- New installs get Slatebox 2.70.9 (`ghcr.io/slatebox/slatebox@sha256:950d84e2…`, built and signed by GitHub from the
  v2.70.9 tag), in place of 2.70.4. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.9 image ([46a5efa2](https://github.com/Slatebox/slatebox/commit/46a5efa2d549d8fe1113f354eaf517291e31046c))

## [0.9.2] - 2026-12-22

### Highlights

- New installs get Slatebox 2.70.4 (`ghcr.io/slatebox/slatebox@sha256:e2adcac8…`, built and signed by GitHub from the
  v2.70.4 tag), in place of 2.70.2. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.4 image ([e539211c](https://github.com/Slatebox/slatebox/commit/e539211c0ccb72701c3b035b3aa90e6f78925e58))

## [0.9.1] - 2026-12-22

### Highlights

- New installs get Slatebox 2.70.2 (`ghcr.io/slatebox/slatebox@sha256:96415f05…`, built and signed by GitHub from the
  v2.70.2 tag), in place of 2.70.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.2 image ([bff0eac2](https://github.com/Slatebox/slatebox/commit/bff0eac2a5246e7372e75a6b4c438bdb966afb3d))

## [0.9.0] - 2026-12-22

### Added

- **slatebox:** let operators privately share and remove a public hostname ([338999fa](https://github.com/Slatebox/slatebox/commit/338999fa2c0eabd2e3b3b46f0778007e971fcf29))

## [0.8.13] - 2026-12-22

### Highlights

- New installs get Slatebox 2.70.1 (`ghcr.io/slatebox/slatebox@sha256:f13c8a25…`, built and signed by GitHub from the
  v2.70.1 tag), in place of 2.70.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.1 image ([a14d51a0](https://github.com/Slatebox/slatebox/commit/a14d51a0aaf8ad82afd930814980a25a7788ce27))

## [0.8.12] - 2026-12-21

### Highlights

- New installs get Slatebox 2.70.0 (`ghcr.io/slatebox/slatebox@sha256:2d7569db…`, built and signed by GitHub from the
  v2.70.0 tag), in place of 2.69.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.70.0 image ([79c42a2d](https://github.com/Slatebox/slatebox/commit/79c42a2d64a5095faff01f174746e1625f5e7ca2))

## [0.8.11] - 2026-12-21

### Highlights

- New installs get Slatebox 2.69.0 (`ghcr.io/slatebox/slatebox@sha256:68378800…`, built and signed by GitHub from the
  v2.69.0 tag), in place of 2.68.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.69.0 image ([bb416fe6](https://github.com/Slatebox/slatebox/commit/bb416fe641caf0ba7e66a35e4f59aeab2adde1f5))

## [0.8.10] - 2026-12-21

### Highlights

- New installs get Slatebox 2.68.1 (`ghcr.io/slatebox/slatebox@sha256:931667a3…`, built and signed by GitHub from the
  v2.68.1 tag), in place of 2.67.1.

### Fixed

- **slatebox:** install the signed 2.68.1 image ([9934eff7](https://github.com/Slatebox/slatebox/commit/9934eff74e56d2d91aae8384d89543dbff07cbaa))

## [0.8.9] - 2026-12-21

### Highlights

- New installs get Slatebox 2.67.1 (`ghcr.io/slatebox/slatebox@sha256:ed0c8745…`, built and signed by GitHub from the
  v2.67.1 tag), in place of 2.66.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.67.1 image ([72936d10](https://github.com/Slatebox/slatebox/commit/72936d10707cbc689d0236a1b02b69938c4d104c))

## [0.8.8] - 2026-12-20

### Highlights

- New installs get Slatebox 2.66.0 (`ghcr.io/slatebox/slatebox@sha256:b32e0f5e…`, built and signed by GitHub from the
  v2.66.0 tag), in place of 2.63.1.

### Fixed

- **slatebox:** the installer knows the repository-map settings of the 2.66.0 image ([819c9de1](https://github.com/Slatebox/slatebox/commit/819c9de1e03f8cd323d97cd7ea2e90c674bb743f))
- **slatebox:** install the signed 2.66.0 image ([a61d82c6](https://github.com/Slatebox/slatebox/commit/a61d82c6a6a18538735a1e9eec1cff894bd3808f))

## [0.8.7] - 2026-12-18

### Highlights

- New installs get Slatebox 2.63.1 (`ghcr.io/slatebox/slatebox@sha256:7fdedd13…`, built and signed by GitHub from the
  v2.63.1 tag), in place of 2.63.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.63.1 image ([7a6840d6](https://github.com/Slatebox/slatebox/commit/7a6840d6c3b05435168e8094a0564787b7357193))

## [0.8.6] - 2026-12-18

### Highlights

- New installs get Slatebox 2.63.0 (`ghcr.io/slatebox/slatebox@sha256:cf4288ee…`, built and signed by GitHub from the
  v2.63.0 tag), in place of 2.62.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.63.0 image ([7097ae75](https://github.com/Slatebox/slatebox/commit/7097ae75258fa6bacb36102258556b129d5a92e6))

## [0.8.5] - 2026-12-18

### Highlights

- New installs get Slatebox 2.62.0 (`ghcr.io/slatebox/slatebox@sha256:d0e05637…`, built and signed by GitHub from the
  v2.62.0 tag), in place of 2.60.0. Its settings and commands are the same.

#### Highlights

- When an install or upgrade stops, the installer says what to do next and links that problem's
  troubleshooting entry. The anonymous failure count now says why (one code from a fixed list, such as
  `pull_timeout` or `disk_full`), with the Docker version as major.minor and the free disk as a range.
  No paths, host names, addresses or user names.
- The image download shows how many layers are done, tries again after a pause when the link drops
  (Docker keeps the layers it finished), and takes `SLATEBOX_PULL_TIMEOUT_MINUTES` for slow links.

### Fixed

- **slatebox:** say why an install stopped, what to do next, and retry a dropped image download ([9aacf5a9](https://github.com/Slatebox/slatebox/commit/9aacf5a940fee08ba9c28daee1933c3e7f11b1a6))
- **slatebox:** Next/Help only for install and upgrade; ghcr refusals and 5xx mapped; no retry on a full disk ([c03c8f8f](https://github.com/Slatebox/slatebox/commit/c03c8f8f129226324ce0e4e05c8fba4283678014))
- **slatebox:** install the signed 2.62.0 image ([19583c5e](https://github.com/Slatebox/slatebox/commit/19583c5ec6ad66869116db6b6b3ede7ed8f8f261))

## [0.8.4] - 2026-12-17

### Highlights

- New installs get Slatebox 2.60.0 (`ghcr.io/slatebox/slatebox@sha256:47d72e9b…`, built and signed by GitHub from the
  v2.60.0 tag), in place of 2.59.0.

### Fixed

- **slatebox:** install the signed 2.60.0 image ([b4ed521e](https://github.com/Slatebox/slatebox/commit/b4ed521e0e693ff6cd21de11ad6617724a8fcc99))

## [0.8.3] - 2026-12-17

### Highlights

- New installs get Slatebox 2.59.0 (`ghcr.io/slatebox/slatebox@sha256:275f6c6d…`, built and signed by GitHub from the
  v2.59.0 tag), in place of 2.58.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.59.0 image ([5ea24ff8](https://github.com/Slatebox/slatebox/commit/5ea24ff8f17d66819b4ee7c56a842337d07fcb5f))

## [0.8.2] - 2026-12-17

### Highlights

- New installs get Slatebox 2.58.1 (`ghcr.io/slatebox/slatebox@sha256:aa22087d…`, built and signed by GitHub from the
  v2.58.1 tag), in place of 2.57.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.58.1 image ([5adf8c0c](https://github.com/Slatebox/slatebox/commit/5adf8c0caec69166756d3786ed4fbb20a4e4e565))

## [0.8.1] - 2026-12-16

### Highlights

- New installs get Slatebox 2.57.0 (`ghcr.io/slatebox/slatebox@sha256:cb14d032…`, built and signed by GitHub from the
  v2.57.0 tag), in place of 2.56.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.57.0 image ([da861c4f](https://github.com/Slatebox/slatebox/commit/da861c4f2e8ae338287c1ac4f8bc14dade33ea99))

## [0.8.0] - 2026-12-16

### Highlights

- Run `npx slatebox install-desktop` to install the desktop preview for your account. Open the app to choose Slatebox Cloud, a self-hosted server or a local Docker installation.

### Added

- **installer:** install Slatebox Desktop from verified source for the current user ([77f1cfcc](https://github.com/Slatebox/slatebox/commit/77f1cfcc0ba372da8fac135f4d91a0a59e869ee5))

## [0.7.18] - 2026-12-16

### Highlights

- New installs get Slatebox 2.56.0 (`ghcr.io/slatebox/slatebox@sha256:424796e6…`, built and signed by GitHub from the
  v2.56.0 tag), in place of 2.55.0.

### Changed

- Runs slatebox-mcp [0.23.7](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.7) (was 0.23.6).

### Fixed

- **slatebox:** install the signed 2.56.0 image ([910d2caf](https://github.com/Slatebox/slatebox/commit/910d2cafef30a5df9e4c15fc6ec1fdf361f322bc))

## [0.7.17] - 2026-12-16

### Highlights

- New installs get Slatebox 2.55.0 (`ghcr.io/slatebox/slatebox@sha256:ce961360…`, built and signed by GitHub from the
  v2.55.0 tag), in place of 2.54.0. Its settings and commands are the same.

### Changed

- Runs slatebox-mcp [0.23.6](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.6) (was 0.23.5).

### Fixed

- **slatebox:** install the signed 2.55.0 image ([1c4a2254](https://github.com/Slatebox/slatebox/commit/1c4a22545a3ac1b66ca630f61701b0c0418b312e))

## [0.7.16] - 2026-12-16

### Highlights

- New installs get Slatebox 2.54.0 (`ghcr.io/slatebox/slatebox@sha256:8eebe2d0…`, built and signed by GitHub from the
  v2.54.0 tag), in place of 2.53.1. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.54.0 image ([e40b6089](https://github.com/Slatebox/slatebox/commit/e40b60892534958ab9d6c403f9194c2f63c03b25))

## [0.7.15] - 2026-12-16

### Highlights

- New installs get Slatebox 2.53.1 (`ghcr.io/slatebox/slatebox@sha256:0547998a…`, built and signed by GitHub from the
  v2.53.1 tag), in place of 2.52.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.53.1 image ([f8ed7f9e](https://github.com/Slatebox/slatebox/commit/f8ed7f9e95774a1142c11de8e4f549ca46d87fe9))

## [0.7.14] - 2026-12-16

### Highlights

- New installs get Slatebox 2.52.0 (`ghcr.io/slatebox/slatebox@sha256:965f0b4d…`, built and signed by GitHub from the
  v2.52.0 tag), in place of 2.51.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.52.0 image ([43bfbf13](https://github.com/Slatebox/slatebox/commit/43bfbf13a912e0da7ab0e471a229496af11e014d))

## [0.7.13] - 2026-12-16

### Highlights

- New installs get Slatebox 2.51.0 (`ghcr.io/slatebox/slatebox@sha256:2629be1b…`, built and signed by GitHub from the
  v2.51.0 tag), in place of 2.50.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.51.0 image ([5d42bf8e](https://github.com/Slatebox/slatebox/commit/5d42bf8e5f16acdf5e846faa6cb41f802ef9da68))

## [0.7.12] - 2026-12-15

### Highlights

- New installs get Slatebox 2.50.0 (`ghcr.io/slatebox/slatebox@sha256:3193ec99…`, built and signed by GitHub from the
  v2.50.0 tag), in place of 2.49.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.50.0 image ([91ae009d](https://github.com/Slatebox/slatebox/commit/91ae009dde4d0bbe88507cf18cf3b91c97656862))

## [0.7.11] - 2026-12-15

### Highlights

- New installs get Slatebox 2.49.0 (`ghcr.io/slatebox/slatebox@sha256:7d1e0495…`, built and signed by GitHub from the
  v2.49.0 tag), in place of 2.47.1.

### Fixed

- **slatebox:** install the signed 2.49.0 image ([d68f172c](https://github.com/Slatebox/slatebox/commit/d68f172cf6e8567742881c139a9015a8711ed003))

## [0.7.10] - 2026-12-15

### Highlights

- New installs get Slatebox 2.47.1 (`ghcr.io/slatebox/slatebox@sha256:495ee518…`, built and signed by GitHub from the
  v2.47.1 tag), in place of 2.46.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.47.1 image ([c5ca8c54](https://github.com/Slatebox/slatebox/commit/c5ca8c5479a2552e578680009f414cd8d2d1ebea))

## [0.7.9] - 2026-12-15

### Highlights

- New installs get Slatebox 2.46.0 (`ghcr.io/slatebox/slatebox@sha256:7e1493ed…`, built and signed by GitHub from the
  v2.46.0 tag), in place of 2.45.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.46.0 image ([d5b831d3](https://github.com/Slatebox/slatebox/commit/d5b831d3965c86ea1f300ba7a575e5252d8eac66))

## [0.7.8] - 2026-12-15

### Highlights

- New installs get Slatebox 2.45.0 (`ghcr.io/slatebox/slatebox@sha256:2a24cffc…`, built and signed by GitHub from the
  v2.45.0 tag), in place of 2.44.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.45.0 image ([06bc589d](https://github.com/Slatebox/slatebox/commit/06bc589ddbe845912822d410d27ca2eb9bde2557))

## [0.7.7] - 2026-12-14

### Highlights

- New installs get Slatebox 2.44.0 (`ghcr.io/slatebox/slatebox@sha256:ef1e649c…`, built and signed by GitHub from the
  v2.44.0 tag), in place of 2.42.0. Its settings and commands are the same.

### Fixed

- **slatebox:** install the signed 2.44.0 image ([240a5eae](https://github.com/Slatebox/slatebox/commit/240a5eaee224ee3df8af50e3fdb5d44bd6e31055))

## [0.7.6] - 2026-12-14

### Highlights

- New installs get Slatebox 2.42.0 (`ghcr.io/slatebox/slatebox@sha256:f78e8508…`, built and signed by GitHub from the
  v2.42.0 tag), in place of 2.37.0. Its settings and commands are the same.

### Changed

- Runs slatebox-mcp [0.23.5](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.5) (was 0.23.4).

### Fixed

- **slatebox:** install the signed 2.42.0 image ([37a318ef](https://github.com/Slatebox/slatebox/commit/37a318ef8b2822146150e41740de38fd8f94ee32))

## [0.7.5] - 2026-12-14

### Changed

- Runs slatebox-mcp [0.23.4](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.4) (was 0.23.3).

## [0.7.4] - 2026-12-14

### Highlights

- New installs get Slatebox 2.37.0 (`ghcr.io/slatebox/slatebox@sha256:7159fa23…`, built and signed by GitHub from the
  v2.37.0 tag), in place of 2.31.0. Its settings and commands are the same.

### Changed

- Runs slatebox-mcp [0.23.3](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.3) (was 0.23.2).

### Fixed

- **slatebox:** install the signed 2.37.0 image ([5324adee](https://github.com/Slatebox/slatebox/commit/5324adee2999055a99ef3011a5f6dae40531baaf))

## [0.7.3] - 2026-12-13

### Highlights

- New installs get Slatebox 2.31.0 (`ghcr.io/slatebox/slatebox@sha256:116e552b…`, built and signed by GitHub from the
  v2.31.0 tag), in place of 2.27.0. Its settings and commands are the same.

### Changed

- Runs slatebox-mcp [0.23.2](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.2) (was 0.23.1).

### Fixed

- **slatebox:** install the signed 2.31.0 image ([d07a8d37](https://github.com/Slatebox/slatebox/commit/d07a8d37c9c2205f080616f9f41012070b6776fb))

## [0.7.2] - 2026-12-12

### Changed

- Runs slatebox-mcp [0.23.1](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.1) (was 0.23.0).

## [0.7.1] - 2026-12-12

### Highlights

- New installs get Slatebox 2.27.0 (`ghcr.io/slatebox/slatebox@sha256:975acc69…`, built and signed by GitHub from the
  v2.27.0 tag), in place of 2.20.0. Its settings and commands are the same.

### Added

- **agent-reach:** canonicals only to site pages that exist; crawler actions match the app; MCP version and CLI index ([4f68ed40](https://github.com/Slatebox/slatebox/commit/4f68ed407e1a8cbb16c8b246575e94ac1354da74))

### Changed

- Runs slatebox-mcp [0.23.0](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.23.0) (was 0.22.1).

### Fixed

- **slatebox:** install the signed 2.22.0 image ([7b465fdd](https://github.com/Slatebox/slatebox/commit/7b465fddc647fe18f2e977a951100eedb6841803))
- **slatebox:** install the signed 2.24.0 image ([a093340e](https://github.com/Slatebox/slatebox/commit/a093340e080c0db5816da813d5415a69686cc30f))
- **slatebox:** install the signed 2.26.0 image ([ce266b84](https://github.com/Slatebox/slatebox/commit/ce266b84a55efb1348299633ed8501f969dc4b44))
- **ci:** green CI on Node 22.13 and honest Mac suites ([33a9e839](https://github.com/Slatebox/slatebox/commit/33a9e83990d4c22470130eb3eb4aeaef788f995d))
- **slatebox:** install the signed 2.27.0 image ([7228930d](https://github.com/Slatebox/slatebox/commit/7228930d6ac6b25dd74aa02fdd3d2a07c318c668))

## [0.7.0] - 2026-12-12

### Highlights

- New installs get Slatebox 2.20.0, the release Slatebox Cloud runs (`ghcr.io/slatebox/slatebox@sha256:5bf247f9…`,
  built and signed by GitHub from the v2.20.0 tag), in place of 2.17.16. Its settings and commands are the same as
  2.17.16's.
- The plan of an install sends `install_previewed` when it is shown (never for `--dry-run` or `slatebox plan`).

### Added

- **telemetry:** the plan of an install sends `install_previewed` ([f1578afe](https://github.com/Slatebox/slatebox/commit/f1578afe7b1cb7dcf3ee57ad8dc207eb3b66775c))

### Changed

- **readme:** opens with one sentence on what Slatebox is ([51172f51](https://github.com/Slatebox/slatebox/commit/51172f51310f30848b2a0e7fe38c3c5796ccda21))

### Fixed

- **slatebox:** install the signed 2.20.0 image (2.19.0 was pinned in between and never released) ([fd38453e](https://github.com/Slatebox/slatebox/commit/fd38453e0dc7d016ec51188671b8f620488b0066), [169ef0a2](https://github.com/Slatebox/slatebox/commit/169ef0a28362ae908de19a87af5b082790394ebc))

## [0.6.0] - 2026-12-09

### Highlights

- New installs get Slatebox 2.17.16, the release Slatebox Cloud runs (`ghcr.io/slatebox/slatebox@sha256:1922b6ae…`,
  built and signed by GitHub from the v2.17.16 tag), in place of 2.9.1. It adds the shared library copied from
  Slatebox Cloud (`SLATEBOX_LIBRARY_SYNC`, `SLATEBOX_LIBRARY_ORIGIN`) and the install-count settings
  (`SLATEBOX_TELEMETRY`, `SLATEBOX_INSTALL_METHOD`), which a plan now knows before the image is pulled.
- An anonymous install count, on by default and said in the plan ("Sends an anonymous install count (version, OS,
  a random id). Turn off: --no-telemetry."): install started, finished (or the step that failed) and upgraded, with
  the versions, npx, the OS and processor type and a random id. No email, host name or address. Off with
  `--no-telemetry`, `SLATEBOX_TELEMETRY=0` or `DO_NOT_TRACK=1`, which also turns off the server's own weekly ping on
  an image that has it. Never sent from a git checkout. See docs/install-telemetry.md.

### Added

- **install-stats:** anonymous opt-out install count ([8b5cb995](https://github.com/Slatebox/slatebox/commit/8b5cb9954342999db4a5e5aa349bef0b76f15a1f))

### Changed

- Runs slatebox-mcp [0.22.1](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.22.1) (was 0.20.3).

### Fixed

- **copy:** US spelling sweep, builtin version words refresh, guard test ([5a8e8120](https://github.com/Slatebox/slatebox/commit/5a8e8120225ad8539d753aa351a0dc8df327b6bf))
- **slatebox:** install the signed 2.17.12 image, not 2.9.1 ([03d26fd9](https://github.com/Slatebox/slatebox/commit/03d26fd92b1587df4f1db4fee09935539e32ce6c))
- **install-stats:** export plans show the Privacy line; dev-copy installs record the count off ([a8f5ae28](https://github.com/Slatebox/slatebox/commit/a8f5ae2835fcb941ba8435da35063ce385e6ec41))
- **slatebox:** install the signed 2.17.16 image, with the install-count settings ([11c0b957](https://github.com/Slatebox/slatebox/commit/11c0b95744fbc9fad6d74f524b7c0cecf13fe14f))

## [0.5.6] - 2026-12-05

### Highlights

- New installs get Slatebox 2.9.1, the release Slatebox Cloud runs (`ghcr.io/slatebox/slatebox@sha256:f5feab3e…`,
  built and signed by GitHub from the `v2.9.1` tag), in place of 2.2.1: invite-only sign-up by default on an
  internet address, the phone app setting, courses and badges, and the exec-first MCP server. The installer
  now refuses to release while its image is more than one minor behind the app.

### Fixed

- **slatebox:** install the signed 2.9.1 image, not 2.2.1 ([4a0ef646](https://github.com/Slatebox/slatebox/commit/4a0ef646e851b7f0f38ec745f280a78a65d45c7a))

## [0.5.5] - 2026-12-04

### Changed

- Runs slatebox-mcp [0.20.3](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.20.3) (was 0.20.2).

## [0.5.4] - 2026-12-04

### Changed

- Runs slatebox-mcp [0.20.2](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.20.2) (was 0.20.1).

## [0.5.3] - 2026-12-04

### Changed

- Runs slatebox-mcp [0.20.1](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.20.1) (was 0.20.0).

## [0.5.2] - 2026-12-04

### Changed

- Runs slatebox-mcp [0.20.0](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.20.0) (was 0.19.0).

## [0.5.1] - 2026-12-04

### Changed

- Runs slatebox-mcp [0.19.0](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.19.0) (was 0.17.1).

## [0.5.0] - 2026-12-04

### Added

- **courses:** a whole public course by conversation over MCP, the CLI and the API (public courses u11) ([b755e725](https://github.com/Slatebox/slatebox/commit/b755e7258d62c40067f88ff1eeade116ab63829a))

### Changed

- Runs slatebox-mcp [0.17.1](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.17.1) (was 0.6.4).

## [0.4.1] - 2026-12-02

No user-facing changes are recorded in Conventional Commits for this release.

## [0.4.0] - 2026-12-02

### Added

- **team-addresses:** a name is never given to another account; offline addresses pause, not release ([433b03d2](https://github.com/Slatebox/slatebox/commit/433b03d2a4ada1253b8fc21fc99834f917909774))
- **installer:** phones and sign-up for your own server (S5) ([c2718f5a](https://github.com/Slatebox/slatebox/commit/c2718f5a8c824f56eccae54e96a9294d713f73c3))
- **installer:** your own Cloudflare Tunnel (S6, and the API way of S9) ([090bf468](https://github.com/Slatebox/slatebox/commit/090bf4685e38f229c450f4fdf0c9827ce9c0b135))

### Changed

- Runs slatebox-mcp [0.6.4](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.6.4) (was 0.6.3).

### Fixed

- **installer:** phone app and tunnel hints say npx slatebox under npx ([a0975222](https://github.com/Slatebox/slatebox/commit/a097522234732d35cef1e0b2e53ac7f51eff7596))

## [0.3.9] - 2026-12-02

### Fixed

- **installer:** print next commands the way the installer was run ([d9bfbd32](https://github.com/Slatebox/slatebox/commit/d9bfbd327125f8e413f4c752b99d3a276e71dd61))

## [0.3.8] - 2026-12-01

### Changed

- Runs slatebox-mcp [0.6.3](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.6.3) (was 0.6.0).

## [0.3.7] - 2026-11-30

### Changed

- Runs slatebox-mcp [0.6.0](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.6.0) (was 0.5.3).

## [0.3.6] - 2026-11-30

### Changed

- Runs slatebox-mcp [0.5.3](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.5.3) (was 0.5.2).

### Fixed

- **registration:** --no-register works, an address is confirmed by its owner, removal finishes without the local file, counts are totals ([68b34971](https://github.com/Slatebox/slatebox/commit/68b34971f2d2f220283168d2d7ee59bae05f1a70))

## [0.3.5] - 2026-11-30

### Changed

- Runs slatebox-mcp [0.5.2](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.5.2) (was 0.5.1).

## [0.3.4] - 2026-11-30

### Highlights

- Runs the slatebox-mcp that reached npm. 0.3.3 was tagged but never reached npm: it pinned
  slatebox-mcp 0.5.0, which was never published. This release has everything 0.3.3 had.

### Changed

- Runs slatebox-mcp [0.5.1](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.5.1) (was 0.5.0).

## [0.3.3] - 2026-11-30

### Highlights

- New installs get Slatebox 2.2.1 (`ghcr.io/slatebox/slatebox@sha256:4701dc66…`, built and signed by GitHub
  from the `v2.2.1` tag): per-team single sign-on, SCIM 2.0 at `/scim/v2` and the activity log, whose
  retention `SLATEBOX_AUDIT_RETENTION_DAYS` sets.

- Optional registration. At the end of `npx slatebox install`, a person at the terminal is asked once
  for an email and a company; Enter skips, and skipping is the default. `--register <email>`,
  `--register-company <name>` and `--no-register` answer ahead, on the command line only.
  `slatebox register` registers later, and `slatebox register --off` removes it. It sends the email,
  the company, the installer version, how it was installed, the computer's operating system and
  processor type, the install size and a random install id, once, and again only at `slatebox
  upgrade`. The server never sends anything.

### Added

- **enterprise:** per-team single sign-on, SCIM 2.0 and a tamper-evident activity log ([3e5f7611](https://github.com/Slatebox/slatebox/commit/3e5f7611ef90795c5f0718a009010c618a7b35c0))
- **installs:** opt-in install registration (installer, Cloud, Admin › Registration) ([36c4d518](https://github.com/Slatebox/slatebox/commit/36c4d518b12af8774344494e5fcf376bd869a28a))
- **installs:** the wizard asks the registration after the first admin; Ctrl-C skips it ([375ed84e](https://github.com/Slatebox/slatebox/commit/375ed84e3ba7627f368e17dd1946e0ff2d02b2e8))

### Changed

- Runs slatebox-mcp [0.5.0](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.5.0) (was 0.4.1).

## [0.3.2] - 2026-11-27

### Highlights

- New installs get Slatebox 2.1.4 (`ghcr.io/slatebox/slatebox@sha256:0094cd5d…`, built and signed by GitHub
  from the `v2.1.4` tag): integrations free with no key, About you and the interview, start-page tiles,
  passkeys, voice (once a voice model is set up) and room-bound live-collaboration tokens.

## [0.3.1] - 2026-11-26

### Highlights

- New installs get Slatebox 2.1.2 (`ghcr.io/slatebox/slatebox@sha256:8c469149…`, built and signed by
  GitHub from the `v2.1.2` tag).
- Automatic updates work on a Mac whose Docker is Colima: the host updater no longer looks for
  the Docker VM's socket on the Mac itself (only Docker Desktop and OrbStack put one there). On
  Linux the socket is mounted with `--mount`, which stops instead of making a folder when it is
  missing.
- The host's checks run before an attempt is started, and an updater Docker could not start at
  all is reported as failed at once, instead of showing as running in Admin › Updates for two
  hours. An updater still running from an earlier run is left to finish.
- After an update or a rollback, `updater.sh` is written again by the version now running (from
  `updates/host-script.json`, checked with `sh -n` first, the one before kept as
  `updater.sh.prev`), so fixes to the host updater arrive with each release (2.1.2 on). A server
  whose host updater was set up before this (installer 0.3.0, never on npm) gets it by running
  `npx slatebox updates enable` once.

### Fixed

- **installer:** a wait that is still waiting keeps the process alive ([55554580](https://github.com/Slatebox/slatebox/commit/55554580ed191ad093f7018b0723de1468523e89))
- **updates:** the host updater works with Colima, never strands an attempt, and is rewritten by each release ([c47cfded](https://github.com/Slatebox/slatebox/commit/c47cfded526506aa3d99dd10c7f92d3c98bc31b1))

## [0.3.0] - 2026-11-25

### Added

- **updates:** automatic updates for self-hosted Slatebox: `slatebox install` and `slatebox upgrade` set up a host
  updater (a launchd agent, systemd timer or cron line every five minutes) on an image that has
  `slatebox updates` (2.1.0 on). It applies only a release signed by Slatebox, pulled by its digest,
  through the same backup, health check and rollback as `slatebox upgrade`; when to apply is set in
  Admin › Updates. New: `slatebox updates [enable | disable | check | apply | auto on|off | run]`
  (also `slatebox update`), `--no-auto-updates`. `slatebox uninstall` removes the updater.
  `slatebox upgrade` refuses while an automatic update runs.
- **installer:** a wizard in the terminal. Questions, answers, the plan and the setup link are
  in the terminal's own text color (bold where it matters), so they read on light and dark
  backgrounds; Slatebox gold (dark), deep green (light) or mid tones (not known) mark the
  pointer, steps and tags. The background comes from `SLATEBOX_THEME=light|dark`, `COLORFGBG`,
  or the terminal's answer to a background query. The machine
  check runs first and shows one row per check (Docker, processor, disk, port; `r` checks
  again). Six short sections follow (where, address, admin, agents, sign-in, review),
  answered with the arrow keys, numbers and Enter, and each answer folds into one line. A
  taken team address offers the free ones to pick. One question takes the usual settings
  for backups, size and mail (exactly what `--yes` would choose). The review shows the plan
  in a box, with Install, Change a section… (asks that section again) or Cancel, and `d` for
  every file and command; on a server or a cluster Cancel is highlighted, as before. Each
  install step is a spinner row that settles into its result and time, and the end shows
  where Slatebox runs and the one-time setup link, never wrapped (a link the terminal can
  open, where it supports one). Ctrl-C stops at any question and changes nothing (exit 7),
  and the terminal is always given back.
- **installer:** `--plain` (or `SLATEBOX_PLAIN=1`) keeps the line-by-line questions, for
  screen readers and simple terminals. They are also used with `TERM=dumb`, in CI, without
  raw mode, or under 60 columns, and they are the same, byte for byte, as in 0.2.3.
  `NO_COLOR` and `FORCE_COLOR` are honored.
- **installer:** dependencies: `@clack/core` is pinned to exactly 1.6.0 (as `slatebox-mcp` is
  to its version). Its own four small dependencies (fast-string-width, fast-string-truncated-width,
  fast-wrap-ansi, sisteransi; all MIT, no install scripts) keep the caret ranges `@clack/core`
  publishes, so `npx slatebox` resolves the newest within those ranges, as it already does for
  `slatebox-mcp`'s `@modelcontextprotocol/sdk`. No `npm-shrinkwrap.json` is shipped.
- **installer:** after "Slatebox is running", the wizard continues with the first admin:
  **Create the admin account now** (recommended) asks name, email (the admin email given
  earlier), team name and the password twice (hidden, with a strength check) and sends them to
  the server's own one-time setup endpoint (`POST /setup/<token>`, the form the setup link
  opens; no new server path), over this computer's port or the link's address. The link is
  single use and stops working once the admin exists. **I'll use the setup link** shows the
  link with a QR code and waits up to 10 minutes (polling the setup state) for the admin to be
  created; Enter stops waiting and keeps the link. With single sign-on only, the link is kept.
- **installer:** plain prompts (`--plain` and friends) ask one optional question after the
  closing lines, only at a terminal: "Create the admin account here in the terminal now?".
  `--yes` and `--json` are unchanged (no question; the JSON events are the same).
- **installer:** where no browser can open (an SSH session, Linux with no `DISPLAY` or
  `WAYLAND_DISPLAY`, a container, CI) the device sign-in and the setup link are not offered to a
  browser: "No browser here (this is an SSH session). Open this on any device:" with the link
  (an OSC 8 link where the terminal supports one) and, in the wizard, a QR code (half blocks,
  black on white; ASCII without Unicode). An opener that is missing, exits non-zero or errors
  says so and shows the same. `--plain --qr` adds the QR code to plain output.
- **installer:** the QR encoder is vendored (uqr 0.1.3, MIT, pure JavaScript) in
  `src/vendor/qrcode.mjs`; the package still has two dependencies.
- **installer:** a setup link or sign-in page on `localhost` / `127.0.0.1` / `::1`, with no
  browser here, says "This link opens only on this computer:" instead of "Open this on any
  device:", gives the `ssh -L <port>:localhost:<port> <user>@<server>` tunnel (the server
  address from `SSH_CONNECTION`) and shows no QR code; the wizard's "I'll use the setup link"
  hint says so too.
- **installer:** plain closing lines with no browser here say so before the setup link ("No
  browser here (...). Open this on any device:"), and `--qr` adds a QR code for the setup link
  there (it was only on the device sign-in page). Runs where a browser can open (every golden
  transcript) are unchanged.

### Changed

- **image:** installs Slatebox 2.1.0 (`ghcr.io/slatebox/slatebox:2.1.0`), the first self-host image built,
  smoke-tested and signed by GitHub from a release tag (cosign keyless, with build provenance); its
  version is the app's version. It adds `slatebox updates`, so new installs get automatic updates.

- The wizard's key handling is `@clack/core` 1.6.0 (pinned exactly; about 56 kB), loaded only
  for a wizard run: `--version`, `--json`, `--yes`, agents, pipes and CI never load it.
- `--json`, `--yes`, a run with nobody to ask (exit 3), the answers file, flags and exit codes
  are unchanged.
- `create-slatebox` 0.1.4 installs `slatebox` 0.3.0.
- **installer:** golden QR snapshot `setup-link.color.txt` follows the new colored look.
- **installer:** golden transcript `plain-team-taken.stderr.txt` gains one line, the optional
  first-admin question (no answer left in that scenario, so the printed link stays as it is).
  The scenario sets `DISPLAY` (a Linux desktop), so its browser question is asked as before.
- **updates:** golden transcripts `plain-local`, `plain-team-taken`, `yes` and `json` gain one
  line (one `updates` warn event in `--json`): their test image has no `slatebox updates`, so the
  install says no host updater was set up and how to get one. Nothing else in them changes.

### Fixed

- **installer:** Esc or Ctrl-C at a first-admin question (First admin, Name, Email, Team,
  Password) no longer reports a finished install as "Canceled. Nothing was changed." with exit
  7: it ends that step only, keeps the setup link (shown in its box if it was not yet), draws
  the closing lines (the secrets warning, the install record, next steps) and exits 0. Ctrl-C
  between those questions (while the account is being created) does the same, abandoning the
  request in flight, instead of "Run slatebox install again to finish". Plain prompts: the
  input ending or a cancel at any first-admin question leaves the printed link, exits 0 and
  still runs `--show-secrets`; a password question at the end of piped input no longer asks
  again forever.
- **installer:** the wait for the admin is bounded: each check (the setup page first, a cheap
  GET; the image's own `setup-link --check` through docker or kubectl exec only when no page
  answers) is given up on after 10 seconds and raced against Enter and the 10-minute
  deadline, so a hung exec no longer holds the wait (and Enter) for up to 15 minutes, and the
  container no longer starts a process every 3 seconds.
- **installer:** the colored QR code draws every cell as an upper half block in the top
  module's color on the bottom module's color, so terminals that add line spacing below the
  glyph no longer show light gaps across it (they made the code unreadable to scanners), and
  the wizard uses full cells (backgrounds only, which no line spacing breaks) when the
  terminal has the rows. Terminals that add spacing above the glyph can still show gaps in the
  half-block look; without color the code is drawn in the terminal's own colors (inverted on
  a light terminal).
- **installer:** `CI=false`, `CI=0`, `CI=no` and `CI=off` no longer count as a CI run (a browser
  is offered again).

## [0.2.3] - 2026-11-25

### Changed

- The installer still installs the self-host image 0.2.2.

### Fixed

- **installer:** slatebox 0.2.3 checks the target first and runs Slatebox with plain docker run ([257c75f6](https://github.com/Slatebox/slatebox/commit/257c75f6e218426869d8f4c9ab72640584c694fb))

## [0.2.2] - 2026-11-25

### Changed

- `slatebox status` gains the single sign-on check line ([16a9b247](https://github.com/Slatebox/slatebox/commit/16a9b2473446bf56abff956093c1905cefb3c080)).
- Installs the self-host image 0.2.2, pinned by digest ([2f939cf0](https://github.com/Slatebox/slatebox/commit/2f939cf052a5e230b48ffeade5be6ee8867bb5dd)).

### Fixed

- **sso:** SSO accounts join the setup team as members (SSO slice 1) ([e0fad6dc](https://github.com/Slatebox/slatebox/commit/e0fad6dc732a77f5f70f65c3377b17a78b46b40f))

## [0.2.1] - 2026-11-25

### Fixed

- **installer:** 0.2.1 fixes from the published-installer end-to-end run ([08dfa231](https://github.com/Slatebox/slatebox/commit/08dfa2314e2a95e686b5008e4186a85c68fac50f))

## [0.2.0] - 2026-11-25

### Changed

- Installs the self-host image 0.2.1, pinned by digest ([c9bbdbd9](https://github.com/Slatebox/slatebox/commit/c9bbdbd91d6cc94163daac3587413dfd9e4a1261), [e8ad57b2](https://github.com/Slatebox/slatebox/commit/e8ad57b2dc907df9870fbafc9c72814b6f6afd2d)).

### Added

- **cli:** one slatebox command with team addresses; slatebox-mcp keeps only its own bin ([a311547d](https://github.com/Slatebox/slatebox/commit/a311547d9c073785b8e2daa0f292af8c2fa2e33d))
- **cli:** print the one-time setup link at the end of an install; slatebox setup-link ([9acdeb23](https://github.com/Slatebox/slatebox/commit/9acdeb238a76440b688c6214a21e7a6aa70ffbfb))
- **cli:** slatebox migrate --to cloud / import --from cloud move a team either way ([3fb66f2e](https://github.com/Slatebox/slatebox/commit/3fb66f2eb7f23bc74d09d7d94f5c4ab4e3c2046a))
- **cli:** moves ask once to invite (yes at a terminal), offer to delete the archive, say "update that server" ([cffefa63](https://github.com/Slatebox/slatebox/commit/cffefa63b5e5cf01eca1ae2a458f35dd216bd39f))

### Fixed

- **cli:** ask before opening the browser for the sign-in; interactive address tests ([973c3926](https://github.com/Slatebox/slatebox/commit/973c3926decc4df75caeebbcc1cef782208dc296))
- **image:** keep cloudflared beside the other third-party programs; read /self's claim ([28f7ad5c](https://github.com/Slatebox/slatebox/commit/28f7ad5c48866c93a91c56a53ee9e44488345a1d))
- **cli:** say plainly when Cloudflare refused the tunnel; no duplicate first-account line ([d9b06171](https://github.com/Slatebox/slatebox/commit/d9b06171281efa0fdd4fa6767175aa5f7e06471d))
- **cli:** e2e- names skip the signed-out availability check ([0e61393f](https://github.com/Slatebox/slatebox/commit/0e61393f81fccffa81c6403d900881faa3e666d1))
- **cli:** no personal-token shortcut for team addresses; MCP exec hint test names the bin it ran ([1aad6f64](https://github.com/Slatebox/slatebox/commit/1aad6f640bf34a37132f7efb86808e8a9b4f7811))
- **cli:** a re-run that changes nothing still says the server waits for its first admin ([ee3d19b7](https://github.com/Slatebox/slatebox/commit/ee3d19b73520f7d6e6eb31389b81cf9da58947b3))

## [0.1.0] - 2026-11-24

First release of `npx slatebox`. Installs the self-host image 0.1.0, pinned by digest ([0e56c752](https://github.com/Slatebox/slatebox/commit/0e56c75298874996b41b6a8d6027d165e7048075)).

### Added

- **install:** npx slatebox, the guided installer, and the install_slatebox prompt ([bde42bfe](https://github.com/Slatebox/slatebox/commit/bde42bfe7d8dc69dd50d8c66500fe6be8f66b5fd))

### Fixed

- **install:** commit the settings modules; install_slatebox off until npm publish; publish needs a digest pin ([83605135](https://github.com/Slatebox/slatebox/commit/83605135c5bbe72957088fcd2038387f3aa92239))
- **install:** slatebox ai test forces the ping tool, as the image's ai check and the integration fixture do ([190ac8bd](https://github.com/Slatebox/slatebox/commit/190ac8bdc419a1917679c5d4be8fd79294055dc5))
- **create-slatebox:** exact slatebox dependency and a publish check (round-2 review nit 10) ([edc1d813](https://github.com/Slatebox/slatebox/commit/edc1d8139a7261362561129ec781292e25e5229e))

_Not tagged:_ `0.0.0-stage` (2026-11-24) only reserved the package name on npm.

[Unreleased]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.39...HEAD
[0.9.39]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.38...slatebox%400.9.39
[0.9.38]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.37...slatebox%400.9.38
[0.9.37]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.36...slatebox%400.9.37
[0.9.36]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.35...slatebox%400.9.36
[0.9.35]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.34...slatebox%400.9.35
[0.9.34]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.33...slatebox%400.9.34
[0.9.33]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.32...slatebox%400.9.33
[0.9.32]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.31...slatebox%400.9.32
[0.9.31]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.30...slatebox%400.9.31
[0.9.30]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.29...slatebox%400.9.30
[0.9.29]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.28...slatebox%400.9.29
[0.9.28]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.27...slatebox%400.9.28
[0.9.27]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.26...slatebox%400.9.27
[0.9.26]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.25...slatebox%400.9.26
[0.9.25]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.24...slatebox%400.9.25
[0.9.24]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.23...slatebox%400.9.24
[0.9.23]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.22...slatebox%400.9.23
[0.9.22]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.21...slatebox%400.9.22
[0.9.21]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.20...slatebox%400.9.21
[0.9.20]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.19...slatebox%400.9.20
[0.9.19]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.18...slatebox%400.9.19
[0.9.18]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.17...slatebox%400.9.18
[0.9.17]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.16...slatebox%400.9.17
[0.9.16]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.15...slatebox%400.9.16
[0.9.15]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.14...slatebox%400.9.15
[0.9.14]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.13...slatebox%400.9.14
[0.9.13]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.12...slatebox%400.9.13
[0.9.12]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.11...slatebox%400.9.12
[0.9.11]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.10...slatebox%400.9.11
[0.9.10]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.9...slatebox%400.9.10
[0.9.9]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.8...slatebox%400.9.9
[0.9.8]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.7...slatebox%400.9.8
[0.9.7]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.6...slatebox%400.9.7
[0.9.6]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.5...slatebox%400.9.6
[0.9.5]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.4...slatebox%400.9.5
[0.9.4]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.3...slatebox%400.9.4
[0.9.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.2...slatebox%400.9.3
[0.9.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.1...slatebox%400.9.2
[0.9.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.9.0...slatebox%400.9.1
[0.9.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.13...slatebox%400.9.0
[0.8.13]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.12...slatebox%400.8.13
[0.8.12]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.11...slatebox%400.8.12
[0.8.11]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.10...slatebox%400.8.11
[0.8.10]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.9...slatebox%400.8.10
[0.8.9]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.8...slatebox%400.8.9
[0.8.8]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.7...slatebox%400.8.8
[0.8.7]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.6...slatebox%400.8.7
[0.8.6]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.5...slatebox%400.8.6
[0.8.5]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.4...slatebox%400.8.5
[0.8.4]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.3...slatebox%400.8.4
[0.8.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.2...slatebox%400.8.3
[0.8.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.1...slatebox%400.8.2
[0.8.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.8.0...slatebox%400.8.1
[0.8.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.18...slatebox%400.8.0
[0.7.18]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.17...slatebox%400.7.18
[0.7.17]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.16...slatebox%400.7.17
[0.7.16]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.15...slatebox%400.7.16
[0.7.15]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.14...slatebox%400.7.15
[0.7.14]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.13...slatebox%400.7.14
[0.7.13]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.12...slatebox%400.7.13
[0.7.12]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.11...slatebox%400.7.12
[0.7.11]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.10...slatebox%400.7.11
[0.7.10]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.9...slatebox%400.7.10
[0.7.9]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.8...slatebox%400.7.9
[0.7.8]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.7...slatebox%400.7.8
[0.7.7]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.6...slatebox%400.7.7
[0.7.6]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.5...slatebox%400.7.6
[0.7.5]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.4...slatebox%400.7.5
[0.7.4]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.3...slatebox%400.7.4
[0.7.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.2...slatebox%400.7.3
[0.7.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.1...slatebox%400.7.2
[0.7.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.7.0...slatebox%400.7.1
[0.7.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.6.0...slatebox%400.7.0
[0.6.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.6...slatebox%400.6.0
[0.5.6]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.5...slatebox%400.5.6
[0.5.5]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.4...slatebox%400.5.5
[0.5.4]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.3...slatebox%400.5.4
[0.5.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.2...slatebox%400.5.3
[0.5.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.1...slatebox%400.5.2
[0.5.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.5.0...slatebox%400.5.1
[0.5.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.4.1...slatebox%400.5.0
[0.4.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.4.0...slatebox%400.4.1
[0.4.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.9...slatebox%400.4.0
[0.3.9]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.8...slatebox%400.3.9
[0.3.8]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.7...slatebox%400.3.8
[0.3.7]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.6...slatebox%400.3.7
[0.3.6]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.5...slatebox%400.3.6
[0.3.5]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.4...slatebox%400.3.5
[0.3.4]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.3...slatebox%400.3.4
[0.3.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.2...slatebox%400.3.3
[0.3.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.1...slatebox%400.3.2
[0.3.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.3.0...slatebox%400.3.1
[0.2.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.2.2...slatebox%400.2.3
[0.2.2]: https://github.com/Slatebox/slatebox/compare/slatebox%400.2.1...slatebox%400.2.2
[0.2.1]: https://github.com/Slatebox/slatebox/compare/slatebox%400.2.0...slatebox%400.2.1
[0.2.0]: https://github.com/Slatebox/slatebox/compare/slatebox%400.1.0...slatebox%400.2.0
[0.1.0]: https://github.com/Slatebox/slatebox/releases/tag/slatebox%400.1.0
