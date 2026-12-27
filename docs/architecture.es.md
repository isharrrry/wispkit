---
type: Guide
title: Arquitectura
description: La arquitectura en capas compartida por la extensión de VS Code, el host local Web/CLI independiente y el plugin DSH, la responsabilidad de cada módulo, un flujo de datos completo, el reparto host/webview de la visualización 3D y las compensaciones de diseño clave
tags: [architecture, vscode-extension, webview]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# Arquitectura

[English](architecture.md) | [中文](architecture.zh-CN.md) | **Español**

> Esta página refleja el árbol terminado de `refactor/nodejs-spec`: el nivel superior de `src/` contiene solo `application/`, `adapters/`, `composition/`, `ui/` y `main.ts`. Los antiguos `*Provider.ts` de la raíz, los directorios de dominio antiguos, los shims de compatibilidad y `src/test` ya no existen. El registro de decisiones y las excepciones están en las notas internas [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md) (solo chino).

## Capas

Wispkit es un núcleo con tres hosts. La extensión de VS Code y la herramienta local Web/CLI independiente se construyen desde el mismo árbol `src/` en dos bundles CJS distintos; el código host/cliente del plugin DSH vive en `src/adapters/inbound/dsh/`, su carcasa de publicación en `packages/wispkit-dsh/` (staging en `out/dsh-plugin/`), y reutiliza la lógica pura de graph3d y el bundle de front-end, pero no forma parte del VSIX.

```text
src/
  main.ts                         entrada independiente: compone el runtime y llama al adaptador CLI
  adapters/
    inbound/vscode/entry.ts       entrada de VS Code (14 líneas físicas: 4 de comentario + 8 de código): delega en composition/vscode.ts
    inbound/vscode/**             adaptadores de entrada de VS Code: 9 editores, paneles, vistas de árbol, comandos, ajustes
    inbound/cli/**                analizador de argumentos, presentadores de ayuda/versión, bucle de ejecución y códigos de salida
    inbound/http/**               servidor HTTP en bucle local, router, middleware de autenticación / guarda de rutas / Range, handlers de vistas
    inbound/dsh/**                código fuente Host/Client de DSH (plugin Cordis + cliente de navegador); staging en out/dsh-plugin/
    outbound/**                   VS Code, node:fs, node:child_process, apertura del sistema, sondas de almacenamiento, renderizador .NET, portapapeles
  application/
    <domain>/                     casos de uso, modelos, DTO, puertos y errores; sin vscode, sin módulos integrados de Node, sin paquetes npm
    shared/                       bytes, pathOps, planificación de terminal del sistema, formatos/parseo de medios, tablas i18n
    standalone/                   casos de uso de enrutamiento de vistas y guarda de raíz compartidos por los adaptadores CLI y HTTP
  composition/                    vscode.ts, standalone.ts, fábricas domains/*, container.ts, config.ts
  ui/                             constructores de páginas y plantillas de shell seguros para navegador; sin vscode, sin módulos integrados de Node, sin paquetes npm
media/                            front-ends de webview escritos a mano, componentes compartidos, scripts y CSS de las páginas renderizadas por el servidor (solo código fuente; los bundles de esbuild van a out/web/)
packages/wispkit-dsh/             carcasa de publicación del paquete separado wispkit-dsh (host DSH / dsh-ide-code); excluido del VSIX
```

Las capas y la dirección de dependencias permitida:

| Capa | Dónde | Puede depender de | No debe depender de |
|---|---|---|---|
| Núcleo de aplicación | `src/application/**` | otros paquetes de aplicación a través de su `index.ts` público (solo la capa de casos de uso), `application/shared/**` | `vscode`, módulos integrados de Node, cualquier paquete npm, `adapters/`, `composition/`, `ui/` |
| Constructores de UI | `src/ui/**` | índices públicos de `application` y `application/shared/**` | `vscode` o `@types/vscode`, módulos integrados de Node, paquetes npm, `adapters/`, `composition/` |
| Adaptadores de entrada | `src/adapters/inbound/**` | índices públicos de `application`, `application/shared/**`, tipos de puertos de salida | implementaciones de salida directamente; `composition/` (única excepción: el delgado `entry.ts` de VS Code) |
| Adaptadores de salida | `src/adapters/outbound/**` | puertos y DTO declarados por `application` | `composition/` |
| Composición y entradas | `src/composition/**`, `src/main.ts`, `src/adapters/inbound/vscode/entry.ts` | todas las capas | ninguna. Son los puntos centrales de ensamblaje entre hosts: `composition` es la única raíz de composición entre hosts, pero los adaptadores siguen haciendo `new` de ayudantes ligeros propios y pueden referenciar adaptadores en la misma dirección (la regla es de dirección, no una prohibición de todo `new` interno) |

`npm run check:arch` (dependency-cruiser, `.dependency-cruiser.cjs`) analiza todo `src/` y falla ante una violación o un ciclo; la ejecución medida da **0 violaciones, 227 módulos, 686 dependencias**. Las reglas son una barrera estática mecánica, no una sandbox de ejecución: complementan las reglas estrictas de ESLint sobre `src/application/**` y `src/ui/**`, y la capa de vitest de abajo. El registro de excepciones (EX-01 a EX-06) está en las notas de [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md).

## Puntos de entrada y formatos de compilación

El código fuente es ESM en todas partes: `package.json` declara `"type": "module"`; `tsconfig.json` usa `module: NodeNext`, `moduleResolution: NodeNext`, `verbatimModuleSyntax: true`, `strict: true` y `noUncheckedIndexedAccess: true`; las importaciones relativas llevan `.js`.

| Salida | Construida desde | Formato | Consumidor |
|---|---|---|---|
| `out/extension.cjs` | `src/adapters/inbound/vscode/entry.ts` mediante esbuild | CJS, `platform: node`, `target: node18`, empaquetado, `external: ['vscode']`, sin sourcemap | host de extensiones de VS Code; `package.json#main` apunta aquí |
| `out/wispkit.cjs` | `src/main.ts` mediante esbuild | CJS, `platform: node`, `target: node18`, **autocontenido** (las dependencias de ejecución `markdown-it`, `diff`, `mermaid` se incorporan al bundle), con banner shebang, sin sourcemap | entrada independiente `bin.wispkit` en Node |
| `out/**/*.js` | `tsc -p ./` | ESM | solo pruebas y hosts Node; no se empaqueta en el VSIX (`out/**/*.js` se ignora, igual que `out/node/**`) |
| `out/web/*.js` | 12 entradas de front-end mediante esbuild | IIFE, `platform: browser`, `target: es2020`; solo `graph3d` se minifica | `<script src>` dentro de las webviews de VS Code y de las páginas independientes |
| `out/web/mermaid-lib.js` | copiado de `node_modules/mermaid/dist/mermaid.min.js` | biblioteca UMD de navegador | la página `.mmd` independiente (`window.mermaid.render`) |

`npm run compile` ejecuta ambas etapas. Los recursos de las páginas independientes los sirve el adaptador HTTP desde el directorio `out/web` contiguo al bundle (`mediaRoot = path.join(__dirname, 'web')`).

## Paquetes de aplicación y su UI correspondiente

