# Security architecture on a slate

Any regular slate can carry security properties. A note can be a person, a service, a data store, a queue, a way in, an outside system, a device or a trust boundary. A line can say what it carries and how it is protected. People set them in the canvas, and agents set them through the API, MCP or an exec script. Everything here is MIT and free for everyone, on Slatebox Cloud and self-hosted.

## What a note and a line can say

| On a note | Choices |
| --- | --- |
| What it is | Person or role, Service or process, Data store, Queue or stream, Way in (gateway, load balancer), Outside system, Device or hardware, Trust boundary |
| Data it holds | Public, Internal, Confidential, Personal data, Health data, Payment data, Secrets and credentials |
| Encrypted at rest | Not encrypted, Provider-managed keys, Customer-managed keys, Encrypted by the app |
| How callers sign in | No sign-in, Password and session, Single sign-on, OAuth token, Signed token (JWT), API key, Client certificate, Cloud role (IAM), Other |

| On a line | Choices |
| --- | --- |
| Protocol | HTTP, gRPC, WebSocket, SQL, MongoDB, Redis, AMQP, Kafka, NATS, MQTT, SMTP, SSH or SFTP, Bluetooth, USB, Serial, Other |
| Ports | Free text, such as `443` or `2.4 GHz` |
| It moves | Data, Code or updates, Commands |
| Data it carries | The same data classes as a note |
| Encrypted in transit | Not encrypted, TLS, Mutual TLS, VPN or private link, Encrypted by the app |
| How the caller signs in | The same choices as a note |

HTTP with TLS is HTTPS. Both a note and a line also take a short note for a reviewer.

A **trust boundary** is a note typed Trust boundary, usually a frame drawn around other notes. A note whose middle is inside it is in its zone, and the smallest boundary wins. A line whose two notes are in different zones crosses a boundary.

## In the canvas

- Select one note, open **More › Security**, and pick what it is and what it holds.
- Select a line, open **More**, then **Security: data, encryption, sign-in**. **Show on the line** writes the properties as the line's label, for example `HTTPS · OAuth token · Personal data`. Ports, what the line moves and notes alone make no label: the button is not there, and words already on the line stay.
- The panel shows the checks about the selected item, those about the whole slate (no trust boundary yet) and its STRIDE questions. **Copy tables** copies every part and connection as Markdown tables, ready for technical documentation.

Signed-in people who can edit the slate see the Security panel. Guests do not.

## Checks

The checks are places to look, not audit results.

- **Fix first:** a line crosses a trust boundary and is not encrypted; sensitive data moves or is stored without encryption.
- **Check:** a line crosses a boundary with no encryption stated or with no sign-in; a store holds sensitive data with no encryption at rest stated; a line delivers code or updates with no check stated.
- **To fill in:** a line with no protocol or no data; a store with no data; two or more typed parts and no boundary yet.

Sensitive means Confidential, Personal, Health, Payment, or Secrets and credentials.

## STRIDE

