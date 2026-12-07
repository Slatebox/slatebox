<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Methods and projects modules

# Methods and projects: modules

Methods for admin, architecturePublic, business and canvasConversation and more.

[Open the live slate](https://app.slatebox.com/canvas/320a0838a5): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_47qwhzlklm5p["Methods and projects"]
    ga_3ccsm2r7z5je["Agent policy"]
    ga_3rdft3vxvxp7[/"Join requests<br>methods: architecturePublic.* +1"/]
    ga_azuxyn6um2wc["Growth<br>data: growthDays, growthEvents +2"]
    ga_g3f3buyiek7l[/"Projects<br>methods: projects.*"/]
    ga_gi2tuqx3qyji("oEmbed")
    ga_gwf3oajhtjia["Integrations"]
    ga_undufd47es2g["Interface"]
    ga_uuuu4f53ogzr["Social signin<br>data: accountConfirmations +2"]
    ga_vio4lltvibup[/"Methods<br>data: joinedSlateHistory"/]
    ga_yq6s6zsnx6dm["Walkthroughs<br>data: slateWalkthroughAudio +1"]
    ga_yvwq3mrzka3p["+2 more folders"]
    ga_zkycz57hy3cj["Link protection<br>data: slateLinkSecrets, slateLinkUnlocks"]
  end
  ga_3rdft3vxvxp7 -->|"reads and writes"| ga_azuxyn6um2wc
  ga_gi2tuqx3qyji -->|"calls"| ga_vio4lltvibup
  ga_uuuu4f53ogzr -->|"reads and writes"| ga_azuxyn6um2wc
  ga_uuuu4f53ogzr -->|"calls"| ga_vio4lltvibup
  ga_vio4lltvibup -->|"uses"| ga_3ccsm2r7z5je
  ga_vio4lltvibup -->|"reads and writes"| ga_azuxyn6um2wc
  ga_vio4lltvibup <-->|"calls"| ga_g3f3buyiek7l
  ga_vio4lltvibup -->|"uses"| ga_gwf3oajhtjia
  ga_vio4lltvibup -->|"shows"| ga_undufd47es2g
  ga_vio4lltvibup <-->|"uses / calls"| ga_yvwq3mrzka3p
  ga_vio4lltvibup -->|"reads and writes"| ga_zkycz57hy3cj
  ga_yq6s6zsnx6dm -->|"calls"| ga_vio4lltvibup
  ga_yvwq3mrzka3p -->|"calls"| ga_g3f3buyiek7l
  ga_yvwq3mrzka3p -->|"reads and writes"| ga_zkycz57hy3cj
```

As of Slatebox/slatebox @ 9a65bfb.

Methods and projects: Methods for admin, architecturePublic, business and canvasConversation and more. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

2 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
