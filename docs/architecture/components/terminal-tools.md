<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Terminal tools

# Terminal tools: components

Tools people install and run on their own computers.

[Open the live slate](https://app.slatebox.com/canvas/11580cb428): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System operators"]
  ga_b7zmjkul2w3n["Cloud services"]
  ga_eqresjlaffil["AI services"]
  subgraph ga_juo37t3pz32k["Terminal tools [create-slatebox, slatebox]"]
    ga_4b7r3dibbibx("Main slatebox CLI")
    ga_74ea6h6unwbu["AI settings adapter"]
    ga_efbyapi2a3ij("Project scaffolding")
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Deployment rendering")
    ga_w3eo7ndjgp23["Terminal interface"]
    ga_wq5mxorkmc3x("Deployment targets")
  end
  ga_sdgyot4mqbhf["Other services"]
  ga_wzafgueqy2b7[/"Smaller extra parts<br>[slatebox-mcp]<br>10 components ›"/]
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

## Parts

- **Main slatebox CLI** (create-slatebox, slatebox): Core Slatebox command-line interface for setup, cloud operations, and interactive answers.
- **Updater** (create-slatebox, slatebox): Manages Slatebox updates through feeds, policies, locks, and host scripts.
- **Deployment targets** (create-slatebox, slatebox): Exports and addresses deployment targets including Docker, Kubernetes, Cloudflare, and hosts.
- **Deployment rendering** (create-slatebox, slatebox): Generates deployment files such as Compose, Helm, and Kubernetes manifests from settings.
- **Terminal interface** (create-slatebox, slatebox): Terminal user interface for prompts, key input, display modes, and QR codes.
- **AI settings adapter** (create-slatebox, slatebox): Provides an adapter for configuring AI-related Slatebox settings.
- **Project scaffolding** (create-slatebox, slatebox): Entry point for the create-slatebox scaffolding tool that starts a new project.
