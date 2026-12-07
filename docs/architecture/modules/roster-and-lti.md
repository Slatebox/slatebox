<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Roster and lti modules

# Roster and lti: modules

Methods for classes.

[Open the live slate](https://app.slatebox.com/canvas/d80170435a): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kptgnirxlsbq["Roster and lti"]
    ga_5wbfp4vylu7j[/"SCIM<br>routes: /Groups, /Groups/:id +7"/]
    ga_5yvopjukbcwg["SSO<br>data: ssoConnections, ssoDomainClaims +3"]
    ga_bhuxrx2g46au("Teams")
    ga_jk26tznwun7y("Self-host setup")
    ga_kqtwf6qonqhq[/"Roster<br>methods: classes.*"/]
    ga_q7pgyy4v6jfg["Lti<br>data: ltiClasses, ltiGradeLinks +6"]
  end
  ga_5wbfp4vylu7j -->|"reads and writes"| ga_5yvopjukbcwg
  ga_5wbfp4vylu7j -->|"uses"| ga_bhuxrx2g46au
  ga_5yvopjukbcwg -->|"uses"| ga_bhuxrx2g46au
  ga_jk26tznwun7y <-->|"reads and writes / uses"| ga_5yvopjukbcwg
  ga_kqtwf6qonqhq -->|"reads and writes"| ga_5yvopjukbcwg
  ga_kqtwf6qonqhq -->|"uses"| ga_bhuxrx2g46au
  ga_q7pgyy4v6jfg -->|"reads and writes"| ga_5yvopjukbcwg
  ga_q7pgyy4v6jfg -->|"uses"| ga_bhuxrx2g46au
```

As of Slatebox/slatebox @ 9a65bfb.

Roster and lti: Methods for classes. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
