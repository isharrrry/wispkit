---
type: Guide
title: Configuración
description: Referencia a nivel de campo de todos los ajustes, además de Wispkit.json, las herramientas propias y los modos de ejecución
tags: [configuration, settings, reference]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-06T15:50:00+08:00 }
---

# Configuración

[English](configuration.md) | [中文](configuration.zh-CN.md) | **Español**

Todos los ajustes se definen en `contributes.configuration` dentro de `package.json`; hay **19**.

## Resumen

| Clave | Tipo | Valor por defecto | Se aplica a | Cuándo cambiarlo | Efecto secundario |
|---|---|---|---|---|---|
| `wispkit.toc.enabled` | boolean | `true` | vista Markdown | El cuerpo ya es lo bastante ancho y solo quieres leer el contenido | La barra lateral entera deja de renderizarse y los saltos del índice desaparecen con ella |
| `wispkit.toc.depth` | number (1–6) | `6` | vista Markdown | Quieres que la barra lateral quede compacta en documentos profundos | Los valores bajos ocultan los niveles profundos del árbol |
| `wispkit.zoom.wheelStep` | number (1.01–3) | `1.1` | imagen / modal / render XAML | Cada muesca de rueda salta demasiado | Cambia en los tres sitios a la vez; con 1.01 el zoom es casi imperceptible |
| `wispkit.image.wheelZoom` | boolean | `true` | vista de imagen | Necesitas que la rueda desplace rápido para navegar | Al desactivarlo vuelve a «mantener Ctrl para ampliar» |
| `wispkit.image.dragButton` | `right` \| `middle` \| `left` | `right` | vista de imagen | Un gesto del sistema ocupa el botón derecho | Ponerlo en `left` choca con el arrastre y la selección del sistema; no se recomienda |
| `wispkit.xaml.codeVisible` | boolean | `true` | vista XAML | Solo quieres ver el render y no el código | El panel de código desaparece y queda solo la imagen renderizada, centrada |
| `wispkit.xaml.codeWidth` | number (≥160) | `460` | vista XAML | El árbol de controles es profundo y las líneas del código son largas | En ventanas estrechas comprime el área de render; prevalece el valor arrastrado |
| `wispkit.readonly.default` | boolean | `false` | modo de solo lectura global | Solo quieres navegar y no cambiar archivos por error | Reescribe `workbench.editorAssociations` y lo elimina al desactivarse |
| `wispkit.readonly.previewBytes` | number (≥1024) | `65536` | modo de solo lectura global | Los archivos son grandes y quieres abrirlos más rápido | Lo que excede **no se carga** (no se pliega) |
| `wispkit.readonly.previewLines` | number (≥50) | `800` | modo de solo lectura global | Solo quieres ver las primeras líneas | Lo que excede no se muestra y al final se avisa del truncado |
| `wispkit.readonly.extensions` | string[] | 61 patrones glob | modo de solo lectura global | Solo ciertos tipos deben ser de solo lectura | Cambiarlo reescribe las asociaciones de inmediato; **no** añadas `.md`/`.html`/`.xaml`/imágenes/vídeos |
| `wispkit.subtree.columns` | string[] (9 valores de enum) | `name,size,type,mtime,ctime,owner` | panel de subárbol | Quieres examinar un directorio por fecha de modificación o tamaño | Los valores inválidos se filtran, los duplicados se eliminan y un array vacío vuelve a los valores por defecto |
| `wispkit.subtree.tools` | object[] | `[]` | panel de subárbol | Quieres colgar comandos externos habituales en el lado derecho del panel | Los argumentos no se escapan para el shell; `external` abre de verdad una ventana |
| `wispkit.subtree.typeAhead` | boolean | `true` | panel de subárbol | Las pulsaciones no deben cambiar la selección | Solo afecta a la lista de subárbol |
| `wispkit.resourceTree.file` | string | `.WispkitView/resource-tree.json` | gestión de recursos personalizada | Quieres el archivo del árbol en otro sitio, o fijarlo a una raíz concreta en un espacio multitráiz | Se recarga solo; una ruta no resoluble conserva el árbol actual y muestra un diagnóstico |
| `wispkit.shellLink.openBehavior` | `system` \| `internal` \| `ask` | `system` | acceso directo de Windows (`.lnk`) | Quieres que un acceso directo abra su destino dentro de Wispkit en vez de ejecutarlo | `internal` / `ask` sustituyen el comportamiento de doble clic del acceso directo |
| `wispkit.shellLink.folderTarget` | `subtree` \| `system` | `subtree` | acceso directo de Windows (`.lnk`) | Quieres que un destino de carpeta vaya al gestor de archivos del sistema en vez del panel de subárbol | Solo se consulta cuando el comportamiento es `internal` |
| `wispkit.shellLink.allowEdit` | boolean | `true` | acceso directo de Windows (`.lnk`) | Quieres que la página de propiedades siga siendo de solo lectura | Con `false` no se muestra el formulario de edición |
| `wispkit.executable.openBehavior` | `system` \| `viewer` \| `ask` | `system` | ejecutable (`.exe`) | Quieres que un ejecutable abra su página de propiedades en vez de ejecutarse | `viewer` / `ask` sustituyen el comportamiento de doble clic |

