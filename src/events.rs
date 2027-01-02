//! Finds trips, reservations and invitations in mail, for the calendar.
use crate::message::{plain, tidy};
use chrono::{Datelike, NaiveDate};
use mail_parser::MessageParser;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::LazyLock;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Event {
    /// The same for every message about the same thing.
    pub id: String,
    pub title: String,
    /// "2026-12-29T11:55", or "2026-12-29" for a whole day.
    pub start: String,
    pub end: Option<String>,
    pub place: String,
    /// The time zone of `start` and `end`. None: the local time of the place.
    pub tz: Option<String>,
    /// The message it came from. 0: the person added it.
    pub uid: u32,
    pub addr: String,
    pub cancelled: bool,
    /// Payments to come: "renews", "bill" or "ends". Money that has moved: "paid" for a subscription, "spent" for another receipt, "in" and "out" for a transfer. "billed" for a bill that names no day. "due" for a deadline. Empty for everything else.
    pub kind: String,
    pub amount: String,
    /// "month" or "year", when the message says so. "sent" for a transfer that the other side does not have yet.
    pub every: String,
    /// Worked out from earlier payments, not named in a message.
    pub about: bool,
    /// The sentence that names a deadline.
    pub note: String,
    /// Where an online meeting is joined.
    pub link: String,
    /// How a meeting repeats, as in the calendar file: "FREQ=WEEKLY;BYDAY=TU".
    pub rule: String,
    /// The times at which a repeated meeting does not take place, each with its time zone: "2027-01-12T11:00|America/Toronto".
    pub skip: Vec<String>,
    /// One meeting out of a series that was moved or cancelled: the id of the series, and when it would have been.
    pub of: String,
    pub was: String,
    /// Set when events of several accounts are put together.
    pub acct: String,
}

const MONTHS: [&str; 12] = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
pub const DATE: &str = r"(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\.?,?\s+)?(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)(?:,?\s+20\d\d)?";
const TIME: &str = r"\d{1,2}:\d{2}(?:\s?[AaPp]\.?[Mm]\b)?";
const CITY: &str = r"[\p{Lu}][\p{L}.'’/ -]{1,30}?";

/// "AC101 Denver (DEN) Tuesday December 29 11:55 local time Halifax (YHZ) Tuesday December 29 16:06"
static LEG: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"\b([A-Z][A-Z0-9]\s?\d{{2,4}})\b.{{0,60}}?({CITY})\s?\(([A-Z]{{3}})\)\s*({DATE}),?\s+(?:at\s+)?({TIME}).{{0,60}}?({CITY})\s?\(([A-Z]{{3}})\)\s*({DATE}),?\s+(?:at\s+)?({TIME})")).unwrap());
/// "flight AC102, departing from Halifax at 14:25 on Thursday, December 24"
static DEPARTS: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"\b([A-Z][A-Z0-9]\s?\d{{2,4}}),?\s+depart(?:ing|s)\s+(?:from\s+)?({CITY})\s+at\s+({TIME})\s+on\s+({DATE})")).unwrap());
static ROUTE: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?:trip|flight)\s+from\s+({CITY})\s+to\s+({CITY})[.,]")).unwrap());
/// Uber: the day is in the subject and the time in the text.
static RIDE_DAY: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"^Reservation confirmed for ({DATE})")).unwrap());
static RIDE: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"Pickup is at ({TIME})")).unwrap());
static LD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script>"#).unwrap());

/// Reads "Tuesday December 29". Without a year, the one closest to the day the mail came.
pub fn date(s: &str, sent: NaiveDate) -> Option<NaiveDate> {
    static ISO: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(?:(20\d\d)[-年]\s?)?(\d{1,2})[-月]\s?(\d{1,2})日?$").unwrap());
    let near = |month, day| (sent.year() - 1..=sent.year() + 1).filter_map(|y| NaiveDate::from_ymd_opt(y, month, day)).find(|d| (-60..=305).contains(&(*d - sent).num_days()));
    if let Some(c) = ISO.captures(&s.replace(' ', "")) {
        let (m, d) = (c[2].parse().ok()?, c[3].parse().ok()?);
        return match c.get(1) {
            Some(y) => NaiveDate::from_ymd_opt(y.as_str().parse().ok()?, m, d),
            None => near(m, d),
        };
    }
    let s = s.to_lowercase();
    let words: Vec<&str> = s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let month = words.iter().find_map(|w| MONTHS.iter().position(|m| w.starts_with(m)))? as u32 + 1;
    let numbers: Vec<u32> = words.iter().filter_map(|w| w.trim_end_matches(char::is_alphabetic).parse().ok()).collect();
    let day = *numbers.iter().find(|n| **n <= 31)?;
    if let Some(y) = numbers.iter().find(|n| **n > 2000) {
        return NaiveDate::from_ymd_opt(*y as i32, month, day);
    }
    // Trips are announced up to about ten months ahead.
    near(month, day)
}

