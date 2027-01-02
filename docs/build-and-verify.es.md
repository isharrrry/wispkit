---
type: Guide
title: Compilación y verificación
description: Entorno, los comandos npm, la estructura de pruebas, el bundle 3D, la verificación del Web/CLI local independiente y del plugin DSH, las sondas en máquina real, el empaquetado y la instalación
tags: [build, test, verification, packaging]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# Compilación y verificación

[English](build-and-verify.md) | [中文](build-and-verify.zh-CN.md) | **Español**

## Entorno

| Elemento | Requisito |
|---|---|
| Node.js / npm | **^22.22.2 / ^24.15.0 / >=26** (lo que acepta `jsdom@30`); lo usan tsc, esbuild, vitest y vsce. Esta pasada se midió con Node **v24.24.0** / npm **11.21.3** |
| TypeScript | 5.7 (fijado en `devDependencies`) |
| VS Code | `engines.vscode: ^1.71.0`; la aceptación GUI real de la cuarta ronda instaló el VSIX en **1.151.1, 1.137.0 y 1.71.2** (Windows) y abrió 9 editores personalizados / 2 vistas (21/21 pasos en cada uno — véase «Aceptación en host real» abajo) |
| .NET | solo lo necesita la vista XAML: **runtime .NET 10 Windows Desktop** (el renderizador es framework-dependent) |
| Navegador para E2E | Microsoft Edge del sistema en `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, controlado por `playwright-core` (devDependency, headless) |
| Plataforma | la extensión es multiplataforma; el renderizador XAML y las sondas en máquina real se verificaron en Windows |

## Comandos

```bash
npm install
npm run compile          # borra out/ primero, luego tsc (ESM a out/node/) + esbuild (recursos de navegador en out/web, out/extension.cjs, out/wispkit.cjs) + staging out/dsh-plugin/ (host/core.js, host/pure.js, client.js, media/, demo/)
npm run typecheck        # tsc --noEmit (src) && tsc -p tsconfig.tests.json (tests) — 0 errores cada uno
npm run lint             # eslint . — 0 errores, 6 avisos curly en pruebas (medido en esta pasada)
npm run check:arch       # depcruise src — 0 violaciones (231 módulos, 705 dependencias)
npm test                 # compile primero, luego vitest run
npm run test:e2e         # esbuild, luego tests/e2e/standalone.e2e.mjs (Web local independiente + Edge)
npm run package          # vsce package → dist\wispkit-0.2.20.vsix
node tools/docs-check.mjs  # documentación trilingüe / enlaces / anclas / frontmatter
```

| Comando | Qué hace realmente |
|---|---|
| `compile` | primero elimina el directorio `out/` anterior (`node -e "require('node:fs').rmSync('out',{recursive:true,force:true})"`), de modo que no sobrevivan fragmentos tsc de árboles viejos. Después tres etapas: `tsc -p ./` compila `src` como **ESM** en `out/node` (para pruebas / hosts Node y entradas de compilación DSH); `node esbuild.mjs` emite 12 bundles de webview y recursos estáticos en `out/web`, además de `out/extension.cjs` y `out/wispkit.cjs`; `node packages/wispkit-dsh/scripts/build.mjs` prepara `out/dsh-plugin` (`host/core.js`, `host/pure.js`, `client.js`, todo `media/`, `demo/`, archivos del paquete). **12 bundles de webview** (`markdown` / `mermaid` / `html` / `image` / `video` / `xaml` / `readonly` / `binary` / `graph3d` / `compare` / `subtree` / `standalone`): `iife`, `platform: browser`, `target: es2020`, sin sourcemap; solo `graph3d` activa `minify`. **`out/extension.cjs`**: CJS, `platform: node`, `target: node18`, bundle, `external: ['vscode']`, entrada `src/adapters/inbound/vscode/entry.ts`; `package.json#main` apunta aquí. **`out/wispkit.cjs`**: CJS, `platform: node`, `target: node18`, bundle, entrada `src/main.ts`, con banner `#!/usr/bin/env node`; `markdown-it`, `diff` y `mermaid` se incorporan completos, así que es autocontenido y `package.json#bin.wispkit` apunta aquí. Por último copia `node_modules/mermaid/dist/mermaid.min.js` a `out/web/mermaid-lib.js` para la página `.mmd` independiente |
| `typecheck` | `tsc --noEmit && tsc -p tsconfig.tests.json`. La primera pasada comprueba `src/**` con el `tsconfig.json` raíz (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, NodeNext); la segunda comprueba `tests/**/*.ts` con `tsconfig.tests.json` (hereda la configuración raíz, `noEmit`). **Ambas midieron salida 0**; los errores de tipos en pruebas ahora hacen fallar la puerta principal y la CI |
| `typecheck:tests` | alias independiente de la segunda mitad, `tsc -p tsconfig.tests.json`; medido salida 0. Los errores históricos de tipos estrictos en los fixtures de prueba (objetos `vscode` falsos, etc.; 363 en la instantánea Phase B) se repararon hasta 0; esta comprobación ya está incluida también en `npm run typecheck` |
| `lint` | `eslint .`, configurado en `eslint.config.mjs` (typescript-eslint 9; `src/application/**` y `src/ui/**` conservan las reglas estrictas strictTypeChecked). Medido: salida 0, **0 errores, 6 avisos** (`curly`, en pruebas) |
| `check:arch` | `depcruise src --config .dependency-cruiser.cjs`; falla ante cualquier dirección de dependencia prohibida o dependencia circular. Medido: `✔ no dependency violations found (231 modules, 705 dependencies cruised)` |
| `test` | ejecuta `compile` primero y luego `vitest run`. vitest 3.2.4 ejecuta directamente las fuentes TypeScript de prueba (`tests/**/*.test.ts`), configuración en `vitest.config.ts`: entorno node, `pool: 'forks'`, `globals: true`, `setupFiles: ['./tests/setup.ts']`, idioma base chino simplificado. **Node puro, sin instanciar VS Code** |
| `test:unit`, `test:contract` | subconjuntos: `vitest run tests/unit`, `vitest run tests/contract` |
| `test:e2e` | `node esbuild.mjs && node tests/e2e/standalone.e2e.mjs`: arranca `out/wispkit.cjs web` en un puerto de bucle local aleatorio sobre un directorio temporal de ejemplo y conduce Microsoft Edge del sistema (headless) mediante `playwright-core`. Escribe 7 capturas en `tests/e2e/artifacts/` |
| `package` | `vsce package --baseContentUrl … --baseImagesUrl …`, produce `wispkit-<version>.vsix` |

**Un detalle fácil de pasar por alto**: todas las entradas del front-end — incluidas `media/subtree.js` y `media/standalone.js` — se empaquetan con esbuild en `out/web/*.js` durante `npm run compile` (que vacía `out/` primero) y las páginas solo referencian `out/web/*.js`; no vuelvas a apuntar las páginas a las fuentes de `media/`. Tras editar cualquier entrada del front-end hay que reejecutar `npm run compile` (o `npm run test:e2e`, que ejecuta esbuild antes) o quedará la copia vieja en `out/web/`.

