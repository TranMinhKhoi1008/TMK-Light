fn main() {
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        if std::process::Command::new("pkg-config")
            .args(["--exists", "libraw"])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            println!("cargo:rustc-link-lib=raw");
            println!("cargo:rustc-cfg=has_libraw");
        }
    }

    println!("cargo::rustc-check-cfg=cfg(has_libraw)");
    tauri_build::build()
}

