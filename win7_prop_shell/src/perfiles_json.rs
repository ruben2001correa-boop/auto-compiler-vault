// ============================================================================
// Win7 Bridge v0.1.0 — Módulo perfiles_json.rs (win7_prop_shell)
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use std::env;
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const PERFILES_JSON_PRIMARIA: &str = r"C:\Program Files\Win7Bridge\config\perfiles.json";
const PERFILES_JSON_FALLBACK: &str = r"C:\ProgramData\Win7Bridge\config\perfiles.json";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PerfilProgramaJson {
    pub clave_normalizada: String,
    pub ruta_original: String,
    pub activo: bool,
    pub simular_version: bool,
    pub modo_caja: bool,
    pub heredar_hijos: bool,
    pub reporte_fuerte: bool,
    pub actualizado_en_unix: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DocumentoPerfilesJson {
    pub version: u32,
    pub actualizado_en_unix: u64,
    pub programas: Vec<PerfilProgramaJson>,
}

impl Default for DocumentoPerfilesJson {
    fn default() -> Self {
        Self {
            version: 1,
            actualizado_en_unix: timestamp_unix_actual(),
            programas: Vec::new(),
        }
    }
}

pub fn timestamp_unix_actual() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn normalizar_ruta_exe_json(ruta_exe: &str) -> String {
    let limpia = ruta_exe.trim().trim_matches('"').replace('/', "\\");
    limpia
        .strip_prefix(r"\\?\")
        .unwrap_or(&limpia)
        .trim()
        .to_lowercase()
}

pub fn es_ruta_segura_para_json(ruta_normalizada: &str) -> bool {
    if ruta_normalizada.is_empty() {
        return false;
    }
    if ruta_normalizada == r"c:\windows"
        || ruta_normalizada.starts_with(r"c:\windows\")
        || ruta_normalizada.contains(r"\windows\system32\")
        || ruta_normalizada.contains(r"\windows\syswow64\")
    {
        return false;
    }
    let nombre = Path::new(ruta_normalizada)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    !matches!(
        nombre,
        "ntoskrnl.exe"
            | "ntkrnlpa.exe"
            | "hal.dll"
            | "winload.exe"
            | "winload.efi"
            | "csrss.exe"
            | "winlogon.exe"
            | "lsass.exe"
            | "services.exe"
            | "smss.exe"
            | "dwm.exe"
            | "explorer.exe"
            | "svchost.exe"
            | "wininit.exe"
    ) && !nombre.ends_with(".sys")
}

pub fn rutas_perfiles_json_candidatas() -> Vec<PathBuf> {
    let mut rutas = Vec::new();
    rutas.push(PathBuf::from(PERFILES_JSON_PRIMARIA));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        let p = PathBuf::from(pw64)
            .join("Win7Bridge")
            .join("config")
            .join("perfiles.json");
        if !rutas.contains(&p) {
            rutas.push(p);
        }
    }
    if let Some(pd) = env::var_os("ProgramData") {
        let p = PathBuf::from(pd)
            .join("Win7Bridge")
            .join("config")
            .join("perfiles.json");
        if !rutas.contains(&p) {
            rutas.push(p);
        }
    }
    let fb = PathBuf::from(PERFILES_JSON_FALLBACK);
    if !rutas.contains(&fb) {
        rutas.push(fb);
    }
    rutas
}

fn localizar_archivo_perfiles_existente() -> Option<PathBuf> {
    for ruta in rutas_perfiles_json_candidatas() {
        if ruta.is_file() {
            return Some(ruta);
        }
    }
    None
}

fn json_escapar(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str(r#"\""#),
            '\\' => out.push_str(r"\\"),
            '\n' => out.push_str(r"\n"),
            '\r' => out.push_str(r"\r"),
            '\t' => out.push_str(r"\t"),
            c if (c as u32) < 0x20 => {
                out.push_str(&format!(r"\u{:04x}", c as u32));
            }
            c => out.push(c),
        }
    }
    out
}

fn saltar_espacios(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn parsear_cadena_json(bytes: &[u8], i: usize) -> Option<(String, usize)> {
    if i >= bytes.len() || bytes[i] != b'"' {
        return None;
    }
    let mut idx = i + 1;
    let mut out = String::new();
    while idx < bytes.len() {
        let b = bytes[idx];
        if b == b'"' {
            return Some((out, idx + 1));
        }
        if b == b'\\' {
            idx += 1;
            if idx >= bytes.len() {
                return None;
            }
            match bytes[idx] {
                b'"' => out.push('"'),
                b'\\' => out.push('\\'),
                b'/' => out.push('/'),
                b'b' => out.push('\u{0008}'),
                b'f' => out.push('\u{000c}'),
                b'n' => out.push('\n'),
                b'r' => out.push('\r'),
                b't' => out.push('\t'),
                b'u' => {
                    if idx + 4 >= bytes.len() {
                        return None;
                    }
                    let hex = std::str::from_utf8(&bytes[idx + 1..idx + 5]).ok()?;
                    let code = u16::from_str_radix(hex, 16).ok()?;
                    if let Some(ch) = char::from_u32(code as u32) {
                        out.push(ch);
                    }
                    idx += 4;
                }
                other => out.push(other as char),
            }
            idx += 1;
        } else {
            let s = std::str::from_utf8(&bytes[idx..]).ok()?;
            let ch = s.chars().next()?;
            out.push(ch);
            idx += ch.len_utf8();
        }
    }
    None
}

fn saltar_valor_json(bytes: &[u8], mut i: usize) -> Option<usize> {
    i = saltar_espacios(bytes, i);
    if i >= bytes.len() {
        return None;
    }
    match bytes[i] {
        b'"' => {
            let (_, next) = parsear_cadena_json(bytes, i)?;
            Some(next)
        }
        b'{' | b'[' => {
            let mut depth = 0usize;
            let mut idx = i;
            while idx < bytes.len() {
                match bytes[idx] {
                    b'"' => {
                        let (_, next) = parsear_cadena_json(bytes, idx)?;
                        idx = next;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return Some(idx + 1);
                        }
                    }
                    _ => {}
                }
                idx += 1;
            }
            None
        }
        _ => {
            let mut idx = i;
            while idx < bytes.len()
                && !matches!(bytes[idx], b',' | b'}' | b']' | b' ' | b'\n' | b'\r' | b'\t')
            {
                idx += 1;
            }
            Some(idx)
        }
    }
}

fn parsear_bool_json(bytes: &[u8], mut i: usize) -> Option<(bool, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i..i + 4) == Some(b"true") {
        Some((true, i + 4))
    } else if bytes.get(i..i + 5) == Some(b"false") {
        Some((false, i + 5))
    } else {
        None
    }
}

fn parsear_u64_json(bytes: &[u8], mut i: usize) -> Option<(u64, usize)> {
    i = saltar_espacios(bytes, i);
    let inicio = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == inicio {
        return None;
    }
    let s = std::str::from_utf8(&bytes[inicio..i]).ok()?;
    let val = s.parse::<u64>().ok()?;
    Some((val, i))
}

fn parsear_objeto_perfil(
    bytes: &[u8],
    mut i: usize,
    clave: &str,
) -> Option<(PerfilProgramaJson, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;

    let mut perfil = PerfilProgramaJson {
        clave_normalizada: normalizar_ruta_exe_json(clave),
        ruta_original: clave.to_string(),
        activo: true,
        simular_version: true,
        modo_caja: false,
        heredar_hijos: true,
        reporte_fuerte: false,
        actualizado_en_unix: 0,
    };

    loop {
        i = saltar_espacios(bytes, i);
        if i >= bytes.len() {
            return None;
        }
        if bytes[i] == b'}' {
            return Some((perfil, i + 1));
        }
        let (campo, next_k) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, next_k);
        if bytes.get(i) != Some(&b':') {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);

        match campo.as_str() {
            "ruta_original" => {
                let (v, next) = parsear_cadena_json(bytes, i)?;
                if !v.trim().is_empty() {
                    perfil.ruta_original = v;
                }
                i = next;
            }
            "activo" => {
                let (v, next) = parsear_bool_json(bytes, i)?;
                perfil.activo = v;
                i = next;
            }
            "simular_version" => {
                let (v, next) = parsear_bool_json(bytes, i)?;
                perfil.simular_version = v;
                i = next;
            }
            "modo_caja" => {
                let (v, next) = parsear_bool_json(bytes, i)?;
                perfil.modo_caja = v;
                i = next;
            }
            "heredar_hijos" => {
                let (v, next) = parsear_bool_json(bytes, i)?;
                perfil.heredar_hijos = v;
                i = next;
            }
            "reporte_fuerte" => {
                let (v, next) = parsear_bool_json(bytes, i)?;
                perfil.reporte_fuerte = v;
                i = next;
            }
            "actualizado_en_unix" => {
                let (v, next) = parsear_u64_json(bytes, i)?;
                perfil.actualizado_en_unix = v;
                i = next;
            }
            _ => {
                i = saltar_valor_json(bytes, i)?;
            }
        }

        i = saltar_espacios(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some((perfil, i + 1));
        } else {
            return None;
        }
    }
}

fn parsear_mapa_programas(bytes: &[u8], mut i: usize) -> Option<(Vec<PerfilProgramaJson>, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut lista = Vec::new();

    loop {
        i = saltar_espacios(bytes, i);
        if i >= bytes.len() {
            return None;
        }
        if bytes[i] == b'}' {
            return Some((lista, i + 1));
        }
        let (clave, next_k) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, next_k);
        if bytes.get(i) != Some(&b':') {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);
        let (perfil, next_v) = parsear_objeto_perfil(bytes, i, &clave)?;
        if es_ruta_segura_para_json(&perfil.clave_normalizada) {
            if let Some(pos) = lista
                .iter()
                .position(|p: &PerfilProgramaJson| p.clave_normalizada == perfil.clave_normalizada)
            {
                lista[pos] = perfil;
            } else {
                lista.push(perfil);
            }
        }
        i = saltar_espacios(bytes, next_v);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some((lista, i + 1));
        } else {
            return None;
        }
    }
}

