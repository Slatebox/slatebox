<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Audit Security and Licensing modules

# Audit Security and Licensing: modules

Records audit trails, attestations, exports, link protection, and software licensing.

[Open the live slate](https://app.slatebox.com/canvas/f8d962c759): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_4wucqzmb2db7["Audit Security and Licensing"]
    ga_5lz77oks3oxb["Audit<br>data: auditChains, auditCheckpoints +4"]
    ga_ciunjrvyz5aa["Link protection<br>data: slateLinkSecrets, slateLinkUnlocks"]
    ga_cklv3odwglfw["Team export<br>data: teamExportKeys, teamImportMap +2"]
    ga_kl74xstau5wy["Attestations<br>data: attestationKeys, slateAttestations"]
    ga_rqurwysgryve["Licenses<br>data: enterpriseLicenseCounters +1"]
  end
  ga_kl74xstau5wy -->|"reads and writes"| ga_5lz77oks3oxb
```
