<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Command-line tools

# Command-line tools: components

People install and run these command-line tools.

[Open the live slate](https://app.slatebox.com/canvas/b6a1db0d4f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Admins"]
  ga_eqresjlaffil["Model providers"]
  ga_fqdnwzaceawh[/"Outside agent server<br>[slatebox-mcp]"/]
  subgraph ga_juo37t3pz32k["Command-line tools [create-slatebox, slatebox]"]
    ga_4b7r3dibbibx("Core CLI Logic")
    ga_74ea6h6unwbu["AI Settings Adapter"]
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Config Rendering")
    ga_tt2w2lp3yamp("Command Entry Points")
    ga_w3eo7ndjgp23["Terminal Interface"]
    ga_wq5mxorkmc3x("Deployment Targets")
  end
  ga_sdgyot4mqbhf["Other outside services"]
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_juo37t3pz32k
  ga_4b7r3dibbibx -->|"uses"| ga_74ea6h6unwbu
  ga_4b7r3dibbibx -->|"uses"| ga_fqdnwzaceawh
  ga_4b7r3dibbibx <-->|"uses"| ga_w3eo7ndjgp23
  ga_4b7r3dibbibx <-->|"uses"| ga_wq5mxorkmc3x
  ga_74ea6h6unwbu -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_llur4cahp5lt -->|"uses"| ga_4b7r3dibbibx
  ga_llur4cahp5lt -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_llur4cahp5lt -->|"uses"| ga_wq5mxorkmc3x
  ga_nru6wp33mp23 -->|"uses"| ga_4b7r3dibbibx
  ga_tt2w2lp3yamp -->|"uses"| ga_4b7r3dibbibx
  ga_wq5mxorkmc3x -->|"uses"| ga_nru6wp33mp23
  ga_wq5mxorkmc3x -->|"stores files and serves assets [HTTPS]"| ga_sdgyot4mqbhf
```

## Parts

- **Core CLI Logic** (create-slatebox, slatebox): Handles the main slatebox command flow including setup, prompts, browser and cloud operations.
- **Updater** (create-slatebox, slatebox): Checks for updates and applies them using feeds, locks, policy and host scripts.
- **Deployment Targets** (create-slatebox, slatebox): Defines where slatebox can deploy, including Docker, Kubernetes, Cloudflare and host targets.
- **Config Rendering** (create-slatebox, slatebox): Generates deployment configuration such as Compose, Helm and Kubernetes manifests.
- **Terminal Interface** (create-slatebox, slatebox): Provides the interactive terminal experience including prompts, key handling and QR display.
- **AI Settings Adapter** (create-slatebox, slatebox): Adapts AI settings for use by slatebox.
- **Command Entry Points** (create-slatebox, slatebox): Provides the executable entry points for the slatebox and create-slatebox commands.