| Dominio | Paquete de aplicación (`src/application/…`) | UI / presentación (`src/ui/…` o `media/…`) | Notas |
|---|---|---|---|
| Markdown | `markdown/` — agregación de contribuciones, caso de uso `RenderMarkdown` y puerto de renderizador | `ui/markdown/{page,theme,mermaid-theme}.ts`, `media/markdown.js` | VS Code renderiza a través del puerto `markdown.api.render`; el host independiente renderiza con `markdown-it` en el handler HTTP y reutiliza el mismo front-end |
| Mermaid | el analizador de topología `graph3d/model/mermaid.ts` se reutiliza también para la insignia de estado | `ui/mermaid/{page,status}.ts`, `media/mermaid.js` | la vista previa 2D de `.mmd` en VS Code usa el script de vista previa Mermaid integrado del host; el host independiente carga `mermaid-lib.js` |
| Imágenes / vídeo | solo `shared/media/formats.ts` (clasificación de formatos) | `ui/image/page.ts`, `ui/video/page.ts`, `media/image.js`, `media/video.js` | el manejo de URL y mensajes específico del host queda en los adaptadores |
| HTML | nada aparte de la reescritura compartida de enlaces | `ui/html/page.ts` (envoltura CSP), `media/html.js` | CSP relajada por diseño; el enrutado de enlaces está en `ui/shared/links/**` |
| XAML | `xaml/` — casos de uso de render, analizador de salida, puerto del renderizador, errores | `ui/xaml/{page,highlight}.ts`, `media/xaml.js` | el renderizador real es el proceso `.NET` de salida; en la práctica solo Windows |
| Texto de solo lectura | `readonly/` — vista previa/truncado, asociaciones, casos de uso, puertos | `ui/readonly/{page,highlight}.ts`, `media/readonly.js` | el adaptador de VS Code lee solo el prefijo mediante `FsTextPrefixReader`; el lector de prefijos independiente lee el archivo y luego trunca la vista previa |
| Grafo 3D | `graph3d/` — `model/{markdown-elements,ascii,mermaid,mermaid-file,merge,layout,selection,sources,types,text-layout,node-image}.ts`, casos de uso, puerto de lectura de imágenes de nodo | `ui/graph3d/page.ts`, `media/graph3d.js` | el mismo modelo y bundle los reutilizan el servidor independiente y `wispkit-dsh` |
| Subárbol | `subtree/` — `model/{columns,sort,config,explorer-commands,file-actions,drop,path,types,wispkit-view}.ts`, casos de uso, puertos | `ui/subtree/{page,icon-theme}.ts`, `media/subtree.js` | el puerto del host de VS Code envuelve `workspace.fs`, terminales, herramientas y temas de iconos |
| Comparación | `compare/` — defaults, transfer, DTO, casos de uso | `ui/compare/page.ts`, `media/compare.js` | el adaptador de VS Code maneja `vscode.diff` y comandos; el independiente sirve `/api/diff` y dos paneles de directorio |
| Árbol de recursos | `resource-tree/` — `model.ts`, `paths.ts`, `storage-core.ts`, `transfer.ts`, `folder-state-cache.ts`, casos de uso, puertos | `ui/resource-tree/presentation.ts` | la vista de VS Code es un TreeView nativo (sin webview); el independiente dibuja su propia página CRUD |
| Almacenamiento | `storage/` — caso de uso `ListStorage`, modelo, puerto de sonda | ninguno (TreeView en VS Code) | sondas: `storage/{windows,darwin,linux}-storage-probe.ts` de salida |
| Accesos directos / ejecutables | `shell-link/` — modelo, política, reescritura, puertos, casos de uso; `executable/` — modelo PE, casos de uso | `ui/binary-view/{describe,page}.ts`, `media/binary.js` | el análisis es portable; la reescritura de accesos directos y los iconos reales solo existen en Windows |
| Host independiente | `standalone/` — enrutado de vistas (`model.ts`), guarda de raíz, puertos de runtime, DTO/errores | `ui/standalone/{shell,theme}.ts`, `media/standalone.js` | compartido por `adapters/inbound/cli/**` y `adapters/inbound/http/**` |
| Compartido | `shared/{bytes,path-ops,system-terminal}.ts`, `shared/i18n/**`, `shared/media/{formats,parse}.ts` | `ui/webview/{csp,i18n}.ts`, `ui/shared/{html,links/target,links/rewrite}.ts` | primitivas mínimas entre dominios; `shared` no puede depender de ningún paquete de negocio |

## Adaptadores y composición

**Entrada, VS Code (`src/adapters/inbound/vscode/`):**

| Archivo | Responsabilidad |
|---|---|
| `entry.ts` | 14 líneas físicas (4 de comentario + 8 de código; sigue ≤ 30): importación de tipos de `vscode` y delegación en `activateVscode` / `deactivateVscode`; sin lógica de negocio |
| `markdown/markdown-editor-provider.ts`, `markdown/media-actions.ts` | `CustomEditorProvider` de la vista Markdown; renderiza mediante el caso de uso inyectado, maneja mensajes de render / guardado / acciones de medios / drawio; lado host del menú contextual de medios |
| `mermaid/mermaid-editor-provider.ts` | editor de texto personalizado de `.mmd` / `.mermaid`; entrega el código al script de vista previa Mermaid integrado y enruta las entradas de fuente / 3D |
| `html/html-editor-provider.ts`, `image/image-editor-provider.ts`, `video/video-editor-provider.ts` | envoltura HTML con CSP relajada y enrutador de enlaces; vista de imagen (URI de webview, respaldo por fallo de decodificación, abrir externo / copiar ruta); vista de vídeo (`<video>`, respaldo al reproductor del sistema) |
| `xaml/xaml-editor-provider.ts`, `xaml/render-session.ts` | lee y guarda el código XAML, invoca el caso de uso de render, devuelve el PNG y el estado |
| `readonly/{readonly-editor-provider,intercept,state,read-preview}.ts` | proveedor del editor de solo lectura, interceptor de pestaña nativa, estado global del modo y barra de estado, ruta de lectura de la vista previa |
| `subtree/{subtree-panel,wispkit-view-command}.ts` | panel de subárbol en webviewPanel (lecturas diferidas, ordenación, operaciones de archivo, herramientas, lanzamiento de terminales); comando `wispkitView.open` |
| `graph3d/provider.ts` | webviewPanel 3D `wispkit.graph3d`: lee la fuente, construye la carga útil, actualiza; reabrir el mismo URI solo revela el panel existente |
| `resource-tree/provider.ts` | `TreeDataProvider` + `TreeDragAndDropController` para `wispkit.resourceTree`; comandos, escuchadores, confirmaciones atómicas mediante el caso de uso |
| `storage/storage-tree-provider.ts` | TreeView `wispkit.storage` alimentado por `ListStorage` |
| `binary-view/{binary-editor-provider,binary-presenter,commands,view-types}.ts` | páginas de propiedades `.lnk` / `.exe`, flujo de guardado del acceso directo (Windows), política de apertura, comandos contextuales |
| `commands/open-with.ts`, `config.ts` | comando `wispkit.openWith`; lee y normaliza cada ajuste `wispkit.*` (el objeto de configuración completo nunca se envía a una webview) |
| `webview/{nonce,link-open}.ts`, `media/webview-host.ts` | nonce de CSP, puente de apertura de enlaces, ayudantes compartidos del host para raíces de medios y rutas del portapapeles |

**Salida (`src/adapters/outbound/`):**

| Directorio | Implementaciones |
|---|---|
| `vscode/` | `markdown-renderer.ts` (ejecuta el comando oculto `markdown.api.render`), `binary-file-gateway.ts`, `subtree-file-system.ts`, `compare-file-system.ts`, `compare-vscode-io.ts`, `graph3d-node-image-reader.ts`, `icon-theme-source.ts`, `resource-tree-storage.ts`, `windows-explorer-drop.ts` |
| `xaml/` | `dotnet-xaml-renderer.ts` — lanza el proceso `.NET` `<renderer> render <in.xaml> <out.png> [--assembly <dll>]...` |
| `fs/`, `node-fs/`, `node-process/` | `text-prefix-reader.ts`; `NodeFileSystem`; `NodeProcessRunner` (host independiente) |
| `clipboard/` | `PowerShellClipboard` y su constructor de script comprobable |
| `storage/` | `windows-storage-probe.ts`, `darwin-storage-probe.ts`, `linux-storage-probe.ts` |
| `system/` | `node-path-ops.ts`, `system-open.ts`, `shell-link-open.ts`, `powershell-shortcut-writer.ts`, `system-terminal-launcher.ts`, `windows-file-icon-extractor.ts`, `resource-tree-node-runtime.ts` |

**Composición (`src/composition/`):**

- `vscode.ts` es la única raíz de composición de VS Code. `activateVscode(context)` fija primero el idioma de la interfaz con `vscode.env.language`, construye los dominios de subárbol y binarios, crea el modo de solo lectura y empuja cada disposable a `context.subscriptions`: dominio Markdown, Mermaid, XAML, imagen, vídeo, HTML, editor e interceptor de solo lectura, panel de subárbol y comando `wispkitView`, grafo 3D, árbol de recursos, vista de almacenamiento, editores de accesos directos y ejecutables con sus comandos, y `openWith`.
- `domains/*.ts` son fábricas por dominio (`markdown`, `html`, `image`, `video`, `xaml`, `readonly`, `graph3d`, `resource-tree`, `subtree`, `compare`, `binary`); conectan casos de uso con puertos de salida y proveedores de entrada. `composition` es la única raíz de composición entre hosts; los adaptadores siguen instanciando internamente objetos ligeros propios y pueden referenciar adaptadores en la misma dirección (por ejemplo ayudantes de sistema de salida): es una dirección controlada y comprobada, no una afirmación de que ningún adaptador llame nunca a `new`.
- `standalone.ts` construye el `StandaloneRuntime` que usan los adaptadores CLI y HTTP: `NodeFileSystem`, `NodeProcessRunner`, `openPathWithSystem`, `PowerShellClipboard`, `shortcutWriter: new PowerShellShortcutWriter()`, `pathOps` de plataforma, `ResolveView`, `GuardPath`, `ListStorage`.
- `container.ts` elige la sonda de almacenamiento según la plataforma; `config.ts` valida y congela la configuración del runtime.
- `main.ts` (27 líneas) crea el runtime independiente con el directorio de trabajo y la plataforma del proceso y traduce `UsageError` a código de salida 2 y cualquier error inesperado a 1.
- **Excepción conocida de enlace en tiempo de ejecución (EX-07)**: el núcleo de aplicación `resource-tree` conserva inyecciones de módulo `setPathOps`, `setIdGenerator` y `setTempNameFactory`; `configureNodeResourceTreeRuntime(platform)` (llamado desde `composition/domains/resource-tree.ts` y `compare.ts`) enlaza las implementaciones Node al arrancar. Es seguro con los runtimes actuales de un solo host, un solo proceso y una sola plataforma, pero dos plataformas o dos instancias configuradas de forma distinta en el mismo proceso Node sobrescribirían el enlace. Se registra como riesgo residual controlado en las notas internas [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md) (EX-07), no como eliminado.