## Índice de contenido

### `wispkit.toc.enabled`

- Tipo `boolean`, por defecto `true`.
- Con `false` no se renderiza toda la barra lateral del índice y el cuerpo ocupa el ancho completo.
- Afecta solo a la vista Markdown; los cambios surten efecto de inmediato (reabrir la vista o recargar con un comando).

### `wispkit.toc.depth`

- Tipo `number`, por defecto `6`, rango 1–6.
- Determina la profundidad del árbol del índice. Markdown define seis niveles de encabezado (`#` a `######`), así que el valor por defecto incluye **todos** los encabezados que permite la especificación; los valores más bajos ocultan a propósito los niveles profundos.
- Independiente del cuerpo; afecta solo a la barra lateral.

## Zoom

### `wispkit.zoom.wheelStep`

- Tipo `number`, por defecto `1.1`, rango 1.01–3.
- El factor de zoom **por muesca de rueda**: `1.1` significa un 10 % más en cada muesca.
- El mismo panzoom lo comparten tres lugares: la vista de imagen, el modal a pantalla completa de Markdown y el render XAML — cambiarlo los cambia los tres.

## Vista de imagen

### `wispkit.image.wheelZoom`

- Tipo `boolean`, por defecto `true`.
- `true`: la rueda hace zoom directamente, sin Ctrl.
- `false`: vuelve a «mantener Ctrl para ampliar» y la rueda recupera el desplazamiento.

### `wispkit.image.dragButton`

- Tipo `string`, enum `right` / `middle` / `left`, por defecto `right`.
- Qué botón desplaza la imagen mientras se mantiene pulsado.
- Ponerlo en `left` entra en conflicto con el comportamiento de arrastre del sistema; no se recomienda.

> **Cómo se muestran los valores de enum**: `package.nls*.json` por sí solo **no** puede localizar un enum — la interfaz de ajustes muestra los literales de `enum` (`right`, `system`, `ask`…), que la localización del manifiesto nunca toca. Por eso cada enum lleva además `enumDescriptions` apuntando a marcadores `%config.*.enum.*%` en la misma tabla de tres idiomas; al cambiar un valor hay que cambiar los tres sitios a la vez (`enum`, `enumDescriptions` y los tres archivos nls), o la interfaz de ajustes acabará con una descripción vacía o con el valor en inglés sin traducir.

## Vista XAML

### `wispkit.xaml.codeVisible`

- Tipo `boolean`, por defecto `true`.
- Si se muestra el panel de código de la izquierda; con `false` solo queda la imagen renderizada (centrada).

### `wispkit.xaml.codeWidth`

