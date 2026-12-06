<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Learning and classrooms modules

# Learning and classrooms: modules

Runs courses and the classroom, tracks roster and class codes, and issues credentials and attestations.

[Open the live slate](https://app.slatebox.com/canvas/4332dafeeb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_myujnllcnftc["Learning and classrooms"]
    ga_2jzb4ce3brw3["Course Operations<br>Assignments, enrollments, attempts…"]
    ga_4nihvposx2tf["Credentials<br>Issues verifiable digital credentials"]
    ga_5jsjkwvhdxqx["Classroom<br>Classroom posts, links, and imports"]
    ga_b7ftzzxlom3m["Shared Course Logic<br>Course model, build, policy, quality"]
    ga_kpddbv6aqv4z["Attestations<br>Issues and verifies attestations"]
    ga_of7bgdsbnlon[/"Roster<br>Class codes and roster imports"/]
  end
  ga_2jzb4ce3brw3 -->|"reads and writes"| ga_4nihvposx2tf
  ga_2jzb4ce3brw3 -->|"uses"| ga_b7ftzzxlom3m
  ga_2jzb4ce3brw3 <-->|"reads and writes"| ga_kpddbv6aqv4z
  ga_5jsjkwvhdxqx -->|"reads and writes"| ga_2jzb4ce3brw3
  ga_kpddbv6aqv4z <-->|"reads and writes"| ga_4nihvposx2tf
```

As of Slatebox/slatebox @ 655f45b.

Learning and classrooms: Runs courses and the classroom, tracks roster and class codes, and issues credentials and attestations. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, code by BlockSurvey, hierarchy by Stephen Copinger.
