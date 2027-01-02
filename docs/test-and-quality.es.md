---
type: Guide
title: Restricciones de prueba y calidad
description: Objetivos de calidad que no son negociables, los niveles de prueba y sus puntos ciegos, qué cuenta como evidencia, la puerta de integración, las mediciones registradas, la clasificación de defectos y el riesgo residual
tags: [test, quality, verification, defects, risk]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-09T10:20:00+08:00 }
---

# Restricciones de prueba y calidad

[English](test-and-quality.md) | [中文](test-and-quality.zh-CN.md) | **Español**

> Cómo se decide que esta extensión es suficientemente buena: los objetivos que no se pueden
> negociar, qué puede ver cada nivel de prueba, qué evidencia se acepta, cuándo puede integrarse un
> cambio, cómo se registran los números y dónde reside el riesgo que se asume conscientemente.

## Estado de este documento

Este archivo es la mitad de calidad del contrato. [`requirements.md`](requirements.md) establece qué
debe cumplirse; este archivo establece cómo se demuestra y qué cuenta como aprobado. Si ambos
discrepan, prevalece el requisito y este archivo está equivocado.

## 1. Alcance y reparto del trabajo

| Documento | Responde |
| :--- | :--- |
| [`requirements.md`](requirements.md) | Qué debe hacer la extensión, por número de requisito, y qué no promete |
| [`build-and-verify.md`](build-and-verify.md) | Qué comandos existen, qué hace cada uno, la estructura de las pruebas y los pasos de empaquetado |
| [`limitations.md`](limitations.md) | Qué no se puede hacer y qué nunca se ha verificado |
| **este archivo** | Cómo se demuestra el trabajo, cuándo puede integrarse y cómo se registra la evidencia |

Los comandos se documentan en `build-and-verify.md` y aquí solo se referencian. Repetir un comando en
dos lugares es cómo un documento empieza a mentir sobre un comando que cambió.

## 2. Objetivos de calidad y restricciones duras

| # | Objetivo | Se impone mediante |
| :--- | :--- | :--- |
| **QO-1** | **Nunca modificar VS Code.** No se parchea ningún archivo fuera de este repositorio y ningún comportamiento depende de un parche. | Solo nueve registros de `CustomEditorProvider` y vistas aportadas; el entregable de VS Code es un VSIX que contiene esta extensión. El bundle CLI/Web independiente también viaja en ese VSIX; `packages/wispkit-dsh/` es un paquete separado de publicación (código fuente en `src/adapters/inbound/dsh/`) |
| **QO-2** | **Seguridad de contenido estricta salvo la excepción HTML documentada.** Nada en una página Markdown / XAML / solo lectura / 3D / subárbol / comparación / shell puede cargar un recurso remoto ni ejecutar script en línea sin nonce; la vista HTML y la página HTML independiente usan deliberadamente la política relajada porque navegar HTML exige los scripts de la propia página. | La CSP estricta de cada una de esas páginas, afirmada en las pruebas de página; la capa HTTP independiente aplica la misma política estricta más `connect-src 'self'`. La excepción HTML queda registrada en §10 / limitaciones |
| **QO-3** | **En VS Code, solo lectura significa no cargado.** El modo de solo lectura de VS Code lee un presupuesto de bytes y no crea ningún documento de texto. La página de solo lectura independiente solo promete una vista previa truncada: su puerto actual lee el archivo y luego lo trunca. | Las aserciones de truncamiento y de «no se crea documento» en las pruebas unitarias de VS Code; no se afirma IO de prefijo para el lector independiente |
| **QO-4** | **El bundle de VS Code no añade paquetes de ejecución de terceros; el bundle independiente incorpora sus dependencias de ejecución declaradas.** La capa del host de VS Code es TypeScript puro sobre el Node incluido. La herramienta CLI/Web independiente declara `markdown-it`, `diff` y `mermaid` como dependencias de ejecución y las empaqueta en `out/wispkit.cjs`; el único requisito nativo es el tiempo de ejecución de .NET que necesita la vista XAML. | La lista de dependencias del manifiesto; `out/extension.cjs` solo deja `vscode` como external; los tres paquetes de ejecución están autocontenidos en `out/wispkit.cjs` |
| **QO-5** | **El mínimo de plataforma es un contrato.** Nada puede usar una API más reciente que el mínimo declarado en `engines.vscode`. | Compilación contra las definiciones de tipo del mínimo; una API más nueva no compila |
| **QO-6** | **Etiquetas honestas.** Todo lo no verificado se escribe como no verificado. | La lista residual de §10, `limitations.md` y las limitaciones conocidas del README |

Un cambio que compre una función gastando cualquiera de estos objetivos se rechaza sin importar cuán
verde esté la suite.

## 3. Niveles de prueba y qué puede ver cada uno