fn time(s: &str) -> Option<String> {
    let low = s.to_lowercase();
    let (h, m) = low.split_once(':')?;
    let (mut h, m): (u32, u32) = (h.trim().parse().ok()?, m.get(..2)?.parse().ok()?);
    if low.contains('p') && h < 12 {
        h += 12;
    } else if low.contains('a') && h == 12 {
        h = 0;
    }
    (h < 24 && m < 60).then(|| format!("{h:02}:{m:02}"))
}

fn at(d: &str, t: &str, sent: NaiveDate) -> Option<String> {
    Some(format!("{}T{}", date(d, sent)?, time(t)?))
}

fn flight(code: &str, from: &str, to: &str, start: String, end: Option<String>) -> Event {
    let code = code.replace(' ', "");
    Event { id: format!("{code} {}", &start[..10]), title: format!("{code} {} to {}", from.trim(), to.trim()), start, end, place: from.trim().into(), ..Default::default() }
}

fn in_text(subject: &str, text: &str, sent: NaiveDate) -> Vec<Event> {
    let mut out: Vec<Event> = vec![];
    if let (Some(d), Some(t)) = (RIDE_DAY.captures(subject), RIDE.captures(text)) {
        if let Some(start) = at(&d[1], &t[1], sent) {
            out.push(Event { id: format!("ride {start}"), title: "Ride pickup".into(), start, ..Default::default() });
        }
    }
    for c in LEG.captures_iter(text) {
        if let (Some(a), Some(b)) = (at(&c[4], &c[5], sent), at(&c[8], &c[9], sent)) {
            out.push(flight(&c[1], &format!("{} ({})", &c[2], &c[3]), &format!("{} ({})", &c[6], &c[7]), a, Some(b)));
        }
    }
    let to = ROUTE.captures(text).map(|c| (c[1].to_string(), c[2].to_string()));
    for c in DEPARTS.captures_iter(text) {
        if let (Some(a), Some((_, to))) = (at(&c[4], &c[3], sent), to.as_ref().filter(|t| t.0 == c[2])) {
            out.push(flight(&c[1], &c[2], to, a, None));
        }
    }
    out
}

/// Data that travel companies put in their mail for calendars (schema.org).
fn in_data(v: &Value, out: &mut Vec<Event>) {
    let text = |v: &Value, path: &str| v.pointer(path).and_then(Value::as_str).map(tidy).unwrap_or_default();
    let when = |s: String| (s.len() >= 10 && s.is_ascii()).then(|| if s.len() >= 16 { s[..16].to_string() } else { s[..10].to_string() });
    match v {
        Value::Array(l) => l.iter().for_each(|x| in_data(x, out)),
        Value::Object(o) => {
            let kind = text(v, "/@type");
            let off = text(v, "/reservationStatus").to_lowercase().contains("cancel");
            let what = if kind.ends_with("Reservation") { v.get("reservationFor").unwrap_or(v) } else { v };
            let mut e = match kind.as_str() {
                "FlightReservation" => when(text(what, "/departureTime")).map(|start| {
                    let port = |p: &str| format!("{} ({})", text(what, &format!("/{p}/name")), text(what, &format!("/{p}/iataCode")));
                    let n = text(what, "/flightNumber");
                    let code = if n.starts_with(|c: char| c.is_ascii_digit()) { text(what, "/airline/iataCode") + &n } else { n };
                    flight(&code, &port("departureAirport"), &port("arrivalAirport"), start, when(text(what, "/arrivalTime")))
                }),
                "LodgingReservation" | "EventReservation" | "FoodEstablishmentReservation" | "Event" => {
                    let start = ["/checkinTime", "/checkinDate", "/startTime", "/startDate"].iter().find_map(|k| when(text(v, k)).or_else(|| when(text(what, k))));
                    let end = ["/checkoutTime", "/checkoutDate", "/endTime", "/endDate"].iter().find_map(|k| when(text(v, k)).or_else(|| when(text(what, k))));
                    let name = text(what, "/name");
                    start.filter(|_| !name.is_empty()).map(|start| Event { id: format!("{name} {}", &start[..10]), title: name, start, end, place: text(what, "/location/name"), ..Default::default() })
                }
                _ => None,
            };
            if let Some(mut e) = e.take() {
                e.cancelled = off;
                out.push(e);
            } else {
                o.values().for_each(|x| in_data(x, out));
            }
        }
        _ => {}
    }
}

