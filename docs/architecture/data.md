<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox platform](README.md)

# Slatebox platform: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/fcd159a3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Database store [mongo]"]
    ga_7kci45zpm54i["Collaboration and projects<br>14 collections"]
    ga_flr6gjth64gi["Enterprise integrations<br>40 collections"]
    ga_hynvfngzriqp["Operations and metrics<br>10 collections"]
    ga_ic2khq6ygxg2["Core canvas components<br>3 collections"]
    ga_j6hfhqnwgyf5["Learning and classrooms<br>22 collections"]
    ga_pu2qklffeqbd["Core server and methods<br>37 collections"]
    ga_pxmfl2vyadl6["Authentication and identity<br>29 collections"]
    ga_rjs5hiemx524["Shared core API<br>69 collections"]
    ga_s4nie3j6gogc["+2 more parts<br>5 collections"]
    ga_wkffgunmrhu3["Agents and usage<br>5 collections"]
    ga_yfd2wvu4v7rw["Developer tools<br>4 collections"]
    ga_zkyghb36e5jy["Enterprise and integrations<br>5 collections"]
  end

  ga_7kci45zpm54i ~~~ ga_flr6gjth64gi ~~~ ga_hynvfngzriqp
  ga_ic2khq6ygxg2 ~~~ ga_j6hfhqnwgyf5 ~~~ ga_pu2qklffeqbd
  ga_pxmfl2vyadl6 ~~~ ga_rjs5hiemx524 ~~~ ga_s4nie3j6gogc
  ga_wkffgunmrhu3 ~~~ ga_yfd2wvu4v7rw ~~~ ga_zkyghb36e5jy
```

As of Slatebox/slatebox @ 76940f9.

Collections by the part of the code that keeps them; each box links to that part's container.

Database store: 2 smaller groups of collections are shown together.

Icons from Noun Project (public domain): bucket by OCHA Visual.

## Parts

- **Database store** (mongo): Acts as the database that stores and persists the system data.
