//! Turns raw mail into safe text and HTML.
use crate::filter::{Attached, Msg};
use mail_parser::{AddressList, HeaderName, MessageParser};
use serde::Serialize;
use std::borrow::Cow;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Serialize)]
pub struct File {
    pub name: String,
    pub size: usize,
    /// What a calendar invitation asks for.
    pub invites: Vec<crate::events::Event>,
    /// A small picture that stands in the text, such as the logo of a signature.
    pub inside: bool,
    /// Such a picture that is large enough to show something, as a small plot does.
    #[serde(default)]
    pub shows: bool,
}

#[derive(Debug, Serialize)]
pub struct Full {
    pub id: String,
    pub to: String,
    pub cc: String,
    /// Everybody on the message as address and name, the sender first.
    pub people: Vec<(String, String)>,
    /// Where an answer should go.
    pub answer: String,
    /// Plain text, to quote in an answer.
    pub text: String,
    pub html: String,
    pub files: Vec<File>,
}

fn addresses(l: Option<AddressList>) -> Vec<String> {
    l.map(|l| l.mailboxes().filter_map(|m| m.address()).map(str::to_lowercase).collect()).unwrap_or_default()
}

pub fn headers(raw: &[u8], me: &str) -> Msg {
    let Some(m) = MessageParser::default().parse(raw) else { return Msg::default() };
    let (name, addr) = m.from().and_then(|f| f.first()).map(|f| (f.name().unwrap_or("").trim().to_string(), f.address().unwrap_or("").to_string())).unwrap_or_default();
    let raw_header = |n: &'static str| m.headers().get(HeaderName::from(n)).map(|h| String::from_utf8_lossy(h.raw_value()).trim().to_lowercase());
    let me = me.to_lowercase();
    Msg {
        id: m.message_id().unwrap_or("").into(),
        name: if name.is_empty() { addr.clone() } else { name },
        addr,
        subject: m.subject().map(tidy).filter(|s| !s.is_empty()).unwrap_or_else(|| "(no subject)".into()),
        date: m.date().map_or(0, |d| d.to_timestamp()),
        direct: addresses(m.to()).contains(&me),
        unsubscribe: raw_header("List-Unsubscribe").is_some(),
        bulk: raw_header("List-Id").is_some() || raw_header("Precedence").is_some_and(|p| ["bulk", "list", "junk"].contains(&p.as_str())),
        reply: m.in_reply_to().is_some(),
        with: addresses(m.to()).into_iter().chain(addresses(m.cc())).filter(|a| *a != me).take(100).collect(),
        ..Default::default()
    }
}

/// Whether one of the person's own addresses is under To, or else under Cc.
pub fn addressed(raw: &[u8], own: &[&str]) -> (bool, bool) {
    let Some(m) = MessageParser::default().parse(raw) else { return (false, false) };
    let any = |l: Vec<String>| l.iter().any(|a| own.iter().any(|o| !o.is_empty() && a.eq_ignore_ascii_case(o)));
    let direct = any(addresses(m.to()));
    (direct, !direct && any(addresses(m.cc())))
}

/// Who a sent message went to, and which message it answered.
pub fn sent(raw: &[u8]) -> (Vec<String>, Option<String>) {
    let Some(m) = MessageParser::default().parse(raw) else { return Default::default() };
    let mut to = addresses(m.to());
    to.extend(addresses(m.cc()));
    (to, m.in_reply_to().and_then(|l| l.first()).map(Into::into))
}

/// The people a sent message went to, with their names.
pub fn recipients(raw: &[u8]) -> Vec<(String, String)> {
    let Some(m) = MessageParser::default().parse(raw) else { return vec![] };
    people([m.to(), m.cc()])
}

