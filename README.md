# AutoBuilder Studio · Marea Mutante Estudio

Suite de empaquetado y compilación automatizada creada por **Marea Mutante Estudio** para generar salidas instalables y ejecutables independientes del navegador:

## Salidas soportadas (sin depender del navegador web)

1. **Segmento A — Aplicaciones Standalone para PC (`.exe`) y Android (`.apk`)**
   - **Windows PC (`.exe`):** mediante `.github/workflows/build-exe.yml`, inyecta `electron/main.js` y `electron/preload.js` y empaqueta un instalador/ejecutable standalone (`electron-builder`) listo para ejecutarse directamente en Windows sin abrir un navegador web.
   - **Android (`.apk`):** mediante `.github/workflows/build-apk.yml` y Capacitor Android, con firma persistente (`ANDROID_KEYSTORE_BASE64`), versión inicial por defecto `1.0.0`, incremento automático `versionCode +1` e historial independiente por aplicación.

2. **Segmento B — Port Windows 7 SP1 (Módulo aislado con 20 Agentes Especializados)**
   - Analiza ejecutables/librerías (`.exe`, `.dll`) y paquetes `.zip` (incluso de `> 2 GB` hasta `~5 GB` con lectura por bloques `file.slice()` y reintentos automáticos).
   - Aplica ingeniería inversa PE, shims C (`win7_compat_shim.c`), manifiesto Win7 SP1, redirección `.local`, TLS 1.2, puente DXGI/D3D11 y scripts de reparación/sostenimiento.

## Cómo probar la salida ejecutable (.exe) en PC

1. En **AutoBuilder Studio**, activa **Computadora Windows (.exe instalador)** (solo o junto a APK) y ejecuta la compilación vía GitHub Actions (`.github/workflows/build-exe.yml`), o exporta el paquete en **Port Windows 7**.
2. Descarga el artifact `.exe` generado (o descomprime el paquete portable generado).
3. Haz doble clic sobre el instalador `.exe` (o sobre `Lanzar-Win7-Compat.bat` en Windows 7 SP1) para ejecutar la aplicación directamente en escritorio fuera del navegador.
