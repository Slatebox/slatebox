<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Smaller Code Parts

# Smaller Code Parts: components

These are smaller parts of the code shown together.

[Open the live slate](https://app.slatebox.com/canvas/0be112d473): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_fq5strccolt5["Outside agents"]
  subgraph ga_jpjnicy3q4gx["Smaller Code Parts [slatebox-mcp]"]
    ga_7raef7lcg7iv["Application Server<br>[Meteor on Node]<br>11 components ›"]
    ga_a2xrebidavkc("Triggers")
    ga_gd773lbe36m5("Zapier library code")
    ga_idjszzycjsjz("Nodes and credentials")
    ga_mmfaqe2st734[/"Exec"/]
    ga_owzowciep2wm[/"Slatebox MCP"/]
    ga_pon6omvpq2js["Interface and enterprise"]
    ga_rm4m4mvxlqth("Zapier and creates")
    ga_sdgyot4mqbhf["Other Outside Services"]
  end
  ga_m7oufy5n25kc["Command Line Tools<br>[create-slatebox, slatebox]<br>7 components ›"]
  ga_a2xrebidavkc -->|"uses"| ga_gd773lbe36m5
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_jpjnicy3q4gx
  ga_idjszzycjsjz -->|"uses [HTTPS]"| ga_sdgyot4mqbhf
  ga_jpjnicy3q4gx -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_m7oufy5n25kc -->|"uses"| ga_owzowciep2wm
  ga_mmfaqe2st734 <-->|"uses"| ga_owzowciep2wm
  ga_pon6omvpq2js -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_rm4m4mvxlqth -->|"uses"| ga_a2xrebidavkc
  ga_rm4m4mvxlqth -->|"uses"| ga_gd773lbe36m5
  ga_rm4m4mvxlqth -->|"runs automations [HTTPS]"| ga_sdgyot4mqbhf
```

## Parts

- **Slatebox MCP** (slatebox-mcp): Code in packages/slatebox-mcp/src and packages/slatebox-mcp/src/client.
- **Zapier and creates** (slatebox-mcp): Code in integrations/zapier and integrations/zapier/creates.
- **Zapier library code** (slatebox-mcp): Code in integrations/zapier/lib and integrations/zapier/searches.
- **Interface and enterprise** (slatebox-mcp): Code in w/enterprise and w/web/app/imports/api/common and more.
- **Triggers** (slatebox-mcp): Code in integrations/zapier/triggers.
- **Nodes and credentials** (slatebox-mcp): Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes.
- **Exec** (slatebox-mcp): Code in packages/slatebox-mcp/src/exec.
