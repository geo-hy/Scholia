//! Papers and the person's own templates, kept as files on this computer. The interface does the writing; this only stores, packs and asks Zotero.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};

type Res<T> = Result<T, String>;

/// A file inside a Word document or a zip archive.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Item {
    pub name: String,
    /// Base64.
    pub data: String,
}

/// Ids are made by the app, so anything else is a mistake or a trick with paths.
fn path(dir: &Path, sort: &str, id: &str) -> Res<PathBuf> {
    if id.is_empty() || id.len() > 60 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Unknown document.".into());
    }
    let dir = dir.join(sort);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{id}.json")))
}

/// Everything about the documents of one sort except their contents, newest first.
pub fn list(dir: &Path, sort: &str) -> Vec<Value> {
    let mut all: Vec<Value> = std::fs::read_dir(dir.join(sort)).into_iter().flatten().flatten()
        .filter(|f| f.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|f| {
            let mut v = serde_json::from_slice::<Value>(&std::fs::read(f.path()).ok()?).ok()?;
            if sort == "removed" {
                v["gone"] = json!(secs(f.metadata().and_then(|m| m.modified())));
            }
            Some(v)
        })
        // The folder "removed" also has groups and templates.
        .filter(|v| sort != "removed" || v["html"].is_string() || v["kind"] == "figure" || v["kind"] == "file")
        .map(|v| if sort == "groups" { v } else { json!({ "id": v["id"], "title": v["title"], "changed": v["changed"], "template": v["template"], "kind": v["kind"], "group": v["group"], "label": v["label"], "folder": v["folder"], "main": v["main"], "shared": v["shared"], "gone": v["gone"], "temp": v["temp"] }) })
        .collect();
    all.sort_by_key(|v| std::cmp::Reverse(v["changed"].as_i64()));
    all
}

pub fn load(dir: &Path, sort: &str, id: &str) -> Res<Value> {
    let raw = std::fs::read(path(dir, sort, id)?).map_err(|e| format!("The document could not be opened: {e}"))?;
    serde_json::from_slice(&raw).map_err(|e| format!("The document is damaged: {e}"))
}

/// Earlier states of a paper are kept beside it: one for every ten minutes of work, and one for each time it was saved by hand.
const APART: u64 = 600;
const KEPT: usize = 20;

fn shelf(dir: &Path, id: &str) -> Res<PathBuf> {
    Ok(path(dir, "versions", id)?.with_extension(""))
}

fn secs(t: std::io::Result<std::time::SystemTime>) -> u64 {
    t.ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs())
}

/// When the earlier states of a paper were written, newest first.
pub fn versions(dir: &Path, id: &str) -> Res<Vec<u64>> {
    let mut all: Vec<u64> = std::fs::read_dir(shelf(dir, id)?).into_iter().flatten().flatten().filter_map(|f| f.path().file_stem()?.to_str()?.parse().ok()).collect();
    all.sort_unstable_by_key(|t| std::cmp::Reverse(*t));
    Ok(all)
}

/// Puts the paper as it is on disk beside its earlier states.
pub fn keep(dir: &Path, id: &str, always: bool) -> Res<()> {
    let mut file = path(dir, "papers", id)?;
    if !file.exists() {
        file = path(dir, "drawings", id)?;
    }
    let Ok(m) = file.metadata() else { return Ok(()) };
    let (at, all, to) = (secs(m.modified()), versions(dir, id)?, shelf(dir, id)?);
    let last = all.first().copied().unwrap_or(0);
    if last >= at || (!always && at - last < APART) {
        return Ok(());
    }
    std::fs::create_dir_all(&to).and_then(|_| std::fs::copy(&file, to.join(format!("{at}.json")))).map_err(|e| format!("An earlier version could not be kept: {e}"))?;
    // The newest ten stay. Of the older ones, one a day.
    let mut days = std::collections::HashSet::new();
    let mut left = KEPT;
    for t in std::iter::once(at).chain(all) {
        let recent = left > KEPT / 2;
        if left > 0 && (recent || days.insert(t / 86_400)) {
            left -= 1;
        } else {
            std::fs::remove_file(to.join(format!("{t}.json"))).ok();
        }
    }
    Ok(())
}

