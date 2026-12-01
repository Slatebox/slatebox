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

## Vendor icon sets (owner sign-off 2026-12-01)

The owner approved adding the official vendor cloud icon sets on 2026-12-01, subject to each set's
terms. Each set was downloaded from its owner's own site, and its terms were read that day. The files
are kept exactly as downloaded, each set in its own folder under `web/app/private/vendor-icons/`. They
are served unchanged at `/sbimages/icons/<pack>/<key>.svg` (`web/app/server/vendor-icons.js`), shown
as a note's picture, and never redrawn, cropped or recolored.
`web/app/imports/api/common/vendor-icons/manifest.mjs` is written from the files by
`scripts/vendor-icon-manifest.mjs`, and records the first 16 hex digits of each file's SHA-256. The
in-app credits page is at `/credits`.

**These icon files are not under the MIT License.** Each set keeps the terms below. Anyone who reuses
these files must follow those terms.

| Set | Folder | Source and version | Terms |
| --- | --- | --- | --- |
| Azure Architecture Icons (Azure Public Service Icons V25), © Microsoft Corporation | `web/app/private/vendor-icons/azure/` (646 icons; the archive's `Microsoft_Terms_of_Use.pdf` and `Azure_Icons_FAQ.pdf` are kept beside them) | <https://learn.microsoft.com/en-us/azure/architecture/icons/>, `Azure_Public_Service_Icons_V25.zip`, SHA-256 `f293d99252b3638557dd08ccbff9f2529083473d39b373fb2af29a7200351339`, downloaded 2026-12-01 | Microsoft's icon terms: "Microsoft permits the use of these icons in architectural diagrams, training materials, or documentation. You may copy, distribute, and display the icons only for the permitted use unless granted explicit permission by Microsoft. Microsoft reserves all other rights." Don't crop, flip or rotate the icons. Don't distort or change their shape. Don't use them to represent your own product or service. Put the product name near the icon. |
| Kubernetes Icons Set, © The Kubernetes Authors | `web/app/private/vendor-icons/kubernetes/` (`icons/svg/`, the set's `icons/README.md`, and the repository's Apache-2.0 `LICENSE`; 40 icons are used, and the `ca` icon is left out because the set doesn't say what it shows) | <https://github.com/kubernetes/community/tree/master/icons>, commit `8d2d0bdc728290267aec0467cb5a0a46acba20a9`, downloaded 2026-12-01 | The README says: "licensed under a choice of either Apache-2.0 or CC-BY-4.0". Slatebox uses the set under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), unchanged, with the credit "Kubernetes Icons Set, © The Kubernetes Authors, CC BY 4.0". Each icon carries the credit in its metadata, and a slate legend shows it. |

Trademark notices (also on `/credits`, and in the legend of any Living architecture slate that shows
these icons):

- Microsoft, Azure and the names of Azure products are trademarks of the Microsoft group of companies.
  Slatebox is not affiliated with, sponsored by or endorsed by Microsoft.
- Kubernetes is a registered trademark of The Linux Foundation. Use of it as a trademark is subject to
  The Linux Foundation's Trademark Usage Guidelines (<https://www.linuxfoundation.org/trademark-usage/>).

## Not included (terms do not allow redistribution)

These sets were read on 2026-12-01 and are **not** in Slatebox. Their services still map to roles
(`vendor-icons/services.mjs`), and the vendor-neutral cloud pack draws them.

- AWS Architecture Icons (<https://aws.amazon.com/architecture/icons/>). The page says: "We allow
  customers and partners to use these toolkits and assets to create architecture diagrams" and "You
  can also put icons in materials like whitepapers, presentations, data sheets, and posters". The
  footer says "All rights reserved". The AWS Site Terms grant only "a limited license to access and
  make personal use", with no downloading, copying or commercial use without written consent. Nothing
  grants redistribution of the set in an open-source repository or a self-hosted image. To add the
  set, use AWS's CC BY-ND 2.0 grant in
  [awslabs/aws-icons-for-plantuml](https://github.com/awslabs/aws-icons-for-plantuml), or get AWS's
  written consent. Either needs an owner decision.
- Google Cloud icons (<https://cloud.google.com/icons>). The page offers the icons "for your
  diagrams, technical documentation, and more" but states no license, and its guide PDF is marked
  "Proprietary & Confidential". Google's Brand Terms require Google's express approval before its
  brand features are used. Nothing grants redistribution. To add the set, send Google a brand
  permission request.
