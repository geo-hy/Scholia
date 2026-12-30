//! Finds payment dates in bills, receipts and subscription notices, and works out the next ones.
use crate::events::{date, Event, DATE};
use crate::message::plain;
use chrono::{Datelike, Months, NaiveDate};
use mail_parser::MessageParser;
use regex::Regex;
use std::collections::HashMap;
use std::sync::LazyLock;

/// Words in the subject of mail that may name a payment. Used to search the mailbox as well.
pub const SUBJECTS: &[&str] = &["bill", "receipt", "invoice", "subscription", "renew", "payment", "membership", "statement"];
const MORE: &[&str] = &["账单", "收据", "订阅", "续订", "续费", "扣款", "扣费", "会员", "缴费", "発票", "发票"];

pub fn likely(subject: &str) -> bool {
    let s = subject.to_lowercase();
    SUBJECTS.iter().chain(MORE).any(|w| s.contains(w))
}

const MONEY: &str = r"(?:(?:CA|US|C|A|HK)?[$€£¥￥]\s?\d[\d,]*(?:\.\d{2})?|(?:CAD|USD|EUR|GBP|CNY|RMB)\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{1,2})?\s?元)";
static CASH: LazyLock<Regex> = LazyLock::new(|| Regex::new(MONEY).unwrap());
static TOTAL: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:total|amount due|balance due|payment of|合计|总额|金额)[^$€£¥￥\d]{{0,20}}({MONEY})")).unwrap());
static DAY: LazyLock<String> = LazyLock::new(|| format!(r"((?i:{DATE})|20\d\d-\d\d-\d\d|(?:20\d\d\s?年\s?)?\d{{1,2}}\s?月\s?\d{{1,2}}\s?日)"));
static ENDS: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:expires?|ends?|(?:cancelled|canceled))\s+(?i:on\s+)?{0}|将?于\s*{0}\s*(?:结束|到期|取消)", *DAY)).unwrap());
static RENEWS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"(?i:renews?|renewed|renewal|re-?bill(?:ed)?)(?i:\s+automatically)?\s+(?i:on\s+)?{0}|(?i:renewal price)\s.{{0,30}}?(?i:starting)\s+{0}|(?i:next\s+(?:billing|payment|charge|renewal|invoice))(?i:\s+date)?(?i:\s+is|\s+will be)?(?i:\s+on)?:?\s*{0}|(?:下次|下一次)(?:扣款|扣费|续订|续费|付款)(?:日期|时间)?(?:为|是)?[:：]?\s*{0}|将?[于在]\s*{0}\s*(?:自动)?(?:续订|续费|扣款|扣费)", *DAY)).unwrap()
});
static DUE: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:payment date|due date|payment due|due on|due by|due)(?i:\s+is)?:?\s*{0}|(?i:withdraw|charge|debit)[^.]{{0,90}}?\b(?i:on|on or after)\s+{0}|(?:还款日|到期还款日|缴费截止)(?:期)?(?:为|是)?[:：]?\s*{0}", *DAY)).unwrap());
static ITEM: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?:@\S+|Expiring|{MONEY})\s+(.{{3,90}}?)\s+\((?i:annual|yearly|monthly|weekly|\d+ (?:months?|years?))\)\s+(?:Renews|Expires)")).unwrap());
static APP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\bApp\s+(.{2,60}?)\s+Subscription\s+.{2,60}?\s+Content Provider").unwrap());
static HEAD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"Subscription Confirmed\s+(.{2,60}?)\s+Dear").unwrap());
static QUOTED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"“([^”]{2,40})”").unwrap());

fn around(text: &str, from: usize, to: usize) -> &str {
    let start = text[..from].char_indices().rev().nth(from.min(119)).map_or(0, |c| c.0);
    let end = text[to..].char_indices().nth(60).map_or(text.len(), |c| to + c.0);
    &text[start..end]
}

