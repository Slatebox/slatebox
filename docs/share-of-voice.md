# Share of voice

**Admin › Overview › Share of voice** shows how often the models people ask name Slatebox. A list of
about 50 questions (Edit questions) goes to each model provider in AI control, once a week on Slatebox
Cloud and when an administrator presses **Run now**. A self-hosted server runs it only with
`SLATEBOX_SHARE_OF_VOICE=on`; `SLATEBOX_SHARE_OF_VOICE_WEB=off` leaves the web search asks out.

## What the numbers mean

- **Named out of answered.** An ask that failed, or came back empty, is never counted as "did not name
  Slatebox". It is left out of every number, and its provider is listed once with the reason and what to do.
- **With web search** comes first: the model looked the question up, which is the closest to what people
  using search see today. New pages and links can change it within days.
- **From memory** is what the model knew when it was trained. Nothing published today changes it until
  the provider ships a new model.
- **Named instead** counts the products in answers that did not name Slatebox. Only products in
  `COMPETITORS` (`web/app/server/agent-reach/sov-core.mjs`) are recognized.
- **Most cited sites** counts each site once per answer with web search (a GitHub repository is its own
  site). "Names Slatebox" is shown when a cited page's title, address or quoted words name it. The page
  itself is not read, so the others say "not known", never "no". Runs from before the card kept them have no
  cited pages, and the card says so.

## Which model is asked

No model name is in the code. For each provider with a key, `chooseProviders` takes the default's model
when the default is that provider's, then a chat model bound to a part of Slatebox, then its first chat
model. Image, voice and listening models are never asked. A row marked for images counts as a chat model
only when a part that needs text is bound to it. A provider with no chat model is listed as not asked.
OpenAI's own API comes first when it has a chat model.

Admin › Growth has a separate daily panel for the owner (`scripts/visibility`), with its own questions
and engines. The two are not comparable.
