# AI provider rollout

Slatebox promotes an AI feature to DeepInfra only after its live, feature-level
gate passes and the deployed app completes an end-to-end browser check. Provider
telemetry stores provider, model, status, latency, response status, token usage,
and bounded error metadata. It does not store prompts or model responses.

**Changing a provider on Cloud: update `docs/education/student-privacy.md` first.** The school privacy
page names every company a student's or teacher's request can reach. A repo test
(`scripts/student-privacy-providers.test.mjs`) guards the companies named in the shipped presets, but it
cannot see a binding an administrator sets by hand, so a hand-set provider must be reflected on that page
before it goes live.

## Current defaults

The repo ships one built-in default, `BUILTIN_DEFAULT` in
`web/app/server/ai-control/provider-presets.mjs`: Meta's Muse Ember answers every
part of Slatebox that nothing else is set for. The repo pins no per-feature primary
or fallback.

On Cloud, administrators bind other models and providers per feature in AI control,
and may set a fallback a part asks once when its own model fails. Those live choices
belong to the running server's settings, not to this repo, so they are not listed
here.

## Re-run the live gates

From `web/app`, load the untracked local DeepInfra environment file without
printing it:

```sh
node --env-file=settings.local.json scripts/eval-deepinfra-presentation.mjs
DEEPINFRA_MODEL=Qwen/Qwen3-235B-A22B-Instruct-2507 \
  node --env-file=settings.local.json scripts/eval-deepinfra-welcome.mjs
DEEPINFRA_MODEL=deepseek-ai/DeepSeek-V3.2 \
  node --env-file=settings.local.json scripts/eval-deepinfra-layout.mjs
```

Do not promote a feature from a single lucky response. Require at least three
consecutive complete gate passes, then verify the real workflow in the anonymous
test browser and confirm a privacy-safe success record in `aiAudit`. A failed
gate keeps the current primary provider in place.
