<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › AI agents and usage modules

# AI agents and usage: modules

Controls AI agents, prompts, execution, MCP tools, and agent reach, including the enterprise agent policy and AI method settings.

[Open the live slate](https://app.slatebox.com/canvas/39fd3649b8): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ysit6d54v47z["AI agents and usage"]
    ga_7mw7lmtzs7a4["MCP tools<br>Agent discovery and tool endpoints"]
    ga_agzoxxngesba["Execution limits<br>Runs, locks, gates and confirmations"]
    ga_iasgbg5mblsc["AI settings methods<br>Settings, fallback, deadlines and…"]
    ga_ncormwxwdtem["Agent reach<br>Usage and share of voice"]
    ga_p75pou3bumc4["Agent control<br>Model bindings, keys and catalogue"]
    ga_tqwiii56sath["Agent tasks<br>Task queue and agent suggestions"]
  end
  ga_7mw7lmtzs7a4 -->|"reads and writes"| ga_ncormwxwdtem
  ga_agzoxxngesba <-->|"uses / reads and writes"| ga_iasgbg5mblsc
  ga_iasgbg5mblsc <-->|"uses"| ga_p75pou3bumc4
  ga_ncormwxwdtem -->|"uses"| ga_iasgbg5mblsc
  ga_ncormwxwdtem -->|"uses"| ga_p75pou3bumc4
  ga_p75pou3bumc4 -->|"reads and writes"| ga_agzoxxngesba
  ga_tqwiii56sath -->|"reads and writes"| ga_agzoxxngesba
  ga_tqwiii56sath -->|"uses"| ga_p75pou3bumc4
```

As of Slatebox/slatebox @ 6bc8c65.

AI agents and usage: Controls AI agents, prompts, model bindings, agent reach, execution limits and MCP tools for agent services. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, hierarchy by Stephen Copinger.