## CI

`.github/workflows/ci.yml` (GitHub Actions) se ejecuta en cada push y pull request sobre `windows-latest`, con los pasos en este orden fijo:

| Paso | Comando |
|---|---|
| 1 | `npm ci` |
| 2 | `npm run lint` |
| 3 | `npm run typecheck` |
| 4 | `npm run check:arch` |
| 5 | `npm run compile` |
| 6 | `npm test` |
| 7 | `npm run docs:check` |
| 8 | `npm run check:layout` |
| 9 | `npm run package:all` |
| 10 | `node tools/acceptance/check-package.mjs` |
| 11 | `node tools/acceptance/check-cli-install.mjs` |

Al empujar un tag, `.github/workflows/release.yml` vuelve a ejecutar las mismas puertas en `windows-latest`, sube los tres artefactos de `dist/` como artifact del workflow y los adjunta a la GitHub Release.

`lint`, `typecheck` y `check:arch` deben ir antes de `test`: `npm test` vuelve a ejecutar `compile` y después `vitest run` directamente sobre las fuentes TypeScript de prueba, así que un error de lint, de tipos o de frontera de dependencias descubierto después parecería un fallo de pruebas. Se usa `npm ci` en vez de `npm install` para que el lockfile comprometido se respete. `test:e2e` no es un paso de CI; el tipado de las pruebas ya se comprueba dentro del paso 3 (`npm run typecheck`).

Node **22.22.2** es la versión mínima soportada y la CI fija exactamente esa. ESLint 9 declara `^20.9.0` y `@vscode/vsce` declara `>=20`, pero `jsdom@30` (y su `undici`) solo acepta `^22.22.2 || ^24.15.0 || >=26`; en Node 20 la ejecución de pruebas muere al cargar jsdom (`Cannot read properties of undefined (reading 'bind')`).

