# What is inside the Slatebox image, and under which license

The image bundles several programs so that one container is a complete
Slatebox. They are separate works with separate licenses. **The image as a
whole is not under a single license, and it is not "MIT" as a whole.**

## Slatebox: MIT

| Part | License | Text in this image |
| --- | --- | --- |
| Slatebox app | MIT, except its `enterprise/` directory (below) | `slatebox-app-LICENSE.md`, `slatebox-app-LICENSING.md` |
| SlateboxJS, the canvas engine | MIT | `slateboxjs-LICENSE.txt` |
| Slatebox collaboration relay, a fork of y-websocket | MIT | `slatebox-relay-LICENSE.txt` |
| The start-up, health, backup and restore scripts under `/opt/slatebox/bin` and `/opt/slatebox/lib` | MIT, part of the Slatebox app repository | `slatebox-app-LICENSE.md` |

The one exception is the app's `enterprise/` directory (integrations), which
the image includes and runs. It is under the Slatebox Enterprise License, which
allows free use in any Slatebox install. It is source-available, not open
source (`slatebox-app-LICENSING.md`; the full text is `enterprise/LICENSE` in
https://github.com/Slatebox/slatebox).

## Third-party programs, each under its own license

| Part | License | Text in this image |
| --- | --- | --- |
| MongoDB Community Server (`mongod`) | **Server Side Public License, version 1 (SSPL-1.0)**. This is not an MIT-style license. | `third-party/mongodb-server-SSPL.txt`; the libraries it embeds and their licenses: `third-party/mongodb-server-third-party.md` |
| MongoDB Database Tools (`mongodump`, `mongorestore`) | Apache License 2.0 | `third-party/mongodb-database-tools-LICENSE.md`; the libraries they embed: `third-party/mongodb-database-tools-THIRD-PARTY-NOTICES.txt` |
| Caddy, the front proxy | Apache License 2.0 | `third-party/caddy-LICENSE.txt` |
| cloudflared, the secure tunnel for a team address (`/opt/cloudflared/bin/cloudflared`; started only with `SLATEBOX_TUNNEL_TOKEN`) | Apache License 2.0 | `third-party/cloudflared-LICENSE.txt` |
| Keycloak, for single sign-on (`/opt/keycloak`; started only with `SLATEBOX_SSO=keycloak`) | Apache License 2.0; the libraries it bundles, such as the H2 database, under their own licenses | `third-party/keycloak-LICENSE.txt`; each library in `/opt/keycloak/lib` |
| Eclipse Temurin Java runtime, which runs Keycloak (`/opt/java/openjdk`) | GNU General Public License, version 2, with the Classpath Exception | `third-party/openjdk-LICENSE.txt`; every module's notices in `/opt/java/openjdk/legal` |
| Node.js, with the libraries it embeds | MIT, and the licenses listed in its license file | `third-party/node-LICENSE.txt` |
| Meteor, the app's framework | MIT | `third-party/meteor-LICENSE.txt` |
| tini, the container's init | MIT | `third-party/tini-LICENSE.txt` |
| npm packages used by the app and the relay | Each package's own license | In each package's folder under `/opt/slatebox/app/bundle` and `/opt/slatebox/relay/node_modules` |
| Geometry libraries inside the app's own worker files (manifold, earcut, fflate) | Apache License 2.0, ISC and MIT | in the app, `/solid/LICENSE.txt` |
| Fonts: the app's own, served to browsers at /fonts/ and used when the server draws a slate (`/usr/share/fonts/slatebox`), and Liberation | SIL Open Font License 1.1 or Apache License 2.0, per family | `third-party/fonts.md` lists each family's copyright and license; `third-party/fonts-OFL-1.1.txt`, `third-party/fonts-Apache-2.0.txt`, `/usr/share/doc/fonts-liberation/copyright` |
| Fonts for other scripts, emoji and signs in slate images (Noto Sans, Noto Sans CJK, Noto Color Emoji; `/usr/share/fonts/letters`) | SIL Open Font License 1.1 | `/usr/share/fonts/letters/OFL.txt` carries each font's copyright and the license |
| Interface and note fonts (Manrope, Lora, Courier Prime, Caveat), served to browsers by the app at /fonts/ | SIL Open Font License 1.1 | each font's folder in the app (`/fonts/<family>/OFL.txt`; the fonts a slate asks for, `/fonts/lib/<family>/OFL.txt` or `LICENSE.txt`) carries its copyright and license |
| Ubuntu base system | Each package's own license | `/usr/share/doc/*/copyright` |

## About MongoDB and the SSPL

The image runs an unmodified MongoDB Community Server binary, taken from
MongoDB's official `mongo` container image, as the database of this one
Slatebox installation. MongoDB is a separate program that Slatebox talks to
over a network connection; its license does not apply to Slatebox's own code.

The SSPL adds conditions for anyone who offers the functionality of MongoDB
to third parties as a service. If you plan to do that, or to redistribute this
image as part of a product, read `third-party/mongodb-server-SSPL.txt` and
decide what applies to you. This notice is not legal advice.

Setting `MONGO_URL` makes Slatebox use a database you run separately. The
bundled server is then not started, though its binary remains in the image.

All license texts are in `/opt/slatebox/licenses` inside the image:

    docker run --rm --entrypoint cat ghcr.io/slatebox/slatebox /opt/slatebox/licenses/NOTICE.md