fn every(text: &str) -> &'static str {
    let t = text.to_lowercase();
    let has = |w: &[&str]| w.iter().any(|w| t.contains(w));
    if has(&["annual", "year", "每年", "年度", "包年"]) {
        "year"
    } else if has(&["month", "每月", "月度", "包月"]) {
        "month"
    } else {
        ""
    }
}

/// What a message says about a payment. `name` is the sender's name.
pub fn find(raw: &[u8], name: &str, addr: &str, sent: i64) -> Option<Event> {
    let m = MessageParser::default().parse(raw)?;
    let text = plain(&m);
    let subject = m.subject().unwrap_or("");
    let day = chrono::DateTime::from_timestamp(sent, 0)?.date_naive();
    let hit = |r: &Regex| {
        r.captures_iter(&text).find_map(|c| {
            let whole = c.get(0)?;
            let d = c.iter().skip(1).flatten().next()?;
            let d = date(d.as_str(), day)?;
            // An offer that ended long ago, or a year typed for something else.
            ((-45..=800).contains(&(d - day).num_days())).then(|| (d, whole.start(), whole.end()))
        })
    };
    let total = || TOTAL.captures(&text).map(|c| c[1].to_string());
    let what = ITEM.captures(&text).or_else(|| APP.captures(&text)).or_else(|| HEAD.captures(&text)).or_else(|| QUOTED.captures(subject)).map(|c| c[1].to_string()).unwrap_or_else(|| {
        // An address in place of a name: the part before ".com" says more.
        let host = name.rsplit_once('@').map(|(_, h)| h.split('.').rev().nth(1).unwrap_or(h));
        host.map_or(name.to_string(), |h| h[..1].to_uppercase() + &h[1..])
    });
    let (kind, (d, a, b)) = if let Some(h) = hit(&RENEWS) {
        ("renews", h)
    } else if let Some(h) = hit(&DUE) {
        ("bill", h)
    } else if let Some(h) = hit(&ENDS).filter(|_| subject.to_lowercase().contains("subscri") || subject.contains("订阅") || subject.contains("会员") || subject.to_lowercase().contains("membership")) {
        ("ends", h)
    } else {
        // A receipt without a date. Two alike a month apart show a subscription.
        let low = text.to_lowercase().replace("subscriptions and purchases", "");
        let regular = ["subscription", "monthly", "membership", "订阅", "会员", "包月"].iter().any(|w| low.contains(w)) && !low.contains("in-app purchase");
        let amount = total().filter(|_| regular && !low.contains("refund"))?;
        return Some(Event { id: format!("paid {addr} {amount} {day}"), kind: "paid".into(), title: what, start: day.to_string(), amount, ..Default::default() });
    };
    let near = || {
        let after = &text[b..around(&text, a, b).len() + (around(&text, a, b).as_ptr() as usize - text.as_ptr() as usize)];
        CASH.find(&text[a..b]).or_else(|| CASH.find(after)).or_else(|| CASH.find_iter(&text[..a]).last()).map(|m| m.as_str().to_string())
    };
    let amount = if kind == "bill" { total().or_else(near) } else { near() }.unwrap_or_default();
    // The same sender and day: a later notice replaces an earlier one, such as "expires" after "renews".
    Some(Event { id: format!("bill {addr} {d}"), kind: kind.into(), title: what, start: d.to_string(), amount: if kind == "ends" { String::new() } else { amount }, every: every(around(&text, a, b)).into(), ..Default::default() })
}

fn later(d: NaiveDate, every: &str, n: u32) -> Option<NaiveDate> {
    d.checked_add_months(Months::new(if every == "year" { 12 * n } else { n }))
}

/// Two notices about one subscription. Its name can be longer in one of them: "Photo Studio" and "Photo Studio Premium".
fn alike(a: &Event, b: &Event) -> bool {
    a.acct == b.acct && a.addr == b.addr && (a.title.starts_with(&b.title) || b.title.starts_with(&a.title))
}

