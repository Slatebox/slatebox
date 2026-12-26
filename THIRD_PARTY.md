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
| [Simple Icons](https://simpleicons.org) 16.39.0 | The product icons Living architecture draws for MongoDB, Docker, GitHub Actions and Caddy (`architecture/brand-icons.mjs`, written by `scripts/architecture-brand-icons.mjs`, which writes only the icons Simple Icons gives under CC0); each slate credits them in its legend. The names and logos stay their owners' trademarks, used only to name each product (Docker: [media resources](https://www.docker.com/company/newsroom/media-resources/)). Keycloak's icon is not used: Simple Icons marks it with its own license (the Linux Foundation's trademark terms), not CC0, so Keycloak keeps its role's public domain icon. | CC0 1.0 |

The cloud pack is vendor-neutral. It names AWS, Azure and Google Cloud services only as search words,
so "lambda" or "cosmos db" finds the right shape. It holds no vendor logo, icon or artwork.

## Vendor icon sets (owner sign-off 2026-12-01)

The owner approved adding the official vendor cloud icon sets on 2026-12-01, subject to each set's
terms. That day the owner also chose the source for AWS and for Google Cloud, because the vendors'
own download pages grant no redistribution. The terms of every set were read on 2026-12-01.

The files are kept exactly as downloaded, each set in its own folder under
`web/app/private/vendor-icons/`. They are served unchanged at `/sbimages/icons/<pack>/<key>.<svg|png>`
(`web/app/server/vendor-icons.js`), shown as a note's picture, and never redrawn, cropped or
recolored. `web/app/imports/api/common/vendor-icons/manifest.mjs` is written from the files by
`scripts/vendor-icon-manifest.mjs`, and it records the first 16 hex digits of each file's SHA-256. The
in-app credits page is at `/credits`.

**These icon files are not under the MIT License.** Each set keeps the terms below. Anyone who reuses
these files must follow those terms.

| Set | Folder | Source and version | Terms |
| --- | --- | --- | --- |
| AWS Architecture Icons, © Amazon Web Services, Inc. or its affiliates, as published in AWS's own **AWS Icons for PlantUML** package | `web/app/private/vendor-icons/aws/`: the package's `dist/**/*.png` (872 icons), its `LICENSE` (CC BY-ND 2.0) and its `README.md`. No `.puml` or other code is copied. | <https://github.com/awslabs/aws-icons-for-plantuml>, commit `e26e2c05daf8b6bc4c764669fc2be04c314ccb8c`, downloaded 2026-12-01 | The package README says: "The icons provided in this package are made available to you under the terms of the CC-BY-ND 2.0 license, available in the `LICENSE` file." Slatebox redistributes the icons verbatim, with the credit "AWS Architecture Icon, © Amazon Web Services, Inc. or its affiliates, from AWS Icons for PlantUML, CC BY-ND 2.0". The license text is kept beside the icons, and no derivative is made. The aws.amazon.com download itself is not used, because its terms grant no redistribution. |
| Azure Architecture Icons (Azure Public Service Icons V25), © Microsoft Corporation | `web/app/private/vendor-icons/azure/`: 646 icons. The archive's `Microsoft_Terms_of_Use.pdf` and `Azure_Icons_FAQ.pdf` are kept beside them. | <https://learn.microsoft.com/en-us/azure/architecture/icons/>, `Azure_Public_Service_Icons_V25.zip`, SHA-256 `f293d99252b3638557dd08ccbff9f2529083473d39b373fb2af29a7200351339`, downloaded 2026-12-01 | Microsoft's icon terms say: "Microsoft permits the use of these icons in architectural diagrams, training materials, or documentation. You may copy, distribute, and display the icons only for the permitted use unless granted explicit permission by Microsoft. Microsoft reserves all other rights." Don't crop, flip, rotate, distort or change an icon. Don't use an icon to represent your own product or service. Put the product name near the icon. |
| Google Cloud product icons, © Google LLC, as Google publishes them in its own repository | `web/app/private/vendor-icons/gcp/`: `infra/google-cloud-icons/*.svg` (216 icons) and the repository's `LICENSE` (Apache-2.0). | <https://github.com/GoogleCloudPlatform/terraform-dynamic-javascript-webapp>, commit `212c4766d8ea6aa6fb630d6fa212db6bf2d5a41a`, downloaded 2026-12-01 | The Apache License 2.0 covers Google's repository, and the icons are part of it. Slatebox keeps the license text beside the icons and changes nothing. Apache-2.0 grants no trademark rights (section 6), so Google's product names are used only to say which service a part is. These are Google's two-tone product icons. cloud.google.com/icons publishes newer icons but states no license, so its download is not used. As extra cover, a Google brand permission request has been drafted for the owner to send; until Google answers, the Apache-2.0 grant above is what Slatebox relies on. |
| Kubernetes Icons Set, © The Kubernetes Authors | `web/app/private/vendor-icons/kubernetes/`: `icons/svg/`, the set's `icons/README.md` and the repository's Apache-2.0 `LICENSE`. 40 icons are used. The `ca` icon is left out because the set doesn't say what it shows. | <https://github.com/kubernetes/community/tree/master/icons>, commit `8d2d0bdc728290267aec0467cb5a0a46acba20a9`, downloaded 2026-12-01 | The README says: "licensed under a choice of either Apache-2.0 or CC-BY-4.0". Slatebox uses the set under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), unchanged, with the credit "Kubernetes Icons Set, © The Kubernetes Authors, CC BY 4.0". |

Each icon carries its credit and license in its metadata (`search_icons`, `list_shapes`). The legend
of a Living architecture slate credits every set it shows.

Trademark notices (also on `/credits`, and in the legend of any Living architecture slate that shows
these icons):

- Amazon Web Services, AWS and the names of AWS services are trademarks of Amazon.com, Inc. or its
  affiliates. Slatebox is not affiliated with, sponsored by or endorsed by Amazon Web Services.
- Microsoft, Azure and the names of Azure products are trademarks of the Microsoft group of companies.
  Slatebox is not affiliated with, sponsored by or endorsed by Microsoft.
- Google Cloud and the names of Google Cloud products are trademarks of Google LLC. Slatebox is not
  affiliated with, sponsored by or endorsed by Google.
- Kubernetes is a registered trademark of The Linux Foundation. Use of it as a trademark is subject to
  The Linux Foundation's Trademark Usage Guidelines (<https://www.linuxfoundation.org/trademark-usage/>).

## School domains (free Slatebox Pro for teachers and staff)

`web/app/server/education/data/` holds the lists the educator check reads
(`web/app/server/education/domains.mjs`). `scripts/build-academic-domains.mjs` writes both files, and
`scripts/education-domains.test.mjs` checks them.

| Source | What | Terms |
| --- | --- | --- |
| [JetBrains swot](https://github.com/JetBrains/swot), commit `f61c599718b12ab746fb56b5cbce955273d4171a` | `academic-domains.json`: swot's school domains and academic suffixes, minus its stoplist and abused list (kept beside them, never treated as academic). | MIT License. Copyright (c) 2013 Lee Reilly. The license is kept with the copied lists' notice here: permission is granted, free of charge, to use, copy, modify, merge, publish, distribute, sublicense and sell copies, provided the copyright notice and this permission notice are included in all copies or substantial portions; the lists are provided "as is", without warranty of any kind. |
| [NCES Common Core of Data](https://nces.ed.gov/ccd/), local education agency directory 2023-24 (`ccd_lea_029_2324_w_1a_073124`) | `k12-districts.json`: the website hosts of US public school districts, one district per host, without hosted site builders, government hosts or mail providers. | Public domain (a work of the US government) |

## Cut out a photo

The browser files behind a photo note's **Cut out**. They are not in git: `scripts/cutout-files.mjs` fetches them, checks
each against the SHA-256 in `web/app/imports/api/common/design/cutout-files.mjs`, and puts these licenses beside them.
The licenses were read on 2026-12-21.

| Source | What | Terms |
| --- | --- | --- |
| [BiRefNet lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite) at `2ae66b9b0d60c56f52edeb37328a1fa5e425bfcc`, `model.safetensors` (177,634,392 bytes, SHA-256 `4417d89795250e698c3cb0ae8df15743810065f646f48a694fdfa7ca052d0815`) | The weights in `gpu-1024.bin` and `cpu-512.bin`, rounded to 8 bits by `scripts/cutout-model/export.py`. | MIT, (c) 2024 ZhengPeng ([license](https://github.com/ZhengPeng7/BiRefNet/blob/2713d1293ce8a923d5878f1f30177b78770bf24c/LICENSE)). The project's README says the released weights may be used commercially. It also says some of the photo sets it was trained on are for research only, and that this does not bind users of the weights. That is its authors' view. |
| [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web) 1.31.1 | The six `ort` files that run it, unchanged. | MIT, (c) Microsoft Corporation, with the notices of the parts it holds (`onnxruntime.ThirdPartyNotices.txt`) |
