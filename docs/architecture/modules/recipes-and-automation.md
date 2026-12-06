<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Recipes and Automation modules

# Recipes and Automation: modules

Defines enterprise recipes and vendor integrations for GitHub, Slack, clouds, webhooks, and custom automation.

[Open the live slate](https://app.slatebox.com/canvas/1d3436f8bb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_liamf7yvxicz["Recipes and Automation"]
    ga_2i3hqdoax5cx["Shared Recipe Utilities<br>Shared manifests scheduling events and text"]
    ga_qbb4otnkidtl["Server Recipe Logic<br>Cloud and workspace vendor recipe actions"]
    ga_yeca6hoiuno7["Recipe Definitions<br>GitHub and Linear graph analysis recipes"]
  end
  ga_qbb4otnkidtl -->|"uses"| ga_2i3hqdoax5cx
  ga_qbb4otnkidtl -->|"uses"| ga_yeca6hoiuno7
  ga_yeca6hoiuno7 -->|"uses"| ga_2i3hqdoax5cx
```

As of Slatebox/slatebox @ 655f45b.

Recipes and Automation: Defines enterprise recipes and vendor integrations for GitHub, Slack, clouds, webhooks, and custom automation. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid.