| Nivel | Ejercita | Puede demostrar | No puede ver |
| :--- | :--- | :--- | :--- |
| **T1 — Lógica pura / unitaria** | Lógica y adaptadores mediante **vitest 3.2.4** en Node simple (jsdom para los casos orientados al front-end). Todo lo que toca la API del editor se aísla detrás de un adaptador / puerto para que el resto pueda probarse sin una instancia; los objetos `vscode` falsos viven en `tests/helpers`. | Generación de HTML, texto de CSP, construcción de árboles, resolución de enlaces, análisis de configuración, formateo, resaltado, casos de uso de aplicación, enrutado/autenticación/guarda de rutas HTTP, analizadores de almacenamiento | Renderizado real de VS Code; si la CSP bloquea algo de verdad; si un script de terceros se ejecuta; maquetación real de Chromium |
| **T2 — Salida del front-end** | Las páginas webview generadas inspeccionadas como datos | Que una página contiene los elementos, nonces y atributos que debería | Si el navegador hace algo sensato con ellos |
| **T3 — Sonda en máquina real** | Una extensión temporal de autoprueba dentro de una ventana real de VS Code, con espera configurable e inyecciones a nivel de página | Renderizado real, si la CSP deja pasar las cosas, si los scripts aportados se ejecutan realmente, comportamiento de gestos y diseño | Todo lo que la sonda no instrumenta; no se ejecuta en cada cambio |
| **T4 — Repetición de muestras** | Las muestras `demo/R<n>-*` abiertas a mano o por sonda | Que un escenario documentado sigue comportándose como se documentó | Escenarios sin muestra |
| **T5 — Consistencia** | Comprobaciones entre idiomas y de enlaces sobre el conjunto de documentación | Que las tres versiones de idioma siguen siendo equivalentes y que no hay enlaces rotos | Si el contenido es verdadero |
| **T6 — CI** | Una copia limpia en un solo runner | Que la puerta es reproducible desde cero | El comportamiento de plataforma en runners que no se usan |
| **T7 — E2E de navegador independiente** | `out/wispkit.cjs web` en un puerto de bucle local aleatorio más Microsoft Edge real del sistema (headless) controlado por `playwright-core` | Render real en navegador de las etapas independientes listadas: shell, árbol de archivos, cuerpo/barra de Markdown, guardado a nivel API, decodificación de imagen (`naturalWidth > 0`), texto de solo lectura, canvas 3D creado, biblioteca Mermaid cargada, **tabla del subárbol con filas reales (`rows > 0`)**, **ciclo completo `addGroup → rename → export → import → remove` del árbol de recursos vía `/api/resource-tree`** (y la exportación siguiente ya no contiene el nodo importado), y **respuesta real de tema con `emulateMedia({ colorScheme: 'dark' })`**. `/favicon.ico` se responde con HTTP 204 mediante una ruta de Playwright; el script registra la lista de URLs con respuesta 404 (ninguna en esta ejecución) y afirma que todo error de consola / página no favicon es 0 | Webviews de VS Code; UI de reproducción de vídeo, camino feliz de HTML, XAML, páginas binarias, UI de comparación, formulario de guardado de `.lnk`, terminal del sistema, lista de dispositivos; la ejecución de herramientas propias está deshabilitada en el host independiente; los ataques de seguridad (escape de ruta, escritura en directorio reservado y por enlace simbólico, límite de cuerpo, inyección Mermaid) se prueban a nivel de contrato y no en esta suite de navegador; todo lo que las 11 etapas no afirman |

El punto ciego decisivo: **T1 se ejecuta en Node / jsdom, que no aplica CSP ni carga scripts de
terceros.** Por lo tanto, cualquier afirmación sobre política de seguridad o scripts aportados debe
llegar a T3 (o a una prueba dedicada de la frontera HTTP independiente), o bien etiquetarse como no
verificada. T7 demuestra comportamiento real de navegador solo para las etapas que afirma; no es una
prueba de política de seguridad. Esta es la frontera más importante de toda la tabla.

## 4. Qué cuenta como evidencia

| Se acepta | Por qué |
| :--- | :--- |
| Una aserción sobre lo que ocurrió después de una interacción | Se pone en rojo cuando el comportamiento es incorrecto |
| Un resultado de sonda citado con sus números medidos | Se puede repetir y reproducir |
| Una aserción de rechazo para una configuración inválida | Se pone en rojo en el momento en que el analizador empieza a aceptarla |
| Un recuento impreso por el ejecutor, citado literalmente | Es recalculable |

| Se rechaza | Por qué |
| :--- | :--- |
| «La regla existe» / «el estilo se escribió» | Este repositorio ya pagó una vez por esta lección |
| Una captura de pantalla en lugar de una aserción | No es repetible ni comparable |
| «El comando salió con 0» sin la línea del recuento | El código de salida no lleva el número que importa |
| Un número copiado de un documento antiguo | Eso es memoria, no medición |

La primera fila de la segunda tabla no es hipotética. Una aserción de que una regla de estilo se había
escrito en la página pasó mientras el defecto de renderizado que debía detectar se colaba intacto. La
regla que la sustituyó: **afirmar lo que hizo la escena, no lo que dice el archivo**. Cada prueba
nueva se revisa contra esa frase.

## 5. Suficiencia

1. Cada requisito de `requirements.md` alcanza al menos un nivel de §3, y la cobertura se nombra en §7.
2. Cada afirmación sobre un webview —renderizado, seguridad de contenido, scripts aportados, gestos—
   se ejerce en T3 (VS Code) / T7 (las etapas independientes listadas) o se registra en §10 / la página
   de limitaciones como no verificada. Un resultado de T1 por sí solo nunca basta.
3. Cada escenario documentado dispone de una muestra `demo/R<n>-*` con la que repetirse, o está marcado
   como carente de ella.
4. Cada analizador de entrada externa (archivos de configuración, marcadores de herramientas, JSON en
   disco) tiene un caso de rechazo además de su camino feliz.
5. El número de casos que reporta el ejecutor es igual al número de casos diseñados. Un caso omitido o
   descartado en silencio no es un aprobado.

El porcentaje de cobertura no es aquí un criterio de suficiencia. No distingue una prueba que afirma un
resultado de una prueba que solo ejecutó una línea, y esa distinción es exactamente la que ha quemado a
este repositorio.

