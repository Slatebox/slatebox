<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Enterprise integrations modules

# Enterprise integrations: modules

Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations.

[Open the live slate](https://app.slatebox.com/canvas/00c565b822): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kftxmwxcqk2p["Enterprise integrations"]
    ga_6lauvoy34fsf["Core server<br>Core capabilities and integrations"]
    ga_7blxbmunxhkh("Compliance evidence<br>Compliance platform evidence connectors")
    ga_adelgofhxxmc["Learning evidence<br>Evidence reports schedules and reminders"]
    ga_ceoubhrqa6kz["Connect hub<br>Connector handoffs grants and limits"]
    ga_jmocdulk6bsu["Shared code<br>Shared enterprise code and targets"]
    ga_khcwtfhdvj23["+11 more folders"]
    ga_lncsbz4zdvuz["Cloud infrastructure<br>Cloud and workspace connections"]
    ga_phvz2l5ri5py["Live sessions<br>Zoom session entitlements and metering"]
    ga_pspgcmanortf("Enterprise live<br>Live listening and audio processing")
    ga_qma47lng3abc["Agent policy<br>Agent policy service actions"]
    ga_xfli57wj7orn["Team addresses<br>Team email address management"]
    ga_yz62rflcyk4n["Slack integration<br>Slack manifest routes and verification"]
  end
  ga_6lauvoy34fsf -->|"uses"| ga_7blxbmunxhkh
  ga_6lauvoy34fsf -->|"uses"| ga_jmocdulk6bsu
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_khcwtfhdvj23
  ga_6lauvoy34fsf -->|"uses"| ga_qma47lng3abc
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_yz62rflcyk4n
  ga_ceoubhrqa6kz <-->|"reads and writes"| ga_6lauvoy34fsf
  ga_khcwtfhdvj23 -->|"uses"| ga_lncsbz4zdvuz
  ga_lncsbz4zdvuz -->|"reads and writes"| ga_6lauvoy34fsf
  ga_phvz2l5ri5py -->|"reads and writes"| ga_6lauvoy34fsf
  ga_phvz2l5ri5py -->|"uses"| ga_khcwtfhdvj23
  ga_phvz2l5ri5py -->|"uses"| ga_pspgcmanortf
  ga_pspgcmanortf -->|"uses"| ga_khcwtfhdvj23
  ga_qma47lng3abc -->|"uses"| ga_jmocdulk6bsu
```

As of Slatebox/slatebox @ 0a7f0e8.

Enterprise integrations: Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

11 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger.
