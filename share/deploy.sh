#!/bin/sh
# Builds the web page and puts it with the server on the Cloudflare account that wrangler is signed in to.
set -e
cd "$(dirname "$0")"
./build.sh
WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false npx --yes wrangler@4 deploy