## Un flujo de datos completo: abrir un `.md` en VS Code

1. **VS Code decide quién lo abre**: `.md` coincide con el selector de `wispkit.markdown` en `package.json`, `priority: default`, así que el host lo entrega a `MarkdownEditorProvider` de `adapters/inbound/vscode/markdown/`.
2. **La raíz de composición ya cableó el dominio**: `createMarkdownDomain(context)` construyó `RenderMarkdown` con `VsCodeMarkdownRenderer`; `adapters/inbound/vscode/config.ts` lee `wispkit.toc.*`, la tipografía y la configuración mínima del front-end al resolver.
3. **El host agrega contribuciones de terceros**: `application/markdown/contributions.ts` recorre `contributes["markdown.previewScripts"]` / `["markdown.previewStyles"]` de cada extensión como claves planas con puntos y une cada `extensionUri` a `localResourceRoots`.
4. **El host renderiza el cuerpo**: el caso de uso `RenderMarkdown` llama a su puerto de renderizador; `VsCodeMarkdownRenderer` ejecuta el `markdown.api.render` integrado con un objeto de documento (`{ uri, getText }`), de modo que los `markdownItPlugins` de terceros (mermaid, katex) se aplican.
5. **El host construye la página**: `ui/markdown/page.ts` ensambla el HTML (scripts con nonce, estilos, meta CSP, cuerpo inicial); `adapters/inbound/vscode/webview/nonce.ts` genera el nonce aleatorio.
6. **La webview carga**: `media/markdown.js` recibe el cuerpo, construye el árbol de índice (`media/shared/toc.js`), aplica el zoom del cuerpo, conecta la búsqueda Ctrl+F, enlaza el menú contextual de medios y el lightbox, e inicializa panzoom.
7. **Los scripts de terceros vuelven a renderizar**: el front-end despacha `vscode.markdown.updateContent` sobre `window`; el script mermaid integrado dibuja los `<div class="mermaid">` como SVG. El selector de tema Mermaid se persiste mediante mensajes al host.
8. **Interacción → mensaje de vuelta**: «Copiar código fuente» solo informa `{ action: 'copyText', kind, index }`; el proveedor resuelve el código con `application/shared/media/parse.ts` y escribe el portapapeles.
9. **Guardado (modo edición)**: el front-end envía el texto; el host sustituye el documento completo con un `WorkspaceEdit`, que cae en la pila de deshacer normal.

El mismo bundle `media/markdown.js` también corre en el host independiente, pero allí el handler HTTP entrega el HTML del cuerpo generado por `markdown-it` (con `html: false` y las imágenes relativas reescritas a `/file`) y pasa listas de contribuciones **vacías** — véanse las secciones multi-host de abajo para lo que eso cambia.

## El reparto host/webview de la visualización 3D

El panel 3D está construido deliberadamente como «el host solo aporta datos, el front-end solo dibuja»:

| Capa | Hace | No hace |
|---|---|---|
| Host / aplicación (`application/graph3d/**`, `ui/graph3d/page.ts`, `adapters/inbound/vscode/graph3d/provider.ts`) | lee la fuente Markdown o Mermaid; llama a `extractElementsForSource` para obtener los elementos del grafo (id, name, kind, language, línea inicial, fuente, nodos, aristas, grupos, notas de degradación); adjunta imágenes de nodo mediante el puerto de lectura; serializa `{ fileName, filePath, elements }` y lo escapa en HTML dentro de `<meta id="wispkit-3d-data">` | no toca three.js, no maqueta, no construye cadenas de script |
| Webview (`media/graph3d.js`, `out/web/graph3d.js`) | lee la carga de `<meta>`; selecciona / fusiona izquierda y derecha; llama a las funciones puras de maquetación para las coordenadas; dibuja burbujas, sprites de texto, aristas y flechas con three.js + OrbitControls | no lee archivos directamente, no accede a la API `vscode` |

El modelo graph3d no importa ni `vscode` ni three ni el DOM, así que el host de VS Code, el handler HTTP independiente, el host DSH y la webview lo comparten, y se prueba unitariamente en Node puro con **vitest**. El análisis de diagramas, el de árboles ASCII, la fusión por nombre, la maquetación de texto y la estrategia de layout viven en `src/application/graph3d/model/`; el front-end solo maneja selección, cámara y dibujo.

**Empaquetado de three.js**: `media/graph3d.js` importa `* as THREE` y `OrbitControls`; esbuild empaqueta three.js, OrbitControls y las fuentes compartidas de graph3d en `out/web/graph3d.js`. Es el único bundle de webview con `minify: true`; la salida medida es **856.982 bytes (unos 837 KB)**. Los otros 8 bundles de webview quedan sin minificar. No hay CDN ni petición de red en tiempo de ejecución. La vista `.mmd` independiente sirve además `out/web/mermaid-lib.js` (2.661.855 bytes, copiado de la dependencia de ejecución `mermaid`) para dibujar Mermaid 2D.

**CSP / nonce**: la página reutiliza la política estricta de `src/ui/webview/csp.ts` (la misma que la vista previa Markdown integrada): `default-src 'none'`; `script-src 'nonce-<aleatorio>'` sin `unsafe-inline`; `style-src` / `img-src` / `font-src` permiten el `cspSource` de la webview, `https:` y `data:` (los estilos también permiten `'unsafe-inline'`). La etiqueta `<script>` lleva el mismo nonce y los datos del grafo viven solo en un atributo `data-*` escapado. Las páginas HTTP independientes reutilizan esta función y añaden `connect-src 'self'` para el puente de mensajes fetch. La vista HTML es la excepción deliberada: su propia CSP relajada permite los scripts en línea y http(s) de la página (véase [limitaciones conocidas](limitations.es.md)).

**Estructura de archivos**:

| Ruta | Responsabilidad |
|---|---|
| `src/application/graph3d/model/markdown-elements.ts` | extrae elementos de grafo del Markdown: vallas / árboles desnudos en el cuerpo, nombres y deduplicación, `MAX_ELEMENTS` 200 |
| `src/application/graph3d/model/ascii.ts` | análisis de árboles Unicode / ASCII, `MAX_NODES` 600 |
| `src/application/graph3d/model/mermaid.ts` | analizador del subconjunto de topología Mermaid: 12 tipos de diagrama + respaldo genérico en cadena por líneas |
| `src/application/graph3d/model/mermaid-file.ts` | archivos `.mmd` / `.mermaid` independientes: un elemento por archivo, nombrado por `title` y luego por el nombre del archivo |
| `src/application/graph3d/model/sources.ts` | despacha el análisis multi-elemento de Markdown o el de un solo elemento Mermaid según la extensión |
| `src/application/graph3d/model/merge.ts` | fusión de nodos homónimos de izquierda y derecha, reasignación de id / grupo a la derecha, deduplicación de aristas |
| `src/application/graph3d/model/layout.ts` | layout 3D: árbol radial, capas con SCC colapsado, fuerza dirigida determinista, capas compactas, FR-3D de capa Louvain, separación mutex del grafo fusionado, secuencia, cuadrante, marcadores `void` colgantes |
| `src/application/graph3d/model/selection.ts`, `text-layout.ts`, `node-image.ts` | restauración de la selección tras refrescar; medición y ajuste de sprites de texto; carga de imagen del nodo |
| `src/application/graph3d/use-cases.ts`, `node-image-reader.ts` | caso de uso `attachNodeImages`, puerto de lectura, exportaciones públicas |
| `src/ui/graph3d/page.ts` | esqueleto de la página, CSP, nonce, `<meta>` de carga útil |
| `src/adapters/inbound/vscode/graph3d/provider.ts` | ciclo de vida del panel de VS Code, registro del comando, lectura de fuentes, mensajes de refresco |
| `src/adapters/outbound/vscode/graph3d-node-image-reader.ts` | lecturas de archivo de VS Code para las imágenes de nodo |
| `media/graph3d.js` · `.css` | interacción y estilos del front-end |
| `out/web/graph3d.js` | salida de esbuild (con three.js) |

