<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox system](README.md)

# Slatebox system: API surface

The routes and operations the system offers.

[Open the live slate](https://app.slatebox.com/canvas/a0b014a39a): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_2k3uji65vf6b["c"]
    ga_4ky7odoewzmh["GET /c/:slug"]
  end
  subgraph ga_2xeyheazbi3l["slates"]
    ga_djnl7ge54ixl["GET /slates/createOrDisplay"]
    ga_ougrlccgfhhh["GET /slates/:file"]
  end
  subgraph ga_3l4vminsbaun["stripehooks"]
    ga_gazxhvkw3fsu["POST /stripehooks"]
  end
  subgraph ga_564dqyow42tr["readyz"]
    ga_4wu2wtk7w7ez["GET /readyz"]
  end
  subgraph ga_5dcoje3n7ojv["join"]
    ga_ijdedqidesjx["POST /join"]
  end
  subgraph ga_66b7gdipjcyu["i"]
    ga_3h4y47ksy4xt["GET /i/:slug"]
  end
  subgraph ga_6eibu4o7rnmj["audit-export"]
    ga_smmzp2q3sx5k["GET /audit-export/:ticket"]
  end
  subgraph ga_6skxhw5buikq["ServiceProviderConfig"]
    ga_ybovsgeqpw7v["GET /ServiceProviderConfig"]
  end
  subgraph ga_6srieislnvm3["__vendor"]
    ga_7hxctgdnspnk["POST /__vendor/token"]
    ga_sjiyum2kxllq["POST /__vendor/revoke"]
  end
  subgraph ga_apbmnmkpag3y[".well-known"]
    ga_s4dnjoctzvjv["GET /.well-known/did.json"]
  end
  subgraph ga_crzyrdvfpoi6["device"]
    ga_3oikozwglot3["GET /device"]
    ga_iidadnhs7fn6["POST /device/decide"]
  end
  subgraph ga_dddw6ifo6gzl["Users"]
    ga_3awf6hr3mhyx["PUT /Users/:id"]
    ga_c7wngta44b76["DELETE /Users/:id"]
    ga_fu3t5fyflbkz["POST /Users"]
    ga_h6bejl3osqio["PATCH /Users/:id"]
    ga_qtp2fgd46spk["GET /Users"]
    ga_rajisjdiyayg["GET /Users/:id"]
  end
  subgraph ga_dmpuozg43vlp["livez"]
    ga_qk5daxmcdonc["GET /livez"]
  end
  subgraph ga_eetnnar62qae["Schemas"]
    ga_vatyqbul6fub["GET /Schemas/:id"]
    ga_wqfesrwmd2mo["GET /Schemas"]
  end
  subgraph ga_elpa7xijbez2["ResourceTypes"]
    ga_5dxqpv3x7bvm["GET /ResourceTypes/:id"]
    ga_n445ljov4grv["GET /ResourceTypes"]
  end
  subgraph ga_ij63d7zzz3ku["library"]
    ga_kfvf6npi6lt6["GET /library/:slug/og.png"]
  end
  subgraph ga_iprletsypauo["__state"]
    ga_hynxqillz6ib["GET /__state"]
  end
  subgraph ga_l3ibav3v7p33["rooms"]
    ga_at32vh4vmazt["GET /rooms/:id/me"]
    ga_bvszckshfb3r["GET /rooms/:id/view"]
    ga_d3vvgpalwtq3["POST /rooms/:id/questions/:qid/upvote"]
    ga_gxs577y43qlr["POST /rooms/:id/ask"]
    ga_ifwsytejfy6i["POST /rooms/:id/react"]
    ga_lyzchmf4ld4v["POST /rooms/:id/respond"]
    ga_mltvshhgqkov["POST /rooms/:id/nickname"]
    ga_vkzdkssylnl4["GET /rooms/:id/feed"]
  end
  subgraph ga_lisef7cmin3b["sbimages"]
    ga_mytd6l3wlwur["GET /sbimages/icons/:pack/:file"]
    ga_pks3dyt3jfac["GET /sbimages/:url"]
  end
  subgraph ga_lmhz5xwqmqmv["__control"]
    ga_36zcrnwac6a7["POST /__control"]
  end
  subgraph ga_mxgomdtcooc2["openapi.json"]
    ga_mkfm2h3vxvzb["GET /openapi.json"]
  end
  subgraph ga_pofnpvtag6r7["client.json"]
    ga_vlovqebq5p5q["GET /client.json"]
  end
  subgraph ga_qs6sagexi36j["credentials"]
    ga_2oy2nwcu7e6m["GET /credentials/:id/check.json"]
    ga_2u4mty57qjz6["GET /credentials/:id/ob2/issuer"]
    ga_2xaayelxv3nf["GET /credentials/issuer/ob2"]
    ga_7o2ib7pm2lwr["GET /credentials/:id/ob2/badge"]
    ga_a64g7lnyv7ie["GET /credentials/:id/ob2"]
    ga_ljcx6iyxa5ad["GET /credentials/issuer/did.json"]
    ga_rdbsfghsksrd["GET /credentials/:id"]
    ga_sxykcfqozypp["GET /credentials/status/:listId"]
  end
  subgraph ga_s4x2qbmfdyqk["Groups"]
    ga_eu7gdcg6qcgn["PUT /Groups/:id"]
    ga_rbb6i77hmwvq["PATCH /Groups/:id"]
    ga_sqxklwmqkkp7["GET /Groups"]
    ga_ubhouvbd4vmy["POST /Groups"]
    ga_xkbjtqvhqorl["GET /Groups/:id"]
    ga_xsy3p6xbelut["DELETE /Groups/:id"]
  end
  subgraph ga_vdjax42mu74i["sbupload"]
    ga_ff5qxlcarddd["POST /sbupload/image"]
  end
  subgraph ga_vhq22wzoq3tn["embed"]
    ga_ftulf3hmau6q["GET /embed/:shareId"]
  end
  subgraph ga_wlismme2lodc["j"]
    ga_dgwy4fx7l43z["GET /j"]
    ga_s6kjonc5k2ru["GET /j/:code"]
  end
  subgraph ga_x5gu4pkvru53["x"]
    ga_5mcqskx4uqhf["GET /x"]
  end
  subgraph ga_yxavbpczd24w["verify"]
    ga_5xuvhpxlcufs["GET /verify/:id.json"]
    ga_dl2zws5jtpms["GET /verify/:id"]
    ga_ksywxx3d253r["GET /verify/:id/badge.:ext"]
    ga_vkz5svpf7i36["GET /verify/:id/credential.:ext"]
    ga_wcfgqdm4qb6s["POST /verify/credential"]
  end
  subgraph ga_zvzhmy6y5mlg["attestations"]
    ga_u2c5ygjleapm["GET /attestations/:id/:file"]
  end

  ga_3awf6hr3mhyx ~~~ ga_c7wngta44b76
  ga_fu3t5fyflbkz ~~~ ga_h6bejl3osqio
  ga_qtp2fgd46spk ~~~ ga_rajisjdiyayg
  ga_at32vh4vmazt ~~~ ga_bvszckshfb3r
  ga_d3vvgpalwtq3 ~~~ ga_gxs577y43qlr
  ga_ifwsytejfy6i ~~~ ga_lyzchmf4ld4v
  ga_mltvshhgqkov ~~~ ga_vkzdkssylnl4
  ga_2oy2nwcu7e6m ~~~ ga_2u4mty57qjz6
  ga_2xaayelxv3nf ~~~ ga_7o2ib7pm2lwr
  ga_a64g7lnyv7ie ~~~ ga_ljcx6iyxa5ad
  ga_rdbsfghsksrd ~~~ ga_sxykcfqozypp
  ga_eu7gdcg6qcgn ~~~ ga_rbb6i77hmwvq
  ga_sqxklwmqkkp7 ~~~ ga_ubhouvbd4vmy
  ga_xkbjtqvhqorl ~~~ ga_xsy3p6xbelut
  ga_5xuvhpxlcufs ~~~ ga_dl2zws5jtpms
  ga_ksywxx3d253r ~~~ ga_vkz5svpf7i36
```

## In words

- **\_\_control**: `POST /__control`
- **\_\_state**: `GET /__state`
- **\_\_vendor**: `POST /__vendor/revoke`, `POST /__vendor/token`
- **.well-known**: `GET /.well-known/did.json`
- **attestations**: `GET /attestations/:id/:file`
- **audit-export**: `GET /audit-export/:ticket`
- **c**: `GET /c/:slug`
- **client.json**: `GET /client.json`
- **credentials**: `GET /credentials/:id`, `GET /credentials/:id/check.json`, `GET /credentials/:id/ob2`, `GET /credentials/:id/ob2/badge`, `GET /credentials/:id/ob2/issuer`, `GET /credentials/issuer/did.json`, `GET /credentials/issuer/ob2`, `GET /credentials/status/:listId`
- **device**: `GET /device`, `POST /device/decide`
- **embed**: `GET /embed/:shareId`
- **Groups**: `DELETE /Groups/:id`, `GET /Groups`, `GET /Groups/:id`, `PATCH /Groups/:id`, `POST /Groups`, `PUT /Groups/:id`
- **i**: `GET /i/:slug`
- **j**: `GET /j`, `GET /j/:code`
- **join**: `POST /join`
- **library**: `GET /library/:slug/og.png`
- **livez**: `GET /livez`
- **openapi.json**: `GET /openapi.json`
- **readyz**: `GET /readyz`
- **ResourceTypes**: `GET /ResourceTypes`, `GET /ResourceTypes/:id`
- **rooms**: `GET /rooms/:id/feed`, `GET /rooms/:id/me`, `GET /rooms/:id/view`, `POST /rooms/:id/ask`, `POST /rooms/:id/nickname`, `POST /rooms/:id/questions/:qid/upvote`, `POST /rooms/:id/react`, `POST /rooms/:id/respond`
- **sbimages**: `GET /sbimages/:url`, `GET /sbimages/icons/:pack/:file`
- **sbupload**: `POST /sbupload/image`
- **Schemas**: `GET /Schemas`, `GET /Schemas/:id`
- **ServiceProviderConfig**: `GET /ServiceProviderConfig`
- **slates**: `GET /slates/:file`, `GET /slates/createOrDisplay`
- **stripehooks**: `POST /stripehooks`
- **Users**: `DELETE /Users/:id`, `GET /Users`, `GET /Users/:id`, `PATCH /Users/:id`, `POST /Users`, `PUT /Users/:id`
- **verify**: `GET /verify/:id`, `GET /verify/:id.json`, `GET /verify/:id/badge.:ext`, `GET /verify/:id/credential.:ext`, `POST /verify/credential`
- **x**: `GET /x`