- Tipo `number`, por defecto `460`, mínimo `160` (píxeles).
- El ancho inicial del panel de código. Se puede cambiar temporalmente arrastrando el divisor en tiempo de ejecución; prevalece el valor arrastrado.

## Modo de solo lectura global

### `wispkit.readonly.default`

- Tipo `boolean`, por defecto `false`.
- Si la extensión arranca en modo de solo lectura. Se puede alternar en tiempo de ejecución desde el interruptor a la derecha de la barra de estado (`wispkit.toggleReadOnly`).

### `wispkit.readonly.previewBytes`

- Tipo `number`, por defecto `65536` (64 KB), mínimo `1024`.
- El **número máximo de bytes** que carga la vista previa de solo lectura; lo que exceda no se carga. Este es el mecanismo real detrás de «ahorrar el coste de renderizado».

### `wispkit.readonly.previewLines`

- Tipo `number`, por defecto `800`, mínimo `50`.
- El **número máximo de líneas** que muestra la vista previa de solo lectura (un truncado por líneas aplicado después del límite de bytes).

### `wispkit.readonly.extensions`

- Tipo `string[]`, por defecto 61 patrones glob (`.txt` `.log` `.json` `.ts` `.py` `.cs` …).
- Los tipos de archivo a los que se aplica el modo de solo lectura. Cuando está activo, estos tipos se escriben en `workbench.editorAssociations` para que su manejador de apertura nativo sea la vista de solo lectura.
- **Excluye deliberadamente** los tipos de navegación propios de Wispkit (`.md` / `.html` / `.xaml` / imágenes / vídeos) — truncarlos produciría un render roto.
- Un array vacío significa que el modo de solo lectura no se aplica a ningún archivo.

## Panel de subárbol

### `wispkit.subtree.columns`

- Tipo `string[]`, por defecto `["name","size","type","mtime","ctime","owner"]`.
- Enum: `name` `ext` `size` `mtime` `ctime` `atime` `owner` `mode` `type`.
- **El orden del array es el orden de las columnas.** Los valores inválidos se filtran, los duplicados se eliminan y un resultado vacío vuelve a los valores por defecto (lógica pura en `src/application/subtree/model/columns.ts`, probada por unidad).
- Se sabe que dos columnas están siempre vacías: `atime` (hora de acceso) y `mode` (bits de permiso POSIX) — el `FileStat` de VS Code no las expone, así que muestran `-`.

### `wispkit.subtree.tools`

Un array de herramientas propias, vacío por defecto. Cada elemento tiene esta forma:

```jsonc
{
  "label": "Abrir en terminal",      // obligatorio, el texto del botón
  "command": "powershell",           // obligatorio, el ejecutable o comando
  "args": ["-NoExit", "-Command", "cd '${dir}'"],  // opcional
  "shell": "newTerminal"             // opcional, por defecto silent
}
```

| Campo | Obligatorio | Notas |
|---|---|---|
| `label` | ✅ | el texto del botón |
| `command` | ✅ | el comando a ejecutar |
| `args` | — | array de argumentos |
| `shell` | — | `silent` / `currentTerminal` / `newTerminal` / `external` |

**Los cuatro modos de ejecución**:

| `shell` | Comportamiento | Uso típico |
|---|---|---|
| `silent` (por defecto) | se ejecuta en segundo plano, sin ventana ni terminal | formateo, estadísticas |
| `currentTerminal` | escribe en la terminal activa | `cd` o ejecutar un comando en una terminal existente |
| `newTerminal` | crea una terminal y escribe en ella | tareas que necesitan su propia terminal |
| `external` | inicia una ventana de terminal del sistema como proceso independiente | programas que necesitan una ventana interactiva |

**Marcadores** (se sustituyen en `command` y `args`):

