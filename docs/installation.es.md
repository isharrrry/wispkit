---
type: Guide
title: Instalación y despliegue
description: Cómo compilar, instalar, verificar, actualizar y desinstalar los tres entregables de Wispkit (extensión de VS Code, CLI independiente y plugin DSH)
tags: [installation, deployment, packaging, cli, vsix, dsh]
status: stable
---

# Instalación y despliegue

[English](installation.md) | [中文](installation.zh-CN.md) | **Español**

> Volver al [README del repositorio](../README.es.md) · [Índice de documentación](index.es.md)

Wispkit produce tres entregables desde un solo repositorio. Comparten el mismo núcleo, pero cada uno se instala por separado:

| Entregable | Artefacto de publicación | Para | Instalación en una línea |
|---|---|---|---|
| Extensión de VS Code | `dist/wispkit-<version>.vsix` | VS Code `^1.71.0` | `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| Web local / CLI independiente | `dist/wispkit-cli-<version>.tgz` | Node `^22.22.2 \|\| ^24.15.0 \|\| >=26` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz` |
| Plugin DSH `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | DSH + `dsh-ide-code` API v2 | `dsh plugin --profile web add <ruta>\dist\wispkit-dsh-0.1.0.tgz` |

La extensión de VS Code también se publica en [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) con el id `harrrry.wispkit`.

## Requisitos

| Componente | Requisito | Notas |
|---|---|---|
| VS Code | `^1.71.0` | La aceptación GUI real pasó en Windows 1.151.1, 1.137.0 y 1.71.2 (21/21 pasos en cada uno) |
| Node.js / npm | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` | Solo para compilar, probar y ejecutar `npm install -g` de la CLI; el bundle de la CLI es autocontenido |
| .NET | runtime .NET 10 Windows Desktop | Solo para el renderizador de la vista XAML; los otros ocho editores no tienen dependencias nativas |
| DSH | CLI de DSH + `dsh-ide-code` que exponga `ideCode` API v2 | Solo para el plugin `wispkit-dsh`; verificado con DSH 0.3.0-rc.5 y `dsh-ide-code` 1.19.2 (`feat/extension-api`) |

Windows es la plataforma de desarrollo y de verificación completa. Los adaptadores de Linux/macOS están cubiertos por pruebas unitarias/ de contrato con IO inyectado, pero no se ejecutaron en hosts Linux/macOS reales; véase [Limitaciones conocidas](limitations.es.md).

## Compilar los artefactos de publicación

Desde un checkout limpio:

```powershell
npm ci
npm run compile          # out/node, out/web, out/extension.cjs, out/wispkit.cjs, out/dsh-plugin, out/wispkit-cli
npm run package:all      # compile + VSIX + tarball DSH + tarball CLI → dist/
```

`npm run package:all` es un alias cómodo de `npm run compile && npm run package && npm run package:dsh && npm run package:cli`. Al terminar, `dist/` contiene exactamente tres archivos:

| Archivo | Archivos dentro | Tamaño (esta versión) |
|---|---|---|
| `wispkit-0.2.20.vsix` | 77 (manifiesto, `out/`, `out/web/`, docs, renderizador XAML) | unos 2,93 MB |
| `wispkit-cli-0.2.20.tgz` | 28 (`wispkit.cjs` + 25 archivos en `web/` + manifiesto + README) | unos 1,5 MB |
| `wispkit-dsh-0.1.0.tgz` | 11 (host/cliente, bundle puro, medios, demo, manifiesto, README) | unos 288 KB |

Para compilar solo un artefacto usa `npm run package` (VSIX), `npm run package:cli` o `npm run package:dsh`. `npm run verify` ejecuta las puertas automáticas (las mismas que CI) y escribe sus registros en `tests/artifacts/acceptance/after/`.

## Instalar la extensión de VS Code

**Desde Marketplace:**

```bash
code --install-extension harrrry.wispkit
```

