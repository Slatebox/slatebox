<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Authentication and identity modules

# Authentication and identity: modules

Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles.

[Open the live slate](https://app.slatebox.com/canvas/fab2d7b804): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_zhw62vlkv4hw["Authentication and identity"]
    ga_4iurhuxazwfi("Profile")
    ga_5ii3gyu77qgj["Link protection<br>data: slateLinkSecrets, slateLinkUnlocks"]
    ga_as7lrkk62gvq["OAuth<br>data: oauthClients, oauthCodes +5"]
    ga_dho5kcj4osax["Attestations<br>data: attestationKeys, slateAttestations"]
    ga_lcpvfxzihvdq["SSO<br>data: ssoConnections, ssoDomainClaims +3"]
    ga_nkp72rirwpgv["Credentials<br>data: credentialKeys +3"]
    ga_oxo4irztnwqq[/"SCIM<br>routes: /Groups, /Groups/:id +7"/]
    ga_qyid54os2msg["Social signin<br>data: accountConfirmations +2"]
    ga_vwom2z4gkgyg["Cloud connect<br>data: connectState"]
    ga_xl2vdedhtwhy("Mobile")
  end
  ga_as7lrkk62gvq -->|"reads and writes"| ga_vwom2z4gkgyg
  ga_dho5kcj4osax <-->|"reads and writes"| ga_nkp72rirwpgv
  ga_oxo4irztnwqq -->|"reads and writes"| ga_lcpvfxzihvdq
  ga_qyid54os2msg -->|"uses"| ga_4iurhuxazwfi
  ga_qyid54os2msg -->|"reads and writes"| ga_lcpvfxzihvdq
  ga_xl2vdedhtwhy <-->|"reads and writes / uses"| ga_as7lrkk62gvq
```

As of Slatebox/slatebox @ 83d6113.

Authentication and identity: Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
