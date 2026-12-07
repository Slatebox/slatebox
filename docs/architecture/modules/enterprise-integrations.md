<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Enterprise integrations modules

# Enterprise integrations: modules

Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations.

[Open the live slate](https://app.slatebox.com/canvas/00c565b822): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kftxmwxcqk2p["Enterprise integrations"]
    ga_6lauvoy34fsf["Core integrations<br>Manage enterprise integrations and accounts"]
    ga_7blxbmunxhkh("Compliance evidence<br>Integrate with external compliance platforms")
    ga_adelgofhxxmc["Learning compliance<br>Schedules and reminders for rules"]
    ga_ceoubhrqa6kz("Connect hub<br>Broker integration grants and installs")
    ga_jmocdulk6bsu["Shared integration code<br>Shared configurations and policies"]
    ga_khcwtfhdvj23["+10 more folders"]
    ga_lncsbz4zdvuz["Cloud infrastructure integrations<br>Connect and collect cloud infrastructure"]
    ga_phvz2l5ri5py["Live integration<br>Live connection synchronization with Zoom"]
    ga_pspgcmanortf("Enterprise live<br>Handle live ledgers and components")
    ga_qma47lng3abc["Agent policy<br>Define and run agent policies"]
    ga_xfli57wj7orn["Team addresses<br>Manage, audit, and blocklist addresses"]
    ga_yz62rflcyk4n["Slack integration<br>Provide Slack manifest and route actions"]
  end
  ga_6lauvoy34fsf -->|"uses"| ga_7blxbmunxhkh
  ga_6lauvoy34fsf -->|"uses"| ga_jmocdulk6bsu
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_khcwtfhdvj23
  ga_6lauvoy34fsf -->|"uses"| ga_qma47lng3abc
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_yz62rflcyk4n
  ga_ceoubhrqa6kz <-->|"reads and writes / uses"| ga_6lauvoy34fsf
  ga_khcwtfhdvj23 -->|"uses"| ga_lncsbz4zdvuz
  ga_lncsbz4zdvuz -->|"reads and writes"| ga_6lauvoy34fsf
  ga_phvz2l5ri5py -->|"reads and writes"| ga_6lauvoy34fsf
  ga_phvz2l5ri5py -->|"uses"| ga_khcwtfhdvj23
  ga_phvz2l5ri5py -->|"uses"| ga_pspgcmanortf
  ga_pspgcmanortf -->|"uses"| ga_khcwtfhdvj23
  ga_qma47lng3abc -->|"uses"| ga_jmocdulk6bsu
```

As of Slatebox/slatebox @ df0c936.

Enterprise integrations: Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

10 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger.
