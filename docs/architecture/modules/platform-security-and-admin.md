<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Platform Security and Admin modules

# Platform Security and Admin: modules

Covers platform administration, auditing, attestations, link protection, self-hosting, mobile links, updates and team export.

[Open the live slate](https://app.slatebox.com/canvas/5a0e8f5c6f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_fxoykljnlroo["Platform Security and Admin"]
    ga_5jd623i4lkrb("Self-host setup<br>Self-hosting setup state and guard")
    ga_7f26ftklj4go["Attestations<br>Slate attestations, verification, and badges"]
    ga_ccuxenvq5nzx["Audit trail<br>Audit events, chains, and exports"]
    ga_cdd7gvrfync3["Instance identity<br>Instance identity and description"]
    ga_gpp7e4nd5xj5["Link protection<br>Protected slate link access control"]
    ga_msxl7cwc74gr["Team export<br>Team data export and import"]
    ga_uz3id56jphbv["Updates<br>GitHub update feed and verification"]
    ga_zdhkyvixbor5("Mobile app links<br>App links, discovery, and phones")
  end
  ga_7f26ftklj4go -->|"reads and writes"| ga_ccuxenvq5nzx
  ga_msxl7cwc74gr -->|"reads and writes"| ga_cdd7gvrfync3
  ga_uz3id56jphbv -->|"uses"| ga_5jd623i4lkrb
  ga_uz3id56jphbv -->|"reads and writes"| ga_cdd7gvrfync3
```