pub fn parsear_documento_perfiles_json(texto: &str) -> Option<DocumentoPerfilesJson> {
    let bytes = texto.trim().as_bytes();
    if bytes.is_empty() {
        return None;
    }
    let mut i = saltar_espacios(bytes, 0);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;

    let mut doc = DocumentoPerfilesJson::default();
    loop {
        i = saltar_espacios(bytes, i);
        if i >= bytes.len() {
            return None;
        }
        if bytes[i] == b'}' {
            return Some(doc);
        }
        let (campo, next_k) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, next_k);
        if bytes.get(i) != Some(&b':') {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);

        match campo.as_str() {
            "version" => {
                let (v, next) = parsear_u64_json(bytes, i)?;
                doc.version = v as u32;
                i = next;
            }
            "actualizado_en_unix" => {
                let (v, next) = parsear_u64_json(bytes, i)?;
                doc.actualizado_en_unix = v;
                i = next;
            }
            "programas" => {
                let (progs, next) = parsear_mapa_programas(bytes, i)?;
                doc.programas = progs;
                i = next;
            }
            _ => {
                i = saltar_valor_json(bytes, i)?;
            }
        }

        i = saltar_espacios(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some(doc);
        } else {
            return None;
        }
    }
}

pub fn serializar_documento_perfiles_json(doc: &DocumentoPerfilesJson) -> String {
    let mut programas = doc.programas.clone();
    programas.sort_by(|a, b| a.clave_normalizada.cmp(&b.clave_normalizada));

    let mut out = String::with_capacity(512 + programas.len() * 240);
    out.push_str("{\n");
    out.push_str(&format!("  \"version\": {},\n", doc.version.max(1)));
    out.push_str(&format!(
        "  \"actualizado_en_unix\": {},\n",
        doc.actualizado_en_unix
    ));
    out.push_str("  \"programas\": {\n");

    for (idx, p) in programas.iter().enumerate() {
        let coma = if idx + 1 < programas.len() { "," } else { "" };
        out.push_str(&format!(
            "    \"{}\": {{\n",
            json_escapar(&p.clave_normalizada)
        ));
        out.push_str(&format!(
            "      \"ruta_original\": \"{}\",\n",
            json_escapar(&p.ruta_original)
        ));
        out.push_str(&format!("      \"activo\": {},\n", p.activo));
        out.push_str(&format!(
            "      \"simular_version\": {},\n",
            p.simular_version
        ));
        out.push_str(&format!("      \"modo_caja\": {},\n", p.modo_caja));
        out.push_str(&format!("      \"heredar_hijos\": {},\n", p.heredar_hijos));
        out.push_str(&format!(
            "      \"reporte_fuerte\": {},\n",
            p.reporte_fuerte
        ));
        out.push_str(&format!(
            "      \"actualizado_en_unix\": {}\n",
            p.actualizado_en_unix
        ));
        out.push_str(&format!("    }}{coma}\n"));
    }

    out.push_str("  }\n}\n");
    out
}

