<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

# Slatebox architecture

This is the Slatebox system itself.

[Open the live slate](https://app.slatebox.com/canvas/37dca0bc1c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System Administrators"]
  ga_b7zmjkul2w3n["Cloud services"]
  ga_bloi6wd4ll5s["Everyday Users"]
  ga_dt4nsc42i5oy["Work Tools"]
  ga_eqresjlaffil["Model Providers"]
  ga_fq5strccolt5["Outside agents"]
  ga_qkdv433onqxk["Video Call Services"]
  ga_sdgyot4mqbhf["Other Outside Services"]
  ga_w4efu2jxei73("Slatebox<br>12 containers ›")
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_w4efu2jxei73
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_w4efu2jxei73
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_w4efu2jxei73
  ga_w4efu2jxei73 -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_w4efu2jxei73 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_w4efu2jxei73 -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_w4efu2jxei73 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_w4efu2jxei73 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
```

## Parts

- **Everyday Users**: They use Slatebox in their browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **System Administrators**: They install and run Slatebox.
- **Work Tools**: It includes Google Workspace, Slack and Linear.
- **Model Providers**: It includes Anthropic, OpenAI, Cohere and Google Gemini.
- **Video Call Services**: It includes Daily and Zoom for video calls.
- **Cloud services**: AWS, Cloudflare and Microsoft Azure.
- **Other Outside Services**: It includes AWS, Cloudflare, n8n, Zapier, PostHog and GitHub.

## Drill into

- [Containers](containers.md): The parts that run or ship, each on its own.
- [Data](data.md): Where the system keeps its data, and who reads and writes it.
- [API surface](api.md): The routes and operations the system offers.

## About these files

Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from Slatebox/slatebox as of ebae3e1. The same diagrams are in `.mmd` files beside these pages, for tools.

The architecture in words: [SPEC.md](SPEC.md).
