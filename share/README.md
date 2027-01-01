# The server for sharing

A Cloudflare Worker that puts the changes of all writers in one order and passes them on. It also serves the web page, which is the same editor as in the app. Everything it stores is encrypted by the writers.

You need Node and an account at Cloudflare; the free plan is enough for a group of co-authors.

1. `npx wrangler login` signs in to your account.
2. `./deploy.sh` puts the web page together, starts the server and shows its address.
3. `npx wrangler secret put MAKE` sets the code of the owner. Use a long random one, such as the output of `openssl rand -hex 24`.
4. In Scholia, open Settings, Sharing, and enter the address and the code as one piece: `name.your-account.workers.dev/the-code`.

## Codes for others

The owner sees "Give someone a code" under Settings, Sharing. Each person gets a code of their own, with a limit for how many papers and projects it shares at a time. A code can be stopped, with or without ending what it shares now. The server keeps only a print of each code, so a lost code is replaced by a new one. Co-authors who only open a link need no code.

To try it on your own computer, put `MAKE=some-code` in `.dev.vars` and run `npx wrangler dev`.

## A domain of your own

The free `workers.dev` address does not open everywhere. With a domain on the same Cloudflare account, put its name in the file `share/.domain` and run `./deploy.sh` again. The old address goes on working, and the app of everyone who is connected changes to the new one.

## On phones and tablets

The page for papers can be installed from the browser: Add to Home Screen in Safari, Install app in Chrome. It then opens full screen and without a network.

| File | Purpose |
| --- | --- |
| `app.webmanifest`, `icons/` | The name and icon on the Home Screen |
| `offline.js` | Keeps the files of one version on the device. `build.sh` fills in the version and the list of files |
| `page.js`, `page.css` | The keyboard, the steps to install, and the layout under a finger |

A newer version is fetched in the background and takes over when no paper is open.
