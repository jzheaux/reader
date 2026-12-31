# reader, serving the directory mounted at /docs:
#
#   docker run -p 127.0.0.1:8734:8734 -p 127.0.0.1:8735:8735 -v ~/notes:/docs jzheaux/reader
#
# Options given after the image name are added to the ones here, so
# `... jzheaux/reader --allow-host nas.local` lets the NAS be reached by name.
#
# esbuild makes the scripts a review copy and a live page run. reader's own
# package leaves it to be installed beside it, so it's taken from an install
# of everything, at the version package-lock.json has, for this platform.
FROM node:26-alpine AS all
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM node:26-alpine

WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=all /app/node_modules/esbuild node_modules/esbuild
COPY --from=all /app/node_modules/@esbuild node_modules/@esbuild
COPY bin bin
COPY build build
COPY src src
COPY static static
COPY features features

# The image's own user, uid 1000, owns /docs when it's a volume of Docker's;
# a directory from the host keeps its owner, so it needs to be writable by
# 1000, or run as its owner with --user.
RUN mkdir /docs && chown node:node /docs
USER node
VOLUME /docs
# 8735 serves the preview frames where a browser can't have them at
# frames.localhost on 8734 (Safari, or another device). 8736 serves live
# pages, and nothing else.
EXPOSE 8734 8735 8736

ENTRYPOINT ["node", "bin/reader.js", "/docs", "--host", "0.0.0.0", "--port", "8734", "--frame-port", "8735", "--live-port", "8736", "--no-browser"]
CMD []