/// The first link of an online meeting in a text. Other links, such as those for help or for changing an answer, are left out.
fn meeting(s: &str) -> String {
    static JOIN: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i)https://(?:[\w-]+\.)*(?:zoom\.(?:us|com|com\.cn)/(?:j|my|w|s)/|zoomgov\.com/j/|teams\.(?:microsoft|live)\.com/(?:l/meetup-join|meet)/|meet\.google\.com/[a-z]{3}-|webex\.com/(?:[^\s"'<>]*/j\.php|meet/|join/|[^\s"'<>]*meeting)|meeting\.tencent\.com/|voovmeeting\.com/|vc\.(?:feishu\.cn|larksuite\.com)/j/|meet\.jit\.si/|whereby\.com/|gotomeet(?:ing)?\.(?:me|com)/|bluejeans\.com/)[^\s"'<>\\]*"#).unwrap()
    });
    JOIN.find(s).map(|m| m.as_str().replace("&amp;", "&").trim_end_matches(['.', ',', ';', ')', ']']).to_string()).unwrap_or_default()
}

/// Whether a part of a message is a calendar invitation. Some programs give it no name, or a kind that says nothing.
pub fn invitation(p: &mail_parser::MessagePart) -> bool {
    let body = p.decoded();
    let body = body.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&body);
    p.is_content_type("text", "calendar")
        || p.is_content_type("application", "ics")
        || p.attachment_name().is_some_and(|n| n.to_lowercase().ends_with(".ics"))
        || body.trim_ascii_start().starts_with(b"BEGIN:VCALENDAR")
}

/// The meetings in an invitation.
pub fn invites(p: &mail_parser::MessagePart) -> Vec<Event> {
    if !invitation(p) {
        return vec![];
    }
    p.text().map(|t| in_ics(&t)).unwrap_or_else(|| in_ics(&String::from_utf8_lossy(&p.decoded())))
}

/// The end of a meeting whose invitation only says how long it is, as in "PT1H30M" or "P2D".
fn after(start: &str, long: &str) -> Option<String> {
    static LONG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\+?P(?:(\d{1,3})W)?(?:(\d{1,3})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,5})M)?(?:\d+S)?)?$").unwrap());
    let c = LONG.captures(long.trim())?;
    let n = |i| c.get(i).and_then(|x| x.as_str().parse::<i64>().ok()).unwrap_or(0);
    let m = ((n(1) * 7 + n(2)) * 24 + n(3)) * 60 + n(4);
    if m == 0 {
        return None;
    }
    if start.len() > 10 {
        let t = chrono::NaiveDateTime::parse_from_str(start, "%Y-%m-%dT%H:%M").ok()?;
        return Some((t + chrono::Duration::minutes(m)).format("%Y-%m-%dT%H:%M").to_string());
    }
    Some((NaiveDate::parse_from_str(start, "%Y-%m-%d").ok()? + chrono::Duration::days((m + 1439) / 1440)).to_string())
}

/// The words of a calendar file, where a backslash stands before a comma, a semicolon and another backslash, and "\n" is a new line.
fn spoken(s: &str) -> String {
    let (mut out, mut all) = (String::new(), s.chars());
    while let Some(c) = all.next() {
        match if c == '\\' { all.next() } else { None } {
            Some('n' | 'N') => out.push(' '),
            Some(x) => out.push(x),
            None => out.push(c),
        }
    }
    out
}