**Un flujo de datos 3D (VS Code)**:

1. El usuario hace clic derecho en un `.md` / `.mmd` en el Explorador (o ejecuta `wispkit.graph3d.open` desde la paleta de comandos).
2. `registerGraph3d` (`composition/domains/graph3d.ts`) resuelve el proveedor; el proveedor lee la fuente con `workspace.openTextDocument` y llama al caso de uso de aplicación.
3. `extractElementsForSource` analiza el texto y produce los elementos del grafo; el constructor de página genera nonce / CSP / URIs de recursos y pone la carga en `<meta>`.
4. `media/graph3d.js` lee la carga y selecciona el primer elemento a la izquierda; el usuario puede seleccionar uno a la derecha.
5. En cada cambio de selección / fusión / espaciado el front-end llama a las funciones puras de layout para las coordenadas de nodos y aristas, y luego three.js reconstruye la escena.
6. Al pulsar Actualizar se envía `wispkit.graph3d.refresh`; el host relee el archivo y responde `wispkit.graph3d.elements`, o `wispkit.graph3d.error` si falla.

El host independiente y `wispkit-dsh` alimentan el mismo esqueleto de página y el mismo bundle `out/web/graph3d.js`; solo cambian el adaptador de entrada y el puerto de lectura de fuentes.

## Las capas de la gestión de recursos personalizada

La gestión de recursos sigue el mismo modelo de interacción del árbol de ensamblaje de drawcode: **`TreeDataProvider` + `TreeDragAndDropController`**, comandos del título de la vista y del contexto de cada nodo, arrastres internos y soltados desde el Explorador. Solo cambia el almacenamiento: drawcode guarda su árbol en `workspaceState`, mientras Wispkit debe permitir editarlo externamente, exportarlo, importarlo y recargarlo con Actualizar, así que vive en un archivo JSON normal dentro del espacio de trabajo (`.WispkitView/resource-tree.json` por defecto).

| Capa | Archivo | Depende de | Responsabilidad |
|---|---|---|---|
| Host / vista | `adapters/inbound/vscode/resource-tree/provider.ts` | `vscode` | implementa `TreeDataProvider` y `TreeDragAndDropController`; crea el `TreeView`; registra los comandos `wispkit.resourceTree.*`; recarga ante cambios de configuración / espacio de trabajo; confirma cada cambio como una escritura atómica |
| Casos de uso y puertos | `application/resource-tree/{use-cases,ports,dto,errors}.ts` | puro | operaciones que consume el proveedor; cableadas por `composition/domains/resource-tree.ts` |
| Capa de datos pura | `application/resource-tree/model.ts` | nada (ni `vscode` ni `fs`) | tipos de nodo, análisis y saneamiento, serialización, alta/baja/movimiento/renombrado, detección de ciclos, topes de id, nodos y profundidad |
| Capa de rutas | `application/resource-tree/paths.ts` | abstracción de operaciones de ruta | ruta almacenada ↔ ruta absoluta: marcadores de espacio de trabajo, rutas absolutas fuera del espacio, normalización de mayúsculas |
| Lógica de almacenamiento pura | `application/resource-tree/storage-core.ts` | abstracción de operaciones de ruta | resolución de configuración y diagnóstico de valores inválidos, decodificación UTF-8 con BOM, rutas temporales hermanas, escritura atómica |
| Adaptador de almacenamiento | `adapters/outbound/vscode/resource-tree-storage.ts` | `vscode` | asigna la resolución a un `vscode.Uri` (conservando esquemas de espacios remotos / virtuales), lecturas y escrituras `workspace.fs` más escritura atómica |
| Importar / exportar | `application/resource-tree/transfer.ts` | model | `planImport`: rechaza archivos inválidos, resume avisos de reparación, construye el texto de confirmación de reemplazo |
| Caché de estado de carpetas | `application/resource-tree/folder-state-cache.ts` | abstracción de operaciones de ruta | caché `directory` / `file` / `missing` con TTL de 30 s, tope LRU (2000), deduplicación de peticiones en curso y cola de stat con concurrencia limitada (8) |
| Contrato de presentación | `ui/resource-tree/presentation.ts` | solo tipos | estado de carpeta (incluido `unknown` antes de que vuelva la comprobación asíncrona), texto de descripción / tooltip, comando de clic |

**Un flujo de datos del árbol de recursos**:

1. `registerResourceTree` crea el `TreeView` y el proveedor, y registra los comandos, el escuchador de configuración y el de carpetas del espacio de trabajo.
2. Arranque / actualización: `currentStorageResolution()` resuelve `wispkit.resourceTree.file` con el resolvedor puro de almacenamiento (por defecto: `.WispkitView/resource-tree.json` del primer espacio de trabajo) → `readStore` llama primero a `stat`; un archivo ausente produce un árbol vacío, mientras que un directorio / error de permisos / JSON inválido produce un `error`.
3. `model.parseStoreJson` analiza y sanea: tipos desconocidos, carpetas sin `path`, ids duplicados y nodos por encima de los topes o demasiado profundos se convierten en `warnings`; cuando hay un `error`, el árbol actual **no se reemplaza** y no se escribe nada.
4. El `TreeView` pide `getChildren`; las funciones de presentación deciden el estado, la descripción y el comando de clic de cada elemento. Los estados de carpeta se precargan de forma asíncrona con `workspace.fs.stat` y se cachean; `getTreeItem` solo lee la caché, así que nunca se bloquea con IO síncrono de disco.
5. Alta / baja / movimiento / arrastre: el proveedor llama a las funciones puras del modelo para obtener un **store inmutable nuevo** (el antiguo no se toca), luego confirma con `serializeStore` → escritura atómica (archivo temporal hermano + `rename`); si tiene éxito sustituye el árbol en memoria y llama a `fire()`, y si falla el árbol en memoria conserva el valor anterior.
6. Importar: `planImport` decide si el archivo se puede importar y produce el texto de aviso / confirmación; solo después de confirmar la capa de comandos reemplaza el store. Exportar reutiliza `serializeStore`.
7. Ediciones externas: no hay vigilancia de archivos, así que el usuario pulsa Actualizar y se repiten los pasos 2–4; cambiar `wispkit.resourceTree.file` o las carpetas del espacio de trabajo también dispara una recarga.

El host independiente guarda su propio árbol de recursos en `<root>/.wispkit/resource-tree.json` y reutiliza `application/resource-tree/model.ts` para CRUD, importación y exportación; no reutiliza el TreeView de VS Code, los marcadores ni el arrastrar y soltar.

**¿Por qué no `workspaceState`?** El requisito es «editable externamente, exportable, importable, recargable con Actualizar». `workspaceState` es almacenamiento privado de la extensión que el usuario no puede ver ni editar; un archivo JSON normal en el espacio de trabajo convierte todo eso en operaciones de archivo corrientes manteniendo la interacción de árbol de drawcode. El precio es tener que manejar nosotros mismos ediciones concurrentes, archivos rotos y escrituras atómicas (véase [limitaciones conocidas](limitations.es.md)).

## La capa de localización

Tres propiedades abaratan la localización aquí, y una la hace fácil de estropear.

**La clave de mensaje es la cadena fuente en chino simplificado.** `src/application/shared/i18n/messages/` contiene ocho archivos de dominio (`common`, `subtree`, `subtreeHost`, `compare`, `graph3d`, `media`, `resources`, `binary`), cada uno exporta tablas `EN` y `ES` tipadas `as const`. `src/application/shared/i18n/index.ts` las fusiona y expone `t(key, params)`, usado por la aplicación, las páginas y las vistas web por igual; el chino no necesita tabla porque la clave ya es el texto chino. Las tablas fusionadas tienen **958 claves cada una** (medido sobre `out/application/shared/i18n/messages/index.js` compilado; los conjuntos de claves inglés y español son idénticos). Una traducción ausente degrada a chino legible en vez de una etiqueta vacía o una clave en crudo.

**El host inyecta, el front-end no lleva nada.** `src/ui/webview/i18n.ts` serializa la tabla del idioma activo en una etiqueta `<meta id="wispkit-i18n">` de cada página; `media/shared/i18n.js` la lee una vez al cargar y expone `t()` a los bundles del front-end. Un bundle sirve a los tres idiomas; cambiar de idioma requiere recargar la ventana porque el idioma se fija al activar (`setLocale(vscode.env.language)` en `composition/vscode.ts`).

