<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox platform](README.md)

# Slatebox platform: API surface

The routes and operations the system offers.

[Open the live slate](https://app.slatebox.com/canvas/a0b014a39a): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_2xeyheazbi3l["slates"]
    ga_djnl7ge54ixl["GET /slates/createOrDisplay"]
    ga_ougrlccgfhhh["GET /slates/:file"]
  end
  subgraph ga_4irsubkm6jph["Other routes"]
    ga_36zcrnwac6a7["POST /__control"]
    ga_3h4y47ksy4xt["GET /i/:slug"]
    ga_4ky7odoewzmh["GET /c/:slug"]
    ga_5mcqskx4uqhf["GET /x"]
    ga_cm3ssk52lzo6["POST /:token/take-back"]
    ga_fswmww27l4en["POST /:token/add"]
    ga_ftulf3hmau6q["GET /embed/:shareId"]
    ga_gazxhvkw3fsu["POST /stripehooks"]
    ga_hynxqillz6ib["GET /__state"]
    ga_ijdedqidesjx["POST /join"]
    ga_kfvf6npi6lt6["GET /library/:slug/og.png"]
    ga_l7nm7q6hd37o["POST /:token/report"]
    ga_m5lmz6as5bur["POST /act"]
    ga_mkfm2h3vxvzb["GET /openapi.json"]
    ga_nt7rierqiq65["GET /badges/:id.svg"]
    ga_qk5daxmcdonc["GET /livez"]
    ga_s4dnjoctzvjv["GET /.well-known/did.json"]
    ga_smmzp2q3sx5k["GET /audit-export/:ticket"]
    ga_u2c5ygjleapm["GET /attestations/:id/:file"]
    ga_vlovqebq5p5q["GET /client.json"]
    ga_ybovsgeqpw7v["GET /ServiceProviderConfig"]
  end
  subgraph ga_6srieislnvm3["__vendor"]
    ga_7hxctgdnspnk["POST /__vendor/token"]
    ga_sjiyum2kxllq["POST /__vendor/revoke"]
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
  subgraph ga_eetnnar62qae["Schemas"]
    ga_vatyqbul6fub["GET /Schemas/:id"]
    ga_wqfesrwmd2mo["GET /Schemas"]
  end
  subgraph ga_elpa7xijbez2["ResourceTypes"]
    ga_5dxqpv3x7bvm["GET /ResourceTypes/:id"]
    ga_n445ljov4grv["GET /ResourceTypes"]
  end
  subgraph ga_jvn4chcctw4g["root"]
    ga_2wb7s2pv5z7t["GET /"]
    ga_i2xcmzqurynx["GET /:token"]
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
  subgraph ga_r3d4qcrlkf7j["cutout"]
    ga_nuwgnoe46epp["GET /cutout/files.json"]
    ga_ybwdpvlowip6["GET /cutout/files/:name"]
  end
  subgraph ga_s4x2qbmfdyqk["Groups"]
    ga_eu7gdcg6qcgn["PUT /Groups/:id"]
    ga_rbb6i77hmwvq["PATCH /Groups/:id"]
    ga_sqxklwmqkkp7["GET /Groups"]
    ga_ubhouvbd4vmy["POST /Groups"]
    ga_xkbjtqvhqorl["GET /Groups/:id"]
    ga_xsy3p6xbelut["DELETE /Groups/:id"]
  end
  ga_ulpbpej455ap["Slatebox/slatebox API · 78 routes"]
  subgraph ga_vdjax42mu74i["sbupload"]
    ga_5z5mnqggy65y["POST /sbupload/import"]
    ga_ff5qxlcarddd["POST /sbupload/image"]
    ga_sf5b4dic5lz4["POST /sbupload/photo"]
    ga_y2gsj6twzzoa["POST /sbupload/attach"]
  end
  subgraph ga_wlismme2lodc["j"]
    ga_dgwy4fx7l43z["GET /j"]
    ga_s6kjonc5k2ru["GET /j/:code"]
  end
  subgraph ga_yxavbpczd24w["verify"]
    ga_5xuvhpxlcufs["GET /verify/:id.json"]
    ga_dl2zws5jtpms["GET /verify/:id"]
    ga_eewtrsbahvfz["GET /verify/:id/certificate.:ext"]
    ga_ksywxx3d253r["GET /verify/:id/badge.:ext"]
    ga_swwt7igrfpqq["GET /verify/:id/share.png"]
    ga_vkz5svpf7i36["GET /verify/:id/credential.:ext"]
    ga_wcfgqdm4qb6s["POST /verify/credential"]
  end

  ga_36zcrnwac6a7 ~~~ ga_3h4y47ksy4xt ~~~ ga_4ky7odoewzmh ~~~ ga_5mcqskx4uqhf ~~~ ga_cm3ssk52lzo6 ~~~ ga_fswmww27l4en
  ga_ftulf3hmau6q ~~~ ga_gazxhvkw3fsu ~~~ ga_hynxqillz6ib ~~~ ga_ijdedqidesjx ~~~ ga_kfvf6npi6lt6 ~~~ ga_l7nm7q6hd37o
  ga_m5lmz6as5bur ~~~ ga_mkfm2h3vxvzb ~~~ ga_nt7rierqiq65 ~~~ ga_qk5daxmcdonc ~~~ ga_s4dnjoctzvjv ~~~ ga_smmzp2q3sx5k
  ga_u2c5ygjleapm ~~~ ga_vlovqebq5p5q ~~~ ga_ybovsgeqpw7v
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
  ga_eewtrsbahvfz ~~~ ga_ksywxx3d253r
  ga_swwt7igrfpqq ~~~ ga_vkz5svpf7i36
```

## In words

- `Slatebox/slatebox API · 78 routes`
- **\_\_vendor**: `POST /__vendor/revoke`, `POST /__vendor/token`
- **credentials**: `GET /credentials/:id`, `GET /credentials/:id/check.json`, `GET /credentials/:id/ob2`, `GET /credentials/:id/ob2/badge`, `GET /credentials/:id/ob2/issuer`, `GET /credentials/issuer/did.json`, `GET /credentials/issuer/ob2`, `GET /credentials/status/:listId`
- **cutout**: `GET /cutout/files.json`, `GET /cutout/files/:name`
- **device**: `GET /device`, `POST /device/decide`
- **Groups**: `DELETE /Groups/:id`, `GET /Groups`, `GET /Groups/:id`, `PATCH /Groups/:id`, `POST /Groups`, `PUT /Groups/:id`
- **j**: `GET /j`, `GET /j/:code`
- **Other routes**: `GET /.well-known/did.json`, `GET /ServiceProviderConfig`, `GET /__state`, `GET /attestations/:id/:file`, `GET /audit-export/:ticket`, `GET /badges/:id.svg`, `GET /c/:slug`, `GET /client.json`, `GET /embed/:shareId`, `GET /i/:slug`, `GET /library/:slug/og.png`, `GET /livez`, `GET /openapi.json`, `GET /x`, `POST /:token/add`, `POST /:token/report`, `POST /:token/take-back`, `POST /__control`, `POST /act`, `POST /join`, `POST /stripehooks`
- **ResourceTypes**: `GET /ResourceTypes`, `GET /ResourceTypes/:id`
- **rooms**: `GET /rooms/:id/feed`, `GET /rooms/:id/me`, `GET /rooms/:id/view`, `POST /rooms/:id/ask`, `POST /rooms/:id/nickname`, `POST /rooms/:id/questions/:qid/upvote`, `POST /rooms/:id/react`, `POST /rooms/:id/respond`
- **root**: `GET /`, `GET /:token`
- **sbimages**: `GET /sbimages/:url`, `GET /sbimages/icons/:pack/:file`
- **sbupload**: `POST /sbupload/attach`, `POST /sbupload/image`, `POST /sbupload/import`, `POST /sbupload/photo`
- **Schemas**: `GET /Schemas`, `GET /Schemas/:id`
- **slates**: `GET /slates/:file`, `GET /slates/createOrDisplay`
- **Users**: `DELETE /Users/:id`, `GET /Users`, `GET /Users/:id`, `PATCH /Users/:id`, `POST /Users`, `PUT /Users/:id`
- **verify**: `GET /verify/:id`, `GET /verify/:id.json`, `GET /verify/:id/badge.:ext`, `GET /verify/:id/certificate.:ext`, `GET /verify/:id/credential.:ext`, `GET /verify/:id/share.png`, `POST /verify/credential`

