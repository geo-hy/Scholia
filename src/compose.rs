//! Writes and sends mail.
use base64::{engine::general_purpose::STANDARD, Engine};
use lettre::message::{header::ContentType, Attachment, Mailbox, Mailboxes, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{Message, SmtpTransport, Transport};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Draft {
    pub id: String,
    /// The account it is sent from.
    pub acct: String,
    /// The address on the mail, if it is not the account itself.
    pub from: String,
    pub to: String,
    pub cc: String,
    pub bcc: String,
    pub subject: String,
    /// The words alone. Always sent, for readers that show no formatting.
    pub body: String,
    /// The same with bold, lists and links.
    pub html: String,
    pub font: String,
    /// The message this answers.
    pub reply_uid: Option<u32>,
    pub reply_id: String,
    pub saved: i64,
    /// A meeting the people on the mail are asked to.
    pub invite: Option<Invite>,
    #[serde(skip_serializing)]
    pub files: Vec<Part>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct Part {
    pub name: String,
    pub kind: String,
    /// Base64.
    pub data: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Invite {
    pub id: String,
    pub title: String,
    pub place: String,
    /// As the sender sees it: `2026-12-30T14:00`, or `2026-12-30` for a whole day.
    pub start: String,
    pub end: String,
    /// The same moments for everyone: `20261230T190000Z`, or `20261230`. The last day is not included.
    pub from: String,
    pub until: String,
}

/// The invitation as a calendar file that mail programs can accept (RFC 5545 and 5546).
fn calendar(i: &Invite, from: &str, guests: &[Mailbox]) -> Result<String, String> {
    let text = |s: &str| s.trim().replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,").replace("\r\n", "\\n").replace(['\n', '\r'], "\\n");
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let moment = |s: &str| s.len() == 16 && digits(&s[..8]) && &s[8..9] == "T" && digits(&s[9..15]) && s.ends_with('Z');
    let whole = i.from.len() == 8 && i.until.len() == 8 && digits(&i.from) && digits(&i.until);
    if i.id.is_empty() || i.id.contains(['\r', '\n']) || !(whole || (moment(&i.from) && moment(&i.until))) || i.until <= i.from {
        return Err("The invitation needs a day, and an end after its start.".into());
    }
    if guests.is_empty() {
        return Err("Put at least one person in To or Cc for the invitation.".into());
    }
    let kind = if whole { ";VALUE=DATE" } else { "" };
    let mut lines = vec!["BEGIN:VCALENDAR".into(), "VERSION:2.0".into(), "PRODID:-//Scholia//Scholia//EN".into(), "CALSCALE:GREGORIAN".into(), "METHOD:REQUEST".into(), "BEGIN:VEVENT".into(),
        format!("UID:{}", i.id), format!("DTSTAMP:{}", chrono::Utc::now().format("%Y%m%dT%H%M%SZ")), format!("DTSTART{kind}:{}", i.from), format!("DTEND{kind}:{}", i.until),
        format!("SUMMARY:{}", text(&i.title)), format!("ORGANIZER:mailto:{from}")];
    if !i.place.trim().is_empty() {
        lines.push(format!("LOCATION:{}", text(&i.place)));
    }
    for g in guests {
        let name = g.name.as_deref().unwrap_or("").replace(['"', '\r', '\n'], "");
        let name = if name.is_empty() { String::new() } else { format!(";CN=\"{name}\"") };
        lines.push(format!("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE{name}:mailto:{}", g.email));
    }
    lines.extend(["SEQUENCE:0", "STATUS:CONFIRMED", "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR"].map(String::from));
    // A line has at most 75 bytes. A longer one goes on in the next line, after a space.
    let mut out = String::new();
    for l in lines {
        let mut n = 0;
        for c in l.chars() {
            if n + c.len_utf8() > 74 {
                out.push_str("\r\n ");
                n = 1;
            }
            out.push(c);
            n += c.len_utf8();
        }
        out.push_str("\r\n");
    }
    Ok(out)
}

fn people(what: &str, s: &str) -> Result<Option<Mailboxes>, String> {
    let wrong = || format!("Check the {what} field: one of the addresses is not complete.");
    // Pieces between commas. Names in quotes and addresses in <> stay whole, and an address in <> ends a piece by itself.
    let (mut list, mut now, mut quoted, mut inside) = (vec![], String::new(), false, false);
    for c in s.chars() {
        match c {
            '"' => { quoted = !quoted; now.push(c); }
            '<' if !quoted => { inside = true; now.push(c); }
            '>' if !quoted => { inside = false; now.push(c); list.push(std::mem::take(&mut now)); }
            // A comma of Chinese text stands between two people. Only the other one is also written inside a name.
            ';' | '；' | '\n' | '\r' | '，' | '、' if !quoted && !(inside && matches!(c, '，' | '、')) => { list.push(std::mem::take(&mut now)); list.push(String::new()); inside = false; }
            ',' if !quoted && !inside => list.push(std::mem::take(&mut now)),
            _ => now.push(c),
        }
    }
    if quoted { return Err(wrong()); }
    list.push(now);
    let (mut out, mut before): (Vec<Mailbox>, Option<String>) = (vec![], None);
    let list: Vec<&str> = list.iter().map(|x| x.trim()).collect();
    for (i, x) in list.iter().enumerate() {
        if x.is_empty() {
            // Nothing between two marks. A name that waits for its address did not get one when a semicolon stands here.
            if before.is_some() && list.get(i + 1).is_some() { return Err(wrong()); }
            continue;
        }
        if let Some((name, addr)) = x.rsplit_once('<') {
            let (quoted, name) = (name.trim().starts_with('"'), name.trim().trim_matches(['"', '\'']).trim());
            // "He, Yuan <a@x.org>", as Outlook writes it.
            let name = match before.take() { Some(l) if !name.is_empty() => format!("{l}, {name}"), Some(_) => return Err(wrong()), None => name.to_string() };
            let addr = addr.trim_end_matches('>').trim().trim_start_matches("mailto:");
            // An address before the name belongs to somebody else: a comma is missing.
            if !quoted && name.contains('@') && !name.eq_ignore_ascii_case(addr) { return Err(wrong()); }
            let addr = addr.parse().map_err(|_| wrong())?;
            out.push(Mailbox::new((!name.is_empty()).then_some(name), addr));
        } else if x.contains('@') {
            if before.is_some() { return Err(wrong()); }
            // Addresses with only a space between them.
            for a in x.split_whitespace() { out.push(Mailbox::new(None, a.trim_matches(['"', '\'']).trim_start_matches("mailto:").trim_end_matches('.').parse().map_err(|_| wrong())?)); }
        } else if before.is_none() && x.chars().any(char::is_alphabetic) && x.chars().all(|c| c.is_alphabetic() || " -.'’".contains(c)) {
            before = Some(x.to_string());
        } else if before.is_some() && list.get(i + 1).and_then(|n| n.split_once('<')).is_some_and(|(n, _)| ["phd", "md", "msc", "dphil", "jr", "sr", "ii", "iii"].contains(&n.trim().replace('.', "").to_lowercase().as_str())) {
            // "Smith, John, PhD <a@x.org>"
            before = before.map(|b| format!("{b}, {x}"));
        } else {
            return Err(wrong());
        }
    }
    if before.is_some() { return Err(wrong()); }
    let mut all = Mailboxes::new();
    let some = !out.is_empty();
    out.into_iter().for_each(|m| all.push(m));
    Ok(some.then_some(all))
}

/// The formatted form of a message. Only plain formatting goes out, whatever was in the editor.
fn formatted(d: &Draft) -> String {
    let tags = ["div", "p", "br", "b", "strong", "i", "em", "u", "s", "a", "ul", "ol", "li", "blockquote", "sup", "sub"];
    let clean = ammonia::Builder::default().tags(tags.into()).generic_attributes(Default::default()).link_rel(None).clean(&d.html).to_string();
    let font = match d.font.as_str() {
        "Verdana" => "Verdana, Geneva, sans-serif",
        "Georgia" => "Georgia, serif",
        "Tahoma" => "Tahoma, Geneva, sans-serif",
        _ => "Arial, Helvetica, sans-serif",
    };
    format!("<html><body><div style=\"font-family:{font};font-size:14px;line-height:1.5\">{clean}</div></body></html>")
}

pub fn build(d: &Draft, name: &str) -> Result<Message, String> {
    let addr = if d.from.is_empty() { &d.acct } else { &d.from }.parse().map_err(|_| "The account address is not valid.")?;
    let mut m = Message::builder().from(Mailbox::new((!name.is_empty() && name != d.acct).then(|| name.to_string()), addr)).subject(d.subject.replace(['\r', '\n'], " ")).message_id(None);
    let (to, cc, bcc) = (people("To", &d.to)?, people("Cc", &d.cc)?, people("Bcc", &d.bcc)?);
    if to.is_none() && cc.is_none() && bcc.is_none() {
        return Err("Add at least one address.".into());
    }
    let guests: Vec<Mailbox> = to.iter().chain(cc.iter()).flat_map(|l| l.iter().cloned()).collect();
    for x in to.into_iter().flatten() {
        m = m.to(x);
    }
    for x in cc.into_iter().flatten() {
        m = m.cc(x);
    }
    for x in bcc.into_iter().flatten() {
        m = m.bcc(x);
    }
    let id = d.reply_id.trim().trim_matches(['<', '>']);
    if !id.is_empty() && !id.contains(['\r', '\n']) {
        m = m.in_reply_to(format!("<{id}>")).references(format!("<{id}>"));
    }
    let text = SinglePart::plain(d.body.clone());
    let ics = d.invite.as_ref().map(|i| calendar(i, if d.from.is_empty() { &d.acct } else { &d.from }, &guests)).transpose()?;
    let mut both = (!d.html.trim().is_empty()).then(|| MultiPart::alternative_plain_html(d.body.clone(), formatted(d)));
    if let Some(c) = &ics {
        // Gmail and Outlook show the buttons for this part. The file below is for other programs.
        let part = SinglePart::builder().header(ContentType::parse("text/calendar; charset=utf-8; method=REQUEST").map_err(|e| e.to_string())?).body(c.clone());
        both = Some(both.unwrap_or_else(|| MultiPart::alternative().singlepart(text.clone())).singlepart(part));
    }
    if d.files.is_empty() && ics.is_none() {
        return match both { Some(b) => m.multipart(b), None => m.singlepart(text) }.map_err(|e| e.to_string());
    }
    let mut all = match both { Some(b) => MultiPart::mixed().multipart(b), None => MultiPart::mixed().singlepart(text) };
    for f in &d.files {
        let data = STANDARD.decode(&f.data).map_err(|_| format!("{} could not be read.", f.name))?;
        let kind = ContentType::parse(&f.kind).or_else(|_| ContentType::parse("application/octet-stream")).map_err(|e| e.to_string())?;
        all = all.singlepart(Attachment::new(f.name.clone()).body(data, kind));
    }
    if let Some(c) = ics {
        all = all.singlepart(Attachment::new("invite.ics".into()).body(c, ContentType::parse("application/ics").map_err(|e| e.to_string())?));
    }
    m.multipart(all).map_err(|e| e.to_string())
}

/// `server` is "host" (TLS from the start) or "host:587" (STARTTLS).
pub fn send(server: &str, user: &str, password: &str, m: &Message) -> Result<(), String> {
    let (host, port) = server.split_once(':').unwrap_or((server, "465"));
    let port: u16 = port.parse().map_err(|_| "The sending server's port is not a number.")?;
    let t = if port == 465 || port == 994 { SmtpTransport::relay(host) } else { SmtpTransport::starttls_relay(host) }.map_err(|e| e.to_string())?;
    let t = t.port(port).credentials(Credentials::new(user.into(), password.into())).timeout(Some(Duration::from_secs(60))).build();
    deliver(&t, m)
}

fn deliver(t: &SmtpTransport, m: &Message) -> Result<(), String> {
    t.send(m).map(|_| ()).map_err(|e| {
        if e.is_permanent() || e.is_transient() || e.is_client() { format!("The message was not sent: {e}") } else { format!("The connection failed while sending: {e}. Look in Sent before you try again.") }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uses_the_alias() {
        let m = build(&Draft { acct: "me@x.org".into(), from: "m.example@x.org".into(), to: "a@x.org".into(), ..Default::default() }, "Me").unwrap();
        assert!(m.envelope().from().unwrap().to_string() == "m.example@x.org" && String::from_utf8(m.formatted()).unwrap().contains("<m.example@x.org>"));
    }
    use mail_parser::MessageParser;

    #[test]
    fn formatting_goes_out_with_the_plain_words() {
        let d = Draft { acct: "me@x.org".into(), to: "a@x.org".into(), body: "Hi all".into(), html: "<div onclick=x style='color:red'>Hi <b>all</b><script>bad()</script></div>".into(), font: "Georgia".into(), files: vec![Part { name: "a.pdf".into(), kind: "application/pdf".into(), data: "aGVsbG8=".into() }], ..Default::default() };
        for d in [d.clone(), Draft { files: vec![], ..d }] {
            let raw = build(&d, "").unwrap().formatted();
            let p = MessageParser::default().parse(&raw).unwrap();
            let html = p.body_html(0).unwrap();
            assert!(html.contains("<div>Hi <b>all</b></div>") && html.contains("Georgia") && !html.contains("bad"), "{html}");
            assert_eq!((p.body_text(0).unwrap().trim_end(), p.attachments().count()), ("Hi all", d.files.len()));
        }
    }

    #[test]
    fn an_invitation_can_be_accepted() {
        let i = Invite { id: "u-1@scholia".into(), title: "Lake ice; 讨论第三节的数据和图，以及下一步的安排和分工安排".into(), place: "Room 2, Main St".into(), from: "20261230T190000Z".into(), until: "20261230T200000Z".into(), ..Default::default() };
        let d = Draft { acct: "me@x.org".into(), to: "Bo Li <b@x.org>".into(), cc: "c@x.org".into(), bcc: "hidden@x.org".into(), subject: "Meeting".into(), body: "Hi".into(), html: "<p>Hi</p>".into(), invite: Some(i.clone()), ..Default::default() };
        for d in [d.clone(), Draft { html: String::new(), ..d.clone() }] {
            let raw = build(&d, "").unwrap().formatted();
            let p = MessageParser::default().parse(&raw).unwrap();
            assert_eq!(p.body_text(0).unwrap().trim_end(), "Hi");
            let e = &crate::events::find(&raw, 1_798_000_000)[0];
            assert_eq!((e.id.as_str(), e.start.as_str(), e.end.as_deref(), e.tz.as_deref(), e.place.as_str()), ("u-1@scholia", "2026-12-30T19:00", Some("2026-12-30T20:00"), Some("UTC"), "Room 2, Main St"));
            assert!(e.title.starts_with("Lake ice; 讨论") && e.title.ends_with("分工安排"), "{}", e.title);
        }
        let ics = calendar(&i, "me@x.org", &["Bo Li <b@x.org>".parse().unwrap(), "c@x.org".parse().unwrap()]).unwrap();
        assert!(ics.contains("METHOD:REQUEST\r\n") && ics.lines().all(|l| l.len() <= 75), "{ics}");
        assert_eq!(ics.replace("\r\n ", "").matches("ATTENDEE").count(), 2);
        assert!(!ics.contains("hidden"));
        for bad in [Invite { until: "20261230T180000Z".into(), ..i.clone() }, Invite { from: "x".into(), ..i.clone() }] {
            assert!(build(&Draft { invite: Some(bad), ..d.clone() }, "").is_err());
        }
        assert!(build(&Draft { to: String::new(), cc: String::new(), ..d }, "").is_err());
        assert!(calendar(&Invite { from: "20261230".into(), until: "20261231".into(), ..i }, "me@x.org", &["c@x.org".parse().unwrap()]).unwrap().contains("DTSTART;VALUE=DATE:20261230"));
    }

    #[test]
    fn a_reply_is_complete() {
        let d = Draft { acct: "me@x.org".into(), to: "湖泊 <a@x.org>; b@x.org".into(), bcc: "hidden@x.org".into(), subject: "Re: 数据".into(), body: "Hi,\n\n好的".into(), reply_id: "1@x".into(), files: vec![Part { name: "图 1.pdf".into(), kind: "application/pdf".into(), data: "aGVsbG8=".into() }], ..Default::default() };
        let m = build(&d, "Sam").unwrap();
        assert_eq!(m.envelope().to().len(), 3);
        let raw = m.formatted();
        let p = MessageParser::default().parse(&raw).unwrap();
        assert_eq!((p.subject(), p.body_text(0).unwrap().trim_end()), (Some("Re: 数据"), "Hi,\r\n\r\n好的"));
        assert_eq!(p.in_reply_to().and_then(|l| l.first()), Some("1@x"));
        assert_eq!(p.attachments().next().and_then(|a| a.attachment_name()), Some("图 1.pdf"));
        assert!(!String::from_utf8_lossy(&raw).contains("hidden@"), "blind copies stay hidden");
    }

    /// A server on this computer that takes one message, or refuses the address.
    fn server(refuse: bool) -> (SmtpTransport, std::thread::JoinHandle<String>) {
        use std::io::{BufRead, BufReader, Write};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let h = std::thread::spawn(move || {
            let (mut c, _) = l.accept().unwrap();
            let (mut log, mut data) = (String::new(), false);
            c.write_all(b"220 hi\r\n").unwrap();
            for line in BufReader::new(c.try_clone().unwrap()).lines().map_while(Result::ok) {
                log += &(line.clone() + "\n");
                let answer = match line.as_str() {
                    "." => { data = false; "250 ok" }
                    _ if data => continue,
                    "DATA" => { data = true; "354 go" }
                    "QUIT" => break,
                    x if refuse && x.starts_with("RCPT") => "550 no such person",
                    _ => "250 ok",
                };
                c.write_all(format!("{answer}\r\n").as_bytes()).unwrap();
            }
            log
        });
        (SmtpTransport::builder_dangerous("127.0.0.1").port(port).build(), h)
    }

    #[test]
    fn sends_and_reports_a_refusal() {
        let d = Draft { acct: "me@x.org".into(), to: "a@x.org".into(), bcc: "hidden@x.org".into(), body: "Hello".into(), ..Default::default() };
        let m = build(&d, "").unwrap();
        let (t, h) = server(false);
        deliver(&t, &m).unwrap();
        drop(t);
        let log = h.join().unwrap();
        assert!(log.contains("RCPT TO:<hidden@x.org>") && log.contains("Hello") && !log.contains("Bcc"), "{log}");
        let (t, _h) = server(true);
        assert!(deliver(&t, &m).unwrap_err().contains("not sent"));
    }

    /// Needs the internet: `cargo test -- --ignored`. Only says hello, without signing in.
    #[test]
    #[ignore]
    fn reaches_the_real_servers() {
        assert!(SmtpTransport::relay("smtp.gmail.com").unwrap().port(465).build().test_connection().unwrap());
        assert!(SmtpTransport::starttls_relay("smtp.mail.me.com").unwrap().port(587).build().test_connection().unwrap());
    }

    #[test]
    fn takes_addresses_as_other_programs_write_them() {
        let go = |s: &str| people("To", s).map(|l| l.map(|l| l.iter().map(|m| (m.name.clone().unwrap_or_default(), m.email.to_string())).collect::<Vec<_>>()).unwrap_or_default());
        let two = |a: &str, b: &str| Ok(vec![(a.to_string(), "a@x.org".to_string()), (b.to_string(), "b@y.org".to_string())]);
        for s in ["He, Yuan <a@x.org>; Li, Bo <b@y.org>", "He, Yuan <a@x.org>; Li, Bo <b@y.org>;", "\"He, Yuan\" <a@x.org>, \"Li, Bo\" <b@y.org>", "He, Yuan <a@x.org> Li, Bo <b@y.org>"] {
            assert_eq!(go(s), two("He, Yuan", "Li, Bo"), "{s}");
        }
        for s in ["a@x.org b@y.org", "a@x.org、b@y.org", "a@x.org，b@y.org；", "a@x.org, b@y.org, ", "<a@x.org>; b@y.org", "a@x.org\nb@y.org"] {
            assert_eq!(go(s), two("", ""), "{s}");
        }
        assert_eq!(go("Ann Lee <a@x.org>, b@y.org"), two("Ann Lee", ""));
        for s in ["ann", "ann, b@y.org", "ann; Bo Li <b@y.org>", "Bo Li <b@y.org>, ann", "ann@, b@y.org", "He, Yuan", "a1, Bo <b@y.org>", "Ann a@x.org", "\"He, Yuan <a@x.org>"] {
            assert!(go(s).is_err(), "{s}");
        }
        assert_eq!(go(" , ;"), Ok(vec![]));
        // Nobody is left out without a word.
        for s in ["b@y.org Ann Lee <a@x.org>", "李雷，韩梅梅 <a@x.org>", "b@y.org <a@x.org>", "b@y.org c@z.org <a@x.org>"] {
            assert!(go(s).is_err(), "{s}");
        }
        for (s, n) in [("mailto:a@x.org", ""), ("a@x.org.", ""), ("a@x.org <a@x.org>", "a@x.org"), ("\"old@y.org\" <a@x.org>", "old@y.org"), ("Smith, John, PhD <a@x.org>", "Smith, John, PhD"), ("He， Yuan <a@x.org>", "!")] {
            if n == "!" { assert!(go(s).is_err(), "{s}"); continue; }
            assert_eq!(go(s), Ok(vec![(n.to_string(), "a@x.org".to_string())]), "{s}");
        }
    }

    #[test]
    fn bad_addresses_are_named() {
        let d = |to: &str| Draft { acct: "me@x.org".into(), to: to.into(), ..Default::default() };
        assert!(build(&d("ann"), "").unwrap_err().contains("To field"));
        assert!(build(&d(" "), "").unwrap_err().contains("at least one"));
        assert!(build(&Draft { subject: "a\r\nBcc: x@y.z".into(), ..d("a@x.org") }, "").unwrap().envelope().to().len() == 1);
    }
}