**La superficie del manifiesto es otro mecanismo.** Los títulos de comando y las descripciones de ajustes pasan por `package.nls.json` / `package.nls.zh-cn.json` / `package.nls.es.json` (92 claves cada uno), la única superficie que el host lee antes de activar. Ningún mecanismo sustituye al otro, así que un comando nuevo toca ambos.

**Lo que la hace fácil de estropear** es que ambos mecanismos fallan en silencio. Una cadena que nunca se extrajo, o que se extrajo pero nunca se tradujo, compila, pasa el lint y supera las pruebas de comportamiento; el hueco solo aparece en la pantalla del usuario. Por eso `tests/unit/regression/i18n/localizationCoverage.test.ts` recorre los puntos de llamada a `t(` en el código y falla cuando falta una clave en cualquiera de las dos tablas, y por eso el mismo archivo compara los conjuntos de claves de los tres paquetes de manifiesto. `tests/unit/regression/package/explorerCommandsLabels.test.ts` protege la falla adyacente: un comando aportado cuyo título no se puede resolver no debe degradar a una clave en crudo, ni a varias entradas que todas digan `Open`.

## Arquitectura multi-host

### Extensión de VS Code (el host original)

`out/extension.cjs` es el único artefacto de ejecución que carga VS Code (`package.json#main`; el paquete contribuye 9 editores personalizados, 2 vistas, comandos, menús y 19 ajustes). Lleva el conjunto completo de funciones y todas las integraciones del ecosistema de VS Code. Su historial en máquina real (VS Code 1.137.0 en Windows) es anterior a la refactorización; el bundle refactorizado solo se comprobó cargándolo en Node con un doble de `vscode` y revisando la estructura del VSIX. Véase el límite de verificación en [limitaciones conocidas](limitations.es.md).

### Host local Web / CLI independiente (`out/wispkit.cjs`)

`src/main.ts` → `adapters/inbound/cli/run.ts` → `adapters/inbound/http/server.ts`. El `bin` de `package.json` asigna `wispkit` a `out/wispkit.cjs`; el bundle es autocontenido, así que solo necesita Node y el directorio `media/`.

| Comando | Comportamiento |
|---|---|
| `wispkit open <archivo> [--view <tipo>]` | inicia el servidor de bucle local con el directorio del archivo como raíz, imprime la URL y abre el navegador predeterminado en `/view?path=…[&view=…]`; `--view` anula el enrutado por extensión |
| `wispkit web [--root <dir>] [--port <n>] [--host <h>] [--open] [--token <t>]` | sirve el shell para un directorio raíz (por defecto el actual), puerto aleatorio por defecto (`0`), token aleatorio salvo que se indique, navegador abierto solo con `--open` |
| `wispkit serve <archivo\|dir> [--view <tipo>]` | alias de `open` (abre el shell independiente en el objetivo) |
| `wispkit --help` / `-h`, `--version` / `-V` | ayuda / `wispkit 0.2.20`, salida 0 |

Vistas aceptadas por `--view`: `markdown`, `mermaid`, `image`, `video`, `html`, `xaml`, `readonly`, `binary`, `graph3d`, `subtree`, `compare`, `storage`. Sin una vista explícita válida, un directorio abre `subtree` y un archivo se enruta por extensión (`.md`/`.markdown` → Markdown, `.mmd`/`.mermaid` → Mermaid, `.html`/`.htm` → HTML, `.xaml`/`.xaml.cs` → XAML, `.lnk`/`.exe` → página de propiedades binaria, vídeos conocidos → vídeo, imágenes conocidas → imagen, todo lo demás → texto de solo lectura). Códigos de salida: 0 éxito, 2 error de argumentos, 3 error de configuración (p. ej. raíz inaccesible), 4 fallo de arranque, 130 interrumpido (SIGINT/SIGTERM). Los valores desconocidos de `--view` los ignora el caso de uso de enrutado y caen al enrutado por extensión.

**Modelo de seguridad** (ninguna ruta exenta: todas, incluidas `/` y los recursos estáticos, pasan la misma comprobación):