**Desde un VSIX local** (tras `npm run package`):

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
code --list-extensions | Select-String wispkit    # verificación: imprime harrrry.wispkit
```

Recarga la ventana de VS Code después de instalar o actualizar. Luego abre un `.md`, `.mmd`, `.png`, `.mp4`, `.html`, `.xaml`, `.txt` (con *Reopen Editor With… → Wispkit Read-Only Text*), `.lnk` o `.exe`, o abre el icono de Wispkit en la barra de actividades para el árbol de recursos personalizado y la vista de almacenamiento.

- **Actualizar**: instala el nuevo VSIX con `--force` (o deja que Marketplace actualice) y recarga la ventana.
- **Desinstalar**: `code --uninstall-extension harrrry.wispkit`.
- **Versión**: la compilación anterior es `0.2.20`; sustitúyela si cambiaste la versión en `package.json`.

## Instalar la Web local / CLI independiente

La CLI es un bundle CommonJS autocontenido más un directorio `web/`; no necesita el checkout del repositorio ni `node_modules` en tiempo de ejecución.

**Instalación global desde el tarball:**

```powershell
npm install -g .\dist\wispkit-cli-0.2.20.tgz
wispkit --version        # wispkit 0.2.20
wispkit --help
```

O instala desde un tarball descargado de GitHub Releases:

```powershell
npm install -g .\wispkit-cli-0.2.20.tgz
```

**Probar sin instalación global** (copia preparada dentro del repositorio):

```powershell
npm run build:cli
node .\out\wispkit-cli\wispkit.cjs --help
```

**Uso:**

```powershell
wispkit open .\README.es.md             # inicia el servidor local y abre este archivo en el navegador
wispkit web --root . --port 0 --open    # explora un árbol de directorios (puerto de bucle local aleatorio)
wispkit serve .\docs\architecture.es.md # alias de open
```

- `--view` elige el tipo de vista: `markdown | mermaid | image | video | html | xaml | readonly | binary | graph3d | subtree | compare | storage`.
- `--root` confina toda lectura/escritura y apertura del sistema (`realpath` + lista blanca de raíz); `--host` solo acepta direcciones de bucle local; cada petición necesita el token de sesión (impreso en la URL o pasado con `--token`).
- Mantén `wispkit.cjs` y `web/` juntos: el bundle resuelve sus recursos desde `web/`, junto a sí mismo.
- **Actualizar**: vuelve a ejecutar `npm install -g .\dist\wispkit-cli-<nueva-versión>.tgz`.
- **Desinstalar**: `npm uninstall -g wispkit-cli`.

## Instalar el plugin DSH (`wispkit-dsh`)

El plugin registra la herramienta de solo lectura de grafo 3D, el comando, el panel lateral y el menú contextual del Explorador mediante la API `ideCode` v2 de `dsh-ide-code`.

```powershell
npm run package:dsh      # → dist/wispkit-dsh-0.1.0.tgz

# DSH home aislado para no tocar el perfil en uso
$env:DSH_HOME = "$env:TEMP\dsh-wispkit-home"
dsh plugin --profile web add <ruta-del-repo-dsh-ide-code>          # debe ofrecer el servicio ideCode v2
dsh plugin --profile web add <repo Wispkit>\dist\wispkit-dsh-0.1.0.tgz