fn people<const N: usize>(lists: [Option<AddressList>; N]) -> Vec<(String, String)> {
    let mut seen = std::collections::HashSet::new();
    lists.into_iter().flatten().flat_map(|l| l.mailboxes()).filter_map(|p| {
        let addr = p.address()?.to_lowercase();
        let name = p.name().map(tidy).filter(|n| !n.contains('@')).unwrap_or_default();
        seen.insert(addr.clone()).then(|| (addr, name.trim_matches(['"', '\'']).to_string()))
    }).collect()
}

/// One line without the invisible padding that newsletters use.
pub fn tidy(s: &str) -> String {
    let seen: String = s.chars().filter(|c| !matches!(*c, '\u{34f}' | '\u{ad}' | '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')).collect();
    seen.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Some senders leave HTML codes such as `&zwnj;` in their plain text.
fn decode(s: &str) -> String {
    const NAMED: &[(&str, &str)] = &[
        ("nbsp", " "), ("ensp", " "), ("emsp", " "), ("thinsp", " "), ("zwnj", ""), ("zwj", ""), ("shy", ""), ("lrm", ""), ("rlm", ""), ("amp", "&"), ("lt", "<"), ("gt", ">"), ("quot", "\""), ("apos", "'"),
        ("rsquo", "’"), ("lsquo", "‘"), ("rdquo", "”"), ("ldquo", "“"), ("ndash", "–"), ("mdash", "—"), ("hellip", "…"), ("bull", "•"), ("middot", "·"), ("copy", "©"), ("reg", "®"), ("trade", "™"),
    ];
    let (mut out, mut rest) = (String::new(), s);
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i + 1..];
        let code = rest.char_indices().take(10).find(|(_, c)| *c == ';').map(|(n, _)| &rest[..n]);
        let number = |c: &str| match c.strip_prefix('#')? {
            h if h.starts_with(['x', 'X']) => u32::from_str_radix(&h[1..], 16).ok(),
            d => d.parse().ok(),
        };
        let text = code.and_then(|c| NAMED.iter().find(|n| n.0 == c).map(|n| n.1.to_string()).or_else(|| number(c).and_then(char::from_u32).map(String::from)));
        match (code, text) {
            (Some(c), Some(t)) => {
                out.push_str(&t);
                rest = &rest[c.len() + 1..];
            }
            _ => out.push('&'),
        }
    }
    out + rest
}

/// The whole text on one line, without addresses of links.
pub fn plain(m: &mail_parser::Message) -> String {
    tidy(&decode(&m.body_text(0).unwrap_or_default())).split(' ').filter(|w| !w.contains("://")).collect::<Vec<_>>().join(" ").replace(['*', '|'], "")
}

/// The text of a message for a model to read.
pub fn text(raw: &[u8]) -> String {
    MessageParser::default().parse(raw).map(|m| plain(&m)).unwrap_or_default()
}

/// The names, addresses and subject of a message in small letters, each address as `<address>`.
pub fn words(raw: &[u8]) -> String {
    let Some(m) = MessageParser::default().parse(raw) else { return String::new() };
    let all: Vec<String> = [m.from(), m.to(), m.cc()].into_iter().flatten().flat_map(|l| l.mailboxes()).map(|p| format!("{} <{}>", p.name().unwrap_or(""), p.address().unwrap_or(""))).collect();
    format!("{} {}", all.join(" "), m.subject().unwrap_or("")).to_lowercase()
}

/// The text around the first place where `word` stands.
pub fn around(raw: &[u8], word: &str) -> Option<String> {
    let text: Vec<char> = plain(&MessageParser::default().parse(raw)?).chars().collect();
    let low = |c: &char| c.to_lowercase().next().unwrap_or(*c);
    let word: Vec<char> = word.chars().map(|c| low(&c)).collect();
    if word.is_empty() {
        return None;
    }
    let at = text.windows(word.len()).position(|w| w.iter().map(low).eq(word.iter().copied()))?;
    let mut from = at.saturating_sub(50);
    while from > 0 && from < at && !text[from - 1].is_whitespace() {
        from += 1;
    }
    Some(format!("{}{}", if from > 0 { "… " } else { "" }, text[from..].iter().take(220).collect::<String>().trim()))
}