pub fn version(dir: &Path, id: &str, at: u64) -> Res<Value> {
    let raw = std::fs::read(shelf(dir, id)?.join(format!("{at}.json"))).map_err(|e| format!("This version could not be opened: {e}"))?;
    serde_json::from_slice(&raw).map_err(|e| format!("This version is damaged: {e}"))
}

/// Goes back to an earlier state. The present one is kept as well.
pub fn back(dir: &Path, id: &str, at: u64) -> Res<()> {
    let mut old = version(dir, id, at)?;
    keep(dir, id, true)?;
    let sort = if path(dir, "papers", id)?.exists() { "papers" } else { "drawings" };
    let now = load(dir, sort, id)?;
    // Its place and name in the list stay as they are.
    for k in ["label", "folder", "mail", "link", "main", "supp", "shared", "temp"] {
        old[k] = now[k].clone();
    }
    old["changed"] = json!(secs(Ok(std::time::SystemTime::now())));
    save(dir, sort, &old)
}

pub fn forget(dir: &Path, id: &str, at: u64) -> Res<()> {
    std::fs::remove_file(shelf(dir, id)?.join(format!("{at}.json"))).map_err(|e| format!("This version could not be deleted: {e}"))
}

/// Changes the name or the folder of a paper without opening it.
pub fn set(dir: &Path, id: &str, key: &str, value: &str) -> Res<()> {
    if !["label", "folder"].contains(&key) {
        return Err("Unknown change.".into());
    }
    let sort = if path(dir, "reads", id)?.exists() { "reads" } else { "papers" };
    let mut doc = load(dir, sort, id)?;
    doc[key] = json!(value.trim());
    save(dir, sort, &doc)
}

/// Files to read, such as PDFs and slides. The bytes stand beside the entry, so that the list stays quick to read.
fn bytes(dir: &Path, id: &str) -> Res<PathBuf> {
    Ok(path(dir, "reads", id)?.with_extension("bin"))
}

pub fn read_add(dir: &Path, doc: &Value, data: &str) -> Res<()> {
    let raw = B64.decode(data).map_err(|e| e.to_string())?;
    let file = bytes(dir, doc["id"].as_str().unwrap_or(""))?;
    if file.exists() {
        return Err("This file is already in the list.".into());
    }
    std::fs::write(&file, raw).map_err(|e| {
        std::fs::remove_file(&file).ok();
        format!("The file could not be kept: {e}")
    })?;
    save(dir, "reads", doc)
}

pub fn read_data(dir: &Path, id: &str) -> Res<String> {
    std::fs::read(bytes(dir, id)?).map(|b| B64.encode(b)).map_err(|e| format!("The file could not be opened: {e}"))
}

/// Empties the trash of what has been there for a month, and removes files that no document uses any more.
pub fn tidy(dir: &Path) {
    const MONTH: u64 = 30 * 86_400;
    let now = secs(Ok(std::time::SystemTime::now()));
    let old = |f: &Path| f.metadata().is_ok_and(|m| now.saturating_sub(secs(m.modified())) > MONTH);
    let files = |sort: &str| std::fs::read_dir(dir.join(sort)).into_iter().flatten().flatten().map(|f| f.path()).collect::<Vec<_>>();
    for f in files("removed").into_iter().filter(|f| old(f)) {
        if let (Ok(()), Some(id)) = (std::fs::remove_file(&f), f.file_stem().and_then(|s| s.to_str())) {
            shelf(dir, id).and_then(|d| std::fs::remove_dir_all(d).map_err(|e| e.to_string())).ok();
            bytes(dir, id).and_then(|d| std::fs::remove_file(d).map_err(|e| e.to_string())).ok();
        }
    }
    let loose: Vec<PathBuf> = files("files").into_iter().filter(|f| old(f)).collect();
    if loose.is_empty() {
        return;
    }
    let mut used = String::new();
    let mut all: Vec<PathBuf> = ["papers", "unsaved", "removed", "groups", "templates"].iter().flat_map(|s| files(s)).collect();
    all.extend(files("versions").iter().flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten().map(|f| f.path())));
    all.push(dir.join("drafts.json"));
    for f in all.iter().filter(|f| f.exists()) {
        // If anything cannot be read, nothing is removed.
        match std::fs::read_to_string(f) {
            Ok(s) => used.push_str(&s),
            Err(_) => return,
        }
    }
    for f in loose {
        if f.file_stem().and_then(|s| s.to_str()).is_some_and(|id| !used.contains(id)) {
            std::fs::remove_file(f).ok();
        }
    }
}

