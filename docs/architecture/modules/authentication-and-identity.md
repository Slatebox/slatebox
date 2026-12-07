<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Authentication and identity modules

# Authentication and identity: modules

Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles.

[Open the live slate](https://app.slatebox.com/canvas/fab2d7b804): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_zhw62vlkv4hw["Authentication and identity"]
    ga_4iurhuxazwfi("User profiles<br>Import and manage profile sources")
    ga_5ii3gyu77qgj["Link protection<br>Control access to shared links"]
    ga_as7lrkk62gvq["OAuth integration<br>Handle OAuth flows and clients"]
    ga_dho5kcj4osax["Attestations<br>Verify and render digital attestations"]
    ga_lcpvfxzihvdq["Single Sign-On<br>Authenticate users via external providers"]
    ga_nkp72rirwpgv["Credentials<br>Issue and manage digital credentials"]
    ga_oxo4irztnwqq[/"SCIM user provisioning<br>Provision users and groups"/]
    ga_qyid54os2msg["Social Sign-In<br>Manage third-party social network logins"]
    ga_vwom2z4gkgyg["Cloud connect<br>Manage cloud pairing and identity"]
    ga_xl2vdedhtwhy["Mobile integration<br>Handle mobile app link discovery"]
  end
  ga_as7lrkk62gvq -->|"reads and writes"| ga_vwom2z4gkgyg
  ga_dho5kcj4osax <-->|"reads and writes"| ga_nkp72rirwpgv
  ga_oxo4irztnwqq -->|"reads and writes"| ga_lcpvfxzihvdq
  ga_qyid54os2msg -->|"uses"| ga_4iurhuxazwfi
  ga_qyid54os2msg -->|"reads and writes"| ga_lcpvfxzihvdq
  ga_xl2vdedhtwhy <-->|"reads and writes / uses"| ga_as7lrkk62gvq
```

As of Slatebox/slatebox @ fa5ca14.

Authentication and identity: Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