| Marcador | Se reemplaza por |
|---|---|
| `${file}` | la ruta absoluta de la entrada seleccionada |
| `${dir}` | la ruta absoluta del directorio padre de la entrada seleccionada |
| `${name}` | el nombre de archivo de la entrada seleccionada (con extensión) |
| `${workspaceFolder}` | la ruta absoluta de la primera carpeta del espacio de trabajo |

La sustitución es un **reemplazo literal de cadenas** sin escapado de shell — cuando una ruta contiene espacios, añade las comillas tú mismo en la configuración (`"cd '${dir}'"`).

### `wispkit.subtree.typeAhead`

- Tipo `boolean`, por defecto `true`.
- Salto por teclado en la lista de subárbol, igual que en el Explorador: escribir una letra o un dígito salta a la primera entrada que empieza por él, y pulsar el mismo carácter otra vez sigue bajando (volviendo al principio al llegar al final).
- Los nombres chinos se comparan con el texto que confirma el método de entrada — no hay tabla de pinyin, así que no se convierte ni se precarga nada.
- La comparación es un único cotejo de prefijo sobre las filas **visibles** al pulsar una tecla, y el número de filas ya está acotado por nivel, de modo que no hay umbral de tamaño que configurar.
- Desactivarlo no cambia nada más: el clic, la selección, la ordenación y el arrastrar y soltar siguen igual.

## Gestión de recursos personalizada

### `wispkit.resourceTree.file`

- Tipo `string`, por defecto `.WispkitView/resource-tree.json`.
- Una ruta relativa se resuelve respecto a la **primera carpeta del espacio de trabajo**; también se acepta una ruta absoluta.
- Marcadores: `${workspaceFolder}` (el primer espacio de trabajo), `${workspaceFolder:nombre}`, `${workspaceFolder:índice}`.
- Los valores inválidos — un directorio, caracteres ilegales, una letra de unidad sin barra, un separador de directorio final — producen un **error y conservan el árbol actual**; la extensión nunca vuelve en silencio al archivo por defecto.
- Al cambiar el ajuste se lee el nuevo archivo de inmediato; un archivo ausente se muestra como árbol vacío y se crea en la primera edición.
- La escritura es «archivo temporal hermano + rename»: un disco lleno o un proceso interrumpido no pueden vaciar el archivo anterior.

Estructura del archivo (`version` siempre es `1`):

```jsonc
{
  "version": 1,
  "roots": [
    {
      "type": "group",
      "id": "g-frontend",
      "name": "Frontend",
      "children": [
        {
          "type": "folder",
          "id": "f-src",
          "name": "src",
          "path": "${workspaceFolder}/src",
          "children": []
        }
      ]
    }
  ]
}
```

- Un `group` solo tiene `type` / `id` / `name` / `children` y **no apunta a ninguna carpeta del disco**; un `folder` además tiene `path`.
- `id` debe ser único dentro del archivo; los ids duplicados / demasiado largos / que no son cadenas se reasignan automáticamente con una advertencia (si falta, se genera uno nuevo sin aviso).
- Topes: 2000 nodos en total, 200 hijos por nivel, profundidad 12; lo que exceda se trunca al leer con un aviso.

## Accesos directos y ejecutables de Windows

Estos cuatro ajustes gobiernan cómo se abren los accesos directos `.lnk` y los ejecutables `.exe`, y si la página del acceso directo se puede editar. Ambos tipos de archivo tienen su propio editor de prioridad `option`, así que nada de esto cambia el comportamiento de doble clic salvo que se lo pidas.

### `wispkit.shellLink.openBehavior`

- Tipo `string`, enum `system` / `internal` / `ask`, por defecto `system`.
- `system`: entregar el acceso directo a Windows — lo mismo que hace un doble clic en el Explorador.
- `internal`: abrir el destino dentro de Wispkit; una carpeta va al panel de subárbol y un archivo se abre en su vista correspondiente.
- `ask`: preguntar cada vez cuál de las dos.

### `wispkit.shellLink.folderTarget`