/// Payments to come that no message has named yet, for the year after `today`.
pub fn expect(all: &[&Event], today: NaiveDate) -> Vec<Event> {
    let day = |e: &Event| e.start.get(..10).and_then(|s| s.parse::<NaiveDate>().ok());
    let mut series: HashMap<(String, String), Vec<&Event>> = HashMap::new();
    for &e in all.iter().filter(|e| !e.kind.is_empty() && e.kind != "due") {
        // Bills of one company vary in amount. Receipts belong together only with the same amount.
        let part = if e.kind == "paid" { format!("paid {}", e.amount) } else if e.kind == "bill" { "bill".into() } else { e.title.clone() };
        series.entry((format!("{} {}", e.acct, e.addr), part)).or_default().push(e);
    }
    let mut out = vec![];
    for mut s in series.into_values() {
        s.sort_by(|a, b| a.start.cmp(&b.start));
        let Some((last, d)) = s.last().and_then(|e| Some((*e, day(e)?))) else { continue };
        let gap = s.len().checked_sub(2).and_then(|i| day(s[i])).map(|p| (d - p).num_days());
        let every = match (last.kind.as_str(), last.every.as_str(), gap) {
            ("ends", ..) => continue,
            ("renews", e, _) if !e.is_empty() => e,
            (_, _, Some(26..=36)) => "month",
            (_, _, Some(360..=370)) => "year",
            _ => continue,
        };
        if all.iter().any(|e| e.kind == "ends" && alike(e, last) && e.start >= last.start) {
            continue;
        }
        // Nothing for so long means that it stopped.
        if (today - d).num_days() > if every == "year" { 400 } else { 45 } {
            continue;
        }
        for n in 1..=13 {
            let Some(x) = later(d, every, n).filter(|x| (*x - today).num_days() <= 366) else { break };
            // A message about that payment is better than the guess, and may name it a little differently.
            if x < today || all.iter().any(|e| alike(e, last) && e.kind != "paid" && day(e).is_some_and(|d| (d - x).num_days().abs() < 4)) {
                continue;
            }
            out.push(Event { id: format!("next {} {}", last.addr, last.title), start: x.to_string(), about: true, kind: if last.kind == "paid" { "renews".into() } else { last.kind.clone() }, every: every.into(), ..last.clone() });
        }
    }
    out.sort_by(|a, b| a.start.cmp(&b.start));
    debug_assert!(out.iter().all(|e| e.start.len() == 10 && e.start[..4].parse::<i32>().is_ok_and(|y| y >= today.year())));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SENT: i64 = 1_797_310_029; // 15 December 2026
    fn read(subject: &str, body: &str, sent: i64) -> Option<Event> {
        find(format!("From: a@x.org\r\nSubject: {subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n{body}").as_bytes(), "Sender", "a@x.org", sent).map(|e| Event { addr: "a@x.org".into(), ..e })
    }
    fn short(e: &Option<Event>) -> (&str, &str, &str, &str, &str) {
        e.as_ref().map_or(("", "", "", "", ""), |e| (&e.kind, &e.title, &e.start, &e.amount, &e.every))
    }

    #[test]
    fn joins_notices_about_one_subscription() {
        let e = |title: &str, kind: &str, start: &str, every: &str| Event { title: title.into(), kind: kind.into(), start: start.into(), every: every.into(), addr: "a@x.org".into(), ..Default::default() };
        let today = "2026-12-15".parse().unwrap();
        let (a, b) = (e("Photo Studio", "renews", "2026-11-01", "year"), e("Photo Studio Premium 100GB", "renews", "2027-11-01", "year"));
        assert!(expect(&[&a, &b], today).is_empty());
        let (a, b) = (e("Films", "renews", "2026-12-01", "month"), e("Films Lite", "ends", "2026-12-01", ""));
        assert!(expect(&[&a, &b], today).is_empty());
        assert_eq!(expect(&[&a], today).len(), 12);
        let music = read("Your Subscription is Confirmed", "Subscription Confirmed Tune Box Dear Sam, You've accepted the following offer: Subscription Individual Renewal Price $8.50/month, starting Jan 4, 2027", SENT);
        assert_eq!(short(&music), ("renews", "Tune Box", "2027-01-04", "$8.50", "month"));
    }

    #[test]
    fn reads_payment_dates() {
        let bill = "We’ll withdraw the amount of your total bill from your account on or after December 25, 2026. Your bill total: $64.50 (including $7.42 HST) Past due balance: $0.00 Payment date: December 25, 2026";
        assert_eq!(short(&read("Sam, your bill is ready", bill, SENT)), ("bill", "Sender", "2026-12-25", "$64.50", ""));
        let year = "Apple Account: me@x.org Photo Studio for iPad Premium Yearly 100GB (Annual) Renews November 1, 2027 $48.99 Billing and Payment Subtotal $48.99";
        assert_eq!(short(&read("Your receipt from Apple", year, 1_793_572_413)), ("renews", "Photo Studio for iPad Premium Yearly 100GB", "2027-11-01", "$48.99", "year"));
        let trial = "App Lingo: Language & Chess Subscription Super Lingo Content Provider Lingo, Inc Date Accepted Nov 23, 2026 Trial Free for 1 month, starting Nov 23, 2026 Renewal Price $95.99/year, starting Dec 23, 2026 Your subscription automatically renews until cancelled.";
        assert_eq!(short(&read("Your Subscription is Confirmed", trial, 1_795_497_013)), ("renews", "Lingo: Language & Chess", "2026-12-23", "$95.99", "year"));
        let end = "Subscription Expiring Lingo: Language & Chess Super Lingo (Annual) Expires December 23, 2026 $95.99 Your subscription will expire on December 23, 2026. To renew or get more details, review your subscription.";
        assert_eq!(short(&read("Your Subscription is Expiring", end, 1_796_727_392)), ("ends", "Lingo: Language & Chess Super Lingo", "2026-12-23", "", "year"));
        assert_eq!(short(&read("您的“Google One”订阅福利即将结束", "您的“Google One”(100 GB) 订阅将于 12月21日结束。", SENT)), ("ends", "Google One", "2026-12-21", "", ""));
        assert_eq!(short(&read("您的订阅", "下次扣款日期：2027年1月8日，金额 ¥25.00，每月自动续费", SENT)), ("renews", "Sender", "2027-01-08", "¥25.00", "month"));
    }

    #[test]
    fn other_receipts_are_not_payments_to_come() {
        assert!(read("Your receipt", "Chat $4.99 In-App Purchase TOTAL $5.64 Get help with subscriptions", SENT).is_none());
        assert!(read("Sales receipt", "Shop Total $120.00 Date 2026-11-23", SENT).is_none());
        assert!(read("Your hard work deserves a receipt", "This offer ends December 24, 2026", SENT).is_none());
    }

    #[test]
    fn expects_the_next_ones() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 29).unwrap();
        let e = |kind: &str, start: &str, amount: &str, every: &str| Event { kind: kind.into(), start: start.into(), amount: amount.into(), every: every.into(), title: "S".into(), addr: "a".into(), ..Default::default() };
        let go = |l: &[Event]| expect(&l.iter().collect::<Vec<_>>(), today).into_iter().map(|e| e.start).collect::<Vec<_>>();
        let phone = go(&[e("bill", "2026-11-25", "$80", ""), e("bill", "2026-12-25", "$79", "")]);
        assert_eq!((phone[0].as_str(), phone.len()), ("2027-01-25", 12));
        assert!(go(&[e("bill", "2026-12-25", "$79", "")]).is_empty(), "one bill shows no rhythm");
        assert_eq!(go(&[e("paid", "2026-10-31", "$9", ""), e("paid", "2026-11-30", "$9", "")])[0], "2026-12-30");
        assert!(go(&[e("renews", "2026-12-23", "$9", "year"), e("ends", "2026-12-24", "", "year")]).is_empty());
        assert!(go(&[e("renews", "2026-06-23", "$9", "month")]).is_empty(), "it stopped long ago");
    }
}
