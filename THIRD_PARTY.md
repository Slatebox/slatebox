# Third-party shapes and icons

This file lists where the ready-made shapes and icons in Slatebox come from, and the terms they come
under. Software dependencies keep their own licenses (see each package, and
`self-host/licenses/` for the self-host image).

## Technical shape packs

`web/app/imports/api/common/shape-packs.mjs` holds the cloud architecture, Kubernetes, UML, entity
relationship (ERD), BPMN and sequence diagram packs. `scripts/shape-packs.test.mjs` checks that every
outline in them comes from one of the sources below.

| Source | What | Terms |
| --- | --- | --- |
| Slatebox | Every outline in the Kubernetes, UML, ERD, BPMN and sequence packs, and the cloud pack's shapes. Drawn for Slatebox from plain geometry (boxes, circles, diamonds, a seven-sided badge, a person). | MIT, like the rest of the app (`LICENSE`) |
| Living architecture outlines (`architecture/roles.mjs` `OUTLINES`) | The cylinder, disk, bucket, pipe, cloud, gateway, oval, octagon, pentagon and hexagon outlines. Drawn for Slatebox. | MIT |
| [Noun Project](https://thenounproject.com) | The cloud pack's icons: the public domain icons Living architecture already draws with (`architecture/role-icons.mjs`, written by `scripts/architecture-role-icons.mjs`). Each one keeps its creator's credit and link, and the style bar shows it. | Public domain (CC0). A credit is not required, but we give one |

The cloud pack is vendor-neutral. It names AWS, Azure and Google Cloud services only as search words,
so "lambda" or "cosmos db" finds the right shape. It holds no vendor logo, icon or artwork.

## Not included (owner sign-off needed)

These sets are not in Slatebox. Each one needs the owner to sign off its licence first:

- AWS Architecture Icons: AWS's own terms for architecture diagrams, not an open source license.
- Azure architecture icons: Microsoft's own terms of use.
- Google Cloud icons: Google's own brand terms.
- The Kubernetes project's icons (`kubernetes/community`, `icons/`): check the license that covers
  that folder, and the Linux Foundation trademark rules for the logo.

Before any of these goes into a pack, record its license, its source URL and the version used here.
