<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

# Slatebox system architecture

This is the overall software system compiled from the Slatebox codebase.

[Open the live slate](https://app.slatebox.com/canvas/f3445563f1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_b7zmjkul2w3n["Cloud infrastructure services"]
  ga_bloi6wd4ll5s["Users"]
  ga_dt4nsc42i5oy["Workplace tools"]
  ga_eqresjlaffil["Agent model providers"]
  ga_fq5strccolt5["External agents"]
  ga_qkdv433onqxk["Video call services"]
  ga_sdgyot4mqbhf["External services"]
  ga_w4efu2jxei73("Slatebox system<br>10 containers")
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_w4efu2jxei73
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_w4efu2jxei73
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_w4efu2jxei73
  ga_w4efu2jxei73 -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_w4efu2jxei73 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_w4efu2jxei73 -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_w4efu2jxei73 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_w4efu2jxei73 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 83d6113.

Slatebox system: This is the overall software system compiled from the Slatebox codebase.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Globe by Judith Lau, group by Icons8.

## Parts

- **Users**: These are the people who interact with the system through their web browser.
- **External agents**: These are outside systems and tools that interact with Slatebox via an API or Model Context Protocol.
- **Administrators**: These are the individuals who install, configure, and maintain the system.
- **Workplace tools**: These are business application integrations, such as Google Workspace, Slack, Linear, and Microsoft 365.
- **Agent model providers**: These are external intelligence services including Anthropic, OpenAI, Cohere, Google Gemini, and Meta.
- **Video call services**: These are external communication tools, such as Zoom and Daily.co.
- **Cloud infrastructure services**: These are external platforms that provide cloud hosting and security, including AWS, Cloudflare, and Microsoft Azure.
- **External services**: These are third-party services including payment processing, code hosting, and analytics from Stripe, n8n, Zapier, GitHub, and PostHog.

## Drill into

- [Containers](containers.md): The parts that run or ship, each on its own.
- [Data](data.md): Where the system keeps its data, and who reads and writes it.
- [API surface](api.md): The routes and operations the system offers.

## About these files

Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from Slatebox/slatebox as of 83d6113. The same diagrams are in `.mmd` files beside these pages, for tools.

The architecture in words: [SPEC.md](SPEC.md).
