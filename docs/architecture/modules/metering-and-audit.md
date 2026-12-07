<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Metering and audit modules

# Metering and audit: modules

Audits key system event chains, keeps records of user activities, meters resource limits, and runs exports.

[Open the live slate](https://app.slatebox.com/canvas/4c933eec89): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_p76a2oaedxry["Metering and audit"]
    ga_ohxouwevymqf["Link protection<br>Guards links against abuse"]
    ga_qnwsmntwfrsf[/"Metering<br>Tracks usage and metering allowances"/]
    ga_vlbz4c2ijvxu["Audit<br>Records audit chain and events"]
  end
  ga_vlbz4c2ijvxu <-->|"calls / reads and writes"| ga_qnwsmntwfrsf
```

As of Slatebox/slatebox @ 655f45b.

Metering and audit: Tracks usage and metering allowances, records the audit chain and events, and guards links against abuse. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): code by BlockSurvey, hierarchy by Stephen Copinger.