pub fn save(dir: &Path, sort: &str, doc: &Value) -> Res<()> {
    let file = path(dir, sort, doc["id"].as_str().unwrap_or(""))?;
    if ["papers", "drawings"].contains(&sort) {
        keep(dir, doc["id"].as_str().unwrap_or(""), false).ok();
    }
    // A damaged list of contacts or a damaged group is not written over.
    if ["contacts", "groups"].contains(&sort) && std::fs::read(&file).is_ok_and(|b| serde_json::from_slice::<Value>(&b).is_err()) {
        crate::store::set_aside(&file);
    }
    let new = file.with_extension("new");
    let raw = serde_json::to_vec(doc).map_err(|e| e.to_string())?;
    std::fs::write(&new, raw).and_then(|_| std::fs::rename(&new, &file)).map_err(|e| format!("The document could not be saved: {e}"))
}

/// Takes a document off the list. The file stays in the folder "removed".
pub fn drop(dir: &Path, sort: &str, id: &str) -> Res<()> {
    let from = path(dir, sort, id)?;
    let to = path(dir, "removed", id)?;
    std::fs::rename(from, &to).map_err(|e| format!("The document could not be removed: {e}"))?;
    // Its month in the trash starts now.
    std::fs::File::options().append(true).open(&to).and_then(|f| f.set_modified(std::time::SystemTime::now())).ok();
    Ok(())
}

/// Puts a removed paper back on the list.
pub fn restore(dir: &Path, id: &str) -> Res<()> {
    let sort = match load(dir, "removed", id).ok().and_then(|v| v["kind"].as_str().map(String::from)).as_deref() {
        Some("figure") => "drawings",
        Some("file") => "reads",
        _ => "papers",
    };
    let to = path(dir, sort, id)?;
    if to.exists() {
        return Err("This paper is already in the list.".into());
    }
    std::fs::rename(path(dir, "removed", id)?, to).map_err(|e| format!("The document could not be put back: {e}"))
}

/// Removes the safety copy of a document that was not saved. It may not exist.
pub fn unsaved_drop(dir: &Path, id: &str) -> Res<()> {
    let f = path(dir, "unsaved", id)?;
    if f.exists() { std::fs::remove_file(f).map_err(|e| format!("The unsaved changes could not be deleted: {e}")) } else { Ok(()) }
}

/// A drawn figure as a PDF: lines stay lines, and words stay words in embedded fonts.
pub fn svg_pdf(svg: &str) -> Res<Vec<u8>> {
    use svg2pdf::usvg;
    static FONTS: std::sync::OnceLock<std::sync::Arc<usvg::fontdb::Database>> = std::sync::OnceLock::new();
    let fonts = FONTS.get_or_init(|| {
        let mut f = usvg::fontdb::Database::new();
        f.load_system_fonts();
        std::sync::Arc::new(f)
    });
    // Both in points. With a page that is scaled, svg2pdf puts the changes of color in the wrong place.
    let set = usvg::Options { fontdb: fonts.clone(), dpi: 72.0, ..Default::default() };
    let tree = usvg::Tree::from_str(svg, &set).map_err(|e| format!("The figure could not be read: {e}"))?;
    svg2pdf::to_pdf(&tree, Default::default(), svg2pdf::PageOptions { dpi: 72.0 }).map_err(|e| format!("The PDF could not be made: {e}"))
}

