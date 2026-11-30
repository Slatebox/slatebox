// The product-security templates: a data-flow diagram for a threat model (STRIDE prompts as
// sticky notes), the EU Cyber Resilience Act's Annex VII technical documentation, and the FDA's
// premarket security architecture views. Each is a drawing spec (views.mjs): typed parts and
// flows, trust boundaries and sticky notes, with the official text it follows cited in its help
// note (sources.mjs). Example parts are placeholders to replace with your own.
import { strideQuestions } from './model.mjs'
import { CRA, FDA, SOURCES_CHECKED, STRIDE_SOURCE } from './sources.mjs'

const strideNote = (part, name = part.text) => ({
  kind: 'stride',
  text: `STRIDE · ${name}\n${strideQuestions(part.element, name).map((q) => `${q.letter} · ${q.category}: ${q.question}`).join('\n')}`,
})

const HOW_TO_EDIT = 'Select a note or a line, then More › Security to set what it is, the data it carries, encryption and sign-in. Ask the agent to "check the security of this slate" for the gaps, or to fill in properties for you.'

// ---------- Threat model: data-flow diagram ----------
const TM_PARTS = [
  { key: 'customer', text: 'Customer', element: 'actor', data: ['personal'] },
  { key: 'admin', text: 'Support staff', element: 'actor', data: ['personal'] },
  { key: 'edge', text: 'Load balancer', element: 'gateway', auth: 'none' },
  { key: 'web', text: 'Web app', element: 'process', auth: 'session', data: ['personal'] },
  { key: 'api', text: 'API', element: 'process', auth: 'token', data: ['personal'] },
  { key: 'jobs', text: 'Job queue', element: 'queue', data: ['internal'], atRest: 'provider' },
  { key: 'worker', text: 'Worker', element: 'process', auth: 'iam' },
  { key: 'db', text: 'Database', element: 'datastore', data: ['personal', 'credentials'], atRest: 'provider', auth: 'iam' },
  { key: 'mail', text: 'Email provider', element: 'external', data: ['personal'] },
  { key: 'idp', text: 'Sign-in provider', element: 'external', data: ['credentials'] },
]
const TM_FLOWS = [
  { from: 'customer', to: 'edge', protocol: 'http', inTransit: 'tls', auth: 'session', data: ['personal'], carries: ['data', 'commands'], ports: '443' },
  { from: 'admin', to: 'edge', protocol: 'http', inTransit: 'tls', auth: 'sso', data: ['personal'], carries: ['data', 'commands'], ports: '443' },
  { from: 'edge', to: 'web', protocol: 'http', inTransit: 'none', data: ['personal'], carries: ['data'], ports: '8080' },
  { from: 'web', to: 'api', protocol: 'http', inTransit: 'tls', auth: 'token', data: ['personal'], carries: ['data', 'commands'] },
  { from: 'api', to: 'db', protocol: 'sql', inTransit: 'tls', auth: 'iam', data: ['personal', 'credentials'], carries: ['data'], ports: '5432' },
  { from: 'api', to: 'jobs', protocol: 'amqp', inTransit: 'tls', auth: 'iam', data: ['internal'], carries: ['commands'] },
  { from: 'jobs', to: 'worker', protocol: 'amqp', inTransit: 'tls', auth: 'iam', data: ['internal'], carries: ['commands'] },
  { from: 'worker', to: 'mail', protocol: 'http', inTransit: 'tls', auth: 'apikey', data: ['personal'], carries: ['data'], ports: '443' },
  { from: 'web', to: 'idp', protocol: 'http', inTransit: 'tls', auth: 'oauth', data: ['credentials'], carries: ['data'], ports: '443' },
]
export const threatModelSpec = () => ({
  name: 'Threat model: data-flow diagram',
  message: 'Drew a threat model',
  direction: 'TB',
  parts: TM_PARTS,
  flows: TM_FLOWS,
  boundaries: [
    { key: 'internet', title: 'Internet (not trusted)', members: ['customer', 'admin'] },
    { key: 'cloud', title: 'Your cloud account', members: ['edge', 'web', 'api', 'jobs', 'worker', 'db'] },
    { key: 'vendors', title: 'Outside services', members: ['mail', 'idp'] },
  ],
  stickies: [
    {
      kind: 'help',
      text: 'Threat model: data-flow diagram\n1. Replace the example parts with yours: people, services, data stores, queues and outside services.\n2. Draw a red dashed trust boundary around each zone you trust differently.\n3. Give every line its protocol, data, encryption and sign-in.\n4. Work through the STRIDE notes. Write each threat you find on a note beside the part, with who owns the fix.\nThe check already finds one gap in the example: the load balancer sends personal data to the web app without encryption.',
    },
    { kind: 'help', text: HOW_TO_EDIT },
    ...TM_PARTS.map((p) => strideNote(p)),
    strideNote({ element: 'flow' }, 'each line that crosses a trust boundary'),
    {
      kind: 'source',
      text: `Sources (checked ${SOURCES_CHECKED})\nSTRIDE: ${STRIDE_SOURCE.title}.\n${STRIDE_SOURCE.url}\nNot checked: ${STRIDE_SOURCE.unchecked}`,
      link: STRIDE_SOURCE.url,
    },
  ],
})