/// A calendar invitation (text/calendar).
fn in_ics(s: &str) -> Vec<Event> {
    let s = s.replace("\r\n", "\n").replace("\n ", "").replace("\n\t", "");
    let cancelled = s.lines().any(|l| l.trim() == "METHOD:CANCEL");
    let mut out = vec![];
    for block in s.split("BEGIN:VEVENT").skip(1) {
        let block = block.split("END:VEVENT").next().unwrap_or("");
        let get = |k: &str| block.lines().find_map(|l| l.split_once(':').filter(|(n, _)| n.split(';').next() == Some(k)));
        let text = |k: &str| get(k).map(|(_, v)| tidy(&spoken(v))).unwrap_or_default();
        let time = |name: &str, v: &str| {
            let v = v.trim();
            let d = |a, b| v.get(a..b).filter(|x: &&str| x.bytes().all(|c| c.is_ascii_digit()));
            let day = format!("{}-{}-{}", d(0, 4)?, d(4, 6)?, d(6, 8)?);
            let tz = if v.ends_with('Z') { Some("UTC".to_string()) } else { name.split(';').find_map(|p| p.strip_prefix("TZID=")).map(|t| t.trim_matches('"').to_string()) };
            Some((if v.len() > 8 { format!("{day}T{}:{}", d(9, 11)?, d(11, 13)?) } else { day }, tz))
        };
        let when = |k: &str| {
            let (name, v) = get(k)?;
            time(name, v)
        };
        let (Some((start, tz)), id) = (when("DTSTART"), text("UID")) else { continue };
        let title = text("SUMMARY");
        let end = when("DTEND").map(|e| e.0).or_else(|| after(&start, &text("DURATION")));
        let zoned = |(at, tz): (String, Option<String>)| format!("{at}|{}", tz.unwrap_or_default());
        let skip: Vec<String> = block.lines().filter_map(|l| l.split_once(':')).filter(|(n, _)| n.split(';').next() == Some("EXDATE")).flat_map(|(n, v)| v.split(',').filter_map(|v| time(n, v)).map(zoned).collect::<Vec<_>>()).collect();
        let id = if id.is_empty() { format!("{title} {start}") } else { id };
        // One meeting out of a series is an entry of its own. It must not take the place of the series.
        let (id, of, was) = match when("RECURRENCE-ID") {
            Some(at) => (format!("{id} {}", at.0), id, zoned(at)),
            None => (id, String::new(), String::new()),
        };
        let link = ["LOCATION", "X-GOOGLE-CONFERENCE", "X-MICROSOFT-SKYPETEAMSMEETINGURL", "URL", "DESCRIPTION", "X-ALT-DESC"].iter().map(|k| meeting(&text(k))).find(|l| !l.is_empty()).unwrap_or_default();
        out.push(Event { id, of, was, skip, rule: get("RRULE").map(|(_, v)| v.trim().to_string()).unwrap_or_default(), title, start, end, place: text("LOCATION"), tz, link, cancelled: cancelled || text("STATUS") == "CANCELLED", ..Default::default() });
    }
    out
}

/// The link to an online meeting in the text of a message.
pub fn around(m: &mail_parser::Message) -> String {
    m.parts().filter(|p| p.is_content_type("text", "plain") || p.is_content_type("text", "html")).filter_map(|p| p.text()).map(|t| meeting(&t)).find(|l| !l.is_empty()).unwrap_or_default()
}

/// Everything in one message that belongs in a calendar. `raw` may be cut off.
pub fn find(raw: &[u8], sent: i64) -> Vec<Event> {
    let Some(m) = MessageParser::default().parse(raw) else { return vec![] };
    let sent = chrono::DateTime::from_timestamp(sent, 0).map(|d| d.date_naive()).unwrap_or_default();
    let mut out = vec![];
    for p in m.parts() {
        if invitation(&p) {
            // The same meeting often comes twice, in the text and as a file.
            for e in invites(&p) {
                if !out.iter().any(|x: &Event| x.id == e.id && x.start == e.start) {
                    out.push(e);
                }
            }
        } else if p.is_content_type("text", "html") {
            for c in LD.captures_iter(&p.text().unwrap_or_default()) {
                if let Ok(v) = serde_json::from_str(&c[1]) {
                    in_data(&v, &mut out);
                }
            }
        }
    }
    // Some programs write the link only in the message around the invitation.
    if out.len() == 1 && out[0].link.is_empty() && out[0].start.len() > 10 {
        out[0].link = around(&m);
    }
    if out.is_empty() {
        out = in_text(m.subject().unwrap_or(""), &plain(&m), sent);
    }
    let days: Vec<String> = out.iter().map(|e| e.start.chars().take(10).collect()).collect();
    out.extend(crate::deadlines::find(&m, sent).into_iter().filter(|e| !days.contains(&e.start)));
    out
}

