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
| Plugin DSH `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | DSH + `dsh-ide-code` API v2 (nuestro fork `feat/extension-api`; ver abajo) | `dsh plugin --profile web add <ruta>\dist\wispkit-dsh-0.1.0.tgz` |

La extensión de VS Code también se publica en [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) con el id `harrrry.wispkit`.

## Requisitos

| Componente | Requisito | Notas |
|---|---|---|
| VS Code | `^1.71.0` | La aceptación GUI real pasó en Windows 1.151.1, 1.137.0 y 1.71.2 (21/21 pasos en cada uno) |
| Node.js / npm | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` | Solo para compilar, probar y ejecutar `npm install -g` de la CLI; el bundle de la CLI es autocontenido |
| .NET | XAML: .NET 10 Windows Desktop | Drawcode (PE/CLI): .NET 10+ |
| DSH | CLI de DSH + `dsh-ide-code` que exponga `ideCode` API v2 | Solo para el plugin `wispkit-dsh`; verificado con DSH 0.3.0-rc.5 y `dsh-ide-code` 1.19.2 (`feat/extension-api`). Nuestro fork añade el flag opcional `auto` en `registerEditableDocument` (los resúmenes incluyen `auto`), `openDocument(path, { providerId })` y `openTextDocument(path, { line?, column? })` (`Promise<boolean>`; convierte una pestaña editable limpia en una pestaña de texto normal y devuelve `false` cuando la pestaña editable está sucia). `selftest-extensions2` de aguas arriba pasa 142 comprobaciones; las claves de capabilities no cambian |

Windows es la plataforma de desarrollo y de verificación completa. Los adaptadores de Linux/macOS están cubiertos por pruebas unitarias/ de contrato con IO inyectado, pero no se ejecutaron en hosts Linux/macOS reales; véase [Limitaciones conocidas](limitations.es.md).

## Compilar los artefactos de publicación

Para compilar todo desde el código fuente usa Git, Node.js **24.24.0** (CI), npm, pnpm **12.4.1** y el **SDK de .NET 10**. El análisis PE/CLI requiere la herramienta de metadatos incluida y .NET 10 o posterior. FlowScope completo requiere binarios de DuckDB para el sistema y la CPU del host. MAT v5 también necesita Python, NumPy y SciPy.

```powershell
npm ci
npm run setup:integrations
npm run compile          # out/integrations, out/node, out/web, out/extension.cjs, out/wispkit.cjs, out/dsh-plugin, out/wispkit-cli
npm run package:all      # compile + VSIX + tarball DSH + tarball CLI → dist/
```

Conserva el directorio `integrations/` del paquete. La compilación contiene archivos específicos de plataforma: los tamaños antiguos no son criterios de publicación.

| Paquete | Ubicación del componente |
|---|---|
| `wispkit-<version>.vsix` | `out/integrations/` |
| `wispkit-cli-<version>.tgz` | `integrations/` |
| `wispkit-dsh-<version>.tgz` | `integrations/` |

Para compilar solo un artefacto usa `npm run package` (VSIX), `npm run package:cli` o `npm run package:dsh`. `npm run verify` ejecuta las verificaciones locales y escribe sus registros en `tests/artifacts/acceptance/after/`.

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

El paquete CLI incluye `wispkit.cjs`, `web/` e `integrations/`. No requiere una copia del repositorio.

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

- `--view` elige el tipo de vista: `treemd | drawcode | flowscope | convert | markdown | mermaid | image | video | html | xaml | readonly | binary | graph3d | subtree | compare | storage`.
- `--root` confina toda lectura/escritura y apertura del sistema (`realpath` + lista blanca de raíz); `--host` solo acepta direcciones de bucle local; cada petición necesita el token de sesión (impreso en la URL o pasado con `--token`).
- Mantén ambos directorios de recursos junto a `wispkit.cjs`.
- **Actualizar**: vuelve a ejecutar `npm install -g .\dist\wispkit-cli-<nueva-versión>.tgz`.
- **Desinstalar**: `npm uninstall -g wispkit-cli`.

## Instalar el plugin DSH (`wispkit-dsh`)

El plugin ya no es solo 3D: mediante la API `ideCode` v2 de `dsh-ide-code` registra 13 proveedores de documentos editables: 11 formatos con apertura por defecto (`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`, `wispkit.mermaid`, `wispkit.image`, `wispkit.video`, `wispkit.html` en iframe con sandbox, `wispkit.xaml`, `wispkit.shellLink`, `wispkit.executable`), `wispkit.readonlyAuto` (respaldo automático para archivos sin formato tras activar el modo global de solo lectura `wispkit.toggleReadOnly`; apagado por defecto) y `wispkit.text` solo explícito (13 registrados), 4 herramientas (`wispkit.convert`, `wispkit.graph3d`, `wispkit.subtree`, `wispkit.compare`), el panel lateral `Wispkit 资源管理` (pestañas 自定义资源管理 / 存储器) y el modal `Wispkit 设置` abierto desde el engranaje de su cabecera o `wispkit.settings.open` (apertura de enlaces en IDE activada por defecto, conmutador global de solo lectura, tema Mermaid, confirmación de borrado, raíces permitidas), y menús contextuales de Explorador/pestaña y comandos alineados con los ids de VS Code. Los enlaces relativos de Markdown/HTML y `vscode://file/...` se abren en el IDE por defecto; Mermaid en Markdown usa la librería incluida, las páginas siguen el tema/idioma de DSH y las terminales usan el lanzador compartido. El Host monta el router HTTP independiente compartido bajo `/wispkit`; las raíces permitidas son el registro de espacios de trabajo de DSH más `WISPKIT_ROOTS` (si no, el `demo/` incluido). Requiere nuestro fork de `dsh-ide-code` con los añadidos de `feat/extension-api` (`auto`, `openDocument(path, { providerId, line, column })`, `openTextDocument`, `theme` en herramientas); un `dsh-ide-code` original sin ellos sigue teniendo las 4 herramientas, el panel de recursos y los menús 3D/`.lnk`/`.exe`; la detección de capacidades solo omite proveedores/comandos/menús editables. Usa el fork de `dsh-ide-code` (`feat/extension-api`) con API v2, `keepAlive` para cambiar de pestaña y `refreshExplorer` para actualizar los archivos generados. Esto no recupera borradores tras reiniciar.

