<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Smaller extra parts

# Smaller extra parts: components

Smaller extra parts grouped together.

[Open the live slate](https://app.slatebox.com/canvas/f7b9375a11): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_7raef7lcg7iv["Main app service<br>[Meteor on Node]<br>10 components ›"]
    ga_rqmix2cuznig["ga_rqmix2cuznig"]
  end
  ga_fq5strccolt5["Outside programs"]
  subgraph ga_jpjnicy3q4gx["Smaller extra parts [slatebox-mcp]"]
    ga_34dolumi5spn["Social sign-in"]
    ga_4blpsojne26c["Enterprise integrations"]
    ga_a2xrebidavkc("Zapier triggers")
    ga_gd773lbe36m5("Zapier shared library")
    ga_idjszzycjsjz("n8n workflow nodes")
    ga_owzowciep2wm[/"Slatebox MCP server"/]
    subgraph ga_pon6omvpq2js["Web app interface"]
      ga_mxcbgwqiomz7["ga_mxcbgwqiomz7"]
    end
    ga_rm4m4mvxlqth("Zapier creates")
    ga_toi2hjvptm6n("Local script execution")
    ga_vt5cw3ia42qp("Zapier searches")
  end
  ga_m7oufy5n25kc["Terminal tools<br>[create-slatebox, slatebox]<br>7 components ›"]
  ga_sdgyot4mqbhf["Other services"]
  ga_a2xrebidavkc <-->|"uses"| ga_gd773lbe36m5
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_jpjnicy3q4gx
  ga_gd773lbe36m5 <-->|"uses"| ga_vt5cw3ia42qp
  ga_idjszzycjsjz -->|"uses [HTTPS]"| ga_sdgyot4mqbhf
  ga_jpjnicy3q4gx -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_m7oufy5n25kc -->|"uses"| ga_owzowciep2wm
  ga_pon6omvpq2js -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_rm4m4mvxlqth <-->|"uses"| ga_gd773lbe36m5
  ga_toi2hjvptm6n <-->|"uses"| ga_owzowciep2wm
```

## Parts

- **Slatebox MCP server** (slatebox-mcp): Provides the Slatebox MCP server, CLI, commands, course and app tools, and its API client.
- **Local script execution** (slatebox-mcp): Runs local scripts and returns their execution results for MCP tools.
- **Zapier creates** (slatebox-mcp): Defines Zapier actions to create slates, board cards, comments, notes, presentations, and agent tasks.
- **Zapier triggers** (slatebox-mcp): Defines Zapier triggers for new slates, board cards and comments, and finished agent or recipe runs.
- **Zapier searches** (slatebox-mcp): Defines Zapier searches to find a Slatebox slate or project.
- **Zapier shared library** (slatebox-mcp): Provides Zapier authentication, app registration, API access, signing, fields, and sample shaping shared by the integration.
- **n8n workflow nodes** (slatebox-mcp): Provides the n8n action and trigger nodes for Slatebox and its API credentials.
- **Enterprise integrations** (slatebox-mcp): Provides the enterprise integrations page and its overview data for listing Slatebox integrations.
- **Social sign-in** (slatebox-mcp): Provides the social sign-in API handler and the social sign-in UI component.
- **Web app interface** (slatebox-mcp): Provides Slatebox web routes, the schools page, and slate sharing components.
