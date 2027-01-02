<img src="ui/logo.svg" width="96" alt="">

# Scholia

A small, calm mail and writing app for researchers. It shows the mail worth reading, keeps the rest out of sight and out of the count, and puts flights, meetings, deadlines and payment dates in a calendar.

Early version, tested on macOS with Gmail and one Chinese university mailbox. The Windows version is built automatically and has not been tried by many people yet.

## Download

The newest version for Mac and Windows is under [Releases](https://github.com/geo-hy/scholia/releases). Each release is named by its date and what changed, and says how to install it. From version 0.24.0 on, the app says when a newer version is out and installs it when you agree. To find out, it reads a small file on GitHub when it starts and every 15 minutes, and sends nothing about you.

## Screens

All names, messages and data in these pictures are invented.

<table>
<tr><td width="50%"><img src="docs/inbox.png" alt="Inbox: what needs a reply comes first"><br>Inbox: what needs a reply comes first</td><td width="50%"><img src="docs/calendar.png" alt="Calendar: a deadline found in a message"><br>Calendar: a deadline found in a message</td></tr>
<tr><td width="50%"><img src="docs/network.png" alt="Network: who writes with whom in a group"><br>Network: who writes with whom in a group</td><td width="50%"><img src="docs/teamwork.png" alt="Teamwork: several people in one paper"><br>Teamwork: several people in one paper</td></tr>
<tr><td width="50%"><img src="docs/supplement.png" alt="Manuscript and supplement side by side"><br>Manuscript and supplement side by side</td><td width="50%"><img src="docs/review.png" alt="Suggestions and comments"><br>Suggestions and comments</td></tr>
<tr><td width="50%"><img src="docs/zotero.png" alt="Citations from Zotero"><br>Citations from Zotero</td><td width="50%"><img src="docs/templates.png" alt="Journal templates"><br>Journal templates</td></tr>
<tr><td width="50%"><img src="docs/refine.png" alt="AI refine: suggestions you accept or reject"><br>AI refine: suggestions you accept or reject</td><td width="50%"><img src="docs/draw.png" alt="Drawing a concept figure"><br>Drawing a concept figure</td></tr>
</table>

## What it does

- Sorts mail by sender and purpose: people, research, sign-in codes, travel, transfers, bills, parcels, security, home
- Sets newsletters, promotions and other bulk mail aside, with one menu to correct any sender
- Reads trips, invitations, deadlines, bills and transfers from your mail into a calendar, with holidays of Canada, the United States and China. It counts what takes place today, and adds up what came in and went out each month
- Writes, replies and forwards, with drafts kept on your computer. A message can carry a calendar invitation that others accept in their own mail program
- The number of messages to read in the menu bar (Mac) or near the clock (Windows), and notifications for new mail that is worth reading
- PDF, PowerPoint, Word, Excel, text and picture files open beside the message, in a pane with a width of your choice
- Network: groups of colleagues with their shared mail, the newest version of every file, an agenda of their meetings and deadlines, a map of who writes with whom, and a search over all of it. Groups are private and never send anything
- Contacts that only you add, with suggestions
- Searches words, titles and people in all mailboxes
- Refines the text you select with Gemini, Claude, OpenAI or any service that is compatible with OpenAI, with your own key. Its changes are suggestions to accept or reject, and citations and numbers stay as they are.
- If you switch it on, the same service reads new mail and suggests dates for the calendar and mail to set aside, each with a reason. Nothing is added or moved until you accept it, nothing is deleted, and you set how much it may use in a month
- Writes papers from journal templates (Nature, Science, AGU, EGU) or your own, moves a paper to another journal's template, with Zotero citations, suggestions and comments. Opens and saves Word files, footnotes included, and exports LaTeX. A document opened from mail is kept only when you save it. Papers go into projects you name, saved files carry the date, and earlier versions are kept
- Keeps PDFs, slides and other files in the project of a paper, chosen or dragged in from the computer, and opens them to read beside the list
- Draws the concept figures of a paper: shapes, lines that hold on to them, and formulas, in the widths of the journals. A PowerPoint slide can be brought in and changed. Exports PDF, SVG and PNG
- Papers, figures and files can be dragged from the list to the desktop or another app, or sent by email from their menu
- Works with several mailboxes over IMAP and SMTP, and finds the servers of many universities from the address

Microsoft 365 mailboxes cannot be connected directly. Their mail can be read through Gmail: see [Connect a mailbox](#connect-a-mailbox).

## Sharing

A paper or a project of papers can be shared with a link. Everyone who has the link can read, change and comment, at the same time, in Scholia (Write & Draw, New project, Open a shared project) or in a browser without installing anything. It does not matter which mailbox the link was sent to. The content is encrypted on the computers of the people who share; the server cannot read it.

**To share your own papers you need a code.** The server that Scholia uses has a limited allowance, so its owner gives a code to each person. Ask for one from whoever gave you Scholia, and paste it under Settings, Sharing. Everything else in the app works without a code, also opening what others share with you.

You can also run a server of your own: see [share/README.md](share/README.md).

## Connect a mailbox

Type your address in Scholia first. It finds the servers of most mailboxes by itself and says which kind of password it needs. Each person prepares their own mailbox once:

| Mailbox | What you do first | What you type as the password |
| --- | --- | --- |
| **Gmail** and Google mail of a school | Switch on [2-Step Verification](https://myaccount.google.com/signinoptions/twosv), then make an [app password](https://myaccount.google.com/apppasswords). Some schools do not allow app passwords | The 16 letters of the app password |
| **Chinese universities and companies** (Tencent Exmail, NetEase, Alibaba, or a server of their own) | In the settings of the web mailbox, switch on IMAP and SMTP (开启 IMAP/SMTP 服务), and make a client password (客户端专用密码) if there is one | The client password, or your normal password if there is none |
| **QQ Mail, 163, 126** | In the settings of the web mailbox, switch on IMAP/SMTP and get an authorization code (授权码) | The authorization code |
| **iCloud** | Make an [app-specific password](https://support.apple.com/102654) | The app-specific password |
| **Other universities** | Look for "IMAP" on the help pages of your IT department | An app password if they offer one, else your normal password |
| **Microsoft 365** of a university or company, **Outlook.com**, **Hotmail** | Recommended: [forward the mail to Gmail](#microsoft-365-forward-to-gmail-recommended). Scholia cannot sign in to these mailboxes itself, as Microsoft accepts only its own sign-in page | As for Gmail |

### Microsoft 365: forward to Gmail (recommended)

1. Open [Outlook on the web](https://outlook.office.com/mail/options/mail/forwarding) with your university or company account: Settings, Mail, Forwarding.
2. Switch on forwarding, enter your Gmail address, choose to keep a copy of forwarded messages, and save.
3. Connect that Gmail mailbox in Scholia as described above, and send yourself a test message.

Good to know:

- Only new mail is forwarded. Older mail stays in Outlook.
- Replies go out from your Gmail address.
- Some universities switch off forwarding to outside addresses, or have rules against it. If the setting is missing or nothing arrives, ask your IT department, and check their rules before you forward work mail.

### Servers

If the servers are not found, open "Server settings" in the sign-in window and type the names from the help pages of your mail service. Port 993 is used for reading and 465 for sending; add another port to the name, such as `smtp.example.edu:587`.

An app password or authorization code can be withdrawn on the same page where it was made, without changing your real password.

## Use

1. Open Scholia and add a mailbox, as described above.
2. Write & Draw starts a paper from a template, or opens a Word document. Save puts a dated Word copy in `Documents/Scholia`, which can be changed in Settings.
3. Guide, at the bottom left, explains the rest.

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## Privacy

Your mail goes only between this computer and your mail servers. To find the servers of a new mailbox Scholia also looks up the domain's public mail records. There is no tracking. Text of a paper or a message is sent to a language model only when you press AI refine, unless you switch on "Let AI read new mail" in Settings. It is off at first. When it is on, the text of new mail, and at first of the last 14 days, in the mailboxes you chose goes to the service you chose, without sign-in codes and security mail. In a message that is what you wrote or selected, without the signature and the message you answer. You choose the service and use your own key, which is kept in the system keychain. A sharing server is used only for papers that are shared, and it cannot read them. Mailboxes are opened read-only: nothing is moved, deleted or marked as read. The one thing it adds is a copy of a message you send. Passwords are kept in the system keychain. Recent messages from the inbox are kept on your computer so that they open at once, and removed when you sign out. Papers, groups and contacts are files on your computer too. Citations come from Zotero on the same computer. Pictures in mail that was set aside stay off until you ask for them.

## Build

You need [Rust](https://rustup.rs) and [Node.js](https://nodejs.org).

    npx @tauri-apps/cli@2 build

Tests: `cargo test --lib`

To publish a version, add it at the top of `CHANGELOG.md`, set the number in `Cargo.toml` and `tauri.conf.json`, and push a tag such as `v0.5.0`. GitHub then builds the Mac and Windows versions and makes the release. When the installers are there, `share/updates.sh <version>` signs them and tells the installed apps. The key for this is only on the computer of the owner.

## Code

| File | Purpose |
| --- | --- |
| `src/filter.rs` | What reaches the inbox, and why the rest does not |
| `src/mailbox.rs` | Mail server connection, sync and live updates |
| `src/message.rs` | Headers, first lines, cleaned HTML, attachments |
| `src/events.rs`, `src/bills.rs` | Trips, invitations and payment dates |
| `src/compose.rs` | Building and sending messages |
| `src/servers.rs` | Finding the servers of an address |
| `src/store.rs` | What is saved on the computer |
| `src/papers.rs` | Papers, templates and groups on the computer, and Word files as parts |
| `src/main.rs` | Window, commands and accounts |
| `ui/app.js` | Mail, calendar, accounts and the guide |
| `ui/groups.js`, `ui/contacts.js`, `ui/search.js` | Network, contacts and search |
| `ui/papers.js`, `ui/templates.js`, `ui/journal.js` | The paper editor and the journal templates |
| `ui/holidays.js` | Holidays in the calendar |
| `ui/press.js` | Where a press between two lines belongs |
| `ui/docx.js`, `ui/latex.js` | Reading and writing Word files, writing LaTeX |

## Templates of journals

The Word templates of Copernicus (EGU), AGU and Science belong to their publishers and are not part of Scholia. When you start a paper in one of them for the first time, the app gets the file from the publisher's own site and keeps it on your computer. If the site does not answer, Scholia asks you to choose the file you downloaded there. The rules of a journal can change: check its pages before you submit.

## Credits

- **Yuan He**: idea, direction and testing in daily research.
- **Claude** (Anthropic): design and code, written together with the author.
- **Antigravity** (Google DeepMind): review of the interface, accessibility and the Morandi palette, redesign of the network map, and creative direction of the launch film.

## License

© 2026 Yuan He. All rights reserved. You may read the code here, and download and use the app. You may not change it and pass it on, or use the code in other work, without written permission. Other people's code in this folder keeps its own license: KaTeX (MIT) in `ui/katex.min.js`, MathJax (Apache 2.0) in `ui/math`, pdf.js by Mozilla (Apache 2.0) in `ui/pdf`, pptx-renderer (Apache 2.0, with parts under MPL 2.0) in `ui/slides`.
