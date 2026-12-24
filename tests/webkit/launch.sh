#!/bin/bash
# Playwright's own WebKit launcher, plus one Mac setting for this browser process alone (see launch.ts).
exec "$PW_WEBKIT" "$@" -WTAffordanceUIControllerMinNumberOfLines 100000
