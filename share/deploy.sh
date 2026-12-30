#!/bin/sh
# Builds the web page and puts it with the server on the Cloudflare account that wrangler is signed in to.
set -e
cd "$(dirname "$0")"
./build.sh
# A domain of your own on the same Cloudflare account, if its name is in the file .domain. Everybody's app then changes to it.
if [ -s .domain ]; then d=$(cat .domain); set -- --domain "$d" --var "HOME:https://$d"; else set --; fi
WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false npx --yes wrangler@4 deploy "$@"
