#!/bin/sh
# Puts the web page together: the pages of the app, with web.js in the place of the app itself.
set -e
cd "$(dirname "$0")"
rm -rf site
cp -R ../ui site
# The templates of the journals belong to the publishers, so they are only in the app.
rm -rf site/official
# So is the PDF reader, as the web page has no mail.
rm -rf site/pdf site/slides
# And the letters of formulas in drawn figures, as figures are drawn in the app.
rm -rf site/math
# The app to download, if deploy.sh found it.
if [ -f .app/version.json ]; then
  mkdir site/app; cp .app/* site/app/
  # The day of that version comes from the change log, so the page is right after every release without further work.
  V=$(sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p' .app/version.json)
  DAY=$(sed -n "s/^## \([0-9-]*\), version $V:.*/\1/p" ../CHANGELOG.md | head -1)
  echo "{\"version\":\"$V\",\"day\":\"$DAY\"}" > site/app/version.json
fi
cp web.js site/web.js
sed -i.old -e 's|<script src="words-zh.js">|<script src="web.js"></script><script src="words-zh.js">|' -e 's|<head><meta charset="utf-8">|<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="logo.svg"><meta name="robots" content="noindex">|' site/index.html
rm site/index.html.old
# The first page tells what Scholia is. The pages for papers are at /write, and a link to a shared paper goes on to there.
mv site/index.html site/write.html
sed -i.old -e 's|index\.html?beside=|write?beside=|g' site/papers.js
rm site/papers.js.old
cp home.css home.js site/
cp -R shots site/shots
card=''
if [ -s .domain ]; then card="<meta property=\"og:image\" content=\"https://$(cat .domain)/shots/card.png\"><meta name=\"twitter:card\" content=\"summary_large_image\">"; fi
sed -e "s|@CARD@|$card|" home.html > site/index.html
cat > site/_headers <<'H'
/*
  Content-Security-Policy: default-src 'none'; connect-src 'self' ws: wss:; frame-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Strict-Transport-Security: max-age=31536000
  Cache-Control: no-cache, no-transform
H
