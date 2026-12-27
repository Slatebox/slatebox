<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Learning and classrooms modules

# Learning and classrooms: modules

LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges.

[Open the live slate](https://app.slatebox.com/canvas/4332dafeeb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_myujnllcnftc["Learning and classrooms"]
    ga_2jzb4ce3brw3["Course assignment management<br>Courses, assignments, attempts…"]
    ga_5jsjkwvhdxqx["Classroom<br>Classroom posts, links, imports, search"]
    ga_b7ftzzxlom3m["Shared course badge logic<br>Shared course and badge standards"]
    ga_kpddbv6aqv4z["Attestations<br>Credential verification and badge rendering"]
    ga_of7bgdsbnlon[/"Roster<br>Class rosters, accounts, codes and logins"/]
  end
  ga_2jzb4ce3brw3 -->|"uses"| ga_b7ftzzxlom3m
  ga_5jsjkwvhdxqx -->|"reads and writes"| ga_2jzb4ce3brw3
  ga_kpddbv6aqv4z -->|"uses"| ga_b7ftzzxlom3m
  ga_of7bgdsbnlon -->|"reads and writes"| ga_5jsjkwvhdxqx
```

As of Slatebox/slatebox @ 858f78e.

Learning and classrooms: LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, code by BlockSurvey, hierarchy by Stephen Copinger.
