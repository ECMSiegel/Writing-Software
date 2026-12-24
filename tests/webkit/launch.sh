#!/bin/bash
# Playwright's own WebKit launcher, plus one Mac setting for this browser process alone (see launch.ts).
# First, not last: after the address of a browser with a profile of its own, that browser never answers.
exec "$PW_WEBKIT" -WTAffordanceUIControllerMinNumberOfLines 100000 "$@"
