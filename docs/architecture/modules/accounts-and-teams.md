<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Accounts and Teams modules

# Accounts and Teams: modules

Handles sign-in, profiles, phones and passkeys, plus creating and securing teams and organizations.

[Open the live slate](https://app.slatebox.com/canvas/b116b315a9): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_u4kuj4gt4ydm["Accounts and Teams"]
    ga_dzyehqzxdmv2["Interface parts"]
    ga_ey4xkqtvxeqx["SSO"]
    ga_hbvmffif43by["Social"]
    ga_ygmfwoyuuw45["Passkeys"]
  end
  ga_dzyehqzxdmv2 -->|"shows"| ga_ygmfwoyuuw45
  ga_hbvmffif43by -->|"shows"| ga_ey4xkqtvxeqx
```