/// Adds what a newer or older message says. The fuller entry wins, and a cancellation does too, unless the meeting was called again after it.
pub fn merge(all: &mut Vec<Event>, new: Event) {
    match all.iter_mut().find(|e| e.id == new.id) {
        Some(e) if e.uid == new.uid || new.cancelled && (new.uid > e.uid || e.uid == 0 || e.end.is_none()) || !new.kind.is_empty() && new.uid > e.uid || new.end.is_some() && (e.end.is_none() || new.uid > e.uid) => *e = new,
        Some(_) => {}
        None => all.push(new),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_invitation_may_say_how_long() {
        assert_eq!(after("2027-01-31T23:30", "PT1H30M").as_deref(), Some("2027-02-01T01:00"));
        assert_eq!(after("2027-01-31", "P2D").as_deref(), Some("2027-02-02"));
        assert_eq!((after("2027-01-31T09:00", ""), after("2027-01-31T09:00", "-PT15M"), after("2027-01-31T09:00", "PT0S")), (None, None, None));
        let e = in_ics("BEGIN:VEVENT\nUID:1\nSUMMARY:Talk\nDTSTART;TZID=America/Toronto:20270105T100000\nDURATION:PT45M\nBEGIN:VALARM\nDURATION:PT5M\nEND:VALARM\nEND:VEVENT\n");
        assert_eq!(e[0].end.as_deref(), Some("2027-01-05T10:45"));
    }

    fn mail(kind: &str, body: &str) -> Vec<Event> {
        // 28 December 2026
        find(format!("From: a@x.org\r\nContent-Type: {kind}; charset=utf-8\r\n\r\n{body}").as_bytes(), 1_798_480_527)
    }

    #[test]
    fn reads_flights_from_the_text() {
        let e = mail("text/html", "<p>Booking ABC123</p><table><tr><td><b>AC101</b></td><td></td><td><b>Denver (DEN)</b><br>Tuesday December 29<br><b> 11:55</b> local time</td><td><b>Halifax (YHZ)</b><br>Tuesday December 29<br><b>16:06</b> local time</td></tr></table>");
        assert_eq!(e.len(), 1, "{e:?}");
        assert_eq!((e[0].title.as_str(), e[0].start.as_str(), e[0].end.as_deref()), ("AC101 Denver (DEN) to Halifax (YHZ)", "2026-12-29T11:55", Some("2026-12-29T16:06")));
        let e = mail("text/plain", "Sam, your seat changed for your trip from Halifax to Denver.\nYou’ll be seated in Economy Class, seat 20A on Air Canada flight AC102, departing from Halifax at 2:25 PM on Thursday, December 24.");
        assert_eq!((e[0].title.as_str(), e[0].start.as_str()), ("AC102 Halifax to Denver", "2026-12-24T14:25"));
        assert!(mail("text/plain", "Your bill of December 24 is ready. Call 1-800-555-0100 at 14:25.").is_empty());
    }

    #[test]
    fn reads_a_booked_ride() {
        let e = find(b"From: no-reply@uber.com\r\nSubject: Reservation confirmed for Thursday, December 24\r\n\r\nPickup is at 11:00am from 1 Example St", 1_798_083_510);
        assert_eq!((e[0].title.as_str(), e[0].start.as_str()), ("Ride pickup", "2026-12-24T11:00"));
    }

    #[test]
    fn a_meeting_that_is_called_again_is_on() {
        let e = |uid, cancelled| Event { id: "m".into(), uid, cancelled, start: "2027-01-05T10:00".into(), end: Some("2027-01-05T11:00".into()), ..Default::default() };
        for (l, off) in [([e(5, false), e(9, true)], true), ([e(9, true), e(5, false)], true), ([e(5, true), e(9, false)], false), ([e(9, false), e(5, true)], false)] {
            let mut all = vec![];
            l.into_iter().for_each(|x| merge(&mut all, x));
            assert_eq!((all.len(), all[0].cancelled), (1, off));
        }
        assert_eq!(spoken(r"Ice\, lakes\; C:\\n\nEnd"), "Ice, lakes; C:\\n End");
    }

    #[test]
    fn a_date_without_a_year_is_near_the_mail() {
        let sent = NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        assert_eq!(date("Fri, 8 Jan", sent), NaiveDate::from_ymd_opt(2027, 1, 8));
        assert_eq!(date("December 24", sent), NaiveDate::from_ymd_opt(2026, 12, 24));
        assert_eq!(date("March 3, 2028", sent), NaiveDate::from_ymd_opt(2028, 3, 3));
    }

    #[test]
    fn reads_invitations_and_reservations() {
        let ics = "BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nBEGIN:VTIMEZONE\r\nDTSTART:19700101T000000\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:u1\r\nDTSTART;TZID=America/Halifax:20270106T160000\r\nDTEND;TZID=America/Halifax:20270106T170000\r\nSUMMARY:Call\\, lake gr\r\n oup\r\nEND:VEVENT\r\nEND:VCALENDAR";
        let e = mail("text/calendar", ics);
        assert_eq!((e[0].title.as_str(), e[0].start.as_str(), e[0].tz.as_deref()), ("Call, lake group", "2027-01-06T16:00", Some("America/Halifax")));
        let with = |line: &str| mail("text/calendar", &ics.replace("SUMMARY", &format!("{line}\r\nSUMMARY"))).remove(0).link;
        assert_eq!(with("LOCATION:https://uni.zoom.us/j/123?pwd=a.1"), "https://uni.zoom.us/j/123?pwd=a.1");
        assert_eq!(with("DESCRIPTION:Help: https://support.zoom.us/hc\\nJoin: https://teams.microsoft.com/l/meetup-join/19%3a\r\n x/0?c=1\\nBye"), "https://teams.microsoft.com/l/meetup-join/19%3ax/0?c=1");
        assert_eq!(with("X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij"), "https://meet.google.com/abc-defg-hij");
        assert_eq!(with("DESCRIPTION:See https://example.org/agenda"), "");
        // A series, with one meeting that was moved.
        let more = ics.replace("END:VCALENDAR", "BEGIN:VEVENT\r\nUID:u1\r\nRECURRENCE-ID;TZID=America/Halifax:20270113T160000\r\nDTSTART;TZID=America/Halifax:20270114T090000\r\nSUMMARY:Call\r\nEND:VEVENT\r\nEND:VCALENDAR").replacen("SUMMARY", "RRULE:FREQ=WEEKLY;COUNT=5\r\nEXDATE;TZID=America/Halifax:20270120T160000,20270127T160000\r\nSUMMARY", 1);
        let s = mail("text/calendar", &more);
        assert_eq!((s.len(), s[0].rule.as_str(), s[0].skip.join(" ").as_str()), (2, "FREQ=WEEKLY;COUNT=5", "2027-01-20T16:00|America/Halifax 2027-01-27T16:00|America/Halifax"));
        assert_eq!((s[1].id.as_str(), s[1].of.as_str(), s[1].was.as_str()), ("u1 2027-01-13T16:00", "u1", "2027-01-13T16:00|America/Halifax"));
        // Without a name, as a file of no kind, and twice in one message.
        let two = format!("From: a@x.org\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nJoin https://uni.zoom.us/j/9 now\r\n--b\r\nContent-Type: text/calendar; method=REQUEST\r\n\r\n{ics}\r\n--b\r\nContent-Type: application/octet-stream\r\n\r\n{ics}\r\n--b--\r\n");
        let got = find(two.as_bytes(), 1_798_480_527);
        assert_eq!((got.len(), got[0].link.as_str()), (1, "https://uni.zoom.us/j/9"));
        let f = crate::message::full(two.as_bytes()).unwrap().files;
        assert!(f.len() == 2 && f.iter().all(|f| f.name == "invite.ics" && f.invites.len() == 1 && f.invites[0].link == "https://uni.zoom.us/j/9"), "{f:?}");
        assert_eq!(crate::message::attached(two.as_bytes()), (vec![], true));
        let mut all = e;
        merge(&mut all, mail("text/calendar", &ics.replace("REQUEST", "CANCEL")).remove(0));
        assert!(all.len() == 1 && all[0].cancelled);
        let e = mail("text/html", r#"<script type="application/ld+json">[{"@type":"FlightReservation","reservationFor":{"@type":"Flight","flightNumber":"101","airline":{"iataCode":"AC"},"departureAirport":{"name":"Denver","iataCode":"DEN"},"departureTime":"2026-12-29T11:55:00-06:00","arrivalAirport":{"name":"Halifax","iataCode":"YHZ"},"arrivalTime":"2026-12-29T16:06:00-05:00"}}]</script>"#);
        assert_eq!((e[0].id.as_str(), e[0].start.as_str()), ("AC101 2026-12-29", "2026-12-29T11:55"));
    }
}