// ---------- EU Cyber Resilience Act, Annex VII ----------
// Each point of Annex VII, in short (the full words are in the Regulation; 2(a) is quoted).
export const CRA_SECTIONS = Object.freeze([
  ['1', 'General description of the product: (a) its intended purpose; (b) versions of software affecting compliance with the essential cybersecurity requirements; (c) for hardware, photographs or illustrations of external features, marking and internal layout; (d) user information and instructions (Annex II).'],
  ['2(a)', `Design and development, including where applicable ${CRA.architectureQuote}. The diagram on this slate is that drawing.`],
  ['2(b)', 'Vulnerability handling: the software bill of materials, the coordinated vulnerability disclosure policy, evidence of a contact address for reporting vulnerabilities, and the technical solutions for the secure distribution of updates.'],
  ['2(c)', 'Production and monitoring processes, and how those processes are validated.'],
  ['3', 'The cybersecurity risk assessment (Article 13), including how the essential cybersecurity requirements in Annex I, Part I apply.'],
  ['4', 'The information used to set the support period (Article 13(8)).'],
  ['5', 'The harmonised standards, common specifications or EU cybersecurity certification schemes applied, in full or in part (which parts), or the solutions adopted instead to meet Annex I, Parts I and II.'],
  ['6', 'Reports of the tests that verify conformity of the product and of the vulnerability handling processes with Annex I, Parts I and II.'],
  ['7', 'A copy of the EU declaration of conformity.'],
  ['8', 'Where applicable, the software bill of materials, after a reasoned request from a market surveillance authority.'],
])
const CRA_PARTS = [
  { key: 'user', text: 'User', element: 'actor' },
  { key: 'app', text: 'Companion app', element: 'process', auth: 'oauth', data: ['personal'] },
  { key: 'device', text: 'Product (device firmware)', element: 'device', auth: 'mtls', data: ['personal'], atRest: 'app' },
  { key: 'cloud', text: 'Cloud API', element: 'process', auth: 'oauth', data: ['personal'] },
  { key: 'store', text: 'Device data store', element: 'datastore', data: ['personal'], atRest: 'provider' },
  { key: 'updates', text: 'Update server', element: 'process', auth: 'mtls', notes: 'Signs and serves firmware updates (Annex VII 2(b)).' },
  { key: 'components', text: 'Third-party components (see SBOM)', element: 'external', notes: 'Every component listed in the software bill of materials.' },
]
const CRA_FLOWS = [
  { from: 'user', to: 'app', carries: ['data', 'commands'] },
  { from: 'app', to: 'device', protocol: 'bluetooth', inTransit: 'app', auth: 'token', data: ['personal'], carries: ['data', 'commands'] },
  { from: 'app', to: 'cloud', protocol: 'http', inTransit: 'tls', auth: 'oauth', data: ['personal'], carries: ['data', 'commands'], ports: '443' },
  { from: 'device', to: 'cloud', protocol: 'mqtt', inTransit: 'mtls', auth: 'mtls', data: ['personal'], carries: ['data'], ports: '8883' },
  { from: 'cloud', to: 'store', protocol: 'sql', inTransit: 'tls', auth: 'iam', data: ['personal'], carries: ['data'] },
  { from: 'updates', to: 'device', protocol: 'http', inTransit: 'tls', auth: 'mtls', carries: ['code'], notes: 'Updates are signed; the device checks the signature before it installs.' },
]
export const craSpec = () => ({
  name: 'EU Cyber Resilience Act: technical documentation (Annex VII)',
  message: 'Drew a CRA technical documentation slate',
  direction: 'TB',
  parts: CRA_PARTS,
  flows: CRA_FLOWS,
  boundaries: [
    { key: 'product', title: 'The product with digital elements', members: ['device', 'app'] },
    { key: 'backend', title: 'Your cloud', members: ['cloud', 'store', 'updates'] },
  ],
  frames: [{ key: 'arch', title: 'Annex VII 2(a): system architecture', members: ['user', 'product', 'backend', 'components'] }],
  stickies: [
    {
      kind: 'help',
      text: `EU Cyber Resilience Act: technical documentation\nArticle 31 asks for technical documentation with at least the elements in Annex VII, drawn up before the product is placed on the market and kept up to date during the support period. One note per point of Annex VII follows. Write your evidence on each, or link to it.\n${CRA.dates}`,
    },
    { kind: 'help', text: `The diagram is point 2(a). Replace the example parts with your product's. ${HOW_TO_EDIT} To draw it from your code, ask the agent to "draw the architecture from code".` },
    ...CRA_SECTIONS.map(([point, text]) => ({ kind: 'section', text: `Annex VII ${point}\n${text}\nYour evidence: write it here, or link to it.` })),
    {
      kind: 'source',
      text: `Source (checked ${SOURCES_CHECKED})\n${CRA.title}. ${CRA.published}.\n${CRA.url}\nNot checked: ${CRA.unchecked} This slate is a working aid, not legal advice.`,
      link: CRA.url,
    },
  ],
})

