FROM geoffreybooth/meteor-base:3.6.1 AS meteor-build

# Copy the complete app before installing dependencies. Published releases use
# the registry dependency directly; the local production-candidate gate stages
# a packed SlateboxJS artifact beside package.json in a disposable context.
COPY ./app $APP_SOURCE_FOLDER/

# The lock decides every version: npm ci, with no fallback. (meteor-base's build-app-npm-dependencies.sh runs
# `meteor npm ci || meteor npm install`, so a lock npm ci refused was quietly re-resolved to whatever was newest.)
# npm ci fails when package.json and the lock disagree; scripts/candidate-lock.mjs keeps the staged lock as committed.
#
# meteor build outgrew meteor-tool's default 4 GB V8 heap (OOM at 4,096 MB with public courses, 2026-12-04);
# the build container has ~16 GB, so give the tool 8 GB.
#
# Brotli quality 11 beside every hashed JS and CSS file; server/precompressed-static.js serves them (Meteor
# compresses on the fly at quality 4: the main bundle is about 22% larger on the wire). The canvas's code for /draw
# is packed here too, so no server stops for it. About 30 s.
#
# One step, not four: Docker stores the whole result of every step, and only the bundle leaves this stage. Stored on
# its own, the install (about 1.2 GB) and the empty setting after it took a minute of each release (2026-12-22). What the
# build needed and nothing copies (node_modules, Meteor's local folder, npm's download cache) goes before the step ends.
RUN cd "$APP_SOURCE_FOLDER" && \
    echo "== npm ci" && meteor npm ci --no-audit --no-fund && \
    echo "== meteor build" && TOOL_NODE_FLAGS="--max-old-space-size=8192" bash $SCRIPTS_FOLDER/build-meteor-bundle.sh && \
    echo "== brotli" && node $APP_SOURCE_FOLDER/scripts/precompress-static.mjs $APP_BUNDLE_FOLDER/bundle/programs && \
    echo "== server source maps" && node $APP_SOURCE_FOLDER/scripts/server-source-maps.mjs $APP_BUNDLE_FOLDER/bundle/programs/server --keep /source-maps && \
    rm -rf "$APP_SOURCE_FOLDER/node_modules" "$APP_SOURCE_FOLDER/.meteor/local" "$HOME/.npm/_cacache"

# Meteor writes every public file once per browser build. The fonts a slate may ask for are the largest of them: the
# build for older browsers reads the other's, so the image holds them once.
RUN cd $APP_BUNDLE_FOLDER/bundle/programs/web.browser.legacy/app/fonts && rm -rf lib && ln -s ../../../web.browser/app/fonts/lib lib && test -s lib/names.json

# The server's source maps, which the image does without. A release keeps them beside its version, for scripts/translate-stack.mjs
# (docs/releasing.md); a build that has no use for them needs no step more.
FROM scratch AS source-maps
COPY --from=meteor-build /source-maps /source-maps

# Meteor 3.6.1 bundles against Node 26.13.1; the server runs on the newest release of the same line, for its fixes.
# Keep both runtime stages identical.
FROM node:26.15.1-alpine AS server-dependencies

ENV APP_BUNDLE_FOLDER /opt/bundle
ENV SCRIPTS_FOLDER /docker

# Install OS build dependencies, which stay with this intermediate image but don’t become part of the final published image
RUN apk --no-cache add \
    bash \
    g++ \
    make \
    python3

# Copy in entrypoint
COPY --from=meteor-build $SCRIPTS_FOLDER $SCRIPTS_FOLDER/

# Copy in app bundle
COPY --from=meteor-build $APP_BUNDLE_FOLDER/bundle $APP_BUNDLE_FOLDER/bundle/

RUN bash $SCRIPTS_FOLDER/build-meteor-npm-dependencies.sh

# accounts-password@3.3.3 (Meteor 3.6.1) bundles bcrypt 6 and Argon2 with
# prebuilt glibc and musl bindings, so the old bcrypt 5 re-resolve is gone.
# Prove the bundled password hashing loads on Alpine and works.
RUN BCRYPT_ROOT="$APP_BUNDLE_FOLDER/bundle/programs/server/npm/node_modules/meteor/accounts-password" && \
    BCRYPT_ROOT="$BCRYPT_ROOT" node --eval \
      "const root = process.env.BCRYPT_ROOT + '/node_modules/'; const bcrypt = require(root + 'bcrypt'); const argon2 = require(root + 'argon2'); if (!require(root + 'bcrypt/package.json').version.startsWith('6.')) process.exit(1); const hash = bcrypt.hashSync('slatebox-runtime-check', 4); if (!bcrypt.compareSync('slatebox-runtime-check', hash)) process.exit(1); argon2.hash('slatebox-runtime-check').then((argonHash) => argon2.verify(argonHash, 'slatebox-runtime-check')).then((valid) => { if (!valid) process.exit(1) })"

