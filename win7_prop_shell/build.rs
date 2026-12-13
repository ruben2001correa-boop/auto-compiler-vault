// Win7 Bridge v0.1.0 — María Mutante Estudio — Director: Rubén Correa

fn main() {
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "windows" {
        let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let def_path = std::path::Path::new(&manifest_dir).join("win7_prop_shell.def");
        println!("cargo:rerun-if-changed={}", def_path.display());
        println!("cargo:rustc-cdylib-link-arg=/DEF:{}", def_path.display());
        println!("cargo:rustc-cdylib-link-arg=/SUBSYSTEM:WINDOWS,6.01");

        let mut res = winres::WindowsResource::new();
        res.set("CompanyName", "María Mutante Estudio");
        res.set(
            "LegalCopyright",
            "© 2026 María Mutante Estudio — Director: Rubén Correa",
        );
        res.set("ProductName", "Win7 Bridge");
        res.set(
            "FileDescription",
            "Win7 Bridge Propiedades — Extensión Shell para Windows 7 SP1",
        );
        res.set("ProductVersion", "0.1.0");
        res.set("FileVersion", "0.1.0");
        let _ = res.compile();
    }
}
