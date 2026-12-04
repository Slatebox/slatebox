<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Accounts and Teams modules

# Accounts and Teams: modules

Handles sign-in, profiles, phones and passkeys, plus creating and securing teams and organizations.

[Open the live slate](https://app.slatebox.com/canvas/b116b315a9): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_u4kuj4gt4ydm["Accounts and Teams"]
    ga_dzyehqzxdmv2["Account Interface Components<br>Reusable UI for account screens"]
    ga_ey4xkqtvxeqx["SSO<br>Single sign-on sign-in"]
    ga_hbvmffif43by["Social Sign-In<br>Sign in via social providers"]
    ga_ygmfwoyuuw45["Passkeys<br>Passkey sign-in and management"]
  end
  ga_dzyehqzxdmv2 -->|"shows"| ga_ygmfwoyuuw45
  ga_hbvmffif43by -->|"shows"| ga_ey4xkqtvxeqx
```
