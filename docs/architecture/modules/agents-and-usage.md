<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Agents and usage modules

# Agents and usage: modules

Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls.

[Open the live slate](https://app.slatebox.com/canvas/39fd3649b8): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ysit6d54v47z["Agents and usage"]
    ga_7mw7lmtzs7a4["Agent endpoints<br>Provides directory and page viewing…"]
    ga_iasgbg5mblsc["Agent connection settings<br>Manages agent configurations and…"]
    ga_ncormwxwdtem["Agent reach and usage<br>Tracks usage and share of voice"]
    ga_p75pou3bumc4["Agent control<br>Manages connections with external model…"]
    ga_tqwiii56sath["Agent workflows<br>Handles agent tasks queues and suggestions"]
  end
  ga_7mw7lmtzs7a4 -->|"reads and writes"| ga_ncormwxwdtem
  ga_iasgbg5mblsc <-->|"uses"| ga_p75pou3bumc4
  ga_ncormwxwdtem -->|"uses"| ga_iasgbg5mblsc
  ga_ncormwxwdtem -->|"uses"| ga_p75pou3bumc4
  ga_tqwiii56sath -->|"uses"| ga_p75pou3bumc4
```

As of Slatebox/slatebox @ fa5ca14.

Agents and usage: Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, hierarchy by Stephen Copinger.