Each typed part and each line between typed parts gets STRIDE questions, by kind: people and outside systems get Spoofing and Repudiation; data stores and queues get Tampering, Repudiation, Information disclosure and Denial of service; lines get Tampering, Information disclosure and Denial of service; services, ways in and devices get all six. The STRIDE categories follow [Microsoft's Threat Modeling Tool page](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats). Which questions go with which kind of part follows common threat modeling practice; it is not on that page.

An agent draws the questions as sticky notes beside the slate with `security.draw`, `what: "stride"`: one for each part and line that has none yet, up to 40 at a time. Asked again, it adds only what is missing. A note stays as people left it, also when they rewrote it or renamed its part.

## Templates

Three templates are in the library, under Map. Each is a slate with every part, line and boundary typed. **Make it yours** opens a copy.

- **Threat model: data-flow diagram.** Parts, flows and three trust boundaries, with a STRIDE sticky note for each part. The example has one gap on purpose: the load balancer sends personal data to the web app unencrypted, and the check finds it.
- **EU Cyber Resilience Act: technical documentation.** The system architecture for Annex VII point 2(a), and a note for each point of Annex VII (1, 2(a), 2(b), 2(c), 3 to 8) to fill in. It follows [Regulation (EU) 2024/2847](https://eur-lex.europa.eu/eli/reg/2024/2847/oj) as published on 20.11.2024. Article 71 says it applies from 11 December 2027; Article 14 has applied since 11 September 2026 and Chapter IV since 11 June 2026. Not checked: later amendments, and delegated acts that add to Annex VII (Article 31(5)).
- **FDA premarket cybersecurity: architecture views.** The four views FDA recommends at minimum: Global System View, Multi-Patient Harm View, Updateability/Patchability View and Security Use Case View(s). It follows Section V.B.2 and Appendix 2 of [FDA's guidance](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/cybersecurity-medical-devices-quality-system-considerations-and-content-premarket-submissions) issued February 3, 2026. Each line carries the fields Appendix 2 asks about for every path: data, code or commands, protocol and ports, authentication, and encryption. Only those two sections were checked.

The sources were checked on 2026-11-29. Each template cites them on the slate itself. They are working aids, not legal or regulatory advice.

## From code

`security.draw` with `what: "architecture"` draws a component architecture from a repository. Send either its `files` (`[{ path, text }]`, with `repo` and `sha` for the title and links), which the MIT architecture extractors in `web/app/imports/api/common/architecture/` read (docker-compose, Kubernetes, Terraform, Helm, serverless; only paths and names are kept, never the code), or an `architecture` model those extractors already built: services with a kind (service, function, store, queue, ingress), and the connections between them with their protocol. The view has one trust boundary around what the code runs, a frame per tier (Ways in, Services, Queues and streams, Data stores), and people and outside callers reaching the ways in. Each part links to the file it came from when the model names a repository and commit.

Code shows the parts and how they connect. It does not show what data moves or how it is protected, so the view leaves those fields empty, and the checks ask for them.

## For agents and the API

| Action | Route | MCP tool | What it does |
| --- | --- | --- | --- |
| `security.get` | `GET /api/v1/slates/{shareId}/security` | `get_slate_security` | The properties, each note's zone, the checks, STRIDE prompts and Markdown tables |
| `security.set` | `POST /api/v1/slates/{shareId}/security` | `set_slate_security` | Change properties: `notes` and `lines` map ids to fields; `null` clears a field or an item; `labelLines` labels the changed lines |
| `security.draw` | `POST /api/v1/slates/security/draw` | `draw_security_slate` | `what`: `threat-model`, `cra-annex-vii`, `fda-views`, `architecture` (with `files` or `architecture`) or `stride` (STRIDE sticky notes beside a slate's typed parts) |

In an exec script they are `slatebox.security.get`, `slatebox.security.set` and `slatebox.security.draw`. Reads need `slates:read`; writes need `slates:write` and edit access. Writes take `mode: "preview"`. `security.set` takes `expectedRevision` and refuses with `409 security_changed` only when the security properties changed after that revision; edits to notes alone never refuse it.

```js
await slatebox.security.set({
  shareId,
  notes: { zone: { element: 'boundary' }, db: { element: 'datastore', data: ['personal'], atRest: 'provider' } },
  lines: { 'api->db': { protocol: 'sql', inTransit: 'tls', auth: 'iam', data: ['personal'] } },
  labelLines: true,
})
const { findings, markdown } = await slatebox.security.get({ shareId })
```

## Storage

The properties live on the slate document as `security: { v, changed, notes: { id: … }, lines: { id: … } }`, beside its notes, never inside them. The canvas never writes this field, so only `security.set` and `security.draw` change it, both through the save core and in the activity log. A copy, a fork and a library version carry it with the notes, without `changed` (the revision it last changed at belongs to the source slate). A signed-off version (Mark as reviewed) covers the properties: its hash changes when a property changes, but not when only `changed` does, and Restore brings them back. A note or line that is deleted drops out when the properties are read. Code: `web/app/imports/api/common/security/` (model, views, templates, sources, panel), `web/app/server/actions/slate-security.mjs`, `web/app/server/library/security-pack.mjs`. Tests: `scripts/security-architecture.test.mjs`.