- Tipo `string`, enum `subtree` / `system`, por defecto `subtree`.
- Solo se consulta cuando `openBehavior` es `internal` **y** el destino parece una carpeta.
- `subtree`: abrir la carpeta en el panel de subárbol; `system`: entregarla al gestor de archivos del sistema.

### `wispkit.shellLink.allowEdit`

- Tipo `boolean`, por defecto `true`.
- Si la página del acceso directo ofrece el formulario de edición. `false` deja la página legible pero no editable.

### `wispkit.executable.openBehavior`

- Tipo `string`, enum `system` / `viewer` / `ask`, por defecto `system`.
- `system`: iniciar el ejecutable; `viewer`: abrir la página de propiedades PE; `ask`: preguntar antes.

**Contrato del directorio de trabajo**, porque difiere deliberadamente entre los dos tipos: un ejecutable iniciado desde Wispkit se fija a **su propio directorio**, mientras que un acceso directo se inicia con el directorio de inicio que tiene registrado, sin tocarlo.

## `configurationDefaults`: mermaid se puede ampliar sin configurar nada

`package.json` contiene un bloque `contributes.configurationDefaults`:

```json
{ "markdown-mermaid.mouseNavigation.enabled": "always" }
```

El script de front-end de mermaid incorporado tiene pan/zoom, pero por defecto exige **mantener Alt** (ese ajuste vale `alt` por defecto). Esta extensión eleva el valor a `always`, de modo que los diagramas mermaid se amplían con la rueda y se desplazan arrastrando sin configurar nada.

Dos condiciones previas: ① debe estar instalada la extensión incorporada `mermaid-markdown-features` (VS Code la incluye); ② cuando el usuario ha cambiado ese ajuste explícitamente, prevalece su valor. Si la extensión no está instalada, es una clave no registrada e inocua.

## `.WispkitView/Wispkit.json`

El icono «Mostrar» a la izquierda de una fila de carpeta del Explorador lee este archivo.

**Orden de búsqueda**:

1. `<carpeta>/.WispkitView/Wispkit.json`
2. `<carpeta>/Wispkit.json`

**Esquema**:

```jsonc
{
  "title": "Proyecto de demostración",   // opcional: título del panel/pestaña
  "entry": ".WispkitView/index.html",    // obligatorio: archivo de entrada relativo a la carpeta
  "openWith": "wispkit.html"             // obligatorio: viewType
}
```

**Validación**: `entry` debe permanecer dentro de esa carpeta (se rechaza si se escapa) y `openWith` debe ser un viewType registrado. Una configuración ausente o una comprobación fallida produce un mensaje visible, nunca un fallo silencioso.

## Un ejemplo completo de settings.json

```jsonc
{
  // Markdown
  "wispkit.toc.enabled": true,
  "wispkit.toc.depth": 4,

  // Imágenes y zoom
  "wispkit.zoom.wheelStep": 1.15,
  "wispkit.image.wheelZoom": true,
  "wispkit.image.dragButton": "middle",

  // XAML
  "wispkit.xaml.codeVisible": true,
  "wispkit.xaml.codeWidth": 520,

  // Modo de solo lectura
  "wispkit.readonly.default": false,
  "wispkit.readonly.previewBytes": 32768,
  "wispkit.readonly.previewLines": 500,

  // Panel de subárbol
  "wispkit.subtree.columns": ["name", "size", "mtime", "owner"],
  "wispkit.subtree.tools": [
    {
      "label": "Mostrar en el Explorador",
      "command": "explorer",
      "args": ["${dir}"],
      "shell": "external"
    }
  ],

  // Gestión de recursos personalizada
  "wispkit.resourceTree.file": "${workspaceFolder}/.WispkitView/resource-tree.json",

  // Accesos directos y ejecutables de Windows
  "wispkit.shellLink.openBehavior": "ask",
  "wispkit.shellLink.folderTarget": "subtree",
  "wispkit.shellLink.allowEdit": true,
  "wispkit.executable.openBehavior": "viewer"
}
```