// ---------- FDA premarket: security architecture views ----------
const FDA_PARTS = [
  // Global System View
  { key: 'g_device', text: 'Medical device', element: 'device', auth: 'mtls', data: ['health'], atRest: 'app' },
  { key: 'g_app', text: 'Clinician app', element: 'process', auth: 'sso', data: ['health'] },
  { key: 'g_net', text: 'Hospital network', element: 'gateway', notes: 'Healthcare facility network impacts.' },
  { key: 'g_home', text: 'Patient home network', element: 'gateway' },
  { key: 'g_cloud', text: 'Manufacturer cloud', element: 'process', auth: 'oauth', data: ['health'] },
  { key: 'g_update', text: 'Software update server', element: 'process', auth: 'mtls' },
  { key: 'g_ehr', text: 'Hospital EHR', element: 'external', data: ['health'] },
  // Multi-Patient Harm View
  { key: 'm_cloud', text: 'Manufacturer cloud', element: 'process', auth: 'oauth', data: ['health'] },
  { key: 'm_fleet', text: 'Every connected device', element: 'device', notes: 'What one compromise of the cloud could reach at once.' },
  { key: 'm_ops', text: 'Facility operations', element: 'actor', notes: 'Staff who must notice if many devices stop at once.' },
  // Updateability/Patchability View
  { key: 'u_build', text: 'Build system', element: 'process', auth: 'sso' },
  { key: 'u_sign', text: 'Signing service (keys in an HSM)', element: 'process', auth: 'mtls', data: ['credentials'], atRest: 'customer' },
  { key: 'u_server', text: 'Update server', element: 'process', auth: 'mtls' },
  { key: 'u_relay', text: 'Hospital gateway (not ours)', element: 'gateway', notes: 'Technology the manufacturer does not control.' },
  { key: 'u_device', text: 'Medical device', element: 'device', notes: 'Checks the update signature before it installs.' },
  // Security Use Case View
  { key: 's_clin', text: 'Clinician', element: 'actor' },
  { key: 's_prog', text: 'Programmer app', element: 'process', auth: 'sso' },
  { key: 's_dev', text: 'Medical device (therapy settings)', element: 'device', auth: 'token', data: ['health'] },
]
const FDA_FLOWS = [
  { from: 'g_app', to: 'g_net', protocol: 'http', inTransit: 'tls', auth: 'sso', data: ['health'], carries: ['data', 'commands'] },
  { from: 'g_net', to: 'g_device', protocol: 'http', inTransit: 'mtls', auth: 'mtls', data: ['health'], carries: ['data', 'commands'] },
  { from: 'g_device', to: 'g_home', protocol: 'bluetooth', inTransit: 'app', data: ['health'], carries: ['data'] },
  { from: 'g_home', to: 'g_cloud', protocol: 'http', inTransit: 'tls', auth: 'mtls', data: ['health'], carries: ['data'], ports: '443' },
  { from: 'g_cloud', to: 'g_ehr', protocol: 'http', inTransit: 'tls', auth: 'oauth', data: ['health'], carries: ['data'], notes: 'For example, HL7 FHIR over HTTPS.' },
  { from: 'g_update', to: 'g_net', protocol: 'http', inTransit: 'tls', auth: 'mtls', carries: ['code'] },
  { from: 'm_cloud', to: 'm_fleet', protocol: 'mqtt', inTransit: 'mtls', auth: 'mtls', data: ['health'], carries: ['commands', 'code'], notes: 'One command could reach every device. How is that limited?' },
  { from: 'm_fleet', to: 'm_ops', carries: ['data'], label: 'alarms if many stop' },
  { from: 'u_build', to: 'u_sign', protocol: 'http', inTransit: 'mtls', auth: 'mtls', carries: ['code'] },
  { from: 'u_sign', to: 'u_server', protocol: 'http', inTransit: 'mtls', auth: 'mtls', carries: ['code'] },
  { from: 'u_server', to: 'u_relay', protocol: 'http', inTransit: 'tls', auth: 'mtls', carries: ['code'], ports: '443' },
  { from: 'u_relay', to: 'u_device', protocol: 'http', inTransit: 'tls', carries: ['code'], notes: 'The path crosses technology the manufacturer does not control.' },
  { from: 's_clin', to: 's_prog', auth: 'sso', carries: ['commands'] },
  { from: 's_prog', to: 's_dev', protocol: 'bluetooth', inTransit: 'app', auth: 'token', data: ['health'], carries: ['commands'], notes: 'Programming: how is the command authenticated, and what if the link drops mid-transfer?' },
]
export const FDA_VIEWS = Object.freeze([
  ['global', 'Global System View', 'The whole medical device system: the device and all internal and external connections, including software update infrastructure, healthcare facility network impacts, intermediary connections or devices, cloud connections and patient home network impact.'],
  ['multi', 'Multi-Patient Harm View', 'How the device and the systems it runs in defend against, or respond to, attacks that could harm many patients at once.'],
  ['update', 'Updateability/Patchability View', 'The end-to-end path that delivers software updates and patches to the device, including technology the manufacturer does not control.'],
  ['usecase', 'Security Use Case View(s)', 'One view for each function where a security compromise could affect safety or effectiveness, across operational states (power on, standby, transitions) and clinical functions (programming, alarming, delivering therapy, sending and receiving data, reporting results).'],
])
export const fdaSpec = () => ({
  name: 'FDA premarket cybersecurity: security architecture views',
  message: 'Drew the FDA security architecture views',
  direction: 'LR',
  parts: FDA_PARTS,
  flows: FDA_FLOWS,
  boundaries: [
    { key: 'g_hospital', title: 'Healthcare facility', members: ['g_device', 'g_app', 'g_net', 'g_ehr'] },
    { key: 'g_maker', title: 'Manufacturer-controlled', members: ['g_cloud', 'g_update'] },
    { key: 'u_maker', title: 'Manufacturer-controlled', members: ['u_build', 'u_sign', 'u_server'] },
  ],
  frames: [
    { key: 'v_global', title: 'Global System View', members: ['g_hospital', 'g_maker', 'g_home'] },
    { key: 'v_multi', title: 'Multi-Patient Harm View', members: ['m_cloud', 'm_fleet', 'm_ops'] },
    { key: 'v_update', title: 'Updateability/Patchability View', members: ['u_maker', 'u_relay', 'u_device'] },
    { key: 'v_usecase', title: 'Security Use Case View: clinician changes therapy settings', members: ['s_clin', 's_prog', 's_dev'] },
  ],
  stickies: [
    {
      kind: 'help',
      text: `FDA premarket cybersecurity: security architecture views\n${FDA.viewsQuote}\nEach view needs diagrams and explanatory text. Replace the example parts with your device system's, and add a Security Use Case View for each function where a compromise could affect safety or effectiveness.`,
    },
    {
      kind: 'help',
      text: `For every communication path, Appendix 2 asks among other things for: whether it carries data, code or commands; protocol names, versions and ports; authentication; and cryptography. Each line here keeps those as security properties. ${HOW_TO_EDIT}`,
    },
    ...FDA_VIEWS.map(([, title, text]) => ({ kind: 'section', text: `${title}\n${text}\nExplanatory text: write it here.` })),
    {
      kind: 'source',
      text: `Source (checked ${SOURCES_CHECKED})\n${FDA.title}. ${FDA.issued}\n${FDA.url}\nNot checked: ${FDA.unchecked} This slate is a working aid, not regulatory advice.`,
      link: FDA.url,
    },
  ],
})

