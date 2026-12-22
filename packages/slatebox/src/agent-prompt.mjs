// The brief `slatebox agent-prompt` prints, for a coding agent asked to
// install Slatebox for a person. The same text belongs in the docs and llms.txt.
export const AGENT_PROMPT = `# Install Slatebox with an agent

You are installing Slatebox, a self-hosted team canvas, for a person. Run the
\`slatebox\` package from npm through npx (\`npx slatebox ...\`): a plain
\`slatebox\` is not on the PATH unless it was installed globally. It never prompts when run by an agent; it tells
you what it still needs. Follow these steps exactly.

1. **Ask the person** (do not guess):
   - Where: this computer (Docker), a Linux server over SSH (user@host), or
     Kubernetes (which kube context and namespace). Or only write the files.
   - The address: a free team address (https://<name>.slatebox.team: no DNS,
     ports or certificates; the person signs in once in their browser to claim
     it), a domain name for HTTPS, or a port.
   - The admin email (required for a server or a cluster).
   - AI: none for now, or which providers. Slatebox works with any provider and
     has no default: OpenAI, Anthropic, DeepInfra, OpenRouter, Groq, Together,
     Mistral, or any OpenAI-compatible endpoint they run (Ollama, vLLM, LM
     Studio) with its model. Keys are never typed into files or flags: ask the
     person to export each key in an environment variable and give its name.
   - Single sign-on (bundled Keycloak): on or off.
   - Registration (optional): whether they want to register the install with
     Slatebox. It sends their email, a company if they give one, the installer
     version, how it was installed, the computer's operating system and
     processor type, the install size and a random install id, once (and again
     at each \`npx slatebox upgrade\`). The server never sends it. Only if they
     say yes, add \`--register <their email>\` (and \`--register-company <name>\`)
     to the install command. Otherwise add \`--no-register\`. Never put it in the
     answers file or the environment (it is ignored there), and never register
     with an address they did not give you.
   - Hostname sharing is a separate, optional choice for a person at a terminal.
     Never share a hostname for them. Automated installs skip this question.
   - The anonymous install count (on by default): tell them the plan's Privacy
     line. It sends when the install starts, finishes or is upgraded, and the
     server once a week: versions, OS and processor type, a random id, and the
     server's count of people as a range. No email, name or address. If they
     want it off, add \`--no-telemetry\` (or \`telemetry: off\` in the answers file).
2. **Write an answers file** \`slatebox.yaml\` (no secrets in it):

   \`\`\`yaml
   version: 1
   target: local            # local | ssh | k8s | export
   adminEmail: ops@example.com
   ai:
     mode: providers        # or: none
     providers:
       - { id: openai, kind: openai, model: gpt-5-mini, keyFrom: "env:OPENAI_API_KEY" }
       - { id: local, kind: openai-compatible, baseUrl: "http://ollama.internal:11434/v1", model: "qwen3:8b" }
     default: local
   sso: { enabled: false }
   # ssh:  { host: 203.0.113.5, user: root }        with target: ssh
   # address: { team: acme }                         a team address, https://acme.slatebox.team
   # address: { domain: boards.example.com }         for HTTPS on a server or a cluster route
   # address: { tunnel: { host: boards.example.com, token: "file:/path/to/connector-token" } }
   #                                                  your own Cloudflare Tunnel (or token: "env:NAME";
   #                                                  or api: "env:CF_API_TOKEN" to have it made, used once)
   # mobile: on                                     the Slatebox phone app (https addresses only; on by default for a team address)
   # signup: invite                                 invite | open (invite by default for a team address)
   # k8s:  { context: my-cluster, namespace: slatebox, route: ingress, ingressClass: nginx, tlsIssuer: { kind: ClusterIssuer, name: letsencrypt } }
   \`\`\`
3. **Plan**: \`npx -y slatebox@latest plan --answers slatebox.yaml --json\`.
   It changes nothing. Read the \`plan\` event.
   - Exit 2: fix the fields listed in the \`error\` event.
   - Exit 3: answers are missing; the event lists each \`field\`, its
     \`question\`, \`choices\` and the \`flag\` to answer it. Ask the person.
   - Exit 4: a precondition failed (no Docker, no access, port taken, an
     unknown SSH host key, a missing key encryption key). Tell the person what
     the message says; do not work around it: never add --install-docker or
     --new-encryption-key without asking, never turn off ssh host-key
     checking, and never export SLATEBOX_INSTALL_YES (it is ignored).
4. **Show the plan to the person and get an explicit yes.** It lists every
   file, command, object and port, and where the secrets are kept.
   With a team address the short form is
   \`npx slatebox install --team-address <name> --yes\` (add the providers the
   person chose; with --yes and no AI answer, AI is off). Exit 3 with \`id: "address-unavailable"\` lists free
   \`suggestions\`: ask the person to pick one.
5. **Install**: \`npx -y slatebox@latest install --answers slatebox.yaml --yes --json\`.
   For a team address a \`sign-in\` event carries \`verificationUri\` and \`userCode\`:
   show both to the person and ask them to approve it in their browser; the
   command waits. Never approve it yourself.
   A team address is reachable from the internet: tell the person that HTTPS
   ends at Cloudflare, and that their slates, files and database stay on
   their server. Phones (\`mobile\`) and sign-up (\`signup\`) follow the
   person's answer; ask them rather than choose \`signup: open\` yourself.
   Report \`done.address\` from the last line. Do not print or copy any secret;
   the output never contains one. Tell the person where the key encryption key
   is stored (\`done.secretsFile\`) and that they must back it up themselves.
   Nobody can sign up until the first admin exists. Tell the person to run
   \`npx slatebox setup-link\` in their own terminal: it prints a one-time link
   (24 hours, single use) that creates the first account, the server
   administrator. Never run it yourself or ask for the link: it is as good as
   an admin password.
6. **If it fails**: exit 5 means the change was rolled back and the previous
   state is running; exit 6 means a person must act: show them
   \`error.commands\` and stop.
7. **Later**: \`npx slatebox status --json\`, \`npx slatebox upgrade --yes --json\`,
   \`npx slatebox ai add "kind=...,model=...,key=env:VAR" --yes --json\`,
   \`npx slatebox backup\`, \`npx slatebox phones status|on|off --json\`. Never run \`uninstall --delete-data\` unless the person
   asked for their data to be deleted.

Nothing the installer runs sends data anywhere except pulling the image (and,
with consent, installing Docker from get.docker.com, the certificate authority
when a domain is given, Slatebox Cloud when a team address is asked for, and
the registration when the person chose --register). Remove a registration:
\`npx slatebox register --off\`.
`