- **Solo bucle local.** El host usa `127.0.0.1` por defecto; `--host` acepta solo `127.0.0.1`, `localhost` o `[::1]` (cualquier otro valor es error de uso). Sin TLS.
- **Token de sesión.** Se genera un token aleatorio de 32 bytes en hex salvo que `wispkit web --token` lo indique. Se acepta desde la cookie `wispkit_token`, la cabecera `x-wispkit-token` o el parámetro de consulta `token`. La respuesta del shell establece `wispkit_token=<token>; Path=/; HttpOnly; SameSite=Strict`; la URL impresa lleva el token de consulta. Token ausente o incorrecto → HTTP 403.
- **Host / Origin / Sec-Fetch-Site.** La cabecera `Host` debe nombrar un host de bucle local; si hay `Origin`, su host debe igualar a `Host`; `Sec-Fetch-Site: cross-site` se rechaza. Esto bloquea DNS rebinding y peticiones entre sitios desde otros orígenes del navegador.
- **Lista blanca por `realpath` en cada ruta que toca el servidor.** Las lecturas se resuelven con `realpath` y deben quedar dentro de la raíz; las escrituras resuelven el directorio padre y comprueban la misma frontera; los enlaces simbólicos que escapan se rechazan y las violaciones salen como HTTP 403 de la guarda de rutas. Cubre `/view`, `filePath` de `graph3d.refresh`, padres de `saveText` / `newFile` / `newFolder`, fuentes de `rename`, cada origen y destino de `wispkit.subtree.fileAction` (`delete`, `rename`, `moveTo`, `drop`, `cut`, `copy`, `paste`, `open`, `openInSystemExplorer`), orígenes y destinos de comparación y la carpeta de `systemTerminal`. `openExternal` y `copyPathToClipboard` también validan contra la raíz las rutas locales del sistema de archivos (los destinos no locales de `openExternal` se limitan a `http(s)`, `mailto`, `tel`, `vscode`, `vscode-insiders`); las rutas guardadas en el portapapeles en memoria ya son rutas canónicas permitidas y se vuelven a comprobar al pegar. Los nombres de `rename`, `newFile` y `newFolder` rechazan vacío, `.` / `..`, rutas absolutas, `/`, `\` y NUL.
- **Recursos estáticos.** `/assets/*` solo se lee bajo el `mediaRoot` configurado; se rechaza el cruce con `..` y los archivos desconocidos devuelven 404. No hay lectura arbitraria de archivos a través de recursos estáticos.
- **CSP y escape de salida.** Markdown, solo lectura, XAML, graph3d, subárbol, comparación y el shell usan la política estricta con nonce (más `connect-src 'self'`); imagen y vídeo conservan sus políticas `img-src` / `media-src`. La página Mermaid 2D usa nonce estricto con solo estilos en línea, escapa el título con `escapeHtml` y serializa el código del diagrama y la ruta del archivo con `jsonForScript`, de modo que un título o código con `</script>` no puede salir del script en línea. La vista HTML usa deliberadamente la política relajada, se sirve en el mismo origen y no tiene sandbox de iframe: **abre solo HTML confiable y nunca entregues el token de sesión a contenido no confiable**; aun allí, las acciones y herramientas que puede pedir al servidor siguen confinadas a la lista blanca de raíz descrita arriba.
- **Límite del cuerpo de la petición.** Los cuerpos JSON que lee `readJsonBody` (`POST /api/message`, `POST /api/resource-tree`) tienen un límite de **2 MiB**; superarlo aborta la lectura y devuelve HTTP 413 `请求体过大` en vez de acumular sin límite.
- **La ejecución de herramientas del subárbol está deshabilitada en el host independiente.** `wispkit.subtree.tool` devuelve siempre `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`. El host independiente no lee ningún archivo de herramientas, no expande las plantillas `${path}` / `${folder}` y no lanza ningún proceso de herramienta; las herramientas propias siguen siendo una capacidad exclusiva de VS Code, donde se configuran mediante `wispkit.subtree.tools`; el host independiente conserva el CRUD de archivos del subárbol, la terminal del sistema y la apertura con el sistema, mientras que los modos de ejecución de terminal de VS Code no se aplican aquí. Protecciones de escritura relacionadas: el directorio `.wispkit` está reservado al servidor (allí vive el almacén del árbol de recursos), así que las acciones de archivo del usuario sobre `.wispkit` se rechazan con `不能写入 .wispkit 保留目录`; las escrituras rechazan destinos que sean enlaces simbólicos (`拒绝写入符号链接`) y `newFile` / `newFolder` rechazan objetivos ya existentes. El límite del cuerpo JSON de **2 MiB** con HTTP 413 `请求体过大` sigue vigente.

**Rutas** (`adapters/inbound/http/router.ts`):

| Método y ruta | Propósito |
|---|---|
| `GET /` o `/index.html` | shell renderizado por el servidor (`ui/standalone/shell.ts`): conmutador de capacidades en la barra lateral, recientes en `localStorage`, árbol de archivos vía `/api/tree`; establece la cookie HttpOnly del token |
| `GET /view?path=<p>[&view=<kind>]` | primero resuelve `p` con la lista blanca de raíz por `realpath` (fuera / inexistente → respuesta de error); después renderiza la página del tipo de vista resuelto |
| `GET /file?path=<p>` | sirve bytes del archivo con su tipo MIME; admite `Range: bytes=…` de un solo rango → 206 + `Content-Range`, rango inválido → 416, si no 200 + `Accept-Ranges: bytes` |
| `GET /dir/?p=<dir>&r=<rel>` | sirve archivos relativos a un directorio; se usa como `<base>` de la vista HTML para que CSS / JS / imágenes relativos se resuelvan dentro de la raíz |
| `GET /assets/*` | JS / CSS estáticos de `out/web/` |
| `GET /api/tree?path=<dir>` | un nivel de directorio para el árbol del shell (directorios primero, ordenados por nombre) |
| `GET /api/diff?left=<a>&right=<b>` | diff unificado línea a línea de dos archivos de texto dentro de la raíz mediante el paquete `diff` (3 líneas de contexto) |
| `GET /api/resource-tree`, `POST /api/resource-tree` | lee / modifica el árbol de recursos independiente guardado en `<root>/.wispkit/resource-tree.json`; acciones POST: `export`, `import` (`replace` / `merge`), `addGroup`, `addFolder`, `rename`, `remove`, `move`, `moveUp`, `moveDown` |
| `POST /api/message` | puente de mensajes para las páginas del navegador, cuerpo JSON, devuelve JSON |

Las páginas del navegador corren dentro del servidor independiente, no dentro de una webview de VS Code. `handlers/view.ts` inyecta un pequeño doble de `acquireVsCodeApi` cuyo `postMessage(msg)` hace `fetch('/api/message', { method: 'POST', body: JSON.stringify(Object.assign({ path: <parámetro path de la URL de la página> }, msg)) })`; `getState` / `setState` no hacen nada. Los bundles compartidos del front-end funcionan así sin cambios. Mensajes que `handlers/message.ts` realmente maneja: `wispkit.save` / `wispkit.saveText` (escribe texto en un archivo dentro de la raíz), `wispkit.media.openExternal`, `wispkit.media.copyPath`, `wispkit.media` con `action: 'copyPath'`, `wispkit.openLink` (destinos externos o de archivo abiertos mediante el abridor del sistema), `wispkit.binary.openSystem`, `wispkit.binary.save`, `wispkit.subtree.read|sort|open|systemTerminal|tool|fileAction`, `wispkit.compare.read|open|copyPath|fileAction`, y `wispkit.graph3d.refresh`. Cualquier otro devuelve `{ ok: false, message: '未知消息…' }`. `wispkit.binary.save` (`saveShortcut`) rechaza primero fuera de Windows con `{ type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' }`; en Windows resuelve el `.lnk` a través de la lista blanca `realpath` de la raíz para lecturas, lee y analiza el acceso directo existente, aplica `diffShortcutEdits` solo a los campos enviados (`targetPath`, `arguments`, `workingDirectory`, `description`) y llama a `shortcutWriter.rewrite` solo si hay cambios (sin cambios → `info` «没有需要保存的改动。」; éxito → `ok` «已保存，属性已刷新。」). El writer, mediante el anfitrión de scripts de Windows, reescribe solo los campos modificados; icono, tecla rápida y campos intactos se conservan. Nota de la 4.ª ronda: el puente se inyecta al principio de `<head>` (tras el meta charset, antes de cualquier script de página o meta CSP del usuario); un `msg.path` explícito tiene prioridad y el path de la URL solo es el valor por defecto; la respuesta puede ser un array (root + level al cambiar la raíz en comparación) y el puente despacha cada elemento; comparación añade `wispkit.compare.navigate` / `.up` / `.refresh`, y leer un subdirectorio no sobrescribe la raíz del panel.

`wispkit.graph3d.refresh` resuelve `filePath` con la misma lista blanca de raíz antes de leer. `wispkit.subtree.systemTerminal` valida la carpeta con la lista blanca de raíz antes de planificar el comando de lanzamiento de la plataforma. Todas las operaciones de archivo del subárbol comparten las comprobaciones `realpath` / raíz y la validación de nombres descritas en el modelo de seguridad; el mensaje de herramienta se rechaza directamente en el host independiente (las herramientas propias son solo de VS Code); las escrituras de archivo del usuario dentro del directorio reservado `.wispkit` se rechazan, los destinos de escritura que son enlaces simbólicos se rechazan y `newFile` / `newFolder` rechazan objetivos ya existentes.

`handlers/view.ts` renderiza las páginas con los constructores compartidos de `ui/`: Markdown (`markdown-it` con `html: false`, `linkify: true`, imágenes relativas reescritas a `/file`), Mermaid 2D (página en línea que carga `/assets/mermaid-lib.js`, botones renderizar / fuente / abrir 3D), imagen, vídeo, HTML, XAML, texto de solo lectura (el adaptador lee el archivo y luego trunca la vista previa a 64 KB / 800 líneas), página de propiedades binaria, graph3d, subárbol, comparación y almacenamiento.

### Host del plugin DSH (`packages/wispkit-dsh/`, paquete `wispkit-dsh`)

`wispkit-dsh` es un paquete independiente (`name: wispkit-dsh`, `version: 0.1.0`, `type: module`): código fuente Host/Client en `src/adapters/inbound/dsh/`, carcasa de publicación en `packages/wispkit-dsh/`, staging en `out/dsh-plugin/`. No forma parte del VSIX raíz (excluido por `.vscodeignore`) y es un host para DSH a través de la API v2 de extensiones de `dsh-ide-code` (servicio `ideCode`); no es una extensión de VS Code.

| Parte | Archivo | Responsabilidad |
|---|---|---|
| Mitad host | `src/adapters/inbound/dsh/index.js`, `host/graph3d.js` | plugin Cordis que inyecta `webServer`; registra rutas del mismo origen bajo `/wispkit` |
| Bundle puro del host | `out/dsh-plugin/host/pure.js` | bundle ESM de esbuild con la lógica reutilizable de graph3d de Wispkit (`graphSourceKind`, `extractElementsForSource`, `attachNodeImages`, `renderGraph3dPage`, setters de locale i18n, generador de nonce) construido desde `out/node/application/…`, `out/node/ui/…`, `out/node/adapters/…` |
| Mitad cliente | `src/adapters/inbound/dsh/client/index.js` → `client.js` | React compartido; `inject: ['ideCode']`; registra herramienta, comando, panel lateral y menú; envuelto en `window.__ModuleLoader__.load` |
| Medios | `out/dsh-plugin/media/graph3d.{js,css}` | copiados de `out/web/graph3d.js` y `media/graph3d.css` de Wispkit |
| Compilación | `packages/wispkit-dsh/scripts/build.mjs` | produce las salidas anteriores; reutiliza el esbuild del `node_modules` raíz, sin instalación aparte |
| Autoprueba / sondas | `tests/dsh/selftest.mjs`, `tests/dsh/probes/verify*.mjs`, `tests/artifacts/acceptance/dsh/legacy-verify/`, `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | autoprueba 23/23 (añade rechazo de `root` fuera de las raíces y de escape por enlace simbólico para `/wispkit/api/list?root`); evidencia registrada en DSH real: `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` 16/16, `tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json` 16/16 (sonda de la API `dsh-ide-code` de aguas arriba). `tests/artifacts/acceptance/dsh/legacy-verify/` y `tests/artifacts/acceptance/dsh/legacy-verify-v2/` están en `.gitignore`, pero se conservan en disco como artefactos locales (véase [compilación y verificación](build-and-verify.es.md)) |

Rutas del host (todas de solo lectura):

| Ruta | Comportamiento |
|---|---|
| `/wispkit/asset/<name>` | sirve solo `graph3d.js` / `graph3d.css` de la lista blanca; cualquier otro nombre → 404 |
| `/wispkit/page?file=<ruta>&theme=<dark\|light>` | renderiza la página graph3d para un archivo fuente; pasa la clase de tema y la CSP de página `default-src 'none'; script-src 'self' 'nonce-…'; img-src 'self' data:` |
| `/wispkit/api/health` | `{ ok: true, name: 'wispkit-dsh', roots }` |
| `/wispkit/api/parse?file=<ruta>` | analiza un archivo fuente permitido y devuelve elementos de grafo |
| `/wispkit/api/list[?root=<dir>]` | lista archivos `.md` / `.markdown` / `.mmd` / `.mermaid` permitidos bajo las raíces (profundidad y cantidad limitadas); si se pasa `root`, primero se valida con `realpath` dentro de las raíces permitidas (fuera → 403, inexistente → 404, no es directorio → 400), y se omiten escapes por enlace simbólico / junction |

Frontera de seguridad: toda ruta se resuelve con `realpath` y debe caer dentro de una raíz permitida; las raíces provienen de la variable de entorno `WISPKIT_ROOTS` (separadas por punto y coma, `WISPKIT_ROOT` aceptada como respaldo) o, si no está definida, del directorio `demo/` propio del plugin. La enumeración canonicaliza cada raíz y debe rechazar un `root` fuera de las raíces permitidas; también rechaza escapes por enlace simbólico / junction que resuelvan fuera. Solo son legibles las cuatro extensiones de fuente y las imágenes referenciadas relativamente por esas fuentes; las rutas nunca escriben. No se expone lectura arbitraria de rutas. El plugin no persiste estado.

Registros del cliente (apiVersion 2): `registerTool({ id: 'wispkit.graph3d', … })` renderiza la página de herramienta 3D de solo lectura; `registerCommand({ id: 'wispkit.openGraph3d', … })` abre esa herramienta; `registerSidebarPanel({ id: 'wispkit.panel', … })` lista archivos permitidos y abre el archivo pulsado en la herramienta 3D; `registerMenu({ id: 'wispkit.openGraph3d.menu', location: 'explorerEntry', … })` añade «Abrir con Wispkit el gráfico 3D» al menú contextual del árbol de archivos. Todos los registros se envuelven en `ctx.effect`, así que Cordis los elimina al descargar el plugin. El panel recibe una ruta relativa al espacio de trabajo; el cliente concatena `root + path` y el Host la sigue validando contra `WISPKIT_ROOTS` (fuera → 403, y la página de la herramienta conserva un campo de ruta manual).

### Matriz de capacidades por host (implementación y estado de verificación)

Leyenda: **completo / básico** = implementado y ejercitado con la evidencia indicada; **parcial** = solo existe el subconjunto listado; **no implementado** = este host no lo registra o no lo maneja; **no revalidado** = existe evidencia histórica en máquina real anterior a la refactorización, pero la compilación refactorizada no se ejercitó en un host real. Tipos de evidencia abreviados: *unit* = vitest (**144 archivos / 1.647 casos**, todos pasando; incluye los 19 casos de contrato de seguridad en `tests/contract/http/security.test.ts`, los 5 casos de guardado de `.lnk` en `binary-save.test.ts` y el resto de la suite de contrato); *E2E* = `npm run test:e2e` (Web local independiente + Edge del sistema headless, 11 etapas / 6 capturas; el subárbol afirma filas reales `rows > 0`, el árbol de recursos afirma el ciclo completo addGroup → rename → export → import → remove y que el nodo importado ya no aparece en la siguiente exportación, el tema afirma una respuesta real a `emulateMedia({ colorScheme: 'dark' })`; `/favicon.ico` se responde con 204 para evitar ruido del favicon, el script registra la lista de URLs con respuesta 404 — ninguna en esta ejecución — y afirma que todo error de consola / página no favicon es 0); *DSH real* = `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (perfil DSH aislado + Edge; resumen v2 16/16, autoprueba 23/23, sonda de documento editable de aguas arriba 16/16). La columna de VS Code es evidencia histórica en máquina real anterior a la refactorización y no pasa a «revalidada» por esta actualización.

> **Nota de la cuarta ronda (2026-12-26)**: en la columna VS Code de abajo, «no revalidado» se refiere a que la interacción profunda no se volvió a probar una a una; la cuarta ronda ejecutó `tools/acceptance/vscode-gui.mjs` en VS Code real 1.151.1 / 1.137.0 / 1.71.2, abriendo los 9 editores personalizados y las 2 vistas y verificando el modo de solo lectura (21/21 pasos en cada uno), por lo que abrir/renderizar sí está revalidado. La evidencia de Edge visible independiente (22/22) y DSH visible (25/25) está en [Compilación y verificación](build-and-verify.es.md).

| Capacidad | VS Code | Web local / CLI independiente | Plugin DSH (`wispkit-dsh`) |
|---|---|---|---|
| Markdown | conjunto completo (evidencia histórica en máquina real); **abrir/renderizar revalidado en la 4.ª ronda; interacciones profundas no revalidadas** tras la refactorización en un host VS Code real | básico: cuerpo con `markdown-it` + front-end compartido, índice / barra / zoom / tema; edición y guardado mediante `/api/message`, verificado por E2E con un POST directo; sin `markdown.api.render`, sin scripts / estilos de vista previa de terceros, sin drawio, sin render de Mermaid dentro de Markdown (contribuciones vacías) | **no implementado** (solo la herramienta 3D; sin vista previa Markdown) |
| Mermaid 2D | la vista `.mmd` delega en la extensión de vista previa Mermaid instalada / integrada; **abrir/renderizar revalidado en la 4.ª ronda; interacciones profundas no revalidadas** | básico: página `.mmd` dedicada con `mermaid-lib.js` incluido, botones renderizar / fuente / abrir 3D; el E2E solo afirma que la biblioteca cargó, no que se dibujara un SVG | **no implementado** |
| Imágenes | completo: zoom / desplazamiento, menú contextual, guardar como / respaldo (histórico) | básico: vista de imagen compartida con zoom / desplazamiento sobre `/file`; el E2E verifica que la imagen se decodifica; el menú contextual solo copia ruta / abre externo; «guardar como» no se maneja | **no implementado** |
| Vídeo | vista `<video>` completa + respaldo al reproductor del sistema (histórico) | básico: vista de vídeo compartida sobre `/file` con Range (206/416 verificado por pruebas de contrato); la UI de reproducción real no está cubierta por el E2E | **no implementado** |
| HTML | envoltura con CSP relajada + enrutado `vscode://` (histórico) | básico: envoltura con CSP relajada servida en el mismo origen, `<base>` en `/dir/`, recursos relativos vía `/dir`; sin sandbox de iframe, sin enrutado `vscode://`; no cubierto por el camino feliz del E2E; **abre solo HTML confiable y nunca expongas el token de sesión a contenido no confiable** — las acciones de archivo del servidor siguen dentro de la lista blanca de raíz y la ejecución de herramientas propias está deshabilitada en el host independiente | **no implementado** |
| XAML | render completo mediante el renderizador .NET WPF en Windows (histórico); instantánea estática | básico: en Windows con `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` encontrado (relativo al cwd) renderiza un PNG real mediante el renderizador .NET; fuera de Windows o sin renderizador → solo fuente y motivo del fallo; archivos temporales bajo `<root>/.wispkit/xaml-render` | **no implementado** |
| Texto de solo lectura | modo global, asociaciones, lector de prefijo con truncado, desbloqueo (histórico) | básico: página de solo lectura dedicada; el adaptador lee el archivo y luego trunca la vista previa a 64 KB / 800 líneas; sin modo global / asociaciones / desbloqueo al editor nativo | **no implementado** |
| Páginas de propiedades `.lnk` / `.exe` | análisis + páginas de propiedades; reescritura de `.lnk` solo en Windows; política de apertura (histórico) | análisis + páginas de propiedades para ambos y apertura del sistema; **la reescritura de `.lnk` está implementada solo en Windows**, reutilizando el mismo `PowerShellShortcutWriter` / `diffShortcutEdits`, con la ruta del `.lnk` comprobada por la lista blanca `realpath` de la raíz; fuera de Windows devuelve el error claro `只有 Windows 能改写快捷方式。`. Unitarias: 5 casos en `tests/unit/adapters/inbound/http/binary-save.test.ts` (error fuera de Windows, rechazo fuera de raíz, bytes malformados, éxito en Windows que entrega la edición de la ruta destino al writer, `info` sin cambios sin llamar al writer); prueba de humo en Windows real: el TargetPath de un `.lnk` temporal cambió de `notepad` a `calc` y se leyó de vuelta. El E2E de navegador no ejercita este formulario; el rechazo fuera de Windows solo tiene prueba unitaria | **no implementado / no registrado** |
| Subárbol | panel completo: columnas configurables, tema de iconos, herramientas propias, arrastre / soltado incluido hacia el Explorador del sistema, terminales (histórico) | básico: columnas fijas (nombre / tamaño / tipo / modificación), lectura de directorios, ordenación, nuevo archivo/carpeta, renombrar, copiar/cortar/pegar, borrar, mover, abrir con el sistema; todo origen / destino de `wispkit.subtree.fileAction` pasa por `realpath` + lista blanca de raíz y los nombres rechazan separadores / `..` / rutas absolutas / NUL; las escrituras rechazan destinos que sean enlaces simbólicos; las acciones de archivo del usuario sobre el directorio reservado `.wispkit` se rechazan (`不能写入 .wispkit 保留目录`); `newFile`/`newFolder` rechazan objetivos existentes; la carpeta de `systemTerminal` también se valida. **La ejecución de herramientas propias está deshabilitada en el host independiente**: `wispkit.subtree.tool` devuelve siempre `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no se lee ningún archivo de herramientas, no se expanden `${path}`/`${folder}` y no se lanza ningún proceso de herramienta. Sin UI de configuración de herramientas, sin tema de iconos ni arrastre hacia fuera. El E2E afirma filas reales del subárbol (`rows > 0`) | **no implementado** |
| Gestión de recursos personalizada / almacenamiento | TreeView completo con CRUD, arrastre, marcadores, JSON atómico en `.WispkitView/`, TreeView de almacenamiento con puntos de montaje (histórico) | básico: CRUD + importar/exportar del árbol de recursos en `<root>/.wispkit/resource-tree.json` mediante `/api/resource-tree` (página propia; el E2E afirma el ciclo completo addGroup → rename → export → import → remove); la página de almacenamiento lista dispositivos / puntos de montaje locales en solo lectura (sin montar/desmontar); columnas fijas; sin marcadores, arrastre ni vigilancia de ediciones externas | **no implementado** |
| Comparación | comparePanel completo con diff / comandos de VS Code (abrir/renderizar revalidado en la 4.ª ronda; interacciones profundas no revalidadas) | básico: navegación de directorios en dos paneles (izquierdo = directorio indicado, derecho = raíz permitida `realRoot`); ordenación / acciones de archivo compartidas; `navigate/up/refresh` implementados (4.ª ronda); `/api/diff` devuelve el diff unificado de dos archivos (cubierto por contrato); sin editor diff de VS Code; la aceptación con Edge visible de la 4.ª ronda cubre los paneles y la navegación por ruta escrita | **no implementado** |
| Navegación 3D de grafos | panel `wispkit.graph3d` completo (evidencia histórica en máquina real); **abrir/renderizar revalidado en la 4.ª ronda; interacciones profundas no revalidadas** | completo: página graph3d compartida + bundle de three.js incorporado, mediante `--view graph3d` o un archivo `.md`/`.mmd`; el E2E observa que se crea el canvas | **solo la herramienta 3D: completo, verificado en un DSH real aislado + Edge**: canvas WebGL, datos de layout (`__wispkitGraph3dSelftest`), apiVersion 2 capabilities, lista de archivos del panel lateral → clic abre el 3D, `executeCommand('wispkit.openGraph3d')` abre la herramienta; autoprueba del plugin 23/23 |
| Comandos / menús / NLS | contribuciones de VS Code + NLS de manifiesto + tablas `t()` | shell propio con conmutador de capacidades; las páginas reutilizan la meta i18n inyectada en el bundle; sin NLS de manifiesto | registros DSH (herramienta / comando / panel / menú); los textos siguen las tablas i18n compartidas de Wispkit; la aceptación DSH visible de la 4.ª ronda ejecutó el comando con la paleta real por teclado y abrió la herramienta 3D con el menú contextual real (25/25); siguen sin verificar los atajos nativos de Electron (la forma web no tiene host Electron), la instalación fuera del perfil aislado y otras compilaciones DSH |
| Integraciones exclusivas del ecosistema VS Code | presentes por definición: toma de editores por defecto / opción, `editorAssociations`, `markdown.previewScripts/Styles`, `markdownItPlugins`, comandos / menús aportados, `workspace.fs`, enlaces `vscode://`, arrastrar hacia el Explorador del sistema, acciones del host como guardar como / drawio | **no disponibles** (no implementadas; fuera del alcance del host independiente) | **no disponibles**; solo lo que ofrece la API `ideCode` de DSH |

Las capacidades de la API v2 de `dsh-ide-code` como `editableDocument` no son una capacidad de Wispkit: el flujo de documento editable (revisión r1 → r2, `dirty=true`, confirmación al cerrar, centinela en disco sin escribir) se verificó con un plugin de sonda separado (`tests/dsh/fixtures/v2-editable-probe`) contra el mismo DSH aislado, y su contrato pertenece al repositorio `dsh-ide-code`. `wispkit-dsh` no registra ningún documento editable.

## Razones de diseño

**¿Por qué `CustomEditorProvider` en lugar de un `webviewPanel`?** Porque la extensión tiene que **tomar el control de la apertura** — hacer doble clic en `.md` debe llevar a esta vista. Un `webviewPanel` solo puede crearlo un comando y no puede ganar la competencia por el manejador de apertura (Simple Browser tiene exactamente esa forma, por eso no se puede interceptar).

**¿Por qué el menú contextual de medios informa solo «índice + tipo»?** Las URL de recursos dentro de una webview son `vscode-webview://` y **no se pueden revertir a una ruta real**. Como el front-end no puede obtener la ruta, solo informa la posición, y el host busca la ruta y el código fuente en el texto original. Las imágenes se contrastan además con `alt`, así que un índice desfasado en uno aún se puede recuperar.

**¿Por qué pasar por el comando oculto `markdown.api.render`?** Implementar nosotros la renderización de Markdown perdería los `markdownItPlugins` de terceros (mermaid y katex dependen por completo de ella). Usar el comando integrado reutiliza el pipeline oficial, a costa de depender de un comando no documentado. El host independiente hace el intercambio opuesto: `markdown-it` da una vista previa autocontenida sin el ecosistema de VS Code, a costa de perder todas las extensiones aportadas.

**¿Por qué el modo de solo lectura no crea un `TextDocument`?** El objetivo es precisamente «ahorrar el coste de carga». Solo `CustomEditorProvider` + leer directamente la cabecera puede evitar arrastrar el archivo completo a memoria; el precio es perder el coloreado sintáctico oficial, por eso `ui/readonly/highlight.ts` implementa un resaltador genérico. El adaptador independiente reutilizó la lógica de truncado, pero su puerto actual lee el archivo antes de truncarlo, así que no se hace esa afirmación para el host independiente.

**¿Por qué mantener la lógica pura en archivos que no importan `vscode`?** Para poder probarla y reutilizarla entre hosts. `src` tiene ahora 216 archivos TypeScript y 32.349 líneas (`application` 100 archivos / 16.768 líneas; `adapters` 74 / 10.933; `composition` 15 / 1.065; `ui` 26 / 3.555). La suite son 144 archivos de prueba y 1.647 casos ejecutados por vitest en Node puro sin arrancar VS Code, lo cual solo es posible cuando el análisis, el formato, la ordenación, el resaltado y el layout están desacoplados de `vscode`. Ese mismo desacoplamiento es lo que permitió al host HTTP independiente y a `wispkit-dsh` reutilizar el modelo graph3d y los constructores de página sin copiarlos.

**¿Por qué el 3D no reutiliza el renderizador de Mermaid?** Mermaid produce SVG 2D, que no se puede convertir directamente en una escena 3D rotatoria; el 3D necesita la topología (quién conecta con quién), no el estilo. Wispkit analiza solo la topología y la maqueta por su cuenta, cambiando paridad visual con los temas de Mermaid por funcionamiento sin conexión, cero CDN y un layout comprobable unitariamente (véase [limitaciones conocidas](limitations.es.md)). El host independiente ofrece ambos: `mermaid-lib.js` para 2D y el bundle de three.js para 3D.

## Escala

| Elemento | Valor |
|---|---|
| Núcleo de aplicación | `src/application` — 100 archivos TS, 16.768 líneas |
| Adaptadores | `src/adapters` — 74 archivos TS, 10.933 líneas |
| Composición | `src/composition` — 15 archivos TS, 1.065 líneas |
| Constructores de UI | `src/ui` — 26 archivos TS, 3.555 líneas |
| Árbol de fuentes completo | `src` — 216 archivos TS, 32.349 líneas (recuento por saltos de línea medido el 2026-12-26) |
| Front-end | 22 archivos JS escritos a mano bajo `media` (11.291 líneas, incluido `shared/`), 12 salidas de webview de esbuild en `out/web/`, más el `mermaid-lib.js` copiado |
| Pruebas | 144 archivos de prueba / 1.647 casos (`tests/unit/regression` 72, `tests/unit/application` 30, `tests/unit/adapters` 28, `tests/unit/ui` 7, `tests/unit/composition` 2, `tests/contract` 5) |
| Herramienta nativa distribuida con la extensión | `tools/xaml-render` (.NET, framework-dependent) |
| Plugin DSH separado | `packages/wispkit-dsh/` (carcasa de publicación) + `src/adapters/inbound/dsh/` (código host/cliente) — staging en `out/dsh-plugin/`; no forma parte del VSIX |