pub fn leer_documento_perfiles_json() -> DocumentoPerfilesJson {
    if let Some(ruta) = localizar_archivo_perfiles_existente() {
        if let Ok(texto) = fs::read_to_string(&ruta) {
            if let Some(doc) = parsear_documento_perfiles_json(&texto) {
                return doc;
            }
        }
    }
    DocumentoPerfilesJson::default()
}

pub fn buscar_perfil_en_json(ruta_exe: &str) -> Option<PerfilProgramaJson> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    if clave.is_empty() {
        return None;
    }
    let doc = leer_documento_perfiles_json();
    doc.programas
        .into_iter()
        .find(|p| p.clave_normalizada == clave)
}

fn escribir_atomico_en_ruta(destino: &Path, contenido: &str) -> Result<(), std::io::Error> {
    let parent = destino.parent().ok_or_else(|| {
        std::io::Error::new(ErrorKind::InvalidInput, "ruta de perfiles.json sin carpeta")
    })?;
    fs::create_dir_all(parent)?;

    let pid = std::process::id();
    let ts = timestamp_unix_actual();
    let tmp = parent.join(format!("perfiles.json.tmp.{pid}.{ts}"));

    {
        let mut f = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&tmp)?;
        f.write_all(contenido.as_bytes())?;
        f.flush()?;
        let _ = f.sync_all();
    }

    let mut ultimo_err = None;
    for intento in 0..4 {
        match fs::rename(&tmp, destino) {
            Ok(()) => return Ok(()),
            Err(e) => {
                ultimo_err = Some(e);
                if intento < 3 {
                    thread::sleep(Duration::from_millis(12));
                }
            }
        }
    }

    let _ = fs::remove_file(&tmp);
    Err(ultimo_err.unwrap_or_else(|| std::io::Error::new(ErrorKind::Other, "fallo rename")))
}

