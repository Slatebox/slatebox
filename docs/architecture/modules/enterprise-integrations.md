<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Enterprise Integrations modules

# Enterprise Integrations: modules

Hosts enterprise server actions, Slack and Connect Hub connections, compliance evidence connectors, Kubernetes and cloud providers, team addresses, and cloud pairing.

[Open the live slate](https://app.slatebox.com/canvas/00c565b822): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kftxmwxcqk2p["Enterprise Integrations"]
    ga_6lauvoy34fsf["Enterprise Server Platform<br>Core enterprise integrations and connectors"]
    ga_adelgofhxxmc["Learning Reminders<br>Learning reminders and team rules"]
    ga_ceoubhrqa6kz("Connect Hub<br>Connect Hub broker and grants")
    ga_hjivqthloxk2["Microsoft Integration<br>Microsoft 365 Graph integration"]
    ga_jmocdulk6bsu["Shared Code<br>Shared enterprise code and targets"]
    ga_khcwtfhdvj23["+6 more folders"]
    ga_lncsbz4zdvuz["Infrastructure Helpers<br>Cloud signing registry and XML"]
    ga_ns2tvfygdbbu["Synced Cards<br>Synced cards and boards"]
    ga_oq7llbqjtm7w["Connect Broker Client<br>Connect broker client and refresh"]
    ga_qma47lng3abc["Agent Policy<br>Agent policy service and actions"]
    ga_upyvrywi7he2["Google Integration<br>Google Workspace docs and grants"]
    ga_yz62rflcyk4n["Slack Integration<br>Slack actions routes and verification"]
  end
  ga_6lauvoy34fsf -->|"reads and writes"| ga_adelgofhxxmc
  ga_6lauvoy34fsf -->|"uses"| ga_hjivqthloxk2
  ga_6lauvoy34fsf -->|"uses"| ga_jmocdulk6bsu
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_khcwtfhdvj23
  ga_6lauvoy34fsf -->|"reads and writes"| ga_ns2tvfygdbbu
  ga_6lauvoy34fsf -->|"shows"| ga_oq7llbqjtm7w
  ga_6lauvoy34fsf -->|"uses"| ga_qma47lng3abc
  ga_6lauvoy34fsf <-->|"uses / reads and writes"| ga_yz62rflcyk4n
  ga_ceoubhrqa6kz <-->|"reads and writes / uses"| ga_6lauvoy34fsf
  ga_lncsbz4zdvuz -->|"reads and writes"| ga_6lauvoy34fsf
  ga_qma47lng3abc -->|"uses"| ga_jmocdulk6bsu
  ga_upyvrywi7he2 <-->|"reads and writes / uses"| ga_6lauvoy34fsf
```

As of Slatebox/slatebox @ 6bc8c65.

Enterprise Integrations: Provides the enterprise server platform with shared enterprise code, Connect Hub and Slack integration. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

6 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
