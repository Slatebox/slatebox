<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Command Line Tools

# Command Line Tools: components

They are tools people install and run from the command line.

[Open the live slate](https://app.slatebox.com/canvas/b6a1db0d4f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System Administrators"]
  ga_b7zmjkul2w3n["Cloud services"]
  ga_eqresjlaffil["Model Providers"]
  subgraph ga_juo37t3pz32k["Command Line Tools [create-slatebox, slatebox]"]
    ga_4b7r3dibbibx("Core CLI Logic")
    ga_74ea6h6unwbu["AI Settings Adapter"]
    ga_efbyapi2a3ij("Project Scaffolding")
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Config Rendering")
    ga_w3eo7ndjgp23["Terminal Interface"]
    ga_wq5mxorkmc3x("Deployment Targets")
  end
  ga_sdgyot4mqbhf["Other Outside Services"]
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_juo37t3pz32k
  ga_4b7r3dibbibx -->|"uses"| ga_74ea6h6unwbu
  ga_4b7r3dibbibx <-->|"uses"| ga_w3eo7ndjgp23
  ga_4b7r3dibbibx <-->|"uses"| ga_wq5mxorkmc3x
  ga_74ea6h6unwbu -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_llur4cahp5lt -->|"uses"| ga_4b7r3dibbibx
  ga_llur4cahp5lt -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_llur4cahp5lt -->|"uses"| ga_wq5mxorkmc3x
  ga_nru6wp33mp23 -->|"uses"| ga_4b7r3dibbibx
  ga_wq5mxorkmc3x -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_wq5mxorkmc3x -->|"uses"| ga_nru6wp33mp23
  ga_wq5mxorkmc3x -->|"stores files and serves assets [HTTPS]"| ga_sdgyot4mqbhf
```

## Parts

- **Core CLI Logic** (create-slatebox, slatebox): Handles the main command-line logic for parsing arguments, cloud and browser operations, and interactive setup prompts.
- **Project Scaffolding** (create-slatebox, slatebox): Provides the create-slatebox command that generates a new Slatebox project.
- **AI Settings Adapter** (create-slatebox, slatebox): Contains the adapter that translates AI settings for the command-line tools.
- **Updater** (create-slatebox, slatebox): Checks for updates and applies them using feeds, locking, and host-specific update scripts.
- **Deployment Targets** (create-slatebox, slatebox): Defines deployment targets such as Docker, Kubernetes, Cloudflare, and host addresses.
- **Config Rendering** (create-slatebox, slatebox): Renders configuration outputs such as Docker Compose, containers, Helm, and Kubernetes manifests.
- **Terminal Interface** (create-slatebox, slatebox): Provides the interactive terminal experience including prompts, key handling, QR codes, and display modes.
