// The badge standards (badge-standards.md: alignment, basedOn, language) of the catalog's incident response courses
// (2026-12-05: Incident response for teams, Ransomware tabletop), by slug. Kept beside the entries, not in them, so they
// never make a new course version. The Open Badges 3.0 branch (fix/ob3-standards) adds library-courses/badges.mjs with
// LIBRARY_COURSE_BADGES, which certify reads by the course's library item: once it lands, spread these into it.
// Only what the courses really teach, with codes and names copied from NIST SP 800-61r3's CSF 2.0 Community Profile
// tables; an alignment says what the course teaches ("relevant to"), never who approves it.
const US_GOV_PUBLIC_DOMAIN = 'public domain (a work of the US government)'
const CSF = 'NIST Cybersecurity Framework 2.0'
const CSF_URL = 'https://www.nist.gov/cyberframework'
const NIST_LICENSE = 'https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications'

const csf = (targetCode, targetName, targetDescription) => Object.freeze({ targetFramework: CSF, targetCode, targetName, targetUrl: CSF_URL, targetDescription })
const SP_800_61R3 = Object.freeze({ title: 'NIST SP 800-61 Rev. 3, Incident Response Recommendations and Considerations for Cybersecurity Risk Management', author: 'National Institute of Standards and Technology', url: 'https://doi.org/10.6028/NIST.SP.800-61r3', license: US_GOV_PUBLIC_DOMAIN, licenseUrl: NIST_LICENSE })

export const CATALOG_COURSE_BADGES = Object.freeze({
  'incident-response': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      csf('RS.MA', 'Incident Management', 'Responses to detected cybersecurity incidents are managed.'),
      csf('RS.MI', 'Incident Mitigation', 'Activities are performed to prevent expansion of an event and mitigate its effects.'),
      csf('RS.CO', 'Incident Response Reporting and Communication', 'Response activities are coordinated with internal and external stakeholders, as required by laws, regulations, or policies.'),
      csf('RC.RP', 'Incident Recovery Plan Execution', 'Restoration activities are performed to ensure operational availability of systems and services affected by cybersecurity incidents.'),
    ]),
    basedOn: Object.freeze([SP_800_61R3]),
  }),
  'ransomware-tabletop': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      csf('ID.IM-02', 'Improvements are identified from security tests and exercises', 'Improvements are identified from security tests and exercises, including those done in coordination with suppliers and relevant third parties.'),
      csf('RS.MI', 'Incident Mitigation', 'Activities are performed to prevent expansion of an event and mitigate its effects.'),
      csf('RC.RP', 'Incident Recovery Plan Execution', 'Restoration activities are performed to ensure operational availability of systems and services affected by cybersecurity incidents.'),
    ]),
    basedOn: Object.freeze([SP_800_61R3]),
  }),
})
