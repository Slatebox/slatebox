<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › Terminal tools

# Terminal tools: components

Utilities that users can install and execute directly from their command line.

[Open the live slate](https://app.slatebox.com/canvas/11580cb428): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System administrators"]
  ga_b7zmjkul2w3n["Cloud infrastructure providers"]
  ga_eqresjlaffil["Artificial intelligence models"]
  subgraph ga_juo37t3pz32k["Terminal tools [create-slatebox, slatebox]"]
    ga_4b7r3dibbibx("Main slatebox CLI")
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Deployment rendering")
    ga_w3eo7ndjgp23["Terminal interface"]
    ga_wq5mxorkmc3x("Deployment targets")
  end
  ga_sdgyot4mqbhf["Other third party services"]
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_juo37t3pz32k
  ga_4b7r3dibbibx -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_4b7r3dibbibx <-->|"uses"| ga_w3eo7ndjgp23
  ga_4b7r3dibbibx <-->|"uses"| ga_wq5mxorkmc3x
  ga_llur4cahp5lt -->|"uses"| ga_4b7r3dibbibx
  ga_llur4cahp5lt -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_llur4cahp5lt -->|"uses"| ga_wq5mxorkmc3x
  ga_nru6wp33mp23 -->|"uses"| ga_4b7r3dibbibx
  ga_wq5mxorkmc3x -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_wq5mxorkmc3x -->|"uses"| ga_nru6wp33mp23
```

As of Slatebox/slatebox @ 76940f9.

Terminal tools: Utilities that users can install and execute directly from their command line. Each part links to its folder on GitHub.

Not drawn: single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, group by Icons8, website by Selot Lo.

## Parts

- **Main slatebox CLI** (create-slatebox, slatebox): Core command-line utilities, setup wizards, agent settings adapters, and binary entrypoints for initializing and managing projects.
- **Updater** (create-slatebox, slatebox): Manages system updates, release feeds, commands, and host platform deployment script policies.
- **Deployment targets** (create-slatebox, slatebox): Defines various deployment and orchestration targets such as Kubernetes, Docker, and Cloudflare.
- **Deployment rendering** (create-slatebox, slatebox): Coordinates the rendering, composition, and Helm generation of templates and container settings.
- **Terminal interface** (create-slatebox, slatebox): Handles interactive UI elements, terminal commands, rich prompts, and QR code displays.
