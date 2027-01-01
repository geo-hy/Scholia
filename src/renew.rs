//! Puts a new version into the folder of the app on a Mac. The folder itself stays the same one.
//! The Dock and the aliases remember that folder. With another folder in its place, an icon that was kept in the Dock no longer belongs to the app.
use std::ffi::CString;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

/// The folder "Scholia.app" that runs now.
pub fn bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let app = exe.ancestors().nth(3)?;
    (app.extension()? == "app" && exe.strip_prefix(app).ok()?.starts_with("Contents/MacOS")).then(|| app.to_path_buf())
}

/// `packed` is the signed archive of the new version, already checked. If anything fails, the app is as it was.
pub fn contents(app: &Path, packed: &[u8], version: &str) -> Result<(), String> {
    let fail = |e: std::io::Error| e.to_string();
    let here = app.metadata().map_err(fail)?.dev();
    // Both have to be on the same disk, so that they can change places in one step.
    let root = [Some(std::env::temp_dir()), app.parent().map(Path::to_path_buf)].into_iter().flatten().find(|d| d.metadata().is_ok_and(|m| m.dev() == here)).ok_or("no place on the same disk")?;
    let dir = tempfile::Builder::new().prefix("scholia-new").tempdir_in(root).map_err(fail)?;
    tar::Archive::new(flate2::read::GzDecoder::new(packed)).unpack(dir.path()).map_err(fail)?;
    let new = std::fs::read_dir(dir.path()).map_err(fail)?.flatten().map(|f| f.path()).find(|p| p.extension().is_some_and(|e| e == "app")).ok_or("no app in the archive")?.join("Contents");
    let list = std::fs::read_to_string(new.join("Info.plist")).map_err(fail)?;
    let name = std::env::current_exe().map_err(fail)?;
    let program = if cfg!(test) { "scholia".into() } else { name.file_name().unwrap_or_default().to_os_string() };
    if !list.contains(&format!("<string>{version}</string>")) || !new.join("MacOS").join(program).is_file() {
        return Err("the archive is not the version that was asked for".into());
    }
    let c = |p: &Path| CString::new(p.as_os_str().as_bytes()).map_err(|e| e.to_string());
    let (a, b) = (c(&new)?, c(&app.join("Contents"))?);
    // SAFETY: both are valid C strings that live through the call.
    if unsafe { libc::renamex_np(a.as_ptr(), b.as_ptr(), libc::RENAME_SWAP) } != 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    // The system looks at the app again. The old contents go with the temporary folder.
    std::process::Command::new("touch").arg(app).status().ok();
    Ok(())
}

/// Opens the app again once every running copy of it has ended, at most 15 seconds later. The caller ends this one.
/// Two copies at the same time would get two icons in the Dock, and the one that was kept there would belong to the copy that ends.
pub fn reopen(app: &Path, exe: &Path) -> std::io::Result<()> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    const WAIT: &str = r#"n=0; while pgrep -U "$(id -u)" -f "^$2( |\$)" >/dev/null && [ $n -lt 150 ]; do sleep 0.1; n=$((n+1)); done; sleep 0.3; open "$1" || exec "$2""#;
    Command::new("/bin/sh").args(["-c", WAIT, "sh"]).arg(app).arg(exe).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0).spawn().map(|_| ())
}

/// Versions before 0.31.3 opened the new version while the old one still ran. The first start after such an update is done over, before any window shows.
/// `mark` is a file that says that this was done. Returns whether this copy has to end.
pub fn again(dir: &Path, app: &Path, exe: &Path) -> bool {
    let mark = dir.join("reopened");
    dir.is_dir() && !mark.exists() && std::fs::write(&mark, b"").is_ok() && reopen(app, exe).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Opens an app without an icon or a window. Run by hand: cargo test one_copy -- --ignored
    #[test]
    #[ignore]
    fn one_copy_at_a_time() {
        let dir = tempfile::tempdir_in(std::env::temp_dir().canonicalize().unwrap()).unwrap();
        let (app, log) = (dir.path().join("Blind.app"), dir.path().join("log"));
        std::fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        std::fs::write(app.join("Contents/Info.plist"), "<?xml version=\"1.0\"?><plist version=\"1.0\"><dict><key>CFBundleExecutable</key><string>blind</string><key>CFBundleIdentifier</key><string>test.blind</string><key>CFBundlePackageType</key><string>APPL</string><key>LSUIElement</key><true/></dict></plist>").unwrap();
        let c = dir.path().join("b.c");
        std::fs::write(&c, format!("#include <stdio.h>\n#include <unistd.h>\n#include <time.h>\nvoid w(char*s){{FILE*f=fopen(\"{0}\",\"a\");fprintf(f,\"%s %d\\n\",s,getpid());fclose(f);}}int main(){{w(\"start\");sleep(2);w(\"end\");}}", log.display())).unwrap();
        let exe = app.join("Contents/MacOS/blind");
        assert!(std::process::Command::new("cc").arg(&c).arg("-o").arg(&exe).status().unwrap().success());
        let mut old = std::process::Command::new(&exe).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(again(dir.path(), &app, &exe) && !again(dir.path(), &app, &exe));
        old.wait().unwrap();
        std::thread::sleep(std::time::Duration::from_secs(5));
        let said = std::fs::read_to_string(&log).unwrap();
        let what: Vec<_> = said.lines().map(|l| l.split(' ').next().unwrap()).collect();
        assert_eq!(what, ["start", "end", "start", "end"], "{said}");
    }

    #[test]
    fn the_folder_of_the_app_stays() {
        let dir = tempfile::tempdir().unwrap();
        let make = |root: &Path, v: &str| {
            let c = root.join("Scholia.app/Contents");
            std::fs::create_dir_all(c.join("MacOS")).unwrap();
            std::fs::write(c.join("MacOS/scholia"), v).unwrap();
            std::fs::write(c.join("Info.plist"), format!("<string>{v}</string>")).unwrap();
        };
        make(&dir.path().join("old"), "1.0.0");
        make(&dir.path().join("new"), "1.0.1");
        let mut t = tar::Builder::new(flate2::write::GzEncoder::new(vec![], flate2::Compression::fast()));
        t.append_dir_all("Scholia.app", dir.path().join("new/Scholia.app")).unwrap();
        let packed = t.into_inner().unwrap().finish().unwrap();
        let app = dir.path().join("old/Scholia.app");
        let (was, read) = (app.metadata().unwrap().ino(), || std::fs::read_to_string(app.join("Contents/MacOS/scholia")).unwrap());
        assert!(contents(&app, &packed, "1.0.2").is_err() && contents(&app, &packed[..40], "1.0.1").is_err());
        assert_eq!(read(), "1.0.0");
        contents(&app, &packed, "1.0.1").unwrap();
        assert_eq!((read().as_str(), app.metadata().unwrap().ino()), ("1.0.1", was));
    }
}
