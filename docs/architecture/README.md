<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

# Slatebox architecture

What Slatebox/slatebox builds.

[Open the live slate](https://app.slatebox.com/canvas/f3445563f1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_b7zmjkul2w3n["Cloud services"]
  ga_bloi6wd4ll5s["Users"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["Model providers"]
  ga_fq5strccolt5["Outside agents"]
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other services"]
  ga_w4efu2jxei73("Slatebox<br>10 containers")
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_w4efu2jxei73
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_w4efu2jxei73
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_w4efu2jxei73
  ga_w4efu2jxei73 -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_w4efu2jxei73 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_w4efu2jxei73 -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_w4efu2jxei73 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_w4efu2jxei73 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 9a65bfb.

Slatebox: What Slatebox/slatebox builds.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Globe by Judith Lau, group by Icons8.

## Parts

- **Users**: People who use it in the browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **Administrators**: People who install and run it.
- **Work tools**: Google Workspace, Slack, Linear and Microsoft 365.
- **Model providers**: Anthropic, OpenAI, Cohere, Google Gemini and Meta models.
- **Video calls**: Daily.co and Zoom.
- **Cloud services**: AWS, Cloudflare and Microsoft Azure.
- **Other services**: Stripe, n8n, Zapier, GitHub and PostHog.

## Drill into

- [Containers](containers.md): The parts that run or ship, each on its own.
- [Data](data.md): Where the system keeps its data, and who reads and writes it.
- [API surface](api.md): The routes and operations the system offers.

## About these files

Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from Slatebox/slatebox as of 9a65bfb. The same diagrams are in `.mmd` files beside these pages, for tools.

The architecture in words: [SPEC.md](SPEC.md).
