import { addConversionItem, canDiscard, conversionLabel, trackDocumentChange, viewerName } from './shared/integration-menu.js';

/*
 * Android v2 多标签 Web 壳。
 *
 * 顶层由 Wispkit 本地服务渲染；每次打开 /app 都是可信的同源页面。
 * - 标签、工作区（默认 + SAF 导入的副本）存 localStorage。
 * - 文件/子树/对比 标签用同源 iframe 承载原 Wispkit 视图；资源管理器、设置、
 *   控制台是壳内置面板（原生 DOM，不走 iframe）。
 * - 识别 window.WispkitAndroid（由 APK 注入）：把打开文件、打开文件夹工作区、
 *   语言、控制台日志、系统打开/分享融合进顶部菜单与资源管理器，不再有原生
 *   ActionBar 的重复菜单。
 * - 敏感桥方法需要同源 bridge secret cookie；沙箱 HTML 读不到。
 */
(function () {
	'use strict';

	const STORAGE_KEY = 'wispkit.android.shell.v2';
	const CFG = readConfig();
	const ROOT = normalizePath(CFG.root);
	// v3: besides the app's demo workspace, Wispkit may allow `/storage` so
	// original shared-storage files (All files access) can be opened and edited
	// in place. Keep this aligned with Wispkit's allowed roots.
	const ALLOWED_ROOTS = Array.from(new Set(
		[ROOT].concat(Array.isArray(CFG.allowedRoots) ? CFG.allowedRoots : []).map(normalizePath).filter(Boolean),
	));
	const RAW_LANG = String(CFG.lang || 'zh-CN');
	// Wispkit's locale resolver normalizes Chinese to `zh-cn`; the shell and
	// the Android bridge (setUiLang) use canonical zh-CN / en / es codes.
	const LANG = RAW_LANG.toLowerCase().indexOf('zh') === 0 ? 'zh-CN'
		: (RAW_LANG.toLowerCase().indexOf('es') === 0 ? 'es' : 'en');

	const TEXT = {
		zh: {
			tabCompare: '对比', tabExplorer: '资源', tabSettings: '设置', tabConsole: '控制台',
			tabFile: '文件', tabSubtree: '子树', tabList: '标签列表', tabsAria: '标签栏',
			closeTab: '关闭标签', newTab: '新建 / 打开', menu: '菜单', workspaceAria: '切换工作区',
			openFile: '打开文件…', openFileDesc: '从系统选择器导入一个文件（复制到应用私有区）',
			openFolder: '打开文件夹为工作区…', openFolderDesc: '用系统授权选择文件夹；复制为只读副本后可用于对比与子树',
			openConsole: '在新标签打开控制台', openConsoleDesc: '查看宿主事件与页面 console 输出',
			goCompare: '转到对比浏览', goCompareDesc: '左右两栏浏览；默认标签',
			goExplorer: '转到资源管理器', goExplorerDesc: '浏览当前工作区并打开文件',
			goSettings: '转到设置', goSettingsDesc: '语言、工作区、能力说明与关于',
			about: '关于 Wispkit', aboutDesc: '版本、宿主信息与安全说明',
			tabListDesc: '点按标签切换；× 关闭。固定标签不能关闭。',
			availableOnlyAndroid: '此操作仅在 Android 应用内可用',
			openFileFailed: '无法打开系统文件选择器', pickFolderFailed: '无法打开系统文件夹选择器',
			importing: '正在导入文件夹…',
			imported: '已导入 {count} 个文件（只读副本）', importedEmpty: '文件夹为空；已创建空工作区',
			importSkipped: '{count} 个文件无法读取，已跳过',
			importErrorTitle: '无法导入文件夹', importErrorHint: '可以改用「打开文件…」导入单个文件，或选择其他文件夹。',
			importErrorDetail: '详情：{detail}',
			importCodePermission: '系统没有授予读取该文件夹的权限。',
			importCodeReadFailed: '无法读取该文件夹（提供方不支持目录浏览或授权已失效）。',
			importCodeTooLarge: '文件夹超过 256 MiB 的导入上限。',
			importCodeTooMany: '文件夹超过 5000 个文件的导入上限。',
			importCodeCopyFailed: '复制过程中出错，已清理半成品。',
			importCodeEmpty: '文件夹为空。',
			importCodeUnknown: '导入失败。',
			workspaceSwitched: '已切换到 {name}',
			workspacesTitle: '工作区', workspaceNote: '选中的文件夹会复制到应用私有区，作为只读副本用于资源管理器、对比和子树；修改不会写回原目录。',
			defaultWorkspace: '演示工作区', copyBadge: '只读副本', currentBadge: '当前',
			explorerTitle: '资源管理器', explorerUp: '上一级', explorerRefresh: '刷新',
			explorerSubtree: '子树视图', explorerCompare: '对比此目录', explorerSwitch: '切换工作区',
			explorerLoading: '正在读取…', explorerEmpty: '此文件夹为空', explorerReadFailed: '读取文件夹失败',
			explorerRetry: '重试', explorerCopyNote: '工作区副本：修改只影响应用内副本，不会回写原文件夹。',
			folderWord: '文件夹', openRowTitle: '打开', openRowTree: '在子树中打开',
			openRowCompare: '用此目录对比', openRowSystem: '用系统应用打开', openRowShare: '分享…',
			openRowCopy: '复制路径', openRowMore: '更多操作',
			openedSystem: '已请求系统应用打开', openSystemFailed: '无法用系统应用打开（需要工作区内文件且有可处理的应用）',
			shareRequested: '已打开系统分享', shareFailed: '无法分享（需要工作区内文件）',
			pathCopied: '已复制路径', copyFailed: '复制失败',
			settingsTitle: '设置', languageTitle: '界面语言', languageDesc: '切换后重建界面；本地 Node 服务不会重启。',
			languageFailed: '语言切换失败', languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			currentWorkspaceTitle: '当前工作区', changeWorkspace: '切换工作区', openFolderShort: '打开文件夹…',
			capabilitiesTitle: '功能与限制', capabilitiesDesc: '不可用或不支持的操作会在点击时说明原因；需要系统授权时会弹出选择器。',
			availableTitle: '可用', limitedTitle: '不可用 / 受限',
			cap1: 'Markdown、图片、视频、HTML 沙箱、Mermaid、文本与代码、XAML 源码',
			cap2: '多标签、资源管理器、子树、对比浏览',
			cap3: 'SAF 导入文件/文件夹（副本）、系统打开与分享、复制路径',
			cap4: '切换工作区；对比与子树使用当前工作区',
			lim1: '系统终端、Windows 资源管理器 / 终端',
			lim2: 'XAML WPF 实际渲染（只能看源码）',
			lim3: '写回原文件或原目录（只写应用内副本）',
			lim4: 'WebView 编解码器不支持的媒体格式',
			lim5: '未声明 MIME/后缀的任意文件自动关联（可在应用内选择打开）',
			lim6: '文件夹是导入时的副本；重新选择可更新副本',
			aboutTitle: '关于', aboutVersion: '应用版本', aboutHost: 'Android 宿主', aboutNode: 'Node 运行时',
			aboutWispkit: 'Wispkit', aboutSecurity: 'HTML 在无 allow-same-origin 的沙箱中运行；API 与 cookie 不向 HTML 开放。Android 桥敏感方法要求同源进程密钥。',
			aboutOpenConsole: '打开控制台', hostInfoUnavailable: '仅 Android 宿主提供',
			consoleTitle: '控制台', consoleDesc: '宿主事件与页面 console 输出（token 已脱敏）。',
			consoleRefresh: '刷新', consoleCopy: '复制全部', consoleClear: '清空', consoleEmpty: '暂无日志',
			consoleBrowserOnly: '未检测到 Android 宿主；仅显示壳本地事件。',
			consoleHostSection: '— 宿主日志 —', consoleShellSection: '— 壳事件 —',
			consoleCopied: '已复制日志', consoleCleared: '已清空日志', consoleClearFailed: '清空失败',
			sheetClose: '关闭', ok: '好', unavailableFeature: '暂不可用',
			buttonMore: '更多', switchTo: '切换', versionLabel: '版本', pathLabel: '位置',
			openInSubtreeShort: '子树', compareShort: '对比',
			unsupportedTerminal: 'Android 版不提供系统终端',
			noTabs: '没有打开的标签',
			tabReload: '重新加载当前标签',
		},
		en: {
			tabCompare: 'Compare', tabExplorer: 'Files', tabSettings: 'Settings', tabConsole: 'Console',
			tabFile: 'File', tabSubtree: 'Tree', tabList: 'Open tabs', tabsAria: 'Tabs',
			closeTab: 'Close tab', newTab: 'New / open', menu: 'Menu', workspaceAria: 'Switch workspace',
			openFile: 'Open file…', openFileDesc: 'Import one file from the system picker (copied to app storage)',
			openFolder: 'Open folder as workspace…', openFolderDesc: 'Pick a folder with system authorization; copied as a read-only workspace for Compare and Trees',
			openConsole: 'Open Console in a new tab', openConsoleDesc: 'Host events and page console output',
			goCompare: 'Go to Compare', goCompareDesc: 'Two panes side by side; default tab',
			goExplorer: 'Go to Explorer', goExplorerDesc: 'Browse the current workspace and open files',
			goSettings: 'Go to Settings', goSettingsDesc: 'Language, workspace, capabilities and about',
			about: 'About Wispkit', aboutDesc: 'Version, host information and security notes',
			tabListDesc: 'Tap a tab to switch; × closes it. Pinned tabs cannot be closed.',
			availableOnlyAndroid: 'Available only in the Android app',
			openFileFailed: 'Could not open the system file picker', pickFolderFailed: 'Could not open the system folder picker',
			importing: 'Importing folder…',
			imported: 'Imported {count} files (read-only copy)', importedEmpty: 'The folder is empty; an empty workspace was created',
			importSkipped: '{count} files could not be read and were skipped',
			importErrorTitle: 'Could not import the folder', importErrorHint: 'Try “Open file…” for a single file, or choose another folder.',
			importErrorDetail: 'Details: {detail}',
			importCodePermission: 'The system did not grant permission to read this folder.',
			importCodeReadFailed: 'Could not read this folder (provider does not expose its children or access expired).',
			importCodeTooLarge: 'The folder exceeds the 256 MiB import limit.',
			importCodeTooMany: 'The folder exceeds the 5000 file import limit.',
			importCodeCopyFailed: 'Copying failed; the partial copy was removed.',
			importCodeEmpty: 'The folder is empty.',
			importCodeUnknown: 'Import failed.',
			workspaceSwitched: 'Switched to {name}',
			workspacesTitle: 'Workspaces', workspaceNote: 'Selected folders are copied into app-private storage as read-only workspaces for Explorer, Compare and Trees. Edits never write back to the original folder.',
			defaultWorkspace: 'Demo workspace', copyBadge: 'Read-only copy', currentBadge: 'Current',
			explorerTitle: 'Explorer', explorerUp: 'Parent folder', explorerRefresh: 'Refresh',
			explorerSubtree: 'Tree view', explorerCompare: 'Compare this folder', explorerSwitch: 'Switch workspace',
			explorerLoading: 'Loading…', explorerEmpty: 'This folder is empty', explorerReadFailed: 'Could not read folder',
			explorerRetry: 'Retry', explorerCopyNote: 'Workspace copy: edits only change the app copy and are never written back to the original folder.',
			folderWord: 'Folder', openRowTitle: 'Open', openRowTree: 'Open in tree view',
			openRowCompare: 'Compare this folder', openRowSystem: 'Open with system app', openRowShare: 'Share…',
			openRowCopy: 'Copy path', openRowMore: 'More actions',
			openedSystem: 'Requested a system app', openSystemFailed: 'Could not open with a system app (file must be in the workspace and have a handler)',
			shareRequested: 'Opened system share', shareFailed: 'Could not share (file must be in the workspace)',
			pathCopied: 'Path copied', copyFailed: 'Copy failed',
			settingsTitle: 'Settings', languageTitle: 'Language', languageDesc: 'The UI is recreated; the local Node service keeps running.',
			languageFailed: 'Could not switch language', languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			currentWorkspaceTitle: 'Current workspace', changeWorkspace: 'Switch workspace', openFolderShort: 'Open folder…',
			capabilitiesTitle: 'Capabilities & limits', capabilitiesDesc: 'Unavailable actions explain why when tapped; the system picker appears whenever authorization is needed.',
			availableTitle: 'Available', limitedTitle: 'Unavailable / limited',
			cap1: 'Markdown, images, video, sandboxed HTML, Mermaid, text/code, XAML source',
			cap2: 'Multi-tab, Explorer, Trees, Compare',
			cap3: 'SAF file/folder import (copies), system open/share, copy path',
			cap4: 'Switch workspace; Compare and Trees use the current workspace',
			lim1: 'System terminal, Windows Explorer / terminal',
			lim2: 'Real WPF XAML rendering (source only)',
			lim3: 'Writing back to the original file/folder (app copies only)',
			lim4: 'Media formats not supported by the WebView codecs',
			lim5: 'Automatic association for arbitrary files without a declared MIME/suffix (pick them inside the app)',
			lim6: 'Folders are snapshots imported at selection time; pick again to refresh the copy',
			aboutTitle: 'About', aboutVersion: 'App version', aboutHost: 'Android host', aboutNode: 'Node runtime',
			aboutWispkit: 'Wispkit', aboutSecurity: 'HTML runs in a sandbox without allow-same-origin; APIs and cookies are not exposed. Sensitive Android bridge calls require a same-origin process secret.',
			aboutOpenConsole: 'Open Console', hostInfoUnavailable: 'Provided by the Android host only',
			consoleTitle: 'Console', consoleDesc: 'Host events and page console output (tokens redacted).',
			consoleRefresh: 'Refresh', consoleCopy: 'Copy all', consoleClear: 'Clear', consoleEmpty: 'No logs yet',
			consoleBrowserOnly: 'Android host not detected; showing shell events only.',
			consoleHostSection: '— Host log —', consoleShellSection: '— Shell events —',
			consoleCopied: 'Logs copied', consoleCleared: 'Logs cleared', consoleClearFailed: 'Could not clear logs',
			sheetClose: 'Close', ok: 'OK', unavailableFeature: 'Not available',
			buttonMore: 'More', switchTo: 'Switch', versionLabel: 'Version', pathLabel: 'Location',
			openInSubtreeShort: 'Tree', compareShort: 'Compare',
			unsupportedTerminal: 'The Android app does not provide a system terminal',
			noTabs: 'No open tabs', tabReload: 'Reload current tab',
		},
		es: {
			tabCompare: 'Comparar', tabExplorer: 'Archivos', tabSettings: 'Ajustes', tabConsole: 'Consola',
			tabFile: 'Archivo', tabSubtree: 'Árbol', tabList: 'Pestañas', tabsAria: 'Pestañas',
			closeTab: 'Cerrar pestaña', newTab: 'Nuevo / abrir', menu: 'Menú', workspaceAria: 'Cambiar espacio de trabajo',
			openFile: 'Abrir archivo…', openFileDesc: 'Importa un archivo desde el selector del sistema (se copia al almacenamiento de la app)',
			openFolder: 'Abrir carpeta como espacio de trabajo…', openFolderDesc: 'Elige una carpeta con autorización; se copia como espacio de solo lectura para Comparar y Árbol',
			openConsole: 'Abrir Consola en una pestaña nueva', openConsoleDesc: 'Eventos del host y salida console de las páginas',
			goCompare: 'Ir a Comparar', goCompareDesc: 'Dos paneles lado a lado; pestaña predeterminada',
			goExplorer: 'Ir al Explorador', goExplorerDesc: 'Explora el espacio actual y abre archivos',
			goSettings: 'Ir a Ajustes', goSettingsDesc: 'Idioma, espacio de trabajo, funciones y acerca de',
			about: 'Acerca de Wispkit', aboutDesc: 'Versión, información del host y notas de seguridad',
			tabListDesc: 'Toca una pestaña para cambiar; × la cierra. Las fijadas no se pueden cerrar.',
			availableOnlyAndroid: 'Solo disponible en la app de Android',
			openFileFailed: 'No se pudo abrir el selector de archivos', pickFolderFailed: 'No se pudo abrir el selector de carpetas',
			importing: 'Importando carpeta…',
			imported: 'Se importaron {count} archivos (copia de solo lectura)', importedEmpty: 'La carpeta está vacía; se creó un espacio vacío',
			importSkipped: 'No se pudieron leer {count} archivos y se omitieron',
			importErrorTitle: 'No se pudo importar la carpeta', importErrorHint: 'Prueba «Abrir archivo…» para un archivo individual o elige otra carpeta.',
			importErrorDetail: 'Detalles: {detail}',
			importCodePermission: 'El sistema no concedió permiso para leer esta carpeta.',
			importCodeReadFailed: 'No se pudo leer la carpeta (el proveedor no muestra su contenido o el permiso caducó).',
			importCodeTooLarge: 'La carpeta supera el límite de importación de 256 MiB.',
			importCodeTooMany: 'La carpeta supera el límite de 5000 archivos.',
			importCodeCopyFailed: 'Falló la copia; se eliminó la copia parcial.',
			importCodeEmpty: 'La carpeta está vacía.',
			importCodeUnknown: 'La importación falló.',
			workspaceSwitched: 'Cambiado a {name}',
			workspacesTitle: 'Espacios de trabajo', workspaceNote: 'Las carpetas elegidas se copian al almacenamiento privado como espacios de solo lectura para Explorador, Comparar y Árbol. Las ediciones nunca se escriben en la carpeta original.',
			defaultWorkspace: 'Espacio de demostración', copyBadge: 'Copia de solo lectura', currentBadge: 'Actual',
			explorerTitle: 'Explorador', explorerUp: 'Carpeta superior', explorerRefresh: 'Actualizar',
			explorerSubtree: 'Vista de árbol', explorerCompare: 'Comparar esta carpeta', explorerSwitch: 'Cambiar espacio',
			explorerLoading: 'Cargando…', explorerEmpty: 'Esta carpeta está vacía', explorerReadFailed: 'No se pudo leer la carpeta',
			explorerRetry: 'Reintentar', explorerCopyNote: 'Copia del espacio: las ediciones solo cambian la copia de la app y no se escriben en la carpeta original.',
			folderWord: 'Carpeta', openRowTitle: 'Abrir', openRowTree: 'Abrir en vista de árbol',
			openRowCompare: 'Comparar esta carpeta', openRowSystem: 'Abrir con app del sistema', openRowShare: 'Compartir…',
			openRowCopy: 'Copiar ruta', openRowMore: 'Más acciones',
			openedSystem: 'Se solicitó una app del sistema', openSystemFailed: 'No se pudo abrir con una app del sistema (el archivo debe estar en el espacio y tener una app compatible)',
			shareRequested: 'Se abrió el menú de compartir', shareFailed: 'No se pudo compartir (el archivo debe estar en el espacio)',
			pathCopied: 'Ruta copiada', copyFailed: 'Error al copiar',
			settingsTitle: 'Ajustes', languageTitle: 'Idioma', languageDesc: 'La interfaz se recrea; el servicio local de Node sigue funcionando.',
			languageFailed: 'No se pudo cambiar el idioma', languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			currentWorkspaceTitle: 'Espacio actual', changeWorkspace: 'Cambiar espacio', openFolderShort: 'Abrir carpeta…',
			capabilitiesTitle: 'Funciones y límites', capabilitiesDesc: 'Las acciones no disponibles explican el motivo al tocarlas; el selector del sistema aparece cuando se necesita autorización.',
			availableTitle: 'Disponible', limitedTitle: 'No disponible / limitado',
			cap1: 'Markdown, imágenes, video, HTML en sandbox, Mermaid, texto/código, fuente XAML',
			cap2: 'Varias pestañas, Explorador, Árbol, Comparar',
			cap3: 'Importar archivos/carpetas con SAF (copias), abrir/compartir con el sistema, copiar ruta',
			cap4: 'Cambiar espacio; Comparar y Árbol usan el espacio actual',
			lim1: 'Terminal del sistema, Explorador / terminal de Windows',
			lim2: 'Render real de WPF XAML (solo código fuente)',
			lim3: 'Escribir en el archivo/carpeta original (solo copias de la app)',
			lim4: 'Formatos multimedia no compatibles con los códecs del WebView',
			lim5: 'Asociación automática de archivos arbitrarios sin MIME/sufijo declarado (ábrelos desde la app)',
			lim6: 'Las carpetas son copias del momento de importar; vuelve a elegirlas para actualizar',
			aboutTitle: 'Acerca de', aboutVersion: 'Versión de la app', aboutHost: 'Host Android', aboutNode: 'Runtime de Node',
			aboutWispkit: 'Wispkit', aboutSecurity: 'El HTML se ejecuta en un sandbox sin allow-same-origin; las API y cookies no están expuestas. Las llamadas sensibles del puente Android requieren un secreto de proceso del mismo origen.',
			aboutOpenConsole: 'Abrir Consola', hostInfoUnavailable: 'Solo lo proporciona el host Android',
			consoleTitle: 'Consola', consoleDesc: 'Eventos del host y salida console de las páginas (tokens ocultos).',
			consoleRefresh: 'Actualizar', consoleCopy: 'Copiar todo', consoleClear: 'Borrar', consoleEmpty: 'Aún no hay registros',
			consoleBrowserOnly: 'No se detectó el host Android; solo se muestran eventos de la shell.',
			consoleHostSection: '— Registro del host —', consoleShellSection: '— Eventos de la shell —',
			consoleCopied: 'Registro copiado', consoleCleared: 'Registro borrado', consoleClearFailed: 'No se pudo borrar',
			sheetClose: 'Cerrar', ok: 'Aceptar', unavailableFeature: 'No disponible',
			buttonMore: 'Más', switchTo: 'Cambiar', versionLabel: 'Versión', pathLabel: 'Ubicación',
			openInSubtreeShort: 'Árbol', compareShort: 'Comparar',
			unsupportedTerminal: 'La app de Android no ofrece una terminal del sistema',
			noTabs: 'No hay pestañas abiertas', tabReload: 'Recargar pestaña actual',
		},
	};

	const LANG_KEY = LANG.toLowerCase().indexOf('zh') === 0 ? 'zh' : (LANG.toLowerCase().indexOf('es') === 0 ? 'es' : 'en');

	function tr(key, vars) {
		const table = TEXT[LANG_KEY] || TEXT.zh;
		let value = table[key];
		if (value === undefined) value = TEXT.en[key];
		if (value === undefined) value = TEXT.zh[key];
		if (value === undefined) value = String(key);
		if (vars) {
			value = String(value).replace(/\{(\w+)\}/g, (whole, name) => (vars[name] === undefined ? whole : String(vars[name])));
		}
		return String(value);
	}

	// v3 additions and wording overrides (the base dictionaries above stay
	// compatible; assigning here keeps the new drawer/terminal/direct-access
	// language in one place).
	Object.assign(TEXT.zh, {
		tabExplorer: 'Wispkit 资源管理器', tabFiles: '文件', tabTerminal: '终端', tabLog: '日志',
		consoleTitle: '日志', consoleDesc: '宿主事件与页面 console 输出（token 已脱敏）。',
		openConsole: '打开日志', openConsoleDesc: '查看宿主事件与页面 console 输出',
		goExplorer: '转到 Wispkit 资源管理器', goExplorerDesc: '自定义资源树与存储器列表',
		goFiles: '转到文件', goFilesDesc: '浏览当前工作区并打开文件',
		navAria: '打开导航与标签', drawerClose: '关闭导航', drawerTabs: '标签', drawerNewTab: '新建 / 打开',
		drawerOpenGroup: '打开', drawerToolsGroup: '工具',
		openFileDesc: '从系统选择器打开文件；可获得权限时直接读写原文件，否则导入副本',
		openFolder: '导入文件夹副本（只读）…', openFolderDesc: '用系统授权选择文件夹；复制为只读副本用于对比与子树（不写回原文件夹）',
		openFolderDirect: '打开文件夹（原路径读写）…', openFolderDirectDesc: '需授予“所有文件访问”权限；直接读写原文件夹，不复制',
		openArchive: '打开压缩包为工作区（.zip）…', openArchiveDesc: '解压到应用工作区副本后浏览；修改不会写回压缩包',
		directFlowTitle: '原路径读写需要系统授权',
		directFlowBody: 'Android 不允许普通应用直接按路径读写共享存储。点“去授权”打开系统“所有文件访问”页面，打开 Wispkit 的开关；授权后回来，再点“打开文件夹（原路径读写）”。也可以先用只读副本。',
		goGrant: '去授权', grantOpened: '已打开系统授权页；授予后请再次点击「打开文件夹（原路径读写）」',
		grantNotYet: '尚未获得所有文件访问权限',
		importCopy: '仍导入副本（只读）…',
		allFilesDenied: '未获得“所有文件访问”权限，无法直接读写原文件夹。',
		directUnavailableCode: '该来源不是设备存储中的真实路径；请选择内部存储/SD 卡上的文件夹，或改用导入副本。',
		directBadge: '原路径', archiveBadge: '压缩包副本',
		directWorkspaceNote: '原路径工作区：读取和保存直接作用于原文件夹（需要所有文件访问权限）。',
		archiveWorkspaceNote: '压缩包副本：已解压到应用工作区；修改不会写回压缩包。',
		directWorkspaceSwitched: '已切换到原路径工作区：{name}',
		archiveWorkspaceSwitched: '已解压并切换到工作区：{name}',
		archiveImporting: '正在解压压缩包…', archiveImported: '已解压 {count} 个文件（不会写回压缩包）',
		archiveInvalid: '无法读取该压缩包（可能损坏、加密或不受支持）',
		workspaceNote: '原路径工作区直接读写原文件夹；副本/压缩包工作区只影响应用内副本，不回写来源。切换工作区不会自动迁移已打开的文件标签。',
		workspaceSheetTitle: '工作区', workspaceDirectHint: '直接模式需要系统“所有文件访问”权限；未授权时可导入副本。',
		terminalTitle: '终端', terminalHint: '工作区内的 sh，单次命令，20 秒超时；不支持交互式全屏程序',
		terminalClear: '清空', terminalRoot: '工作区根目录', terminalLogs: '日志', terminalRun: '运行',
		terminalInputAria: '输入终端命令', terminalBusy: '执行中…',
		terminalNoNative: '当前没有可用的 Android 终端桥；请改用日志标签。',
		terminalWelcome: '输入命令后回车。试试 ls、pwd、cat README.md；cd 可切换目录，clear 清屏，help 查看提示。',
		terminalHelp: '内置终端在应用沙箱内运行 /system/bin/sh；命令以应用 uid 执行，只能访问应用可读的路径（应用工作区，以及授权后的共享存储）。单条命令最长 20 秒，输出上限 256 KB；不支持 vim/top 等交互式全屏程序。日志请切到「日志」标签。',
		terminalError: '无法执行命令：{detail}', terminalBusyHint: '正在执行…', terminalNoCwd: '当前目录不可用，已回到工作区根目录',
		terminalCwdOutside: '无法进入该目录：不在当前可访问的位置',
		terminalHistoryHint: '↑/↓ 历史；Ctrl+L 清屏',
		logFallback: '日志', pinnedLabel: '固定', terminalTimedOut: '命令超过 20 秒，已终止。',
		cancel: '取消', directImporting: '正在打开原路径工作区…',
		aboutAppVersion: 'Android 应用版本', allFilesLabel: '所有文件访问',
		allFilesOn: '已授权（可原路径读写）', allFilesOff: '未授权（只能导入副本）',
		cap2: '左侧抽屉多标签、Wispkit 资源管理器（自定义资源树 + 存储器）、文件、子树、对比浏览',
		cap3: '原路径文件/文件夹读写（需“所有文件访问”）、系统打开/分享、复制路径',
		cap4: 'SAF 导入副本、ZIP 解压工作区、内置终端（应用沙箱 sh）',
		lim1: '系统终端、Windows 资源管理器（内置终端仅能执行应用 uid 的 sh）',
		lim3: '副本/压缩包工作区回写原文件夹或压缩包（原路径工作区可写回）',
		lim6: '原路径读写受 Android“所有文件访问”特殊权限限制；云盘/内容提供方只能导入副本',
		aboutSecurity: 'HTML 在无 allow-same-origin 的沙箱中运行；API 与 cookie 不向 HTML 开放，桥敏感方法要求同源进程密钥。终端以应用 uid 运行；原路径读写依赖系统“所有文件访问”授权。',
	});
	Object.assign(TEXT.en, {
		tabExplorer: 'Wispkit Explorer', tabFiles: 'Files', tabTerminal: 'Terminal', tabLog: 'Logs',
		consoleTitle: 'Logs', consoleDesc: 'Host events and page console output (tokens redacted).',
		openConsole: 'Open logs', openConsoleDesc: 'View host events and page console output',
		goExplorer: 'Go to Wispkit Explorer', goExplorerDesc: 'Custom resource tree and storage list',
		goFiles: 'Go to Files', goFilesDesc: 'Browse the current workspace and open files',
		navAria: 'Open navigation and tabs', drawerClose: 'Close navigation', drawerTabs: 'Tabs', drawerNewTab: 'New / open',
		drawerOpenGroup: 'Open', drawerToolsGroup: 'Tools',
		openFileDesc: 'Open a file with the system picker; edit in place when access allows, otherwise import a copy',
		openFolder: 'Import folder copy (read-only)…', openFolderDesc: 'Pick a folder with system authorization; copied as a read-only workspace for Compare and Trees (never writes back)',
		openFolderDirect: 'Open folder (in-place read/write)…', openFolderDirectDesc: 'Needs All files access; reads and writes the original folder directly, no copy',
		openArchive: 'Open archive as workspace (.zip)…', openArchiveDesc: 'Extract to an app workspace copy for browsing; edits never write back to the archive',
		directFlowTitle: 'In-place access needs system permission',
		directFlowBody: 'Android does not let a normal app read and write shared storage by path. Tap “Grant access” to open the system All files access screen and enable Wispkit; then come back and tap “Open folder (in-place read/write)” again. You can also use a read-only copy.',
		goGrant: 'Grant access', grantOpened: 'System settings opened; after enabling Wispkit, tap “Open folder (in-place read/write)” again',
		grantNotYet: 'All files access is not granted yet',
		importCopy: 'Import a copy (read-only)…',
		allFilesDenied: 'All files access is not granted; cannot read/write the original folder in place.',
		directUnavailableCode: 'This source is not a real path on device storage. Choose a folder on internal storage / SD card, or import a copy.',
		directBadge: 'In place', archiveBadge: 'Archive copy',
		directWorkspaceNote: 'In-place workspace: reads and saves act directly on the original folder (needs All files access).',
		archiveWorkspaceNote: 'Archive copy: extracted into app storage; edits never write back to the archive.',
		directWorkspaceSwitched: 'Switched to the in-place workspace: {name}',
		archiveWorkspaceSwitched: 'Extracted and switched to workspace: {name}',
		archiveImporting: 'Extracting archive…', archiveImported: 'Extracted {count} files (archive is not modified)',
		archiveInvalid: 'Could not read this archive (corrupt, encrypted or unsupported)',
		workspaceNote: 'In-place workspaces read/write the original folder; copy/archive workspaces only affect app storage and never write back. Switching workspace does not move already-open file tabs.',
		workspaceSheetTitle: 'Workspaces', workspaceDirectHint: 'In-place mode needs Android’s All files access; without it you can import a copy.',
		terminalTitle: 'Terminal', terminalHint: 'sh inside the workspace; one command at a time, 20s timeout; no interactive full-screen apps',
		terminalClear: 'Clear', terminalRoot: 'Workspace root', terminalLogs: 'Logs', terminalRun: 'Run',
		terminalInputAria: 'Enter a terminal command', terminalBusy: 'Running…',
		terminalNoNative: 'No Android terminal bridge is available; use the Logs tab.',
		terminalWelcome: 'Type a command and press Enter. Try ls, pwd, cat README.md; cd changes directory, clear clears the screen, help shows tips.',
		terminalHelp: 'The built-in terminal runs /system/bin/sh inside the app sandbox as the app uid and can only access paths the app can read (app workspace, and shared storage after permission). One command may run up to 20s and output is capped at 256 KB; interactive full-screen programs such as vim/top are not supported. Use the Logs tab for host logs.',
		terminalError: 'Could not run command: {detail}', terminalBusyHint: 'Running…', terminalNoCwd: 'Current directory unavailable; reset to workspace root',
		terminalCwdOutside: 'Cannot enter that directory: not an accessible location',
		terminalHistoryHint: '↑/↓ history; Ctrl+L clears',
		logFallback: 'Logs', pinnedLabel: 'Pinned', terminalTimedOut: 'Command exceeded 20s and was terminated.',
		cancel: 'Cancel', directImporting: 'Opening in-place workspace…',
		aboutAppVersion: 'Android app version', allFilesLabel: 'All files access',
		allFilesOn: 'Granted (in-place read/write)', allFilesOff: 'Not granted (copies only)',
		cap2: 'Left-drawer tabs, Wispkit Explorer (custom tree + storage), Files, Trees, Compare',
		cap3: 'In-place file/folder read-write (needs All files access), system open/share, copy path',
		cap4: 'SAF imported copies, ZIP-extracted workspace, built-in terminal (app-sandbox sh)',
		lim1: 'System terminal, Windows Explorer (built-in terminal only runs sh as the app uid)',
		lim3: 'Write-back from copy/archive workspaces to the original folder/archive (in-place workspaces do write back)',
		lim6: 'In-place access needs Android’s restricted All files access; cloud/content-provider sources can only be imported as copies',
		aboutSecurity: 'HTML runs in a sandbox without allow-same-origin; APIs and cookies are not exposed, and sensitive bridge calls require a same-origin process secret. The terminal runs as the app uid; in-place access depends on the system All files access grant.',
	});
	Object.assign(TEXT.es, {
		tabExplorer: 'Explorador de Wispkit', tabFiles: 'Archivos', tabTerminal: 'Terminal', tabLog: 'Registro',
		consoleTitle: 'Registro', consoleDesc: 'Eventos del host y salida console de las páginas (tokens ocultos).',
		openConsole: 'Abrir registro', openConsoleDesc: 'Ver eventos del host y salida console de las páginas',
		goExplorer: 'Ir al Explorador de Wispkit', goExplorerDesc: 'Árbol de recursos personalizado y almacenamiento',
		goFiles: 'Ir a Archivos', goFilesDesc: 'Explora el espacio actual y abre archivos',
		navAria: 'Abrir navegación y pestañas', drawerClose: 'Cerrar navegación', drawerTabs: 'Pestañas', drawerNewTab: 'Nuevo / abrir',
		drawerOpenGroup: 'Abrir', drawerToolsGroup: 'Herramientas',
		openFileDesc: 'Abre un archivo con el selector del sistema; edítalo in situ si hay permiso o importa una copia',
		openFolder: 'Importar carpeta como copia (solo lectura)…', openFolderDesc: 'Elige una carpeta con autorización; se copia como espacio de solo lectura para Comparar y Árbol (nunca escribe en el original)',
		openFolderDirect: 'Abrir carpeta (lectura/escritura in situ)…', openFolderDirectDesc: 'Requiere acceso a todos los archivos; lee y escribe la carpeta original directamente, sin copia',
		openArchive: 'Abrir archivo comprimido como espacio (.zip)…', openArchiveDesc: 'Se extrae a una copia del espacio para navegar; las ediciones no se escriben en el archivo comprimido',
		directFlowTitle: 'El acceso in situ necesita permiso del sistema',
		directFlowBody: 'Android no permite que una app normal lea y escriba el almacenamiento compartido por ruta. Pulsa «Conceder acceso» para abrir la pantalla de acceso a todos los archivos y activa Wispkit; después vuelve y pulsa «Abrir carpeta (lectura/escritura in situ)». También puedes usar una copia de solo lectura.',
		goGrant: 'Conceder acceso', grantOpened: 'Ajustes abiertos; tras activar Wispkit, pulsa otra vez «Abrir carpeta (lectura/escritura in situ)»',
		grantNotYet: 'Aún no se ha concedido acceso a todos los archivos',
		importCopy: 'Importar copia (solo lectura)…',
		allFilesDenied: 'No hay acceso a todos los archivos; no se puede leer/escribir la carpeta original in situ.',
		directUnavailableCode: 'Esta fuente no es una ruta real del almacenamiento. Elige una carpeta del almacenamiento interno / tarjeta SD o importa una copia.',
		directBadge: 'In situ', archiveBadge: 'Copia de archivo',
		directWorkspaceNote: 'Espacio in situ: la lectura y el guardado actúan directamente en la carpeta original (requiere acceso a todos los archivos).',
		archiveWorkspaceNote: 'Copia de archivo: extraída al almacenamiento de la app; las ediciones no se escriben en el archivo comprimido.',
		directWorkspaceSwitched: 'Cambiado al espacio in situ: {name}',
		archiveWorkspaceSwitched: 'Extraído y cambiado al espacio: {name}',
		archiveImporting: 'Extrayendo archivo comprimido…', archiveImported: 'Se extrajeron {count} archivos (el archivo comprimido no se modifica)',
		archiveInvalid: 'No se pudo leer este archivo comprimido (dañado, cifrado o no compatible)',
		workspaceNote: 'Los espacios in situ leen y escriben la carpeta original; los de copia/archivo solo afectan al almacenamiento de la app y nunca escriben en el origen. Cambiar de espacio no mueve las pestañas de archivo ya abiertas.',
		workspaceSheetTitle: 'Espacios de trabajo', workspaceDirectHint: 'El modo in situ requiere acceso a todos los archivos; sin él puedes importar una copia.',
		terminalTitle: 'Terminal', terminalHint: 'sh dentro del espacio; un comando a la vez, 20 s de límite; sin apps interactivas de pantalla completa',
		terminalClear: 'Borrar', terminalRoot: 'Raíz del espacio', terminalLogs: 'Registro', terminalRun: 'Ejecutar',
		terminalInputAria: 'Introduce un comando de terminal', terminalBusy: 'Ejecutando…',
		terminalNoNative: 'No hay puente de terminal Android; usa la pestaña Registro.',
		terminalWelcome: 'Escribe un comando y pulsa Enter. Prueba ls, pwd, cat README.md; cd cambia de carpeta, clear limpia la pantalla, help muestra ayuda.',
		terminalHelp: 'La terminal integrada ejecuta /system/bin/sh dentro del sandbox de la app con el uid de la app y solo accede a rutas legibles (espacio de la app y almacenamiento compartido tras el permiso). Un comando puede durar hasta 20 s y la salida se limita a 256 KB; no se admiten programas interactivos como vim/top. Usa la pestaña Registro para los registros del host.',
		terminalError: 'No se pudo ejecutar el comando: {detail}', terminalBusyHint: 'Ejecutando…', terminalNoCwd: 'Directorio actual no disponible; vuelto a la raíz del espacio',
		terminalCwdOutside: 'No se puede entrar en ese directorio: no es una ubicación accesible',
		terminalHistoryHint: '↑/↓ historial; Ctrl+L limpia',
		logFallback: 'Registro', pinnedLabel: 'Fija', terminalTimedOut: 'El comando superó 20 s y se terminó.',
		cancel: 'Cancelar', directImporting: 'Abriendo espacio in situ…',
		aboutAppVersion: 'Versión de la app Android', allFilesLabel: 'Acceso a todos los archivos',
		allFilesOn: 'Concedido (lectura/escritura in situ)', allFilesOff: 'No concedido (solo copias)',
		cap2: 'Pestañas en cajón izquierdo, Explorador de Wispkit (árbol + almacenamiento), Archivos, Árbol, Comparar',
		cap3: 'Lectura/escritura in situ (requiere acceso a todos los archivos), abrir/compartir con el sistema, copiar ruta',
		cap4: 'Copias importadas con SAF, espacio extraído de ZIP, terminal integrado (sh en el sandbox de la app)',
		lim1: 'Terminal del sistema, Explorador de Windows (la terminal integrada solo ejecuta sh con el uid de la app)',
		lim3: 'Escribir de copias/archivos extraídos al original (los espacios in situ sí escriben)',
		lim6: 'El acceso in situ requiere el permiso restringido de todos los archivos; las nubes/proveedores solo pueden importarse como copias',
		aboutSecurity: 'HTML se ejecuta en un sandbox sin allow-same-origin; las API y cookies no se exponen y las llamadas sensibles del puente exigen el secreto del proceso. La terminal se ejecuta con el uid de la app; el acceso in situ depende del permiso de todos los archivos.',
	});

	/* ------------------------------------------------------------------ 工具 */

	const $ = id => document.getElementById(id);
	const esc = value => String(value === undefined || value === null ? '' : value)
		.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

	function readConfig() {
		try {
			const meta = document.getElementById('wk-config');
			const payload = meta && meta.dataset ? meta.dataset.wispkit : '{}';
			const parsed = JSON.parse(payload || '{}');
			return parsed && typeof parsed === 'object' ? parsed : {};
		} catch (_error) {
			return {};
		}
	}

	function normalizePath(value) {
		let out = String(value === undefined || value === null ? '' : value).replace(/\\/g, '/');
		out = out.replace(/\/+/g, '/');
		if (out.length > 1) out = out.replace(/\/+$/, '');
		return out;
	}

	function isInside(parent, candidate) {
		const root = normalizePath(parent);
		const p = normalizePath(candidate);
		if (!root || !p) return false;
		if (p === root) return true;
		return (root === '/' ? p.startsWith('/') : p.startsWith(root + '/'));
	}

	/** True when `candidate` is inside the app workspace or an extra Wispkit root (e.g. /storage). */
	function isAllowedPath(candidate) {
		const p = normalizePath(candidate);
		return Boolean(p) && ALLOWED_ROOTS.some(root => isInside(root, p));
	}

	function basename(value) {
		const p = normalizePath(value);
		if (!p) return '';
		const parts = p.split('/');
		return parts[parts.length - 1] || p;
	}

	function dirname(value) {
		const p = normalizePath(value);
		const index = p.lastIndexOf('/');
		if (index <= 0) return '/';
		return p.slice(0, index);
	}

	function relativeTo(base, target) {
		const b = normalizePath(base);
		const p = normalizePath(target);
		if (p === b) return '';
		if (b === '/') return p.replace(/^\//, '');
		if (p.indexOf(b + '/') === 0) return p.slice(b.length + 1);
		return p;
	}

	function formatBytes(size) {
		const n = Number(size);
		if (!Number.isFinite(n) || n <= 0) return '';
		if (n < 1024) return n + ' B';
		if (n < 1024 * 1024) return Math.round(n / 102.4) / 10 + ' KB';
		if (n < 1024 * 1024 * 1024) return Math.round(n / (1024 * 102.4)) / 10 + ' MB';
		return Math.round(n / (1024 * 1024 * 102.4)) / 10 + ' GB';
	}

	function uid(prefix) {
		return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
	}

	const ICONS = {
		compare: '<rect x="3" y="4" width="7" height="16" rx="1.6"/><rect x="14" y="4" width="7" height="16" rx="1.6"/>',
		explorer: '<path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/>',
		settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
		console: '<rect x="3" y="4.5" width="18" height="15" rx="2.4"/><path d="m7 9.5 3 2.5-3 2.5M13 14.5h4"/>',
		file: '<path d="M6.5 3h7l4 4v14h-11zM13.5 3v4h4"/>',
		archive: '<rect x="3.5" y="4" width="17" height="4.5" rx="1.2"/><path d="M5 8.5v10.7A1.3 1.3 0 0 0 6.3 20.5h11.4a1.3 1.3 0 0 0 1.3-1.3V8.5M9.7 12h4.6"/>',
		folder: '<path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/>',
		files: '<path d="M4 6h7l2 2h7v10H4z"/><path d="M8 11h8M8 14.5h6"/>',
		subtree: '<path d="M5 5v14M5 9h6M5 13h10M5 17h8"/><circle cx="16" cy="8" r="1.6"/><circle cx="18" cy="13" r="1.6"/><circle cx="16" cy="17" r="1.6"/>',
		close: '<path d="m6 6 12 12M18 6 6 18"/>',
		chevron: '<path d="m9 5 7 7-7 7"/>',
		up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
		refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8.2A7 7 0 0 1 19.2 10M17.9 15.8A7 7 0 0 1 4.8 14"/>',
		convert: '<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
		copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
		external: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
		share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4M8.2 13.2l7.6 4"/>',
		more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
		info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
		warning: '<path d="M12 3.5 21.5 20h-19Z"/><path d="M12 9v5M12 17h.01"/>',
		check: '<path d="m4.5 12.5 5 5 10-11"/>',
		plus: '<path d="M12 5v14M5 12h14"/>',
		tabs: '<path d="M4 7h16M4 12h16M4 17h10"/>',
		workspace: '<path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/>',
		trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
		openbook: '<path d="M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1Z"/><path d="M12 6.5V20"/>',
	};

	function icon(name, className) {
		const inner = ICONS[name] || ICONS.file;
		return `<svg class="wk-ico${className ? ' ' + esc(className) : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
	}

	/* --------------------------------------------------------------- 桥接 */

	const clientLogs = [];
	function logClient(message) {
		const now = new Date();
		const stamp = [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
		clientLogs.push(stamp + ' ' + String(message));
		if (clientLogs.length > 300) clientLogs.splice(0, clientLogs.length - 300);
	}

	function nativeBridge() {
		return (typeof window.WispkitAndroid === 'object' && window.WispkitAndroid) ? window.WispkitAndroid : null;
	}

	function hasNative() {
		return Boolean(nativeBridge());
	}

	function nativeSecret() {
		try {
			const cookie = document.cookie || '';
			const prefix = 'wispkit_android_bridge=';
			const parts = cookie.split(';');
			for (let i = 0; i < parts.length; i += 1) {
				const part = parts[i].replace(/^\s+/, '');
				if (part.indexOf(prefix) === 0) return decodeURIComponent(part.slice(prefix.length));
			}
		} catch (_error) { /* opaque or unavailable */ }
		return '';
	}

	/** Call a sensitive native bridge method with the per-process cookie secret. */
	function nativeCall(method, args) {
		const bridge = nativeBridge();
		if (!bridge || typeof bridge[method] !== 'function') return undefined;
		try {
			return bridge[method].apply(bridge, (args || []).concat([nativeSecret()]));
		} catch (error) {
			logClient('native ' + method + ' failed: ' + error);
			return undefined;
		}
	}

	/* --------------------------------------------------------------- 状态 */

	function readStoredState() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			return raw ? JSON.parse(raw) : null;
		} catch (_error) {
			return null;
		}
	}

	function defaultWorkspaces() {
		return [{ id: 'default', path: ROOT, builtin: true }];
	}

	function createDefaultState() {
		return {
			version: 3,
			workspaces: defaultWorkspaces(),
			activeWorkspaceId: 'default',
			tabs: [
				{ id: 'compare', kind: 'compare', pinned: true, path: ROOT },
				{ id: 'explorer', kind: 'explorer', pinned: true },
				{ id: 'files', kind: 'files', pinned: true },
				{ id: 'terminal', kind: 'terminal', pinned: true },
				{ id: 'settings', kind: 'settings', pinned: true },
			],
			activeTabId: 'compare',
			explorerDirs: { default: ROOT },
		};
	}

	function normalizeState(raw) {
		const clean = createDefaultState();
		if (!raw || typeof raw !== 'object') return clean;

		// Workspaces: default is rebuilt from the current ROOT. Copied/archived
		// workspaces live below ROOT; direct workspaces may live below any
		// allowed root (e.g. /storage after All files access).
		const seenPaths = { [ROOT]: true };
		const workspaces = clean.workspaces;
		if (Array.isArray(raw.workspaces)) {
			for (const item of raw.workspaces) {
				if (!item || typeof item !== 'object' || item.id === 'default' || item.builtin) continue;
				const path = normalizePath(item.path);
				if (!path || path === ROOT || !isAllowedPath(path) || seenPaths[path]) continue;
				seenPaths[path] = true;
				const ws = { id: String(item.id || uid('ws-')), path, name: String(item.name || basename(path)) };
				if (item.direct === true) ws.direct = true;
				if (item.archive === true) ws.archive = true;
				workspaces.push(ws);
			}
		}
		clean.workspaces = workspaces;
		if (typeof raw.activeWorkspaceId === 'string' && workspaces.some(w => w.id === raw.activeWorkspaceId)) {
			clean.activeWorkspaceId = raw.activeWorkspaceId;
		}
		const active = workspaces.find(w => w.id === clean.activeWorkspaceId) || workspaces[0];

		// Tabs: pinned tabs always exist in canonical order.
		const pinnedOrder = ['compare', 'explorer', 'files', 'terminal', 'settings'];
		const rawTabs = Array.isArray(raw.tabs) ? raw.tabs : [];
		const tabs = [];
		const seenIds = {};
		for (const kind of pinnedOrder) {
			const found = rawTabs.find(tab => tab && tab.kind === kind);
			const pinned = kind === 'compare'
				? { id: 'compare', kind: 'compare', pinned: true, path: active.path }
				: { id: kind, kind, pinned: true };
			if (kind === 'compare' && found && typeof found.path === 'string' && isInside(active.path, found.path)) {
				pinned.path = normalizePath(found.path);
			}
			tabs.push(pinned);
			seenIds[pinned.id] = true;
		}
		for (const item of rawTabs) {
			if (!item || typeof item !== 'object') continue;
			if (pinnedOrder.indexOf(item.kind) !== -1) continue;
			if (item.kind === 'console' || item.kind === 'log') {
				if (!seenIds.log) {
					tabs.push({ id: 'log', kind: 'log', pinned: false });
					seenIds.log = true;
				}
				continue;
			}
			if (item.kind === 'file' || item.kind === 'subtree') {
				const path = normalizePath(item.path);
				if (!path || !isAllowedPath(path)) continue;
				let id = typeof item.id === 'string' && item.id ? item.id : uid('tab-');
				if (seenIds[id]) id = uid('tab-');
				seenIds[id] = true;
				const tab = { id, kind: item.kind, pinned: false, path };
				if (item.kind === 'file' && item.view === 'convert') tab.view = item.view;
				if (item.kind === 'subtree') tab.title = `${tr('tabSubtree')} · ${basename(path)}`;
				else tab.title = typeof item.title === 'string' && item.title ? item.title : basename(path);
				tabs.push(tab);
			}
		}
		clean.tabs = tabs;
		const rawActive = raw.activeTabId === 'console' ? 'log' : raw.activeTabId;
		if (typeof rawActive === 'string' && tabs.some(tab => tab.id === rawActive)) {
			clean.activeTabId = rawActive;
		}

		const dirs = {};
		for (const ws of workspaces) {
			const candidate = raw.explorerDirs && typeof raw.explorerDirs === 'object' ? raw.explorerDirs[ws.id] : '';
			const path = normalizePath(candidate);
			dirs[ws.id] = path && isInside(ws.path, path) ? path : ws.path;
		}
		clean.explorerDirs = dirs;
		return clean;
	}

	const state = normalizeState(readStoredState());
	if (!state.tabs.length) state.tabs = createDefaultState().tabs;

	function saveState() {
		try {
			const plain = {
				version: 3,
				workspaces: state.workspaces.map(ws => {
					const out = { id: ws.id, path: ws.path, name: ws.name, builtin: ws.builtin === true };
					if (ws.direct === true) out.direct = true;
					if (ws.archive === true) out.archive = true;
					return out;
				}),
				activeWorkspaceId: state.activeWorkspaceId,
				tabs: state.tabs.map(tab => {
					const out = { id: tab.id, kind: tab.kind, pinned: tab.pinned === true };
					if (tab.path) out.path = tab.path;
					if (tab.title) out.title = tab.title;
					if (tab.view) out.view = tab.view;
					return out;
				}),
				activeTabId: state.activeTabId,
				explorerDirs: state.explorerDirs,
			};
			localStorage.setItem(STORAGE_KEY, JSON.stringify(plain));
		} catch (error) {
			logClient('saveState failed: ' + error);
		}
	}

	function activeWorkspace() {
		return state.workspaces.find(ws => ws.id === state.activeWorkspaceId) || state.workspaces[0];
	}

	function workspaceName(ws) {
		if (!ws) return '';
		if (ws.builtin) return tr('defaultWorkspace');
		return ws.name || basename(ws.path);
	}

	function activeTab() {
		return state.tabs.find(tab => tab.id === state.activeTabId) || state.tabs[0];
	}

	function tabById(id) {
		return state.tabs.find(tab => tab.id === id) || null;
	}

	function pinned(kind) {
		return state.tabs.find(tab => tab.kind === kind && tab.pinned) || null;
	}

	function titleFor(tab) {
		if (!tab) return 'Wispkit';
		switch (tab.kind) {
			case 'compare': return tr('tabCompare');
			case 'explorer': return tr('tabExplorer');
			case 'files': return tr('tabFiles');
			case 'settings': return tr('tabSettings');
			case 'terminal': return tr('tabTerminal');
			case 'log':
			case 'console': return tr('tabLog');
			case 'subtree': return `${tr('tabSubtree')} · ${basename(tab.path)}`;
			case 'file': return tab.title || basename(tab.path) || tr('tabFile');
			default: return 'Wispkit';
		}
	}

	function iconFor(tab) {
		switch (tab.kind) {
			case 'compare': return 'compare';
			case 'explorer': return 'explorer';
			case 'files': return 'files';
			case 'settings': return 'settings';
			case 'terminal': return 'console';
			case 'log':
			case 'console': return 'file';
			case 'subtree': return 'subtree';
			default: return 'file';
		}
	}

	/* ------------------------------------------------------------ DOM 元素 */

	const dom = {
		root: $('wk-app'),
		workspaceChip: $('wk-workspace-chip'),
		workspaceName: $('wk-workspace-name'),
		currentTitle: $('wk-current-title'),
		drawer: $('wk-drawer'),
		drawerScrim: $('wk-drawer-scrim'),
		drawerBtn: $('wk-drawer-btn'),
		drawerClose: $('wk-drawer-close'),
		drawerWs: $('wk-drawer-ws'),
		drawerWsName: $('wk-drawer-ws-name'),
		drawerWsSub: $('wk-drawer-ws-sub'),
		drawerTabs: $('wk-drawer-tabs'),
		drawerCount: $('wk-drawer-count'),
		drawerNewTab: $('wk-drawer-new-tab'),
		drawerActions: $('wk-drawer-actions'),
		drawerFoot: $('wk-drawer-foot'),
		panelExplorer: $('wk-panel-explorer'),
		panelFiles: $('wk-panel-files'),
		panelTerminal: $('wk-panel-terminal'),
		panelSettings: $('wk-panel-settings'),
		panelConsole: $('wk-panel-console'),
		frames: $('wk-frames'),
		sheetLayer: $('wk-sheet-layer'),
		sheetTitle: $('wk-sheet-title'),
		sheetBody: $('wk-sheet-body'),
		busy: $('wk-busy'),
		busyText: $('wk-busy-text'),
		toastLayer: $('wk-toast-layer'),
	};

	/* -------------------------------------------------------------- Toast */

	function showToast(message, kind) {
		if (!dom.toastLayer) return;
		const el = document.createElement('div');
		el.className = 'wk-toast' + (kind === 'error' ? ' is-error' : '');
		el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
		el.textContent = String(message || '');
		dom.toastLayer.appendChild(el);
		while (dom.toastLayer.children.length > 3) dom.toastLayer.removeChild(dom.toastLayer.firstElementChild);
		window.setTimeout(() => {
			el.classList.add('is-leaving');
			window.setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
		}, 3200);
	}

	/* -------------------------------------------------------------- Sheet */

	let sheetOpen = false;

	function closeSheet() {
		if (!dom.sheetLayer || !sheetOpen) return;
		sheetOpen = false;
		dom.sheetLayer.hidden = true;
		dom.sheetBody.replaceChildren();
		document.body.classList.remove('wk-sheet-open');
	}

	function openSheetNode(title, node, options) {
		if (!dom.sheetLayer) return;
		dom.sheetTitle.textContent = title || '';
		dom.sheetBody.replaceChildren();
		if (options && options.description) {
			const description = document.createElement('p');
			description.className = 'wk-sheet-description';
			description.textContent = options.description;
			dom.sheetBody.appendChild(description);
		}
		dom.sheetBody.appendChild(node);
		sheetOpen = true;
		dom.sheetLayer.hidden = false;
		document.body.classList.add('wk-sheet-open');
		try { $('wk-sheet-close').focus({ preventScroll: true }); } catch (_error) { /* old webview */ }
	}

	function sheetItem(item) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'wk-sheet-item' + (item.disabled ? ' is-disabled' : '') + (item.danger ? ' is-danger' : '');
		if (item.disabled) button.setAttribute('aria-disabled', 'true');
		const iconHost = document.createElement('span');
		iconHost.className = 'wk-sheet-item-icon';
		iconHost.innerHTML = icon(item.icon || 'file');
		const textHost = document.createElement('span');
		textHost.className = 'wk-sheet-item-text';
		const label = document.createElement('span');
		label.className = 'wk-sheet-item-label';
		label.textContent = item.label || '';
		textHost.appendChild(label);
		if (item.desc) {
			const desc = document.createElement('span');
			desc.className = 'wk-sheet-item-desc';
			desc.textContent = item.desc;
			textHost.appendChild(desc);
		}
		button.appendChild(iconHost);
		button.appendChild(textHost);
		if (item.badge) {
			const badge = document.createElement('span');
			badge.className = 'wk-sheet-item-badge';
			badge.textContent = item.badge;
			button.appendChild(badge);
		}
		if (item.disabled) {
			button.addEventListener('click', () => showToast(item.desc || tr('availableOnlyAndroid')));
			return button;
		}
		button.addEventListener('click', () => {
			if (typeof item.onClick !== 'function') return;
			if (item.keepOpen !== true) closeSheet();
			try { item.onClick(); } catch (error) { logClient('menu action failed: ' + error); showToast(String(error && error.message ? error.message : error), 'error'); }
		});
		return button;
	}

	function openSheetItems(title, description, items) {
		const list = document.createElement('div');
		list.className = 'wk-sheet-list';
		for (const item of items) {
			if (!item) continue;
			if (item.section) {
				const heading = document.createElement('div');
				heading.className = 'wk-sheet-section';
				heading.textContent = item.section;
				list.appendChild(heading);
				continue;
			}
			list.appendChild(sheetItem(item));
		}
		openSheetNode(title, list, { description });
	}

	/* ----------------------------------------------------- 原生动作 / 菜单 */

	function nativeOrExplain() {
		if (hasNative()) return true;
		showToast(tr('availableOnlyAndroid'));
		return false;
	}

	function openFilePicker() {
		if (!nativeOrExplain()) return;
		closeSheet();
		const ok = nativeCall('pickFile', []);
		if (!ok) showToast(tr('openFileFailed'), 'error');
		else logClient('requested file picker');
	}

	function pickWorkspaceFolder() {
		if (!nativeOrExplain()) return;
		closeSheet();
		const ok = nativeCall('pickFolder', []);
		if (!ok) showToast(tr('pickFolderFailed'), 'error');
		else { setBusy(true, tr('importing')); logClient('requested folder picker'); }
	}

	function pickWorkspaceArchive() {
		if (!nativeOrExplain()) return;
		closeSheet();
		const ok = nativeCall('pickWorkspaceArchive', []);
		if (!ok) showToast(tr('openFileFailed'), 'error');
		else { setBusy(true, tr('archiveImporting')); logClient('requested archive picker'); }
	}

	function openArchiveWorkspaceFlow() {
		closeSheet();
		pickWorkspaceArchive();
	}

	function pickDirectFolder() {
		if (!nativeOrExplain()) return;
		closeSheet();
		const ok = nativeCall('pickFolderDirect', []);
		if (!ok) {
			showToast(tr('grantNotYet'), 'error');
			logClient('direct folder picker refused (not granted)');
			return;
		}
		setBusy(true, tr('directImporting'));
		logClient('requested direct folder picker');
	}

	function showDirectAccessDialog() {
		const wrap = document.createElement('div');
		wrap.className = 'wk-dialog wk-dialog-left';
		const body = document.createElement('p');
		body.className = 'wk-dialog-message';
		body.textContent = tr('directFlowBody');
		const actions = document.createElement('div');
		actions.className = 'wk-dialog-actions';
		const grant = document.createElement('button');
		grant.type = 'button';
		grant.className = 'wk-btn wk-btn-primary';
		grant.textContent = tr('goGrant');
		grant.addEventListener('click', () => {
			closeSheet();
			const opened = nativeCall('requestAllFilesAccess', []);
			if (opened) showToast(tr('grantOpened'));
			else showToast(tr('grantNotYet'), 'error');
		});
		const copyButton = document.createElement('button');
		copyButton.type = 'button';
		copyButton.className = 'wk-btn';
		copyButton.textContent = tr('importCopy');
		copyButton.addEventListener('click', () => { closeSheet(); pickWorkspaceFolder(); });
		const cancel = document.createElement('button');
		cancel.type = 'button';
		cancel.className = 'wk-btn';
		cancel.textContent = tr('ok');
		cancel.addEventListener('click', closeSheet);
		actions.appendChild(grant);
		actions.appendChild(copyButton);
		actions.appendChild(cancel);
		wrap.appendChild(body);
		wrap.appendChild(actions);
		openSheetNode(tr('directFlowTitle'), wrap);
	}

	function openDirectWorkspaceFlow() {
		closeSheet();
		if (!nativeOrExplain()) return;
		const granted = nativeCall('isAllFilesGranted', []);
		if (granted === true) {
			pickDirectFolder();
			return;
		}
		showDirectAccessDialog();
	}

	function setBusy(visible, text) {
		if (!dom.busy) return;
		dom.busy.hidden = !visible;
		if (dom.busyText) dom.busyText.textContent = text || '';
	}

	function copyText(text, okMessage) {
		if (hasNative()) {
			nativeCall('copyText', [text]);
			showToast(okMessage || tr('pathCopied'));
			return;
		}
		if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
			navigator.clipboard.writeText(text).then(() => showToast(okMessage || tr('pathCopied'))).catch(() => showToast(tr('copyFailed'), 'error'));
		} else {
			showToast(tr('copyFailed'), 'error');
		}
	}

	function openWithSystem(path, share) {
		if (!nativeOrExplain()) return;
		const ok = nativeCall(share ? 'sharePath' : 'openPath', [path]);
		if (ok === true) {
			showToast(tr(share ? 'shareRequested' : 'openedSystem'));
			logClient((share ? 'share ' : 'open system ') + path);
		} else {
			showToast(tr(share ? 'shareFailed' : 'openSystemFailed'), 'error');
		}
	}

	function openRowMenu(entry) {
		if (!entry) return;
		const path = entry.path;
		const items = [];
		if (entry.isDirectory) {
			items.push({ icon: 'subtree', label: tr('openRowTree'), onClick: () => openSubtreeTab(path) });
			items.push({ icon: 'compare', label: tr('openRowCompare'), onClick: () => openCompareFor(path) });
			items.push({ icon: 'folder', label: tr('openRowTitle'), onClick: () => navigateExplorer(path) });
		} else {
			items.push({ icon: 'file', label: tr('openRowTitle'), badge: viewerName(path), onClick: () => openFileTab(path) });
			items.push({ icon: 'external', label: tr('openRowSystem'), disabled: !hasNative(), desc: hasNative() ? '' : tr('availableOnlyAndroid'), onClick: () => openWithSystem(path, false) });
			items.push({ icon: 'share', label: tr('openRowShare'), disabled: !hasNative(), desc: hasNative() ? '' : tr('availableOnlyAndroid'), onClick: () => openWithSystem(path, true) });
		}
		addConversionItem(items, entry, LANG, openFileTab);
		items.push({ icon: 'copy', label: tr('openRowCopy'), onClick: () => copyText(path, tr('pathCopied')) });
		openSheetItems((entry.name || basename(path)).replace(/^\d{13}-/, ''), path, items);
	}

	function openNewTabSheet() {
		openSheetItems(tr('newTab'), '', [
			{ icon: 'file', label: tr('openFile'), desc: hasNative() ? tr('openFileDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: openFilePicker },
			{ icon: 'folder', label: tr('openFolderDirect'), desc: hasNative() ? tr('openFolderDirectDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: openDirectWorkspaceFlow },
			{ icon: 'folder', label: tr('openFolder'), desc: hasNative() ? tr('openFolderDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: pickWorkspaceFolder },
			{ icon: 'archive', label: tr('openArchive'), desc: hasNative() ? tr('openArchiveDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: pickWorkspaceArchive },
			{ section: tr('tabList') },
			{ icon: 'compare', label: tr('goCompare'), desc: tr('goCompareDesc'), onClick: () => selectTab('compare') },
			{ icon: 'explorer', label: tr('goExplorer'), desc: tr('goExplorerDesc'), onClick: () => selectTab('explorer') },
			{ icon: 'files', label: tr('goFiles'), desc: tr('goFilesDesc'), onClick: () => selectTab('files') },
			{ icon: 'console', label: tr('tabTerminal'), desc: tr('terminalHint'), onClick: openTerminalTab },
			{ icon: 'console', label: tr('openConsole'), desc: tr('openConsoleDesc'), onClick: openConsoleTab },
			{ icon: 'settings', label: tr('goSettings'), desc: tr('goSettingsDesc'), onClick: () => selectTab('settings') },
		]);
	}

	function _openMainMenuSheet() {
		openSheetItems(tr('menu'), '', [
			{ icon: 'file', label: tr('openFile'), desc: hasNative() ? tr('openFileDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: openFilePicker },
			{ icon: 'folder', label: tr('openFolder'), desc: hasNative() ? tr('openFolderDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: pickWorkspaceFolder },
			{ icon: 'workspace', label: tr('workspacesTitle'), onClick: openWorkspaceSheet },
			{ icon: 'tabs', label: tr('tabList'), onClick: openTabListSheet },
			{ icon: 'console', label: tr('consoleTitle'), onClick: openConsoleTab },
			{ icon: 'settings', label: tr('settingsTitle'), onClick: () => selectTab('settings') },
			{ icon: 'info', label: tr('about'), desc: tr('aboutDesc'), onClick: openAboutSheet },
		]);
	}

	function openAboutSheet() {
		loadHostInfo();
		const lines = [];
		lines.push(tr('aboutWispkit') + ' ' + (CFG.wispkitVersion || '0.2.20'));
		lines.push(tr('aboutVersion') + ' ' + (CFG.version || '0.3.0'));
		lines.push(tr('aboutNode') + ' ' + (CFG.nodeVersion || '26.15.0'));
		if (hostInfo) {
			lines.push(tr('aboutHost') + ': ' + [hostInfo.model, 'Android API ' + hostInfo.sdk, hostInfo.versionName].filter(Boolean).join(' · '));
		} else {
			lines.push(tr('aboutHost') + ': ' + tr('hostInfoUnavailable'));
		}
		if (allFilesGranted !== null) {
			lines.push(tr('allFilesLabel') + ': ' + tr(allFilesGranted ? 'allFilesOn' : 'allFilesOff'));
		}
		const wrap = document.createElement('div');
		wrap.className = 'wk-about';
		const paragraph = document.createElement('p');
		paragraph.className = 'wk-about-lines';
		paragraph.textContent = lines.join('\n');
		const security = document.createElement('p');
		security.className = 'wk-about-security';
		security.textContent = tr('aboutSecurity');
		const consoleButton = document.createElement('button');
		consoleButton.type = 'button';
		consoleButton.className = 'wk-btn wk-btn-primary wk-about-button';
		consoleButton.textContent = tr('openConsole');
		consoleButton.addEventListener('click', () => { closeSheet(); openConsoleTab(); });
		wrap.appendChild(paragraph);
		wrap.appendChild(security);
		wrap.appendChild(consoleButton);
		openSheetNode(tr('aboutTitle'), wrap);
	}

	/* ------------------------------------------------------------ Tabs UI */

	function renderTabs() {
		if (!dom.drawerTabs) return;
		dom.drawerTabs.replaceChildren();
		for (const tab of state.tabs) {
			const wrap = document.createElement('div');
			wrap.className = 'wk-drawer-tab' + (tab.id === state.activeTabId ? ' is-active' : '');
			wrap.setAttribute('role', 'presentation');

			const main = document.createElement('button');
			main.type = 'button';
			main.className = 'wk-drawer-tab-main';
			main.setAttribute('role', 'tab');
			main.setAttribute('aria-selected', tab.id === state.activeTabId ? 'true' : 'false');
			main.dataset.tabId = tab.id;
			main.title = titleFor(tab);
			main.innerHTML = icon(iconFor(tab), 'wk-drawer-tab-icon') + '<span class="wk-drawer-tab-label"></span>';
			main.querySelector('.wk-drawer-tab-label').textContent = titleFor(tab);
			main.addEventListener('click', () => selectTab(tab.id));
			wrap.appendChild(main);

			if (tab.pinned) {
				const pin = document.createElement('span');
				pin.className = 'wk-drawer-tab-pin';
				pin.textContent = tr('pinnedLabel');
				wrap.appendChild(pin);
			}
			if (!tab.pinned) {
				const close = document.createElement('button');
				close.type = 'button';
				close.className = 'wk-drawer-tab-close';
				close.setAttribute('aria-label', tr('closeTab') + ': ' + titleFor(tab));
				close.title = tr('closeTab');
				close.innerHTML = icon('close');
				close.addEventListener('click', event => { event.stopPropagation(); closeTab(tab.id); });
				wrap.appendChild(close);
			}
			dom.drawerTabs.appendChild(wrap);
		}
		if (dom.drawerCount) dom.drawerCount.textContent = String(state.tabs.length);
		const active = activeTab();
		if (dom.currentTitle) dom.currentTitle.textContent = titleFor(active);
		const ws = activeWorkspace();
		if (dom.workspaceName) dom.workspaceName.textContent = workspaceName(ws);
		if (dom.drawerWsName) dom.drawerWsName.textContent = workspaceName(ws);
		if (dom.drawerWsSub) {
			const kind = ws.direct ? tr('directBadge') : (ws.archive ? tr('archiveBadge') : (ws.builtin ? '' : tr('copyBadge')));
			dom.drawerWsSub.textContent = (kind ? kind + ' · ' : '') + ws.path;
		}
		if (dom.drawerFoot) dom.drawerFoot.textContent = 'Wispkit Android ' + (CFG.version || '0.3.0');
		renderDrawerActions();
		window.requestAnimationFrame(() => {
			const current = dom.drawerTabs.querySelector('.wk-drawer-tab.is-active');
			if (current && typeof current.scrollIntoView === 'function' && drawerOpen) {
				try { current.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (_error) { /* ignore */ }
			}
		});
	}

	let drawerOpen = false;

	function openDrawer() {
		if (!dom.drawer || drawerOpen) return;
		drawerOpen = true;
		dom.drawer.classList.add('is-open');
		dom.drawer.setAttribute('aria-hidden', 'false');
		if (dom.drawerScrim) dom.drawerScrim.hidden = false;
		if (dom.drawerBtn) dom.drawerBtn.setAttribute('aria-expanded', 'true');
		document.body.classList.add('wk-drawer-open');
	}

	function closeDrawer() {
		if (!dom.drawer || !drawerOpen) return;
		drawerOpen = false;
		dom.drawer.classList.remove('is-open');
		dom.drawer.setAttribute('aria-hidden', 'true');
		if (dom.drawerScrim) dom.drawerScrim.hidden = true;
		if (dom.drawerBtn) dom.drawerBtn.setAttribute('aria-expanded', 'false');
		document.body.classList.remove('wk-drawer-open');
	}

	function drawerActionButton(item) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'wk-drawer-action' + (item.subtle ? ' is-subtle' : '');
		const iconHost = document.createElement('span');
		iconHost.className = 'wk-drawer-action-icon';
		iconHost.innerHTML = icon(item.icon || 'file');
		const textHost = document.createElement('span');
		textHost.className = 'wk-drawer-action-text';
		const label = document.createElement('span');
		label.className = 'wk-drawer-action-label';
		label.textContent = item.label;
		textHost.appendChild(label);
		if (item.desc) {
			const desc = document.createElement('span');
			desc.className = 'wk-drawer-action-desc';
			desc.textContent = item.desc;
			textHost.appendChild(desc);
		}
		button.appendChild(iconHost);
		button.appendChild(textHost);
		if (item.badge) {
			const badge = document.createElement('span');
			badge.className = 'wk-drawer-action-badge';
			badge.textContent = item.badge;
			button.appendChild(badge);
		}
		button.addEventListener('click', () => {
			if (item.keepDrawer !== true) closeDrawer();
			try { item.onClick(); } catch (error) { showToast(String(error && error.message ? error.message : error), 'error'); }
		});
		return button;
	}

	function renderDrawerActions() {
		if (!dom.drawerActions) return;
		dom.drawerActions.replaceChildren();
		const group = (label) => {
			const heading = document.createElement('div');
			heading.className = 'wk-drawer-section-head';
			heading.textContent = label;
			dom.drawerActions.appendChild(heading);
		};
		group(tr('drawerOpenGroup'));
		const actions = [
			{ icon: 'file', label: tr('openFile'), desc: tr('openFileDesc'), onClick: openFilePicker },
			{ icon: 'folder', label: tr('openFolderDirect'), desc: tr('openFolderDirectDesc'), onClick: openDirectWorkspaceFlow },
			{ icon: 'folder', label: tr('openFolder'), desc: tr('openFolderDesc'), subtle: true, onClick: pickWorkspaceFolder },
			{ icon: 'archive', label: tr('openArchive'), desc: tr('openArchiveDesc'), onClick: openArchiveWorkspaceFlow },
		];
		for (const item of actions) dom.drawerActions.appendChild(drawerActionButton(item));
		group(tr('drawerToolsGroup'));
		const tools = [
			{ icon: 'workspace', label: tr('workspacesTitle'), onClick: () => openWorkspaceSheet() },
			{ icon: 'files', label: tr('goFiles'), desc: tr('goFilesDesc'), onClick: () => selectTab('files') },
			{ icon: 'console', label: tr('terminalTitle'), desc: tr('terminalHint'), onClick: openTerminalTab },
			{ icon: 'file', label: tr('consoleTitle'), onClick: openConsoleTab },
			{ icon: 'settings', label: tr('settingsTitle'), onClick: () => selectTab('settings') },
			{ icon: 'info', label: tr('about'), onClick: openAboutSheet },
		];
		for (const item of tools) dom.drawerActions.appendChild(drawerActionButton(item));
	}

	function selectTab(id) {
		if (!tabById(id)) return;
		const changed = state.activeTabId !== id;
		state.activeTabId = id;
		if (changed) saveState();
		closeDrawer();
		closeSheet();
		renderAll();
	}

	function closeTab(id) {
		const tab = tabById(id);
		if (!tab || tab.pinned || !canDiscard(frames.get(id), LANG)) return;
		const index = state.tabs.findIndex(item => item.id === id);
		state.tabs.splice(index, 1);
		destroyFrame(id);
		if (state.activeTabId === id) {
			const next = state.tabs[index] || state.tabs[index - 1] || state.tabs[0];
			state.activeTabId = next ? next.id : 'compare';
		}
		saveState();
		renderAll();
	}

	function openTabListSheet() {
		const wrap = document.createElement('div');
		wrap.className = 'wk-tablist';
		for (const tab of state.tabs) {
			const row = document.createElement('div');
			row.className = 'wk-tablist-row' + (tab.id === state.activeTabId ? ' is-active' : '');
			const main = document.createElement('button');
			main.type = 'button';
			main.className = 'wk-tablist-main';
			main.innerHTML = icon(iconFor(tab), 'wk-tab-icon') + '<span class="wk-tablist-label"></span>';
			main.querySelector('.wk-tablist-label').textContent = titleFor(tab);
			main.addEventListener('click', () => selectTab(tab.id));
			row.appendChild(main);
			if (!tab.pinned) {
				const close = document.createElement('button');
				close.type = 'button';
				close.className = 'wk-tablist-close';
				close.setAttribute('aria-label', tr('closeTab') + ': ' + titleFor(tab));
				close.title = tr('closeTab');
				close.innerHTML = icon('close');
				close.addEventListener('click', () => { closeTab(tab.id); openTabListSheet(); });
				row.appendChild(close);
			}
			wrap.appendChild(row);
		}
		const addButton = document.createElement('button');
		addButton.type = 'button';
		addButton.className = 'wk-btn wk-btn-primary wk-tablist-add';
		addButton.innerHTML = icon('plus') + '<span></span>';
		addButton.querySelector('span').textContent = tr('newTab');
		addButton.addEventListener('click', () => { closeSheet(); openNewTabSheet(); });
		wrap.appendChild(addButton);
		openSheetNode(tr('tabList'), wrap, { description: tr('tabListDesc') });
	}

	/* --------------------------------------------------------- 工作区管理 */

	function openWorkspaceSheet() {
		const items = [];
		for (const ws of state.workspaces) {
			const isActive = ws.id === state.activeWorkspaceId;
			const kind = ws.direct ? tr('directBadge') : (ws.archive ? tr('archiveBadge') : (ws.builtin ? '' : tr('copyBadge')));
			items.push({
				icon: isActive ? 'check' : (ws.direct ? 'workspace' : 'folder'),
				label: workspaceName(ws),
				desc: (kind ? kind + ' · ' : '') + ws.path,
				badge: isActive ? tr('currentBadge') : '',
				keepOpen: false,
				onClick: () => switchWorkspace(ws.id),
			});
		}
		items.push({ section: tr('drawerOpenGroup') });
		items.push({ icon: 'folder', label: tr('openFolderDirect'), desc: hasNative() ? tr('openFolderDirectDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: openDirectWorkspaceFlow });
		items.push({ icon: 'folder', label: tr('openFolder'), desc: hasNative() ? tr('openFolderDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: pickWorkspaceFolder });
		items.push({ icon: 'archive', label: tr('openArchive'), desc: hasNative() ? tr('openArchiveDesc') : tr('availableOnlyAndroid'), disabled: !hasNative(), onClick: pickWorkspaceArchive });
		openSheetItems(tr('workspaceSheetTitle'), tr('workspaceNote'), items);
	}

	function resetFrame(tab) {
		if (!tab) return;
		destroyFrame(tab.id);
	}

	function workspaceSwitchCleanup(ws) {
		const compare = pinned('compare');
		if (compare) {
			compare.path = ws.path;
			resetFrame(compare);
		}
		state.explorerDirs[ws.id] = ws.path;
		explorer.dir = null;
		explorer.entries = [];
		explorer.error = null;
		terminal.cwd = ws.path;
		resourceManagerRoot = '';
		if (resourceManager && typeof resourceManager.setRoot === 'function') {
			resourceManagerRoot = ws.path;
			resourceManager.setRoot(ws.path);
		}
	}

	function switchWorkspace(id) {
		const ws = state.workspaces.find(item => item.id === id);
		if (!ws) return;
		closeSheet();
		if (ws.id === state.activeWorkspaceId) { renderAll(); return; }
		state.activeWorkspaceId = ws.id;
		workspaceSwitchCleanup(ws);
		saveState();
		renderAll();
		showToast(tr('workspaceSwitched', { name: workspaceName(ws) }));
		logClient('workspace -> ' + workspaceName(ws) + ' (' + ws.path + ')');
	}

	/* ------------------------------------------------------------ 标签动作 */

	function findFileTab(path, view) {
		return state.tabs.find(tab => tab.kind === 'file' && tab.path === path && tab.view === view) || null;
	}

	function findSubtreeTab(path) {
		return state.tabs.find(tab => tab.kind === 'subtree' && tab.path === path) || null;
	}

	function openFileTab(path, view) {
		const cleanPath = normalizePath(path);
		if (!cleanPath || !isAllowedPath(cleanPath)) return;
		if (view !== 'convert') view = undefined;
		const existing = findFileTab(cleanPath, view);
		if (existing) { selectTab(existing.id); return; }
		// Host imports are stored as `<epoch-ms>-<original name>` in incoming/
		// to avoid collisions; the timestamp is an implementation detail and
		// should not be the tab title.
		const displayTitle = basename(cleanPath).replace(/^\d{13}-/, '') || tr('tabFile');
		const tab = { id: uid('f-'), kind: 'file', pinned: false, path: cleanPath, view, title: displayTitle };
		state.tabs.push(tab);
		state.activeTabId = tab.id;
		saveState();
		closeSheet();
		renderAll();
		logClient('open file ' + basename(cleanPath));
	}

	function openSubtreeTab(path) {
		const cleanPath = normalizePath(path);
		if (!cleanPath || !isAllowedPath(cleanPath)) return;
		const existing = findSubtreeTab(cleanPath);
		if (existing) { selectTab(existing.id); return; }
		const tab = { id: uid('t-'), kind: 'subtree', pinned: false, path: cleanPath };
		state.tabs.push(tab);
		state.activeTabId = tab.id;
		saveState();
		closeSheet();
		renderAll();
		logClient('open subtree ' + basename(cleanPath));
	}

	function openConsoleTab() {
		closeSheet();
		let tab = tabById('log');
		if (!tab) {
			tab = { id: 'log', kind: 'log', pinned: false };
			state.tabs.push(tab);
		}
		state.activeTabId = tab.id;
		saveState();
		renderAll();
	}

	function openTerminalTab() {
		closeSheet();
		closeDrawer();
		let tab = tabById('terminal');
		if (!tab) {
			tab = { id: 'terminal', kind: 'terminal', pinned: true };
			state.tabs.unshift(tab);
		}
		state.activeTabId = tab.id;
		saveState();
		renderAll();
	}

	function openCompareFor(path) {
		const compare = pinned('compare');
		if (!compare) return;
		compare.path = normalizePath(path) || activeWorkspace().path;
		resetFrame(compare);
		state.activeTabId = 'compare';
		saveState();
		closeSheet();
		renderAll();
		logClient('compare -> ' + basename(compare.path));
	}

	/* -------------------------------------------------------------- iframes */

	const frames = new Map();

	function viewUrl(tab) {
		const url = new URL('/view', location.origin);
		url.searchParams.set('path', tab.path || activeWorkspace().path);
		url.searchParams.set('lang', LANG);
		url.searchParams.set('android', '1');
		if (tab.kind === 'file' && (tab.view === 'flowscope' || (!tab.view && viewerName(tab.path) === 'FlowScope'))) {
			// Follow the WebView shell itself, not Android's independent system night mode.
			url.searchParams.set('theme', getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'dark' : 'light');
		}
		if (tab.kind === 'compare') {
			url.searchParams.set('view', 'compare');
			url.searchParams.set('right', ROOT);
			url.searchParams.set('ws', activeWorkspace().path);
		} else if (tab.kind === 'subtree') {
			url.searchParams.set('view', 'subtree');
		} else if (tab.kind === 'file' && tab.view) {
			url.searchParams.set('view', tab.view);
		}
		return url.pathname + url.search;
	}

	function ensureFrame(tab) {
		let frame = frames.get(tab.id);
		if (frame) return frame;
		frame = document.createElement('iframe');
		frame.className = 'wk-frame';
		frame.dataset.tabId = tab.id;
		frame.title = titleFor(tab);
		frame.src = viewUrl(tab);
		frame.addEventListener('load', () => onFrameLoad(tab, frame));
		dom.frames.appendChild(frame);
		frames.set(tab.id, frame);
		return frame;
	}

	function destroyFrame(id) {
		const frame = frames.get(id);
		if (frame) {
			frame.remove();
			frames.delete(id);
		}
	}

	function onFrameLoad(tab, frame) {
		try {
			const win = frame.contentWindow;
			if (!win) return;
			const href = win.location.href;
			const url = new URL(href);
			if (url.origin !== location.origin) return;
			const path = url.searchParams.get('path');
			if (path) {
				const cleanPath = normalizePath(path);
				if (tab.kind === 'file' || tab.kind === 'subtree') {
					if (url.searchParams.get('view') === 'subtree') tab.kind = 'subtree';
					if (tab.path !== cleanPath) tab.path = cleanPath;
				}
			}
			const doc = win.document;
			if (tab.kind === 'file') {
				const title = doc && typeof doc.title === 'string' ? doc.title.trim().replace(/^\d{13}-/, '') : '';
				const name = basename(tab.path).replace(/^\d{13}-/, '');
				tab.title = url.pathname.startsWith('/integrations/')
					? `${tab.view === 'convert' ? title : viewerName(tab.path)} · ${name}`
					: title || name;
			} else if (tab.kind === 'subtree') {
				tab.title = `${tr('tabSubtree')} · ${basename(tab.path)}`;
			}
			frame.title = titleFor(tab);
			saveState();
			renderTabs();
			const active = activeTab();
			if (active && active.id === tab.id) document.title = 'Wispkit · ' + titleFor(tab);
		} catch (_error) {
			/* iframe navigated away or was destroyed */
		}
	}

	function frameList() {
		return Array.from(frames.values());
	}

	function isFromTrackedFrame(source) {
		return frameList().some(frame => {
			try { return frame.contentWindow === source; } catch (_error) { return false; }
		});
	}

	window.addEventListener('message', event => {
		if (!event || !isFromTrackedFrame(event.source)) return;
		const data = event.data || {};
		if (data.source !== 'wispkit-dsh') return;
		if (data.type === 'dirty') return trackDocumentChange(event, frameList());
		if (data.type === 'filesChanged' && event.origin === location.origin) {
			if (activeTab()?.kind === 'files') void loadExplorer(explorerDir());
			else explorer.dir = null;
			return;
		}
		if (data.type === 'openPath') {
			const path = normalizePath(data.path);
			if (!path) return;
			if (data.view === 'convert') openFileTab(path, 'convert');
			else if (data.isDirectory === true) openSubtreeTab(path);
			else openFileTab(path);
			return;
		}
		if (data.type === 'openTerminal') {
			showToast(tr('unsupportedTerminal'), 'error');
			logClient('openTerminal requested (unsupported on Android)');
		}
	});

	/* ----------------------------------------------------------- 资源管理器 */

	const explorer = { dir: null, loading: false, error: null, entries: [], seq: 0 };

	function explorerDir() {
		const ws = activeWorkspace();
		const candidate = normalizePath(state.explorerDirs[ws.id] || ws.path);
		return isInside(ws.path, candidate) ? candidate : ws.path;
	}

	function explorerParent() {
		const ws = activeWorkspace();
		const dir = explorerDir();
		if (normalizePath(dir) === normalizePath(ws.path)) return null;
		const parent = dirname(dir);
		return isInside(ws.path, parent) ? parent : ws.path;
	}

	function navigateExplorer(dir) {
		const ws = activeWorkspace();
		const clean = normalizePath(dir);
		if (!isInside(ws.path, clean)) return;
		state.explorerDirs[ws.id] = clean;
		saveState();
		void loadExplorer(clean);
	}

	async function loadExplorer(dir) {
		const target = normalizePath(dir);
		explorer.seq += 1;
		const seq = explorer.seq;
		explorer.dir = target;
		explorer.loading = true;
		explorer.error = null;
		explorer.entries = [];
		if (activeTab() && activeTab().kind === 'files') renderExplorer();
		try {
			const response = await fetch('/api/tree?path=' + encodeURIComponent(target), { credentials: 'same-origin' });
			if (!response.ok) {
				let detail = 'HTTP ' + response.status;
				try { const payload = await response.json(); if (payload && payload.error) detail = String(payload.error); } catch (_error) { /* ignore */ }
				throw new Error(detail);
			}
			const data = await response.json();
			if (seq !== explorer.seq) return;
			let entries = Array.isArray(data.entries) ? data.entries.slice() : [];
		if (target === ROOT) entries = entries.filter(entry => entry && entry.name !== 'workspaces' && entry.name !== 'archives');
			entries = entries.filter(entry => entry && entry.name !== '.wispkit' && entry.name !== '.WispkitView');
			explorer.entries = entries;
			explorer.loading = false;
			explorer.error = null;
		} catch (error) {
			if (seq !== explorer.seq) return;
			explorer.loading = false;
			explorer.error = error && error.message ? String(error.message) : String(error);
			explorer.entries = [];
		}
		if (activeTab() && activeTab().kind === 'files') renderExplorer();
	}

	function renderExplorer() {
		const panel = dom.panelFiles;
		if (!panel) return;
		const ws = activeWorkspace();
		const dir = explorerDir();
		const relative = relativeTo(ws.path, dir);
		const workspaceNote = ws.builtin ? ''
			: ws.direct ? tr('directWorkspaceNote')
				: ws.archive ? tr('archiveWorkspaceNote')
					: tr('explorerCopyNote');
		const up = explorerParent();
		const parts = [];
		parts.push('<div class="wk-explorer">');
		parts.push('<div class="wk-explorer-head">');
		parts.push(`<button type="button" class="wk-round-btn" data-eaction="up" aria-label="${esc(tr('explorerUp'))}" title="${esc(tr('explorerUp'))}" ${up ? '' : 'disabled'}>${icon('up')}</button>`);
		parts.push('<div class="wk-explorer-location"><span class="wk-explorer-ws">' + esc(workspaceName(ws)) + '</span><span class="wk-explorer-rel" title="' + esc(dir) + '">' + esc(relative ? '/ ' + relative : '/') + '</span></div>');
		parts.push(`<button type="button" class="wk-round-btn" data-eaction="refresh" aria-label="${esc(tr('explorerRefresh'))}" title="${esc(tr('explorerRefresh'))}">${icon('refresh')}</button>`);
		parts.push('</div>');
		parts.push('<div class="wk-explorer-tools">');
		parts.push(`<button type="button" class="wk-chip-btn" data-eaction="subtree">${icon('subtree')}<span>${esc(tr('explorerSubtree'))}</span></button>`);
		parts.push(`<button type="button" class="wk-chip-btn" data-eaction="compare">${icon('compare')}<span>${esc(tr('explorerCompare'))}</span></button>`);
		parts.push(`<button type="button" class="wk-chip-btn" data-eaction="convert">${icon('convert')}<span>${esc(conversionLabel(explorerDir(), true, LANG))}</span></button>`);
		parts.push(`<button type="button" class="wk-chip-btn" data-eaction="switch-ws">${icon('workspace')}<span>${esc(tr('explorerSwitch'))}</span></button>`);
		parts.push('</div>');
		if (workspaceNote) {
			parts.push(`<div class="wk-note ${ws.direct ? 'wk-note-direct' : 'wk-note-copy'}">${icon('info')}<span>${esc(workspaceNote)}</span></div>`);
		}
		parts.push('<div class="wk-explorer-list" id="wk-explorer-list" role="list">');
		if (explorer.loading) {
			parts.push(`<div class="wk-state"><span class="wk-spinner wk-spinner-dark" aria-hidden="true"></span><span>${esc(tr('explorerLoading'))}</span></div>`);
		} else if (explorer.error) {
			parts.push('<div class="wk-state wk-state-error">' + icon('warning') + '<div class="wk-state-title">' + esc(tr('explorerReadFailed')) + '</div><div class="wk-state-detail">' + esc(explorer.error) + '</div><div class="wk-state-actions"><button type="button" class="wk-btn wk-btn-primary" data-eaction="retry">' + esc(tr('explorerRetry')) + '</button><button type="button" class="wk-btn" data-eaction="switch-ws">' + esc(tr('explorerSwitch')) + '</button></div></div>');
		} else if (explorer.entries.length === 0) {
			parts.push(`<div class="wk-state">${icon('folder')}<div class="wk-state-title">${esc(tr('explorerEmpty'))}</div></div>`);
		} else {
			for (const entry of explorer.entries) {
				const kind = entry.isDirectory ? 'dir' : 'file';
				const meta = entry.isDirectory ? '' : formatBytes(entry.size);
				parts.push('<div class="wk-row" role="listitem" data-path="' + esc(entry.path) + '" data-kind="' + kind + '">');
				parts.push('<button type="button" class="wk-row-main">');
				parts.push('<span class="wk-row-icon ' + kind + '">' + icon(entry.isDirectory ? 'folder' : 'file') + '</span>');
				parts.push('<span class="wk-row-name"></span>');
				parts.push(`<span class="wk-row-meta">${esc(meta)}</span>`);
				parts.push('</button>');
				parts.push(`<button type="button" class="wk-row-more" aria-label="${esc(tr('openRowMore'))}" title="${esc(tr('openRowMore'))}">${icon('more')}</button>`);
				parts.push('</div>');
			}
		}
		parts.push('</div></div>');
		panel.innerHTML = parts.join('');
		// Fill names via textContent to avoid any HTML parsing of user file names.
		const rows = panel.querySelectorAll('.wk-row');
		rows.forEach((row, index) => {
			const entry = explorer.entries[index];
			const nameEl = row.querySelector('.wk-row-name');
			if (nameEl && entry) nameEl.textContent = (entry.name || basename(entry.path)).replace(/^\d{13}-/, '');
		});
	}

	function explorerEntryByPath(path) {
		return explorer.entries.find(entry => normalizePath(entry.path) === normalizePath(path)) || null;
	}

	function onExplorerClick(event) {
		const target = event.target && event.target.closest ? event.target.closest('[data-eaction], .wk-row-main, .wk-row-more') : null;
		if (!target) return;
		if (target.dataset && target.dataset.eaction) {
			const action = target.dataset.eaction;
			if (action === 'up') {
				const parent = explorerParent();
				if (parent) navigateExplorer(parent);
			} else if (action === 'refresh') {
				void loadExplorer(explorerDir());
			} else if (action === 'subtree') {
				openSubtreeTab(explorerDir());
			} else if (action === 'compare') {
				openCompareFor(explorerDir());
			} else if (action === 'convert') {
				openFileTab(explorerDir(), 'convert');
			} else if (action === 'switch-ws') {
				openWorkspaceSheet();
			} else if (action === 'retry') {
				void loadExplorer(explorerDir());
			}
			return;
		}
		const row = target.closest('.wk-row');
		if (!row) return;
		const entry = explorerEntryByPath(row.dataset.path);
		if (!entry) return;
		if (target.classList.contains('wk-row-more')) {
			openRowMenu(entry);
			return;
		}
		if (target.classList.contains('wk-row-main')) {
			if (entry.isDirectory) navigateExplorer(entry.path);
			else openFileTab(entry.path);
		}
	}

	/* -------------------------------------------------------------- 设置 */

	let hostInfo = null;
	let allFilesGranted = null;

	function loadHostInfo() {
		if (!hasNative()) { hostInfo = null; allFilesGranted = null; return; }
		try {
			const raw = nativeCall('getHostInfo', []);
			if (typeof raw === 'string' && raw) {
				const parsed = JSON.parse(raw);
				if (parsed && typeof parsed === 'object') hostInfo = parsed;
			}
			allFilesGranted = nativeCall('isAllFilesGranted', []) === true;
		} catch (error) {
			logClient('getHostInfo failed: ' + error);
		}
	}

	function renderSettings() {
		const panel = dom.panelSettings;
		if (!panel) return;
		const ws = activeWorkspace();
		const langs = [
			{ code: 'zh-CN', label: tr('languageZh') },
			{ code: 'en', label: tr('languageEn') },
			{ code: 'es', label: tr('languageEs') },
		];
		const langButtons = langs.map(item => `<button type="button" class="wk-segment${LANG === item.code ? ' is-active' : ''}" data-lang="${esc(item.code)}" aria-pressed="${LANG === item.code ? 'true' : 'false'}">${esc(item.label)}</button>`).join('');
		const hostLine = hostInfo
			? esc([hostInfo.model, 'Android API ' + hostInfo.sdk, hostInfo.versionName].filter(Boolean).join(' · '))
			: esc(tr('hostInfoUnavailable'));
		const wsBadge = ws.direct ? tr('directBadge') : (ws.archive ? tr('archiveBadge') : (ws.builtin ? '' : tr('copyBadge')));
		const wsNote = ws.direct ? tr('directWorkspaceNote') : (ws.archive ? tr('archiveWorkspaceNote') : tr('workspaceNote'));
		const allFilesLine = allFilesGranted === true ? tr('allFilesOn') : (allFilesGranted === false ? tr('allFilesOff') : tr('hostInfoUnavailable'));
		panel.innerHTML = `
			<div class="wk-settings">
				<div class="wk-page-heading"><h1>${esc(tr('settingsTitle'))}</h1><p>${esc(tr('aboutSecurity'))}</p></div>

				<section class="wk-card">
					<h2 class="wk-card-title">${icon('info')}<span>${esc(tr('languageTitle'))}</span></h2>
					<p class="wk-card-desc">${esc(tr('languageDesc'))}</p>
					<div class="wk-segments" role="group" aria-label="${esc(tr('languageTitle'))}">${langButtons}</div>
				</section>

				<section class="wk-card">
					<h2 class="wk-card-title">${icon('workspace')}<span>${esc(tr('currentWorkspaceTitle'))}</span></h2>
					<div class="wk-ws-current">
						<div class="wk-ws-current-name">${esc(workspaceName(ws))} ${wsBadge ? `<span class="wk-badge">${esc(wsBadge)}</span>` : ''}</div>
						<div class="wk-ws-current-path">${esc(ws.path)}</div>
					</div>
					<p class="wk-card-desc">${esc(wsNote)}</p>
					<div class="wk-ws-access"><span>${esc(tr('allFilesLabel'))}</span><b>${esc(allFilesLine)}</b></div>
					<div class="wk-actions-row">
						<button type="button" class="wk-btn wk-btn-primary" data-saction="switch-ws">${icon('workspace')}<span>${esc(tr('changeWorkspace'))}</span></button>
						<button type="button" class="wk-btn${hasNative() ? '' : ' is-disabled'}" data-saction="open-direct">${icon('folder')}<span>${esc(tr('openFolderDirect'))}</span></button>
						<button type="button" class="wk-btn${hasNative() ? '' : ' is-disabled'}" data-saction="open-copy">${icon('folder')}<span>${esc(tr('openFolder'))}</span></button>
						<button type="button" class="wk-btn${hasNative() ? '' : ' is-disabled'}" data-saction="open-archive">${icon('archive')}<span>${esc(tr('openArchive'))}</span></button>
					</div>
				</section>

				<section class="wk-card">
					<h2 class="wk-card-title">${icon('check')}<span>${esc(tr('capabilitiesTitle'))}</span></h2>
					<p class="wk-card-desc">${esc(tr('capabilitiesDesc'))}</p>
					<div class="wk-cap-block is-available"><h3>${esc(tr('availableTitle'))}</h3><ul>
						<li>${esc(tr('cap1'))}</li><li>${esc(tr('cap2'))}</li><li>${esc(tr('cap3'))}</li><li>${esc(tr('cap4'))}</li>
					</ul></div>
					<div class="wk-cap-block is-limited"><h3>${esc(tr('limitedTitle'))}</h3><ul>
						<li>${esc(tr('lim1'))}</li><li>${esc(tr('lim2'))}</li><li>${esc(tr('lim3'))}</li><li>${esc(tr('lim4'))}</li><li>${esc(tr('lim5'))}</li><li>${esc(tr('lim6'))}</li>
					</ul></div>
				</section>

				<section class="wk-card">
					<h2 class="wk-card-title">${icon('file')}<span>${esc(tr('aboutTitle'))}</span></h2>
					<dl class="wk-about-grid">
						<dt>${esc(tr('aboutWispkit'))}</dt><dd>${esc(CFG.wispkitVersion || '0.2.20')}</dd>
						<dt>${esc(tr('aboutVersion'))}</dt><dd>${esc(CFG.version || '0.3.0')}</dd>
						<dt>${esc(tr('aboutNode'))}</dt><dd>${esc(CFG.nodeVersion || '26.15.0')}</dd>
						<dt>${esc(tr('aboutHost'))}</dt><dd>${hostLine}</dd>
					</dl>
					<div class="wk-actions-row">
						<button type="button" class="wk-btn" data-saction="console">${icon('console')}<span>${esc(tr('openConsole'))}</span></button>
						<button type="button" class="wk-btn" data-saction="terminal">${icon('console')}<span>${esc(tr('terminalTitle'))}</span></button>
					</div>
				</section>
			</div>`;
	}

	function changeLanguage(code) {
		if (!code || code === LANG) return;
		logClient('language -> ' + code);
		if (hasNative()) {
			const ok = nativeCall('setUiLang', [code]);
			if (!ok) showToast(tr('languageFailed'), 'error');
			return;
		}
		const url = new URL(location.href);
		url.searchParams.set('lang', code);
		location.href = url.pathname + url.search;
	}

	function onSettingsClick(event) {
		const target = event.target && event.target.closest ? event.target.closest('[data-lang], [data-saction]') : null;
		if (!target) return;
		if (target.dataset.lang) {
			changeLanguage(target.dataset.lang);
			return;
		}
		const action = target.dataset.saction;
		if (action === 'switch-ws') openWorkspaceSheet();
		else if (action === 'open-direct') openDirectWorkspaceFlow();
		else if (action === 'open-copy') pickWorkspaceFolder();
		else if (action === 'open-archive') openArchiveWorkspaceFlow();
		else if (action === 'console') openConsoleTab();
		else if (action === 'terminal') openTerminalTab();
	}

	/* -------------------------------------------------------------- 控制台 */

	let consoleTimer = null;
	let consoleText = '';

	function hostLogsText() {
		if (!hasNative()) return '';
		try {
			const raw = nativeCall('getLogs', []);
			return typeof raw === 'string' ? raw : '';
		} catch (_error) {
			return '';
		}
	}

	function composeConsoleText() {
		const parts = [];
		if (!hasNative()) parts.push(tr('consoleBrowserOnly'));
		const host = hostLogsText();
		if (host) parts.push(tr('consoleHostSection') + '\n' + host);
		if (clientLogs.length) parts.push(tr('consoleShellSection') + '\n' + clientLogs.join('\n'));
		if (!parts.length) parts.push(tr('consoleEmpty'));
		return parts.join('\n\n');
	}

	function renderConsole(preserveScroll) {
		const panel = dom.panelConsole;
		if (!panel) return;
		const previous = panel.querySelector('#wk-console-pre');
		const scrollTop = preserveScroll && previous ? previous.scrollTop : 0;
		const text = composeConsoleText();
		consoleText = text;
		panel.innerHTML = `
			<div class="wk-console">
				<div class="wk-console-head">
					<div class="wk-console-title">${icon('console')}<div><h1>${esc(tr('consoleTitle'))}</h1><p>${esc(tr('consoleDesc'))}</p></div></div>
					<div class="wk-console-actions">
						<button type="button" class="wk-btn" data-caction="refresh">${icon('refresh')}<span>${esc(tr('consoleRefresh'))}</span></button>
						<button type="button" class="wk-btn" data-caction="copy">${icon('copy')}<span>${esc(tr('consoleCopy'))}</span></button>
						<button type="button" class="wk-btn" data-caction="clear">${icon('trash')}<span>${esc(tr('consoleClear'))}</span></button>
					</div>
				</div>
				<pre class="wk-console-pre" id="wk-console-pre" tabindex="0"></pre>
			</div>`;
		const pre = panel.querySelector('#wk-console-pre');
		if (pre) {
			pre.textContent = text;
			if (preserveScroll) pre.scrollTop = scrollTop;
		}
	}

	function refreshConsoleSilently() {
		if (!activeTab() || activeTab().kind !== 'log') return;
		const next = composeConsoleText();
		if (next === consoleText) return;
		const pre = dom.panelConsole ? dom.panelConsole.querySelector('#wk-console-pre') : null;
		const atBottom = pre ? (pre.scrollHeight - pre.scrollTop - pre.clientHeight < 32) : true;
		const oldTop = pre ? pre.scrollTop : 0;
		renderConsole(true);
		const nextPre = dom.panelConsole ? dom.panelConsole.querySelector('#wk-console-pre') : null;
		if (nextPre && atBottom) nextPre.scrollTop = nextPre.scrollHeight;
		else if (nextPre) nextPre.scrollTop = oldTop;
	}

	function onConsoleClick(event) {
		const target = event.target && event.target.closest ? event.target.closest('[data-caction]') : null;
		if (!target) return;
		const action = target.dataset.caction;
		if (action === 'refresh') {
			renderConsole(true);
		} else if (action === 'copy') {
			copyText(consoleText, tr('consoleCopied'));
		} else if (action === 'clear') {
			if (hasNative()) nativeCall('clearLogs', []);
			clientLogs.length = 0;
			renderConsole(false);
			showToast(tr('consoleCleared'));
		}
	}

	/* ----------------------------------------------------------- 主渲染 */

	/* -------------------------------------------------------------- 终端 */

	const terminal = { cwd: null, entries: [], history: [], historyIndex: -1, running: null, draft: '' };
	const TERMINAL_MAX_ENTRIES = 500;

	function collapsePath(value) {
		const raw = normalizePath(value);
		const absolute = raw.startsWith('/');
		const parts = [];
		for (const segment of raw.split('/')) {
			if (!segment || segment === '.') continue;
			if (segment === '..') {
				if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
				else if (!absolute) parts.push('..');
			} else {
				parts.push(segment);
			}
		}
		const joined = parts.join('/');
		if (absolute) return '/' + joined;
		return joined || '.';
	}

	function terminalPush(kind, text) {
		const value = String(text === undefined || text === null ? '' : text);
		if (!value) return;
		terminal.entries.push({ cls: kind, text: value });
		while (terminal.entries.length > TERMINAL_MAX_ENTRIES) terminal.entries.shift();
	}

	function ensureTerminalState() {
		if (!terminal.cwd || !isAllowedPath(terminal.cwd)) terminal.cwd = activeWorkspace().path;
		terminal.entries = terminal.entries || [];
	}

	function terminalPrompt() {
		const cwd = normalizePath(terminal.cwd || activeWorkspace().path);
		const ws = normalizePath(activeWorkspace().path);
		if (cwd === ws) return '~';
		if (isInside(ws, cwd)) return '~/' + relativeTo(ws, cwd);
		return cwd;
	}

	function resolveTerminalTarget(raw) {
		let value = String(raw || '').trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		const ws = normalizePath(activeWorkspace().path);
		if (!value || value === '~') return ws;
		if (value.startsWith('~/')) return collapsePath(ws + '/' + value.slice(2));
		if (value.startsWith('/')) return collapsePath(value);
		return collapsePath((terminal.cwd || ws) + '/' + value);
	}

	async function changeTerminalDir(raw) {
		const target = resolveTerminalTarget(raw);
		if (!target || !isAllowedPath(target)) {
			terminalPush('error', tr('terminalCwdOutside'));
			renderTerminal();
			return;
		}
		try {
			const response = await fetch('/api/tree?path=' + encodeURIComponent(target), { credentials: 'same-origin' });
			if (!response.ok) throw new Error('HTTP ' + response.status);
			terminal.cwd = target;
			terminalPush('meta', 'cwd → ' + target);
		} catch (error) {
			terminalPush('error', tr('terminalCwdOutside') + ' (' + (error && error.message ? error.message : error) + ')');
		}
		renderTerminal();
	}

	function runTerminalCommand(raw) {
		const command = String(raw === undefined || raw === null ? '' : raw).trim();
		if (!command || terminal.running) return;
		terminal.draft = '';
		if (command === 'clear') {
			terminal.entries = [];
			renderTerminal();
			return;
		}
		if (terminal.history[terminal.history.length - 1] !== command) terminal.history.push(command);
		if (terminal.history.length > 100) terminal.history.shift();
		terminal.historyIndex = -1;
		terminalPush('command', terminalPrompt() + ' $ ' + command);
		if (command === 'help') {
			terminalPush('help', tr('terminalHelp'));
			renderTerminal();
			return;
		}
		if (command === 'pwd') {
			terminalPush('stdout', terminal.cwd || activeWorkspace().path);
			renderTerminal();
			return;
		}
		if (command === 'cd' || command.indexOf('cd ') === 0) {
			void changeTerminalDir(command.slice(2).trim());
			return;
		}
		if (command === 'exit') {
			terminalPush('meta', 'use the drawer or device Back to leave the terminal');
			renderTerminal();
			return;
		}
		const bridge = nativeBridge();
		if (!bridge || typeof bridge.terminalExec !== 'function') {
			terminalPush('error', tr('terminalNoNative'));
			renderTerminal();
			return;
		}
		const requestId = uid('term-');
		terminal.running = { id: requestId, command };
		const accepted = nativeCall('terminalExec', [terminal.cwd, command, requestId]);
		if (accepted !== true) {
			terminal.running = null;
			terminalPush('error', tr('terminalError', { detail: 'bridge rejected' }));
		}
		renderTerminal();
	}

	window.__wispkitAndroidTerminalResult = function (requestId, payloadJson) {
		let payload = null;
		try { payload = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson; } catch (error) { payload = null; }
		if (!terminal.running || terminal.running.id !== requestId) {
			terminal.running = null;
			terminalPush('meta', '[late result for ' + String(requestId || '') + ']');
			if (payload && payload.stdout) terminalPush('stdout', String(payload.stdout).replace(/\n+$/, ''));
			if (payload && payload.stderr) terminalPush('stderr', String(payload.stderr).replace(/\n+$/, ''));
			renderTerminal();
			return true;
		}
		terminal.running = null;
		if (!payload || payload.ok !== true) {
			terminalPush('error', tr('terminalError', { detail: payload && payload.error ? String(payload.error) : 'unknown error' }));
		} else {
			const stdout = String(payload.stdout || '').replace(/\n+$/, '');
			const stderr = String(payload.stderr || '').replace(/\n+$/, '');
			if (stdout) terminalPush('stdout', stdout);
			if (stderr) terminalPush('stderr', stderr);
			if (payload.timedOut) terminalPush('error', tr('terminalTimedOut'));
			else if (typeof payload.exitCode === 'number' && payload.exitCode !== 0) terminalPush('meta', 'exit ' + payload.exitCode);
		}
		renderTerminal();
		try {
			const input = dom.panelTerminal && dom.panelTerminal.querySelector('#wk-terminal-input');
			if (input && input.isConnected && document.activeElement !== input) input.focus({ preventScroll: true });
		} catch (_error) { /* ignore */ }
		return true;
	};

	function renderTerminal(preserveFocus) {
		const panel = dom.panelTerminal;
		if (!panel) return;
		ensureTerminalState();
		const oldOutput = panel.querySelector('#wk-terminal-output');
		const oldTop = oldOutput ? oldOutput.scrollTop : 0;
		const oldAtBottom = oldOutput ? (oldOutput.scrollHeight - oldOutput.scrollTop - oldOutput.clientHeight < 40) : true;
		const active = document.activeElement;
		const hadFocus = Boolean(active && active.id === 'wk-terminal-input');
		const cwd = terminal.cwd || activeWorkspace().path;
		const lines = terminal.entries.map(entry => {
			const cls = entry.cls === 'command' ? 'command'
				: entry.cls === 'stdout' ? 'stdout'
					: entry.cls === 'stderr' ? 'stderr'
						: entry.cls === 'error' ? 'error'
							: entry.cls === 'help' ? 'help' : 'meta';
			return `<div class="wk-term-line wk-term-line-${cls}">${esc(entry.text)}</div>`;
		}).join('');
		const running = terminal.running;
		const quick = ['ls', 'pwd', 'ls -la', 'help'];
		panel.innerHTML = `
			<div class="wk-terminal">
				<div class="wk-terminal-head">
					<div class="wk-terminal-title-row">
						<span class="wk-terminal-title-icon">${icon('console')}</span>
						<h1>${esc(tr('terminalTitle'))}</h1>
						<span class="wk-terminal-cwd" title="${esc(cwd)}">${esc(cwd)}</span>
					</div>
					<div class="wk-terminal-tools">
						<button type="button" class="wk-terminal-btn" data-taction="clear">${icon('trash')}<span>${esc(tr('terminalClear'))}</span></button>
						<button type="button" class="wk-terminal-btn" data-taction="root">${icon('workspace')}<span>${esc(tr('terminalRoot'))}</span></button>
						<button type="button" class="wk-terminal-btn" data-taction="logs">${icon('file')}<span>${esc(tr('terminalLogs'))}</span></button>
						${running ? `<span class="wk-terminal-running"><span class="wk-term-spinner" aria-hidden="true"></span>${esc(tr('terminalBusy'))}</span>` : ''}
					</div>
				</div>
				<div class="wk-terminal-output" id="wk-terminal-output" tabindex="0" aria-live="polite">
					${lines || `<div class="wk-terminal-empty">${esc(tr('terminalWelcome'))}</div>`}
				</div>
				<div class="wk-terminal-quick">
					${quick.map(cmd => `<button type="button" class="wk-term-quick-chip" data-tcommand="${esc(cmd)}">${esc(cmd)}</button>`).join('')}
				</div>
				<div class="wk-terminal-input-row">
					<span class="wk-term-prompt" title="${esc(cwd)}">${esc(terminalPrompt())} $</span>
					<input class="wk-terminal-input" id="wk-terminal-input" type="text" inputmode="text" enterkeyhint="send" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="${esc(tr('terminalInputAria'))}" ${running ? 'disabled' : ''} value="${esc(terminal.draft)}">
					<button type="button" class="wk-terminal-send" id="wk-terminal-send" aria-label="${esc(tr('terminalRun'))}" title="${esc(tr('terminalRun'))}" ${running ? 'disabled' : ''}>${icon('chevron')}</button>
				</div>
			</div>`;
		const nextOutput = panel.querySelector('#wk-terminal-output');
		if (nextOutput) nextOutput.scrollTop = oldAtBottom ? nextOutput.scrollHeight : oldTop;
		const input = panel.querySelector('#wk-terminal-input');
		if (input) {
			input.addEventListener('input', () => { terminal.draft = input.value; });
			input.addEventListener('keydown', event => {
				if (event.key === 'Enter') {
					event.preventDefault();
					runTerminalCommand(input.value);
				} else if (event.key === 'ArrowUp') {
					if (!terminal.history.length) return;
					event.preventDefault();
					if (terminal.historyIndex === -1) terminal.historyIndex = terminal.history.length - 1;
					else terminal.historyIndex = Math.max(0, terminal.historyIndex - 1);
					input.value = terminal.history[terminal.historyIndex] || '';
					terminal.draft = input.value;
				} else if (event.key === 'ArrowDown') {
					if (terminal.historyIndex === -1) return;
					event.preventDefault();
					terminal.historyIndex += 1;
					if (terminal.historyIndex >= terminal.history.length) {
						terminal.historyIndex = -1;
						input.value = '';
						terminal.draft = '';
					} else {
						input.value = terminal.history[terminal.historyIndex] || '';
						terminal.draft = input.value;
					}
				} else if ((event.ctrlKey || event.metaKey) && (event.key === 'l' || event.key === 'L')) {
					event.preventDefault();
					terminal.entries = [];
					renderTerminal();
				}
			});
		}
		panel.querySelectorAll('[data-taction]').forEach(button => {
			button.addEventListener('click', () => {
				const action = button.dataset.taction;
				if (action === 'clear') { terminal.entries = []; terminal.draft = ''; renderTerminal(); }
				else if (action === 'root') { terminal.cwd = activeWorkspace().path; terminalPush('meta', 'cwd → ' + terminal.cwd); renderTerminal(); }
				else if (action === 'logs') { openConsoleTab(); }
			});
		});
		panel.querySelectorAll('[data-tcommand]').forEach(button => {
			button.addEventListener('click', () => runTerminalCommand(button.dataset.tcommand));
		});
		const send = panel.querySelector('#wk-terminal-send');
		if (send) send.addEventListener('click', () => { const box = panel.querySelector('#wk-terminal-input'); runTerminalCommand(box ? box.value : ''); });
		if (input && (hadFocus || preserveFocus === 'focus')) {
			try { input.focus({ preventScroll: true }); } catch (_error) { /* ignore */ }
		}
	}

	/* ------------------------------------------------- Wispkit 资源管理器 */

	let resourceManager = null;
	let resourceManagerRoot = '';

	function ensureResourceManager() {
		if (!window.WispkitResourceManager || !dom.panelExplorer) return;
		const ws = activeWorkspace();
		if (!resourceManager) {
			resourceManager = window.WispkitResourceManager.mount(dom.panelExplorer, {
				lang: LANG,
				root: ws.path,
				allowedRoots: ALLOWED_ROOTS,
				platform: CFG.platform || 'linux',
				android: true,
				capabilities: { systemExplorer: false, systemTerminal: false, builtinTerminal: hasNative() },
				callbacks: {
					openFolder: path => openSubtreeTab(path),
					openConvert: path => openFileTab(path, 'convert'),
					openCompare: path => openCompareFor(path),
					openFile: path => openFileTab(path),
					copyPath: path => copyPathForManager(path),
					openSystemExplorer: () => {},
					openSystemTerminal: () => {},
					openBuiltinTerminal: path => openTerminalAt(path),
					onToast: (message, kind) => showToast(message, kind),
				},
			});
			resourceManagerRoot = ws.path;
		} else if (resourceManagerRoot !== ws.path) {
			resourceManagerRoot = ws.path;
			if (typeof resourceManager.setRoot === 'function') resourceManager.setRoot(ws.path);
		}
		if (resourceManager && typeof resourceManager.activate === 'function') resourceManager.activate();
	}

	function copyPathForManager(path) {
		const text = normalizePath(path);
		if (hasNative()) {
			const ok = nativeCall('copyText', [text]);
			if (ok !== false) {
				showToast(tr('pathCopied'));
				return true;
			}
			showToast(tr('copyFailed'), 'error');
			return false;
		}
		if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
			return navigator.clipboard.writeText(text).then(() => {
				showToast(tr('pathCopied'));
				return true;
			}).catch(() => {
				showToast(tr('copyFailed'), 'error');
				return false;
			});
		}
		showToast(tr('copyFailed'), 'error');
		return false;
	}

	function openTerminalAt(path) {
		const clean = normalizePath(path);
		if (clean && isAllowedPath(clean)) terminal.cwd = clean;
		openTerminalTab();
	}

	function selectExplorerTabIfNeeded() {
		// If the user is already looking at Settings, keep it; other tabs move
		// to Explorer when a workspace arrives so the imported folder is visible.
		const active = activeTab();
		if (active && (active.kind === 'files' || active.kind === 'explorer' || active.kind === 'settings')) return;
		state.activeTabId = 'files';
	}

	function applyActiveTab() {
		const active = activeTab();
		const kind = active ? active.kind : 'compare';
		const builtin = { explorer: dom.panelExplorer, files: dom.panelFiles, terminal: dom.panelTerminal, settings: dom.panelSettings, log: dom.panelConsole };
		for (const key of Object.keys(builtin)) {
			const panel = builtin[key];
			if (panel) panel.classList.toggle('is-active', kind === key);
		}
		for (const [id, frame] of frames.entries()) {
			frame.classList.toggle('is-active', active && id === active.id);
		}
		if (active && (active.kind === 'file' || active.kind === 'subtree' || active.kind === 'compare')) {
			const frame = ensureFrame(active);
			frame.classList.add('is-active');
		}
		if (kind === 'explorer') {
			ensureResourceManager();
		} else if (kind === 'files') {
			ensureExplorer();
		} else if (kind === 'terminal') {
			ensureTerminalState();
			renderTerminal(true);
		} else if (kind === 'settings') {
			loadHostInfo();
			renderSettings();
		} else if (kind === 'log') {
			renderConsole(true);
		}
		if (consoleTimer) {
			window.clearInterval(consoleTimer);
			consoleTimer = null;
		}
		if (kind === 'log') {
			consoleTimer = window.setInterval(refreshConsoleSilently, 2000);
			if (hasNative()) loadHostInfo();
		}
		if (active) document.title = 'Wispkit · ' + titleFor(active);
	}

	function ensureExplorer() {
		const dir = explorerDir();
		if (explorer.dir !== dir) {
			explorer.dir = dir;
			explorer.loading = true;
			explorer.error = null;
			explorer.entries = [];
			void loadExplorer(dir);
		}
		renderExplorer();
	}

	function renderAll() {
		if (dom.workspaceName) dom.workspaceName.textContent = workspaceName(activeWorkspace());
		renderTabs();
		applyActiveTab();
		saveState();
	}

	/* -------------------------------------------------- 宿主回调 / 工作区 */

	function importedWorkspaceName(payload) {
		const raw = payload && typeof payload.name === 'string' ? payload.name.trim() : '';
		return raw || basename(payload && payload.path) || tr('defaultWorkspace');
	}

	function handleWorkspaceImported(jsonString) {
		let payload = null;
		try { payload = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString; } catch (error) { payload = null; }
		setBusy(false, '');
		if (!payload || typeof payload !== 'object') {
			showToast(tr('importCodeUnknown'), 'error');
			return;
		}
		if (payload.ok !== true) {
			const code = String(payload.code || '');
			let reason = '';
			if (code === 'permission') reason = tr('importCodePermission');
			else if (code === 'read_failed') reason = tr('importCodeReadFailed');
			else if (code === 'too_large') reason = tr('importCodeTooLarge');
			else if (code === 'too_many') reason = tr('importCodeTooMany');
			else if (code === 'copy_failed') reason = tr('importCodeCopyFailed');
			else if (code === 'direct_unavailable') reason = tr('directUnavailableCode');
			else if (code === 'all_files_denied') reason = tr('allFilesDenied');
			else if (code === 'archive_invalid' || code === 'archive_unsupported') reason = tr('archiveInvalid');
			else reason = payload.message ? String(payload.message) : tr('importCodeUnknown');
			const errorTitle = code === 'direct_unavailable' || code === 'all_files_denied' ? tr('directFlowTitle') : tr('importErrorTitle');
			showErrorDialog(errorTitle, reason, tr('importErrorHint'));
			logClient('workspace import failed: ' + code + ' ' + (payload.message || ''));
			return;
		}
		const path = normalizePath(payload.path);
		if (!path || path === ROOT || !isAllowedPath(path)) {
			showErrorDialog(tr('importErrorTitle'), tr('importCodeUnknown'), tr('importErrorHint'));
			return;
		}
		const name = importedWorkspaceName(payload);
		const direct = payload.direct === true;
		const archive = payload.archive === true;
		let ws = state.workspaces.find(item => item.path === path);
		if (!ws) {
			ws = { id: uid('ws-'), path, name };
			state.workspaces.push(ws);
		}
		if (direct) ws.direct = true;
		if (archive) ws.archive = true;
		if (payload.name) ws.name = String(payload.name);
		state.activeWorkspaceId = ws.id;
		state.explorerDirs[ws.id] = path;
		workspaceSwitchCleanup(ws);
		selectExplorerTabIfNeeded();
		saveState();
		renderAll();
		const count = Number(payload.fileCount) || 0;
		const skipped = Number(payload.skipped) || 0;
		let message;
		if (direct) message = tr('directWorkspaceSwitched', { name: workspaceName(ws) });
		else if (archive) message = tr('archiveWorkspaceSwitched', { name: workspaceName(ws) });
		else {
			message = count > 0 ? tr('imported', { count }) : tr('importedEmpty');
			if (skipped > 0) message += ' · ' + tr('importSkipped', { count: skipped });
		}
		showToast(message);
		logClient('workspace ' + (direct ? 'direct' : archive ? 'archive' : 'copy') + ': ' + name + ' (' + count + ' files, ' + skipped + ' skipped)');
	}

	function showErrorDialog(title, message, hint) {
		const wrap = document.createElement('div');
		wrap.className = 'wk-dialog';
		const iconHost = document.createElement('div');
		iconHost.className = 'wk-dialog-icon';
		iconHost.innerHTML = icon('warning');
		const reason = document.createElement('p');
		reason.className = 'wk-dialog-message';
		reason.textContent = message || tr('importCodeUnknown');
		wrap.appendChild(iconHost);
		wrap.appendChild(reason);
		if (hint) {
			const hintEl = document.createElement('p');
			hintEl.className = 'wk-dialog-hint';
			hintEl.textContent = hint;
			wrap.appendChild(hintEl);
		}
		const actions = document.createElement('div');
		actions.className = 'wk-dialog-actions';
		const ok = document.createElement('button');
		ok.type = 'button';
		ok.className = 'wk-btn wk-btn-primary';
		ok.textContent = tr('ok');
		ok.addEventListener('click', closeSheet);
		actions.appendChild(ok);
		if (hasNative()) {
			const retry = document.createElement('button');
			retry.type = 'button';
			retry.className = 'wk-btn';
			retry.textContent = tr('openFolderShort');
			retry.addEventListener('click', () => { closeSheet(); pickWorkspaceFolder(); });
			actions.appendChild(retry);
		}
		wrap.appendChild(actions);
		openSheetNode(title, wrap);
	}

	/* ------------------------------------------------------- 启动 / 事件 */

	function wireEvents() {
		if (dom.workspaceChip) dom.workspaceChip.addEventListener('click', openWorkspaceSheet);
		if (dom.drawerBtn) dom.drawerBtn.addEventListener('click', () => { if (drawerOpen) closeDrawer(); else openDrawer(); });
		if (dom.drawerClose) dom.drawerClose.addEventListener('click', closeDrawer);
		if (dom.drawerScrim) dom.drawerScrim.addEventListener('click', closeDrawer);
		if (dom.drawerWs) dom.drawerWs.addEventListener('click', () => { closeDrawer(); openWorkspaceSheet(); });
		if (dom.drawerNewTab) dom.drawerNewTab.addEventListener('click', () => { closeDrawer(); openNewTabSheet(); });
		if ($('wk-sheet-scrim')) $('wk-sheet-scrim').addEventListener('click', closeSheet);
		if ($('wk-sheet-close')) $('wk-sheet-close').addEventListener('click', closeSheet);
		if (dom.panelFiles) dom.panelFiles.addEventListener('click', onExplorerClick);
		if (dom.panelSettings) dom.panelSettings.addEventListener('click', onSettingsClick);
		if (dom.panelConsole) dom.panelConsole.addEventListener('click', onConsoleClick);
		document.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				if (sheetOpen) { event.preventDefault(); closeSheet(); }
				else if (drawerOpen) { event.preventDefault(); closeDrawer(); }
			}
		});
		window.addEventListener('error', event => {
			logClient('window error: ' + (event && event.message ? event.message : 'unknown'));
		});
		window.addEventListener('unhandledrejection', event => {
			logClient('unhandled rejection: ' + (event && event.reason ? event.reason : 'unknown'));
		});
		// Translate static topbar aria labels from the page template.
		if (dom.drawerBtn) { dom.drawerBtn.title = tr('navAria'); dom.drawerBtn.setAttribute('aria-label', tr('navAria')); }
		if (dom.drawerClose) dom.drawerClose.title = tr('drawerClose'); dom.drawerClose.setAttribute('aria-label', tr('drawerClose'));
		if (dom.drawer) dom.drawer.setAttribute('aria-label', tr('drawerTabs') + ' / ' + tr('menu'));
		if (dom.workspaceChip) { dom.workspaceChip.title = tr('workspaceAria'); dom.workspaceChip.setAttribute('aria-label', tr('workspaceAria') + ': ' + workspaceName(activeWorkspace())); }
	}

	window.__wispkitAndroidOpenPath = function (path) {
		const clean = normalizePath(path);
		if (!clean) return false;
		openFileTab(clean);
		return true;
	};

	window.__wispkitAndroidWorkspaceImported = function (jsonString) {
		handleWorkspaceImported(jsonString);
		return true;
	};

	window.__wispkitAndroidWorkspaceCancelled = function () {
		setBusy(false, '');
		logClient('folder picker cancelled');
		return true;
	};

	window.__wispkitAndroidShellTest = {
		getState: () => JSON.parse(JSON.stringify({ activeTabId: state.activeTabId, tabs: state.tabs, workspaces: state.workspaces, activeWorkspaceId: state.activeWorkspaceId, explorerDir: explorerDir() })),
		getExplorer: () => ({ dir: explorer.dir, loading: explorer.loading, error: explorer.error, entries: explorer.entries.map(e => ({ name: e.name, path: e.path, isDirectory: e.isDirectory })) }),
		getResourceManager: () => (resourceManager && typeof resourceManager.getState === 'function' ? resourceManager.getState() : null),
		openFileTab,
		openSubtreeTab,
		selectTab,
		openConsoleTab,
		openTerminalTab,
		runTerminalCommand,
		getTerminal: () => JSON.parse(JSON.stringify({ cwd: terminal.cwd, running: terminal.running, entries: terminal.entries, history: terminal.history })),
		openDrawer,
		closeDrawer,
		isDrawerOpen: () => drawerOpen,
		closeSheet,
		openTabListSheet,
		refreshExplorer: () => loadExplorer(explorerDir()),
	};

	function init() {
		document.documentElement.lang = LANG;
		loadHostInfo();
		wireEvents();
		renderAll();
		saveState();
		// Tell the host the shell is ready: it flushes any pending ACTION_VIEW
		// file (cold start / import completed while the shell was loading).
		if (hasNative() && typeof nativeBridge().shellReady === 'function') {
			try { nativeCall('shellReady', []); } catch (error) { logClient('shellReady failed: ' + error); }
		}
		logClient('shell ready; lang=' + LANG);
	}

	init();
})();
