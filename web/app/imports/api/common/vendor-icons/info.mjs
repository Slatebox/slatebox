// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// (This file is MIT. The icons it describes are not: each set keeps its owner's terms, below.)
//
// The vendor icon sets Slatebox carries, said once: who made each set, its terms, where it came
// from, the credit to show with an icon, and the trademark notice its owner asks for. Small and
// plain, so the style bar, the credits page (/credits) and the server read it without loading the
// icon list itself (index.mjs, loaded when someone opens a set).
//
// License review (owner sign-off 2026-12-01, the terms read that day):
//   - Azure: Microsoft's icon terms permit the icons in architectural diagrams, training materials
//     and documentation, and to "copy, distribute, and display the icons only for the permitted
//     use". Not to be cropped, flipped, rotated, distorted or changed; not to stand for another
//     product; the product name should sit near the icon.
//   - Kubernetes: the Kubernetes Icons Set is Apache-2.0 or CC BY 4.0, at the user's choice; we use
//     it under CC BY 4.0 with its credit (and keep the Apache-2.0 text beside it).
//   - AWS Architecture Icons and Google Cloud icons are NOT carried: their published terms allow
//     using them to draw diagrams but give no right to redistribute the set in an open-source
//     repository or a self-hosted image (THIRD_PARTY.md). Their services still map to roles
//     (services.mjs), drawn with the vendor-neutral cloud pack.

/** Where an icon file is served: the app's own image path (an add_nodes photo may name it). */
export const VENDOR_ICON_BASE = '/sbimages/icons'

export const VENDOR_PACK_INFO = Object.freeze([
  Object.freeze({
    id: 'azure-icons',
    vendor: 'azure',
    name: 'Azure icons',
    describe: 'Microsoft Azure architecture icons: the official service icons, as Microsoft draws them.',
    owner: 'Microsoft Corporation',
    setName: 'Azure Architecture Icons (Azure Public Service Icons V25)',
    license: 'Microsoft Azure icon terms',
    licenseUrl: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
    sourceUrl: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
    terms: 'Microsoft permits the use of these icons in architectural diagrams, training materials, or documentation. You may copy, distribute, and display the icons only for the permitted use unless granted explicit permission by Microsoft. Microsoft reserves all other rights.',
    rules: Object.freeze([
      'Use the icons to show how Azure products work together, as they appear in Azure.',
      'Put the product name near the icon.',
      'Do not crop, flip, rotate, distort or change an icon.',
      'Do not use an Azure icon to stand for your own product or service.',
    ]),
    credit: 'Microsoft Azure architecture icon, © Microsoft Corporation, used under Microsoft\'s icon terms',
    trademark: 'Microsoft, Azure and the names of Azure products are trademarks of the Microsoft group of companies. Slatebox is not affiliated with, sponsored or endorsed by Microsoft.',
  }),
  Object.freeze({
    id: 'kubernetes-icons',
    vendor: 'kubernetes',
    name: 'Kubernetes icons',
    describe: 'The Kubernetes project\'s own icons for its resources and components: pods, deployments, services and more.',
    owner: 'The Kubernetes Authors',
    setName: 'Kubernetes Icons Set (kubernetes/community, icons/)',
    license: 'CC BY 4.0 (or Apache-2.0)',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://github.com/kubernetes/community/tree/master/icons',
    terms: 'The Kubernetes Icons Set is licensed under a choice of either Apache-2.0 or CC-BY-4.0 (Creative Commons Attribution 4.0 International). Slatebox uses it under CC BY 4.0, unchanged.',
    rules: Object.freeze([
      'Keep the credit with the icons (the slate legend and this page do).',
    ]),
    credit: 'Kubernetes Icons Set, © The Kubernetes Authors, CC BY 4.0, unchanged',
    trademark: 'Kubernetes is a registered trademark of The Linux Foundation. Use of it as a trademark is subject to The Linux Foundation\'s Trademark Usage Guidelines (https://www.linuxfoundation.org/trademark-usage/). Slatebox is not affiliated with or endorsed by The Linux Foundation or the Kubernetes project.',
  }),
])

export const VENDOR_PACK_IDS = Object.freeze(VENDOR_PACK_INFO.map((p) => p.id))

/** The sets read and left out (owner sign-off 2026-12-01), for the credits page and THIRD_PARTY.md. */
export const VENDOR_SETS_NOT_CARRIED = Object.freeze([
  Object.freeze({
    name: 'AWS Architecture Icons',
    sourceUrl: 'https://aws.amazon.com/architecture/icons/',
    why: 'AWS allows customers and partners to use the icons to create architecture diagrams, but its terms give no right to redistribute the icon set in an open-source repository or a self-hosted image.',
  }),
  Object.freeze({
    name: 'Google Cloud icons',
    sourceUrl: 'https://cloud.google.com/icons',
    why: 'Google publishes the icons for your own diagrams; its brand terms ask for Google\'s approval before its brand features are used, and give no right to redistribute the set.',
  }),
])

export const vendorPackInfo = (id) => VENDOR_PACK_INFO.find((p) => p.id === id) ?? null
