<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Extra integrations

# Extra integrations: components

Smaller integration parts, shown together.

[Open the live slate](https://app.slatebox.com/canvas/f7b9375a11): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Main application server<br>[Meteor on Node]<br>10 components"]
  subgraph ga_jpjnicy3q4gx["Extra integrations [n8n-nodes-slatebox, zapier-slatebox]"]
    ga_a2xrebidavkc("Triggers")
    ga_a4aooyc3tcar("Slatebox and credentials")
    ga_gd773lbe36m5("Zapier library code")
    ga_mmfaqe2st734[/"Exec"/]
    ga_owzowciep2wm[/"Slatebox MCP"/]
    ga_rm4m4mvxlqth("Zapier and creates")
  end
  ga_m7oufy5n25kc["Command line tools<br>[create-slatebox, slatebox]<br>7 components"]
  ga_sdgyot4mqbhf["Other services"]
  ga_a2xrebidavkc <-->|"uses"| ga_gd773lbe36m5
  ga_a4aooyc3tcar -->|"uses [HTTPS]"| ga_sdgyot4mqbhf
  ga_jpjnicy3q4gx -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_m7oufy5n25kc -->|"uses"| ga_owzowciep2wm
  ga_mmfaqe2st734 <-->|"uses"| ga_owzowciep2wm
  ga_rm4m4mvxlqth -->|"uses"| ga_a2xrebidavkc
  ga_rm4m4mvxlqth <-->|"uses"| ga_gd773lbe36m5
  ga_rm4m4mvxlqth -->|"runs automations [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 655f45b.

Extra integrations: Smaller integration parts, shown together. Each part links to its folder on GitHub.

Not drawn: single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey.

## Parts

- **Slatebox MCP** (n8n-nodes-slatebox, zapier-slatebox): Code in packages/slatebox-mcp/src and packages/slatebox-mcp/src/client.
- **Zapier and creates** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier and integrations/zapier/creates.
- **Zapier library code** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier/lib and integrations/zapier/searches.
- **Triggers** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier/triggers.
- **Slatebox and credentials** (n8n-nodes-slatebox, zapier-slatebox): Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more.
- **Exec** (n8n-nodes-slatebox, zapier-slatebox): Code in packages/slatebox-mcp/src/exec.
