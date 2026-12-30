//! Finds the servers of a mailbox from its address.
use serde::Serialize;
use std::net::{TcpStream, ToSocketAddrs};
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Default, Clone, PartialEq, Serialize)]
pub struct Found {
    pub imap: String,
    pub smtp: String,
    /// "gmail", "microsoft", "china" or "": decides which advice about passwords is shown.
    pub kind: &'static str,
    /// False: the names are only a guess.
    pub sure: bool,
}

/// Who runs the mailbox, by the servers that receive its mail.
fn host(mx: &str) -> Option<Found> {
    let mx = mx.to_lowercase();
    let f = |imap: &str, smtp: &str, kind| Some(Found { imap: imap.into(), smtp: smtp.into(), kind, sure: true });
    let ends = |l: &[&str]| l.iter().any(|x| mx.lines().any(|m| m == *x || m.ends_with(&format!(".{x}"))));
    if ends(&["google.com", "googlemail.com"]) {
        f("imap.gmail.com", "smtp.gmail.com", "gmail")
    } else if ends(&["outlook.com", "outlook.cn", "office365.us"]) {
        f("outlook.office365.com", "smtp.office365.com:587", "microsoft")
    } else if ends(&["qq.com"]) {
        f("imap.exmail.qq.com", "smtp.exmail.qq.com", "china")
    } else if ends(&["netease.com", "qiye163.com"]) {
        f("imap.qiye.163.com", "smtp.qiye.163.com", "china")
    } else if ends(&["mxhichina.com", "aliyun.com", "qiye.aliyun.com"]) {
        f("imap.qiye.aliyun.com", "smtp.qiye.aliyun.com", "china")
    } else {
        None
    }
}

/// The names of the receiving servers, from the system's own lookup tool (macOS and Windows have the same one).
fn mx(domain: &str) -> String {
    let mut c = Command::new("nslookup");
    c.args(["-type=mx", "-timeout=4", domain]);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    let out = c.output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    names(&out)
}

fn names(out: &str) -> String {
    out.lines().filter(|l| l.contains("mail exchanger")).filter_map(|l| l.rsplit(['=', ' ']).next()).map(|n| n.trim().trim_end_matches('.').to_lowercase()).collect::<Vec<_>>().join("\n")
}

/// Whether a server answers there with a valid certificate.
fn answers(host: &str, port: u16) -> bool {
    let limit = Duration::from_secs(5);
    let Some(tcp) = (host, port).to_socket_addrs().ok().and_then(|mut l| l.next()).and_then(|a| TcpStream::connect_timeout(&a, limit).ok()) else { return false };
    tcp.set_read_timeout(Some(limit)).ok();
    tcp.set_write_timeout(Some(limit)).ok();
    // Port 587 starts without encryption, so only its presence can be checked here.
    port == 587 || native_tls::TlsConnector::new().is_ok_and(|c| c.connect(host, tcp).is_ok())
}

/// The first server in the list that answers. They are tried at the same time.
fn first(list: Vec<(String, u16)>) -> Option<String> {
    let tries: Vec<_> = list.into_iter().map(|(h, p)| std::thread::spawn(move || answers(&h, p).then(|| if p == 465 || p == 993 { h } else { format!("{h}:{p}") }))).collect();
    let got: Vec<Option<String>> = tries.into_iter().map(|t| t.join().ok().flatten()).collect();
    got.into_iter().flatten().next()
}

pub fn find(addr: &str) -> Found {
    let domain = addr.rsplit('@').next().unwrap_or("").trim().to_lowercase();
    // The name is handed to a program, so only a plain domain name is accepted.
    if !domain.contains('.') || domain.starts_with(['-', '.']) || !domain.chars().all(|c| c.is_ascii_alphanumeric() || "-.".contains(c)) {
        return Found::default();
    }
    let known = |imap: &str, smtp: &str, kind| Found { imap: imap.into(), smtp: smtp.into(), kind, sure: true };
    match domain.as_str() {
        "gmail.com" | "googlemail.com" => return known("imap.gmail.com", "smtp.gmail.com", "gmail"),
        "qq.com" | "foxmail.com" => return known("imap.qq.com", "smtp.qq.com", "china"),
        "163.com" | "126.com" | "yeah.net" => return known(&format!("imap.{domain}"), &format!("smtp.{domain}"), "china"),
        "icloud.com" | "me.com" | "mac.com" => return known("imap.mail.me.com", "smtp.mail.me.com:587", ""),
        "outlook.com" | "hotmail.com" | "live.com" | "msn.com" => return known("outlook.office365.com", "smtp.office365.com:587", "microsoft"),
        d if d.starts_with("yahoo.") => return known("imap.mail.yahoo.com", "smtp.mail.yahoo.com", ""),
        _ => {}
    }
    if let Some(f) = host(&mx(&domain)) {
        return f;
    }
    // A student or department address often uses the server of the whole university.
    let mut bases = vec![domain.clone()];
    let parts: Vec<&str> = domain.split('.').collect();
    let shared = parts.len() > 2 && ["edu", "ac", "com", "org", "net", "gov", "co"].contains(&parts[parts.len() - 2]);
    if parts.len() > if shared { 3 } else { 2 } {
        bases.push(parts[1..].join("."));
    }
    let list = |name: &str, ports: &[u16]| ports.iter().flat_map(|p| bases.iter().flat_map(move |b| [name, "mail", "mails"].map(|n| (format!("{n}.{b}"), *p)))).collect::<Vec<_>>();
    let (inn, out) = (list("imap", &[993]), list("smtp", &[465, 994, 587]));
    let out = std::thread::spawn(move || first(out));
    let (imap, smtp) = (first(inn), out.join().ok().flatten());
    Found { sure: imap.is_some() && smtp.is_some(), imap: imap.unwrap_or_else(|| format!("imap.{domain}")), smtp: smtp.unwrap_or_else(|| format!("smtp.{domain}")), kind: if domain.ends_with(".cn") { "china" } else { "" } }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_who_runs_a_mailbox() {
        let out = "Server:\t1.1.1.1\n\nnju.edu.cn\tmail exchanger = 10 mxbiz2.qq.com.\nnju.edu.cn\tMX preference = 5, mail exchanger = mxbiz1.qq.com\n";
        assert_eq!(names(out), "mxbiz2.qq.com\nmxbiz1.qq.com");
        assert_eq!(host(&names(out)).unwrap().imap, "imap.exmail.qq.com");
        assert_eq!(host("hzmx01.mxmail.netease.com").unwrap().smtp, "smtp.qiye.163.com");
        assert_eq!(host("x.mail.protection.outlook.com").unwrap().kind, "microsoft");
        assert!(host("mx-pku-edu-cn.icoremail.net").is_none() && host("notqq.com").is_none());
        assert_eq!(find("a@-type=any.x"), Found::default());
    }

    /// Needs the internet: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn finds_real_universities() {
        for d in ["tsinghua.edu.cn", "mails.tsinghua.edu.cn", "pku.edu.cn", "stu.pku.edu.cn", "zju.edu.cn", "nju.edu.cn", "smail.nju.edu.cn", "fudan.edu.cn", "m.fudan.edu.cn", "sjtu.edu.cn", "xmu.edu.cn", "hhu.edu.cn", "whu.edu.cn", "sysu.edu.cn", "lzu.edu.cn", "ustc.edu.cn", "yorku.ca"] {
            println!("{d}: {:?}", find(&format!("a@{d}")));
        }
    }
}