## 6. Entorno

| Elemento | Requisito | Nota |
| :--- | :--- | :--- |
| Node.js | El rango que acepta la pila de pruebas, con la versión mínima soportada fijada en CI | El mínimo lo impone la implementación del DOM usada en las pruebas, no la extensión |
| VS Code | El mínimo declarado en `engines.vscode` | En la verificación en máquina real se midió una versión más reciente; ambas quedan registradas en `build-and-verify.md` |
| .NET | Tiempo de ejecución **10 Windows Desktop**, solo para la vista XAML | Renderizador dependiente del marco; las otras ocho vistas no necesitan nada nativo |
| Runner de CI | Windows, a propósito | Varios contratos de prueba afirman semántica de rutas de Windows, de modo que un runner POSIX falla aunque la extensión sea multiplataforma |
| Orden de la puerta | Instalar, lint, typecheck, check:arch, compilar, probar — fijo | lint / typecheck / check:arch van antes de prueba porque el comando de prueba vuelve a compilar; un fallo descubierto después se reportaría como fallo de prueba |
| Navegador (solo E2E) | Microsoft Edge del sistema + `playwright-core` headless | No forma parte de CI ni de la puerta principal; `npm run test:e2e` se ejecutó a mano en Windows en esta pasada |

`build-and-verify.md` es el dueño de las versiones exactas y del cuerpo de los comandos. Esta tabla
registra solo aquello de lo que depende el argumento de calidad.

## 7. Trazabilidad

Los números de requisito viven en `requirements.md`; los directorios de muestra son la evidencia
repetible. Esta tabla asigna por nombre para no tener que copiar números a un segundo documento.

