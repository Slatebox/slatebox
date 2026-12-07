<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Enterprise and integrations modules

# Enterprise and integrations: modules

Coordinates multi-user collaboration huddles, shared places, team branding, and enterprise-grade cloud environments.

[Open the live slate](https://app.slatebox.com/canvas/12018bfe35): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_v46d2pla24w5["Enterprise and Integrations"]
    ga_6vt3f7lnmdiy("Shared Live Wording<br>Shared wording for live listening")
    ga_foq2tmq2whkn["Enterprise Client Screens<br>Enterprise screens, integrations…"]
    ga_ijgjkn6oynjn["Shared Integration Code<br>Shared integration wording, logos, install…"]
    ga_ivljttpoypgz["Live Listening<br>Live listening sessions, prompts, admin"]
    ga_vqbuqccrdsdu["Saved Places<br>Saving and importing places from chat"]
  end
  ga_foq2tmq2whkn -->|"uses"| ga_ijgjkn6oynjn
  ga_foq2tmq2whkn <-->|"shows / reads and writes"| ga_vqbuqccrdsdu
  ga_ivljttpoypgz -->|"uses"| ga_6vt3f7lnmdiy
  ga_ivljttpoypgz <-->|"reads and writes / uses"| ga_foq2tmq2whkn
  ga_vqbuqccrdsdu -->|"uses"| ga_ijgjkn6oynjn
```

As of Slatebox/slatebox @ 655f45b.

Enterprise and Integrations: Enterprise-only client screens, live listening, saved places and third-party integrations. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