// The library items (server/library/security-pack.mjs seeds them).
export const SECURITY_TEMPLATES = Object.freeze([
  {
    slug: 'threat-model-data-flow-diagram',
    spec: threatModelSpec,
    title: 'Threat model: data-flow diagram',
    summary: 'A data-flow diagram with trust boundaries, typed parts and lines, and STRIDE prompts as sticky notes.',
    description: `Parts, data flows and trust boundaries, each with security properties (data class, protocol, encryption, sign-in), and a STRIDE sticky note for each part. Replace the examples with your system. STRIDE source: ${STRIDE_SOURCE.url}`,
    synonyms: ['threat model', 'stride', 'dfd', 'data flow diagram', 'trust boundary', 'security'],
  },
  {
    slug: 'eu-cyber-resilience-act-annex-vii',
    spec: craSpec,
    title: 'EU Cyber Resilience Act: technical documentation',
    summary: 'Annex VII of the CRA as a slate: the system architecture for point 2(a), and a note for each point to fill in.',
    description: `Follows Annex VII of Regulation (EU) 2024/2847 as published on 20.11.2024 (${CRA.url}). ${CRA.dates} ${CRA.unchecked} A working aid, not legal advice.`,
    synonyms: ['cra', 'cyber resilience act', 'annex vii', 'technical documentation', 'eu', 'sbom', 'security'],
  },
  {
    slug: 'fda-premarket-security-architecture-views',
    spec: fdaSpec,
    title: 'FDA premarket cybersecurity: architecture views',
    summary: 'The four security architecture views FDA recommends for a premarket submission, with typed paths.',
    description: `Follows Section V.B.2 and Appendix 2 of FDA's guidance "Cybersecurity in Medical Devices: Quality Management System Considerations and Content of Premarket Submissions" (February 3, 2026): ${FDA.url}. ${FDA.unchecked} A working aid, not regulatory advice.`,
    synonyms: ['fda', 'medical device', 'premarket', '510k', 'security architecture', 'global system view', 'security'],
  },
])