| Capacidad | Requisito | Niveles | Evidencia repetible |
| :--- | :--- | :--- | :--- |
| Los scripts de vista previa aportados se ejecutan bajo la política estricta | R1 | T1, T2, T3 | `demo/R1-injection` |
| Navegación por tabla de contenidos y resaltado de seguimiento | R2 | T1, T2, T4 | `demo/R2-toc` |
| Zoom y desplazamiento de Mermaid | R3 | T1, T3, T4 | `demo/R3-mermaid` |
| Zoom de imagen con rueda y desplazamiento con arrastre derecho | R4 | T1, T3, T4 | `demo/R4-image` |
| Enrutado de enlaces internos y números de línea | R5 | T1, T2, T4 | `demo/R5-jump` |
| Renderizado XAML en paralelo y escritura de vuelta | R6 | T1, T3 | `demo/R6-xaml` (primera generación), `demo/R12-xaml` (segunda generación) |
| Navegación 3D de gráficos | R8 | T1, T2, T3 | `demo/R8-graph3d` |
| Gestión de recursos personalizada | R9 | T1, T2, T3 | `demo/R9-resource-tree` |
| Modo global de solo lectura | R10 | T1, T2 | `demo/R10-readonly` |
| Panel de subárbol | R11 | T1, T2 | `demo/R11-subtree` |
| Vista independiente de archivos Mermaid | R13 | T1, T2, T4 | `demo/R8-graph3d/04-standalone.mmd` |
| Reproducción de vídeo dentro del editor | R14 | T1, T3 | sonda en ventana real; sin directorio de muestra |
| Edición de párrafos en el lugar en la vista Markdown | R15 | T1, T3 | sonda en ventana real; sin directorio de muestra |
| Búsqueda en el documento en la vista Markdown | R16 | T1, T2, T3 | sonda en ventana real; sin directorio de muestra |
| Zoom del cuerpo en la vista Markdown | R17 | T1, T3 | sonda en ventana real; sin directorio de muestra |
| Superficie localizada de la extensión y sus páginas | R18 | T1, T5 | los paquetes del manifiesto y `src/application/shared/i18n/messages`; `localizationCoverage.test.ts` |
| Política de seguridad de contenido | transversal | T1, T2, T3 | afirmada en las pruebas de página; verificada en una ventana real |
| Equivalencia de la documentación | transversal | T5 | este conjunto de documentación |
| Host local Web / CLI independiente (post-refactorización, fuera de la numeración `R`) | — | T1, T2, T7 | `tests/contract/http/router.test.ts`, `tests/unit/adapters/inbound/{cli,http}/**`, `tests/unit/application/standalone/**`, `tests/e2e/standalone.e2e.mjs` y `tests/e2e/artifacts/`; matriz de capacidades en [Arquitectura](architecture.es.md#matriz-de-capacidades-por-host-implementación-y-estado-de-verificación) |
| Plugin DSH `wispkit-dsh` — rutas independientes compartidas / documentos editables / herramientas / panel de recursos (paquete separado, fuera de la numeración `R`) | — | T1 autoprueba + aceptación DSH visible aislada + contrato del Host | `tests/dsh/selftest.mjs` (24/24), `tools/acceptance/dsh-visible.mjs` (56/56 pasos; `tests/artifacts/acceptance/real-host/dsh-visible/`), `tests/contract/http/dsh-host.test.ts` (17 casos); la evidencia heredada `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (16/16, sonda editable 16/16) se conserva como historia; no está en el VSIX |

Hay dos excepciones de numeración deliberadas que deben sobrevivir a cualquier reescritura de esta
tabla: **`R7` está retirado y no aparece en ningún sitio** — se dejó vacante en lugar de reasignarse
cuando la capacidad a la que estaba asignado se dividió en dos — y **`R12` no es una capacidad
propia**; nombra el conjunto de muestras de segunda generación de `R6` y por lo tanto pertenece a la
columna de evidencia, no a una fila.

La trazabilidad inversa es la misma tabla leída hacia arriba: una prueba que no puede nombrar la
capacidad que protege no pertenece a la suite.

## 8. Criterios de entrada y salida

**Entrada.** Dependencias instaladas desde el archivo de bloqueo comprometido. vitest transpila y
ejecuta directamente las fuentes TypeScript de prueba, así que `npm test` prueba siempre las fuentes
actuales; la compilación que contiene sigue regenerando los bundles de webview y los dos bundles CJS
de entrada, que son la base de la evidencia de E2E, autoprueba y empaquetado.

**Salida.** Todos los pasos, en este orden, sin cortocircuito:

| Paso | Qué es | Aprueba cuando |
| :--- | :--- | :--- |
| 1 | Instalación desde el archivo de bloqueo | Termina sin modificar el archivo de bloqueo |
| 2 | Lint | Sale con cero |
| 3 | Comprobación de tipos | `npm run typecheck` sale con cero: pasan tanto `tsc --noEmit` (src) como `tsc -p tsconfig.tests.json` (tests) |
| 4 | Comprobación de arquitectura | `depcruise src` sale con cero sin violaciones ni ciclos |
| 5 | Compilación | Ambas etapas tienen éxito; se generan 12 bundles de webview, `out/extension.cjs`, `out/wispkit.cjs` y `out/web/mermaid-lib.js` |
| 6 | Pruebas | Cero fallos y el total de casos reportado coincide con §9 |

`npm run test:e2e`, `node tests/dsh/selftest.mjs` y `node tools/docs-check.mjs` son
comprobaciones registradas fuera de la puerta CI de seis pasos. `npm run typecheck:tests` es el alias
independiente de la mitad de pruebas del paso 3 y también sale con 0; los errores de tipos en
pruebas ya no son un canal aparte: hacen fallar la puerta principal.

**Sin aprobación condicional.** Una puerta que falla se reporta como fallida, con el paso y la línea
del recuento. No hay un paso de «reintentar hasta que salga verde», y una prueba conocida como
inestable es un defecto de §10.

## 9. Registros

Reglas de registro:

1. Un número debe ser recalculable a partir de un comando escrito en un entorno escrito. De lo
   contrario se elimina en lugar de matizarse.
2. Un registro lleva la fecha, la versión del tiempo de ejecución y la línea impresa del recuento.
3. Cuando un número cambia, el documento que lo posee cambia en el mismo cambio.

Registrado el **2026-12-28** en Windows, Node **v24.24.0**, npm **11.21.3**, versión del paquete
**0.2.20** (ronda de paridad: DSH monta el router independiente compartido bajo `/wispkit`, complementos independientes y ruta de árbol de recursos unificada `.WispkitView`; recuentos medidos de nuevo en este árbol de trabajo):

| Medición | Comando | Resultado |
| :--- | :--- | :--- |
| Lint | `npm run lint` | Salida 0: **0 errores, 6 avisos** (`curly`, en pruebas) |
| Comprobación de tipos | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.tests.json`) | Salida 0, 0 errores en `src/**` y `tests/**` |
| Tipado de pruebas | `npm run typecheck:tests` (`tsc -p tsconfig.tests.json`) | Salida 0; el tipado de pruebas sigue siendo parte de `npm run typecheck` |
| Arquitectura | `npm run check:arch` | Salida 0: `✔ no dependency violations found (231 modules, 705 dependencies cruised)` |
| Casos | `npm test` / `npx vitest run --reporter=json` | **1.680 pasando**, 0 fallos, **146 archivos de prueba aprobados de 146**; aserciones del JSON 1.680 aprobadas / 0 fallidas |
| Archivos de prueba | Contados en `tests/**/*.test.ts` | **146 archivos de prueba** (140 unit + 6 contract) |
| Composición de pruebas | Mismo informe JSON por directorio | application 30 / 192; adapters 29 / 180; ui 7 / 32; composition 2 / 10; regression 72 / 1.202; contract 6 / 64 |
| Plataforma | — | Windows, máquina local de desarrollo (el runner de CI es Node 24.24.0; esta pasada corrió en Node 24.24.0) |
| Contenido del VSIX | `npm run package` → `dist/wispkit-0.2.20.vsix` | **77 archivos de archivo, 2,99 MB** (`DONE Packaged: … (77 files, 2.99 MB)`); `out/` contiene 27 archivos: `extension.cjs`, `wispkit.cjs` y 25 archivos de navegador/estáticos en `out/web/`; `docs/` 33, `tools/` 5, `resources/` 1; `packages/`, `media/`, `tests/`, `src/` y `tsconfig.tests.json` quedan excluidos |
| Paquetes CLI / DSH | `node tools/acceptance/check-package.mjs` | `wispkit-cli-0.2.20.tgz` **28 archivos / unos 1,5 MB** (`wispkit.cjs` + 25 archivos en `web/` + manifiesto + README); `wispkit-dsh-0.1.0.tgz` **38 archivos / unos 1,6 MB** (`host/core.js`, `host/pure.js`, `client.js`, todos los recursos `media/`, `demo/`, `xaml-render/`, manifiesto, README); `dist/` contiene exactamente tres artefactos; `check-cli-install.mjs` verifica la instalación global en prefijo temporal, `--version`/`--help` y el smoke shell/auth de `wispkit web` |
| Claves de mensaje de interfaz | Contadas sobre `out/node/application/shared/i18n/messages/index.js` compilado | **958 claves en EN y 958 en ES**, conjuntos de claves idénticos; paquetes de manifiesto con 92 claves cada uno |
| E2E independiente | `npm run test:e2e` | Salida 0, `E2E 全部通过 ✓`, 11 etapas, 6 capturas actualizadas; la salida incluye `404 URL 列表: (无)` y `控制台非 favicon 错误数: 0` — `/favicon.ico` se responde con 204, cualquier URL con 404 se registraría (ninguna aquí) y todo error de consola / página no favicon se afirma como 0; se afirman filas reales del subárbol (`rows > 0`), el ciclo completo del árbol de recursos y la respuesta de tema con `emulateMedia` |
| Guardado de `.lnk` independiente | `npm test` (`tests/unit/adapters/inbound/http/binary-save.test.ts`, 5 casos) + prueba de humo en máquina real Windows | Unitarias: error claro fuera de Windows (`只有 Windows`), rechazo de ruta fuera de la raíz, bytes malformados, éxito en Windows con `ShortcutWriter` recibiendo la edición de la ruta destino, y `info` sin cambios sin llamar al writer. Humo en Windows: el TargetPath de un `.lnk` temporal cambió de `notepad` a `calc` y se leyó de vuelta con éxito. Reutiliza `PowerShellShortcutWriter` / `diffShortcutEdits`; la ruta pasa por la lista blanca `realpath` de la raíz. El E2E de navegador no ejercita este formulario |
| Endurecimiento de seguridad independiente + paridad | `npm test` (`tests/contract/http/security.test.ts`, 21 casos; `tests/contract/http/dsh-host.test.ts`, 17 casos; `message-extras.test.ts`, 9 casos) + revisión de código de `router.ts` / `handlers/message.ts` / `handlers/view.ts` / `ui/standalone/shell.ts` | 21 casos de contrato: `delete` con ruta absoluta / `../` rechazado y archivo intacto; nombres de `rename` con `../` o ruta absoluta rechazados; fuentes fuera de raíz de `moveTo` / `drop` / `cut` / `copy` rechazadas; apertura del sistema fuera de raíz rechazada; escribir un `tools.json` dentro de la raíz y enviar una petición de herramienta con `label` / `command` se rechaza y no ejecuta nada; `saveText` a través de un enlace simbólico de archivo dentro de la raíz que apunta fuera se rechaza; `newFile` con objetivo que es enlace simbólico se rechaza; `saveText` / `newFile` dentro del directorio reservado `.wispkit` se rechazan; se rechazan intentos de escritura en `.WispkitView`; un junction/enlace simbólico `.WispkitView` o `.wispkit` se rechaza para las escrituras del árbol de recursos y temporales XAML (`safe-dir.ts`, 403 / `UnsafePath`) sin crear archivos fuera; los directorios/archivos reservados se rechazan como orígenes de `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop`; `newFile` / `newFolder` crean `root/dir1` y `root/dir1/child` dentro de la raíz; un directorio fuera de la raíz se rechaza; `/view` fuera de raíz se rechaza; una imagen de la raíz carga y una de fuera se rechaza; `</script>` e `<img>` escapados en la página Mermaid. Paridad: lista multi-raíz (`resolveAllowedPath` / `resolveAllowedParentPath`); las escrituras rechazan `.wispkit` **y `.WispkitView`**; Host DSH montado en `/wispkit` con autenticación de sesión, comprobación de mismo origen en no GET, raíces de `workspaceRegistry` + entorno + respaldo `demo/`, prefijos de recursos/puente/tema `/wispkit`, `requestSource`, rechazo de directorio reservado en `saveText`, `.WispkitView/resource-tree.json` con selección por `root`, manifiesto `wispkit-view` y confinamiento de raíz del destino `.lnk`; `message-extras` cubre requestSource, forma de fallo de renderXaml, rechazo de escritura en `.WispkitView`, lista multi-raíz, rechazo de no-lnk en binary.openTarget y `basePath=/wispkit`; `markdown-render` cubre la inyección `data-line` y la reescritura `<basePath>/file`. Independiente / DSH no lee configuración de herramientas ni lanza procesos de herramienta. No es una auditoría de seguridad externa formal; el E2E de navegador / la aceptación visible no lanzan ataques |
| Plugin DSH | `node tests/dsh/selftest.mjs`; `node tools/acceptance/dsh-visible.mjs`; herencia `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | Autoprueba **24 passed, 0 failed**; aceptación DSH visible aislada **56/56 pasos** (`tests/artifacts/acceptance/real-host/dsh-visible/`), cubriendo 10 proveedores, panel de ajustes con apertura de enlaces en IDE por defecto, páginas chinas temáticas a altura completa y Mermaid, formatos abiertos por defecto, `note.txt` no secuestrado, CRUD de recursos / añadir desde Explorador / tarjetas de almacenamiento con acciones fuera de raíz deshabilitadas, 3D / subárbol / comparación, enlaces abiertos en el IDE, menús, volver a texto y reabrir con Wispkit, guardado de edición Markdown por el puente del host, paleta de comandos, recarga y UIA; el registro de ejecución solo anota el 500 conocido de `open.ensure` de aguas arriba (todos los pasos pasaron; consola del navegador sin errores). Los añadidos de API del fork (`auto`, `openDocument` con línea/columna, `openTextDocument`, `theme` de herramientas) se verificaron aguas arriba con `selftest-extensions2` 142 comprobaciones. El resumen v2 16/16 + sonda editable 16/16 se conservan como historia |
| Documentación | `node tools/docs-check.mjs` | `docs-check: OK (29 docs, 9 topics x 3 languages)` |

**Una discrepancia que este registro encontró al principio y ya está resuelta.** Una versión anterior
de este archivo registraba 75 archivos / 1.225 casos y un VSIX de 198 archivos / 1,92 MB. Esas cifras
eran válidas para la compilación mocha previa a la refactorización; la refactorización llevó la suite
a vitest y cambió tanto el diseño de los bundles como el conjunto de documentación. Las filas de arriba
las sustituyen y son el registro actual.

**La cobertura es una prueba, no una costumbre de revisión.** La localización es el caso que lo hizo
concreto: una cadena que nunca se extrae compila, pasa el lint y supera todas las pruebas de
comportamiento, así que la puerta tiene que inspeccionar el código en lugar de esperar a que alguien
lo note. `localizationCoverage.test.ts` recorre los puntos de llamada a `t(` en `src/` y `media/` y
falla cuando una clave falta en la tabla inglesa o en la española, y compara los conjuntos de claves
de `package.nls.json`, `package.nls.zh-cn.json` y `package.nls.es.json`. Ahora vive en
`tests/unit/regression/i18n/localizationCoverage.test.ts`, dentro del paso 6, así que una cadena sin
traducir hace fallar la misma puerta que un comportamiento roto.

## 10. Defectos y problemas residuales

| Severidad | Definición | Ejemplo de la clase |
| :--- | :--- | :--- |
| **Crítica** | Un webview escapa de su política de contenido, o la extensión modifica estado fuera de su propio espacio de trabajo | Una página que carga un script remoto |
| **Grave** | Un comportamiento visible es incorrecto, o un paso de la puerta no impone lo que afirma | Una prueba que afirma que se escribió una regla en lugar de que se aplicó |
| **General** | Comportamiento correcto, documentación o registro incorrectos | Un recuento desactualizado en un documento |

Problemas residuales abiertos:

| # | Problema | Severidad | Estado |
| :--- | :--- | :--- | :--- |
| R-1 | `build-and-verify.md` arrastraba recuentos desactualizados (57 archivos / 952 casos) | General | Cerrado — alineado con los números de §9 en el mismo cambio |
| R-2 | jsdom no aplica ninguna política de contenido ni carga scripts de terceros, por lo que T1 no puede demostrar ninguna afirmación de seguridad | Grave | Aceptado — esas afirmaciones exigen T3 y así se etiquetan |
| R-3 | El renderizador XAML es una instantánea estática sin contexto de datos ni bucle de mensajes; un host Blazor en blanco es correcto, no un fallo | Grave | Aceptado — documentado como limitación, no como defecto |
| R-4 | El runner de CI es solo Windows; el comportamiento POSIX no tiene evidencia automatizada | Grave | Aceptado — registrado como riesgo en §11 |
| R-5 | Las sondas en máquina real no forman parte de la puerta; se ejecutan cuando un cambio de webview lo necesita | Grave | Aceptado — T3 es un acto deliberado, no automático |
| R-6 | En la cuarta ronda el bundle CJS refactorizado (`out/extension.cjs`) se instaló en VS Code real 1.151.1 / 1.137.0 / 1.71.2, abrió los 9 editores personalizados + 2 vistas y verificó el modo de solo lectura (`tools/acceptance/vscode-gui.mjs`, 21/21 pasos en cada uno); las interacciones profundas (editar-guardar / drawio / arrastrar y soltar) siguen sin pulsarse una a una | Grave | Mayormente cerrado — evidencia en `tests/artifacts/acceptance/real-host/vscode-*`; fronteras restantes en [Limitaciones conocidas](limitations.es.md) |
| R-7 | `npm run typecheck:tests` era distinto de cero por el tipado histórico de los fixtures (363 en la instantánea Phase B) | General | Cerrado — reparado a 0 sin relajar la estrictez; `typecheck` ejecuta ahora `tsc --noEmit` y `tsc -p tsconfig.tests.json`, y ambos salen con 0 |
| R-8 | Los nuevos hosts amplían la superficie de ataque: el servidor independiente acepta un token bearer por bucle local (sin TLS), la vista HTML permite los scripts de la página, el guardado de `.lnk` invoca el anfitrión de scripts de Windows y el plugin DSH lee archivos bajo el registro de espacios de trabajo / `WISPKIT_ROOTS` (y ahora escribe mediante el router compartido) | Grave | Endurecido: cada ruta que toca el servidor pasa por `realpath` + raíz contra una lista multi-raíz (todas las acciones de archivo del subárbol, padres de save/new, `/view`, `graph3d.refresh`, carpeta de `systemTerminal`, comparación, `wispkit.binary.openTarget`, `openExternal` / `copyPathToClipboard` locales); los nombres de rename/new rechazan separadores / `..` / rutas absolutas / NUL; las escrituras rechazan destinos que sean enlaces simbólicos; los directorios reservados del servidor `.wispkit` y `.WispkitView` rechazan escrituras de archivo del usuario; `newFile` / `newFolder` rechazan objetivos existentes; cuerpos JSON limitados a 2 MiB → 413; título/código Mermaid escapados contra `</script>` e inyección HTML; **la ejecución de herramientas propias se rechaza directamente en el host independiente / DSH** (`wispkit.subtree.tool` devuelve error; no se lee archivo de herramientas ni se lanza proceso); DSH exige autenticación de sesión en cada ruta y añade comprobación de mismo origen en no GET; DSH incrusta HTML en un iframe con sandbox sin `allow-same-origin`; los directorios/archivos internos del servicio (`.WispkitView`, `.wispkit/xaml-render`) rechazan escapes por enlace simbólico/junction mediante `safe-dir.ts`, el código temporal XAML se borra en `finally`, los PNG fallidos se borran y las vistas previas de más de 6 h se podan. 21 casos de contrato de seguridad + 17 casos del Host DSH + `message-extras` más las pruebas de guardado de `.lnk`, token, Range, guarda de rutas y router cubren estas fronteras. No cubierto: la página HTML independiente sigue con CSP relajada en el mismo origen y sin sandbox de iframe — abre solo HTML confiable y nunca expongas el token; el HTML de DSH sigue ejecutando sus propios scripts (CSP relajada) dentro del sandbox; un proceso local hostil con el token robado; **los enlaces duros NTFS pre-plantados localmente no son frenados por `realpath` / `lstat`** — un enlace duro dentro de la raíz comparte el inodo del archivo externo, así que sobrescribirlo con `saveText` también modifica el contenido externo; crear ese enlace requiere escritura local en el sistema de archivos, las peticiones remotas HTML/API no pueden crearlo y se registra como frontera no bloqueante; también persiste una carrera TOCTOU teórica `lstat` → escritura; no hay auditoría de seguridad independiente formal |
| R-9 | Los adaptadores de Linux / macOS (sondas de almacenamiento, abridor del sistema, lanzador de terminal, semántica de rutas) solo se ejercitan con IO inyectado en pruebas; no se probó ningún host real Linux / macOS | Grave | Aceptado — registrado como no verificado; la CI sigue siendo solo Windows |

R-3 y R-4 también aparecen en las limitaciones conocidas del README y en `limitations.md`. Cuando
estas listas discrepan, la afirmación más estricta es la autoritativa hasta que una de ellas se
corrija.

## 11. Riesgos

| Riesgo | Impacto | Mitigación actual | No mitigado |
| :--- | :--- | :--- | :--- |
| Una afirmación de seguridad se apoya en jsdom | Una regresión de política se publica sin ser notada | Sondas en ventana real para todo lo que toca CSP o scripts aportados; en caso contrario la afirmación se etiqueta como no verificada | Las sondas no son automáticas |
| La semántica de rutas difiere en otra plataforma | Usuarios que no usan Windows encuentran fallos que la puerta no ve | El código evita rutas absolutas y usa el manejo de URI del editor | Sin CI en otra plataforma |
| El renderizador XAML es una dependencia externa de tiempo de ejecución | La vista XAML no hace nada sin .NET 10 Windows Desktop | El renderizador se distribuye en el VSIX como dependencia de ejecución; el fallo se reporta, no se silencia | El tiempo de ejecución no puede empaquetarse |
| Un webview no puede revertir sus propias URL de recursos a rutas | Host y webview pueden discrepar sobre qué elemento se quiere decir | El host relee la ruta del texto del documento; las imágenes reciben una comprobación cruzada adicional por atributo | Los medios se identifican solo por índice y tipo, así que una página obsoleta puede apuntar mal |
| La documentación se desvía de los números | Los lectores confían en cifras obsoletas | Las reglas de registro de §9 | Depende de la disciplina de cambio; R-1 muestra que puede resbalar |
| Una muestra se toma por una prueba | «Funciona en la demo» sustituye a una aserción | Cada escenario tiene una muestra `demo/R<n>-*` *y* una prueba cuando es probable | La repetición manual sigue siendo manual |
| Los bundles de doble formato refactorizados se comportan distinto que las fuentes | VS Code o la CLI fallan al activar aunque vitest esté verde | `npm run compile`, `require('./out/extension.cjs')` en Node con doble de `vscode`, `node out/wispkit.cjs --help`, `npm run test:e2e` e inspección del archivo VSIX con ambos `.cjs` | Aún no hay activación real en VS Code ni ejecución en Node 18 real; la compatibilidad de `target: node18` con el host de VS Code 1.71 es una inferencia estática, no una medición |
| Deriva de las dependencias de ejecución independientes | `out/wispkit.cjs` falla en una máquina sin `node_modules` si esbuild deja de incorporar una dependencia | Las dependencias se declaran en `package.json` (`markdown-it`, `diff`, `mermaid`) y esbuild las empaqueta; la prueba de humo de la CLI y el E2E arrancan el bundle desde el repositorio donde existe `node_modules`, así que la autocontención se infiere de la configuración del bundle, no de una ejecución en máquina limpia | No se hizo instalación global / `npm pack` en una máquina sin el repositorio |
| Los nuevos hosts carecen de cobertura en máquina real para la mayoría de vistas | Una ruta independiente o DSH parece completa en pruebas unitarias pero nunca se dibujó ni se pulsó | Solo los artefactos E2E / DSH enumerados se llaman verificados (E2E headless independiente de 11 etapas + 23/23 Edge visible; DSH 24/24 autoprueba + 56/56 Edge visible; VS Code 21/21 × 3 ediciones); la matriz de capacidades marca cada otra celda como básica, no implementada o no verificada | Interacciones solo de navegador de vídeo, HTML, XAML, páginas binarias, comparación y dispositivos no afirmadas por esos scripts; atajos nativos de Electron de DSH e instalación fuera del perfil aislado; botones de la barra de almacenamiento independiente no pulsados individualmente |
| La reescritura de accesos directos independiente se comporta mal | Un guardado no hace nada en silencio, escapa de la raíz, o parece funcionar fuera de Windows | Reutiliza `diffShortcutEdits` / `PowerShellShortcutWriter` de VS Code; cinco casos unitarios fijan el error fuera de Windows, el rechazo de escape de raíz, los bytes malformados, el éxito en Windows y el `info` sin cambios; una prueba de humo en Windows cambió el destino de un `.lnk` temporal de `notepad` a `calc` y lo leyó de vuelta | El formulario no tiene clic en el E2E de navegador; el rechazo fuera de Windows solo está en unitarias; el writer necesita el anfitrión de scripts de Windows y no se ejecutó en otra versión de Windows |
| El endurecimiento independiente retrocede o se rodea | Escape de ruta, manipulación del directorio reservado, escape de escritura por enlace simbólico, inundación del cuerpo de la petición o inyección de script por la página Mermaid | Todas las rutas que toca el servidor comparten `realpath` + raíz multi-raíz; 21 casos de contrato de seguridad + 16 del Host DSH + `message-extras` fijan escapes de ruta del subárbol, escape de `/view`, rechazo de la petición de herramienta con un `tools.json` plantado, escritura en los directorios reservados `.wispkit` / `.WispkitView`, escrituras por enlace simbólico, creación fuera de la raíz, prefijo/autenticación/mismo origen DSH y escape de `</script>` / `<img>`; las escrituras rechazan enlaces simbólicos; el host independiente / DSH no ejecuta herramientas propias en absoluto; los cuerpos se limitan a 2 MiB con HTTP 413 en `router.ts`; el HTML independiente sigue protegido solo por la advertencia explícita de contenido confiable y el HTML DSH va en un sandbox sin `allow-same-origin` | La página HTML independiente sigue ejecutándose con CSP relajada en el mismo origen y sin sandbox de iframe, así que un error de contenido confiable no lo contiene el servidor; el HTML DSH sigue ejecutando scripts de página (CSP relajada) dentro del sandbox; el E2E afirma que no hay errores no favicon y registra las URLs con 404, pero no es una prueba de penetración; la ejecución visible DSH pasó 56/56 con solo el 500 conocido de `open.ensure` de aguas arriba en el registro y consola del navegador sin errores; sin auditoría de seguridad independiente ni fuzzing; los enlaces duros NTFS pre-plantados localmente (mismo inodo que un archivo externo, así que sobrescribir el nombre interno modifica el contenido externo; requiere escritura local, el remoto no puede crearlos) y la TOCTOU teórica `lstat` → escritura son residuales no bloqueantes registrados en el elemento 36 de limitaciones; `systemTerminal` sigue lanzando la terminal del sistema mediante `processRunner` (carpeta comprobada contra la raíz, tiempo límite de lanzamiento de 15 s) y no se ejercitó en el E2E |

## 12. Protocolo de cambio

| Si cambias… | También debes actualizar… | Porque… |
| :--- | :--- | :--- |
| Cualquier comportamiento cubierto por un requisito | La entrada correspondiente en `requirements.md` | El requisito es la autoridad; este archivo solo lo demuestra |
| Cualquier prueba, paso de la puerta o comando | §6, §8 y §9 de este archivo, y `build-and-verify.md` | Dos documentos sostienen la puerta; deben moverse juntos |
| Cualquier número medido | §9 de este archivo y `build-and-verify.md` | Los números duplicados divergen en silencio |
| La política o la carga de scripts de un webview | §3 y §4 de este archivo, más un resultado de sonda en ventana real | T1 no puede ver esta clase de cambio |
| Qué está verificado y qué no | §10 de este archivo, `limitations.md`, limitaciones conocidas del README | Tres listas describen el mismo riesgo residual |
| Una muestra | §7 de este archivo | El inventario de evidencia repetible forma parte del registro |
| Cualquier documento | Sus versiones china **y** española, en el mismo cambio | Un documento en un solo idioma es un defecto |

## Apéndice — Estructura de referencia y qué se omitió

El esqueleto de secciones de este documento se adapta de un paquete de registros de calidad GJB
(STP / STD / STR, ensayos de tipo, calibración metrológica, seguridad eléctrica y un conjunto de
registros de diseño 9001C). Las secciones siguientes se omitieron por completo, porque describen
entregables de hardware que no tienen objeto observable para una extensión de VS Code:

| Sección omitida | Por qué no aplica |
| :--- | :--- |
| Entorno de hardware (temperatura, humedad, alimentación, bastidor) | El entregable es un VSIX; el entorno de ejecución es el VS Code del propio usuario |
| Ensayos de tipo, cribado por estrés ambiental, emisión e inmunidad EMC | No hay entidad física ni emisión electromagnética |
| Calibración metrológica, cadena de trazabilidad, incertidumbre de medida | No hay instrumento de medida; la exactitud la garantizan las aserciones, no los instrumentos |
| Seguridad eléctrica, puesta a tierra, rigidez dieléctrica | La misma razón |
| Revisión, verificación, validación y registro de cambios de diseño (9001C 8.3) | Repositorio de un solo mantenedor, sin revisor independiente; ese papel lo asumen la puerta del §8 y el protocolo de cambio del §12 |
| Planificación y personal (STP §5.2 / 5.3) | No existen cronograma ni asignación de roles que registrar |

Las secciones que se conservaron y se reescribieron en clave de software son: alcance, niveles y
tipos de prueba, entorno de prueba, inventario de ítems de prueba (trazabilidad del §7), criterios de
entrada y salida, trazabilidad de requisitos, registros de prueba, tratamiento de defectos y fallos,
y riesgo.

Esta nota existe para que una omisión deliberada no se confunda con un capítulo que falta.