/// The start of what the sender wrote, without what the row already shows. `raw` may be cut off.
pub fn excerpt(raw: &[u8]) -> String {
    const LINKS: &[&str] = &["view in browser", "view in your browser", "view this email in your browser", "view online", "view web version", "web version", "voir dans le navigateur"];
    let Some(m) = MessageParser::default().parse(raw) else { return String::new() };
    let text = decode(&m.body_text(0).unwrap_or_default());
    let subject = m.subject().map(tidy).unwrap_or_default();
    let mut lines: Vec<String> = vec![];
    for l in text.lines().filter(|l| !l.trim_start().starts_with('>')) {
        let l = tidy(l).split(' ').filter(|w| !w.contains("://")).collect::<Vec<_>>().join(" ");
        let l = if subject.is_empty() { l.as_str() } else { l.strip_prefix(subject.as_str()).unwrap_or(&l) }.trim();
        if l.chars().any(char::is_alphanumeric) && !LINKS.contains(&l.to_lowercase().as_str()) && !lines.iter().any(|x| x == l) {
            lines.push(l.into());
        }
    }
    // Paragraphs that a sender glued together: "Residents,Please".
    let (mut out, mut last) = (String::new(), [' '; 2]);
    for c in lines.join(" ").chars() {
        if c.is_uppercase() && last[0].is_lowercase() && matches!(last[1], ',' | '.' | ':' | '!' | '?') {
            out.push(' ');
        }
        out.push(c);
        last = [last[1], c];
    }
    out.chars().take(240).collect()
}

/// The attached files, and whether there is a calendar invitation. Works on the first part of a message too.
pub fn attached(raw: &[u8]) -> (Vec<Attached>, bool) {
    let Some(m) = MessageParser::default().parse(raw) else { return Default::default() };
    let sub = |p: &mail_parser::MessagePart, t: &str| p.content_type().is_some_and(|c| c.subtype().is_some_and(|s| s.eq_ignore_ascii_case(t)));
    let invite = m.parts().any(|p| crate::events::invitation(&p));
    let mut files: Vec<Attached> = vec![];
    for (i, p) in m.attachments().enumerate() {
        // Pictures inside the text, signatures and invitations are not files a person looks for.
        let inline = p.content_id().is_some() && !p.content_disposition().is_some_and(|d| d.is_attachment());
        if inline || crate::events::invitation(&p) || ["pkcs7-signature", "pgp-signature"].iter().any(|t| sub(&p, t)) {
            continue;
        }
        let end = p.attachment_name().and_then(|n| n.rsplit_once('.')).map(|(_, e)| e.to_lowercase()).unwrap_or_default();
        let kind = match end.as_str() {
            "ics" | "p7s" | "asc" => continue,
            "pdf" => "PDF",
            "doc" | "docx" | "dotx" | "rtf" | "odt" | "pages" => "Word",
            "xls" | "xlsx" | "csv" | "ods" | "numbers" => "Sheet",
            "ppt" | "pptx" | "key" | "odp" => "Slides",
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "tif" | "tiff" | "heic" | "svg" => "Image",
            "zip" | "rar" | "7z" | "gz" | "tar" => "Zip",
            "tex" | "bib" => "LaTeX",
            "md" | "txt" => "Text",
            // Without a name it is part of the message, or the headers were cut off.
            "" if p.attachment_name().is_none() => continue,
            _ => "File",
        };
        files.push(Attached { name: file_name(p.attachment_name(), i), kind: kind.into() });
    }
    (files, invite)
}

