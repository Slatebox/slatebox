<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Command line tools

# Command line tools: components

Command-line tools people install and run.

[Open the live slate](https://app.slatebox.com/canvas/11580cb428): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_b7zmjkul2w3n["Cloud services"]
  ga_eqresjlaffil["Model providers"]
  subgraph ga_juo37t3pz32k["Command line tools [create-slatebox, slatebox]"]
    ga_4b7r3dibbibx("Main slatebox CLI")
    ga_74ea6h6unwbu["AI settings adapter"]
    ga_efbyapi2a3ij("Project scaffolding")
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Deployment rendering")
    ga_w3eo7ndjgp23["Terminal interface"]
    ga_wq5mxorkmc3x("Deployment targets")
  end
  ga_sdgyot4mqbhf["Other services"]
  ga_wzafgueqy2b7["Extra integrations<br>[n8n-nodes-slatebox, zapier-slatebox]<br>6 components"]
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_juo37t3pz32k
  ga_4b7r3dibbibx -->|"uses"| ga_74ea6h6unwbu
  ga_4b7r3dibbibx <-->|"uses"| ga_w3eo7ndjgp23
  ga_4b7r3dibbibx <-->|"uses"| ga_wq5mxorkmc3x
  ga_4b7r3dibbibx -->|"uses"| ga_wzafgueqy2b7
  ga_74ea6h6unwbu -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_llur4cahp5lt -->|"uses"| ga_4b7r3dibbibx
  ga_llur4cahp5lt -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_llur4cahp5lt -->|"uses"| ga_wq5mxorkmc3x
  ga_nru6wp33mp23 -->|"uses"| ga_4b7r3dibbibx
  ga_wq5mxorkmc3x -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_wq5mxorkmc3x -->|"uses"| ga_nru6wp33mp23
```

As of Slatebox/slatebox @ 655f45b.

Command line tools: Command-line tools people install and run. Each part links to its folder on GitHub.

Not drawn: single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, group by Icons8, website by Selot Lo.

## Parts

- **Project scaffolding** (create-slatebox, slatebox): Creates new Slatebox projects from the create-slatebox command.
- **Main slatebox CLI** (create-slatebox, slatebox): Runs the main slatebox command and handles setup, prompts, browsing and cloud operations.
- **AI settings adapter** (create-slatebox, slatebox): Adapts Slatebox settings for use with AI agents.
- **Updater** (create-slatebox, slatebox): Checks update feeds and installs updates safely under lock and policy controls.
- **Deployment targets** (create-slatebox, slatebox): Defines how Slatebox deploys to Cloudflare, Docker, hosts and Kubernetes targets.
- **Deployment rendering** (create-slatebox, slatebox): Renders Compose, container, Helm and Kubernetes configuration from Slatebox settings.
- **Terminal interface** (create-slatebox, slatebox): Provides interactive terminal prompts, key input, mode handling and QR display.
