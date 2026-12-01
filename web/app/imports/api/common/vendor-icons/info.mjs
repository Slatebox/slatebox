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
//   - AWS: aws.amazon.com's own download grants no redistribution, so the set comes from AWS's own
//     AWS Icons for PlantUML package (github.com/awslabs/aws-icons-for-plantuml), whose README says
//     "The icons provided in this package are made available to you under the terms of the CC-BY-ND
//     2.0 license": verbatim, credited, no derivative (owner decision 2026-12-01).
//   - Google Cloud: cloud.google.com/icons states no license, so the set comes from Google's own
//     repository GoogleCloudPlatform/terraform-dynamic-javascript-webapp, Apache-2.0, which ships
//     Google's product icons in infra/google-cloud-icons/ (owner decision 2026-12-01). Apache-2.0
//     grants no trademark rights (its section 6): the names are used only to say which service.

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
  Object.freeze({
    id: 'aws-icons',
    vendor: 'aws',
    name: 'AWS icons',
    describe: 'AWS Architecture Icons for AWS services and resources, from AWS\'s own AWS Icons for PlantUML package.',
    owner: 'Amazon Web Services, Inc. or its affiliates',
    setName: 'AWS Architecture Icons, as published in AWS Icons for PlantUML (awslabs/aws-icons-for-plantuml)',
    license: 'CC BY-ND 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nd/2.0/',
    sourceUrl: 'https://github.com/awslabs/aws-icons-for-plantuml',
    terms: 'The icons provided in this package are made available to you under the terms of the CC-BY-ND 2.0 license. Slatebox redistributes them verbatim, with this credit and the license, and makes no derivative of them.',
    rules: Object.freeze([
      'The icons are shown exactly as published: not cropped, recolored or redrawn.',
      'Keep the credit and the CC BY-ND 2.0 license with the icons (the slate legend and this page do).',
      'Use an AWS icon only to stand for that AWS service.',
    ]),
    credit: 'AWS Architecture Icon, © Amazon Web Services, Inc. or its affiliates, from AWS Icons for PlantUML, CC BY-ND 2.0, unchanged',
    trademark: 'Amazon Web Services, AWS and the names of AWS services are trademarks of Amazon.com, Inc. or its affiliates. Slatebox is not affiliated with, sponsored or endorsed by Amazon Web Services.',
  }),
  Object.freeze({
    id: 'gcp-icons',
    vendor: 'gcp',
    name: 'Google Cloud icons',
    describe: 'Google Cloud product icons, as Google publishes them under Apache-2.0 in its own GoogleCloudPlatform repository.',
    owner: 'Google LLC',
    setName: 'Google Cloud product icons (GoogleCloudPlatform/terraform-dynamic-javascript-webapp, infra/google-cloud-icons/)',
    license: 'Apache-2.0',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
    sourceUrl: 'https://github.com/GoogleCloudPlatform/terraform-dynamic-javascript-webapp/tree/main/infra/google-cloud-icons',
    terms: 'Google publishes these icons in its own repository under the Apache License 2.0, which Slatebox keeps beside them. The license grants no right to Google\'s trademarks (section 6): the names are used only to say which Google Cloud service a part is.',
    rules: Object.freeze([
      'The icons are shown exactly as published: not cropped, recolored or redrawn.',
      'Use a Google Cloud icon only to stand for that Google Cloud service.',
    ]),
    credit: 'Google Cloud product icon, © Google LLC, Apache-2.0, unchanged',
    trademark: 'Google Cloud and the names of Google Cloud products are trademarks of Google LLC. Slatebox is not affiliated with, sponsored or endorsed by Google.',
  }),
])

export const VENDOR_PACK_IDS = Object.freeze(VENDOR_PACK_INFO.map((p) => p.id))

/** The sets read and left out, for the credits page and THIRD_PARTY.md (none since 2026-12-01). */
export const VENDOR_SETS_NOT_CARRIED = Object.freeze([])

export const vendorPackInfo = (id) => VENDOR_PACK_INFO.find((p) => p.id === id) ?? null
