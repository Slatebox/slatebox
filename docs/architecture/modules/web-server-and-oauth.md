<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Web server and OAuth modules

# Web server and OAuth: modules

Methods for admin, connection, education and emails and more.

[Open the live slate](https://app.slatebox.com/canvas/64582e959f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ds464gxfwzlt["Web server and OAuth"]
    ga_3h3hx6ttker6["Licenses<br>data: enterpriseLicenseCounters +1"]
    ga_5khz2iys6r4c["Updates<br>calls GitHub"]
    ga_ezfcmxkdvs45["+10 more folders"]
    ga_g3jjfknvf7l7("Mobile")
    ga_hj5z3eo7jbsy["Server<br>data: iconCreditLegends, slateEvents +1"]
    ga_ifnbrcbmtk2v["Instance<br>data: instanceIdentity"]
    ga_kzdu4nhjanc3["Admin<br>data: unlinkedSubscriptions"]
    ga_rwcygcsxwmam["Education<br>data: educationDomains, educationReviews +1"]
    ga_syttgt6a56ri["OAuth<br>data: oauthClients, oauthCodes +5"]
    ga_tg2cnliipygb("Launch")
    ga_udmz4mp26uil["Installs<br>data: installRegistrations, installStats"]
    ga_vs4nj5h6b2w6["Feedback<br>data: feedback, feedbackShots"]
  end
  ga_3h3hx6ttker6 -->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_3h3hx6ttker6 -->|"reads and writes"| ga_syttgt6a56ri
  ga_g3jjfknvf7l7 <-->|"reads and writes / uses"| ga_syttgt6a56ri
  ga_hj5z3eo7jbsy <-->|"uses / reads and writes"| ga_ezfcmxkdvs45
  ga_hj5z3eo7jbsy -->|"uses"| ga_g3jjfknvf7l7
  ga_ifnbrcbmtk2v -->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_kzdu4nhjanc3 <-->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_rwcygcsxwmam -->|"uses"| ga_ezfcmxkdvs45
  ga_syttgt6a56ri -->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_udmz4mp26uil <-->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_vs4nj5h6b2w6 -->|"reads and writes"| ga_hj5z3eo7jbsy
  ga_vs4nj5h6b2w6 -->|"reads and writes"| ga_udmz4mp26uil
```

As of Slatebox/slatebox @ 9a65bfb.

Web server and OAuth: Methods for admin, connection, education and emails and more. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

10 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, hierarchy by Stephen Copinger.