pub fn full(raw: &[u8]) -> Result<Full, String> {
    let m = MessageParser::default().parse(raw).ok_or("This message could not be read.")?;
    let html = m.html_bodies().collect::<Vec<_>>().join("<hr>");
    let inline: HashMap<String, String> = m
        .parts()
        .filter(|p| p.decoded_len() < 4_000_000)
        .filter_map(|p| {
            let t = p.content_type()?;
            let kind = t.subtype().filter(|s| t.ctype().eq_ignore_ascii_case("image") && ["png", "jpeg", "jpg", "gif", "webp"].contains(&s.to_lowercase().as_str()))?;
            Some((p.content_id()?.trim_matches(['<', '>']).to_string(), format!("data:image/{};base64,{}", kind.to_lowercase(), STANDARD.encode(p.decoded()))))
        })
        .collect();
    // Larger pictures in the text stay in the list, as they may be figures that somebody wants to keep.
    let small = |p: &mail_parser::MessagePart| p.decoded_len() < 50_000 && p.content_type().is_some_and(|t| t.ctype().eq_ignore_ascii_case("image")) && p.content_id().is_some_and(|i| html.contains(&format!("cid:{}", i.trim_matches(['<', '>']))));
    let inside: Vec<bool> = m.attachments().map(|p| small(&p)).collect();
    let html = clean(&html, inline);
    let text = decode(&m.body_text(0).unwrap_or_default());
    let mut lines: Vec<&str> = vec![];
    for l in text.lines().map(str::trim_end) {
        if !l.is_empty() || lines.last().is_some_and(|x| !x.is_empty()) {
            lines.push(l);
        }
    }
    Ok(Full {
        id: m.message_id().unwrap_or("").into(),
        cc: addresses(m.cc()).join(", "),
        people: people([m.from(), m.to(), m.cc()]),
        answer: Some(addresses(m.reply_to())).filter(|l| !l.is_empty()).unwrap_or_else(|| addresses(m.from())).join(", "),
        text: lines.join("\n").trim_end().into(),
        to: addresses(m.to()).join(", "),
        html,
        files: m.attachments().enumerate().map(|(i, p)| {
            let mut invites = crate::events::invites(&p);
            if let [e] = &mut invites[..] {
                if e.link.is_empty() && e.start.len() > 10 {
                    e.link = crate::events::around(&m);
                }
            }
            File { name: called(&p, i), size: p.decoded_len(), invites, inside: inside[i], shows: inside[i] && extent(&p.decoded()).is_none_or(|(w, h)| w >= 160 && h >= 100) }
        }).collect(),
    })
}

/// Width and height of a picture, as written at its beginning.
fn extent(b: &[u8]) -> Option<(u32, u32)> {
    let be = |i: usize| b.get(i..i + 2).map(|x| u32::from(x[0]) << 8 | u32::from(x[1]));
    let le = |i: usize| b.get(i..i + 2).map(|x| u32::from(x[1]) << 8 | u32::from(x[0]));
    if b.starts_with(b"\x89PNG") { return Some((be(16)? << 16 | be(18)?, be(20)? << 16 | be(22)?)); }
    if b.starts_with(b"GIF8") { return Some((le(6)?, le(8)?)); }
    if !b.starts_with(&[0xff, 0xd8]) { return None; }
    let mut i = 2;
    while *b.get(i)? == 0xff {
        let k = *b.get(i + 1)?;
        if k == 0xff { i += 1; continue; }
        if (0xc0..=0xcf).contains(&k) && ![0xc4, 0xc8, 0xcc].contains(&k) { return Some((be(i + 7)?, be(i + 5)?)); }
        i += 2 + be(i + 2)? as usize;
    }
    None
}

/// A style without anything that could load a file. Backslashes could spell `url(` in a hidden way.
fn quiet(style: &str) -> String {
    let ok = |d: &&str| !d.contains('\\') && !["url(", "image", "/*", "src("].iter().any(|w| d.to_lowercase().contains(w));
    style.split(';').filter(ok).collect::<Vec<_>>().join(";")
}

