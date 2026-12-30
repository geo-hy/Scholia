# The server for shared folders

A Cloudflare Worker that puts the changes of all writers in one order and passes them on. It also serves the web page, which is the same editor as in the app. Everything it stores is encrypted by the writers.

You need Node and an account at Cloudflare; the free plan is enough for a group of co-authors.

1. `./build.sh` puts the web page together in `site`.
2. `npx wrangler login` signs in to your account.
3. `npx wrangler secret put MAKE` sets a code of your choice. Only people with this code can make new shared folders. Co-authors do not need it.
4. `npx wrangler deploy` starts the server and shows its address.
5. In Scholia, open Write, press the dots of a folder, and choose Share. The first time it asks for the address and the code.

To try it on your own computer, put `MAKE=some-code` in `.dev.vars` and run `npx wrangler dev`.
