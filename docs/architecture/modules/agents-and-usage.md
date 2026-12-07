<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Agents and usage modules

# Agents and usage: modules

Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls.

[Open the live slate](https://app.slatebox.com/canvas/39fd3649b8): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ysit6d54v47z["Agents and usage"]
    ga_7mw7lmtzs7a4["MCP<br>calls GitHub"]
    ga_iasgbg5mblsc[/"Methods"/]
    ga_ncormwxwdtem["Agent reach<br>data: agentClientDays, agentFirstActions +1"]
    ga_p75pou3bumc4["Agent control<br>calls Anthropic, Google Gemini +6"]
    ga_tqwiii56sath["Agents<br>data: agentRunDays, agentSlateControls"]
  end
  ga_7mw7lmtzs7a4 -->|"reads and writes"| ga_ncormwxwdtem
  ga_iasgbg5mblsc <-->|"uses / calls"| ga_p75pou3bumc4
  ga_ncormwxwdtem -->|"calls"| ga_iasgbg5mblsc
  ga_ncormwxwdtem -->|"uses"| ga_p75pou3bumc4
  ga_tqwiii56sath -->|"uses"| ga_p75pou3bumc4
```

As of Slatebox/slatebox @ 83d6113.

Agents and usage: Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, code by BlockSurvey, hierarchy by Stephen Copinger.
