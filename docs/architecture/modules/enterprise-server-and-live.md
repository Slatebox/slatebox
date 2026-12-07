<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Enterprise server and live modules

# Enterprise server and live: modules

Code in enterprise/common and enterprise/infra-agent/kubernetes and more.

[Open the live slate](https://app.slatebox.com/canvas/31e4ea9980): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_aw3gqxaffjcg["Enterprise server and live"]
    ga_4scjtwbgdg3a["Live<br>calls Zoom"]
    ga_5hz7m6m6kqmh["+12 more folders"]
    ga_63jig43ca2ut("Connect hub")
    ga_alsbj4n3wsp2["Server<br>data: canvaAccounts +26"]
    ga_b7fnnzetsu5l("Evidence")
    ga_dke6s5shfej5["Recipes<br>calls AWS, GitHub, Google Workspace +3"]
    ga_grpllf4eixdb("Enterprise live")
    ga_k2rlcrint62q["Common recipes<br>calls GitHub, Linear, Slack"]
    ga_rdliqti55h36["Shared code<br>calls Datadog, GitHub, GitLab +8"]
    ga_w6hyxnfetcqn["Infra<br>calls Google Cloud, Google Workspace +2"]
    ga_xqrjdbpcx6ih["Team addresses<br>data: teamAddressAudit +6"]
    ga_y3eoj6qp6a26["Learn<br>data: learnEvidenceReports +3"]
  end
  ga_4scjtwbgdg3a -->|"uses"| ga_5hz7m6m6kqmh
  ga_4scjtwbgdg3a -->|"reads and writes"| ga_alsbj4n3wsp2
  ga_4scjtwbgdg3a -->|"uses"| ga_grpllf4eixdb
  ga_5hz7m6m6kqmh -->|"uses"| ga_dke6s5shfej5
  ga_5hz7m6m6kqmh -->|"uses"| ga_rdliqti55h36
  ga_5hz7m6m6kqmh -->|"uses"| ga_w6hyxnfetcqn
  ga_63jig43ca2ut -->|"reads and writes"| ga_alsbj4n3wsp2
  ga_alsbj4n3wsp2 <-->|"uses / reads and writes"| ga_5hz7m6m6kqmh
  ga_alsbj4n3wsp2 -->|"uses"| ga_b7fnnzetsu5l
  ga_alsbj4n3wsp2 <-->|"uses / reads and writes"| ga_dke6s5shfej5
  ga_alsbj4n3wsp2 -->|"uses"| ga_rdliqti55h36
  ga_dke6s5shfej5 -->|"uses"| ga_k2rlcrint62q
  ga_dke6s5shfej5 -->|"uses"| ga_w6hyxnfetcqn
  ga_w6hyxnfetcqn -->|"reads and writes"| ga_alsbj4n3wsp2
```

As of Slatebox/slatebox @ 9a65bfb.

Enterprise server and live: Code in enterprise/common and enterprise/infra-agent/kubernetes and more. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

12 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger.
