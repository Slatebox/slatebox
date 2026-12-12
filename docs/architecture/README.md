<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

# Slatebox platform architecture

The central system built and managed by the Slatebox software.

[Open the live slate](https://app.slatebox.com/canvas/f3445563f1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System administrators"]
  ga_b7zmjkul2w3n["Cloud infrastructure providers"]
  ga_bloi6wd4ll5s["Web users"]
  ga_dt4nsc42i5oy["Productivity software"]
  ga_eqresjlaffil["Artificial intelligence models"]
  ga_fq5strccolt5["External agents"]
  ga_qkdv433onqxk["Video calling systems"]
  ga_sdgyot4mqbhf["Other third party services"]
  ga_w4efu2jxei73("Slatebox platform<br>10 containers")
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_w4efu2jxei73
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_w4efu2jxei73
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_w4efu2jxei73
  ga_w4efu2jxei73 -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_w4efu2jxei73 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_w4efu2jxei73 -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_w4efu2jxei73 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_w4efu2jxei73 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 76940f9.

Slatebox platform: The central system built and managed by the Slatebox software.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Globe by Judith Lau, group by Icons8.

## Parts

- **Web users**: People who interact with the system using their web browser.
- **External agents**: Software tools and agents that interact with the system through MCP or its API.
- **System administrators**: People responsible for installing and running the system.
- **Productivity software**: Connects with external work systems like Google Workspace, Slack, Linear, and Microsoft 365.
- **Artificial intelligence models**: Provides integrations with external model providers such as Anthropic, OpenAI, Cohere, Google Gemini, and Meta.
- **Video calling systems**: Integrates with video conferencing services such as Daily.co and Zoom.
- **Cloud infrastructure providers**: Utilizes hosted cloud platforms including AWS, Cloudflare, and Microsoft Azure.
- **Other third party services**: Integrates with extra third-party systems including Stripe, n8n, Zapier, GitHub, and PostHog.

## Drill into

- [Containers](containers.md): The parts that run or ship, each on its own.
- [Data](data.md): Where the system keeps its data, and who reads and writes it.
- [API surface](api.md): The routes and operations the system offers.

## About these files

Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from Slatebox/slatebox as of 76940f9. The same diagrams are in `.mmd` files beside these pages, for tools.

The architecture in words: [SPEC.md](SPEC.md).