pub fn escribir_documento_perfiles_json(doc: &DocumentoPerfilesJson) -> Result<PathBuf, String> {
    let payload = serializar_documento_perfiles_json(doc);
    let mut ultimo_error = String::from("sin rutas disponibles");

    for destino in rutas_perfiles_json_candidatas() {
        match escribir_atomico_en_ruta(&destino, &payload) {
            Ok(()) => return Ok(destino),
            Err(e) => {
                ultimo_error = format!("{}: {e}", destino.display());
            }
        }
    }

    Err(format!(
        "No se pudo guardar perfiles.json de forma atómica ({ultimo_error})"
    ))
}

pub fn guardar_perfil_en_json(
    ruta_exe: &str,
    activo: bool,
    simular_version: bool,
    modo_caja: bool,
    heredar_hijos: bool,
    reporte_fuerte: bool,
) -> Result<PathBuf, String> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    if !es_ruta_segura_para_json(&clave) {
        return Err("Ruta excluida por seguridad de Windows 7 / kernel.".to_string());
    }

    let ahora = timestamp_unix_actual();
    let mut doc = leer_documento_perfiles_json();
    doc.version = 1;
    doc.actualizado_en_unix = ahora;

    let nuevo = PerfilProgramaJson {
        clave_normalizada: clave.clone(),
        ruta_original: ruta_exe.trim().trim_matches('"').to_string(),
        activo,
        simular_version,
        modo_caja,
        heredar_hijos,
        reporte_fuerte,
        actualizado_en_unix: ahora,
    };

    if let Some(pos) = doc
        .programas
        .iter()
        .position(|p| p.clave_normalizada == clave)
    {
        doc.programas[pos] = nuevo;
    } else {
        doc.programas.push(nuevo);
    }

    escribir_documento_perfiles_json(&doc)
}

pub fn eliminar_perfil_de_json(ruta_exe: &str) -> Result<PathBuf, String> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    let mut doc = leer_documento_perfiles_json();
    let antes = doc.programas.len();
    doc.programas.retain(|p| p.clave_normalizada != clave);
    if doc.programas.len() != antes {
        doc.actualizado_en_unix = timestamp_unix_actual();
        return escribir_documento_perfiles_json(&doc);
    }
    Ok(localizar_archivo_perfiles_existente()
        .unwrap_or_else(|| PathBuf::from(PERFILES_JSON_PRIMARIA)))
}
