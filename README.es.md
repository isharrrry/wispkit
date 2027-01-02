# Wispkit

[![CI](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/isharrrry/wispkit)](https://github.com/isharrrry/wispkit/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-install-007ACC)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.71-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![Node](https://img.shields.io/badge/Node-%5E22.22.2%20%7C%20%5E24.15%20%7C%20%3E%3D26-339933?logo=nodedotjs&logoColor=white)](docs/installation.es.md#requisitos)
[![Tests](https://img.shields.io/badge/tests-1%2C672%20passing-brightgreen)](docs/test-and-quality.es.md)
[![Docs](https://img.shields.io/badge/docs-EN%20%7C%20ZH--CN%20%7C%20ES-blue)](docs/index.es.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

[English](README.md) | [中文](README.zh-CN.md) | **Español**

> Mejoras de navegación para VS Code. **Nunca parchea VS Code ni modifica ninguno de sus archivos**: doce editores personalizados gestionan TreeMD / Drawcode / FlowScope / Markdown / Mermaid / imágenes / vídeos / HTML / XAML / texto de solo lectura / accesos directos de Windows / ejecutables, más una vista de gestión de recursos personalizada en la barra de actividades, un panel de subárbol en el Explorador y un navegador 3D de gráficos para Markdown y Mermaid.

El host de la extensión es TypeScript puro (`engines.vscode: ^1.71.0`), desarrollado y verificado en Windows. La vista XAML incluye un renderizador .NET framework-dependent y requiere el runtime .NET 10 Windows Desktop.

El mismo repositorio construye además una **herramienta local Web/CLI independiente**: `out/wispkit.cjs` (bin `wispkit`) sirve una interfaz Web local limitada al bucle local, con un banco de trabajo multietiqueta y el Explorador de Wispkit (árbol de recursos personalizado + almacenamiento, alineado con las vistas de VS Code y compartido con el shell Android WebView), mediante `wispkit open <archivo>`, `wispkit web [--root …]` o `wispkit serve <archivo|dir>`, y puede ejecutarse con `node out/wispkit.cjs --help` tras `npm run compile`. Reutiliza el front-end compartido, pero no es la extensión de VS Code: las integraciones del ecosistema de VS Code no están disponibles allí. `npm run package:cli` también lo empaqueta como tarball instalable (`dist/wispkit-cli-0.2.20.tgz`, `npm install -g …`). Un paquete separado en [`packages/wispkit-dsh/`](packages/wispkit-dsh/README.md) (nombre `wispkit-dsh`, README en chino) lleva Wispkit a DSH a través de la API v2 de `dsh-ide-code`: su Host monta las rutas Web independientes compartidas bajo `/wispkit` y su Client abre TreeMD / Drawcode / FlowScope / Markdown / Mermaid/imagen/vídeo/HTML/XAML/`.lnk`/`.exe` con Wispkit por defecto (el texto de solo lectura sigue siendo solo explícito), ofrece las herramientas conversión / 3D / subárbol / comparación, un panel `Wispkit 资源管理` (gestión de recursos personalizada + almacenamiento) y menús contextuales/comandos alineados. Requiere nuestro fork de `dsh-ide-code` (`feat/extension-api`; `auto`, `openDocument`, `openTextDocument`) y reutiliza `.WispkitView/resource-tree.json`. Véanse [Arquitectura → Arquitectura multi-host](docs/architecture.es.md#arquitectura-multi-host), [Vistas e interacción → Interacción del plugin DSH](docs/views-and-interaction.es.md#interacción-del-plugin-dsh-wispkit-dsh) y la [matriz de capacidades por host](docs/architecture.es.md#matriz-de-capacidades-por-host-implementación-y-estado-de-verificación).

## Qué problema resuelve

| Problema | Qué hace Wispkit |
|---|---|
| La vista previa de Markdown es una página muerta de solo lectura | Navegación en árbol + zoom por niveles en la barra de herramientas (50%–300%, Ctrl+rueda) + **búsqueda con Ctrl+F, resaltado y salto a la coincidencia** + menú contextual de medios + edición de drawio en el sitio + **edición del párrafo en el sitio** (edita el párrafo bajo el cursor, sin panel dividido ni otro editor); los documentos grandes (400 KB) llenos de diagramas y tablas se virtualizan para que saltar desde el índice siga siendo ágil |
| Los diagramas Mermaid / árboles ASCII de la documentación son planos y estáticos | **Navegación 3D de gráficos con un clic para Markdown**: clic derecho en `.md` → «Navegación 3D de gráficos», elige un gráfico por lado, rota / desplaza / hace zoom y fusiona grafos mediante nodos con el mismo nombre; las distribuciones «mutex» llevan el nodo central de cada gráfico a extremos opuestos y dejan los nodos de fusión en medio; muestra u oculta los nombres de las aristas y pasa el ratón por una burbuja para leer su comentario; un nodo Mermaid con etiqueta exactamente `void` (el marcador de «el otro lado no se creó») no dibuja burbuja y sus flujos pasan a ser flechas colgantes situadas en posiciones despejadas; si el nombre del nodo es `[texto](ruta de imagen)` y la imagen es válida, la burbuja muestra la imagen (esquinas sobre la esfera) |
| Un archivo `.mmd` es solo código fuente, sin vista gráfica | **Navegación de archivos Mermaid**: doble clic en `.mmd` / `.mermaid` para renderizar el diagrama; clic derecho en el mismo archivo para ver su topología en 3D |
| Ampliar una imagen exige Ctrl+rueda y no se puede arrastrar | La navegación de imágenes cubre PNG / JPG / GIF / BMP / ICO / WebP / AVIF / APNG / SVG y más; zoom con la rueda sin modificadores (anclado al cursor) + desplazamiento manteniendo el botón derecho + doble clic ajustar/100%, y SVG se redibuja como vector al nuevo tamaño para no perder nitidez. HEIF / TIFF / JXL no tienen decodificador en el runtime: muestran el motivo y ofrecen abrir con la aplicación predeterminada del sistema |
| Un archivo de vídeo en VS Code solo es binario | Doble clic en vídeos habituales (MP4 / WebM / MOV / MKV / AVI / WMV / FLV / RMVB…) los reproduce en un `<video>` nativo; los contenedores o códecs no soportados reciben el mismo respaldo de «abrir en el reproductor del sistema» |
| Los enlaces relativos y los `vscode://file/<ruta>:<línea>` de la documentación no abren (o acaban en el navegador del sistema) | Tanto la vista Markdown como la HTML enrutan los enlaces: las rutas relativas se resuelven respecto al documento y `vscode://file` / `#L<línea>` abren **en la ventana actual** en esa línea |
| Quieres ver cómo queda realmente una vista WPF | Fuente XAML y render **lado a lado**; el render se desplaza y amplía; los cambios se guardan en el archivo |
| Solo quieres leer, sin cargar el documento completo | Modo de solo lectura global: lee los primeros N bytes, **no crea ningún `TextDocument`** |
| El Explorador muestra una sola columna de nombres | Panel de subárbol: columnas configurables (tamaño/fecha/tipo/propietario…), área de acciones y herramientas propias |
| Las carpetas de uso frecuente están dispersas y exigen clics cada vez | **Gestión de recursos personalizada**: organízalas con grupos virtuales + carpetas (profundidad arbitraria) en la barra de actividades, con arrastre, importación/exportación y edición directa del JSON |
| La paleta está traducida pero cada página que dibuja la extensión no | **Tres idiomas de interfaz** —inglés, chino simplificado y español— que cubren las páginas además del manifiesto: barras de herramientas, cabeceras de columna, avisos y confirmaciones siguen el idioma de visualización del host, y una traducción ausente recurre a texto legible en vez de mostrar una clave |

## Abrir archivos y generar documentos

Abre el archivo directamente en Wispkit. El panel recibe la ruta elegida sin volver a pedirla.

En el escritorio web independiente, pulsa el nombre del espacio → **Abrir carpeta como espacio de trabajo…**, elige la carpeta y pulsa **Usar como espacio actual**. También puedes hacer clic derecho en una carpeta. Al recargar se conserva la selección y al volver se restauran las pestañas y la ubicación. El cambio no amplía los permisos de `--root` ni de `WISPKIT_EXTRA_ROOTS` ni cambia otras ventanas.

| Archivo o carpeta | Acción |
|---|---|
| `.tree.md` | **TreeMD** — Edita, valida y guarda el árbol seleccionado. Se comprueban los conflictos por cambios externos. |
| `.dll` `.so` `.out` `.a` `.o` | **Drawcode** — Consulta metadatos y relaciones entre módulos. Exporta Drawio, Mermaid, Markdown o JSON. |
| `.csv` `.tsv` `.parquet` `.mat` `.mf4` | **FlowScope** — Grafica campos, filtra filas, consulta estadísticas y exporta una selección. Los gráficos y las tablas siguen el tema claro u oscuro del entorno sin volver a abrir los datos. |
| `.md` `.markdown` `.docx` `.doc` | **Convertir o generar…** → mdbook: Markdown → Word o HTML; Word → Markdown. Extrae un perfil de estilo de DOCX. |
| Carpeta / `book.yaml` / `book.yml` | **Convertir o generar…** → mdbook: Convierte por lotes una carpeta o usa un manifiesto para crear un libro HTML o un DOCX combinado. |
| `.c` `.h` `.cpp` `.hpp` `.cc` `.hh` `.cs` | **Convertir o generar…** → Drawcode: Genera un diagrama `.drawio` a partir de archivos C, C++ o C# o de una carpeta. |

Haz clic derecho en un archivo o una carpeta. En VS Code elige **Convertir documentos o generar un diagrama…**. Se convierte la versión en disco: guarda primero los cambios. Las rutas relativas parten de la raíz del espacio de trabajo.

El análisis PE/CLI requiere la herramienta de metadatos incluida y .NET 10 o posterior. FlowScope completo requiere binarios de DuckDB para el sistema y la CPU del host. MAT v5 también necesita Python, NumPy y SciPy. El modo portátil solo lee CSV/TSV en UTF-8 (máximo 4 MiB, 50.000 filas, 200 columnas y 250.000 celdas).

## Inicio rápido

### Compilar desde el código fuente

Para compilar todo desde el código fuente usa Git, Node.js **24.24.0** (CI), npm, pnpm **12.4.1** y el **SDK de .NET 10**.

```bash
npm ci
npm run setup:integrations
npm run compile        # tsc + esbuild + staging: out/integrations, out/web, out/extension.cjs, out/wispkit.cjs, out/dsh-plugin, out/wispkit-cli
npm run test:integrations
npm test               # compile + vitest
npm run test:e2e       # Web local independiente + Edge del sistema (headless), 11 etapas / 6 capturas
npm run verify
npm run package:all    # construye los tres artefactos de publicación en dist/
```

Consulta el [orden de la CI en Windows](docs/build-and-verify.es.md#ci).

### Instalar un artefacto de publicación

| Host | Artefacto | Instalación |
|---|---|---|
| Extensión de VS Code | `dist/wispkit-0.2.20.vsix` o [Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) | `code --install-extension harrrry.wispkit`, o `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| Web local / CLI independiente | `dist/wispkit-cli-0.2.20.tgz` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz`, luego `wispkit --help` |
| Plugin DSH `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | `dsh plugin --profile web add <ruta>\dist\wispkit-dsh-0.1.0.tgz` (necesita `dsh-ide-code` API v2) |

Requisitos, pasos de verificación, actualización/desinstalación y solución de problemas están en **[Instalación y despliegue](docs/installation.es.md)**. Prueba la herramienta independiente desde el checkout sin instalarla:

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.es.md
node .\out\wispkit.cjs web --root . --open
```

Compila y autoprueba el plugin DSH desde la raíz del repositorio (reutiliza el `node_modules` raíz): `node packages\wispkit-dsh\scripts\build.mjs` y luego `node tests\dsh\selftest.mjs` → `24 passed, 0 failed` (o `npm run compile` para compilar `out/node` primero y preparar `out/dsh-plugin`, incluido `host/core.js`).

La vista XAML distribuye su renderizador como binarios precompilados: `tools/xaml-render/bin/Release/net10.0-windows/` está versionado y se empaqueta en el VSIX como **dependencia de ejecución, no artefacto de compilación**. No lo borres ni lo regeneres para una publicación; solo reconstruye tras cambiar el código del renderizador:

```powershell
cd tools\xaml-render
dotnet build -c Release
```

## Conceptos clave

1. **Editores personalizados, no parches** — La asociación de `*.tree.md` con `wispkit.treemd` tiene prioridad sobre Markdown normal. Para cambiar usa *Reopen Editor With…* o `workbench.editorAssociations`.
2. **El host gestiona las rutas, la webview la interacción** — las URL de recursos dentro de una webview son `vscode-webview://` y **no se pueden revertir a una ruta real**. Por eso el menú contextual de medios informa solo "índice + tipo", y el host relee la ruta y el código fuente del texto Markdown; las imágenes se contrastan además con `alt`. Ver [arquitectura](docs/architecture.es.md).
3. **Renderizar con el pipeline integrado** — la extensión invoca el comando oculto `markdown.api.render`, de modo que los `markdown.markdownItPlugins` de terceros (mermaid, katex) se aplican solos, y luego emite `vscode.markdown.updateContent` sobre `window` para que los scripts de la webview vuelvan a renderizar. Ver [vistas e interacción](docs/views-and-interaction.es.md).
4. **Solo lectura significa "no cargado", no "edición prohibida"** — la vista previa lee solo los primeros N bytes, trunca por líneas, no construye `TextDocument` y nunca carga el archivo completo; un botón flotante "desbloquear edición" cambia al editor nativo. Ver [configuración](docs/configuration.es.md).
5. **Las aserciones deben morder el resultado, no "la regla existe"** — el repositorio ya se quemó con pruebas que validaban "se escribió una regla CSS" mientras el error real pasaba desapercibido; las pruebas actuales prefieren afirmar qué ocurrió después del clic. Ver [compilación y verificación](docs/build-and-verify.es.md).
6. **La navegación 3D analiza la topología; no porta el renderizador de Mermaid** — el host extrae nodos / aristas del Markdown o de un `.mmd` independiente y el front-end dibuja una escena 3D con three.js y su propio diseño. Cambia la paridad de píxeles con los temas de Mermaid por funcionamiento sin conexión (three.js viaja en un bundle local), un diseño testeable y cero CDN. Los materiales están en [`demo/R8-graph3d/`](demo/R8-graph3d/README.md).
7. **La gestión de recursos personalizada es un JSON normal dentro del espacio de trabajo** — los grupos virtuales solo nombran y agrupan y no tienen equivalente en disco; las carpetas se guardan con marcadores `${workspaceFolder}`; cada alta/renombrado/movimiento/borrado se escribe de inmediato en `.WispkitView/resource-tree.json` (archivo temporal hermano + rename), y las ediciones externas se recargan con Actualizar. Ver [vistas e interacción](docs/views-and-interaction.es.md#gestión-de-recursos-personalizada-wispkitresourcetree); los materiales están en [`demo/R9-resource-tree/`](demo/R9-resource-tree/README.md).

## Seguridad

- **Las vistas Markdown y XAML reutilizan la CSP Strict de la vista previa integrada** (`nonce` + `cspSource`, sin `unsafe-inline`), de modo que los scripts de terceros escritos para esa política funcionan sin cambios.
- **La vista HTML usa una CSP relajada** (permite scripts en línea y recursos http(s)) — navegar HTML exige por naturaleza que los scripts de la propia página se ejecuten; el nivel de riesgo es comparable al Simple Browser integrado. **No abras HTML de origen no confiable con ella.** En DSH el proveedor HTML incrusta además la página en un iframe con sandbox sin `allow-same-origin`, de modo que los scripts de la página no pueden usar APIs DSH del mismo origen ni la sesión (el host independiente sigue sirviendo HTML en el mismo origen).
- "Guardar como" de medios y "guardar" de XAML escriben solo en una **ruta que tú elijas**; no se toca nada fuera del archivo destino.

## Documentación

| Para saber sobre | Lee |
|---|---|
| Qué se promete y cómo se juzga cada promesa | [Requisitos y criterios de aceptación](docs/requirements.es.md) |
| Objetivos de calidad, niveles de prueba y sus puntos ciegos, la puerta de integración, clasificación de defectos | [Restricciones de prueba y calidad](docs/test-and-quality.es.md) |
| Núcleo en capas, responsabilidades de módulos, los tres hosts (VS Code, Web/CLI local independiente, plugin DSH), un flujo de datos completo, matriz de capacidades | [Arquitectura](docs/architecture.es.md) |
| Interacción, gestos y contratos de mensajes de las vistas, la gestión de recursos personalizada, el panel de subárbol y la navegación 3D de gráficos; páginas independientes y plugin DSH | [Vistas e interacción](docs/views-and-interaction.es.md) |
| Referencia a nivel de campo de los 19 ajustes, `Wispkit.json`, marcadores de herramientas | [Configuración](docs/configuration.es.md) |
| Instalar, actualizar y resolver problemas de los tres entregables (VSIX / tarball CLI / tarball DSH) | [Instalación y despliegue](docs/installation.es.md) |
| Compilación, pruebas, E2E de Edge independiente, autoprueba del plugin DSH y evidencia DSH real aislada, sondas en máquina real, empaquetado | [Compilación y verificación](docs/build-and-verify.es.md) |
| Usar la herramienta local Web/CLI independiente, el plugin DSH, y qué puede y no puede hacer cada host | [Arquitectura → Arquitectura multi-host](docs/architecture.es.md#arquitectura-multi-host); [`packages/wispkit-dsh/README.md`](packages/wispkit-dsh/README.md) (中文) |
| Lo que no puede hacer y lo que nunca se verificó | [Limitaciones conocidas](docs/limitations.es.md) |
| Cómo se construyó paso a paso y cada tropiezo real | [Notas de desarrollo](docs/development-notes.zh-CN.md) (中文) |
| Contribuir, informar de problemas de seguridad, normas de la comunidad | [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) |

**Regla de documentación**: cada tema en `docs/` existe en inglés, chino y español — **cualquier cambio actualiza los tres en el mismo cambio** (las variantes son traducciones fieles, no resúmenes). Las únicas excepciones son dos registros internos de ingeniería que se mantienen solo en chino: `docs/development-notes.zh-CN.md` y `docs/nodejs-spec-refactor.zh-CN.md` (este último excluido del VSIX). Lo no verificado se etiqueta explícitamente en [Limitaciones conocidas](docs/limitations.es.md) en lugar de presentarse como garantía.

## Mantenimiento de este repositorio

**[Requisitos y criterios de aceptación](docs/requirements.es.md) es la única declaración autorizada de lo que esta extensión promete y de cómo se juzga cada promesa.** Cuando cualquier otro documento lo contradice, gana la página de requisitos y el otro documento es defectuoso.

| Si cambias | También debes actualizar | Porque |
|---|---|---|
| Cualquier comportamiento visible para el usuario | La entrada `R` / `AC` correspondiente en [Requisitos](docs/requirements.es.md) | Los requisitos preceden a la implementación; un documento que va por detrás del comportamiento es un defecto, no una tarea pendiente |
| La interacción o el gesto de cualquier vista | [Vistas e interacción](docs/views-and-interaction.es.md) y el material `demo/R<n>-*/` de esa vista | Un criterio solo vale la pena escribirlo si el siguiente lector puede reproducirlo |
| Cualquier ajuste | [Configuración](docs/configuration.es.md) y cada paquete `package.nls*.json` | Una clave de ajuste es un contrato externo; renombrarla en silencio rompe las configuraciones de los usuarios |
| Un recuento de pruebas, el tamaño del VSIX o cualquier resultado medido | [Restricciones de prueba y calidad](docs/test-and-quality.es.md) **y** [Compilación y verificación](docs/build-and-verify.es.md) | Un número debe venir de un comando realmente ejecutado, nunca de una estimación; la puerta y la cifra viven en dos archivos que deben moverse juntos |
| Cualquier documento | Las variantes en chino y español, **en el mismo cambio** | Un documento en un solo idioma es un defecto por sí mismo |
| Una vista o capacidad nueva | Un número `R` asignado en [Requisitos](docs/requirements.es.md) **primero**, y después la implementación | El número es la identidad del requisito; asignarlo después vuelve retroactiva la correspondencia con el material |
| La capacidad de un host, una página independiente o un registro DSH | La [matriz de capacidades por host](docs/architecture.es.md#matriz-de-capacidades-por-host-implementación-y-estado-de-verificación), la entrada correspondiente de [limitaciones](docs/limitations.es.md) y el registro interno de refactorización | Un estado «completo / básico / no implementado» solo vale la pena escribirlo si nombra la evidencia, y las tres listas no deben divergir |

La tabla de temas de arriba y la del [índice de documentación](docs/index.es.md) también deben revisarse juntas: el índice puede desglosar un tema en filas más finas, pero ningún tema puede aparecer en una tabla y faltar en la otra.

## Compilación y entorno medido

> Las mediciones siguientes son referencias históricas, no resultados ni tamaños de los paquetes con las nuevas integraciones.

| Ítem | Valor |
|---|---|
| Node / npm | `^22.22.2 / ^24.15.0 / >=26` · Windows CI: Node 24.24.0, pnpm 12.4.1, .NET SDK 10 |
| TypeScript | 5.7 |
| esbuild | 0.24 (12 bundles de webview + CJS `out/extension.cjs` + CJS autocontenido `out/wispkit.cjs`; `graph3d` se minifica aparte; copia `out/web/mermaid-lib.js`) |
| Comprobación de tipos | `npm run typecheck` = `tsc --noEmit && tsc -p tsconfig.tests.json` — **0 errores** tanto en `src/` como en `tests/` (medido); `npm run typecheck:tests` es el alias independiente de la segunda mitad y también sale con 0. Los 363 errores históricos de tipos en los fixtures están reparados; el tipado de pruebas ya forma parte de la puerta principal |
| Pruebas | vitest + jsdom, **1.680 pasando**, **146 archivos de prueba**, 0 fallos (unit: application 30/192, adapters 29/180, ui 7/32, composition 2/10, regression 72/1.202; contract 6/64) |
| E2E independiente | `npm run test:e2e` — salida 0, **11 etapas**, **6 capturas actualizadas** en `tests/e2e/artifacts/` (puerto de bucle local aleatorio); el subárbol afirma filas reales (`rows > 0`), el árbol de recursos afirma el ciclo completo `addGroup → rename → export → import → remove`, el tema afirma una respuesta real a `emulateMedia({ colorScheme: 'dark' })`; `/favicon.ico` se responde con 204, el script imprime la lista de URLs con respuesta 404 (ninguna esta vez) y afirma que todo error de consola / página no favicon es 0 |
| Plugin DSH | Autoprueba de `wispkit-dsh` **24 passed / 0 failed** (páginas/raíces compartidas, autenticación DSH y comprobaciones de POST mismo origen, `host/core.js` + `host/pure.js` + todo `media/`, 10 proveedores editables, 3 herramientas, panel de recursos, menús/comandos, uso de API personalizada DSH); aceptación DSH visible aislada + Edge + UIA **56/56 pasos**, cubriendo 10 proveedores, formatos abiertos por defecto, `note.txt` no secuestrado, CRUD de recursos / añadir desde Explorador / almacenamiento, herramientas 3D/subárbol/comparación, menús, volver a texto y reabrir con Wispkit, guardado de edición Markdown por el puente del host, paleta de comandos, recarga y UIA; el registro solo anota el 500 conocido de `open.ensure` de aguas arriba (todos los pasos pasaron, consola del navegador sin errores). Los añadidos de API del fork se verificaron con `selftest-extensions2` de aguas arriba (142 comprobaciones); resumen v2 16/16 + sonda editable 16/16 históricos — lo no automatizado está en limitaciones |
| Bundle 3D | `out/web/graph3d.js`, unos 837 KB (856.982 bytes, incluye three.js, minificado) |
| Idiomas de interfaz | Inglés / chino simplificado / español, **958 claves de mensaje** en cada tabla traducida (conjuntos EN y ES idénticos); paquetes de manifiesto con 92 claves cada uno |
| Lint | eslint 9, **0 errores, 6 avisos** (`curly`, en pruebas) |
| VSIX | **77 archivos de archivo / 2,99 MB** (`npm run package` → `dist/wispkit-0.2.20.vsix`; `docs/` 33, `out/` 27 = `extension.cjs` + `wispkit.cjs` + 25 archivos en `out/web/`, `tools/` 5, `resources/` 1; `packages/`, `media/`, `tests/` y `src/` quedan excluidos) |
| Paquete CLI | **28 archivos / unos 1,5 MB** (`npm run package:cli` → `dist/wispkit-cli-0.2.20.tgz`; `wispkit.cjs` + 25 archivos en `web/` + manifiesto + README; `tools/acceptance/check-cli-install.mjs` verifica la instalación global en un prefijo temporal y el shell/auth de `wispkit web`) |
| Paquete DSH | **38 archivos / unos 1,6 MB** (`npm run package:dsh` → `dist/wispkit-dsh-0.1.0.tgz`; `host/core.js` + `host/pure.js` + `client.js` + todos los recursos `media/` + `demo/` + `xaml-render/` + manifiesto + README) |
| Edge visible independiente | `node tools/acceptance/standalone-visible.mjs` — **23/23** (vídeo/Range, HTML, PNG XAML, guardado `.lnk`, `.exe`, subárbol, UI almacenamiento/árbol de recursos, comparación, auth/UIA, higiene consola/404) |
| VS Code medido | **1.151.1, 1.137.0 y 1.71.2** — la cuarta ronda de aceptación GUI real (`tools/acceptance/vscode-gui.mjs`) pasó **21/21 pasos** en cada una: 9 editores personalizados + 2 vistas, asociaciones de solo lectura e interceptación nativa tras recargar, 13 capturas CDP + instantáneas UIA por edición (`tests/artifacts/acceptance/real-host/vscode-*`); las sondas previas de 1.137.0 se conservan como evidencia histórica |

## Capturas de pantalla

Capturadas de un Extension Development Host real de VS Code 1.137.0, con la carpeta `demo/` incluida en este repositorio.

**Vista Markdown** — render de bloques drawio, tabla de contenidos, botón de edición y la insignia «Wispkit Markdown»:

![Vista Markdown de Wispkit: bloques drawio, tabla de contenidos y botón de edición](docs/images/wispkit-markdown.png)

**Vista XAML** — código resaltado junto al resultado renderizado; la línea de estado indica tipo raíz, tamaño y modo de alojamiento:

![Vista XAML de Wispkit: código resaltado junto al render](docs/images/wispkit-xaml.png)

**Vista de imagen** — zoom con la rueda por defecto (sin Ctrl), arrastre con el botón derecho para desplazar, regla para comprobar la escala:

![Vista de imagen de Wispkit: zoom con rueda y arrastre](docs/images/wispkit-image.png)

**Vista de texto de solo lectura** — solo se carga la cabecera del archivo (64 KB / 800 líneas por defecto); «Desbloquear edición» vuelve al editor nativo:

![Vista de texto de solo lectura: carga parcial con control de desbloqueo](docs/images/wispkit-readonly.png)

**Explorador de subárbol** — varias columnas (nombre / tamaño / tipo / modificación / creación), anchos arrastrables y acciones de archivo para la selección a la derecha. Admite arrastrar y soltar: los archivos soltados preguntan **copiar / mover**, mientras que mantener **Ctrl** al arrastrar una fila dentro del árbol (también entre dos paneles de subárbol) la mueve directamente sin preguntar; el texto / HTML / las imágenes piden un **tipo de almacenamiento y un nombre**; las entradas se pueden arrastrar fuera, al escritorio o al Explorador (los archivos arrastrados desde el sistema funcionan directamente, sin **Shift**):

![Explorador de subárbol: vista multicolumna con grupos de acciones](docs/images/wispkit-subtree.png)

## Comportamiento medido

El primer bloque de filas (hasta la gestión de recursos personalizada) son registros históricos de ventanas reales de VS Code 1.137.0 **antes** de la refactorización de la arquitectura; no se volvieron a ejecutar contra el bundle CJS refactorizado. Las filas siguientes se midieron para los nuevos hosts el 2026-12-26 y en la ronda de paridad del 2026-12-28:

| Verificación | Resultado |
|---|---|
| Menú contextual de medios en Markdown | 4 elementos para imágenes / 3 para mermaid / 4 para drawio; el portapapeles recibe el texto fuente exacto |
| Navegación 3D de gráficos (VS Code 1.137.0 real + revalidación del VSIX empaquetado) | entrada por menú contextual / paleta, reapertura que solo revela, recuento en el título, paneles 15%–85%, fusión y `Esc`, intervalo 0,25×–3×, actualización, restablecer vista, rotar con botón izquierdo / desplazar con derecho / zoom con rueda y adaptación a la ventana: todo pasado; 0 excepciones en el host o el webview |
| Navegación de archivos Mermaid (VS Code 1.137.0 real, host de desarrollo) | Al hacer doble clic en `demo/R8-graph3d/04-standalone.mmd` se abre `wispkit.mermaid` y se renderiza un SVG; el estado muestra `流程图 · 6 节点 · 6 边`; el menú contextual del Explorador contiene «Navegación 3D de gráficos»; Actualizar vuelve a renderizar un SVG; Fuente abre un editor de texto normal junto a la vista previa; al abrir el 3D desde la vista previa se obtiene `订单处理 · 流程图 · 6 节点 / 6 边` |
| Edición de drawio en el sitio | Bloque de código → archivo temporal → al guardar se reubica por contenido y se reescribe byte a byte |
| Renderizado XAML (controles reales de `Common.Resources` con `x:Class` y `Binding`) | **6/6 renderizados**; `Work.xaml` confirmado visualmente como la fila de botones "▶ ⏸ ⏹" |
| XAML de extremo a extremo en la webview | 3 ensamblados descubiertos → `ok:true` → imagen cargada 102×49 → 27 líneas de fuente → 0 violaciones de CSP / 0 errores de script |
| Iconos del subárbol frente al Explorador | Comparación CDP en máquina real de 6 archivos (`.md`/`.json`/`.mjs`) — **todos idénticos**; 3 usaban el genérico `file.svg` antes del arreglo |
| Enter dentro de un párrafo editable | Un Enter se rellena a línea en blanco y renderiza un párrafo nuevo; `Shift+Enter` mantiene el salto suave |
| Navegación de imágenes / vídeo (VS Code 1.137.0 real + sonda CDP) | SVG / WebP / AVIF se decodifican; el zoom de rueda en SVG cambia el tamaño de maquetación (400→440px) sin perder nitidez; HEIC muestra el panel de fallo de decodificación; MP4 carga metadatos a 160×90 / 2s y `currentTime` avanza al reproducir; un MKV corrupto muestra el respaldo de código de error 4; «Copiar ruta» llega al portapapeles; sonda **17/17** |
| Zoom / búsqueda / rendimiento con documentos grandes en Markdown (host de desarrollo real de VS Code 1.137.0 + sonda CDP 12/12) | Un documento de 243 KB con 400 títulos, 100 tablas y 27 diagramas mermaid se virtualiza automáticamente; los 27 diagramas se renderizan correctamente y no son omitidos por la virtualización; el zoom por pasos de la barra y el restablecimiento con Ctrl+0 funcionan; Ctrl+F encuentra 2416 coincidencias mediante la CSS Highlight API (0 `<mark>` en el DOM) y los contadores anterior/siguiente son correctos; un salto lejano desde el índice aterriza dentro de 0,04 px, y dentro de 0,75 px al 200% de zoom |
| Gestión de recursos personalizada (VS Code 1.137.0 real + revalidación del VSIX empaquetado) | Barra de actividades / pistas de árbol vacío, las seis entradas de la barra de título, añadir desde el menú contextual del Explorador, alta/renombrado/movimiento/borrado a profundidad arbitraria, arrastre interno y externo, rechazo de ciclos, apertura del subárbol, aviso al pulsar un grupo virtual, los tres estados de advertencia, conservación del estado al actualizar, avisos de borrado externo, cambio de configuración, actualización tras edición externa, JSON inválido no sobrescrito e importar / exportar / abrir JSON: todo pasado; 0 excepciones en el host o el webview |
| Web local / CLI independiente (Node v24.24.0 + Microsoft Edge del sistema headless, `npm run test:e2e`) | Arranca `out/wispkit.cjs web` en un puerto de bucle local aleatorio; shell + árbol de archivos; título/cuerpo/barra de Markdown; `POST /api/message` `wispkit.save` devuelve `ok: true` y el archivo en disco se reescribe de verdad (nivel API, no clic de UI); imagen `naturalWidth > 0`; texto de solo lectura; canvas 3D creado; biblioteca Mermaid cargada; **tabla del subárbol con filas reales (`rows > 0`)**; **ciclo completo `addGroup → rename → export → import (replace) → remove` del árbol de recursos vía `/api/resource-tree`** (la exportación siguiente ya no contiene el nodo importado, almacén en `<root>/.WispkitView/resource-tree.json`); tema tras `page.emulateMedia({ colorScheme: 'dark' })` leído como `dark`. Salida 0, 11 etapas, 6 capturas actualizadas; la salida incluye `404 URL 列表: (无)` y `控制台非 favicon 错误数: 0` — `/favicon.ico` se responde con 204, cualquier URL con 404 se imprimiría (ninguna aquí) y todo error de consola / página no favicon se afirma como 0. Complementos de la ronda de paridad (no afirmados por este script headless; cubiertos por contrato/unitarias donde aplica): inyección `data-line` en Markdown → edición de párrafos funcional, `wispkit.requestSource`, `wispkit.renderXaml`, `wispkit.binary.openTarget`, `/api/health`, `/api/storage`, `/api/wispkit-view`, montaje `basePath`, `window.__wispkitBridge`, botones/acciones de la página de almacenamiento; Edge visible sigue en **23/23** |
| Endurecimiento de seguridad independiente (21 casos de contrato + revisión de código) | `tests/contract/http/security.test.ts` **21/21**: `delete` con ruta absoluta / `../` rechazado y archivo intacto; nombres de `rename` con `../` o ruta absoluta rechazados; fuentes fuera de raíz de `moveTo` / `drop` / `cut` / `copy` rechazadas; apertura del sistema fuera de raíz rechazada; escribir un `tools.json` dentro de la raíz y enviar una petición de herramienta con `label`/`command` se rechaza y no ejecuta nada; `saveText` a través de un enlace simbólico de archivo dentro de la raíz que apunta fuera se rechaza; `newFile` con objetivo que es enlace simbólico se rechaza; `saveText`/`newFile` dentro de los directorios reservados `.wispkit` o `.WispkitView` se rechazan; un junction/enlace simbólico `.WispkitView` o `.wispkit` se rechaza para escrituras del árbol de recursos y del servicio XAML (`safe-dir.ts`, 403 / `UnsafePath`) sin crear archivos fuera; los directorios/archivos reservados también se rechazan como orígenes de `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop`; `newFile`/`newFolder` crean `root/dir1` y `root/dir1/child` dentro de la raíz; un directorio fuera de la raíz se rechaza; `/view` fuera de raíz rechazado; una imagen de la raíz carga y una de fuera se rechaza; `</script>` e `<img>` escapados en la página Mermaid. Todo origen/destino de `subtree.fileAction`, padres de `saveText`/`newFile`/`newFolder`, `filePath` de `graph3d.refresh`, carpeta de `systemTerminal` y rutas locales de `openExternal`/`copyPathToClipboard` pasan por `realpath` + raíz; los nombres de entrada rechazan separadores/`..`/rutas absolutas/NUL; las escrituras rechazan destinos que sean enlaces simbólicos; `newFile`/`newFolder` rechazan objetivos existentes; cuerpo JSON limitado a 2 MiB → 413; **la ejecución de herramientas propias está deshabilitada en el host independiente** — `wispkit.subtree.tool` devuelve siempre `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no se lee archivo de herramientas ni se lanza proceso |
| Guardado de `.lnk` independiente (prueba de humo en Windows real + `tests/unit/adapters/inbound/http/binary-save.test.ts`, 5 casos) | En Windows el TargetPath de un `.lnk` temporal cambió de `notepad` a `calc` y se leyó de vuelta con éxito. Unitarias: error claro fuera de Windows (`只有 Windows`), rechazo de ruta fuera de la raíz, bytes malformados, éxito en Windows con `ShortcutWriter` recibiendo la edición de la ruta destino, y resultado `info` sin cambios sin invocar al writer. Reutiliza `PowerShellShortcutWriter` / `diffShortcutEdits`; la ruta pasa por la lista blanca `realpath` de la raíz. No es un clic del E2E de navegador; fuera de Windows solo está cubierto por unitarias |
| Plugin DSH `wispkit-dsh` (autoprueba + DSH visible aislado + Edge + UIA, `tests/artifacts/acceptance/real-host/dsh-visible/`) | Autoprueba **24/24** (páginas/raíces compartidas, autenticación DSH y comprobaciones de POST mismo origen, `host/core.js` + `host/pure.js` + todo `media/`, 10 proveedores editables, 3 herramientas, panel de recursos, menús/comandos, uso de API personalizada DSH). Aceptación DSH visible aislada **56/56 pasos** (`tools/acceptance/dsh-visible.mjs`): 8 formatos automáticos + `wispkit.readonlyAuto` + `wispkit.text` explícito registrados (10 proveedores); panel de ajustes con apertura de enlaces en IDE activada por defecto; páginas chinas temáticas a altura completa y Mermaid en Markdown; apertura por defecto de markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe`; `note.txt` no secuestrado; antiguo panel solo-3D eliminado; CRUD de recursos + añadir desde Explorador + `.WispkitView/resource-tree.json`; enumeración de dispositivos de almacenamiento; herramientas 3D/subárbol/comparación; menús de Explorador y pestaña; volver a texto y reabrir con Wispkit; guardado de edición Markdown por el puente del Host DSH; paleta de comandos; recarga; ventana UIA + descendientes. El registro solo anota el 500 conocido de `open.ensure` de aguas arriba; todos los pasos pasaron y la consola del navegador no tuvo errores. El resumen v2 16/16 + sonda editable 16/16 heredados se conservan como historia; atajos nativos de Electron (la forma web no tiene host Electron) e instalación fuera del perfil aislado siguen sin automatizarse |

Ninguna fila es una estimación. Los elementos no verificados, incluido lo que los nuevos hosts no cubren, están en [Limitaciones conocidas](docs/limitations.es.md).

## Limitaciones conocidas (resumen)

1. **Sin sincronización de desplazamiento editor↔vista previa** (sin protocolo de sincronización de desplazamiento); el resaltado del índice no depende de ello, y `data-line` solo se usa para localizar el párrafo que se edita in situ.
2. **Simple Browser no se puede interceptar** — es un webviewPanel creado por comando y nunca entra en la competencia de customEditors.
3. **XAML es una instantánea estática**: sin DataContext, sin manejadores de eventos, sin bucle de mensajes; `App.xaml` y los hosts `BlazorWebView` no tienen contenido visual (un host Blazor en blanco es **correcto**).
4. **La caja de edición de párrafo no tiene resaltado de sintaxis** — es un `<textarea>` simple, cambiando resaltado por alineación con el texto y cero dependencias.
5. **`atime` y los bits de permisos POSIX del subárbol son siempre `-`** — el `FileStat` de VS Code no los expone.
6. **Los temas de iconos basados en fuente (p. ej. Seti) no tienen respaldo** — los iconos del subárbol usan un sprite dibujado por la extensión; solo se analizan los temas basados en SVG.
7. **La navegación 3D es solo topología**: no reproduce temas ni estilos de Mermaid; los tipos de diagrama no admitidos caen en un encadenado por líneas; cada archivo Markdown se limita a 200 elementos y cada gráfico a 600 nodos; requiere WebGL.
8. **Gestión de recursos personalizada**: los grupos virtuales no tienen equivalente en disco; las rutas absolutas fuera del espacio de trabajo dejan de funcionar en otra máquina; no hay vigilancia de archivos, así que las ediciones externas requieren actualizar a mano y gana el último que escribe; los enlaces simbólicos y los enlaces rotos se verificaron en máquina real el 2026-10-26, mientras que el límite de permisos ausentes (en NTFS local el stat sigue funcionando) se documenta en la página de limitaciones; los espacios multitráiz se verificaron en máquina real el 2026-10-26 (véase la página de limitaciones); en cuanto a los sistemas de archivos remotos / virtuales, esta máquina no tiene entorno Remote-SSH / WSL / Dev Containers / Remote Tunnels, así que la escritura atómica solo se comprobó en un recurso compartido SMB de bucle local (véase el punto 13 sin verificar en la página de limitaciones).
9. **HEIF / HEIC y algunos contenedores de vídeo no se pueden decodificar in situ**: la decodificación se delega al runtime Chromium de VS Code; HEIF necesita libheif (varios MB) y TIFF / JXL / MKV / AVI / WMV / FLV / RMVB normalmente no tienen decodificador en el runtime. Siguiendo la regla de «sin dependencias grandes», esos formatos solo obtienen el respaldo de «abrir con la aplicación / reproductor del sistema»; MP4 (H.264/AAC) y WebM (VP8/VP9) sí se reproducen.
10. **El host local Web/CLI independiente es un subconjunto, no un sustituto de VS Code**: las integraciones del ecosistema VS Code (`markdown.api.render` / scripts de vista previa de terceros / drawio, enlaces `vscode://`, comandos de extensión, arrastrar hacia el Explorador, acciones del host guardar como / drawio) no están disponibles; Markdown y Mermaid dentro de Markdown carecen de scripts aportados (las vallas Mermaid se renderizan con la librería incluida; matemáticas, temas de resaltado de código y drawio no se empaquetan); HTML es una página con CSP relajada servida en el mismo origen y sin sandbox de iframe — **abre solo HTML confiable y nunca expongas el token de sesión a contenido no confiable**; la página de solo lectura trunca la vista previa después de leer el archivo; la reescritura de `.lnk` solo funciona en Windows (fuera de Windows devuelve un error claro; la ruta queda confinada por la lista blanca `realpath` de la raíz); XAML solo renderiza en Windows con el renderizador `.NET` incluido; almacenamiento lista dispositivos / puntos de montaje en solo lectura y las páginas de árbol de recursos / almacenamiento son básicas (sin marcadores, avisos de estado de carpeta, arrastre ni vigilancia externa, sin montar/desmontar del SO, y los nuevos botones de barra no se pulsan individualmente en el script visible de 23/23; elementos 35–40). Lo que sí funciona incluye edición de párrafos en línea (inyección `data-line` + `wispkit.requestSource`), re-render XAML vía `wispkit.renderXaml`, `.WispkitView/resource-tree.json` compartido, `/api/health`, `/api/storage`, `/api/wispkit-view`, `basePath` y `window.__wispkitBridge`. Endurecimiento del servidor: cada ruta de acción de archivo, `/view`, `graph3d.refresh`, `systemTerminal`, `wispkit.binary.openTarget` y apertura/copia local pasan por `realpath` + raíz/raíces permitidas (multi-raíz); los nombres de rename/new rechazan separadores / `..` / rutas absolutas / NUL; las escrituras rechazan destinos que sean enlaces simbólicos; los directorios reservados del servidor `.wispkit` y `.WispkitView` rechazan escrituras de archivo del usuario; `newFile` / `newFolder` rechazan objetivos existentes; los cuerpos JSON se limitan a 2 MiB → 413; título y código Mermaid se escapan. **La ejecución de herramientas propias está deshabilitada en el host independiente**: `wispkit.subtree.tool` devuelve siempre `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no se lee archivo de herramientas, no se expanden plantillas y no se lanza ningún proceso (elemento 40).
11. **El plugin DSH está a la paridad con el independiente, con límites propios de DSH**: `wispkit-dsh` monta el router independiente compartido bajo `/wispkit` (autenticación de sesión DSH obligatoria; comprobaciones de mismo origen `Origin`/`Sec-Fetch-Site` en no GET; raíces permitidas de `workspaceRegistry` DSH + `WISPKIT_ROOTS`/`WISPKIT_ROOT` con respaldo `demo/`; comprobaciones realpath multi-raíz; las escrituras reservan `.wispkit` y `.WispkitView`) y registra 13 proveedores de documentos editables: 11 de formato automáticos (`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`, `wispkit.mermaid`, `wispkit.image`, `wispkit.video`, `wispkit.html` en iframe con sandbox sin `allow-same-origin`, `wispkit.xaml`, `wispkit.shellLink`, `wispkit.executable`) + `wispkit.readonlyAuto` (auto, prioridad 50; solo coincide con archivos sin formato tras activar `wispkit.toggleReadOnly`, apagado por defecto) + `wispkit.text` solo explícito, 4 herramientas (`wispkit.convert`, `wispkit.graph3d`, `wispkit.subtree`, `wispkit.compare`), el panel `Wispkit 资源管理` (`自定义资源管理` / `存储器`) y menús `explorerEntry` / `explorerBlank` / `tab` y comandos alineados. Los ajustes viven en la cabecera del panel `Wispkit 资源管理` (botón de engranaje → modal `Wispkit 设置`; `wispkit.settings.open` abre el mismo modal): la apertura de enlaces dentro del IDE está activada por defecto y enruta los enlaces relativos de Markdown/HTML y `vscode://file/...` (con línea) dentro del IDE DSH mediante `wispkit.resolveLink` y `openDocument(path, { line, column })`, con caída al abridor del sistema si se desactiva; el mismo panel alterna el modo global de solo lectura y lista las raíces permitidas. El Markdown de independiente/DSH renderiza los bloques vallados de Mermaid con la librería incluida, las páginas siguen el tema elegido y el idioma de DSH/navegador (interfaz en chino), los iframes de documento/herramienta/panel llenan la altura del host y el panel usa tarjetas de almacenamiento en dos columnas con botones de montajes fuera de raíz deshabilitados y avisos explícitos; las terminales del sistema se lanzan con el adaptador compartido. Requiere nuestro fork de `dsh-ide-code` (`feat/extension-api`; `auto`, `openDocument`, `openTextDocument`; `selftest-extensions2` de aguas arriba 142 comprobaciones); un `dsh-ide-code` original sin `openDocument`/`openTextDocument` sigue teniendo las 4 herramientas, el panel de recursos y los menús 3D/`.lnk`/`.exe`; solo se omiten por detección de capacidades los proveedores/comandos/menús editables. Límites restantes: el sandbox HTML pierde APIs del mismo origen / cookies / localStorage; sin vista previa Markdown de terceros / drawio (las matemáticas, el resaltado de código y los scripts de extensión no se empaquetan); los documentos editables no tienen autoguardado / borrador / sesión / LSP / IA / recarga externa y `openTextDocument` devuelve `false` en pestañas sucias; el árbol de recursos no tiene marcadores / avisos de estado de carpeta / vigilancia externa ni arrastre desde el Explorador DSH; el almacenamiento no tiene montar/desmontar del SO; las herramientas propias siguen deshabilitadas; sin terminal integrada de VS Code / iconos de título de editor / inline / Abrir en VS Code; la vista de ajustes de Wispkit es básica (no es la UI completa de ajustes de VS Code). Autoprueba **24/24**; aceptación DSH visible **56/56** (el registro solo anota el 500 conocido de `open.ensure` de aguas arriba; todos los pasos pasaron y la consola del navegador no tuvo errores); atajos nativos de Electron e instalación fuera del perfil aislado siguen sin automatizarse (elementos 41–42).
12. **Fronteras de verificación**: el VSIX refactorizado se instaló en VS Code real 1.151.1 / 1.137.0 / 1.71.2 y abrió 9 editores personalizados, 2 vistas y el modo de solo lectura (21/21 pasos en cada uno); la aceptación con Edge visible independiente pasó 23/23; el DSH visible aislado pasó 56/56 (véase [Compilación y verificación](docs/build-and-verify.es.md)). Siguen faltando: hosts reales Linux/macOS, algunas interacciones profundas (véanse los elementos no verificados 24–29) y clics individuales en los botones de la barra de almacenamiento independiente. La comprobación de tipos ya no es un hueco: `npm run typecheck` incluye `src/` y `tests/`, ambos con 0 errores.

Los 42 elementos de límites de capacidad y los 29 elementos no verificados están en [Limitaciones conocidas](docs/limitations.es.md).

## Licencia

MIT, ver [LICENSE](LICENSE). Las contribuciones son bienvenidas — véase [CONTRIBUTING.md](CONTRIBUTING.md); los informes de seguridad siguen [SECURITY.md](SECURITY.md); las expectativas de la comunidad están en [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
