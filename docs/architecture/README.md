<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

# Slatebox architecture

This project builds the Slatebox system.

[Open the live slate](https://app.slatebox.com/canvas/37dca0bc1c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Admins"]
  ga_bloi6wd4ll5s["Users"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["Model providers"]
  ga_fq5strccolt5["Outside agents"]
  ga_j3j2qfd6trlp["Stripe"]
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other outside services"]
  ga_w4efu2jxei73("Slatebox<br>10 containers ›")
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_w4efu2jxei73
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_w4efu2jxei73
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_w4efu2jxei73
  ga_w4efu2jxei73 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_w4efu2jxei73 -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_w4efu2jxei73 -->|"charges and meters [HTTPS]"| ga_j3j2qfd6trlp
  ga_w4efu2jxei73 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_w4efu2jxei73 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
```

## Parts

- **Users**: People who use it in the browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **Admins**: People who install and run it.
- **Work tools**: These are Google Workspace, Slack and Linear.
- **Model providers**: These are Anthropic, OpenAI, Cohere and Google Gemini.
- **Video calls**: These are Daily and Zoom for video calls.
- **Stripe**: It handles charges and metering.
- **Other outside services**: These are AWS, Cloudflare, n8n, Zapier and GitHub.

## Drill into

- [Containers](containers.md): The parts that run or ship, each on its own.
- [Data](data.md): Where the system keeps its data, and who reads and writes it.
- [API surface](api.md): The routes and operations the system offers.

## About these files

Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from Slatebox/slatebox as of f362231. The same diagrams are in `.mmd` files beside these pages, for tools.

The architecture in words: [SPEC.md](SPEC.md).
