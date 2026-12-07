<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox system](README.md)

# Slatebox system: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/fcd159a3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Database [mongo]"]
    ga_734ustmlx7s5["Live huddle and voice<br>1 collection"]
    ga_fcfrjdl4o7vp["Metering and audit<br>10 collections"]
    ga_flr6gjth64gi["Enterprise integrations<br>36 collections"]
    ga_g7iqswe5a55w["Infographics and visuals<br>5 collections"]
    ga_ic2khq6ygxg2["Core canvas components<br>3 collections"]
    ga_j6hfhqnwgyf5["Learning and classrooms<br>32 collections"]
    ga_pu2qklffeqbd["Core server and methods<br>49 collections"]
    ga_pxmfl2vyadl6["Authentication and identity<br>24 collections"]
    ga_rjs5hiemx524["Shared core API<br>69 collections"]
    ga_wkffgunmrhu3["Agents and usage<br>5 collections"]
    ga_xguhr4i4s3kq["Shared client API<br>3 collections"]
    ga_zkyghb36e5jy["Enterprise and integrations<br>3 collections"]
  end

  ga_734ustmlx7s5 ~~~ ga_fcfrjdl4o7vp ~~~ ga_flr6gjth64gi
  ga_g7iqswe5a55w ~~~ ga_ic2khq6ygxg2 ~~~ ga_j6hfhqnwgyf5
  ga_pu2qklffeqbd ~~~ ga_pxmfl2vyadl6 ~~~ ga_rjs5hiemx524
  ga_wkffgunmrhu3 ~~~ ga_xguhr4i4s3kq ~~~ ga_zkyghb36e5jy
```

As of Slatebox/slatebox @ fa5ca14.

Collections by the part of the code that keeps them; each box links to that part's container.

Icons from Noun Project (public domain): bucket by OCHA Visual.

## Parts

- **Database** (mongo): This data store houses and preserves the system's databases.