```powershell
npm run compile          # genera out/node, out/web, out/dsh-plugin (host/core.js, host/pure.js, client.js, media/, demo/)
npm run package:dsh      # → dist/wispkit-dsh-0.1.0.tgz

# DSH home aislado para no tocar el perfil en uso
$env:DSH_HOME = "$env:TEMP\dsh-wispkit-home"
dsh plugin --profile web add <ruta-del-repo-dsh-ide-code>          # fork con los añadidos de ideCode v2
dsh plugin --profile web add <repo Wispkit>\dist\wispkit-dsh-0.1.0.tgz

$env:WISPKIT_ROOTS = "<repo Wispkit>\tests\dsh\fixtures"
dsh --profile web --host 127.0.0.1 --port 3101 --no-open
```

Abre la URL que imprime `dsh` y entra al IDE: los archivos Markdown/Mermaid/imagen/vídeo/HTML/XAML/`.lnk`/`.exe` se abren con Wispkit por defecto, `note.txt` sigue en el editor de texto DSH, y la barra de actividades muestra `Wispkit 资源管理` con las pestañas de árbol de recursos y almacenamiento. Los menús contextuales de Explorador/pestaña ofrecen 3D 可视化浏览, 用 Wispkit 打开, 用 DSH 文本编辑器打开, 用 Wispkit 只读打开, 浏览子树, 添加到自定义资源管理 y las acciones de `.lnk`/`.exe`. Rutas, límites de seguridad y notas de actualización/desinstalación en [`packages/wispkit-dsh/README.md`](../packages/wispkit-dsh/README.md).

- **Autoprueba**: `npm run test:dsh` → `24 passed, 0 failed`.
- **Aceptación visible (opcional, Windows)**: `node tools/acceptance/dsh-visible.mjs` → **56/56 pasos** con `DSH_HOME` aislado + `USERPROFILE` temporal + Edge visible + UIA.
- **Desinstalar**: `dsh plugin --profile web remove wispkit-dsh`.

## Verificar una instalación

| Host | Comando | Resultado esperado |
|---|---|---|
| Contenido de paquetes | `node tools/acceptance/check-package.mjs` | VSIX + DSH + CLI: `package-check: OK` |
| Instalación de CLI | `node tools/acceptance/check-cli-install.mjs` | Instala el tarball en un prefijo npm temporal, ejecuta `wispkit --version` / `--help`, arranca `wispkit web`, comprueba que la shell con token da 200 y la URL sin token da 403 |
| VS Code | `code --list-extensions`; recargar y abrir un `.md` | Aparece `harrrry.wispkit`; se abre el editor Markdown de Wispkit; sin error de activación |
| DSH | `npm run test:dsh`; abrir DSH y revisar el panel de Wispkit | Comprueba la apertura de `.tree.md`, `.o` y `.csv`, el editor de texto para `note.txt`, los menús de conversión de archivos y carpetas y los cambios sin guardar al cambiar de pestaña. |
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
| DSH no muestra Wispkit en la paleta/panel | Debe estar instalado `dsh-ide-code` con API `ideCode` v2 en el mismo perfil; revisa `dsh plugin --profile web list` (o el package.json del perfil) y el log de DSH. Si las herramientas/panel aparecen pero los archivos no se abren con Wispkit por defecto, el `dsh-ide-code` instalado carece de los añadidos del fork (`auto`, `openDocument`, `openTextDocument`): instala la compilación del fork `feat/extension-api` |
| La página Web local devuelve 403 | Falta el token de sesión o es incorrecto. Abre la URL completa impresa por `wispkit web` / `wispkit open` (incluye `?token=…`) o pasa `--token` de forma consistente |
| `npm run package:dsh`/`package:cli` no encuentran `dist` | Los scripts crean `dist/` automáticamente; si ejecutas `npm pack` a mano, créalo antes |

## Qué está y qué no está verificado

- **Antes de estas integraciones**: Verificado en este repositorio: compilar los tres artefactos (`npm run package:all`), comprobar su contenido (VSIX 77 archivos / 2,99 MB, CLI 28 archivos / unos 1,5 MB, DSH 38 archivos / unos 1,6 MB), instalación global de la CLI en un prefijo npm temporal limpio (con version/help y una petición real a la Web local), activación real de VS Code GUI en 1.151.1 / 1.137.0 / 1.71.2, aceptación con Edge visible (23/23) y aceptación DSH visible aislada (56/56) en Windows.
- No verificado aquí: publicar en VS Code Marketplace / registro npm desde este repositorio, instalar el plugin DSH fuera de un perfil aislado, otras versiones de DSH o la carcasa Electron, y hosts Linux/macOS reales. Véase [Limitaciones conocidas](limitations.es.md).
