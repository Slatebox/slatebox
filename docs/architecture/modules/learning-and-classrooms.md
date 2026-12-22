<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Learning and classrooms modules

# Learning and classrooms: modules

LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges.

[Open the live slate](https://app.slatebox.com/canvas/4332dafeeb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_myujnllcnftc["Learning and classrooms"]
    ga_2jzb4ce3brw3["Courses assignments certificates<br>Enrollments attempts and assignment tracking"]
    ga_5jsjkwvhdxqx["Classroom<br>Classroom posts imports and links"]
    ga_b7ftzzxlom3m["Shared learning utilities<br>Course building and badge standards"]
    ga_kpddbv6aqv4z["Attestations<br>Verifiable badge and credential attestations"]
    ga_of7bgdsbnlon[/"Roster<br>Class rosters and student accounts"/]
  end
  ga_2jzb4ce3brw3 -->|"uses"| ga_b7ftzzxlom3m
  ga_5jsjkwvhdxqx -->|"reads and writes"| ga_2jzb4ce3brw3
  ga_kpddbv6aqv4z -->|"uses"| ga_b7ftzzxlom3m
```

As of Slatebox/slatebox @ 4b8df87.

Learning and classrooms: LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, code by BlockSurvey, hierarchy by Stephen Copinger.