# Meteor creates the server bundle on glibc, so Sharp's generated dependency
# tree contains glibc binaries. Install the matching musl payload explicitly
# for Alpine while deriving versions from the bundled Sharp package.
RUN SHARP_ARCH="$(node --print 'process.arch')" && \
    case "$SHARP_ARCH" in arm64|x64) ;; *) exit 1 ;; esac && \
    SHARP_PACKAGE="$APP_BUNDLE_FOLDER/bundle/programs/server/npm/node_modules/sharp/package.json" && \
    SHARP_VERSION="$(node --print "require('$SHARP_PACKAGE').optionalDependencies['@img/sharp-linuxmusl-' + process.arch]")" && \
    LIBVIPS_VERSION="$(node --print "require('$SHARP_PACKAGE').optionalDependencies['@img/sharp-libvips-linuxmusl-' + process.arch]")" && \
    npm install --prefix /tmp/sharp-musl --ignore-scripts --no-save \
      "@img/sharp-linuxmusl-$SHARP_ARCH@$SHARP_VERSION" \
      "@img/sharp-libvips-linuxmusl-$SHARP_ARCH@$LIBVIPS_VERSION" && \
    cp -R /tmp/sharp-musl/node_modules/@img/* \
      "$APP_BUNDLE_FOLDER/bundle/programs/server/npm/node_modules/@img/" && \
    rm -rf /tmp/sharp-musl && \
    cd "$APP_BUNDLE_FOLDER/bundle/programs/server/npm" && \
    node --eval "require('sharp')"

# Meteor includes node-gyp so native packages can be compiled while the bundle
# is assembled. Native rebuilds are complete above; remove that install-only
# tool and its vulnerable tar/cache tree before copying into the runtime image.
# Meteor also regenerates its own server dependency manifest, so patch
# Underscore at this boundary instead of trusting the app-level lock alone.
RUN SERVER_ROOT="$APP_BUNDLE_FOLDER/bundle/programs/server" && \
    cd "$SERVER_ROOT" && \
    npm install --ignore-scripts --no-audit --no-fund --save-exact underscore@1.13.8 && \
    npm uninstall --ignore-scripts --no-audit --no-fund node-gyp && \
    test ! -e node_modules/node-gyp && \
    node --eval "if (require('underscore/package.json').version !== '1.13.8') process.exit(1)"

# The fonts pictures and PDFs are drawn with for Chinese, Japanese, Korean, Arabic, Hebrew, Thai, the scripts of
# India and more, emoji and signs: only the files a picture may need (58.7 MB) go on to the image.
FROM node:26.13.1-alpine AS letters
COPY ./app/scripts/letters /letters
RUN sh /letters/collect.sh /out

# Start another Docker stage, so that the final image doesn’t contain the layer with the build dependencies
# See previous FROM line; this must match
FROM node:26.15.1-alpine AS runtime

ENV APP_BUNDLE_FOLDER /opt/bundle
ENV SCRIPTS_FOLDER /docker

# Install OS runtime dependencies and font dependencies. py3-fonttools gives pyftsubset (an infographic's
# SVG export embeds only the letters it uses, as woff2: py3-brotli; server/infographics/export.mjs runs it per
# export, so it lives in the runtime image, not a build stage).
RUN apk --no-cache add \
    bash \
    ca-certificates \
    fontconfig \
    wget \
    unzip \
    ttf-liberation \
    curl \
    py3-fonttools \
    py3-brotli && \
    pyftsubset --help >/dev/null

# The fonts the server draws a slate's picture in: the app's own files (public/fonts), as TrueType. Nothing is
# downloaded here.
COPY ./app/public/fonts /tmp/fonts/
COPY ./app/scripts/system-fonts.py /tmp/system-fonts.py
RUN python3 /tmp/system-fonts.py /tmp/fonts /usr/share/fonts/slatebox && \
    rm -rf /tmp/fonts /tmp/system-fonts.py
COPY --from=letters /out/ /usr/share/fonts/letters/
COPY ./app/scripts/letters/66-slatebox-letters.conf /etc/fonts/conf.d/66-slatebox-letters.conf

# How the app starts. Set before the app is copied in: after it, Docker walks 1.5 GB again for each of these lines.
ENTRYPOINT ["/docker/entrypoint.sh"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD wget --quiet --tries=1 --spider "http://127.0.0.1:${PORT:-3000}/readyz" || exit 1

CMD ["node", "main.js"]

# Copy in entrypoint with the built and installed dependencies from the previous image
COPY --from=server-dependencies $SCRIPTS_FOLDER $SCRIPTS_FOLDER/

# Copy in app bundle with the built and installed dependencies from the previous image
COPY --from=server-dependencies $APP_BUNDLE_FOLDER/bundle $APP_BUNDLE_FOLDER/bundle/

# Every script is drawn, or the build stops; the check's first drawing writes the font list the renderer reads for
# every picture (the system's fc-cache is older and writes its own). A list holds while its folders keep their time,
# to the nanosecond, and an image layer keeps whole seconds: so the folders are given one first.
COPY ./app/scripts/letters/check.mjs $SCRIPTS_FOLDER/check-letters.mjs
RUN find /usr/share/fonts -type d -exec touch -d '2026-01-01 00:00:00' {} + && \
    fc-cache -f && \
    node $SCRIPTS_FOLDER/check-letters.mjs