/// Deletes a removed paper for good.
pub fn erase(dir: &Path, id: &str) -> Res<()> {
    std::fs::remove_file(path(dir, "removed", id)?).map_err(|e| format!("The document could not be deleted: {e}"))?;
    std::fs::remove_dir_all(shelf(dir, id)?).ok();
    std::fs::remove_file(bytes(dir, id)?).ok();
    Ok(())
}

/// The files in a Word document or a zip archive.
pub fn unpack(data: &str) -> Res<Vec<Item>> {
    let raw = B64.decode(data).map_err(|e| e.to_string())?;
    let mut z = zip::ZipArchive::new(Cursor::new(raw)).map_err(|_| "This file is not a Word document or zip archive that can be read.".to_string())?;
    let (mut out, mut left) = (vec![], 200_000_000u64);
    for i in 0..z.len() {
        let f = z.by_index(i).map_err(|e| e.to_string())?;
        if f.is_dir() {
            continue;
        }
        let name = f.name().to_string();
        let mut data = vec![];
        // The stated size of a file can be a lie, so the real one is counted.
        f.take(left + 1).read_to_end(&mut data).map_err(|e| e.to_string())?;
        left = left.checked_sub(data.len() as u64).ok_or("This file is too large to open.")?;
        out.push(Item { name, data: B64.encode(data) });
    }
    Ok(out)
}

pub fn pack(files: &[Item]) -> Res<Vec<u8>> {
    let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
    for f in files {
        z.start_file(f.name.as_str(), zip::write::SimpleFileOptions::default()).map_err(|e| e.to_string())?;
        z.write_all(&B64.decode(&f.data).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    }
    Ok(z.finish().map_err(|e| e.to_string())?.into_inner())
}

/// Reads from the Zotero that runs on this computer. Nothing leaves the computer.
pub fn zotero(query: &str) -> Res<String> {
    if !query.starts_with("items") || query.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Unknown request.".into());
    }
    let off = "Zotero is not answering. Open Zotero, and in its settings under Advanced allow other applications on this computer to communicate with it.";
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], 23119));
    let mut s = std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_secs(3)).map_err(|_| off.to_string())?;
    s.set_read_timeout(Some(std::time::Duration::from_secs(30))).ok();
    s.write_all(format!("GET /api/users/0/{query} HTTP/1.0\r\nHost: 127.0.0.1:23119\r\nZotero-Allowed-Request: 1\r\n\r\n").as_bytes()).map_err(|_| off.to_string())?;
    let mut raw = vec![];
    s.read_to_end(&mut raw).map_err(|_| off.to_string())?;
    let cut = raw.windows(4).position(|w| w == b"\r\n\r\n").ok_or(off)?;
    let head = String::from_utf8_lossy(&raw[..cut]).to_string();
    let body = String::from_utf8_lossy(&raw[cut + 4..]).to_string();
    match head.split_whitespace().nth(1) {
        Some("200") => Ok(body),
        Some("403") => Err(off.into()),
        _ => Err(format!("Zotero could not answer: {}", body.chars().take(160).collect::<String>())),
    }
}

/// The publishers' own Word templates. They are not part of the app: each person's app gets them from the publisher.
const OFFICIAL: &[(&str, &str)] = &[
    ("agu", "https://www.agu.org/-/media/files/publications/agu_manuscript_word.docx"),
    ("agu-supp", "https://www.agu.org/-/media/files/publications/agu_suppinfo_word_mar_23.docx"),
    ("egu", "https://publications.copernicus.org/Copernicus_Word_template.docx"),
    ("science", "https://www.science.org/cms/asset/a578c4af-ecb2-471f-a8db-32beebc06663/science_manuscript_word_template_december2025.docx"),
    ("science-supp", "https://www.science.org/cms/asset/838c8a30-62f4-4e32-ba9e-8a5bff08b410/science_supplementary_materials_word_template_december2025.docx"),
];

