<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/fcd159a3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Main database [mongo]"]
    ga_2xfm36voztfk["Roster and lti<br>13 collections"]
    ga_5a4ggdspxcnw["Learn and credentials<br>24 collections"]
    ga_6ofbzqpdi253["Actions and diagram import<br>25 collections"]
    ga_bcegdyomynh4["Library and team export<br>5 collections"]
    ga_ddvyrip4dfwv["Web server and OAuth<br>23 collections"]
    ga_i2zav4tcqil7["Metering and voice<br>6 collections"]
    ga_imopr7cbt6fn["Shared code and rooms<br>80 collections"]
    ga_kimlnywnefdr["Enterprise client and places<br>3 collections"]
    ga_ntvdw4vsfueo["Client and projects<br>3 collections"]
    ga_s4nie3j6gogc["+3 more parts<br>5 collections"]
    ga_wifoin3k7uwp["Enterprise server and live<br>40 collections"]
    ga_zmhwxzgwxfg6["Methods and projects<br>13 collections"]
  end

  ga_2xfm36voztfk ~~~ ga_5a4ggdspxcnw ~~~ ga_6ofbzqpdi253
  ga_bcegdyomynh4 ~~~ ga_ddvyrip4dfwv ~~~ ga_i2zav4tcqil7
  ga_imopr7cbt6fn ~~~ ga_kimlnywnefdr ~~~ ga_ntvdw4vsfueo
  ga_s4nie3j6gogc ~~~ ga_wifoin3k7uwp ~~~ ga_zmhwxzgwxfg6
```

As of Slatebox/slatebox @ 9a65bfb.

Collections by the part of the code that keeps them; each box links to that part's container.

Main database: 3 smaller groups of collections are shown together.

Icons from Noun Project (public domain): bucket by OCHA Visual.

## Parts

- **Main database** (mongo): Keeps the data.