$env:WISPKIT_ROOTS = "<repo Wispkit>\tests\dsh\fixtures"
dsh --profile web --host 127.0.0.1 --port 3101 --no-open
```

Abre la URL que imprime `dsh`, entra al IDE y haz clic en la entrada de Wispkit de la barra de actividades (o ejecuta *Abrir grafo 3D de Wispkit* desde la paleta de comandos / menú contextual del Explorador). Rutas, límites de seguridad y notas de actualización/desinstalación en [`packages/wispkit-dsh/README.md`](../packages/wispkit-dsh/README.md).

- **Autoprueba**: `npm run test:dsh` → `23 passed, 0 failed`.
- **Desinstalar**: `dsh plugin --profile web remove wispkit-dsh`.

## Verificar una instalación

| Host | Comando | Resultado esperado |
|---|---|---|
| Contenido de paquetes | `node tools/acceptance/check-package.mjs` | Se comprueban los miembros del VSIX, el tarball DSH de 11 archivos y el tarball CLI de 28; `package-check: OK` |
| Instalación de CLI | `node tools/acceptance/check-cli-install.mjs` | Instala el tarball en un prefijo npm temporal, ejecuta `wispkit --version` / `--help`, arranca `wispkit web`, comprueba que la shell con token da 200 y la URL sin token da 403 |
| VS Code | `code --list-extensions`; recargar y abrir un `.md` | Aparece `harrrry.wispkit`; se abre el editor Markdown de Wispkit; sin error de activación |
| DSH | `npm run test:dsh`; abrir el panel de Wispkit en DSH | Autoprueba 23/23; el panel lista `demo.md` / `demo.mmd`; al pulsar un archivo se abre la herramienta 3D con canvas |
| Puertas automáticas completas | `npm run verify` | compile, typecheck, lint, check:arch, vitest, e2e, docs-check, autoprueba DSH, layout, package, package:dsh, package:cli, package-check y cli-install pasan |

La evidencia de hosts reales (VS Code real 1.151.1 / 1.137.0 / 1.71.2 GUI, Edge visible para el host independiente, DSH visible aislado con UIA de Windows) se genera localmente en `tests/artifacts/acceptance/real-host/` y se documenta con comandos, capturas y límites en [Compilación y verificación](build-and-verify.es.md#aceptación-en-host-real-toolsacceptance-cuarta-ronda). El árbol `tests/artifacts/` se ignora con git por diseño y no forma parte de ningún artefacto de publicación.

## Solución de problemas

| Síntoma | Causa / solución |
|---|---|
| `wispkit : command not found` | El prefijo global de npm no está en `PATH`. Comprueba `npm config get prefix`, añade su directorio bin (en Windows el directorio del prefijo que contiene `wispkit.cmd`; en POSIX `<prefix>/bin`) a `PATH`, o ejecuta directamente `wispkit.cmd` / `wispkit`. Abre una terminal nueva tras instalar |
| PowerShell no carga `wispkit.ps1` | Usa `wispkit.cmd` en PowerShell o `wispkit` en cmd/Git Bash; es el comportamiento estándar de los shims de npm |
| No se reconoce `code` | En VS Code ejecuta *Shell Command: Install 'code' command in PATH*, o llama a `"C:\Program Files\Microsoft VS Code\bin\code.cmd"` con los mismos argumentos |
| VS Code rechaza el VSIX por incompatible | Wispkit requiere VS Code `^1.71.0`; comprueba `code --version`. `--force` solo omite la comprobación de versión, no arregla una instalación rota |
| La vista XAML muestra solo el código | El renderizador XAML necesita Windows y el runtime .NET 10 Windows Desktop; en otras plataformas o sin el runtime se muestra el respaldo documentado de código fuente |
| Guardar `.lnk` dice que solo funciona en Windows | La reescritura de `.lnk` usa el host de scripts de Windows; los hosts no Windows devuelven un error claro por diseño |
| DSH no muestra Wispkit en la paleta/panel | Debe estar instalado `dsh-ide-code` con API `ideCode` v2 en el mismo perfil; revisa `dsh plugin --profile web list` (o el package.json del perfil) y el log de DSH |
| La página Web local devuelve 403 | Falta el token de sesión o es incorrecto. Abre la URL completa impresa por `wispkit web` / `wispkit open` (incluye `?token=…`) o pasa `--token` de forma consistente |
| `npm run package:dsh`/`package:cli` no encuentran `dist` | Los scripts crean `dist/` automáticamente; si ejecutas `npm pack` a mano, créalo antes |

## Qué está y qué no está verificado

- Verificado en este repositorio: compilar los tres artefactos (`npm run package:all`), comprobar su contenido, instalación global de la CLI en un prefijo npm temporal limpio (con version/help y una petición real a la Web local), activación real de VS Code GUI en 1.151.1 / 1.137.0 / 1.71.2, aceptación con Edge visible y aceptación DSH visible aislada en Windows.
- No verificado aquí: publicar en VS Code Marketplace / registro npm desde este repositorio, instalar el plugin DSH fuera de un perfil aislado, otras versiones de DSH o la carcasa Electron, y hosts Linux/macOS reales. Véase [Limitaciones conocidas](limitations.es.md).