/// Gets one of them with the system's own download tool (macOS and Windows have the same one).
pub fn official(dir: &Path, name: &str) -> Res<String> {
    let (_, url) = OFFICIAL.iter().find(|x| x.0 == name).ok_or("Unknown template.")?;
    let to = dir.join(format!("{name}.part"));
    let mut c = std::process::Command::new("curl");
    c.args(["-fsSL", "--proto", "=https", "--max-time", "40", "--max-filesize", "8000000", "-o"]).arg(&to).arg(url);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    let ok = c.status().is_ok_and(|s| s.success());
    let got = std::fs::read(&to).unwrap_or_default();
    std::fs::remove_file(&to).ok();
    if !ok || !got.starts_with(b"PK") {
        return Err("The template could not be downloaded.".into());
    }
    Ok(B64.encode(got))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packs_and_unpacks() {
        let files = vec![Item { name: "word/document.xml".into(), data: B64.encode("<a>湖</a>") }, Item { name: "b.png".into(), data: B64.encode([0u8, 255]) }];
        assert_eq!(unpack(&B64.encode(pack(&files).unwrap())).unwrap(), files);
        assert!(unpack(&B64.encode("no zip")).is_err());
    }

    #[test]
    fn keeps_files_to_read() {
        let dir = std::env::temp_dir().join(format!("scholia-reads-{}", std::process::id()));
        let doc = json!({ "id": "r1", "kind": "file", "title": "a.pdf", "label": "a", "folder": "", "changed": 1 });
        read_add(&dir, &doc, &B64.encode("bytes")).unwrap();
        assert!(read_add(&dir, &doc, &B64.encode("other")).is_err());
        set(&dir, "r1", "folder", "Lakes").unwrap();
        assert_eq!(list(&dir, "reads")[0]["folder"], "Lakes");
        drop(&dir, "reads", "r1").unwrap();
        assert_eq!((list(&dir, "reads").len(), list(&dir, "removed").len()), (0, 1));
        restore(&dir, "r1").unwrap();
        assert_eq!(read_data(&dir, "r1").unwrap(), B64.encode("bytes"));
        drop(&dir, "reads", "r1").unwrap();
        erase(&dir, "r1").unwrap();
        assert!(read_data(&dir, "r1").is_err() && read_data(&dir, "../r1").is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keeps_versions_and_empties_the_trash() {
        let dir = std::env::temp_dir().join(format!("scholia-versions-{}", std::process::id()));
        let ago = |f: &Path, s: u64| std::fs::File::options().append(true).open(f).unwrap().set_modified(std::time::SystemTime::now() - std::time::Duration::from_secs(s)).unwrap();
        let (file, put) = (dir.join("papers/p.json"), |t: &str| save(&dir, "papers", &json!({ "id": "p", "title": t, "html": t, "changed": 1 })).unwrap());
        put("one");
        ago(&file, 5000);
        put("two");
        put("three");
        put("four");
        assert_eq!(versions(&dir, "p").unwrap().len(), 2, "one state for ten minutes of work");
        let first = versions(&dir, "p").unwrap()[1];
        ago(&file, 0);
        std::thread::sleep(std::time::Duration::from_millis(1100));
        put("five");
        set(&dir, "p", "folder", " Lakes ").unwrap();
        back(&dir, "p", first).unwrap();
        let now = load(&dir, "papers", "p").unwrap();
        assert_eq!((now["html"].as_str(), now["folder"].as_str()), (Some("one"), Some("Lakes")));
        assert_eq!(versions(&dir, "p").unwrap().len(), 3, "the state before going back is kept");
        for n in 0..60 {
            put(&n.to_string());
            ago(&file, 100_000 - n * 700);
        }
        assert!(versions(&dir, "p").unwrap().len() <= KEPT);
        save(&dir, "files", &json!({ "id": "used" })).unwrap();
        save(&dir, "files", &json!({ "id": "loose" })).unwrap();
        save(&dir, "papers", &json!({ "id": "q", "html": "used" })).unwrap();
        for f in ["files/used.json", "files/loose.json"] { ago(&dir.join(f), 40 * 86_400); }
        ago(&file, 40 * 86_400);
        drop(&dir, "papers", "p").unwrap();
        tidy(&dir);
        assert!(dir.join("removed/p.json").exists(), "the month starts when it is removed");
        assert!(dir.join("files/used.json").exists() && !dir.join("files/loose.json").exists());
        ago(&dir.join("removed/p.json"), 31 * 86_400);
        tidy(&dir);
        assert!(!dir.join("removed/p.json").exists() && !dir.join("versions/p").exists());
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn draws_a_pdf_with_words() {
        let raw = svg_pdf(r##"<svg xmlns="http://www.w3.org/2000/svg" width="95mm" height="40mm" viewBox="0 0 95 40"><rect x="5" y="5" width="40" height="12" fill="#F2F2F2"/><text x="8" y="12" font-family="Arial" font-size="2.82">Lake</text></svg>"##).unwrap();
        assert!(raw.starts_with(b"%PDF"));
        assert!(svg_pdf("no figure").is_err());
    }

    #[test]
    fn figures_keep_versions_and_come_back() {
        let dir = std::env::temp_dir().join(format!("scholia-figure-{}", std::process::id()));
        std::fs::remove_dir_all(&dir).ok();
        save(&dir, "drawings", &json!({ "id": "f1", "kind": "figure", "title": "One" })).unwrap();
        keep(&dir, "f1", true).unwrap();
        let at = versions(&dir, "f1").unwrap()[0];
        save(&dir, "drawings", &json!({ "id": "f1", "kind": "figure", "title": "Two" })).unwrap();
        back(&dir, "f1", at).unwrap();
        assert_eq!(load(&dir, "drawings", "f1").unwrap()["title"], "One");
        drop(&dir, "drawings", "f1").unwrap();
        assert_eq!(list(&dir, "removed").len(), 1);
        restore(&dir, "f1").unwrap();
        assert_eq!(list(&dir, "drawings").len(), 1);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn keeps_documents() {
        let dir = std::env::temp_dir().join(format!("scholia-papers-{}", std::process::id()));
        save(&dir, "papers", &json!({ "id": "a-1", "title": "Lakes", "changed": 5, "html": "<p>x</p>" })).unwrap();
        save(&dir, "papers", &json!({ "id": "a-2", "title": "Ice", "changed": 9 })).unwrap();
        let l = list(&dir, "papers");
        assert_eq!((l.len(), l[0]["title"].as_str(), l[1].get("html")), (2, Some("Ice"), None));
        assert_eq!(load(&dir, "papers", "a-1").unwrap()["html"], "<p>x</p>");
        drop(&dir, "papers", "a-1").unwrap();
        assert_eq!(list(&dir, "papers").len(), 1);
        assert!(dir.join("removed/a-1.json").exists());
        save(&dir, "unsaved", &json!({ "id": "u", "html": "x" })).unwrap();
        unsaved_drop(&dir, "u").unwrap();
        unsaved_drop(&dir, "u").unwrap();
        assert!(list(&dir, "unsaved").is_empty());
        save(&dir, "groups", &json!({ "id": "g", "members": [{ "addr": "a@x.org" }] })).unwrap();
        assert_eq!(list(&dir, "groups")[0]["members"][0]["addr"], "a@x.org");
        assert!(load(&dir, "papers", "../mail").is_err() && save(&dir, "papers", &json!({ "id": "" })).is_err());
        std::fs::remove_dir_all(dir).ok();
    }

    /// Asks the publishers' sites, so it is only run by hand: cargo test official -- --ignored
    #[test]
    #[ignore]
    fn gets_the_official_templates() {
        let dir = std::env::temp_dir();
        for (name, _) in OFFICIAL {
            assert!(official(&dir, name).is_ok_and(|d| unpack(&d).unwrap().iter().any(|x| x.name == "word/styles.xml")), "{name}");
        }
        assert!(official(&dir, "other").is_err());
    }
}
