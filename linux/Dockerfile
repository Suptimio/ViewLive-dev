# Linux build and run environment for ViewLive: Node and pnpm to build it, the libraries Electron needs
# to run, and Weston (a Wayland compositor). Used by linux/build.sh and linux/run.sh.
FROM ubuntu:24.04

ARG NODE_VERSION=24.16.0
ARG PNPM_VERSION=12.4.2

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils rsync git weston dbus fonts-dejavu-core \
      libnss3 libgtk-3-0t64 libasound2t64 libgbm1 libxkbfile1 libsecret-1-0 libxss1 \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
      | tar -xJ -C /opt && ln -s "/opt/node-v${NODE_VERSION}-linux-x64/bin/"* /usr/local/bin/ \
    && npm install -g "pnpm@${PNPM_VERSION}" && ln -sf "/opt/node-v${NODE_VERSION}-linux-x64/bin/pnpm" /usr/local/bin/pnpm

# rsvg-convert: the app icon (src/shell/icon.svg) as PNG for the packages; binutils (ar): the .deb.
RUN apt-get update && apt-get install -y --no-install-recommends librsvg2-bin binutils \
    && rm -rf /var/lib/apt/lists/*

USER ubuntu
WORKDIR /home/ubuntu
