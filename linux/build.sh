#!/bin/sh
# Builds ViewLive for Linux in the container: the AppImage, .deb and .tar.gz go to release/ of the checkout.
# From the repository root (PowerShell or a Linux shell):
#   docker build -t viewlive-linux linux
#   docker run --rm -v "${PWD}:/src" -v viewlive-home:/home/ubuntu viewlive-linux sh /src/linux/build.sh
# The volume keeps node_modules between builds.
set -e
mkdir -p ~/viewlive && cd ~/viewlive
rsync -a --delete --exclude node_modules --exclude dist --exclude release --exclude .git /src/ ./
pnpm install
mkdir -p build && rsvg-convert -w 512 -h 512 src/shell/icon.svg -o build/icon.png
pnpm run dist
cp pnpm-lock.yaml /src/
mkdir -p /src/release && cp release/*.AppImage release/*.deb release/*.tar.gz /src/release/
