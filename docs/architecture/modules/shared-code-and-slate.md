<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Shared code and slate modules

# Shared code and slate: modules

Code in web/app/imports/api/billing and web/app/imports/api/common and more.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared code and slate"]
    ga_2jnevecame3k["Vendor icons<br>calls GitHub"]
    ga_kd7h7yxaj34c("Security")
    ga_wjyeixqnl2iu["Interface<br>calls Google Workspace"]
    ga_xdtqzpehmt23["Shared code<br>calls GitHub, Linear, Noun Project +2"]
    ga_xxq4g4vl6ckt["Billing"]
  end
  ga_wjyeixqnl2iu -->|"uses"| ga_2jnevecame3k
  ga_wjyeixqnl2iu -->|"uses"| ga_kd7h7yxaj34c
  ga_wjyeixqnl2iu -->|"uses"| ga_xdtqzpehmt23
  ga_wjyeixqnl2iu -->|"uses"| ga_xxq4g4vl6ckt
```

As of Slatebox/slatebox @ 0f7dd2e.

Shared code and slate: Code in web/app/imports/api/billing and web/app/imports/api/common and more. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, Speedometer by Rizalwale.
