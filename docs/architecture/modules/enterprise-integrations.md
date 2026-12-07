<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Enterprise integrations modules

# Enterprise integrations: modules

Implements secure high-availability integrations, custom connection hubs, provider connectors, and Kubernetes services.

[Open the live slate](https://app.slatebox.com/canvas/00c565b822): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kftxmwxcqk2p["Enterprise integrations"]
    ga_6lauvoy34fsf["Integration server<br>Runs core enterprise services and workflows"]
    ga_7blxbmunxhkh["Evidence integrations<br>Feeds evidence to compliance platforms"]
    ga_ceoubhrqa6kz("Connect hub<br>Brokers connections and client grants")
    ga_hjivqthloxk2["Microsoft integration<br>Integrates with Microsoft 365"]
    ga_jmocdulk6bsu["Shared code<br>Shared utilities for integrations"]
    ga_khcwtfhdvj23["+7 more folders"]
    ga_lncsbz4zdvuz["Infrastructure integrations<br>Manages cloud and Kubernetes services"]
    ga_ns2tvfygdbbu["Synced cards<br>Manages synchronized boards and cards"]
    ga_qma47lng3abc["Agent policy<br>Manages policy actions and services"]
    ga_upyvrywi7he2["Google integration<br>Integrates with Google Workspace"]
    ga_xfli57wj7orn["Team addresses<br>Manages and leases team addresses"]
    ga_yz62rflcyk4n["Slack integration<br>Handles Slack integrations and routes"]
  end
  ga_6lauvoy34fsf -->|"uses"| ga_7blxbmunxhkh
  ga_6lauvoy34fsf -->|"uses"| ga_hjivqthloxk2
  ga_6lauvoy34fsf -->|"uses"| ga_jmocdulk6bsu
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_khcwtfhdvj23
  ga_6lauvoy34fsf -->|"reads and writes"| ga_ns2tvfygdbbu
  ga_6lauvoy34fsf -->|"uses"| ga_qma47lng3abc
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_yz62rflcyk4n
  ga_ceoubhrqa6kz <-->|"reads and writes / uses"| ga_6lauvoy34fsf
  ga_khcwtfhdvj23 -->|"uses"| ga_lncsbz4zdvuz
  ga_lncsbz4zdvuz -->|"reads and writes"| ga_6lauvoy34fsf
  ga_qma47lng3abc -->|"uses"| ga_jmocdulk6bsu
  ga_upyvrywi7he2 <-->|"reads and writes / uses"| ga_6lauvoy34fsf
```

As of Slatebox/slatebox @ 83d6113.

Enterprise integrations: Implements secure high-availability integrations, custom connection hubs, provider connectors, and Kubernetes services. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

7 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger.
