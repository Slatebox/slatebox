<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Shared code and rooms modules

# Shared code and rooms: modules

Methods for cloudConnect, rooms and selfhost.

[Open the live slate](https://app.slatebox.com/canvas/ec3af4f58a): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_2u3wr7vj7npl["Shared code and rooms"]
    ga_2duf4wqo63y4("Library decks")
    ga_4n2a7h72rhi3["Shared code<br>data: agentPresence, agentSuggestions +69"]
    ga_7eiqajhqt6wd["Learn<br>calls GitHub, Hugging Face"]
    ga_b6bwrqbnbnpd["+11 more folders"]
    ga_bababdqszjs7("Infographics")
    ga_bepqkr7lr4gd("Profile")
    ga_bfapf6e63mhe("Library slates")
    ga_bpexmgwpagnq[/"Architecture<br>routes: /x"/]
    ga_jxbfsuog3lne("Rooms")
    ga_syxzb75ciatk["Server rooms<br>data: roomAsks, roomKeys, roomQuestions +4"]
    ga_ufftrao4qurq["Cloud connect<br>data: connectState"]
    ga_wewynvlahflj("Mermaid")
  end
  ga_4n2a7h72rhi3 -->|"uses"| ga_bababdqszjs7
  ga_4n2a7h72rhi3 -->|"calls"| ga_bpexmgwpagnq
  ga_b6bwrqbnbnpd <-->|"reads and writes / uses"| ga_4n2a7h72rhi3
  ga_b6bwrqbnbnpd -->|"uses"| ga_bababdqszjs7
  ga_b6bwrqbnbnpd -->|"uses"| ga_bepqkr7lr4gd
  ga_b6bwrqbnbnpd -->|"uses"| ga_wewynvlahflj
  ga_bepqkr7lr4gd -->|"reads and writes"| ga_4n2a7h72rhi3
  ga_bfapf6e63mhe -->|"calls"| ga_bpexmgwpagnq
  ga_jxbfsuog3lne -->|"reads and writes"| ga_4n2a7h72rhi3
  ga_syxzb75ciatk -->|"reads and writes"| ga_4n2a7h72rhi3
  ga_syxzb75ciatk -->|"uses"| ga_jxbfsuog3lne
  ga_ufftrao4qurq -->|"reads and writes"| ga_4n2a7h72rhi3
  ga_ufftrao4qurq -->|"uses"| ga_b6bwrqbnbnpd
  ga_wewynvlahflj -->|"reads and writes"| ga_4n2a7h72rhi3
  ga_wewynvlahflj -->|"calls"| ga_bpexmgwpagnq
```

As of Slatebox/slatebox @ 9a65bfb.

Shared code and rooms: Methods for cloudConnect, rooms and selfhost. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

11 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