/// Safe HTML. Pictures keep their address: the window decides whether to load them.
fn clean(html: &str, inline: HashMap<String, String>) -> String {
    let style: HashSet<&str> = [
        "color", "background", "background-color", "font-size", "font-weight", "font-style", "font-family", "text-align", "text-decoration", "line-height", "vertical-align", "padding", "padding-top",
        "padding-right", "padding-bottom", "padding-left", "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "border", "border-top", "border-bottom", "border-left",
        "border-right", "border-radius", "border-collapse", "width", "max-width", "white-space", "list-style-type", "display",
    ]
    .into();
    ammonia::Builder::default()
        .add_generic_attributes(["style", "align", "valign", "bgcolor", "width"])
        .filter_style_properties(style)
        .url_schemes(["http", "https", "mailto", "cid"].into())
        .attribute_filter(move |tag, name, value| {
            if tag == "img" && name == "src" {
                return match value.strip_prefix("cid:") {
                    Some(id) => inline.get(id).cloned().map(Cow::Owned),
                    None => Some(Cow::Owned(value.replacen("http://", "https://", 1))),
                };
            }
            Some(if name == "style" { Cow::Owned(quiet(value)) } else { Cow::Borrowed(value) })
        })
        .clean(html)
        .to_string()
}

fn file_name(name: Option<&str>, i: usize) -> String {
    let n: String = name.unwrap_or("").chars().map(|c| if c.is_control() || r#"/\:*?"<>|"#.contains(c) { '_' } else { c }).collect();
    let n = n.trim().trim_start_matches('.');
    if n.is_empty() { format!("attachment-{}", i + 1) } else { n.into() }
}

/// Mail programs often send an invitation without a name.
fn called(p: &mail_parser::MessagePart, i: usize) -> String {
    if p.attachment_name().is_none() && crate::events::invitation(p) { "invite.ics".into() } else { file_name(p.attachment_name(), i) }
}

/// One attachment, to send on.
pub fn part(raw: &[u8], index: usize) -> Result<crate::compose::Part, String> {
    let m = MessageParser::default().parse(raw).ok_or("This message could not be read.")?;
    let p = m.attachments().nth(index).ok_or("The attachment is missing.")?;
    let kind = p.content_type().and_then(|t| Some(format!("{}/{}", t.ctype(), t.subtype()?))).unwrap_or_default();
    Ok(crate::compose::Part { name: called(&p, index), kind, data: STANDARD.encode(p.decoded()) })
}

/// Saves one attachment under a name that is not taken yet.
pub fn save(raw: &[u8], index: usize, dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let m = MessageParser::default().parse(raw).ok_or("This message could not be read.")?;
    let part = m.attachments().nth(index).ok_or("The attachment is missing.")?;
    keep(&called(&part, index), &part.decoded(), dir)
}

/// Writes a new file, with a number behind its name if there is one already.
pub fn keep(name: &str, data: &[u8], dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) => (s.to_string(), format!(".{e}")),
        None => (name.to_string(), String::new()),
    };
    for n in 1..1000 {
        let path = dir.join(if n == 1 { name.to_string() } else { format!("{stem} {n}{ext}") });
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                std::io::Write::write_all(&mut f, data).map_err(|e| e.to_string())?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(format!("Could not save the file: {e}")),
        }
    }
    Err("Too many files with this name.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_people_in_header_lines() {
        let w = words("From: =?utf-8?B?546L5bCP5piO?= <Wang@d.cn>\r\nTo: \"Li, Bo\" <bo@x.org>, me@x.org\r\nSubject: =?utf-8?Q?Lake_=E6=B9=96?=\r\n\r\n".as_bytes());
        assert!(w.contains("王小明 <wang@d.cn>") && w.contains("li, bo <bo@x.org>") && w.contains("<me@x.org>") && w.contains("lake 湖"), "{w}");
    }

    #[test]
    fn shows_the_text_around_a_word() {
        let mail = format!("Content-Type: text/plain; charset=utf-8\r\n\r\n{} the Ice cover 湖冰 melts", "word ".repeat(40));
        assert!(around(mail.as_bytes(), "ice").unwrap().starts_with("… word") && around(mail.as_bytes(), "湖冰").unwrap().contains("湖冰 melts"));
        assert_eq!(around(mail.as_bytes(), "snow"), None);
        assert_eq!(around(mail.as_bytes(), ""), None);
    }

    #[test]
    fn names_the_kinds_of_files() {
        let part = |h: &str| format!("--b\r\n{h}\r\n\r\nx\r\n");
        let raw = format!("From: a@x.org\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n{}{}{}{}{}--b--\r\n", part("Content-Type: text/plain"),
            part("Content-Type: application/pdf; name=\"Fig 1.PDF\"\r\nContent-Disposition: attachment; filename=\"Fig 1.PDF\""),
            part("Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"section3.docx\""),
            part("Content-Type: image/png\r\nContent-ID: <logo>\r\nContent-Disposition: inline; filename=\"logo.png\""),
            part("Content-Type: text/calendar; method=REQUEST"));
        let list = |raw: &[u8]| attached(raw).0.iter().map(|f| format!("{} {}", f.kind, f.name)).collect::<Vec<_>>();
        assert_eq!((list(raw.as_bytes()), attached(raw.as_bytes()).1), (vec!["PDF Fig 1.PDF".to_string(), "Word section3.docx".into()], true));
        // The start of a message whose first file is long.
        let cut = raw.find("section3.docx").unwrap() - 60;
        assert_eq!(list(&raw.as_bytes()[..cut]), ["PDF Fig 1.PDF"]);
        assert_eq!(attached(b"From: a@x.org\r\n\r\nHello"), (vec![], false));
    }

    #[test]
    fn a_copy_is_not_addressed_to_the_person() {
        let own = ["me@x.org", "me.alias@x.org"];
        let go = |to: &str, cc: &str| addressed(format!("From: a@x.org\r\nTo: {to}\r\nCc: {cc}\r\nSubject: Hi\r\n\r\n").as_bytes(), &own);
        assert_eq!(go("Bo <bo@x.org>", "Me.Alias@x.org"), (false, true));
        assert_eq!(go("bo@x.org, me.alias@x.org", "c@x.org"), (true, false));
        assert_eq!(go("me@x.org", "me.alias@x.org"), (true, false));
        assert_eq!(go("bo@x.org", "c@x.org"), (false, false));
        assert_eq!(addressed(b"From: a@x.org\r\nCc: c@x.org\r\n\r\n", &["me@x.org", ""]), (false, false));
    }

    const MAIL: &str = "From: =?utf-8?B?5rmW5rOK?= <a@x.org>\r\nTo: Me <ME@x.org>\r\nSubject: Hello\r\nIn-Reply-To: <1@x>\r\nList-Unsubscribe: <https://x.org/u>\r\nPrecedence: Bulk\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<style>p{color:red}</style><p style=\"color:red;position:fixed;background-image:url(https://t.example/a)\" onclick=\"x()\">Hi\u{34f} there <img src=\"https://t.example/p.gif\"><a href=\"javascript:x()\">bad</a> <a href=\"https://ok.example\">ok</a></p><script>x()</script>\r\n--b\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=\"../../a.pdf\"\r\nContent-Transfer-Encoding: base64\r\n\r\naGVsbG8=\r\n--b--\r\n";

    #[test]
    fn reads_headers() {
        let m = headers(MAIL.as_bytes(), "me@x.org");
        assert_eq!((m.name.as_str(), m.subject.as_str()), ("湖泊", "Hello"));
        assert!(m.direct && m.unsubscribe && m.bulk && m.reply);
        let head = MAIL.split("\r\n\r\n").next().unwrap().to_string() + "\r\n\r\n";
        assert!(headers(head.as_bytes(), "me@x.org").unsubscribe);
    }

    #[test]
    fn html_cannot_run_and_styles_load_nothing() {
        let f = full(MAIL.as_bytes()).unwrap();
        for bad in ["script", "onclick", "javascript", "t.example/a", "position", "url("] {
            assert!(!f.html.contains(bad), "{bad}: {}", f.html);
        }
        assert!(f.html.contains("https://ok.example") && f.html.contains("Hi"));
        assert!(f.html.contains("color:red") && f.html.contains("https://t.example/p.gif"), "{}", f.html);
        assert_eq!(quiet(r"color:red;background:u\72l(https://a);background:#fff;background:image-set('https://a' 1x)"), "color:red;background:#fff");
    }

    #[test]
    fn a_picture_tells_its_size() {
        assert_eq!(extent(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x01\x90\0\0\0\xc8"), Some((400, 200)));
        assert_eq!(extent(b"GIF89a\x2c\x01\x64\0"), Some((300, 100)));
        assert_eq!(extent(&[0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, 0, 200, 1, 0x90]), Some((400, 200)));
        assert_eq!(extent(&[0xff, 0xd8, 0xff]), None);
    }

    #[test]
    fn pictures_inside_the_message_are_shown() {
        let mail = "From: a@x.org\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=b\r\n\r\n--b\r\nContent-Type: text/html\r\n\r\n<img src=\"cid:l@x\"><img src=\"cid:gone\"><img src=\"http://p.example/a.png\">\r\n--b\r\nContent-Type: image/png\r\nContent-ID: <l@x>\r\nContent-Transfer-Encoding: base64\r\n\r\naGVsbG8=\r\n--b--\r\n";
        let h = full(mail.as_bytes()).unwrap().html;
        assert!(h.contains("data:image/png;base64,aGVsbG8=") && h.contains("https://p.example/a.png") && !h.contains("cid:"), "{h}");
        // The small one is part of the text. One that the text does not show is a file.
        assert!(full(mail.as_bytes()).unwrap().files.iter().all(|f| f.inside));
        assert!(full(mail.replace("cid:l@x", "cid:m@x").as_bytes()).unwrap().files.iter().all(|f| !f.inside));
    }

    #[test]
    fn excerpts_survive_a_cut() {
        let cut = &MAIL.as_bytes()[..MAIL.find("bad</a>").unwrap()];
        assert!(excerpt(cut).starts_with("Hi there"), "{}", excerpt(cut));
    }

    #[test]
    fn excerpts_show_the_message_and_not_the_padding() {
        let mail = |b: &str| excerpt(format!("From: a@x.org\r\nSubject: Holiday hours\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n{b}").as_bytes());
        assert_eq!(mail("  &zwnj; &zwnj;&nbsp;&#847;&#x200C;\nhttps://x.example/u?q=1\nView in browser\n\n Dear Sam,\n We\u{2019}re writing"), "Dear Sam, We’re writing");
        assert_eq!(mail("Holiday hours\nHoliday hours Good day Residents,Please note\nSave time\nSave time"), "Good day Residents, Please note Save time");
        assert_eq!(mail("Q&A at R&D; AT&T &unknown; &amp; 1.5 U.S. x.Y"), "Q&A at R&D; AT&T &unknown; & 1.5 U.S. x. Y");
        assert_eq!(mail("湖泊&nbsp;升温&"), "湖泊 升温&");
    }

    #[test]
    fn attachments_stay_in_the_folder() {
        let dir = std::env::temp_dir().join(format!("rm-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (save(MAIL.as_bytes(), 0, &dir).unwrap(), save(MAIL.as_bytes(), 0, &dir).unwrap());
        assert_eq!(std::fs::read(&a).unwrap(), b"hello");
        assert!(a.parent() == Some(&dir) && a != b);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