El runner es Windows a propósito: varios contratos de prueba afirman semántica de rutas de Windows (letras de unidad, UNC, separador `\`). Un runner POSIX falla actualmente, aunque la extensión en sí sea multiplataforma.

Para comprobar la ruta negativa de la puerta en local: añade una variable local sin usar bajo `src/` y ejecuta `npm run lint` — debe salir con código distinto de cero antes de que corran `compile` / `test`.

## Estructura de las pruebas

- Marco: **vitest 3.2.4** + **jsdom** (ambos en devDependencies; `mocha`, `@types/mocha` y `.mocharc.json` se han eliminado). Un solo runner para todas las pruebas; sin `node:test` ni modo de doble runner.
- Ubicación y cobertura: en `vitest.config.ts` el `include` es **solo `tests/**/*.test.ts`**. `tests/unit/application/**`, `tests/unit/adapters/**`, `tests/unit/ui/**`, `tests/unit/composition/**` son las pruebas por capa del árbol nuevo; `tests/unit/regression/**` contiene los 72 archivos de regresión migrados de la suite antigua y reorganizados por dominio; `tests/contract/**` contiene los contratos compartidos (router HTTP / contrato del Host DSH / seguridad + tres contratos de sondas de almacenamiento); `tests/helpers/**` y `tests/setup.ts` les dan soporte. `src/test/**` ya no existe y tampoco se ejecuta ninguna salida de prueba de `out/`.
- Carácter: **pruebas de lógica pura y servidores en proceso, sin instanciar VS Code**. Todo lo que toca la API `vscode` vive en adaptadores de entrada / salida detrás de puertos; los modelos y casos de uso de aplicación no importan `vscode`, así que corren directamente en vitest. `tests/helpers` ofrece objetos `vscode` falsos y `tests/setup.ts` fija el idioma base en chino simplificado.
- Actual (medido en esta pasada con `npx vitest run --reporter=json --outputFile=…`): **146 archivos de prueba / 1.680 casos, 146 archivos aprobados, 1.680 aprobados, 0 fallidos, salida 0**.

| Área | Archivos | Casos |
|---|---:|---:|
| `tests/unit/application` (compare, executable, graph3d, markdown, readonly, resource-tree, shared, shell-link, standalone, storage, subtree, xaml) | 30 | 192 |
| `tests/unit/adapters` (inbound cli/http/vscode, outbound storage/system/vscode/xaml/fs) | 29 | 180 |
| `tests/unit/ui` | 7 | 32 |
| `tests/unit/composition` | 2 | 10 |
| `tests/unit/regression` (suite antigua migrada, reorganizada por dominio) | 72 | 1.202 |
| `tests/contract` (`http/router.test.ts` **17** + `http/security.test.ts` **21** + `http/dsh-host.test.ts` **17** + tres contratos de sondas de almacenamiento con 3 cada uno) | 6 | 64 |
| **Total** | **146** | **1.680** |

Nota de migración: la suite antigua de mocha era de 75 archivos / 1.225 casos. 72 archivos se migraron a `tests/unit/regression/**` (1.202 casos tras la limpieza registrada abajo); 3 archivos duplicados (`render`, `shellLinkPolicy`, `shellLinkRewrite`) se retiraron porque las pruebas del árbol nuevo cubren el mismo comportamiento (`tests/unit/application/markdown` / `tests/unit/application/shell-link`, etc.). Se eliminó un contrato Buffer antiguo del shim borrado. No hay nada omitido.

Los cinco casos de `tests/unit/adapters/inbound/http/binary-save.test.ts` cubren el `wispkit.binary.save` independiente: error claro fuera de Windows, rechazo de ruta fuera de la raíz, bytes de acceso directo malformados, éxito en Windows (el `ShortcutWriter` recibe la edición de la ruta de destino) y resultado `info` sin cambios sin llamar al writer. Además, una prueba de humo en máquina real Windows cambió el destino de un `.lnk` temporal de `notepad` a `calc` y lo leyó de vuelta con éxito; el E2E de navegador no ejercita el formulario del acceso directo.

Los 21 casos de contrato de seguridad de `tests/contract/http/security.test.ts` cubren: `delete` con ruta absoluta fuera de la raíz y `delete ../` rechazados con el archivo intacto; nombres de `rename` con `../` o ruta absoluta rechazados; fuentes fuera de la raíz de `moveTo` / `drop` / `cut` / `copy` rechazadas; apertura del sistema fuera de la raíz rechazada; escribir un `tools.json` dentro de la raíz y enviar una petición de herramienta con `label`/`command` sigue rechazándose y no ejecuta nada; `saveText` a través de un enlace simbólico de archivo dentro de la raíz que apunta fuera se rechaza; `newFile` con objetivo que es enlace simbólico se rechaza; `saveText` / `newFile` dentro de los directorios reservados `.wispkit` y `.WispkitView` se rechazan; un junction o enlace simbólico `.WispkitView` / `.wispkit` se rechaza para las escrituras del árbol de recursos y temporales XAML (403 / `UnsafePath`, sin crear nada fuera); los directorios/archivos reservados se rechazan como orígenes de `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop`; `newFile` / `newFolder` crean `root/dir1` y `root/dir1/child` dentro de la raíz; un directorio fuera de la raíz se rechaza; `/view` con archivo fuera de la raíz se rechaza; una imagen dentro de la raíz carga y una fuera se rechaza; `</script>` e `<img>` se escapan en la página Mermaid. Las escrituras también rechazan destinos que sean enlaces simbólicos, `newFile` / `newFolder` rechazan objetivos ya existentes, y el límite de cuerpo JSON de 2 MiB → HTTP 413 está implementado en `router.ts` / `handlers/message.ts`. El E2E de navegador registra la lista de URLs con respuesta 404 (ninguna en esta ejecución) y afirma que todo error de consola / página no favicon es 0.

Adiciones de pruebas de la ronda de paridad: `tests/contract/http/dsh-host.test.ts` (**17 casos**) fija el montaje del Host DSH: health devuelve todas las raíces de `workspaceRegistry`, `WISPKIT_ROOTS` sobrescribe/añade, lectura multi-raíz y rechazo fuera de raíz, páginas Markdown/estáticas/Mermaid/Graph3d con prefijo `/wispkit` y puente/tema DSH, rutas 404/no-prefijo, `wispkit.requestSource`, `wispkit.saveText` y rechazo de directorio reservado, rechazo de escritura de otro origen frente a paso del mismo origen, persistencia del árbol de recursos en `.WispkitView/resource-tree.json` con selección multi-raíz por `root`, resolución del manifiesto WispkitView y confinamiento de raíz del destino `.lnk`. `tests/unit/adapters/inbound/http/message-extras.test.ts` (**9 casos**) cubre `wispkit.requestSource`, la estructura de fallo explícita de `wispkit.renderXaml` sin renderizador, `wispkit.save` / `wispkit.subtree.fileAction newFile` rechazando `.WispkitView`, la aceptación de lista multi-raíz, `wispkit.binary.openTarget` rechazando un no-`.lnk` y los prefijos de recursos/puente/tema con `basePath=/wispkit`. `tests/unit/adapters/inbound/http/markdown-render.test.ts` (9 casos) afirma los atributos `data-line` inyectados y la reescritura `/file` ↔ `<basePath>/file`; `tests/contract/http/router.test.ts` creció a **17** casos, incluidos el GET del árbol de recursos devolviendo `.WispkitView/resource-tree.json` y `/api/health` devolviendo las raíces permitidas.

### Casos por archivo

El desglose por archivo no se duplica aquí. Antes era una tabla mantenida a mano y había derivado a 39 de 62 archivos con varios recuentos obsoletos — exactamente la falla que las reglas de registro de [Pruebas y calidad](test-and-quality.es.md) existen para evitar. Regenéralo cuando lo necesites:

```bash
npm test && npx vitest run --reporter=json --outputFile="$env:TEMP\wispkit-vitest.json"
```

Los totales de [Pruebas y calidad](test-and-quality.es.md) son el contrato; el desglose por archivo es un diagnóstico.

## 3D bundle y sondas de extremo a extremo

| Elemento | Valor |
|---|---|
| Salida | `out/web/graph3d.js` |
| Entrada fuente | `media/graph3d.js` (`import * as THREE`, `OrbitControls` y las fuentes compartidas de graph3d en `src/application/graph3d/**`) |
| Minificación | esbuild `minify: true`; el único bundle de webview minificado |
| Tamaño actual | **856.982 bytes (unos 837 KB)**; three.js domina y el tamaño cambia con el código. Los documentos históricos que decían unos 835 KB se midieron antes de la refactorización |
| Biblioteca Mermaid independiente | `out/web/mermaid-lib.js`, copiada de `node_modules/mermaid/dist/mermaid.min.js`, **2.661.855 bytes**; solo la usa la página `.mmd` independiente |
| Comprobación de empaquetado | el VSIX debe contener `extension/out/web/graph3d.js`, `extension/out/web/mermaid-lib.js`, `extension/out/web/graph3d.css`, `extension/out/extension.cjs` y `extension/out/wispkit.cjs`; no hay fragmentos `out/graph3dProvider.js` ni `out/graph3d/*.js` en el paquete. Compruébalo con `npx vsce ls \| Select-String 'extension.cjs\|wispkit.cjs\|graph3d'` |

Las **sondas 3D de extremo a extremo en máquina real** viven en `tests/artifacts/e2e-graph3d/` (ignorado por `.gitignore`, no se distribuye en el VSIX ni en el paquete npm). Arrancan VS Code 1.137.0 con `--user-data-dir` / `--extensions-dir` aislados y conducen clics derechos, clics y arrastres reales por CDP. Son **evidencia histórica producida antes de la refactorización** y no se volvieron a ejecutar contra el bundle CJS refactorizado en esta pasada:

- Sondas: `probe-entry.mjs`, `probe-layout.mjs`, `probe-toolbar.mjs`, `probe-camera.mjs`, `probe-packaged.mjs`, `probe-packaged-palette.mjs`, `probe-console.mjs`, etc.;
- Resultados: `probe-*.result.json`, `console-errors.json`; capturas `03`–`42`; el relato punto por punto es `detail.md` en el mismo directorio;
- Cobertura: entrada por menú contextual / paleta de comandos, reabrir el mismo archivo solo revela, recuento en el título, selectores izquierdo/derecho, paneles 15%–85%, fusión / `Esc`, control de intervalo, refresco, restablecer vista, rotar con botón izquierdo / desplazar con derecho / zoom con rueda, redimensionado de ventana y revalidación con una instalación aislada del VSIX empaquetado (el paquete previo a la refactorización).

### Suite de extremo a extremo del Web / CLI local independiente

`npm run test:e2e` reconstruye con esbuild y luego ejecuta `tests/e2e/standalone.e2e.mjs`. El script crea un directorio temporal de demostración (`hello.md` con valla mermaid, `pic.png`, `note.txt`, `graph.mmd`), lanza `node out/wispkit.cjs web --root <demo> --port 0 --token e2e-token`, espera la URL de bucle local impresa y conduce Microsoft Edge del sistema (headless, 1280×800) mediante `playwright-core`. Medido en esta repetición contra el código final: **salida 0, `E2E 全部通过 ✓`**, el servicio escucha en un puerto de bucle local aleatorio (en esta repetición: `http://127.0.0.1:<port>/?token=e2e-token`), **7 capturas actualizadas** en `tests/e2e/artifacts/` (`1-shell.png`, `2-files.png`, `2-markdown.png`, `3-image.png`, `4-graph3d.png`, `5-subtree.png`, `6-storage.png`). La salida también contiene `404 URL 列表: (无)` y `控制台非 favicon 错误数: 0`: `page.route` responde HTTP 204 a `/favicon.ico` para evitar ruido del favicon; el script reúne todas las URL con respuesta 404 en `notFoundUrls` y las imprime (ninguna esta vez), reúne `console.error` / `pageerror` en `consoleErrors`, descarta los mensajes cuyo texto contiene `favicon` y afirma que el resto es cero.

| Etapa | Qué afirma realmente el script |
|---:|---|
| 1 | carga el nuevo shell del banco de trabajo (`#wk-app`): pestañas (Explorador de Wispkit / Archivos / Comparar / Ajustes); el Explorador de Wispkit activo por defecto tiene las subpestañas `自定义资源管理` / `存储器`; el título contiene `Wispkit` |
| 2 | la pestaña Archivos carga la lista del espacio con `hello.md` y `pic.png` (la antigua interacción del árbol de archivos se movió a su propia pestaña; el Explorador ya no es un gestor de archivos) |
| 3 | la vista Markdown renderiza el título `验收标题` y el cuerpo `正文`; la barra de herramientas existe |
| 4 | `POST /api/message` con `wispkit.save` directo devuelve `ok: true` y el archivo en disco contiene realmente `已保存的正文` (guardado a nivel de API, no un clic en el editor) |
| 5 | vista de imagen: existe `#wispkit-image` y `naturalWidth > 0` |
| 6 | la vista de solo lectura muestra `hello e2e` dentro de `.wispkit-readonly-text` |
| 7 | vista 3D: aparece `.wispkit-3d-app` y hay al menos un `<canvas>` tras 2,5 s |
| 8 | vista de archivo Mermaid: existe `#wispkit-mmd-stage` y `window.mermaid` está definido |
| 9 | vista de subárbol: aparece `.wispkit-subtree-shell` **y las `.wispkit-subtree-rows` renderizadas tienen hijos reales (`rows > 0`)**; la captura actualizada `5-subtree.png` muestra las filas |
| 10 | árbol de recursos (en la página de almacenamiento): `POST /api/resource-tree` `addGroup` `E2E组` → `GET` confirma → `rename` a `E2E改名` → `GET` confirma → el texto de `export` contiene `E2E改名` → `import` con `mode: "replace"` `导入组` → `GET` confirma → `remove` del nodo importado → `GET` confirma la retirada y una `export` posterior ya no contiene `导入组`; después se toma la captura actualizada `6-storage.png` |
| 11 | cambio de tema: recarga el shell, llama a `page.emulateMedia({ colorScheme: 'dark' })`, espera 300 ms y afirma `document.documentElement.dataset.theme === 'dark'` (respuesta real a prefers-color-scheme) |

También existe `node tests/e2e/resource-manager.e2e.mjs` (fuera de `npm run test:e2e`): `out/wispkit.cjs` real + Edge headless, **18 comprobaciones** sobre el Explorador de Wispkit y la pestaña Archivos de escritorio `/` y Android `/app`: árbol (`${workspaceFolder}`), aviso al pulsar un grupo / carpeta abre la pestaña Árbol, nuevo grupo virtual, añadir carpeta con selector guardada como `${workspaceFolder}/assets`, renombrar / subir / mover a… / eliminar (los archivos del disco se conservan), descarga de exportación, importación reemplazar + combinar, abrir JSON en una pestaña de archivo, dispositivos / montajes con desactivación fuera de raíz, filtro de Archivos / abrir Markdown, vistas de capacidad (Árbol / Comparar / Almacenamiento), cambio de tema, Explorador / Archivos del shell Android a 393px sin desbordamiento horizontal ni errores de consola. Medido esta ronda: **18 passed / 0 failed**; `tools/acceptance/standalone-visible.mjs` (Edge visible) se actualizó al nuevo banco de trabajo (incluidos dispositivos, filas de montaje, alta/baja de grupo) y midió **23/23 passed**.

Lo que el E2E **no** cubre (la evidencia de estas capacidades llega solo al nivel indicado): reproducción de vídeo y UI de Range (Range lo cubren las pruebas de contrato HTTP), el camino feliz de la vista HTML, render XAML o respaldo (el renderizador .NET de Windows se midió aparte — véase la matriz de arquitectura), páginas de propiedades `.lnk` / `.exe` y apertura del sistema, el formulario de guardado de `.lnk` (cubierto por los cinco casos unitarios anteriores más una prueba de humo en máquina real Windows, no por el E2E de navegador), clics de operaciones de archivo del subárbol / terminal del sistema (la ejecución de herramientas propias está deshabilitada en el host independiente, no es solo falta de prueba), lista de dispositivos de almacenamiento, paneles de comparación y UI de diff (el extremo `/api/diff` lo cubren las pruebas de contrato), rutas de rechazo de autenticación / Host / Origin, y los nuevos rechazos de seguridad (escape de raíz, validación de nombres de entrada, escritura en `.wispkit` reservado, escritura por enlace simbólico, rechazo de objetivos existentes, límite de cuerpo de 2 MiB, inyección Mermaid) — cubiertos por pruebas unitarias / de contrato y no por ataques de navegador. El estado completo está en la matriz de capacidades de [Arquitectura](architecture.es.md#matriz-de-capacidades-por-host-implementación-y-estado-de-verificación). Nota: esta lista corresponde al `npm run test:e2e` headless; la línea de Edge visible de la cuarta ronda (`tools/acceptance/standalone-visible.mjs`, 23/23) cubre además reproducción de vídeo/Range, HTML, PNG renderizado de XAML, formulario de guardado `.lnk`, propiedades `.exe`, refresco de subárbol, subfilas de almacenamiento, navegación de comparación y rechazo de autenticación (véase «Aceptación en host real»).

### Plugin DSH (`packages/wispkit-dsh/`, `wispkit-dsh`)

El plugin se construye y comprueba desde la raíz del repositorio Wispkit; reutiliza el esbuild del `node_modules` raíz y no necesita `npm install` aparte. `npm run compile` ejecuta antes `tsc -p ./` (el bundle del Host lee `out/node`) y luego prepara `out/dsh-plugin`:

```powershell
node packages\wispkit-dsh\scripts\build.mjs        # host/core.js + host/pure.js + client.js + media/* + demo/ + archivos del paquete
node tests\dsh\selftest.mjs     # medido: 24 passed, 0 failed (salida 0)
```

La autoprueba cubre el análisis de grafo de `tests/dsh/fixtures/demo.mmd` y `demo.md` (rama de valla), la página graph3d compartida (carga útil / scripts / estilos / selectores de tema), la resolución de raíces permitidas (respaldo `demo/` incluido, espacios inválidos ignorados, `WISPKIT_ROOTS` aplicado y deduplicado), la autorización de peticiones DSH (GET depende de la autenticación DSH, POST del mismo origen pasa, POST de otro origen y `Sec-Fetch-Site: cross-site` se rechazan), los artefactos generados (`host/core.js`, `host/pure.js`, `media/` contiene todos los recursos de página) y el `client.js` construido (envoltura de módulo, inyección `ideCode`, 10 proveedores de documentos editables, herramientas 3D / subárbol / comparación, panel de gestor de recursos + almacenamiento, menús contextuales y comandos, uso de APIs personalizadas DSH). Medido: **24 passed, 0 failed**.

**Evidencia actual en DSH real (ronda de paridad, 2026-12-28)** en `tests/artifacts/acceptance/real-host/dsh-visible/`: `DSH_HOME` aislado + `USERPROFILE` temporal + **Edge visible** + UIA de Windows, nunca el perfil vivo del usuario. El script es `tools/acceptance/dsh-visible.mjs`; medido **56/56 pasos**:

| Artefacto | Resultado |
|---|---|
| `tests/artifacts/acceptance/real-host/dsh-visible/summary.json` | **56 pasos, 56 ok, 0 fallidos**; cubre instalación aislada + declaración de bundles, `apiVersion=2`, registro de 8 formatos automáticos + respaldo de solo lectura global + explícito + panel de ajustes, 3 herramientas, panel `Wispkit 资源管理` + modal `Wispkit 设置`, comandos y menús de Explorador/pestaña, UI real entrando al IDE, apertura por defecto de markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe` con iframes a altura completa (770px), barra en chino y SVG de Mermaid, `note.txt` no abierto automáticamente por Wispkit, antiguo panel solo-3D eliminado, CRUD del árbol de recursos + añadir desde Explorador + JSON en `<workspace>/.WispkitView/resource-tree.json` + aviso por manifiesto ausente, tarjetas de almacenamiento con acciones fuera de raíz deshabilitadas, herramientas 3D/subárbol/comparación (subárbol tematizado legible), enlaces relativos y `vscode://file/` de Markdown/HTML abiertos dentro del IDE, ajuste por defecto, menú de pestaña volver a texto y reabrir con Wispkit, edición de párrafo Markdown guardada por el puente del Host DSH, paleta de comandos + ejecutar, recarga sin pestañas de herramienta obsoletas, UIA ventana + descendientes. El registro solo anota el 500 conocido de aguas arriba `/ide-code/api/open.ensure`; todos los pasos pasaron y la consola del navegador no tuvo errores |
| `tests/artifacts/acceptance/real-host/dsh-visible/summary.txt` | lista legible de pasos y totales (`合计：56 步，56 通过，0 失败`) |
| `tests/artifacts/acceptance/real-host/dsh-visible/*.png`, `uia-window.json` | capturas del flujo y árbol UIA de Windows (`title`, `edgePids`, `topLevel`, `edgeWindows`, `edgeDescendants`) |

**Evidencia histórica**: `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (y el más antiguo `legacy-verify/`): resumen v2 **16/16**, sonda de documento editable de aguas arriba **16/16** (revisión r1 → r2, `dirty=true`, sin autoguardado tras 1200 ms, confirmación al cerrar, centinela en disco sin escribir), confirmación de cierre y capturas; la autoprueba antigua era **23/23** y v1 registró 10 pasos / 9 ok / 1 fallido (`再次 openTool 复用同标签`, superado). Esos directorios están en `.gitignore` pero se conservan en disco como artefactos locales.

Fronteras que no deben leerse como verificadas:

- El plugin registra ahora **10 proveedores de documentos editables** (8 formatos automáticos: markdown, mermaid, image, video, HTML en iframe con sandbox, XAML, `.lnk`, `.exe`; más el respaldo de solo lectura global `wispkit.readonlyAuto` y `wispkit.text` solo explícito) y depende de nuestro fork de `dsh-ide-code` (`feat/extension-api`): `auto` opcional en `registerEditableDocument` (los resúmenes lo incluyen), `openDocument(path, { providerId })` y `openTextDocument(path, { line?, column? })` (`Promise<boolean>`; devuelve `false` en una pestaña editable sucia). `selftest-extensions2` de aguas arriba pasa **142 comprobaciones** y las claves de capabilities no cambian. Un `dsh-ide-code` original sin los añadidos conserva las 3 herramientas, el panel de recursos y los menús 3D/`.lnk`/`.exe`; la detección de capacidades solo omite proveedores/comandos/menús editables.
- La sonda histórica de documento editable pertenece a la **API v2 de `dsh-ide-code` (aguas arriba)** y a su plugin de sonda, no a `wispkit-dsh`; el comportamiento propio de documentos editables de Wispkit lo cubre la ejecución visible 56/56 (formatos abiertos por defecto, `note.txt` no secuestrado, volver a texto y reabrir con Wispkit, guardado de edición Markdown).
- **Sigue sin automatizar / verificar**: atajos nativos de Electron (la forma web no tiene host Electron), instalación fuera del perfil aislado, otras compilaciones DSH; `packages/wispkit-dsh/` no forma parte del VSIX. Las limitaciones DSH restantes (el sandbox HTML pierde APIs del mismo origen, sin autoguardado/borrador/sesión/LSP/IA/recarga externa, sin marcadores/avisos de estado de carpeta/vigilancia externa, sin arrastre desde el Explorador, sin montar/desmontar del SO, sin herramientas propias, sin integraciones exclusivas de VS Code) están en [Limitaciones conocidas](limitations.es.md#41-paridad-del-plugin-dsh-lo-que-el-host-dsh-sigue-sin-poder-hacer).

### Pruebas del árbol de recursos y comprobación del empaquetado

Los nueve archivos de prueba del árbol de recursos suman **94 casos** (ya incluidos en los 1.202 casos de regresión); ahora viven en `tests/unit/regression/resource-tree/` (además de las pruebas por capa en `tests/unit/application/resource-tree`, `tests/unit/ui/resource-tree`, `tests/unit/adapters/...`):

| Archivo de prueba (`tests/unit/regression/resource-tree/…`) | Casos | Cubre |
|---|---:|---|
| `resourceTreeStorage.test.ts` | 19 | resolución de la ubicación de almacenamiento, BOM UTF-8, rutas temporales, éxito de escritura atómica y tres caminos de protección ante fallos |
| `resourceTreeModel.test.ts` | 16 | modelo de nodos, análisis / saneamiento, serialización, reasignación de ids, truncado por exceso de tamaño / profundidad |
| `resourceTreeSystemTerminal.test.ts` | 12 | el menú «abrir en terminal del sistema» por plataforma y su plan de lanzamiento (elevación en Windows, argv de macOS / Linux) |
| `resourceTreeExplorerSelection.test.ts` | 11 | normalización de argumentos de comando para el menú contextual del Explorador y plan de alta por lotes de una selección múltiple |
| `resourceTreeFolderStateCache.test.ts` | 9 | caché de estado de carpetas: TTL, invalidación, tope LRU, límite de concurrencia y deduplicación de peticiones |
| `resourceTreePresentation.test.ts` | 9 | estado de carpeta, texto de descripción / tooltip, comandos de clic de grupo y carpeta |
| `resourceTreePaths.test.ts` | 8 | `${workspaceFolder}` / por nombre / por índice, rutas absolutas fuera del espacio de trabajo, manejo de mayúsculas |
| `resourceTreeProviderContract.test.ts` | 5 | contrato de IO del estado de carpetas: `getTreeItem` cacheado, precarga asíncrona, comandos registrados |
| `resourceTreeTransfer.test.ts` | 5 | planificación de importación, rechazo de archivos inválidos, resumen de avisos, ida y vuelta exportar / importar |
| **Total** | **94** | |

Las sondas de extremo a extremo en máquina real viven en `tests/artifacts/e2e-resource-tree/` (ignorado por `.gitignore`, no se distribuye en el VSIX): `probe-final.mjs` (60 puntos de control), `probe-focused.mjs` (arrastre interno / detección de ciclos / subárbol) y `probe-persistence.mjs` (32 puntos de control). Cubren la barra de actividades y las pistas de árbol vacío, las seis entradas de la barra de título, añadir desde el menú contextual del Explorador, alta/renombrado/movimiento/borrado a profundidad arbitraria, arrastre interno y externo, rechazo de ciclos, apertura del panel de subárbol, aviso al pulsar un grupo virtual, los tres estados de advertencia, conservación del estado al refrescar, avisos de borrado externo, cambio de configuración, refresco tras edición externa, JSON inválido no sobrescrito, importar / exportar / abrir JSON y protección ante fallos de escritura atómica, con 0 errores; capturas 01–32. Estas sondas son evidencia histórica de la compilación previa a la refactorización. Los espacios multitráiz se verificaron en máquina real el 2026-10-26 (sondas en `tests/artifacts/e2e-resource-tree-multiroot/`; véase el elemento 12 de limitaciones). Hueco conocido restante: bajo Session 0 los selectores nativos de archivos se verificaron con dobles de la API del host de extensiones (la ruta de comando y las escrituras en disco siguen usando el código real).

**Comprobación de empaquetado**: el VSIX ya no contiene `extension/out/resourceTreeProvider.js` ni `extension/out/resourceTree/*.js`; el código del árbol de recursos está incorporado en `extension/out/extension.cjs`. Verifica que `extension/out/` contiene en el nivel superior solo `extension.cjs`, `wispkit.cjs` y `web/` (25 archivos de navegador/estáticos; sin fragmentos `out/node` ni el directorio DSH preparado), y que el `extension/package.json` desempaquetado todavía declara la vista `wispkit.resourceTree`, los 13 comandos `wispkit.resourceTree.*` y el evento de activación `onView:wispkit.resourceTree`:

```powershell
npx vsce ls | Select-String 'out/extension.cjs|out/wispkit.cjs'
```

`demo/**` sigue excluido por `.vscodeignore`, así que los materiales de `demo/R9-resource-tree` no se distribuyen con la extensión.

## Extensión de autoprueba en máquina real (`archive/selftest`)

`archive/selftest` no es un directorio de scripts sino una **extensión temporal de autoprueba** (`wispkit-selftest`, `private: true`, **no se distribuye en el VSIX**):

- `activationEvents: ["*"]`; ejecuta sus sondas nada más activarse.
- **Comprobaciones de render**: llama directamente a `markdown.api.render` y afirma el tipo de retorno, la longitud y si contiene `class="mermaid"` / `class="mxgraph"` / enlaces `command:`.
- **Sondas de página**: para las vistas `wispkit.markdown` / `wispkit.image` / `wispkit.html` inyecta un `<script>` con nonce antes de `</head>` e informa resultados un rato después de `load` (sondas de layout y tema).
- **Configurable**: las variables de entorno `WISPKIT_SELFTEST_FIXTURE` / `WISPKIT_SELFTEST_IMAGE` / `WISPKIT_SELFTEST_HTML` eligen los fixtures, y `WISPKIT_SELFTEST_PROBE_MS` controla la espera (10000 ms por defecto, margen para diagramas mermaid / drawio grandes).

Cubre el punto ciego de las pruebas unitarias: **render real dentro de la webview, si la CSP deja pasar las cosas y si los scripts de terceros se ejecutan de verdad**. La herramienta apunta a las salidas CJS previas a la refactorización, está archivada en `archive/selftest/` y excluida del VSIX; las rutas antiguas que menciona son históricas y ya no aplican a las salidas ESM actuales. **El punto de entrada actual de aceptación en host real es `tools/acceptance/`** (sección siguiente).

## Aceptación en host real (`tools/acceptance/`, cuarta ronda)

`tools/acceptance/` es el punto de entrada reutilizable de aceptación añadido por la cuarta ronda (diseño final); la evidencia queda bajo `tests/artifacts/acceptance/<fase>/` (gitignored): `before/` es la línea base de puertas previa al movimiento, `after/` las puertas posteriores y `real-host/` la evidencia de máquina real de los tres hosts.

| Entrada | Comando | Medido en esta ronda |
|---|---|---|
| Puertas automáticas | `npm run verify` (igual que `node tools/acceptance/run-gates.mjs after`) | 14/14 en verde: compile, typecheck, lint (0 error / 6 avisos existentes), check:arch (231 módulos / 705 dependencias), vitest (**146 archivos / 1.680 casos**), test:e2e (11 etapas), docs-check (**29 docs / 9 temas × 3 idiomas**), tests/dsh/selftest (24/24), check-layout, package (**77 archivos / 2,99 MB** VSIX), package:dsh (**38 archivos / unos 1,6 MB**), package:cli (**28 archivos / unos 1,5 MB** tarball CLI), package-check, cli-install (instalación global en prefijo temporal + smoke de `wispkit web` shell/auth); registros en `tests/artifacts/acceptance/after/` |
| VS Code GUI real | `node tools/acceptance/vscode-gui.mjs --edition all` | **21/21 pasos en 1.151.1 / 1.137.0 / 1.71.2**: perfiles aislados `--user-data-dir` / `--extensions-dir`, VSIX + extensión conductora; los 9 editores personalizados (markdown, mermaid, image, video, html, xaml, shellLink, executable, text) y las 2 vistas (árbol de recursos / almacenamiento) abren y renderizan; `wispkit.subtree.open` abre su panel; el modo de solo lectura escribe `workbench.editorAssociations` y tras recargar `vscode.open` es interceptado por `wispkit.text`. Evidencia: 13 capturas CDP por edición, `probe-result*.json`, `report.json`, `uia-views.json` / `uia-markdown.json` / `uia-readonly-intercept.json` (árbol UIA de Windows). 1.71.2 usa el modo raw CDP porque `connectOverCDP` de Playwright no soporta su Electron, así que solo tiene capturas raw CDP + DOM del marco principal, UIA expone solo nodos de nivel ventana y su Mermaid 2D degrada a código fuente (con aviso en la página) al no existir la extensión integrada de vista previa |
| Edge visible independiente | `node tools/acceptance/standalone-visible.mjs` | **23/23**: Edge visible del sistema (no headless): metadatos de vídeo + Range 206 + reproducción silenciada, script inline HTML, PNG renderizado de XAML, clic real en el formulario `.lnk` que guarda en disco, página de propiedades `.exe` de solo lectura, filas reales de subárbol + refresco, dispositivos de almacenamiento con subfilas de montaje/info, ida y vuelta de la UI del árbol de recursos, doble panel de comparación + navegación por ruta escrita, rechazo de autenticación y de otro origen, UIA ve la ventana de Edge, 0 errores de consola / 0 respuestas 404. Evidencia: 14 capturas, `summary.json`, `uia-window.json`, `api-diff.json` en `tests/artifacts/acceptance/real-host/standalone-visible/`. La ronda de paridad no cambió este script; los nuevos botones de la barra de almacenamiento no se pulsan individualmente en él |
| Ventana DSH visible + UIA | `node tools/acceptance/dsh-visible.mjs` | **56/56**: `DSH_HOME` aislado + `USERPROFILE` temporal, la UI real entra al IDE; 10 proveedores, 3 herramientas, paneles `Wispkit 资源管理` + `Wispkit 设置`, comandos/menús; apertura por defecto de markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe` (iframes a altura completa, tema e interfaz china, SVG de Mermaid); `note.txt` no secuestrado; CRUD del árbol de recursos + añadir desde Explorador + `.WispkitView/resource-tree.json` + aviso por manifiesto ausente; tarjetas de almacenamiento y acciones fuera de raíz deshabilitadas; herramientas 3D/subárbol/comparación; enlaces relativos y `vscode://file/` de Markdown/HTML abiertos dentro del IDE; ajuste de enlaces en IDE activado por defecto; menús contextuales de Explorador/pestaña; volver a texto y reabrir con Wispkit; guardado de edición Markdown por el puente del Host DSH; paleta de comandos; recarga; UIA ventana + descendientes. Evidencia: `summary.json` (56 pasos / 56 ok), capturas, `uia-window.json` en `tests/artifacts/acceptance/real-host/dsh-visible/`. El registro solo anota el 500 conocido de aguas arriba `open.ensure`; todos los pasos pasaron y la consola del navegador no tuvo errores |

La aceptación en host real encontró y corrigió cuatro defectos del host independiente en la 4.ª ronda (véase el registro interno §6.8): puente de página después de los scripts de runtime y sobrescritura de `msg.path` (`view.ts`), CSP de la página binaria sin `connect-src 'self'`, tipos de hijos de almacenamiento que no coincidían con el modelo, y falta de `navigate/up/refresh` en comparación con el panel derecho fuera de la lista blanca; la revisión de código añadió además: `compare.read` en subdirectorios no reescribe la raíz del panel, el puente de la vista HTML queda antes de los scripts de head del usuario y de su meta CSP, la página de solo lectura independiente ya no pinta un botón de desbloqueo muerto, y las filas de subárbol usan el directorio padre en `parentPath`; se añadieron pruebas de regresión en `tests/unit/adapters/inbound/http/view-shell.test.ts` (7 casos). La **ronda de paridad (2026-12-28)** montó el router independiente compartido en DSH bajo `/wispkit`, unificó la ruta del árbol de recursos en `.WispkitView/resource-tree.json`, añadió panel/proveedores/menús/comandos DSH y complementos independientes (`/api/health`, `/api/storage`, `/api/wispkit-view`, `ensure`, `basePath`, `requestSource`, `renderXaml`, `binary.openTarget`, inyección `data-line` en Markdown, sandbox HTML); la cobertura nueva incluye `tests/contract/http/dsh-host.test.ts` (17), `tests/unit/adapters/inbound/http/message-extras.test.ts` (9) y las suites router/markdown-render ampliadas. Fronteras restantes: sin host real Linux / macOS, interacciones profundas de VS Code (editar-guardar, drawio, arrastrar y soltar) no ejercitadas una a una, la forma web de DSH no tiene atajos nativos de Electron, el HTML de DSH corre en un sandbox sin APIs del mismo origen, y el árbol de recursos independiente / DSH sigue sin marcadores, avisos de estado de carpeta ni vigilancia de ediciones externas. Estas líneas de aceptación no sustituyen las puertas diarias `tests/unit`, `tests/contract` y `tests/e2e`.

**Revisión visual de la cuarta ronda** (las 64 capturas revisadas una a una junto con UIA/JSON) confirma que las pantallas principales se renderizan de verdad en los tres hosts, sin páginas negras/de error ni capturas duplicadas. Observaciones no bloqueantes registradas: 1.71.2 carece de extensión integrada de vista previa Mermaid, así que `.mmd` degrada a código fuente con aviso en la propia app y Mermaid en Markdown se ve como bloque de código, y su UIA solo expone nodos de nivel ventana (la evidencia de contenido se apoya en capturas raw CDP); la vista 2D `.mmd` de VS Code renderiza bien el ejemplo `graph TD; A-->B; B-->C;` aunque la insignia dice `Flowchart · 0 nodes` (el ejemplo en una línea con punto y coma no lo reconoce el parser propio de Wispkit y no afecta al render Mermaid de VS Code); en el host independiente, tras guardar `.lnk` la barra de estado y el disco se actualizan pero la cabecera necesita recargar la página; la comparación independiente muestra el mismo directorio en ambos paneles cuando la raíz izquierda coincide con la raíz permitida; en DSH el `open.ensure` de aguas arriba devuelve 500 ocasionalmente en la página de inicio (no bloquea), el grafo 3D de demostración solapa etiquetas de nodos y el campo de ruta tiene poco contraste en tema claro; hay mezcla de chino/inglés entre hosts.

## Renderizador XAML (`tools/xaml-render`)

Proyecto .NET separado cuya salida se distribuye en el VSIX:

```powershell
cd tools\xaml-render
dotnet build -c Release
```

- **framework-dependent** (unos cientos de KB); necesita el runtime .NET 10 Windows Desktop en ejecución.
- La extensión y el renderizador están separados por una **frontera de proceso**; el contrato está congelado como:
  ```text
  <renderer> render <in.xaml> <out.png> [--assembly <dll>]...
  ```
- La estrategia de render y la cobertura están documentadas en [xaml-render/README.md](../tools/xaml-render/README.md) y [results-real.md](../tools/xaml-render/results-real.md).
- Si cambias el renderizador debes volver a ejecutar `dotnet build -c Release` antes de empaquetar; si no, el VSIX sigue llevando el binario viejo. El host independiente busca `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` relativo a su directorio de trabajo y renderiza con el mismo contrato de proceso.

## Empaquetado e instalación

```bash
npm run package
```

> **El script de empaquetado reescribe los enlaces relativos a URL absolutas de GitHub**: los README trilingües contienen **enlaces relativos** como `README.zh-CN.md` y `docs/architecture.md`; `package.json` apunta `repository` a `https://github.com/isharrrry/wispkit.git` y el script pasa `--baseContentUrl https://github.com/isharrrry/wispkit/blob/master --baseImagesUrl https://github.com/isharrrry/wispkit/raw/master`, para que esos enlaces sigan siendo pulsables en la página de detalles de la extensión. Cambia ambos a la vez si el repositorio se muda. Versiones anteriores de esta página mencionaban parámetros de Gitee; eso ya no es lo que hace el script.

`.vscodeignore` excluye lo siguiente (lo que determina directamente el contenido del VSIX):

| Excluido | Motivo |
|---|---|
| `src/**`, `tests/**`, `out/node/**`, `out/dsh-plugin/**`, `out/wispkit-cli/**`, `**/*.map` | fuentes, pruebas, fragmentos ESM de tsc y los paquetes DSH / CLI preparados no entran en el VSIX; en ejecución VS Code solo necesita `out/extension.cjs` de esbuild y los recursos de navegador bajo `out/web/`; la CLI necesita `out/wispkit.cjs` |
| `packages/**`, `media/**`, `dist/**`, `archive/**`, `tools/*.mjs`, `tools/acceptance/**` | la carcasa de publicación DSH (`wispkit-dsh`) no forma parte del VSIX; `media/` conserva solo el código fuente escrito a mano; los artefactos de publicación, el archivo y los scripts de aceptación/control quedan fuera |
| `docs/nodejs-spec-refactor.zh-CN.md` | registro interno de ingeniería, solo chino, no se distribuye |
| `.vscode/**`, `.github/**`, `.agent/**`, `archive/**`, `tests/artifacts/**`, `.WispkitView/**`, `ws/**` | recursos de desarrollo (incluida la extensión de autoprueba pre-refactor archivada) |
| `eslint.config.mjs`, `esbuild.mjs`, `tsconfig.json`, `tsconfig.tests.json`, `vitest.config.ts`, `.dependency-cruiser.cjs`, `*.vsix`, `tools/*.mjs` | configuración de compilación y puertas (el tsconfig de pruebas ya se excluye del VSIX) |
| `tools/xaml-render/{obj,bin/Debug,publish,samples,out}/**`, `*.ps1`, `*.md`, `Program.cs`, `*.csproj` | solo se conserva la salida Release del renderizador |
| `demo/**` | los datos de demostración (unos 5 MB) no entran en el paquete |
| `panzoom.bak`, `contrib.bak` | copias de seguridad históricas |

Salida actual (medida con `npm run package`, que escribe `dist/wispkit-0.2.20.vsix`; los VSIX históricos versionados en `archive/vsix/` no se tocan): **77 archivos de archivo, 2,99 MB** (`DONE Packaged: … (77 files, 2.99 MB)`; resumen de vsce: `docs/` 33 archivos, `out/` 27, `resources/` 1, `tools/` 5). `docs/` contiene 28 archivos Markdown distribuidos (9 temas × 3 idiomas + las notas de desarrollo solo en chino) más 5 capturas; el recuento crece a medida que se añade documentación. `out/` contiene `extension.cjs`, `wispkit.cjs` y 25 archivos de navegador/estáticos en `out/web/`; `packages/`, `out/node/`, `out/dsh-plugin/`, `media/`, `tests/`, `src/`, el registro interno de refactorización y `tsconfig.tests.json` no están. `npm run package:all` escribe los tres artefactos en `dist/`: `wispkit-0.2.20.vsix` (77 archivos / 2,99 MB), `wispkit-cli-0.2.20.tgz` (28 archivos / unos 1,5 MB: `wispkit.cjs` + 25 archivos en `web/` + manifiesto + README) y `wispkit-dsh-0.1.0.tgz` (38 archivos / unos 1,6 MB: `host/core.js`, `host/pure.js`, `client.js`, todos los recursos `media/`, `demo/`, manifiesto, README); `CONTRIBUTING.md`, `SECURITY.md` y `CODE_OF_CONDUCT.md` de la raíz también quedan excluidos por `.vscodeignore`.

Instalación local:

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
```

Tras instalar **debes recargar la ventana** (o reiniciar VS Code) para que surta efecto. Para verificar que la instalación se actualizó de verdad, no te fíes solo de las marcas de tiempo: lee los archivos instalados y confirma que el cambio está dentro:

```powershell
$ext = "$env:USERPROFILE\.vscode\extensions\harrrry.wispkit-0.2.20"
Test-Path "$ext\out\extension.cjs"
Test-Path "$ext\out\wispkit.cjs"
```

En la cuarta ronda (pasada de diseño final), `tools/acceptance/vscode-gui.mjs` instaló el VSIX refactorizado en perfiles aislados `--user-data-dir` / `--extensions-dir` de VS Code real 1.151.1, 1.137.0 y 1.71.2, abrió los 9 editores personalizados y las 2 vistas, y verificó el modo de solo lectura y la interceptación nativa tras recargar; los resultados y capturas están en `tests/artifacts/acceptance/real-host/vscode-*`.

Uso de la CLI independiente desde el checkout del repositorio (después de `npm run compile`):

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.md
node .\out\wispkit.cjs web --root .
```

El manifiesto declara `"bin": { "wispkit": "./out/wispkit.cjs" }`, así que una instalación global o `npm link` expone los mismos comandos como `wispkit`.

## Disciplina de verificación

1. **Ejecuta `lint` + `typecheck` + `check:arch` + `test` para cualquier cambio de código**; cuando solo cambian reglas de clase CSS, vigila que la salida de esbuild siga sincronizada (`out/web/`).
2. **Las aserciones deben morder el resultado, no «la regla existe»**. El repositorio tiene una lección real: una aserción de que «se escribió una regla CSS en el archivo» pasó mientras el error real de render se colaba; después se cambiaron a «qué ocurrió en la escena tras el clic» (por ejemplo «pulsar Guardar envía de verdad el cambio», «los márgenes superior e inferior del deslizador deben ser iguales»).
3. **Prefiere la autoprueba en máquina real** (`archive/selftest`) para cambios de webview en lugar de ejecutar solo jsdom — jsdom ni ejecuta CSP ni carga scripts de terceros. Para el host independiente ejecuta `npm run test:e2e`; para el plugin DSH ejecuta su `selftest.mjs` y, cuando cambie la integración con el host, la sonda contra DSH real aislado.
4. **Tras instalar, lee los archivos para verificar**; no te fíes de que `vsce package` haya terminado con éxito.
5. **Vigila a la vez el bundle y las sondas en cambios 3D**: tras editar `media/graph3d.js` o `src/application/graph3d/**`, vuelve a ejecutar `npm run compile`, confirma que `out/web/graph3d.js` se actualizó (y ejecuta `npm run build:dsh` para volver a preparar `out/dsh-plugin/` y que copie el bundle nuevo), y luego vuelve a ejecutar las sondas de `tests/artifacts/e2e-graph3d/` para entrada, paneles, fusión y cámara.
6. **No copies los números de esta página al código ni a las puertas**; todos los recuentos de aquí se midieron el 2026-12-26 en este árbol de trabajo con `npx vitest run --reporter=json`, `npm run typecheck`, `npm run lint`, `npm run check:arch`, `npm run test:e2e`, `node tests/dsh/selftest.mjs`, `node tools/docs-check.mjs` y `npx vsce package --out <TEMP>`.
