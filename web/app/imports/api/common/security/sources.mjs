// The official texts the security templates cite, as read on 2026-11-29. What we could not check
// is marked as unchecked, in the template's own help note. Not legal advice.

export const SOURCES_CHECKED = '2026-11-29'

export const CRA = Object.freeze({
  title: 'Regulation (EU) 2024/2847 (Cyber Resilience Act), Annex VII: Content of the technical documentation',
  url: 'https://eur-lex.europa.eu/eli/reg/2024/2847/oj',
  published: 'Official Journal of the European Union, L series, 20.11.2024',
  // Article 71(2), as published.
  dates: 'The Regulation applies from 11 December 2027. Article 14 (reporting) has applied since 11 September 2026, and Chapter IV (notification of conformity assessment bodies) since 11 June 2026.',
  // Annex VII 2(a), word for word.
  architectureQuote: '“drawings and schemes and a description of the system architecture explaining how software components build on or feed into each other and integrate into the overall processing”',
  unchecked: 'Checked against the text as published on 20.11.2024. Later amendments, and delegated acts adding to Annex VII (Article 31(5)), were not checked.',
})

export const FDA = Object.freeze({
  title: 'FDA, Cybersecurity in Medical Devices: Quality Management System Considerations and Content of Premarket Submissions',
  url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/cybersecurity-medical-devices-quality-system-considerations-and-content-premarket-submissions',
  issued: 'Issued February 3, 2026 (supersedes the June 27, 2025 version). Contains nonbinding recommendations.',
  // Section V.B.2, word for word.
  viewsQuote: 'FDA recommends providing, at minimum, the following types of views in premarket submissions: Global System View; Multi-Patient Harm View; Updateability/Patchability View; and Security Use Case View(s).',
  unchecked: 'Checked against Section V.B.2 and Appendix 2 of the February 3, 2026 guidance only. The guidance spells the third view both “Updateability/Patchability” and “Updatability and Patchability”.',
})

export const STRIDE_SOURCE = Object.freeze({
  title: 'Microsoft, Threats: Microsoft Threat Modeling Tool (the STRIDE model)',
  url: 'https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats',
  unchecked: 'Which STRIDE questions go with which kind of part (STRIDE per element) follows common threat modeling practice; it is not on that page.',
})
