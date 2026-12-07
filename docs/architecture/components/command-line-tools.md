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
    ga_4b7r3dibbibx("Slatebox")
    ga_llur4cahp5lt("Updater")
    ga_nru6wp33mp23("Render")
    ga_w3eo7ndjgp23["Slatebox interface"]
    ga_wq5mxorkmc3x("Targets")
  end
  ga_sdgyot4mqbhf["Other services"]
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

As of Slatebox/slatebox @ 9a65bfb.

Command line tools: Command-line tools people install and run. Each part links to its folder on GitHub.

Not drawn: single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, group by Icons8, website by Selot Lo.

## Parts

- **Slatebox** (create-slatebox, slatebox): Code in packages/create-slatebox/bin and packages/slatebox/bin and more.
- **Updater** (create-slatebox, slatebox): Code in packages/slatebox/src/updater.
- **Targets** (create-slatebox, slatebox): Code in packages/slatebox/src/targets.
- **Render** (create-slatebox, slatebox): Code in packages/slatebox/src/render.
- **Slatebox interface** (create-slatebox, slatebox): Code in packages/slatebox/src/ui.
