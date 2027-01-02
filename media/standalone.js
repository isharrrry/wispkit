import { addConversionItem, canDiscard, conversionLabel, trackDocumentChange, viewerName } from './shared/integration-menu.js';

/*
 * Wispkit 独立本地 Web 工作台（桌面端 `/`）。
 *
 * 借鉴 Android 多标签壳（media/android-shell.js）的顶栏 + 侧栏/抽屉标签 + 内置面板，
 * 面向桌面浏览器：宽屏时侧栏常驻、可切换明暗主题、提供文件标签、能力视图与设置。
 * 文件/子树/对比/能力视图由同源 iframe 承载原 Wispkit 视图；Wispkit 资源管理器
 * 使用共享的 media/shared/resource-manager.js（自定义资源树 + 存储器）。
 */
(function () {
	'use strict';

	const THEME_KEY = 'wispkit.desktop.theme';
	const CFG = readConfig();
	const ROOT = normalizePath(CFG.root);
	const ALLOWED_ROOTS = Array.from(new Set(
		(Array.isArray(CFG.allowedRoots) && CFG.allowedRoots.length ? CFG.allowedRoots : [ROOT]).map(normalizePath).filter(Boolean),
	));
	const RAW_LANG = String(CFG.lang || 'zh-CN');
	const LANG = RAW_LANG.toLowerCase().indexOf('zh') === 0 ? 'zh-CN'
		: (RAW_LANG.toLowerCase().indexOf('es') === 0 ? 'es' : 'en');
	const LANG_KEY = LANG === 'zh-CN' ? 'zh' : (LANG === 'es' ? 'es' : 'en');
	const PLATFORM = String(CFG.platform || '');
	const IS_WIN = PLATFORM === 'win32' || /^[A-Za-z]:/.test(ROOT);
	const STORAGE_KEY = 'wispkit.desktop.shell.v1:' + compareKey(ROOT);
	const VERSION = String(CFG.wispkitVersion || CFG.version || '0.2.20');
	const NODE_VERSION = String(CFG.nodeVersion || '');

	const VIEW_KINDS = ['markdown', 'mermaid', 'image', 'video', 'html', 'xaml', 'readonly', 'binary', 'graph3d', 'subtree', 'compare', 'storage'];

	/* ---------------------------------------------------------------- i18n */

	const TEXT = {
		zh: {
			tabExplorer: 'Wispkit 资源管理器', tabFiles: '文件', tabCompare: '对比', tabSettings: '设置',
			tabSubtree: '子树', tabFile: '文件',
			navAria: '打开导航与标签', drawerClose: '关闭导航', drawerTabs: '标签', drawerNewTab: '打开文件',
			pinnedLabel: '固定', closeTab: '关闭标签',
			drawerOpenGroup: '快捷操作', drawerToolsGroup: '工具', drawerViewsGroup: '能力视图',
			openFilesAction: '浏览工作区文件', openFilesDesc: '在文件标签中浏览当前工作区并打开文件',
			openWorkspace: '打开文件夹为工作区…', useWorkspace: '设为当前工作区', parentFolder: '上一级',
			workspaceBusy: '转换任务正在运行，请在完成或取消后再切换工作区。',
			refreshActive: '刷新当前标签', refreshActiveDesc: '重新加载文件、对比或资源管理器',
			workspaceInfo: '工作区信息', workspaceInfoDesc: '查看当前根目录与允许访问的根目录',
			about: '关于 Wispkit', aboutDesc: '版本、宿主信息与安全说明',
			workspaceAria: '当前工作区', workspaceSheetTitle: '工作区', workspaceNote: '独立本地 Web 由 --root 指定工作区根目录；所有文件读写与系统打开都在允许根目录内。',
			currentBadge: '当前', allowedRootsTitle: '允许访问的根目录', allowedRootsNote: '来自 --root 与 WISPKIT_EXTRA_ROOTS；资源管理器与文件夹选择器只能在这些根目录内操作。',
			copyRootPath: '复制工作区路径', rootPathCopied: '已复制工作区路径',
			allowedRootsCount: '{count} 个根目录',
			reloadTab: '重新加载当前标签', toggleTheme: '切换主题',
			filesUp: '上一级', filesRefresh: '刷新', filesFilterPlaceholder: '筛选当前目录…',
			filesColName: '名称', filesColSize: '大小', filesColModified: '修改时间',
			filesEmpty: '此文件夹为空', filesReadFailed: '读取文件夹失败', filesRetry: '重试',
			filesSubtree: '在子树中打开', filesCompare: '对比此目录', filesNote: '工作区文件浏览：单击文件夹进入，单击文件打开；右键或 ⋯ 查看更多操作。',
			filesRootCrumb: '工作区',
			openRowTitle: '打开', openRowTree: '在子树中打开', openRowCompare: '用此目录对比',
			openRowCopy: '复制路径', openRowSystem: '在系统资源管理器中打开', openRowMore: '更多操作',
			openRowSystemTerminal: '在系统终端中打开', openRowTerminal: '系统终端',
			rowSystemCmd: '命令提示符 (cmd)', rowSystemPowerShell: 'PowerShell',
			rowSystemCmdAdmin: '命令提示符 (管理员)', rowSystemPowerShellAdmin: 'PowerShell (管理员)',
			rowSystemLinux: '系统终端',
			pathCopied: '已复制路径', copyFailed: '复制失败',
			openedSystem: '已在系统资源管理器中打开', openSystemFailed: '无法打开系统资源管理器',
			terminalOpened: '已在系统终端打开', terminalFailed: '无法打开系统终端',
			sheetClose: '关闭', ok: '好', cancel: '取消',
			settingsTitle: '设置', settingsIntro: 'Wispkit 独立本地 Web 工作台：本地回环 HTTP 服务、会话 token 保护，界面与交互对齐多宿主版本。',
			languageTitle: '界面语言', languageDesc: '切换后重新加载工作台；当前打开的标签会保留在本地。',
			languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			appearanceTitle: '外观', appearanceDesc: '主题只影响工作台外壳；文档视图会跟随相同主题。',
			themeAuto: '跟随系统', themeLight: '浅色', themeDark: '深色',
			workspaceTitle: '当前工作区', workspaceDesc: '可以将允许范围内的文件夹设为工作区。每个工作区分别保留标签和浏览位置。',
			allowedRootsLine: '允许访问的根目录',
			capabilitiesTitle: '能力与限制', capabilitiesDesc: '独立本地 Web 复用共享前端，但不是 VS Code 扩展；VS Code 生态能力在这里不可用。',
			availableTitle: '可用', limitedTitle: '不可用 / 受限',
			cap1: 'Markdown、Mermaid、图片、视频、HTML、XAML、只读文本、.lnk / .exe、3D 图',
			cap2: '多标签工作台、Wispkit 资源管理器（自定义资源树 + 存储器）、工作区文件浏览、子树、对比',
			cap3: '本地回环 HTTP 服务、会话 token、--root 目录约束、明暗主题',
			cap4: '系统资源管理器 / 系统终端 / 复制路径 / 在子树与对比中打开文件夹',
			lim1: 'VS Code 扩展生态：markdown.api.render、第三方预览脚本、drawio 集成、扩展命令',
			lim2: '内置终端与自定义子树工具执行（可在系统终端中打开文件夹）',
			lim3: 'XAML 实际渲染需要 Windows + .NET 10 Windows Desktop 运行时',
			lim4: '跨目录拖出、保存对话框等 VS Code 工作台能力',
			lim5: 'HTML 为同源页面且没有 iframe 沙箱，请只打开可信 HTML',
			lim6: '没有 TLS 与用户账号；请勿把带 token 的 URL 发给他人',
			aboutTitle: '关于', aboutWispkit: 'Wispkit', aboutVersion: '版本', aboutNode: 'Node 运行时',
			aboutHost: '宿主', aboutHostDesktop: '独立本地 Web（out/wispkit.cjs）', aboutWorkspace: '工作区',
			aboutSecurity: '本服务只监听回环地址；会话 token 打印在启动 URL 中并写入 HttpOnly cookie。HTML 视图同源且没有 iframe 沙箱，请只打开可信 HTML；不要共享带 token 的 URL。',
			aboutOpenExplorer: '打开 Wispkit 资源管理器', aboutOpenJson: '打开资源树 JSON',
			copyWorkspace: '复制工作区路径',
			close: '关闭',
			contentView: '内容视图',
			loading: '加载中…',
			viewKinds: {
				markdown: 'Markdown', mermaid: 'Mermaid', image: '图片', video: '视频', html: 'HTML', xaml: 'XAML',
				readonly: '只读文本', binary: '.lnk / .exe', graph3d: '3D 图', subtree: '子树', compare: '对比', storage: '存储器',
			},
		},
		en: {
			tabExplorer: 'Wispkit Explorer', tabFiles: 'Files', tabCompare: 'Compare', tabSettings: 'Settings',
			tabSubtree: 'Tree', tabFile: 'File',
			navAria: 'Open navigation and tabs', drawerClose: 'Close navigation', drawerTabs: 'Tabs', drawerNewTab: 'Open file',
			pinnedLabel: 'Pinned', closeTab: 'Close tab',
			drawerOpenGroup: 'Quick actions', drawerToolsGroup: 'Tools', drawerViewsGroup: 'Views',
			openFilesAction: 'Browse workspace files', openFilesDesc: 'Browse the current workspace and open files in a Files tab',
			openWorkspace: 'Open Folder as Workspace…', useWorkspace: 'Set as Current Workspace', parentFolder: 'Parent folder',
			workspaceBusy: 'Finish or cancel the conversion before switching workspaces.',
			refreshActive: 'Reload current tab', refreshActiveDesc: 'Reload files, Compare or the resource manager',
			workspaceInfo: 'Workspace info', workspaceInfoDesc: 'Current root and the allowed root directories',
			about: 'About Wispkit', aboutDesc: 'Versions, host information and security notes',
			workspaceAria: 'Current workspace', workspaceSheetTitle: 'Workspace', workspaceNote: 'The standalone local Web host takes its workspace root from --root; all file access and system actions stay inside the allowed roots.',
			currentBadge: 'Current', allowedRootsTitle: 'Allowed roots', allowedRootsNote: 'From --root and WISPKIT_EXTRA_ROOTS; the resource manager and folder picker only operate inside these roots.',
			copyRootPath: 'Copy workspace path', rootPathCopied: 'Workspace path copied',
			allowedRootsCount: '{count} roots',
			reloadTab: 'Reload current tab', toggleTheme: 'Toggle theme',
			filesUp: 'Parent folder', filesRefresh: 'Refresh', filesFilterPlaceholder: 'Filter this folder…',
			filesColName: 'Name', filesColSize: 'Size', filesColModified: 'Modified',
			filesEmpty: 'This folder is empty', filesReadFailed: 'Could not read the folder', filesRetry: 'Retry',
			filesSubtree: 'Open in Tree', filesCompare: 'Compare this folder', filesNote: 'Workspace files: click a folder to enter it, click a file to open it; right-click or ⋯ for more actions.',
			filesRootCrumb: 'Workspace',
			openRowTitle: 'Open', openRowTree: 'Open in Tree', openRowCompare: 'Compare this folder',
			openRowCopy: 'Copy path', openRowSystem: 'Reveal in system file explorer', openRowMore: 'More actions',
			openRowSystemTerminal: 'Open in system terminal', openRowTerminal: 'System terminal',
			rowSystemCmd: 'Command Prompt (cmd)', rowSystemPowerShell: 'PowerShell',
			rowSystemCmdAdmin: 'Command Prompt (admin)', rowSystemPowerShellAdmin: 'PowerShell (admin)',
			rowSystemLinux: 'System terminal',
			pathCopied: 'Path copied', copyFailed: 'Copy failed',
			openedSystem: 'Opened in the system file explorer', openSystemFailed: 'Could not open the system file explorer',
			terminalOpened: 'Opened in the system terminal', terminalFailed: 'Could not open the system terminal',
			sheetClose: 'Close', ok: 'OK', cancel: 'Cancel',
			settingsTitle: 'Settings', settingsIntro: 'Wispkit standalone local Web workbench: loopback HTTP server, session token protection, aligned with the multi-host UI.',
			languageTitle: 'Language', languageDesc: 'Reloads the workbench after switching; open tabs are kept locally.',
			languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			appearanceTitle: 'Appearance', appearanceDesc: 'The theme applies to the workbench shell; document views follow the same theme.',
			themeAuto: 'Follow system', themeLight: 'Light', themeDark: 'Dark',
			workspaceTitle: 'Current workspace', workspaceDesc: 'Open any allowed folder as a workspace. Tabs and browsing locations are saved separately for each workspace.',
			allowedRootsLine: 'Allowed roots',
			capabilitiesTitle: 'Capabilities and limits', capabilitiesDesc: 'The standalone local Web host reuses the shared front end but is not a VS Code extension; VS Code ecosystem features are unavailable here.',
			availableTitle: 'Available', limitedTitle: 'Unavailable / limited',
			cap1: 'Markdown, Mermaid, images, video, HTML, XAML, read-only text, .lnk / .exe, 3D graphs',
			cap2: 'Tabbed workbench, Wispkit Explorer (custom resource tree + storage), workspace files, trees, compare',
			cap3: 'Loopback HTTP server, session token, --root confinement, light/dark themes',
			cap4: 'System file explorer / system terminal / copy path / open folders in Tree or Compare',
			lim1: 'VS Code ecosystem: markdown.api.render, third-party preview scripts, drawio integration, extension commands',
			lim2: 'Built-in terminal and custom tree tool execution (folders can be opened in the system terminal)',
			lim3: 'Rendered XAML needs Windows + the .NET 10 Windows Desktop runtime',
			lim4: 'VS Code workbench features such as dragging files out or save dialogs',
			lim5: 'HTML is served same-origin without an iframe sandbox — only open trusted HTML',
			lim6: 'No TLS and no user accounts; do not share URLs that contain the token',
			aboutTitle: 'About', aboutWispkit: 'Wispkit', aboutVersion: 'Version', aboutNode: 'Node runtime',
			aboutHost: 'Host', aboutHostDesktop: 'Standalone local Web (out/wispkit.cjs)', aboutWorkspace: 'Workspace',
			aboutSecurity: 'This server only listens on loopback; the session token is printed in the launch URL and stored in an HttpOnly cookie. HTML views are same-origin with no iframe sandbox — only open trusted HTML, and never share a URL containing the token.',
			aboutOpenExplorer: 'Open Wispkit Explorer', aboutOpenJson: 'Open resource-tree JSON',
			copyWorkspace: 'Copy workspace path',
			close: 'Close',
			contentView: 'Content view',
			loading: 'Loading…',
			viewKinds: {
				markdown: 'Markdown', mermaid: 'Mermaid', image: 'Image', video: 'Video', html: 'HTML', xaml: 'XAML',
				readonly: 'Read-only text', binary: '.lnk / .exe', graph3d: '3D graph', subtree: 'Tree', compare: 'Compare', storage: 'Storage',
			},
		},
		es: {
			tabExplorer: 'Explorador de Wispkit', tabFiles: 'Archivos', tabCompare: 'Comparar', tabSettings: 'Ajustes',
			tabSubtree: 'Árbol', tabFile: 'Archivo',
			navAria: 'Abrir navegación y pestañas', drawerClose: 'Cerrar navegación', drawerTabs: 'Pestañas', drawerNewTab: 'Abrir archivo',
			pinnedLabel: 'Fija', closeTab: 'Cerrar pestaña',
			drawerOpenGroup: 'Acciones rápidas', drawerToolsGroup: 'Herramientas', drawerViewsGroup: 'Vistas',
			openFilesAction: 'Explorar archivos del espacio', openFilesDesc: 'Explora el espacio actual y abre archivos en una pestaña Archivos',
			openWorkspace: 'Abrir carpeta como espacio de trabajo…', useWorkspace: 'Usar como espacio actual', parentFolder: 'Carpeta superior',
			workspaceBusy: 'Finaliza o cancela la conversión antes de cambiar de espacio.',
			refreshActive: 'Recargar pestaña actual', refreshActiveDesc: 'Recargar Archivos, Comparar o el gestor de recursos',
			workspaceInfo: 'Información del espacio', workspaceInfoDesc: 'Raíz actual y directorios raíz permitidos',
			about: 'Acerca de Wispkit', aboutDesc: 'Versiones, información del host y notas de seguridad',
			workspaceAria: 'Espacio actual', workspaceSheetTitle: 'Espacio de trabajo', workspaceNote: 'El host local independiente toma la raíz del espacio de --root; todo acceso a archivos y acciones del sistema permanece en las raíces permitidas.',
			currentBadge: 'Actual', allowedRootsTitle: 'Raíces permitidas', allowedRootsNote: 'De --root y WISPKIT_EXTRA_ROOTS; el gestor de recursos y el selector de carpetas solo operan dentro de estas raíces.',
			copyRootPath: 'Copiar ruta del espacio', rootPathCopied: 'Ruta del espacio copiada',
			allowedRootsCount: '{count} raíces',
			reloadTab: 'Recargar pestaña actual', toggleTheme: 'Cambiar tema',
			filesUp: 'Carpeta superior', filesRefresh: 'Actualizar', filesFilterPlaceholder: 'Filtrar esta carpeta…',
			filesColName: 'Nombre', filesColSize: 'Tamaño', filesColModified: 'Modificado',
			filesEmpty: 'Esta carpeta está vacía', filesReadFailed: 'No se pudo leer la carpeta', filesRetry: 'Reintentar',
			filesSubtree: 'Abrir en Árbol', filesCompare: 'Comparar esta carpeta', filesNote: 'Archivos del espacio: pulsa una carpeta para entrar y un archivo para abrirlo; clic derecho o ⋯ para más acciones.',
			filesRootCrumb: 'Espacio',
			openRowTitle: 'Abrir', openRowTree: 'Abrir en Árbol', openRowCompare: 'Comparar esta carpeta',
			openRowCopy: 'Copiar ruta', openRowSystem: 'Mostrar en el explorador del sistema', openRowMore: 'Más acciones',
			openRowSystemTerminal: 'Abrir en terminal del sistema', openRowTerminal: 'Terminal del sistema',
			rowSystemCmd: 'Símbolo del sistema (cmd)', rowSystemPowerShell: 'PowerShell',
			rowSystemCmdAdmin: 'Símbolo del sistema (admin)', rowSystemPowerShellAdmin: 'PowerShell (admin)',
			rowSystemLinux: 'Terminal del sistema',
			pathCopied: 'Ruta copiada', copyFailed: 'Error al copiar',
			openedSystem: 'Abierto en el explorador del sistema', openSystemFailed: 'No se pudo abrir el explorador del sistema',
			terminalOpened: 'Abierto en la terminal del sistema', terminalFailed: 'No se pudo abrir la terminal del sistema',
			sheetClose: 'Cerrar', ok: 'Aceptar', cancel: 'Cancelar',
			settingsTitle: 'Ajustes', settingsIntro: 'Banco de trabajo Web local independiente de Wispkit: servidor HTTP de bucle local, token de sesión y UI alineada con los demás hosts.',
			languageTitle: 'Idioma', languageDesc: 'Recarga el banco de trabajo al cambiar; las pestañas abiertas se conservan localmente.',
			languageZh: '简体中文', languageEn: 'English', languageEs: 'Español',
			appearanceTitle: 'Apariencia', appearanceDesc: 'El tema se aplica a la interfaz; las vistas de documentos siguen el mismo tema.',
			themeAuto: 'Seguir al sistema', themeLight: 'Claro', themeDark: 'Oscuro',
			workspaceTitle: 'Espacio actual', workspaceDesc: 'Abre cualquier carpeta permitida como espacio de trabajo. Las pestañas y la ubicación se guardan por separado para cada espacio.',
			allowedRootsLine: 'Raíces permitidas',
			capabilitiesTitle: 'Capacidades y límites', capabilitiesDesc: 'El host local independiente reutiliza el front-end compartido pero no es una extensión de VS Code; las funciones del ecosistema VS Code no están disponibles.',
			availableTitle: 'Disponible', limitedTitle: 'No disponible / limitado',
			cap1: 'Markdown, Mermaid, imágenes, vídeo, HTML, XAML, texto de solo lectura, .lnk / .exe, grafos 3D',
			cap2: 'Banco de trabajo con pestañas, Explorador de Wispkit (árbol de recursos + almacenamiento), archivos del espacio, árboles, comparar',
			cap3: 'Servidor HTTP de bucle local, token de sesión, confinamiento a --root, temas claro/oscuro',
			cap4: 'Explorador del sistema / terminal del sistema / copiar ruta / abrir carpetas en Árbol o Comparar',
			lim1: 'Ecosistema VS Code: markdown.api.render, scripts de vista previa de terceros, integración drawio, comandos de extensión',
			lim2: 'Terminal integrada y ejecución de herramientas personalizadas de árbol (las carpetas pueden abrirse en la terminal del sistema)',
			lim3: 'El renderizado XAML requiere Windows y el entorno .NET 10 Windows Desktop',
			lim4: 'Funciones del banco de trabajo VS Code como arrastrar archivos fuera o diálogos de guardado',
			lim5: 'HTML se sirve desde el mismo origen y sin sandbox de iframe: abre solo HTML de confianza',
			lim6: 'Sin TLS ni cuentas de usuario; no compartas URLs que contengan el token',
			aboutTitle: 'Acerca de', aboutWispkit: 'Wispkit', aboutVersion: 'Versión', aboutNode: 'Node',
			aboutHost: 'Host', aboutHostDesktop: 'Web local independiente (out/wispkit.cjs)', aboutWorkspace: 'Espacio',
			aboutSecurity: 'Este servidor solo escucha en loopback; el token de sesión se imprime en la URL de inicio y se guarda en una cookie HttpOnly. Las vistas HTML comparten origen y no tienen sandbox de iframe: abre solo HTML de confianza y no compartas URLs con el token.',
			aboutOpenExplorer: 'Abrir Explorador de Wispkit', aboutOpenJson: 'Abrir JSON del árbol de recursos',
			copyWorkspace: 'Copiar ruta del espacio',
			close: 'Cerrar',
			contentView: 'Vista de contenido',
			loading: 'Cargando…',
			viewKinds: {
				markdown: 'Markdown', mermaid: 'Mermaid', image: 'Imagen', video: 'Vídeo', html: 'HTML', xaml: 'XAML',
				readonly: 'Texto de solo lectura', binary: '.lnk / .exe', graph3d: 'Grafo 3D', subtree: 'Árbol', compare: 'Comparar', storage: 'Almacenamiento',
			},
		},
	};

	function tr(key, vars) {
		let value = TEXT[LANG_KEY] && TEXT[LANG_KEY][key];
		if (value === undefined) value = TEXT.en[key];
		if (value === undefined) value = TEXT.zh[key];
		if (value === undefined) value = String(key);
		if (vars) value = String(value).replace(/\{(\w+)\}/g, (whole, name) => (vars[name] === undefined ? whole : String(vars[name])));
		return String(value);
	}

	function viewKindLabel(kind) {
		const table = TEXT[LANG_KEY] || TEXT.zh;
		return (table.viewKinds && table.viewKinds[kind]) || kind;
	}

	/* ---------------------------------------------------------------- 工具 */

	const $ = id => document.getElementById(id);
	const esc = value => String(value === undefined || value === null ? '' : value)
		.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

	function readConfig() {
		try {
			const meta = document.getElementById('wk-config');
			const raw = meta && meta.dataset ? meta.dataset.wispkit : '{}';
			const parsed = JSON.parse(raw || '{}');
			return parsed && typeof parsed === 'object' ? parsed : {};
		} catch (_error) {
			return {};
		}
	}

	function normalizePath(value) {
		let out = String(value === undefined || value === null ? '' : value).replace(/\\/g, '/');
		out = out.replace(/\/+/g, '/');
		if (out.length > 1 && !/^[A-Za-z]:\/$/.test(out)) out = out.replace(/\/+$/, '');
		return out;
	}

	function compareKey(value) {
		const p = normalizePath(value);
		return IS_WIN ? p.toLowerCase() : p;
	}

	function isInside(parent, candidate) {
		const root = compareKey(parent);
		const p = compareKey(candidate);
		if (!root || !p) return false;
		if (p === root) return true;
		return p.startsWith(root.endsWith('/') ? root : root + '/');
	}

	function isAllowedPath(candidate) {
		const p = normalizePath(candidate);
		return Boolean(p) && ALLOWED_ROOTS.some(root => isInside(root, p));
	}

	function toNativePath(value) {
		const p = normalizePath(value);
		if (IS_WIN && /^[A-Za-z]:\//.test(p)) return p.replace(/\//g, '\\');
		return p;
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
		if (index === 2 && /^[A-Za-z]:/.test(p)) return p.slice(0, 3);
		if (index <= 0) return '/';
		return p.slice(0, index);
	}

	function relativeTo(base, target) {
		const b = normalizePath(base);
		const p = normalizePath(target);
		if (compareKey(p) === compareKey(b)) return '';
		if (b.endsWith('/') && isInside(b, p)) return p.slice(b.length);
		if (compareKey(p).indexOf(compareKey(b) + '/') === 0) return p.slice(b.length + 1);
		return p;
	}

	function workspaceName() {
		return basename(ROOT) || ROOT || 'workspace';
	}

	function formatBytes(size) {
		const n = Number(size);
		if (!Number.isFinite(n) || n <= 0) return '';
		if (n < 1024) return n + ' B';
		if (n < 1024 * 1024) return Math.round(n / 102.4) / 10 + ' KB';
		if (n < 1024 * 1024 * 1024) return Math.round(n / (1024 * 102.4)) / 10 + ' MB';
		return Math.round(n / (1024 * 1024 * 102.4)) / 10 + ' GB';
	}

	function formatTime(ms) {
		const n = Number(ms);
		if (!Number.isFinite(n) || n <= 0) return '';
		try {
			const d = new Date(n);
			const pad = value => String(value).padStart(2, '0');
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
		} catch (_error) {
			return '';
		}
	}

	function uid(prefix) {
		return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
	}

	const ICONS = {
		compare: '<rect x="3" y="4" width="7" height="16" rx="1.6"/><rect x="14" y="4" width="7" height="16" rx="1.6"/>',
		explorer: '<path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/><path d="M8 12h8M8 15.5h5"/>',
		settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
		console: '<rect x="3" y="4.5" width="18" height="15" rx="2.4"/><path d="m7 9.5 3 2.5-3 2.5M13 14.5h4"/>',
		file: '<path d="M6.5 3h7l4 4v14h-11zM13.5 3v4h4"/>',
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
		more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
		info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
		warning: '<path d="M12 3.5 21.5 20h-19Z"/><path d="M12 9v5M12 17h.01"/>',
		check: '<path d="m4.5 12.5 5 5 10-11"/>',
		plus: '<path d="M12 5v14M5 12h14"/>',
		tabs: '<path d="M4 7h16M4 12h16M4 17h10"/>',
		workspace: '<path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/>',
		archive: '<rect x="3.5" y="4" width="17" height="4.5" rx="1.2"/><path d="M5 8.5v10.7A1.3 1.3 0 0 0 6.3 20.5h11.4a1.3 1.3 0 0 0 1.3-1.3V8.5M9.7 12h4.6"/>',
		openbook: '<path d="M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1Z"/><path d="M12 6.5V20"/>',
		image: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="m4 17 5.2-4.6 3.8 3.2 2.7-2.3L20 17"/>',
		video: '<rect x="3" y="5" width="13" height="14" rx="2.2"/><path d="m16 10 5-3v10l-5-3z"/>',
		html: '<path d="M4 5h16v14H4z"/><path d="m8.5 9-2 3 2 3M15.5 9l2 3-2 3M13 8l-2 8"/>',
		xaml: '<path d="M5 4h14v16H5z"/><path d="m8.5 9-2 3 2 3M15.5 9l2 3-2 3"/>',
		readonly: '<path d="M6.5 3h7l4 4v14h-11zM13.5 3v4h4"/><path d="M9 12h5M9 15.5h5"/>',
		binary: '<path d="M4 6h5v5H4zM15 13h5v5h-5z"/><path d="M11 18h2M9 9h2M14 11l-2 2M4 15h4"/>',
		graph3d: '<path d="M12 3 20 7.5v9L12 21 4 16.5v-9Z"/><path d="M12 3v18M4 7.5l8 4.5 8-4.5"/>',
		storage: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/>',
		markdown: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M6 15V9l3 3 3-3v6M16 9v6M14 13l2 2 2-2"/>',
		mermaid: '<circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="6" r="2.2"/><circle cx="19" cy="12" r="2.2"/><path d="m7 11 3-3.4M14 7l3 3.2"/>',
	};

	function icon(name, className) {
		const inner = ICONS[name] || ICONS.file;
		return `<svg class="wk-ico${className ? ' ' + esc(className) : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
	}

	/* ------------------------------------------------------ 主题 / 语言 */

	const params = new URLSearchParams(window.location.search);
	const initialTheme = params.get('theme');
	const storedTheme = (() => {
		try { return localStorage.getItem(THEME_KEY); } catch (_error) { return null; }
	})();
	let themeMode = initialTheme === 'light' || initialTheme === 'dark'
		? initialTheme
		: (storedTheme === 'auto' || storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'auto');
	const systemDark = typeof window.matchMedia === 'function'
		? window.matchMedia('(prefers-color-scheme: dark)')
		: null;

	function effectiveTheme() {
		if (themeMode === 'light' || themeMode === 'dark') return themeMode;
		return systemDark && systemDark.matches ? 'dark' : 'light';
	}

	function applyTheme() {
		document.documentElement.dataset.theme = effectiveTheme();
		for (const tab of state.tabs) syncFlowTheme(tab, frames.get(tab.id));
		const btn = $('wk-theme-btn');
		if (btn) {
			const next = effectiveTheme() === 'dark' ? tr('themeLight') : tr('themeDark');
			btn.title = tr('toggleTheme') + ' · ' + next;
			btn.setAttribute('aria-label', tr('toggleTheme'));
		}
	}

	function setThemeMode(mode) {
		if (mode !== 'auto' && mode !== 'light' && mode !== 'dark') return;
		themeMode = mode;
		try { localStorage.setItem(THEME_KEY, mode); } catch (_error) { /* ignore */ }
		applyTheme();
		// Existing frames carry the old theme query; rebuild them for the new theme.
		for (const tab of state.tabs) {
			// Embedded workbenches own their theme; rebuilding them would discard edits or running tasks.
			if (tab.view === 'convert' || tab.view === 'flowscope' || (tab.kind === 'file' && !tab.view && viewerName(tab.path))) continue;
			if (tab.kind === 'file' || tab.kind === 'subtree' || tab.kind === 'compare') destroyFrame(tab.id);
		}
		if (activeTab() && activeTab().kind === 'settings') renderSettings();
		applyActiveTab();
	}

	function changeLanguage(code) {
		if (!code || code === LANG) return;
		const url = new URL(location.href);
		url.searchParams.set('lang', code);
		location.href = url.pathname + url.search;
	}

	/* ---------------------------------------------------------------- 状态 */

	function readStoredState() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			return raw ? JSON.parse(raw) : null;
		} catch (_error) {
			return null;
		}
	}

	function createDefaultState() {
		return {
			version: 1,
			tabs: [
				{ id: 'explorer', kind: 'explorer', pinned: true },
				{ id: 'files', kind: 'files', pinned: true },
				{ id: 'compare', kind: 'compare', pinned: true, path: ROOT },
				{ id: 'settings', kind: 'settings', pinned: true },
			],
			activeTabId: params.has('root') ? 'files' : 'explorer',
			fileDirs: { default: ROOT },
		};
	}

	function normalizeState(raw) {
		const clean = createDefaultState();
		if (!raw || typeof raw !== 'object') return clean;
		const pinnedKinds = ['explorer', 'files', 'compare', 'settings'];
		const rawTabs = Array.isArray(raw.tabs) ? raw.tabs : [];
		const tabs = [];
		const seen = {};
		for (const kind of pinnedKinds) {
			const pinned = kind === 'compare'
				? { id: 'compare', kind: 'compare', pinned: true, path: ROOT }
				: { id: kind, kind, pinned: true };
			if (kind === 'compare') {
				const found = rawTabs.find(tab => tab && tab.kind === 'compare');
				if (found && typeof found.path === 'string' && isInside(ROOT, found.path)) pinned.path = normalizePath(found.path);
			}
			tabs.push(pinned);
			seen[pinned.id] = true;
		}
		for (const item of rawTabs) {
			if (!item || typeof item !== 'object') continue;
			if (pinnedKinds.indexOf(item.kind) !== -1) continue;
			if (item.kind !== 'file' && item.kind !== 'subtree') continue;
			const path = normalizePath(item.path);
			if (!path || !isAllowedPath(path)) continue;
			let id = typeof item.id === 'string' && item.id ? item.id : uid('tab-');
			if (seen[id]) id = uid('tab-');
			seen[id] = true;
			const tab = { id, kind: item.kind, pinned: false, path };
			if (item.kind === 'subtree') {
				tab.title = `${tr('tabSubtree')} · ${basename(path)}`;
			} else {
				if (item.view === 'convert') {
					tab.view = item.view;
					tab.title = typeof item.title === 'string' && item.title ? item.title : basename(path);
				} else if (typeof item.view === 'string' && VIEW_KINDS.indexOf(item.view) !== -1) {
					tab.view = item.view;
					tab.capability = item.view;
					tab.title = typeof item.title === 'string' && item.title ? item.title : viewKindLabel(item.view);
				} else {
					tab.title = typeof item.title === 'string' && item.title ? item.title : basename(path);
				}
			}
			tabs.push(tab);
		}
		clean.tabs = tabs;
		if (typeof raw.activeTabId === 'string' && tabs.some(tab => tab.id === raw.activeTabId)) {
			clean.activeTabId = raw.activeTabId;
		}
		const dir = normalizePath(raw.fileDirs && typeof raw.fileDirs === 'object' ? raw.fileDirs.default : '');
		clean.fileDirs = { default: dir && isInside(ROOT, dir) ? dir : ROOT };
		return clean;
	}

	const state = normalizeState(readStoredState());
	if (!state.tabs.length) state.tabs = createDefaultState().tabs;

	function saveState() {
		try {
			const plain = {
				version: 1,
				activeTabId: state.activeTabId,
				fileDirs: state.fileDirs,
				tabs: state.tabs.map(tab => {
					const out = { id: tab.id, kind: tab.kind, pinned: tab.pinned === true };
					if (tab.path) out.path = tab.path;
					if (tab.title) out.title = tab.title;
					if (tab.view) out.view = tab.view;
					return out;
				}),
			};
			localStorage.setItem(STORAGE_KEY, JSON.stringify(plain));
		} catch (_error) { /* localStorage may be unavailable */ }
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
			case 'subtree': return 'subtree';
			default: {
				if (tab.view) return ICONS[tab.view] ? tab.view : 'file';
				return 'file';
			}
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
		drawerViews: $('wk-drawer-views'),
		drawerFoot: $('wk-drawer-foot'),
		panelExplorer: $('wk-panel-explorer'),
		panelFiles: $('wk-panel-files'),
		panelSettings: $('wk-panel-settings'),
		frames: $('wk-frames'),
		sheetLayer: $('wk-sheet-layer'),
		sheetTitle: $('wk-sheet-title'),
		sheetBody: $('wk-sheet-body'),
		busy: $('wk-busy'),
		busyText: $('wk-busy-text'),
		toastLayer: $('wk-toast-layer'),
	};

	/* --------------------------------------------------------------- Toast */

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
		}, 3000);
	}

	/* --------------------------------------------------------------- Sheet */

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
		try { $('wk-sheet-close').focus({ preventScroll: true }); } catch (_error) { /* ignore */ }
	}

	function sheetItem(item) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'wk-sheet-item' + (item.danger ? ' is-danger' : '');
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
		button.addEventListener('click', () => {
			if (typeof item.onClick !== 'function') return;
			if (item.keepOpen !== true) closeSheet();
			try { item.onClick(); } catch (error) {
				showToast(String(error && error.message ? error.message : error), 'error');
			}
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

	/* ---------------------------------------------------------- 服务端消息 */

	function postMessage(body) {
		return fetch('/api/message?root=' + encodeURIComponent(ROOT), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'same-origin',
			body: JSON.stringify(body),
		}).then(response => response.json());
	}

	async function copyPath(path) {
		try {
			const target = toNativePath(path);
			const data = await postMessage({ type: 'wispkit.media.copyPath', path: target });
			if (!data || data.ok === false) {
				showToast((data && data.error) || tr('copyFailed'), 'error');
				return false;
			}
			showToast(tr('pathCopied'));
			return true;
		} catch (error) {
			showToast(tr('copyFailed'), 'error');
			return false;
		}
	}

	async function openSystemExplorer(path) {
		try {
			const data = await postMessage({
				type: 'wispkit.subtree.fileAction',
				action: 'wispkit.subtree.openInSystemExplorer',
				paths: [toNativePath(path)],
				path: toNativePath(path),
			});
			if (data && data.kind === 'error') showToast(data.message || tr('openSystemFailed'), 'error');
			else showToast(tr('openedSystem'));
		} catch (error) {
			showToast((error && error.message) || tr('openSystemFailed'), 'error');
		}
	}

	async function openSystemTerminal(path, kind) {
		try {
			const target = toNativePath(path);
			const fallbackKind = IS_WIN ? 'windows-powershell' : 'linux-terminal';
			const data = await postMessage({
				type: 'wispkit.subtree.systemTerminal',
				kind: kind || fallbackKind,
				paths: [target],
				path: target,
			});
			if (data && data.kind === 'error') showToast(data.message || tr('terminalFailed'), 'error');
			else showToast((data && data.message) || tr('terminalOpened'));
		} catch (error) {
			showToast((error && error.message) || tr('terminalFailed'), 'error');
		}
	}

	/* ------------------------------------------------------------ 主题监听 */

	if (systemDark) {
		const onSystemThemeChange = () => { if (themeMode === 'auto') applyTheme(); };
		if (typeof systemDark.addEventListener === 'function') systemDark.addEventListener('change', onSystemThemeChange);
		else if (typeof systemDark.addListener === 'function') systemDark.addListener(onSystemThemeChange);
	}

	/* -------------------------------------------------------------- 侧栏 */

	let wideQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;
	let drawerOpen = false;

	function isDocked() {
		if (!wideQuery) return typeof window.innerWidth === 'number' && window.innerWidth >= 900;
		return wideQuery.matches;
	}

	function syncDrawer() {
		if (!dom.drawer) return;
		const docked = isDocked();
		if (dom.root) dom.root.classList.toggle('is-docked', docked);
		if (docked) {
			drawerOpen = false;
			dom.drawer.classList.remove('is-open');
			dom.drawer.setAttribute('aria-hidden', 'false');
			dom.drawer.removeAttribute('inert');
			if (dom.drawerScrim) dom.drawerScrim.hidden = true;
			if (dom.drawerBtn) dom.drawerBtn.setAttribute('aria-expanded', 'true');
			document.body.classList.remove('wk-drawer-open');
		} else {
			dom.drawer.classList.toggle('is-open', drawerOpen);
			dom.drawer.setAttribute('aria-hidden', drawerOpen ? 'false' : 'true');
			if (drawerOpen) dom.drawer.removeAttribute('inert');
			else dom.drawer.setAttribute('inert', '');
			if (dom.drawerScrim) dom.drawerScrim.hidden = !drawerOpen;
			if (dom.drawerBtn) dom.drawerBtn.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
			document.body.classList.toggle('wk-drawer-open', drawerOpen);
		}
	}

	function openDrawer() {
		if (isDocked()) return;
		drawerOpen = true;
		syncDrawer();
	}

	function closeDrawer() {
		if (isDocked()) return;
		drawerOpen = false;
		syncDrawer();
	}

	/* ------------------------------------------------------------ 标签渲染 */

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
				pin.textContent = tr('pinnedLabel') || '';
				if (pin.textContent) wrap.appendChild(pin);
				else pin.remove();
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
		if (dom.workspaceName) dom.workspaceName.textContent = workspaceName();
		if (dom.drawerWsName) dom.drawerWsName.textContent = workspaceName();
		if (dom.drawerWsSub) dom.drawerWsSub.textContent = ROOT;
		if (dom.drawerFoot) dom.drawerFoot.textContent = `Wispkit Web ${VERSION}${NODE_VERSION ? ' · Node ' + NODE_VERSION : ''}`;
		renderDrawerActions();
		renderViews();
	}

	function drawerActionButton(item) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'wk-drawer-action';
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
		button.addEventListener('click', () => {
			if (item.keepDrawer !== true) closeDrawer();
			try { item.onClick(); } catch (error) {
				showToast(String(error && error.message ? error.message : error), 'error');
			}
		});
		return button;
	}

	function renderDrawerActions() {
		if (!dom.drawerActions) return;
		dom.drawerActions.replaceChildren();
		const heading = document.createElement('div');
		heading.className = 'wk-drawer-section-head';
		heading.textContent = tr('drawerOpenGroup');
		dom.drawerActions.appendChild(heading);
		const actions = [
			{ icon: 'workspace', label: tr('openWorkspace'), desc: tr('allowedRootsNote'), onClick: () => chooseWorkspace(ROOT) },
			{ icon: 'files', label: tr('openFilesAction'), desc: tr('openFilesDesc'), onClick: () => selectTab('files') },
			{ icon: 'refresh', label: tr('refreshActive'), desc: tr('refreshActiveDesc'), onClick: reloadActive },
			{ icon: 'workspace', label: tr('workspaceInfo'), desc: tr('workspaceInfoDesc'), onClick: openWorkspaceSheet },
			{ icon: 'info', label: tr('about'), desc: tr('aboutDesc'), onClick: openAboutSheet },
		];
		for (const item of actions) dom.drawerActions.appendChild(drawerActionButton(item));
	}

	function renderViews() {
		if (!dom.drawerViews) return;
		dom.drawerViews.replaceChildren();
		const heading = document.createElement('div');
		heading.className = 'wk-drawer-section-head';
		heading.textContent = tr('drawerViewsGroup');
		dom.drawerViews.appendChild(heading);
		const grid = document.createElement('div');
		grid.className = 'wk-view-chips';
		for (const kind of VIEW_KINDS) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'wk-view-chip';
			button.dataset.viewKind = kind;
			button.innerHTML = icon(kind === 'storage' ? 'storage' : (kind === 'subtree' ? 'subtree' : (kind === 'compare' ? 'compare' : kind)), 'wk-view-chip-icon') + '<span></span>';
			button.querySelector('span').textContent = viewKindLabel(kind);
			button.title = viewKindLabel(kind);
			button.addEventListener('click', () => { closeDrawer(); openCapability(kind); });
			grid.appendChild(button);
		}
		dom.drawerViews.appendChild(grid);
	}

	/* ---------------------------------------------------------- 标签动作 */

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
			state.activeTabId = next ? next.id : 'explorer';
		}
		saveState();
		renderAll();
	}

	function findFileTab(path, view) {
		const key = compareKey(path);
		return state.tabs.find(tab => tab.kind === 'file' && tab.view === view && compareKey(tab.path) === key) || null;
	}

	function findSubtreeTab(path) {
		const key = compareKey(path);
		return state.tabs.find(tab => tab.kind === 'subtree' && compareKey(tab.path) === key) || null;
	}

	function findCapabilityTab(view) {
		return state.tabs.find(tab => tab.kind === 'file' && tab.capability === view) || null;
	}

	function openFileTab(path, view) {
		const cleanPath = normalizePath(path);
		if (!cleanPath || !isAllowedPath(cleanPath)) return;
		if (view !== 'convert') view = undefined;
		const existing = findFileTab(cleanPath, view);
		if (existing) { selectTab(existing.id); return; }
		const tab = { id: uid('f-'), kind: 'file', pinned: false, path: cleanPath, view, title: basename(cleanPath) || tr('tabFile') };
		state.tabs.push(tab);
		state.activeTabId = tab.id;
		saveState();
		closeSheet();
		renderAll();
	}

	function openSubtreeTab(path) {
		const cleanPath = normalizePath(path);
		if (!cleanPath || !isAllowedPath(cleanPath)) return;
		const existing = findSubtreeTab(cleanPath);
		if (existing) { selectTab(existing.id); return; }
		const tab = { id: uid('t-'), kind: 'subtree', pinned: false, path: cleanPath, title: `${tr('tabSubtree')} · ${basename(cleanPath)}` };
		state.tabs.push(tab);
		state.activeTabId = tab.id;
		saveState();
		closeSheet();
		renderAll();
	}

	function openCapabilityTab(view) {
		const existing = findCapabilityTab(view);
		if (existing) { selectTab(existing.id); return; }
		const tab = {
			id: uid('v-'),
			kind: 'file',
			pinned: false,
			path: ROOT,
			view,
			capability: view,
			title: viewKindLabel(view) + ' · ' + workspaceName(),
		};
		state.tabs.push(tab);
		state.activeTabId = tab.id;
		saveState();
		closeSheet();
		renderAll();
	}

	function openCompareFor(path) {
		const compare = pinned('compare');
		if (!compare) return;
		const clean = normalizePath(path);
		compare.path = clean && isAllowedPath(clean) ? clean : ROOT;
		resetFrame(compare);
		state.activeTabId = 'compare';
		saveState();
		closeSheet();
		renderAll();
	}

	function openCapability(view) {
		if (view === 'storage') {
			selectTab('explorer');
			if (rm) rm.setTab('storage');
			return;
		}
		if (view === 'subtree') { openSubtreeTab(ROOT); return; }
		if (view === 'compare') { openCompareFor(ROOT); return; }
		openCapabilityTab(view);
	}

	function reloadActive() {
		const active = activeTab();
		if (!active || !canDiscard(frames.get(active.id), LANG)) return;
		if (active.kind === 'explorer') {
			if (rm) rm.refresh();
			return;
		}
		if (active.kind === 'files') { loadFiles(filesDir()); return; }
		if (active.kind === 'settings') { renderSettings(); return; }
		destroyFrame(active.id);
		ensureFrame(active);
		applyActiveTab();
	}

	/* -------------------------------------------------------------- iframe */

	const frames = new Map();

	function viewUrl(tab) {
		const url = new URL('/view', location.origin);
		url.searchParams.set('root', ROOT);
		url.searchParams.set('path', tab.path || ROOT);
		url.searchParams.set('lang', LANG);
		url.searchParams.set('theme', effectiveTheme());
		if (tab.kind === 'compare') {
			url.searchParams.set('view', 'compare');
			url.searchParams.set('right', ROOT);
			url.searchParams.set('ws', ROOT);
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

	function resetFrame(tab) {
		if (!tab) return;
		destroyFrame(tab.id);
	}

	function syncFlowTheme(tab, frame) {
		if (tab.kind === 'file' && (tab.view === 'flowscope' || (!tab.view && viewerName(tab.path) === 'FlowScope'))) {
			frame?.contentWindow?.postMessage({ type: 'wispkit.theme', mode: effectiveTheme() }, location.origin);
		}
	}

	function onFrameLoad(tab, frame) {
		syncFlowTheme(tab, frame);
		try {
			const win = frame.contentWindow;
			if (!win) return;
			const href = win.location.href;
			const url = new URL(href);
			if (url.origin !== location.origin) return;
			const path = url.searchParams.get('path');
			if (path && (tab.kind === 'file' || tab.kind === 'subtree')) {
				const cleanPath = normalizePath(path);
				if (url.searchParams.get('view') === 'subtree' && !tab.capability) tab.kind = 'subtree';
				if (compareKey(tab.path) !== compareKey(cleanPath)) tab.path = cleanPath;
			}
			const doc = win.document;
			if (tab.kind === 'file') {
				if (!tab.capability) {
					const title = doc && typeof doc.title === 'string' ? doc.title.trim() : '';
					tab.title = url.pathname.startsWith('/integrations/')
						? `${tab.view === 'convert' ? title : viewerName(tab.path)} · ${basename(tab.path)}`
						: title || basename(tab.path);
				}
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
			if (activeTab()?.kind === 'files') void loadFiles(filesDir());
			else files.dir = null;
			return;
		}
		if (data.type === 'openPath') {
			const path = normalizePath(data.path);
			if (!path || !isAllowedPath(path)) return;
			if (data.view === 'convert') openFileTab(path, 'convert');
			else if (data.isDirectory === true) openSubtreeTab(path);
			else openFileTab(path);
			return;
		}
		if (data.type === 'openTerminal') {
			showToast(tr('lim2'), 'error');
		}
	});

	/* --------------------------------------------------------- 文件浏览 */

	const files = { dir: null, loading: false, error: null, entries: [], seq: 0, filter: '' };

	function filesDir() {
		const candidate = normalizePath(state.fileDirs.default || ROOT);
		const dir = isInside(ROOT, candidate) ? candidate : ROOT;
		return dir;
	}

	function filesParent() {
		const dir = filesDir();
		if (compareKey(dir) === compareKey(ROOT)) return null;
		const parent = dirname(dir);
		return isInside(ROOT, parent) ? parent : ROOT;
	}

	function navigateFiles(dir) {
		const clean = normalizePath(dir);
		if (!isInside(ROOT, clean)) return;
		state.fileDirs.default = clean;
		saveState();
		void loadFiles(clean);
	}

	async function loadFiles(dir) {
		const target = normalizePath(dir);
		files.seq += 1;
		const seq = files.seq;
		files.dir = target;
		files.loading = true;
		files.error = null;
		files.entries = [];
		if (activeTab() && activeTab().kind === 'files') renderFiles();
		try {
			const response = await fetch('/api/tree?path=' + encodeURIComponent(target) + '&root=' + encodeURIComponent(ROOT), { credentials: 'same-origin' });
			if (!response.ok) {
				let detail = 'HTTP ' + response.status;
				try { const payload = await response.json(); if (payload && payload.error) detail = String(payload.error); } catch (_error) { /* ignore */ }
				throw new Error(detail);
			}
			const data = await response.json();
			if (seq !== files.seq) return;
			const entries = Array.isArray(data.entries) ? data.entries.slice() : [];
			files.entries = entries.filter(entry => entry && entry.name !== '.wispkit' && entry.name !== '.WispkitView');
			files.loading = false;
			files.error = null;
		} catch (error) {
			if (seq !== files.seq) return;
			files.loading = false;
			files.error = error && error.message ? String(error.message) : String(error);
			files.entries = [];
		}
		if (activeTab() && activeTab().kind === 'files') renderFiles();
	}

	function filesBreadcrumb(dir) {
		const rootLabel = workspaceName();
		const rel = relativeTo(ROOT, dir);
		const segments = rel ? rel.split('/').filter(Boolean) : [];
		const items = [{ label: rootLabel, path: ROOT }];
		let current = ROOT;
		for (const segment of segments) {
			current = normalizePath(current + '/' + segment);
			items.push({ label: segment, path: current });
		}
		return items;
	}

	function renderFiles() {
		const panel = dom.panelFiles;
		if (!panel) return;
		const dir = filesDir();
		const parent = filesParent();
		const crumbs = filesBreadcrumb(dir);
		panel.innerHTML = '';

		const wrap = document.createElement('div');
		wrap.className = 'wk-files';

		const head = document.createElement('div');
		head.className = 'wk-files-head';
		const upButton = document.createElement('button');
		upButton.type = 'button';
		upButton.className = 'wk-round-btn';
		upButton.title = tr('filesUp');
		upButton.setAttribute('aria-label', tr('filesUp'));
		upButton.disabled = !parent;
		upButton.innerHTML = icon('up');
		upButton.addEventListener('click', () => { if (parent) navigateFiles(parent); });
		head.appendChild(upButton);

		const crumbBox = document.createElement('nav');
		crumbBox.className = 'wk-files-breadcrumb';
		crumbBox.setAttribute('aria-label', tr('filesRootCrumb'));
		crumbs.forEach((crumb, index) => {
			if (index > 0) {
				const sep = document.createElement('span');
				sep.className = 'wk-files-crumb-sep';
				sep.textContent = '/';
				crumbBox.appendChild(sep);
			}
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'wk-files-crumb' + (index === crumbs.length - 1 ? ' is-current' : '');
			button.textContent = crumb.label;
			button.title = toNativePath(crumb.path);
			button.addEventListener('click', () => navigateFiles(crumb.path));
			crumbBox.appendChild(button);
		});
		head.appendChild(crumbBox);

		const refreshButton = document.createElement('button');
		refreshButton.type = 'button';
		refreshButton.className = 'wk-round-btn';
		refreshButton.title = tr('filesRefresh');
		refreshButton.setAttribute('aria-label', tr('filesRefresh'));
		refreshButton.innerHTML = icon('refresh');
		refreshButton.addEventListener('click', () => { void loadFiles(filesDir()); });
		head.appendChild(refreshButton);
		wrap.appendChild(head);

		const tools = document.createElement('div');
		tools.className = 'wk-files-tools';
		const filterInput = document.createElement('input');
		filterInput.type = 'search';
		filterInput.className = 'wk-files-filter';
		filterInput.placeholder = tr('filesFilterPlaceholder');
		filterInput.setAttribute('aria-label', tr('filesFilterPlaceholder'));
		filterInput.value = files.filter;
		filterInput.addEventListener('input', () => { files.filter = filterInput.value; applyFilesFilter(); });
		tools.appendChild(filterInput);
		const workspaceBtn = document.createElement('button');
		workspaceBtn.type = 'button';
		workspaceBtn.className = 'wk-chip-btn';
		workspaceBtn.innerHTML = icon('workspace') + '<span></span>';
		const atRoot = compareKey(filesDir()) === compareKey(ROOT);
		workspaceBtn.querySelector('span').textContent = tr(atRoot ? 'openWorkspace' : 'useWorkspace');
		workspaceBtn.addEventListener('click', () => atRoot ? chooseWorkspace(ROOT) : switchWorkspace(filesDir()));
		tools.appendChild(workspaceBtn);
		const subtreeBtn = document.createElement('button');
		subtreeBtn.type = 'button';
		subtreeBtn.className = 'wk-chip-btn';
		subtreeBtn.innerHTML = icon('subtree') + '<span></span>';
		subtreeBtn.querySelector('span').textContent = tr('filesSubtree');
		subtreeBtn.addEventListener('click', () => openSubtreeTab(filesDir()));
		tools.appendChild(subtreeBtn);
		const compareBtn = document.createElement('button');
		compareBtn.type = 'button';
		compareBtn.className = 'wk-chip-btn';
		compareBtn.innerHTML = icon('compare') + '<span></span>';
		compareBtn.querySelector('span').textContent = tr('filesCompare');
		compareBtn.addEventListener('click', () => openCompareFor(filesDir()));
		tools.appendChild(compareBtn);
		const convertBtn = document.createElement('button');
		convertBtn.type = 'button';
		convertBtn.className = 'wk-chip-btn';
		convertBtn.innerHTML = icon('convert') + '<span></span>';
		convertBtn.querySelector('span').textContent = conversionLabel(filesDir(), true, LANG);
		convertBtn.addEventListener('click', () => openFileTab(filesDir(), 'convert'));
		tools.appendChild(convertBtn);
		wrap.appendChild(tools);

		const note = document.createElement('div');
		note.className = 'wk-note wk-files-note';
		note.innerHTML = icon('info') + '<span></span>';
		note.querySelector('span').textContent = tr('filesNote');
		wrap.appendChild(note);

		const columns = document.createElement('div');
		columns.className = 'wk-files-columns';
		columns.innerHTML = '<span></span><span></span><span></span><span></span>';
		const colNames = [tr('filesColName'), tr('filesColSize'), tr('filesColModified'), ''];
		columns.querySelectorAll('span').forEach((span, index) => { span.textContent = colNames[index] || ''; });
		wrap.appendChild(columns);

		const list = document.createElement('div');
		list.className = 'wk-files-list';
		list.id = 'wk-files-list';
		list.setAttribute('role', 'list');

		if (files.loading) {
			const stateEl = document.createElement('div');
			stateEl.className = 'wk-state';
			stateEl.innerHTML = '<span class="wk-spinner wk-spinner-dark" aria-hidden="true"></span><span></span>';
			stateEl.querySelector('span:last-child').textContent = tr('loading');
			list.appendChild(stateEl);
		} else if (files.error) {
			const stateEl = document.createElement('div');
			stateEl.className = 'wk-state wk-state-error';
			stateEl.innerHTML = icon('warning') + '<div class="wk-state-title"></div><div class="wk-state-detail"></div><div class="wk-state-actions"></div>';
			stateEl.querySelector('.wk-state-title').textContent = tr('filesReadFailed');
			stateEl.querySelector('.wk-state-detail').textContent = files.error;
			const retry = document.createElement('button');
			retry.type = 'button';
			retry.className = 'wk-btn wk-btn-primary';
			retry.textContent = tr('filesRetry');
			retry.addEventListener('click', () => { void loadFiles(filesDir()); });
			stateEl.querySelector('.wk-state-actions').appendChild(retry);
			list.appendChild(stateEl);
		} else if (!files.entries.length) {
			const stateEl = document.createElement('div');
			stateEl.className = 'wk-state';
			stateEl.innerHTML = icon('folder') + '<div class="wk-state-title"></div>';
			stateEl.querySelector('.wk-state-title').textContent = tr('filesEmpty');
			list.appendChild(stateEl);
		} else {
			for (const entry of files.entries) {
				const row = document.createElement('div');
				row.className = 'wk-file-row' + (entry.isDirectory ? ' is-dir' : ' is-file');
				row.setAttribute('role', 'listitem');
				row.dataset.path = entry.path;
				row.dataset.name = String(entry.name || basename(entry.path)).toLowerCase();

				const iconHost = document.createElement('span');
				iconHost.className = 'wk-file-icon ' + (entry.isDirectory ? 'dir' : 'file');
				iconHost.innerHTML = icon(entry.isDirectory ? 'folder' : 'file');
				row.appendChild(iconHost);

				const nameButton = document.createElement('button');
				nameButton.type = 'button';
				nameButton.className = 'wk-file-name';
				nameButton.textContent = entry.name || basename(entry.path);
				nameButton.title = toNativePath(entry.path);
				nameButton.addEventListener('click', () => {
					if (entry.isDirectory) navigateFiles(entry.path);
					else openFileTab(entry.path);
				});
				row.appendChild(nameButton);

				const size = document.createElement('span');
				size.className = 'wk-file-size';
				size.textContent = entry.isDirectory ? '—' : formatBytes(entry.size);
				row.appendChild(size);

				const mtime = document.createElement('span');
				mtime.className = 'wk-file-mtime';
				mtime.textContent = formatTime(entry.mtimeMs);
				row.appendChild(mtime);

				const more = document.createElement('button');
				more.type = 'button';
				more.className = 'wk-file-more';
				more.title = tr('openRowMore');
				more.setAttribute('aria-label', tr('openRowMore'));
				more.innerHTML = icon('more');
				more.addEventListener('click', event => { event.stopPropagation(); openFileRowMenu(entry); });
				row.appendChild(more);

				row.addEventListener('contextmenu', event => { event.preventDefault(); openFileRowMenu(entry); });
				list.appendChild(row);
			}
		}
		wrap.appendChild(list);
		panel.appendChild(wrap);
		applyFilesFilter();
	}

	function applyFilesFilter() {
		const list = document.getElementById('wk-files-list');
		if (!list) return;
		const query = String(files.filter || '').trim().toLowerCase();
		list.querySelectorAll('.wk-file-row').forEach(row => {
			const name = row.dataset.name || '';
			row.hidden = Boolean(query) && name.indexOf(query) === -1;
		});
	}

	function terminalMenuItems(path) {
		if (IS_WIN) {
			return [
				{ icon: 'console', label: tr('rowSystemCmd'), onClick: () => { void openSystemTerminal(path, 'windows-cmd'); } },
				{ icon: 'console', label: tr('rowSystemPowerShell'), onClick: () => { void openSystemTerminal(path, 'windows-powershell'); } },
				{ icon: 'console', label: tr('rowSystemCmdAdmin'), onClick: () => { void openSystemTerminal(path, 'windows-cmd-admin'); } },
				{ icon: 'console', label: tr('rowSystemPowerShellAdmin'), onClick: () => { void openSystemTerminal(path, 'windows-powershell-admin'); } },
			];
		}
		return [{ icon: 'console', label: tr('rowSystemLinux'), onClick: () => { void openSystemTerminal(path, 'linux-terminal'); } }];
	}

	function openFileRowMenu(entry) {
		if (!entry) return;
		const path = entry.path;
		const items = [];
		if (entry.isDirectory) {
			items.push({ icon: 'folder', label: tr('openRowTitle'), onClick: () => navigateFiles(path) });
			items.push({ icon: 'workspace', label: tr('useWorkspace'), onClick: () => switchWorkspace(path) });
			items.push({ icon: 'subtree', label: tr('openRowTree'), onClick: () => openSubtreeTab(path) });
			items.push({ icon: 'compare', label: tr('openRowCompare'), onClick: () => openCompareFor(path) });
			items.push({ icon: 'copy', label: tr('openRowCopy'), onClick: () => { void copyPath(path); } });
			items.push({ icon: 'external', label: tr('openRowSystem'), onClick: () => { void openSystemExplorer(path); } });
			for (const item of terminalMenuItems(path)) items.push(item);
		} else {
			items.push({ icon: 'file', label: tr('openRowTitle'), badge: viewerName(path), onClick: () => openFileTab(path) });
			items.push({ icon: 'copy', label: tr('openRowCopy'), onClick: () => { void copyPath(path); } });
			items.push({ icon: 'external', label: tr('openRowSystem'), onClick: () => { void openSystemExplorer(dirname(path)); } });
		}
		addConversionItem(items, entry, LANG, openFileTab);
		openSheetItems(entry.name || basename(path), toNativePath(path), items);
	}

	/* -------------------------------------------------------------- 设置 */

	function renderSettings() {
		const panel = dom.panelSettings;
		if (!panel) return;
		panel.innerHTML = '';
		const wrap = document.createElement('div');
		wrap.className = 'wk-settings';

		const heading = document.createElement('div');
		heading.className = 'wk-page-heading';
		heading.innerHTML = `<h1>${esc(tr('settingsTitle'))}</h1><p>${esc(tr('settingsIntro'))}</p>`;
		wrap.appendChild(heading);

		// language
		const langCard = document.createElement('section');
		langCard.className = 'wk-card';
		langCard.innerHTML = `<h2 class="wk-card-title">${icon('info')}<span>${esc(tr('languageTitle'))}</span></h2><p class="wk-card-desc">${esc(tr('languageDesc'))}</p>`;
		const langSeg = document.createElement('div');
		langSeg.className = 'wk-segments';
		langSeg.setAttribute('role', 'group');
		for (const [code, key] of [['zh-CN', 'languageZh'], ['en', 'languageEn'], ['es', 'languageEs']]) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'wk-segment' + (LANG === code ? ' is-active' : '');
			button.dataset.lang = code;
			button.setAttribute('aria-pressed', LANG === code ? 'true' : 'false');
			button.textContent = tr(key);
			button.addEventListener('click', () => changeLanguage(code));
			langSeg.appendChild(button);
		}
		langCard.appendChild(langSeg);
		wrap.appendChild(langCard);

		// appearance
		const themeCard = document.createElement('section');
		themeCard.className = 'wk-card';
		themeCard.innerHTML = `<h2 class="wk-card-title">${icon('image')}<span>${esc(tr('appearanceTitle'))}</span></h2><p class="wk-card-desc">${esc(tr('appearanceDesc'))}</p>`;
		const themeSeg = document.createElement('div');
		themeSeg.className = 'wk-segments';
		themeSeg.setAttribute('role', 'group');
		for (const [mode, key] of [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']]) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'wk-segment' + (themeMode === mode ? ' is-active' : '');
			button.dataset.themeMode = mode;
			button.setAttribute('aria-pressed', themeMode === mode ? 'true' : 'false');
			button.textContent = tr(key);
			button.addEventListener('click', () => setThemeMode(mode));
			themeSeg.appendChild(button);
		}
		themeCard.appendChild(themeSeg);
		wrap.appendChild(themeCard);

		// workspace
		const wsCard = document.createElement('section');
		wsCard.className = 'wk-card';
		wsCard.innerHTML = `<h2 class="wk-card-title">${icon('workspace')}<span>${esc(tr('workspaceTitle'))}</span></h2>`
			+ `<div class="wk-ws-current"><div class="wk-ws-current-name">${esc(workspaceName())}</div><div class="wk-ws-current-path">${esc(toNativePath(ROOT))}</div></div>`
			+ `<p class="wk-card-desc">${esc(tr('workspaceDesc'))}</p>`
			+ `<div class="wk-ws-access"><span>${esc(tr('allowedRootsLine'))}</span><b>${esc(tr('allowedRootsCount', { count: ALLOWED_ROOTS.length }))}</b></div>`;
		const rootsList = document.createElement('div');
		rootsList.className = 'wk-roots-list';
		for (const root of ALLOWED_ROOTS) {
			const row = document.createElement('div');
			row.className = 'wk-roots-row';
			row.innerHTML = icon('workspace') + '<span></span>';
			row.querySelector('span').textContent = toNativePath(root);
			row.title = toNativePath(root);
			rootsList.appendChild(row);
		}
		wsCard.appendChild(rootsList);
		const wsActions = document.createElement('div');
		wsActions.className = 'wk-actions-row';
		const chooseBtn = document.createElement('button');
		chooseBtn.type = 'button';
		chooseBtn.className = 'wk-btn wk-btn-primary';
		chooseBtn.textContent = tr('openWorkspace');
		chooseBtn.addEventListener('click', () => chooseWorkspace(ROOT));
		wsActions.appendChild(chooseBtn);
		const copyBtn = document.createElement('button');
		copyBtn.type = 'button';
		copyBtn.className = 'wk-btn';
		copyBtn.innerHTML = icon('copy') + '<span></span>';
		copyBtn.querySelector('span').textContent = tr('copyRootPath');
		copyBtn.addEventListener('click', () => { void copyPath(ROOT); });
		wsActions.appendChild(copyBtn);
		const filesBtn = document.createElement('button');
		filesBtn.type = 'button';
		filesBtn.className = 'wk-btn';
		filesBtn.innerHTML = icon('files') + '<span></span>';
		filesBtn.querySelector('span').textContent = tr('openFilesAction');
		filesBtn.addEventListener('click', () => selectTab('files'));
		wsActions.appendChild(filesBtn);
		wsCard.appendChild(wsActions);
		wrap.appendChild(wsCard);

		// capabilities
		const capCard = document.createElement('section');
		capCard.className = 'wk-card';
		capCard.innerHTML = `<h2 class="wk-card-title">${icon('check')}<span>${esc(tr('capabilitiesTitle'))}</span></h2>`
			+ `<p class="wk-card-desc">${esc(tr('capabilitiesDesc'))}</p>`
			+ `<div class="wk-cap-block is-available"><h3>${esc(tr('availableTitle'))}</h3><ul>${['cap1', 'cap2', 'cap3', 'cap4'].map(key => `<li>${esc(tr(key))}</li>`).join('')}</ul></div>`
			+ `<div class="wk-cap-block is-limited"><h3>${esc(tr('limitedTitle'))}</h3><ul>${['lim1', 'lim2', 'lim3', 'lim4', 'lim5', 'lim6'].map(key => `<li>${esc(tr(key))}</li>`).join('')}</ul></div>`;
		wrap.appendChild(capCard);

		// about
		const aboutCard = document.createElement('section');
		aboutCard.className = 'wk-card';
		aboutCard.innerHTML = `<h2 class="wk-card-title">${icon('info')}<span>${esc(tr('aboutTitle'))}</span></h2>`
			+ `<dl class="wk-about-grid">`
			+ `<dt>${esc(tr('aboutWispkit'))}</dt><dd>${esc(VERSION)}</dd>`
			+ `<dt>${esc(tr('aboutNode'))}</dt><dd>${esc(NODE_VERSION || '—')}</dd>`
			+ `<dt>${esc(tr('aboutHost'))}</dt><dd>${esc(tr('aboutHostDesktop'))}</dd>`
			+ `<dt>${esc(tr('aboutWorkspace'))}</dt><dd>${esc(toNativePath(ROOT))}</dd>`
			+ `</dl>`
			+ `<div class="wk-actions-row">`;
		aboutCard.innerHTML += `</div>`;
		const aboutActions = aboutCard.querySelector('.wk-actions-row');
		const explorerBtn = document.createElement('button');
		explorerBtn.type = 'button';
		explorerBtn.className = 'wk-btn';
		explorerBtn.innerHTML = icon('explorer') + '<span></span>';
		explorerBtn.querySelector('span').textContent = tr('aboutOpenExplorer');
		explorerBtn.addEventListener('click', () => selectTab('explorer'));
		aboutActions.appendChild(explorerBtn);
		const aboutBtn = document.createElement('button');
		aboutBtn.type = 'button';
		aboutBtn.className = 'wk-btn';
		aboutBtn.innerHTML = icon('info') + '<span></span>';
		aboutBtn.querySelector('span').textContent = tr('aboutTitle');
		aboutBtn.addEventListener('click', openAboutSheet);
		aboutActions.appendChild(aboutBtn);
		wrap.appendChild(aboutCard);

		panel.appendChild(wrap);
	}

	async function workspaceDirectory(path) {
		const query = new URLSearchParams({ path, root: ROOT });
		const response = await fetch('/api/tree?' + query, { cache: 'no-store' });
		const data = await response.json();
		if (!response.ok || !data.path || !isAllowedPath(data.path)) throw new Error(data.error || tr('allowedRootsNote'));
		return data;
	}

	async function switchWorkspace(path) {
		try {
			const next = normalizePath((await workspaceDirectory(path)).path);
			if (compareKey(next) === compareKey(ROOT)) { selectTab('files'); navigateFiles(ROOT); return; }
			for (const frame of frames.values()) {
				if (frame.contentWindow?.__wispkitBusy) { showToast(tr('workspaceBusy'), 'error'); return; }
			}
			for (const frame of frames.values()) if (!canDiscard(frame, LANG)) return;
			saveState();
			const url = new URL('/', location.origin);
			url.searchParams.set('root', next);
			url.searchParams.set('lang', LANG);
			if (themeMode !== 'auto') url.searchParams.set('theme', themeMode);
			location.assign(url.href);
		} catch (error) { showToast(error.message, 'error'); }
	}

	async function chooseWorkspace(path) {
		const list = document.createElement('div');
		list.className = 'wk-sheet-list';
		list.textContent = tr('loading');
		openSheetNode(tr('openWorkspace'), list, { description: toNativePath(path) });
		try {
			const data = await workspaceDirectory(path);
			if (!list.isConnected) return;
			const dir = normalizePath(data.path);
			const parent = dirname(dir);
			list.replaceChildren();
			list.appendChild(sheetItem({ icon: 'check', label: tr('useWorkspace'), desc: toNativePath(dir), onClick: () => switchWorkspace(dir) }));
			if (isAllowedPath(parent) && compareKey(parent) !== compareKey(dir)) {
				list.appendChild(sheetItem({ icon: 'up', label: tr('parentFolder'), onClick: () => chooseWorkspace(parent) }));
			}
			for (const item of data.entries) {
				if (!item.isDirectory || ['.wispkit', '.WispkitView', '.git'].includes(item.name)) continue;
				list.appendChild(sheetItem({ icon: 'folder', label: item.name, onClick: () => chooseWorkspace(item.path) }));
			}
		} catch (error) { list.textContent = error.message; }
	}

	function openWorkspaceSheet() {
		const items = [
			{ icon: 'check', label: workspaceName(), desc: toNativePath(ROOT), badge: tr('currentBadge') },
			{ icon: 'folder', label: tr('openWorkspace'), onClick: () => chooseWorkspace(ROOT) },
			{ section: tr('allowedRootsTitle') },
		];
		for (const root of ALLOWED_ROOTS) {
			items.push({
				icon: 'workspace',
				label: basename(root) || root,
				desc: toNativePath(root),
				badge: compareKey(root) === compareKey(ROOT) ? tr('currentBadge') : '',
				onClick: () => chooseWorkspace(root),
			});
		}
		items.push({ icon: 'copy', label: tr('copyRootPath'), onClick: () => { void copyPath(ROOT); } });
		openSheetItems(tr('workspaceSheetTitle'), tr('allowedRootsNote'), items);
	}

	function openAboutSheet() {
		const wrap = document.createElement('div');
		wrap.className = 'wk-about';
		const lines = [
			`${tr('aboutWispkit')} ${VERSION}`,
			`${tr('aboutNode')} ${NODE_VERSION || '—'}`,
			`${tr('aboutHost')}: ${tr('aboutHostDesktop')}`,
			`${tr('aboutWorkspace')}: ${toNativePath(ROOT)}`,
		];
		const paragraph = document.createElement('p');
		paragraph.className = 'wk-about-lines';
		paragraph.textContent = lines.join('\n');
		const security = document.createElement('p');
		security.className = 'wk-about-security';
		security.textContent = tr('aboutSecurity');
		const actions = document.createElement('div');
		actions.className = 'wk-actions-row';
		const explorerBtn = document.createElement('button');
		explorerBtn.type = 'button';
		explorerBtn.className = 'wk-btn wk-btn-primary';
		explorerBtn.innerHTML = icon('explorer') + '<span></span>';
		explorerBtn.querySelector('span').textContent = tr('aboutOpenExplorer');
		explorerBtn.addEventListener('click', () => { closeSheet(); selectTab('explorer'); });
		actions.appendChild(explorerBtn);
		const closeBtn = document.createElement('button');
		closeBtn.type = 'button';
		closeBtn.className = 'wk-btn';
		closeBtn.textContent = tr('close');
		closeBtn.addEventListener('click', closeSheet);
		actions.appendChild(closeBtn);
		wrap.appendChild(paragraph);
		wrap.appendChild(security);
		wrap.appendChild(actions);
		openSheetNode(tr('aboutTitle'), wrap);
	}

	/* ----------------------------------------------------- 资源管理器面板 */

	let rm = null;

	function mountResourceManager() {
		if (rm || !dom.panelExplorer || !window.WispkitResourceManager) return;
		rm = window.WispkitResourceManager.mount(dom.panelExplorer, {
			lang: LANG,
			root: ROOT,
			allowedRoots: ALLOWED_ROOTS,
			platform: PLATFORM,
			android: false,
			capabilities: { systemExplorer: true, systemTerminal: true, builtinTerminal: false },
			callbacks: {
				openFolder: path => openSubtreeTab(path),
				openWorkspace: path => switchWorkspace(path),
				workspaceLabel: tr('useWorkspace'),
				openConvert: path => openFileTab(path, 'convert'),
				openCompare: path => openCompareFor(path),
				openFile: path => openFileTab(path),
				copyPath: path => copyPath(path),
				openSystemExplorer: path => openSystemExplorer(path),
				openSystemTerminal: (path, kind) => openSystemTerminal(path, kind),
				openBuiltinTerminal: () => {},
				onToast: (message, kind) => showToast(message, kind),
			},
		});
	}

	/* ----------------------------------------------------------- 主渲染 */

	function applyActiveTab() {
		const active = activeTab();
		const kind = active ? active.kind : 'explorer';
		const builtin = { explorer: dom.panelExplorer, files: dom.panelFiles, settings: dom.panelSettings };
		for (const key of Object.keys(builtin)) {
			const panel = builtin[key];
			if (panel) panel.classList.toggle('is-active', kind === key);
		}
		for (const [id, frame] of frames.entries()) {
			frame.classList.toggle('is-active', Boolean(active && id === active.id));
		}
		if (active && (active.kind === 'file' || active.kind === 'subtree' || active.kind === 'compare')) {
			const frame = ensureFrame(active);
			frame.classList.add('is-active');
		}
		if (kind === 'explorer') {
			mountResourceManager();
			if (rm) rm.activate();
		} else if (kind === 'files') {
			if (files.dir !== filesDir()) {
				files.dir = filesDir();
				files.loading = true;
				files.error = null;
				files.entries = [];
				void loadFiles(files.dir);
			}
			renderFiles();
		} else if (kind === 'settings') {
			renderSettings();
		}
		if (active) document.title = 'Wispkit · ' + titleFor(active);
	}

	function renderAll() {
		if (dom.workspaceName) dom.workspaceName.textContent = workspaceName();
		renderTabs();
		applyActiveTab();
		saveState();
	}

	/* ------------------------------------------------------- 事件 / 启动 */

	function wireEvents() {
		if (dom.workspaceChip) dom.workspaceChip.addEventListener('click', openWorkspaceSheet);
		if (dom.drawerBtn) dom.drawerBtn.addEventListener('click', () => { if (drawerOpen) closeDrawer(); else openDrawer(); });
		if (dom.drawerClose) dom.drawerClose.addEventListener('click', closeDrawer);
		if (dom.drawerScrim) dom.drawerScrim.addEventListener('click', closeDrawer);
		if (dom.drawerWs) dom.drawerWs.addEventListener('click', () => { closeDrawer(); openWorkspaceSheet(); });
		if (dom.drawerNewTab) dom.drawerNewTab.addEventListener('click', () => { closeDrawer(); selectTab('files'); });
		if ($('wk-sheet-scrim')) $('wk-sheet-scrim').addEventListener('click', closeSheet);
		if ($('wk-sheet-close')) $('wk-sheet-close').addEventListener('click', closeSheet);
		const themeBtn = $('wk-theme-btn');
		if (themeBtn) themeBtn.addEventListener('click', () => setThemeMode(effectiveTheme() === 'dark' ? 'light' : 'dark'));
		const reloadBtn = $('wk-reload-btn');
		if (reloadBtn) reloadBtn.addEventListener('click', reloadActive);
		document.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				if (sheetOpen) { event.preventDefault(); closeSheet(); }
				else if (drawerOpen) { event.preventDefault(); closeDrawer(); }
			}
		});
		if (wideQuery) {
			const onWideChange = () => { if (isDocked()) drawerOpen = false; syncDrawer(); };
			if (typeof wideQuery.addEventListener === 'function') wideQuery.addEventListener('change', onWideChange);
			else if (typeof wideQuery.addListener === 'function') wideQuery.addListener(onWideChange);
		}
		if (dom.drawerBtn) {
			dom.drawerBtn.title = tr('navAria');
			dom.drawerBtn.setAttribute('aria-label', tr('navAria'));
		}
		if (dom.drawerClose) {
			dom.drawerClose.title = tr('drawerClose');
			dom.drawerClose.setAttribute('aria-label', tr('drawerClose'));
		}
		if (dom.drawer) dom.drawer.setAttribute('aria-label', tr('drawerTabs') + ' / ' + tr('drawerOpenGroup'));
		if (dom.workspaceChip) {
			dom.workspaceChip.title = tr('workspaceAria') + ' · ' + toNativePath(ROOT);
			dom.workspaceChip.setAttribute('aria-label', tr('workspaceAria') + ': ' + workspaceName());
		}
		const tabsHeading = $('wk-drawer-sec-tabs');
		if (tabsHeading) tabsHeading.textContent = tr('drawerTabs');
		const newTabLabel = $('wk-drawer-new-tab-label');
		if (newTabLabel) newTabLabel.textContent = tr('drawerNewTab');
		const reloadBtnEl = $('wk-reload-btn');
		if (reloadBtnEl) { reloadBtnEl.title = tr('reloadTab'); reloadBtnEl.setAttribute('aria-label', tr('reloadTab')); }
	}

	function init() {
		document.documentElement.lang = LANG;
		applyTheme();
		wireEvents();
		syncDrawer();
		renderAll();
		saveState();
		if (window.WispkitResourceManager) mountResourceManager();
	}

	// Test hook for automated browser acceptance (not used by production UI).
	window.__wispkitDesktopShellTest = {
		getState: () => JSON.parse(JSON.stringify({ activeTabId: state.activeTabId, tabs: state.tabs, fileDir: filesDir(), themeMode, effectiveTheme: effectiveTheme() })),
		getResourceManager: () => (rm && typeof rm.getState === 'function' ? rm.getState() : null),
		openFileTab,
		openSubtreeTab,
		openCapability,
		selectTab,
		reloadActive,
		getFiles: () => ({ dir: files.dir, loading: files.loading, error: files.error, entries: files.entries.map(entry => ({ name: entry.name, path: entry.path, isDirectory: entry.isDirectory })) }),
	};

	init();
})();
