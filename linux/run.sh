#!/bin/sh
# Starts the ViewLive built by linux/build.sh as a Wayland client (DISPLAY is unset: no X11, no XWayland).
# On Windows the window appears on the desktop through WSLg; arguments are files or folders to open:
#   docker run --rm -v "${PWD}:/src" -v viewlive-home:/home/ubuntu -v /run/desktop/mnt/host/wslg:/mnt/wslg viewlive-linux sh /src/linux/run.sh /src/samples
# On a Linux desktop, install release/*.deb or start release/*.AppImage instead.
set -e
# As in a desktop session: Electron picks Wayland when XDG_SESSION_TYPE says so.
export XDG_RUNTIME_DIR=/mnt/wslg/runtime-dir WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland
unset DISPLAY
# --no-sandbox: a container has no user namespaces for Chromium's sandbox (the packages keep it).
exec ~/viewlive/release/linux-unpacked/viewlive --no-sandbox "$@"
