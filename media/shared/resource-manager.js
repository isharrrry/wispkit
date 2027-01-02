import { conversionLabel } from './integration-menu.js';

/**
 * Wispkit 资源管理器（共享网页版模块）
 *
 * 为独立 Web shell（`/`）与 Android WebView 多标签壳（`/app`）提供同一个
 * 「自定义资源管理 + 存储器」面板，对齐 VS Code 的 wispkit.resourceTree 与
 * wispkit.storage 两个视图。
 *
 * 用法：
 *   const instance = window.WispkitResourceManager.mount(container, options)
 *   instance.setRoot(root) / setAllowedRoots(roots) / activate() / refresh()
 *   instance.setTab('resources' | 'storage') / getState() / destroy()
 *
 * 约束：
 *   - 所有用户数据（节点名、路径、设备名、说明等）只用 textContent / createElement 写入，
 *     不使用 innerHTML；图标全部由 createElementNS 构造。
 *   - 所有请求都是同源 fetch（credentials: 'same-origin'）。
 *   - 不依赖任何框架；样式在 media/resource-manager.css，颜色全部走 --wk-* 变量。
 */
(function () {
	'use strict';

	if (typeof window === 'undefined' || typeof document === 'undefined') {
		return;
	}

	var SVG_NS = 'http://www.w3.org/2000/svg';
	var DEFAULT_LANG = 'zh-CN';
	var DOWNLOAD_NAME = 'resource-tree.json';
	var NOTICE_LIFETIME_OK = 5000;
	var NOTICE_LIFETIME_ERROR = 9000;

	/* ─────────────────────────────────────────────────────────────── i18n */

	var MESSAGES = {
		'zh-CN': {
			panelTitle: 'Wispkit 资源管理器',
			panelSubtitle: '自定义资源树与系统存储器',
			tabsAria: '资源管理器视图',
			tabResources: '自定义资源管理',
			tabStorage: '存储器',
			workspace: '当前工作区',
			noWorkspace: '未打开工作区',
			treeFile: '资源树 JSON',
			loading: '加载中…',
			retry: '重试',
			cancel: '取消',
			confirm: '确定',
			close: '关闭',
			dismiss: '关闭提示',
			name: '名称',
			newGroup: '新建虚拟组',
			addFolder: '添加文件夹',
			refresh: '刷新',
			compare: '对比浏览',
			export: '导出',
			import: '导入',
			openJson: '打开 JSON',
			refreshStorage: '刷新存储器',
			toolbarAria: '资源树操作',
			noRootSuffix: '（请先打开工作区）',
			treeCardTitle: '资源树',
			nodeCount: '{count} 个节点',
			treeAria: '自定义资源树',
			treeEmptyTitle: '资源树为空',
			treeEmptyHint: '点击「新建虚拟组」或「添加文件夹」开始整理常用文件夹。',
			noRootTitle: '请先打开一个工作区',
			noRootHint: '打开工作区后即可管理自定义资源树和存储器。',
			groupNotBrowsable: '虚拟分组仅用于命名归类，不能直接浏览',
			groupDesc: '{count} 项',
			groupTooltipType: '类型：虚拟分组（仅用于命名归类）',
			folderTooltipType: '类型：文件夹',
			tooltipPath: '路径：{path}',
			tooltipChildren: '子项：{count}',
			rowMoreAria: '节点操作',
			rowMoreTitle: '节点操作（{path}）',
			expandNode: '展开',
			collapseNode: '折叠',
			rootDrop: '拖到此处移动到根目录',
			rootDropActive: '松开以移动到根目录',
			addGroupSuccess: '已新建虚拟组「{name}」',
			addFolderSuccess: '已添加文件夹「{name}」',
			renameSuccess: '已重命名为「{name}」',
			removeSuccess: '已删除「{name}」',
			moved: '已移动「{name}」',
			movedUp: '已上移「{name}」',
			movedDown: '已下移「{name}」',
			importSuccess: '已导入资源树（{count} 个节点）',
			importWarnings: '导入警告：{detail}',
			importSuccessWarnings: '已导入资源树（{count} 个节点）。导入警告：{detail}',
			exportSuccess: '已导出资源树（resource-tree.json）',
			exportFailed: '导出失败：{detail}',
			openJsonSuccess: '已打开资源树 JSON',
			openJsonFallback: '资源树 JSON：{file}',
			openJsonFailed: '打开 JSON 失败：{detail}',
			copied: '已复制路径',
			copyFailed: '复制路径失败',
			copyFailedDetail: '复制路径失败：{detail}',
			invalidName: '名称不能为空',
			invalidPath: '文件夹路径不能为空',
			importRequired: '请选择 JSON 文件或粘贴资源树 JSON',
			operationFailed: '操作失败：{detail}',
			openFailed: '打开失败：{detail}',
			unresolvedPath: '无法解析路径「{path}」；请检查工作区是否匹配。',
			callbackMissing: '当前环境未提供该操作',
			nodeMissing: '节点已不存在，请刷新后重试',
			alreadyTop: '已经在最上方',
			alreadyBottom: '已经在最下方',
			loadTreeFailed: '加载资源树失败',
			loadTreeFailedDetail: '加载资源树失败：{detail}',
			rename: '重命名',
			moveTo: '移动到…',
			moveUp: '上移',
			moveDown: '下移',
			remove: '删除',
			menuAria: '节点操作菜单',
			menuBrowse: '浏览文件夹',
			menuCopy: '复制路径',
			menuExplorer: '在系统资源管理器中打开',
			menuBuiltinTerminal: '在内置终端中打开',
			menuSystemTerminal: '系统终端',
			termCmd: '命令提示符 (cmd)',
			termPowerShell: 'PowerShell',
			termCmdAdmin: '命令提示符 (管理员)',
			termPowerShellAdmin: 'PowerShell (管理员)',
			termLinux: '系统终端',
			dlgNewGroup: '新建虚拟组',
			dlgAddFolder: '添加文件夹',
			dlgRename: '重命名',
			dlgMove: '移动到…',
			dlgDelete: '删除资源树条目',
			dlgImport: '导入资源树',
			newGroupName: '虚拟组名称',
			namePlaceholder: '例如：项目文档',
			folderDisplayName: '显示名称',
			folderNamePlaceholder: '例如：文档',
			folderPath: '文件夹路径',
			folderPathPlaceholder: '绝对路径，或从允许根目录浏览',
			browseDir: '浏览…',
			pickerTitle: '选择文件夹',
			pickerUse: '使用当前目录',
			pickerUp: '上一级',
			pickerEmpty: '此目录下没有子文件夹',
			pickerLoading: '正在读取目录…',
			pickerError: '无法读取目录：{detail}',
			currentDir: '当前目录',
			renameLabel: '新名称',
			moveRoot: '根目录',
			moveHint: '选择目标容器（虚拟组或文件夹）',
			deleteConfirm: '确定从资源树中移除「{name}」及其所有子节点吗？',
			deleteNote: '只移除资源树中的条目，不会删除磁盘上的文件或文件夹。',
			importFile: '选择 JSON 文件',
			importFileHint: '支持 .json 文件',
			importPaste: '或粘贴资源树 JSON',
			importPastePlaceholder: '在此粘贴资源树 JSON 文本…',
			importMode: '导入方式',
			importReplace: '替换当前树',
			importMerge: '合并到当前树',
			importFileChosen: '已选择：{name}',
			deleteSubmit: '删除',
			moveSubmit: '移动',
			importSubmit: '导入',
			storageAria: '存储器',
			storageHint: '仅允许根目录内的挂载点可直接浏览或打开；盘符根（如 D:\\）未加入工作区时相关操作会禁用。',
			storageEmpty: '未检测到存储器',
			storageEmptyHint: '系统没有返回可用的磁盘或挂载点。',
			storageErrorTitle: '无法读取存储器',
			storageLoadFailed: '加载存储器失败：{detail}',
			mountBrowse: '浏览',
			mountCopy: '复制路径',
			mountExplorer: '资源管理器',
			mountTerminal: '终端',
			mountBuiltinTerminal: '内置终端',
			mountActionsAria: '挂载点操作',
			mountNotAllowed: '不在允许根目录内',
			mountOpenTitle: '在系统资源管理器中打开',
			mountTerminalTitle: '在系统终端中打开',
			mountBuiltinTitle: '在内置终端中打开',
			deviceCount: '{count} 个设备',
			mountCount: '{count} 个挂载点',
			storageRefreshed: '存储器已刷新：{count} 个设备',
			storageRefreshFailed: '刷新存储器失败：{detail}',
		},
		en: {
			panelTitle: 'Wispkit Explorer',
			panelSubtitle: 'Custom resource tree and system storage',
			tabsAria: 'Explorer views',
			tabResources: 'Custom resources',
			tabStorage: 'Storage',
			workspace: 'Workspace',
			noWorkspace: 'No workspace open',
			treeFile: 'Resource tree JSON',
			loading: 'Loading…',
			retry: 'Retry',
			cancel: 'Cancel',
			confirm: 'OK',
			close: 'Close',
			dismiss: 'Dismiss notification',
			name: 'Name',
			newGroup: 'New virtual group',
			addFolder: 'Add folder',
			refresh: 'Refresh',
			compare: 'Compare',
			export: 'Export',
			import: 'Import',
			openJson: 'Open JSON',
			refreshStorage: 'Refresh storage',
			toolbarAria: 'Resource tree actions',
			noRootSuffix: ' (open a workspace first)',
			treeCardTitle: 'Resource tree',
			nodeCount: '{count} nodes',
			treeAria: 'Custom resource tree',
			treeEmptyTitle: 'The resource tree is empty',
			treeEmptyHint: 'Click “New virtual group” or “Add folder” to start organizing your folders.',
			noRootTitle: 'Open a workspace first',
			noRootHint: 'Open a workspace to manage the custom resource tree and storage.',
			groupNotBrowsable: 'Virtual groups are only for naming and organizing; they cannot be browsed directly',
			groupDesc: '{count} items',
			groupTooltipType: 'Type: virtual group (naming and organizing only)',
			folderTooltipType: 'Type: folder',
			tooltipPath: 'Path: {path}',
			tooltipChildren: 'Children: {count}',
			rowMoreAria: 'Node actions',
			rowMoreTitle: 'Node actions ({path})',
			expandNode: 'Expand',
			collapseNode: 'Collapse',
			rootDrop: 'Drag a node here to move it to the root',
			rootDropActive: 'Release to move it to the root',
			addGroupSuccess: 'Created virtual group “{name}”',
			addFolderSuccess: 'Added folder “{name}”',
			renameSuccess: 'Renamed to “{name}”',
			removeSuccess: 'Removed “{name}”',
			moved: 'Moved “{name}”',
			movedUp: 'Moved “{name}” up',
			movedDown: 'Moved “{name}” down',
			importSuccess: 'Imported resource tree ({count} nodes)',
			importWarnings: 'Import warnings: {detail}',
			importSuccessWarnings: 'Imported resource tree ({count} nodes). Import warnings: {detail}',
			exportSuccess: 'Exported resource tree (resource-tree.json)',
			exportFailed: 'Export failed: {detail}',
			openJsonSuccess: 'Opened resource tree JSON',
			openJsonFallback: 'Resource tree JSON: {file}',
			openJsonFailed: 'Failed to open JSON: {detail}',
			copied: 'Path copied',
			copyFailed: 'Failed to copy path',
			copyFailedDetail: 'Failed to copy path: {detail}',
			invalidName: 'Name cannot be empty',
			invalidPath: 'Folder path cannot be empty',
			importRequired: 'Choose a JSON file or paste resource tree JSON',
			operationFailed: 'Operation failed: {detail}',
			openFailed: 'Failed to open: {detail}',
			unresolvedPath: 'Cannot resolve the path “{path}”; check that the workspace matches.',
			callbackMissing: 'This action is not available in the current environment',
			nodeMissing: 'The node no longer exists; refresh and try again',
			alreadyTop: 'Already at the top',
			alreadyBottom: 'Already at the bottom',
			loadTreeFailed: 'Failed to load the resource tree',
			loadTreeFailedDetail: 'Failed to load the resource tree: {detail}',
			rename: 'Rename',
			moveTo: 'Move to…',
			moveUp: 'Move up',
			moveDown: 'Move down',
			remove: 'Delete',
			menuAria: 'Node actions menu',
			menuBrowse: 'Browse folder',
			menuCopy: 'Copy path',
			menuExplorer: 'Open in system file explorer',
			menuBuiltinTerminal: 'Open in built-in terminal',
			menuSystemTerminal: 'System terminal',
			termCmd: 'Command Prompt (cmd)',
			termPowerShell: 'PowerShell',
			termCmdAdmin: 'Command Prompt (admin)',
			termPowerShellAdmin: 'PowerShell (admin)',
			termLinux: 'System terminal',
			dlgNewGroup: 'New virtual group',
			dlgAddFolder: 'Add folder',
			dlgRename: 'Rename',
			dlgMove: 'Move to…',
			dlgDelete: 'Remove resource tree entry',
			dlgImport: 'Import resource tree',
			newGroupName: 'Virtual group name',
			namePlaceholder: 'e.g. Project docs',
			folderDisplayName: 'Display name',
			folderNamePlaceholder: 'e.g. Documents',
			folderPath: 'Folder path',
			folderPathPlaceholder: 'Absolute path, or browse from an allowed root',
			browseDir: 'Browse…',
			pickerTitle: 'Choose a folder',
			pickerUse: 'Use current folder',
			pickerUp: 'Parent folder',
			pickerEmpty: 'No subfolders in this folder',
			pickerLoading: 'Reading folder…',
			pickerError: 'Unable to read folder: {detail}',
			currentDir: 'Current folder',
			renameLabel: 'New name',
			moveRoot: 'Root',
			moveHint: 'Choose a destination container (virtual group or folder)',
			deleteConfirm: 'Remove “{name}” and all of its children from the resource tree?',
			deleteNote: 'Only the resource-tree entry is removed; files and folders on disk are not deleted.',
			importFile: 'Choose JSON file',
			importFileHint: 'Supports .json files',
			importPaste: 'Or paste resource tree JSON',
			importPastePlaceholder: 'Paste resource tree JSON text here…',
			importMode: 'Import mode',
			importReplace: 'Replace current tree',
			importMerge: 'Merge into current tree',
			importFileChosen: 'Selected: {name}',
			deleteSubmit: 'Delete',
			moveSubmit: 'Move',
			importSubmit: 'Import',
			storageAria: 'Storage',
			storageHint: 'Only mount points inside an allowed root can be browsed or opened; drive roots (e.g. D:\\) that are not part of the workspace have these actions disabled.',
			storageEmpty: 'No storage devices detected',
			storageEmptyHint: 'The system returned no available disks or mount points.',
			storageErrorTitle: 'Unable to read storage',
			storageLoadFailed: 'Failed to load storage: {detail}',
			mountBrowse: 'Browse',
			mountCopy: 'Copy path',
			mountExplorer: 'Explorer',
			mountTerminal: 'Terminal',
			mountBuiltinTerminal: 'Built-in terminal',
			mountActionsAria: 'Mount point actions',
			mountNotAllowed: 'Outside allowed roots',
			mountOpenTitle: 'Open in system file explorer',
			mountTerminalTitle: 'Open in system terminal',
			mountBuiltinTitle: 'Open in built-in terminal',
			deviceCount: '{count} devices',
			mountCount: '{count} mount points',
			storageRefreshed: 'Storage refreshed: {count} devices',
			storageRefreshFailed: 'Failed to refresh storage: {detail}',
		},
		es: {
			panelTitle: 'Explorador de Wispkit',
			panelSubtitle: 'Árbol de recursos personalizado y almacenamiento del sistema',
			tabsAria: 'Vistas del explorador',
			tabResources: 'Recursos personalizados',
			tabStorage: 'Almacenamiento',
			workspace: 'Espacio de trabajo',
			noWorkspace: 'Ningún espacio de trabajo abierto',
			treeFile: 'JSON del árbol de recursos',
			loading: 'Cargando…',
			retry: 'Reintentar',
			cancel: 'Cancelar',
			confirm: 'Aceptar',
			close: 'Cerrar',
			dismiss: 'Descartar aviso',
			name: 'Nombre',
			newGroup: 'Nuevo grupo virtual',
			addFolder: 'Añadir carpeta',
			refresh: 'Actualizar',
			compare: 'Comparar',
			export: 'Exportar',
			import: 'Importar',
			openJson: 'Abrir JSON',
			refreshStorage: 'Actualizar almacenamiento',
			toolbarAria: 'Acciones del árbol de recursos',
			noRootSuffix: ' (abre primero un espacio de trabajo)',
			treeCardTitle: 'Árbol de recursos',
			nodeCount: '{count} nodos',
			treeAria: 'Árbol de recursos personalizado',
			treeEmptyTitle: 'El árbol de recursos está vacío',
			treeEmptyHint: 'Haz clic en «Nuevo grupo virtual» o «Añadir carpeta» para organizar tus carpetas.',
			noRootTitle: 'Abre primero un espacio de trabajo',
			noRootHint: 'Abre un espacio de trabajo para gestionar el árbol de recursos y el almacenamiento.',
			groupNotBrowsable: 'Los grupos virtuales solo sirven para nombrar y organizar; no se pueden explorar directamente',
			groupDesc: '{count} elementos',
			groupTooltipType: 'Tipo: grupo virtual (solo para nombrar y organizar)',
			folderTooltipType: 'Tipo: carpeta',
			tooltipPath: 'Ruta: {path}',
			tooltipChildren: 'Hijos: {count}',
			rowMoreAria: 'Acciones del nodo',
			rowMoreTitle: 'Acciones del nodo ({path})',
			expandNode: 'Expandir',
			collapseNode: 'Contraer',
			rootDrop: 'Arrastra un nodo aquí para moverlo a la raíz',
			rootDropActive: 'Suelta para moverlo a la raíz',
			addGroupSuccess: 'Grupo virtual creado «{name}»',
			addFolderSuccess: 'Carpeta añadida «{name}»',
			renameSuccess: 'Renombrado a «{name}»',
			removeSuccess: 'Eliminado «{name}»',
			moved: 'Movido «{name}»',
			movedUp: '«{name}» subido',
			movedDown: '«{name}» bajado',
			importSuccess: 'Árbol de recursos importado ({count} nodos)',
			importWarnings: 'Advertencias de importación: {detail}',
			importSuccessWarnings: 'Árbol de recursos importado ({count} nodos). Advertencias de importación: {detail}',
			exportSuccess: 'Árbol de recursos exportado (resource-tree.json)',
			exportFailed: 'Error al exportar: {detail}',
			openJsonSuccess: 'JSON del árbol de recursos abierto',
			openJsonFallback: 'JSON del árbol de recursos: {file}',
			openJsonFailed: 'Error al abrir el JSON: {detail}',
			copied: 'Ruta copiada',
			copyFailed: 'No se pudo copiar la ruta',
			copyFailedDetail: 'No se pudo copiar la ruta: {detail}',
			invalidName: 'El nombre no puede estar vacío',
			invalidPath: 'La ruta de la carpeta no puede estar vacía',
			importRequired: 'Elige un archivo JSON o pega el JSON del árbol de recursos',
			operationFailed: 'Error en la operación: {detail}',
			openFailed: 'Error al abrir: {detail}',
			unresolvedPath: 'No se pudo resolver la ruta «{path}»; comprueba que el espacio de trabajo coincida.',
			callbackMissing: 'Esta acción no está disponible en el entorno actual',
			nodeMissing: 'El nodo ya no existe; actualiza e inténtalo de nuevo',
			alreadyTop: 'Ya está arriba del todo',
			alreadyBottom: 'Ya está abajo del todo',
			loadTreeFailed: 'Error al cargar el árbol de recursos',
			loadTreeFailedDetail: 'Error al cargar el árbol de recursos: {detail}',
			rename: 'Cambiar nombre',
			moveTo: 'Mover a…',
			moveUp: 'Subir',
			moveDown: 'Bajar',
			remove: 'Eliminar',
			menuAria: 'Menú de acciones del nodo',
			menuBrowse: 'Explorar carpeta',
			menuCopy: 'Copiar ruta',
			menuExplorer: 'Abrir en el explorador de archivos del sistema',
			menuBuiltinTerminal: 'Abrir en el terminal integrado',
			menuSystemTerminal: 'Terminal del sistema',
			termCmd: 'Símbolo del sistema (cmd)',
			termPowerShell: 'PowerShell',
			termCmdAdmin: 'Símbolo del sistema (administrador)',
			termPowerShellAdmin: 'PowerShell (administrador)',
			termLinux: 'Terminal del sistema',
			dlgNewGroup: 'Nuevo grupo virtual',
			dlgAddFolder: 'Añadir carpeta',
			dlgRename: 'Cambiar nombre',
			dlgMove: 'Mover a…',
			dlgDelete: 'Eliminar entrada del árbol de recursos',
			dlgImport: 'Importar árbol de recursos',
			newGroupName: 'Nombre del grupo virtual',
			namePlaceholder: 'p. ej. Documentación del proyecto',
			folderDisplayName: 'Nombre visible',
			folderNamePlaceholder: 'p. ej. Documentos',
			folderPath: 'Ruta de la carpeta',
			folderPathPlaceholder: 'Ruta absoluta o examina desde una raíz permitida',
			browseDir: 'Examinar…',
			pickerTitle: 'Elegir carpeta',
			pickerUse: 'Usar carpeta actual',
			pickerUp: 'Carpeta superior',
			pickerEmpty: 'No hay subcarpetas aquí',
			pickerLoading: 'Leyendo carpeta…',
			pickerError: 'No se pudo leer la carpeta: {detail}',
			currentDir: 'Carpeta actual',
			renameLabel: 'Nuevo nombre',
			moveRoot: 'Raíz',
			moveHint: 'Elige el grupo o la carpeta de destino',
			deleteConfirm: '¿Eliminar «{name}» y todos sus hijos del árbol de recursos?',
			deleteNote: 'Solo se elimina la entrada del árbol de recursos; los archivos y carpetas del disco no se borran.',
			importFile: 'Elegir archivo JSON',
			importFileHint: 'Admite archivos .json',
			importPaste: 'O pega el JSON del árbol de recursos',
			importPastePlaceholder: 'Pega aquí el texto JSON del árbol de recursos…',
			importMode: 'Modo de importación',
			importReplace: 'Reemplazar el árbol actual',
			importMerge: 'Combinar con el árbol actual',
			importFileChosen: 'Archivo elegido: {name}',
			deleteSubmit: 'Eliminar',
			moveSubmit: 'Mover',
			importSubmit: 'Importar',
			storageAria: 'Almacenamiento',
			storageHint: 'Solo los puntos de montaje dentro de una raíz permitida se pueden explorar o abrir; las raíces de unidad (p. ej. D:\\) que no forman parte del espacio de trabajo tienen estas acciones desactivadas.',
			storageEmpty: 'No se detectaron dispositivos de almacenamiento',
			storageEmptyHint: 'El sistema no devolvió discos ni puntos de montaje disponibles.',
			storageErrorTitle: 'No se pudo leer el almacenamiento',
			storageLoadFailed: 'Error al cargar el almacenamiento: {detail}',
			mountBrowse: 'Explorar',
			mountCopy: 'Copiar ruta',
			mountExplorer: 'Explorador',
			mountTerminal: 'Terminal',
			mountBuiltinTerminal: 'Terminal integrado',
			mountActionsAria: 'Acciones del punto de montaje',
			mountNotAllowed: 'Fuera de las raíces permitidas',
			mountOpenTitle: 'Abrir en el explorador de archivos del sistema',
			mountTerminalTitle: 'Abrir en el terminal del sistema',
			mountBuiltinTitle: 'Abrir en el terminal integrado',
			deviceCount: '{count} dispositivos',
			mountCount: '{count} puntos de montaje',
			storageRefreshed: 'Almacenamiento actualizado: {count} dispositivos',
			storageRefreshFailed: 'Error al actualizar el almacenamiento: {detail}',
		},
	};

	function normalizeLang(value) {
		var raw = String(value == null ? '' : value).trim().toLowerCase().replace(/_/g, '-');
		if (!raw) {
			return DEFAULT_LANG;
		}
		if (raw === 'zh' || raw === 'zh-cn' || raw === 'zh-hans' || raw.indexOf('zh-') === 0) {
			return 'zh-CN';
		}
		if (raw === 'es' || raw.indexOf('es-') === 0) {
			return 'es';
		}
		if (raw === 'en' || raw.indexOf('en-') === 0) {
			return 'en';
		}
		return DEFAULT_LANG;
	}

	function translate(lang, key, vars) {
		var table = MESSAGES[lang] || MESSAGES[DEFAULT_LANG];
		var value = table[key];
		if (value == null) {
			value = MESSAGES[DEFAULT_LANG][key];
		}
		if (value == null) {
			return key;
		}
		if (!vars) {
			return value;
		}
		return value.replace(/\{([a-zA-Z0-9_]+)\}/g, function (match, name) {
			return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match;
		});
	}

	/* ───────────────────────────────────────────────────────────── icons */

	var ICONS = {
		layers: ['M12 3 3 7.5l9 4.5 9-4.5L12 3Z', 'M3 12l9 4.5 9-4.5', 'M3 16.5 12 21l9-4.5'],
		'folder-plus': ['M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z', 'M12 11v5', 'M9.5 13.5h5'],
		folder: ['M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z'],
		'folder-open': ['M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2h8.8A1.5 1.5 0 0 1 21 9.5V11H3Z', 'M3 11h18l-1.8 7.2a1.5 1.5 0 0 1-1.5 1.1H5.2a1.5 1.5 0 0 1-1.4-1.1Z'],
		'folder-library': ['M5 4h9.5L17 6.5V15', 'M3 8.2v9.3A1.5 1.5 0 0 0 4.5 19h10.8a1.5 1.5 0 0 0 1.5-1.5V10a1.5 1.5 0 0 0-1.5-1.5H9.8L8.2 6.6H4.5A1.5 1.5 0 0 0 3 8.1Z', 'M20 9.2v7.6A2.2 2.2 0 0 1 17.8 19H7.5'],
		refresh: ['M20 11a8 8 0 1 0-2.34 6.34', 'M20 4v7h-7'],
		compare: ['M4 4h6v16H4z', 'M14 4h6v16h-6z'],
		export: ['M12 15V3', 'M8 7l4-4 4 4', 'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4'],
		import: ['M12 3v12', 'M8 11l4 4 4-4', 'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4'],
		code: ['M8.6 6 3.6 12l5 6', 'M15.4 6l5 6-5 6', 'M13.7 4.2l-3.4 15.6'],
		chevron: ['M9 6l6 6-6 6'],
		close: ['M6 6l12 12', 'M18 6 6 18'],
		drive: ['M3.5 5.5h17v13h-17z', 'M3.5 14.2h17', 'M7 16.8h.01', 'M10 16.8h.01'],
		usb: ['M9 3h6v5.2a3 3 0 0 1-6 0Z', 'M12 11.2V21', 'M8.5 21h7', 'M9.5 6.5h5'],
		globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M3 12h18', 'M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3Z'],
		disc: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', 'M6.1 6.1a8 8 0 0 1 2-1.3'],
		'circle-minus': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M8 12h8'],
		info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 11v5.5', 'M12 7.6h.01'],
		warning: ['M12 4 2.8 20h18.4Z', 'M12 9.5v5', 'M12 17.3h.01'],
		'alert-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7.5v5.5', 'M12 16.3h.01'],
		'check-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M8 12.3l2.7 2.7L16.3 9.4'],
		copy: ['M9 9h10v11H9z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
		terminal: ['M4 6l6 6-6 6', 'M12 18h8'],
		monitor: ['M3 5h18v12H3z', 'M8 21h8', 'M12 17v4'],
		'builtin-terminal': ['M4 5h16v14H4z', 'M7 9l3 3-3 3', 'M12 15h5'],
		'arrow-up': ['M12 19V5', 'M6 11l6-6 6 6'],
		'arrow-down': ['M12 5v14', 'M6 13l6 6 6-6'],
		move: ['M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z', 'M9 13h6', 'M13 10l3 3-3 3'],
		pencil: ['M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z', 'M13.5 6.5l3 3'],
		trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
		plus: ['M12 5v14', 'M5 12h14'],
		'arrow-right': ['M5 12h14', 'M13 6l6 6-6 6'],
		dots: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
		file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
	};

	function icon(name, size) {
		var raw = ICONS[name] || ICONS.info;
		var paths = Array.isArray(raw) ? raw : raw.d;
		var svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', name === 'dots' ? '2.6' : '1.8');
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.setAttribute('aria-hidden', 'true');
		svg.setAttribute('focusable', 'false');
		svg.setAttribute('class', 'rm-icon');
		var dim = size || 18;
		svg.setAttribute('width', String(dim));
		svg.setAttribute('height', String(dim));
		for (var i = 0; i < paths.length; i += 1) {
			var path = document.createElementNS(SVG_NS, 'path');
			path.setAttribute('d', paths[i]);
			svg.appendChild(path);
		}
		return svg;
	}

	/* ────────────────────────────────────────────────────────── DOM helper */

	function appendChildren(node, children) {
		for (var i = 0; i < children.length; i += 1) {
			var child = children[i];
			if (child == null || child === false || child === true) {
				continue;
			}
			if (Array.isArray(child)) {
				appendChildren(node, child);
			} else if (typeof child === 'string' || typeof child === 'number') {
				node.appendChild(document.createTextNode(String(child)));
			} else {
				node.appendChild(child);
			}
		}
	}

	/**
	 * 轻量 createElement 包装：文本一律走 TextNode，避免任何用户数据被当成 HTML。
	 * props 支持 class / text / dataset / attrs / style / on（事件表）/ 常见 DOM 属性，
	 * 其余键直接 setAttribute（如 aria-*、role、data-*）。
	 */
	function h(tag, props) {
		var node = document.createElement(tag);
		if (props) {
			var keys = Object.keys(props);
			for (var k = 0; k < keys.length; k += 1) {
				var key = keys[k];
				var value = props[key];
				if (value == null || value === false) {
					continue;
				}
				if (key === 'class' || key === 'className') {
					node.className = String(value);
				} else if (key === 'text') {
					node.textContent = String(value);
				} else if (key === 'dataset') {
					var dkeys = Object.keys(value);
					for (var d = 0; d < dkeys.length; d += 1) {
						var dv = value[dkeys[d]];
						if (dv != null && dv !== false) {
							node.dataset[dkeys[d]] = String(dv);
						}
					}
				} else if (key === 'attrs') {
					var akeys = Object.keys(value);
					for (var a = 0; a < akeys.length; a += 1) {
						var av = value[akeys[a]];
						if (av == null || av === false) {
							continue;
						}
						if (av === true) {
							node.setAttribute(akeys[a], '');
						} else {
							node.setAttribute(akeys[a], String(av));
						}
					}
				} else if (key === 'style' && typeof value === 'object') {
					var skeys = Object.keys(value);
					for (var s = 0; s < skeys.length; s += 1) {
						if (value[skeys[s]] != null) {
							node.style.setProperty(skeys[s], String(value[skeys[s]]));
						}
					}
				} else if (key === 'on' && typeof value === 'object') {
					var ekeys = Object.keys(value);
					for (var e = 0; e < ekeys.length; e += 1) {
						if (typeof value[ekeys[e]] === 'function') {
							node.addEventListener(ekeys[e], value[ekeys[e]]);
						}
					}
				} else if (key === 'disabled' || key === 'draggable' || key === 'checked' || key === 'selected' || key === 'hidden' || key === 'multiple' || key === 'autofocus') {
					node[key] = value === true;
				} else if (key === 'tabIndex') {
					node.tabIndex = Number(value);
				} else if (key === 'type' || key === 'value' || key === 'placeholder' || key === 'name' || key === 'id' || key === 'title' || key === 'accept' || key === 'autocomplete' || key === 'spellcheck' || key === 'htmlFor') {
					node[key] = value;
				} else if (key === 'for') {
					node.htmlFor = String(value);
				} else if (key === 'novalidate') {
					node.setAttribute('novalidate', '');
				} else {
					node.setAttribute(key, value === true ? '' : String(value));
				}
			}
		}
		appendChildren(node, Array.prototype.slice.call(arguments, 2));
		return node;
	}

	function clearNode(node) {
		while (node.firstChild) {
			node.removeChild(node.firstChild);
		}
	}

	/* ───────────────────────────────────────────────────────── path helpers */

	function toPosix(value) {
		return String(value == null ? '' : value).replace(/\\/g, '/');
	}

	function isWindowsPlatform(platform) {
		var raw = String(platform == null ? '' : platform).trim().toLowerCase();
		if (raw) {
			return raw === 'win32' || raw === 'win' || raw === 'windows' || raw.indexOf('win') === 0;
		}
		try {
			return /win/i.test((typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || '');
		} catch (error) {
			return false;
		}
	}

	function stripTrailingSlashes(value) {
		var s = String(value == null ? '' : value);
		while (s.length > 1 && s.charAt(s.length - 1) === '/') {
			s = s.slice(0, -1);
		}
		return s;
	}

	/** 保留 UNC 双斜杠的 POSIX 化：`\\server\share\a` → `//server/share/a`。 */
	function normalizeAbsoluteForStore(value) {
		var s = toPosix(value).trim();
		if (s.indexOf('//') === 0) {
			s = '//' + s.slice(2).replace(/\/+/g, '/');
		} else {
			s = s.replace(/\/+/g, '/');
		}
		s = stripTrailingSlashes(s);
		if (/^[A-Za-z]:$/.test(s)) {
			s += '/';
		}
		return s;
	}

	function isAbsoluteStored(value) {
		return /^[A-Za-z]:(?:[\\/]|$)/.test(value) || /^[\\/]/.test(value);
	}

	/**
	 * target 在 root 内时返回相对路径（保持目标的大小写；Windows 下大小写不敏感比较），
	 * 不在 root 内返回 null。root 或 target 为空返回 null。
	 */
	function relativeInside(root, target, windows) {
		var rawRoot = String(root == null ? '' : root).trim();
		var rawTarget = String(target == null ? '' : target).trim();
		if (!rawRoot || !rawTarget) {
			return null;
		}
		var r = stripTrailingSlashes(toPosix(rawRoot));
		var t = stripTrailingSlashes(toPosix(rawTarget));
		// Windows 盘符/UNC 下大小写不敏感；同时把重复斜杠折叠（保留根部的 /）。
		var fold = function (s) {
			var out = s.indexOf('//') === 0 ? '//' + s.slice(2).replace(/\/+/g, '/') : s.replace(/\/+/g, '/');
			return stripTrailingSlashes(out);
		};
		r = fold(r);
		t = fold(t);
		var rl = windows ? r.toLowerCase() : r;
		var tl = windows ? t.toLowerCase() : t;
		if (tl === rl) {
			return '';
		}
		var prefix = r === '/' ? '/' : r + '/';
		var pl = windows ? prefix.toLowerCase() : prefix;
		if (tl.indexOf(pl) !== 0) {
			return null;
		}
		return t.slice(prefix.length);
	}

	function joinNative(root, rel, windows) {
		var base = stripTrailingSlashes(toPosix(String(root == null ? '' : root).trim()));
		var rest = toPosix(String(rel == null ? '' : rel)).replace(/^\/+/, '');
		var joined;
		if (!rest) {
			joined = base || '/';
		} else if (!base || base === '/') {
			joined = '/' + rest;
		} else {
			joined = base + '/' + rest;
		}
		if (windows) {
			// UNC 根部的 // 保留为 \\；其余斜杠转成反斜杠。
			return joined.replace(/\//g, '\\');
		}
		return joined;
	}

	/**
	 * 把资源树里保存的路径解析为当前 root 下的真实路径。
	 * `${workspaceFolder}` 与 `${workspaceFolder:name}` 都按当前 root 解析（Web 壳只有一个工作区）。
	 * 解析不了（没有 root、占位符无 root）返回空字符串，调用方应提示而不是静默指向别处。
	 */
	function resolveStoredPath(stored, root, platform) {
		var raw = String(stored == null ? '' : stored).trim();
		if (!raw) {
			return '';
		}
		var windows = isWindowsPlatform(platform);
		var token = /^\$\{workspaceFolder(?::([^}]*))?\}(?:\/(.*))?$/.exec(raw);
		if (token) {
			if (!root) {
				return '';
			}
			var rest = token[2] || '';
			if (!rest) {
				return String(root);
			}
			return joinNative(root, rest, windows);
		}
		// 容错：`${workspaceFolder}\sub` 之类用反斜杠写的占位符。
		var loose = /^\$\{workspaceFolder(?::([^}]*))?\}(?:\\(.*))?$/.exec(raw);
		if (loose) {
			if (!root) {
				return '';
			}
			var looseRest = loose[2] || '';
			if (!looseRest) {
				return String(root);
			}
			return joinNative(root, looseRest, windows);
		}
		if (isAbsoluteStored(raw)) {
			return windows ? toStringPath(normalizeAbsoluteForStore(raw), true) : normalizeAbsoluteForStore(raw);
		}
		if (!root) {
			return '';
		}
		return joinNative(root, raw, windows);
	}

	function toStringPath(posix, windows) {
		if (!windows) {
			return posix;
		}
		return posix.replace(/\//g, '\\');
	}

	/**
	 * 添加文件夹时把输入路径转成存储格式：
	 *   - root 内（含 root 本身）→ `${workspaceFolder}` 或 `${workspaceFolder}/rel`（POSIX 分隔符）
	 *   - root 外绝对路径 → 绝对路径（POSIX 分隔符，与 VS Code 保存格式一致）
	 *   - 相对路径 → 先按 root 解析，再按上面规则处理
	 * 已经带 `${workspaceFolder}` 的输入原样规范化后保留。
	 */
	function toStoredFolderPath(input, root, platform) {
		var raw = String(input == null ? '' : input).trim();
		if (!raw) {
			return '';
		}
		var token = /^(\$\{workspaceFolder(?::[^}]*)?\})(?:\/(.*))?$/.exec(raw);
		if (token) {
			var tokenRest = toPosix(token[2] || '').replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
			return tokenRest ? token[1] + '/' + tokenRest : token[1];
		}
		var windows = isWindowsPlatform(platform);
		var rootText = String(root == null ? '' : root).trim();
		var absolute = raw;
		if (!isAbsoluteStored(raw)) {
			if (!rootText) {
				return normalizeAbsoluteForStore(raw);
			}
			absolute = joinNative(rootText, raw, windows);
		}
		if (rootText) {
			var rel = relativeInside(rootText, absolute, windows);
			if (rel !== null) {
				var relPosix = toPosix(rel).replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
				return relPosix ? '${workspaceFolder}/' + relPosix : '${workspaceFolder}';
			}
		}
		return normalizeAbsoluteForStore(absolute);
	}

	function normalizeForCompare(value, windows) {
		var s = toPosix(String(value == null ? '' : value).trim());
		if (!s) {
			return '';
		}
		if (s.indexOf('//') === 0) {
			s = '//' + s.slice(2).replace(/\/+/g, '/');
		} else {
			s = s.replace(/\/+/g, '/');
		}
		s = stripTrailingSlashes(s);
		if (windows) {
			s = s.toLowerCase();
		}
		return s;
	}

	/** 挂载点是否落在任一允许根内。roots 为空表示不做限制（与 DSH 面板保持一致）。 */
	function pathWithinRoots(target, roots, platform) {
		var list = Array.isArray(roots) ? roots.filter(function (item) { return typeof item === 'string' && item.trim() !== ''; }) : [];
		if (list.length === 0) {
			return true;
		}
		var windows = isWindowsPlatform(platform);
		var n = normalizeForCompare(target, windows);
		if (!n) {
			return false;
		}
		for (var i = 0; i < list.length; i += 1) {
			var r = normalizeForCompare(list[i], windows);
			if (!r) {
				continue;
			}
			if (r === '/') {
				if (n.indexOf('/') === 0) {
					return true;
				}
				continue;
			}
			if (n === r || n.indexOf(r + '/') === 0) {
				return true;
			}
			// Windows 盘符根：`C:`（由 `C:\` 归一化而来）应匹配 `c:/...`。
			if (windows && /^[a-z]:$/.test(r) && n.indexOf(r + '/') === 0) {
				return true;
			}
		}
		return false;
	}

	function parentDirectory(value, windows) {
		var s = String(value == null ? '' : value).trim();
		if (!s) {
			return null;
		}
		var trimmed = s.replace(/[\\/]+$/, '');
		if (windows) {
			if (/^[A-Za-z]:$/.test(trimmed)) {
				return null;
			}
			if (/^[A-Za-z]:[\\/]/.test(trimmed)) {
				var wi = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
				if (wi <= 2) {
					return trimmed.slice(0, 2) + (trimmed.indexOf('\\') >= 0 ? '\\' : '/');
				}
				return trimmed.slice(0, wi);
			}
			if (trimmed.indexOf('\\\\') === 0) {
				var parts = trimmed.split('\\').filter(function (p) { return p !== ''; });
				if (parts.length <= 2) {
					return null;
				}
				return '\\\\' + parts.slice(0, -1).join('\\');
			}
			var wj = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
			return wj > 0 ? trimmed.slice(0, wj) : null;
		}
		if (trimmed === '') {
			return null;
		}
		if (trimmed === '/') {
			return null;
		}
		var idx = trimmed.lastIndexOf('/');
		if (idx <= 0) {
			return '/';
		}
		return trimmed.slice(0, idx);
	}

	/* ─────────────────────────────────────────────────────── store helpers */

	function sanitizeName(value, fallback) {
		var text = typeof value === 'string' ? value.trim() : '';
		return text || fallback || '';
	}

	function sanitizeNode(raw, index, counter) {
		var node = raw && typeof raw === 'object' ? raw : {};
		var type = node.type === 'folder' ? 'folder' : 'group';
		var fallbackId = (type === 'folder' ? 'f' : 'g') + '-auto-' + String(index) + '-' + String(counter.value);
		counter.value += 1;
		var id = typeof node.id === 'string' && node.id ? node.id : fallbackId;
		var out = {
			type: type,
			id: id,
			name: sanitizeName(node.name, type === 'folder' ? 'folder' : 'group'),
			children: [],
		};
		if (type === 'folder') {
			out.path = typeof node.path === 'string' ? node.path : '';
		}
		var children = Array.isArray(node.children) ? node.children : [];
		for (var i = 0; i < children.length; i += 1) {
			out.children.push(sanitizeNode(children[i], i, counter));
		}
		return out;
	}

	function sanitizeStore(raw) {
		var source = raw && typeof raw === 'object' ? raw : {};
		var roots = Array.isArray(source.roots) ? source.roots : [];
		var counter = { value: 0 };
		var out = { version: typeof source.version === 'number' ? source.version : 1, roots: [] };
		for (var i = 0; i < roots.length; i += 1) {
			out.roots.push(sanitizeNode(roots[i], i, counter));
		}
		return out;
	}

	function cloneJson(value) {
		try {
			return JSON.parse(JSON.stringify(value));
		} catch (error) {
			return value;
		}
	}

	function countNodes(nodes) {
		var total = 0;
		for (var i = 0; i < (nodes || []).length; i += 1) {
			total += 1 + countNodes(nodes[i].children || []);
		}
		return total;
	}

	function collectIds(nodes, set) {
		var target = set || {};
		for (var i = 0; i < (nodes || []).length; i += 1) {
			target[nodes[i].id] = true;
			collectIds(nodes[i].children || [], target);
		}
		return target;
	}

	function findNodeInfo(nodes, id, parent) {
		var list = nodes || [];
		for (var i = 0; i < list.length; i += 1) {
			var node = list[i];
			if (node.id === id) {
				return { node: node, parent: parent || null, siblings: list, index: i };
			}
			var child = findNodeInfo(node.children || [], id, node);
			if (child) {
				return child;
			}
		}
		return null;
	}

	function collectContainers(nodes, depth, out) {
		var list = nodes || [];
		for (var i = 0; i < list.length; i += 1) {
			var node = list[i];
			out.push({ node: node, depth: depth });
			collectContainers(node.children || [], depth + 1, out);
		}
		return out;
	}

	function findNewNodeId(beforeIds, afterStore) {
		var flat = [];
		var walk = function (nodes) {
			for (var i = 0; i < (nodes || []).length; i += 1) {
				flat.push(nodes[i]);
				walk(nodes[i].children || []);
			}
		};
		walk(afterStore && afterStore.roots);
		for (var j = flat.length - 1; j >= 0; j -= 1) {
			if (!beforeIds[flat[j].id]) {
				return flat[j].id;
			}
		}
		return '';
	}

	function ancestorIds(store, id) {
		var path = [];
		var walk = function (nodes, trail) {
			for (var i = 0; i < (nodes || []).length; i += 1) {
				var node = nodes[i];
				var next = trail.concat(node.id);
				if (node.id === id) {
					path = next;
					return true;
				}
				if (walk(node.children || [], next)) {
					return true;
				}
			}
			return false;
		};
		walk(store && store.roots, []);
		return path;
	}

	/* ────────────────────────────────────────────────────── module helpers */

	function normalizeRoots(value) {
		if (!Array.isArray(value)) {
			return [];
		}
		var out = [];
		for (var i = 0; i < value.length; i += 1) {
			var item = value[i];
			if (typeof item === 'string' && item.trim() !== '' && out.indexOf(item) === -1) {
				out.push(item);
			}
		}
		return out;
	}

	function detectPlatform() {
		try {
			var sample = String((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
			if (/win/i.test(sample)) {
				return 'win32';
			}
			if (/mac/i.test(sample)) {
				return 'darwin';
			}
			return 'linux';
		} catch (error) {
			return 'linux';
		}
	}

	function errorText(error) {
		if (error == null) {
			return '';
		}
		if (typeof error === 'string') {
			return error;
		}
		if (error && typeof error.message === 'string' && error.message) {
			return error.message;
		}
		try {
			return String(error);
		} catch (castError) {
			return 'Unknown error';
		}
	}

	/* ────────────────────────────────────────────────────────── mount factory */

	/**
	 * 在 container 内挂载资源管理器面板。
	 * @param {Element} container 宿主容器（通常是 shell 的 explorer 面板）
	 * @param {object} options 见文件头与 task 契约
	 * @returns {{setRoot:Function,setAllowedRoots:Function,setLang:Function,activate:Function,refresh:Function,setTab:Function,getState:Function,destroy:Function}}
	 */
	function mount(container, options) {
		if (!container || typeof container.appendChild !== 'function') {
			throw new TypeError('WispkitResourceManager.mount: container must be a DOM element');
		}
		try {
			if (container.__wispkitResourceManager && typeof container.__wispkitResourceManager.destroy === 'function') {
				container.__wispkitResourceManager.destroy();
			}
		} catch (previousError) {
			/* 忽略旧实例清理失败 */
		}

		var opts = options && typeof options === 'object' ? options : {};
		var callbacks = opts.callbacks && typeof opts.callbacks === 'object' ? opts.callbacks : {};
		var capRaw = opts.capabilities && typeof opts.capabilities === 'object' ? opts.capabilities : {};
		var capabilities = {
			systemExplorer: typeof capRaw.systemExplorer === 'boolean' ? capRaw.systemExplorer : null,
			systemTerminal: typeof capRaw.systemTerminal === 'boolean' ? capRaw.systemTerminal : null,
			builtinTerminal: capRaw.builtinTerminal === true,
		};
		var platform = String(opts.platform == null ? '' : opts.platform).trim() || detectPlatform();
		var state = {
			root: opts.root == null ? '' : String(opts.root),
			allowedRoots: normalizeRoots(opts.allowedRoots),
			lang: normalizeLang(opts.lang),
			platform: platform,
			android: opts.android === true,
			capabilities: capabilities,
			callbacks: callbacks,
			tab: 'resources',
			store: { version: 1, roots: [] },
			file: '',
			devices: [],
			resourceLoading: false,
			resourceError: '',
			resourceLoaded: false,
			storageLoading: false,
			storageError: '',
			storageLoaded: false,
			selectedId: '',
			collapsed: {},
			notice: null,
			noticeTimer: null,
			menu: null,
			dialog: null,
			picker: null,
			modalError: '',
			modalFocus: '',
			dialogReturnFocus: '',
			submitting: false,
			draggingId: null,
			lastExportText: '',
			destroyed: false,
			resourceToken: 0,
			storageToken: 0,
		};

		container.classList.add('rm-root');
		var portal = document.createElement('div');
		portal.className = 'rm-portal';
		document.body.appendChild(portal);

		/* ── 文案 / 能力 / 权限辅助 ─────────────────────────────── */

		function lt(key, vars) {
			return translate(state.lang, key, vars);
		}

		function windowsPlatform() {
			return isWindowsPlatform(state.platform);
		}

		/** 系统资源管理器：未显式声明时桌面默认可用、Android 默认不可用。 */
		function canSystemExplorer() {
			if (state.capabilities.systemExplorer === null) {
				return !state.android;
			}
			return state.capabilities.systemExplorer === true;
		}

		/** 系统终端：Android 一律隐藏；桌面默认可用，除非显式 false。 */
		function canSystemTerminal() {
			if (state.android) {
				return false;
			}
			return state.capabilities.systemTerminal !== false;
		}

		function canBuiltinTerminal() {
			return state.capabilities.builtinTerminal === true;
		}

		/** 挂载点是否在任一允许根内；allowedRoots 为空表示不做限制（与 DSH 面板一致）。 */
		function mountAllowed(target) {
			return pathWithinRoots(target, state.allowedRoots, state.platform);
		}

		/* ── notice ─────────────────────────────────────────────── */

		function clearNoticeTimer() {
			if (state.noticeTimer !== null) {
				clearTimeout(state.noticeTimer);
				state.noticeTimer = null;
			}
		}

		function notifyToast(message, kind) {
			var toast = state.callbacks && state.callbacks.onToast;
			if (typeof toast !== 'function') {
				return;
			}
			try {
				toast(message, kind);
			} catch (error) {
				/* 宿主 toast 出错不应影响面板 */
			}
		}

		function showNotice(message, kind) {
			var value = String(message == null ? '' : message).trim();
			if (!value || state.destroyed) {
				return;
			}
			var normalizedKind = kind === 'error' ? 'error' : kind === 'ok' ? 'ok' : 'info';
			state.notice = { text: value, kind: normalizedKind };
			state.modalError = '';
			clearNoticeTimer();
			state.noticeTimer = setTimeout(function () {
				state.noticeTimer = null;
				if (state.destroyed) {
					return;
				}
				state.notice = null;
				renderRoot();
			}, normalizedKind === 'error' ? NOTICE_LIFETIME_ERROR : NOTICE_LIFETIME_OK);
			renderRoot();
			notifyToast(value, normalizedKind);
		}

		function dismissNotice() {
			clearNoticeTimer();
			state.notice = null;
			renderRoot();
		}

		/* ── 焦点 / 滚动保持 ─────────────────────────────────────── */

		function captureFocusKey() {
			var active = document.activeElement;
			if (!active || !container.contains(active)) {
				return '';
			}
			var holder = active.closest ? active.closest('[data-rm-focus]') : null;
			return holder ? holder.getAttribute('data-rm-focus') || '' : '';
		}

		/**
		 * 按 data-rm-focus / data-rm-modal-focus 的值找回元素并聚焦。
		 * 用逐项比较而不是 CSS 属性选择器，节点 id 里的引号/反斜杠无需转义。
		 */
		function focusByKey(key, rootNode, attribute) {
			if (!key) {
				return false;
			}
			var scope = rootNode || container;
			var attr = attribute || 'data-rm-focus';
			var nodes = scope.querySelectorAll('[' + attr + ']');
			for (var i = 0; i < nodes.length; i += 1) {
				if (nodes[i].getAttribute(attr) !== key) {
					continue;
				}
				try {
					nodes[i].focus({ preventScroll: true });
				} catch (error) {
					try {
						nodes[i].focus();
					} catch (innerError) {
						return false;
					}
				}
				return document.activeElement === nodes[i];
			}
			return false;
		}

		/* ── 主渲染：整块重建（保留滚动位置与焦点） ─────────────── */

		function renderRoot() {
			if (state.destroyed) {
				return;
			}
			closeMenu();
			var scrollEl = container.querySelector('.rm-scroll');
			var scrollTop = scrollEl ? scrollEl.scrollTop : 0;
			var focusKey = captureFocusKey();
			clearNode(container);
			container.classList.add('rm-root');
			var head = buildHeader();
			var scroll = h('div', { class: 'rm-scroll' },
				h('div', { class: 'rm-inner' },
					state.tab === 'storage' ? buildStoragePane() : buildResourcesPane()));
			appendChildren(container, [head, scroll]);
			scroll.scrollTop = scrollTop;
			restoreFocusKey(focusKey);
		}

		function restoreFocusKey(key) {
			if (!key) {
				return;
			}
			if (!focusByKey(key, container)) {
				// 焦点元素可能已随状态消失（如被删除的节点）；回退到当前 tab。
				focusByKey('tab:' + state.tab, container);
			}
		}

		function buildHeader() {
			var tabs = [
				{ id: 'resources', icon: 'layers', label: lt('tabResources') },
				{ id: 'storage', icon: 'drive', label: lt('tabStorage') },
			];
			return h('header', { class: 'rm-head' },
				h('div', { class: 'rm-head-inner' },
					h('div', { class: 'rm-brand' },
						h('span', { class: 'rm-brand-mark', attrs: { 'aria-hidden': 'true' } }, icon('layers', 20)),
						h('div', { class: 'rm-brand-text' },
							h('h1', { class: 'rm-title', text: lt('panelTitle') }),
							h('p', { class: 'rm-subtitle', text: lt('panelSubtitle') }))),
					h('div', { class: 'rm-tabs', attrs: { role: 'tablist', 'aria-label': lt('tabsAria') } },
						tabs.map(function (tab) {
							var active = state.tab === tab.id;
							return h('button', {
								type: 'button',
								id: 'rm-tab-' + tab.id,
								class: 'rm-tab' + (active ? ' is-active' : ''),
								role: 'tab',
								'aria-selected': active ? 'true' : 'false',
								'aria-controls': 'rm-pane-' + tab.id,
								tabIndex: active ? 0 : -1,
								dataset: { rmTab: tab.id, rmFocus: 'tab:' + tab.id },
								on: {
									click: (function (id) {
										return function () {
											setTab(id);
										};
									})(tab.id),
									keydown: onTabKeydown,
								},
							}, icon(tab.icon, 16), h('span', { class: 'rm-tab-label', text: tab.label }));
						}))
				));
		}

		function onTabKeydown(event) {
			var key = event.key;
			if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') {
				return;
			}
			event.preventDefault();
			var next = state.tab;
			if (key === 'Home') {
				next = 'resources';
			} else if (key === 'End') {
				next = 'storage';
			} else {
				next = state.tab === 'resources' ? 'storage' : 'resources';
			}
			setTab(next, true);
		}

		/* ── 资源管理 pane ───────────────────────────────────────── */

		function buildResourcesPane() {
			return h('section', {
				class: 'rm-pane rm-pane-resources',
				id: 'rm-pane-resources',
				role: 'tabpanel',
				attrs: { 'aria-labelledby': 'rm-tab-resources' },
			}, buildMeta(), buildToolbar(), buildNotice(), buildTreeCard());
		}

		function metaItem(iconName, label, value, muted, metaKey) {
			return h('div', { class: 'rm-meta-item', dataset: { rmMeta: metaKey } },
				h('span', { class: 'rm-meta-icon', attrs: { 'aria-hidden': 'true' } }, icon(iconName, 16)),
				h('div', { class: 'rm-meta-text' },
					h('span', { class: 'rm-meta-label', text: label }),
					h('span', { class: 'rm-meta-value' + (muted ? ' is-empty' : ''), title: value, text: value })));
		}

		function buildMeta() {
			var hasRoot = !!state.root;
			var fileText;
			if (state.file) {
				fileText = state.file;
			} else if (state.resourceLoading) {
				fileText = lt('loading');
			} else {
				fileText = '—';
			}
			return h('div', { class: 'rm-meta' },
				metaItem('folder-open', lt('workspace'), hasRoot ? state.root : lt('noWorkspace'), !hasRoot, 'workspace'),
				metaItem('file', lt('treeFile'), fileText, !state.file, 'file'));
		}

		function toolButton(action, iconName, label, options) {
			var opt = options || {};
			var disabled = opt.disabled === true;
			var title = disabled ? label + lt('noRootSuffix') : label;
			return h('button', {
				type: 'button',
				class: 'rm-btn rm-tool' + (opt.primary ? ' rm-btn-primary' : '') + (opt.busy ? ' is-busy' : ''),
				disabled: disabled,
				title: title,
				'aria-label': label,
				dataset: { rmAction: action, rmFocus: opt.focus || ('action:' + action) },
				on: { click: opt.onClick },
			}, icon(iconName, 16), h('span', { class: 'rm-tool-label', text: label }));
		}

		function buildToolbar() {
			var noRoot = !state.root;
			return h('div', {
				class: 'rm-toolbar rm-toolbar-resources',
				role: 'toolbar',
				dataset: { rmToolbar: 'resources' },
				attrs: { 'aria-label': lt('toolbarAria') },
			},
			toolButton('new-group', 'layers', lt('newGroup'), { primary: true, disabled: noRoot, onClick: openNewGroupDialog }),
			toolButton('add-folder', 'folder-plus', lt('addFolder'), { disabled: noRoot, onClick: openAddFolderDialog }),
			toolButton('refresh', 'refresh', lt('refresh'), {
				disabled: noRoot,
				busy: state.resourceLoading,
				onClick: function () {
					loadResources();
				},
			}),
			toolButton('compare', 'compare', lt('compare'), { disabled: noRoot, onClick: openCompareRoot }),
			toolButton('export', 'export', lt('export'), { disabled: noRoot, onClick: exportTree }),
			toolButton('import', 'import', lt('import'), { disabled: noRoot, onClick: openImportDialog }),
			toolButton('open-json', 'code', lt('openJson'), { disabled: noRoot, onClick: openJsonFile }));
		}

		function buildNotice() {
			if (!state.notice) {
				return null;
			}
			var kind = state.notice.kind;
			var iconName = kind === 'ok' ? 'check-circle' : kind === 'error' ? 'alert-circle' : 'info';
			return h('div', {
				class: 'rm-notice rm-notice-' + kind,
				role: kind === 'error' ? 'alert' : 'status',
				dataset: { rmNotice: kind },
			},
			icon(iconName, 16),
			h('span', { class: 'rm-notice-text', text: state.notice.text }),
			h('button', {
				type: 'button',
				class: 'rm-notice-close',
				title: lt('dismiss'),
				'aria-label': lt('dismiss'),
				on: { click: dismissNotice },
			}, icon('close', 14)));
		}

		function buildTreeCard() {
			var total = countNodes(state.store.roots);
			return h('div', { class: 'rm-card rm-tree-card' },
				h('div', { class: 'rm-card-head' },
					h('span', { class: 'rm-card-title' }, icon('layers', 16), h('span', { text: lt('treeCardTitle') })),
					state.root ? h('span', { class: 'rm-count rm-tree-count', text: lt('nodeCount', { count: total }) }) : null),
				buildTreeBody());
		}

		function retryButton(key, handler) {
			return h('button', {
				type: 'button',
				class: 'rm-btn rm-btn-primary rm-retry',
				dataset: { rmRetry: key, rmFocus: 'retry:' + key },
				on: { click: handler },
			}, icon('refresh', 15), h('span', { text: lt('retry') }));
		}

		function buildEmpty(spec) {
			var kind = spec.kind === 'error' ? 'error' : 'empty';
			var children = [];
			if (spec.loading) {
				children.push(h('span', { class: 'rm-spinner', attrs: { 'aria-hidden': 'true' } }));
			} else {
				children.push(h('span', { class: 'rm-empty-icon' + (kind === 'error' ? ' is-error' : ''), attrs: { 'aria-hidden': 'true' } }, icon(spec.icon || 'info', 22)));
			}
			children.push(h('div', { class: 'rm-empty-title', text: spec.title }));
			if (spec.detail) {
				children.push(h('p', { class: 'rm-empty-detail', text: spec.detail }));
			}
			if (spec.action) {
				children.push(h('div', { class: 'rm-empty-actions' }, spec.action));
			}
			return h('div', {
				class: 'rm-empty' + (spec.loading ? ' is-loading' : '') + (kind === 'error' ? ' is-error' : ''),
				role: kind === 'error' ? 'alert' : 'status',
				dataset: { rmEmpty: spec.key || '' },
			}, children);
		}

		function buildTreeBody() {
			var roots = state.store.roots || [];
			var total = countNodes(roots);
			if (!state.root) {
				return buildEmpty({ key: 'no-root', icon: 'folder-open', title: lt('noRootTitle'), detail: lt('noRootHint') });
			}
			if (state.resourceLoading && total === 0) {
				return buildEmpty({ key: 'loading', loading: true, title: lt('loading') });
			}
			if (state.resourceError && total === 0) {
				return buildEmpty({
					key: 'error',
					kind: 'error',
					icon: 'alert-circle',
					title: lt('loadTreeFailed'),
					detail: state.resourceError,
					action: retryButton('resources', function () {
						loadResources();
					}),
				});
			}
			if (total === 0) {
				return buildEmpty({ key: 'empty', icon: 'folder-library', title: lt('treeEmptyTitle'), detail: lt('treeEmptyHint') });
			}
			var out = [];
			if (state.resourceError) {
				out.push(h('div', {
					class: 'rm-notice rm-notice-error rm-tree-error',
					role: 'alert',
					dataset: { rmNotice: 'error' },
				},
				icon('alert-circle', 16),
				h('span', { class: 'rm-notice-text', text: lt('loadTreeFailedDetail', { detail: state.resourceError }) }),
				retryButton('resources', function () {
					loadResources();
				})));
			}
			out.push(h('div', {
				class: 'rm-tree',
				role: 'tree',
				dataset: { rmTree: '1' },
				attrs: { 'aria-label': lt('treeAria') },
				on: {
					dragover: onTreeDragOver,
					drop: onTreeDrop,
					dragleave: onTreeDragLeave,
					keydown: onTreeKeydown,
				},
			}, renderNodes(roots, 0)));
			out.push(buildRootDrop());
			return out;
		}

		function buildRootDrop() {
			return h('div', {
				class: 'rm-root-drop',
				dataset: { rmRootDrop: '1', rmFocus: 'root-drop' },
				attrs: { 'aria-label': lt('rootDrop') },
				on: {
					dragover: onRootDropDragOver,
					dragleave: onRootDropDragLeave,
					drop: onRootDropDrop,
				},
			},
			icon('arrow-down', 15),
			h('span', { class: 'rm-root-drop-label', text: lt('rootDrop') }));
		}

		function renderNodes(nodes, depth) {
			var out = [];
			for (var i = 0; i < (nodes || []).length; i += 1) {
				out.push(renderNode(nodes[i], depth));
			}
			return out;
		}

		function nodeTooltip(node, resolvedPath) {
			if (node.type === 'folder') {
				return [
					node.name,
					lt('folderTooltipType'),
					lt('tooltipPath', { path: resolvedPath || node.path || node.name }),
					lt('tooltipChildren', { count: (node.children || []).length }),
				].join('\n');
			}
			return [
				node.name,
				lt('groupTooltipType'),
				lt('tooltipChildren', { count: (node.children || []).length }),
			].join('\n');
		}

		function renderNode(node, depth) {
			var isFolder = node.type === 'folder';
			var children = node.children || [];
			var hasChildren = children.length > 0;
			var collapsed = state.collapsed[node.id] === true;
			var selected = state.selectedId === node.id;
			var resolved = isFolder ? resolveStoredPath(node.path, state.root, state.platform) : '';
			var displayPath = isFolder ? (resolved || node.path || '') : '';
			var caret;
			if (hasChildren) {
				caret = h('button', {
					type: 'button',
					class: 'rm-node-caret' + (collapsed ? '' : ' is-open'),
					tabIndex: -1,
					title: collapsed ? lt('expandNode') : lt('collapseNode'),
					'aria-label': collapsed ? lt('expandNode') : lt('collapseNode'),
					'aria-expanded': collapsed ? 'false' : 'true',
					dataset: { rmCaretId: node.id, rmFocus: 'caret:' + node.id },
					on: {
						click: function (event) {
							event.preventDefault();
							event.stopPropagation();
							toggleCollapsed(node.id);
						},
						dblclick: function (event) {
							event.stopPropagation();
						},
					},
				}, icon('chevron', 14));
			} else {
				caret = h('span', { class: 'rm-node-caret rm-node-caret-leaf', attrs: { 'aria-hidden': 'true' } });
			}

			var more = h('button', {
				type: 'button',
				class: 'rm-node-more',
				title: lt('rowMoreTitle', { path: displayPath || node.name }),
				'aria-label': lt('rowMoreAria') + ': ' + node.name,
				'aria-haspopup': 'menu',
				dataset: { rmMoreId: node.id, rmFocus: 'more:' + node.id },
				on: {
					click: function (event) {
						event.preventDefault();
						event.stopPropagation();
						var rect = more.getBoundingClientRect();
						toggleMoreMenu(node, { x: rect.left, y: rect.bottom + 4 });
					},
				},
			}, '⋯');

			var row = h('div', {
				class: 'rm-node-row' + (selected ? ' is-selected' : ''),
				role: 'treeitem',
				tabIndex: 0,
				draggable: true,
				title: nodeTooltip(node, resolved),
				style: { '--rm-depth': String(depth) },
				dataset: { rmNodeId: node.id, nodeType: node.type, rmDepth: depth, rmFocus: 'row:' + node.id },
				attrs: {
					'aria-selected': selected ? 'true' : 'false',
					'aria-level': depth + 1,
					'aria-expanded': hasChildren ? (collapsed ? 'false' : 'true') : null,
				},
				on: {
					click: function (event) {
						if (event.target && event.target.closest && (event.target.closest('.rm-node-caret') || event.target.closest('.rm-node-more'))) {
							return;
						}
						activateNode(node);
					},
					contextmenu: function (event) {
						event.preventDefault();
						event.stopPropagation();
						openMenu(node, { x: event.clientX, y: event.clientY });
					},
					keydown: function (event) {
						onRowKeydown(event, node);
					},
					dragstart: function (event) {
						onRowDragStart(event, node, row);
					},
					dragend: function (event) {
						onRowDragEnd(event, row);
					},
					dragover: function (event) {
						onRowDragOver(event, node, row);
					},
					dragleave: function (event) {
						onRowDragLeave(event, row);
					},
					drop: function (event) {
						onRowDrop(event, node, row);
					},
				},
			},
			caret,
			h('span', { class: 'rm-node-icon rm-icon-' + node.type, attrs: { 'aria-hidden': 'true' } }, icon(isFolder ? 'folder' : 'folder-library', 18)),
			h('span', { class: 'rm-node-name', text: node.name }),
			!isFolder && hasChildren ? h('span', { class: 'rm-node-desc', text: lt('groupDesc', { count: children.length }) }) : null,
			more);

			var wrapper = h('div', { class: 'rm-node rm-node-' + node.type + (selected ? ' is-selected' : ''), dataset: { rmNodeWrap: node.id } },
				row,
				hasChildren && !collapsed
					? h('div', { class: 'rm-children', role: 'group' }, renderNodes(children, depth + 1))
					: null);
			return wrapper;
		}

		/* ── 存储器 pane ─────────────────────────────────────────── */

		function buildStoragePane() {
			return h('section', {
				class: 'rm-pane rm-pane-storage',
				id: 'rm-pane-storage',
				role: 'tabpanel',
				attrs: { 'aria-labelledby': 'rm-tab-storage' },
			}, buildStorageToolbar(), buildNotice(), buildStorageBody());
		}

		function buildStorageToolbar() {
			var refresh = toolButton('refresh-storage', 'refresh', lt('refreshStorage'), {
				primary: true,
				busy: state.storageLoading,
				focus: 'action:refresh-storage',
				onClick: function () {
					loadStorage({ announce: true });
				},
			});
			return h('div', {
				class: 'rm-toolbar rm-toolbar-storage',
				role: 'toolbar',
				dataset: { rmToolbar: 'storage' },
				attrs: { 'aria-label': lt('storageAria') },
			},
			refresh,
			state.devices.length > 0 ? h('span', { class: 'rm-count rm-storage-count', text: lt('deviceCount', { count: state.devices.length }) }) : null);
		}

		function buildStorageHint() {
			return h('div', { class: 'rm-storage-hint' }, icon('info', 16), h('span', { text: lt('storageHint') }));
		}

		function buildStorageBody() {
			if (state.storageError) {
				return buildEmpty({
					key: 'storage-error',
					kind: 'error',
					icon: 'warning',
					title: lt('storageErrorTitle'),
					detail: state.storageError,
					action: retryButton('storage', function () {
						loadStorage({ announce: false });
					}),
				});
			}
			if (state.storageLoading && state.devices.length === 0) {
				return buildEmpty({ key: 'storage-loading', loading: true, title: lt('loading') });
			}
			if (state.devices.length === 0) {
				return buildEmpty({ key: 'storage-empty', icon: 'drive', title: lt('storageEmpty'), detail: lt('storageEmptyHint') });
			}
			var out = [buildStorageHint()];
			for (var i = 0; i < state.devices.length; i += 1) {
				out.push(renderStorageDevice(state.devices[i], i));
			}
			return out;
		}

		function childIsMount(child) {
			if (!child || typeof child !== 'object') {
				return false;
			}
			return child.storageMount === true || child.type === 'folder' || child.type === 'mount' || child.type === 'storageMount';
		}

		function deviceKind(device) {
			var kind = device && device.kind;
			if (kind === 'disk' || kind === 'removable' || kind === 'network' || kind === 'optical' || kind === 'other') {
				return kind;
			}
			return 'other';
		}

		function deviceIconName(kind) {
			if (kind === 'disk') {
				return 'drive';
			}
			if (kind === 'removable') {
				return 'usb';
			}
			if (kind === 'network') {
				return 'globe';
			}
			if (kind === 'optical') {
				return 'disc';
			}
			return 'circle-minus';
		}

		function renderStorageDevice(device, index) {
			var raw = device && typeof device === 'object' ? device : {};
			var kind = deviceKind(raw);
			var id = typeof raw.id === 'string' && raw.id ? raw.id : (typeof raw.name === 'string' && raw.name ? raw.name : 'device-' + index);
			var children = Array.isArray(raw.children) ? raw.children : [];
			var mountCount = 0;
			for (var i = 0; i < children.length; i += 1) {
				if (childIsMount(children[i])) {
					mountCount += 1;
				}
			}
			var childNodes = [];
			for (var j = 0; j < children.length; j += 1) {
				var child = children[j] || {};
				if (childIsMount(child)) {
					childNodes.push(renderStorageMount(child, id, j));
				} else {
					childNodes.push(renderStorageInfo(child, id, j));
				}
			}
			return h('article', {
				class: 'rm-storage-device',
				dataset: { rmDeviceId: id, rmDeviceKind: kind },
				title: typeof raw.tooltip === 'string' && raw.tooltip ? raw.tooltip : undefined,
			},
			h('div', { class: 'rm-storage-device-head' },
				h('span', { class: 'rm-device-icon', attrs: { 'aria-hidden': 'true' } }, icon(deviceIconName(kind), 20)),
				h('div', { class: 'rm-device-main' },
					h('div', { class: 'rm-device-name', text: typeof raw.name === 'string' && raw.name ? raw.name : id }),
					typeof raw.description === 'string' && raw.description ? h('div', { class: 'rm-device-desc', text: raw.description }) : null),
				mountCount > 0 ? h('span', { class: 'rm-count rm-device-count', text: lt('mountCount', { count: mountCount }) }) : null),
			childNodes.length > 0 ? h('div', { class: 'rm-storage-children' }, childNodes) : null);
		}

		function renderStorageInfo(child, deviceKey, index) {
			var info = child && typeof child === 'object' ? child : {};
			var id = typeof info.id === 'string' && info.id ? info.id : 'info-' + index;
			var text = typeof info.description === 'string' && info.description ? info.description : (typeof info.name === 'string' ? info.name : '');
			var title = typeof info.tooltip === 'string' && info.tooltip ? info.tooltip : (typeof info.name === 'string' ? info.name : '');
			return h('div', { class: 'rm-storage-info', dataset: { rmInfoId: id }, title: title || undefined },
				icon('info', 15),
				h('span', { class: 'rm-storage-info-text', text: text }));
		}

		function mountAction(kind, iconName, label, disabled, title, mountLabel, handler) {
			return h('button', {
				type: 'button',
				class: 'rm-btn rm-mount-btn',
				disabled: disabled === true,
				title: title,
				'aria-label': label,
				dataset: { rmMountAction: kind, rmFocus: 'mount:' + kind + ':' + mountLabel },
				on: { click: handler },
			}, icon(iconName, 14), h('span', { text: label }));
		}

		function renderStorageMount(child, deviceKey, index) {
			var mount = child && typeof child === 'object' ? child : {};
			var target = typeof mount.path === 'string' ? mount.path : '';
			var mountId = typeof mount.id === 'string' && mount.id ? mount.id : (target || deviceKey + '-mount-' + index);
			var allowed = target ? mountAllowed(target) : false;
			var actions = [];
			if (target) {
				actions.push(mountAction('browse', 'folder-open', lt('mountBrowse'), !allowed, allowed ? lt('mountBrowse') : lt('mountNotAllowed'), mountId, function () {
					openMountFolder(target);
				}));
				actions.push(mountAction('copy', 'copy', lt('mountCopy'), false, lt('mountCopy'), mountId, function () {
					copyPathValue(target);
				}));
				if (canSystemExplorer()) {
					actions.push(mountAction('explorer', 'monitor', lt('mountExplorer'), !allowed, allowed ? lt('mountOpenTitle') : lt('mountNotAllowed'), mountId, function () {
						openMountExplorer(target);
					}));
				}
				if (canBuiltinTerminal()) {
					actions.push(mountAction('builtin-terminal', 'builtin-terminal', lt('mountBuiltinTerminal'), !allowed, allowed ? lt('mountBuiltinTitle') : lt('mountNotAllowed'), mountId, function () {
						openMountBuiltinTerminal(target);
					}));
				}
				if (canSystemTerminal()) {
					actions.push(mountAction('terminal', 'terminal', lt('mountTerminal'), !allowed, allowed ? lt('mountTerminalTitle') : lt('mountNotAllowed'), mountId, function () {
						openMountTerminal(target);
					}));
				}
			}
			return h('div', {
				class: 'rm-storage-mount',
				dataset: { rmMountPath: target, rmMountId: mountId },
				title: typeof mount.tooltipText === 'string' && mount.tooltipText ? mount.tooltipText : undefined,
			},
			h('div', { class: 'rm-mount-head' },
				h('span', { class: 'rm-mount-icon', attrs: { 'aria-hidden': 'true' } }, icon('folder', 17)),
				h('span', { class: 'rm-mount-name', text: typeof mount.name === 'string' && mount.name ? mount.name : (target || mountId) }),
				typeof mount.sizeText === 'string' && mount.sizeText ? h('span', { class: 'rm-mount-size', text: mount.sizeText }) : null),
			target ? h('div', { class: 'rm-mount-path', text: target }) : null,
			actions.length > 0 ? h('div', { class: 'rm-mount-actions', attrs: { role: 'group', 'aria-label': lt('mountActionsAria') } }, actions) : null,
			target && !allowed ? h('div', { class: 'rm-mount-locked' }, icon('warning', 14), h('span', { text: lt('mountNotAllowed') })) : null);
		}

		/* ─────────────────────────────────────────────────────────── 菜单 */

		function menuItemsFor(node) {
			var info = findNodeInfo(state.store.roots, node.id);
			var items = [];
			if (node.type === 'folder') {
				items.push({ action: 'browse', label: lt('menuBrowse'), icon: 'folder-open', run: function () { browseFolderNode(node); } });
				if (typeof state.callbacks.openWorkspace === 'function') {
					items.push({ action: 'workspace', label: state.callbacks.workspaceLabel, icon: 'folder-open', run: function () {
						var target = resolvedFolderTarget(node);
						if (target) callCallback('openWorkspace', [target], 'openFailed');
					} });
				}
				if (typeof state.callbacks.openConvert === 'function') {
					items.push({ action: 'convert', label: conversionLabel(node.path, true, state.lang), icon: 'export', run: function () {
						var target = resolvedFolderTarget(node);
						if (target) callCallback('openConvert', [target], 'openFailed');
					} });
				}
				items.push({ action: 'copy-path', label: lt('menuCopy'), icon: 'copy', run: function () { copyNodePath(node); } });
				if (canSystemExplorer()) {
					items.push({ action: 'open-explorer', label: lt('menuExplorer'), icon: 'monitor', run: function () { openNodeExplorer(node); } });
				}
				items.push({ action: 'compare', label: lt('compare'), icon: 'compare', run: function () { openNodeCompare(node); } });
				if (canBuiltinTerminal()) {
					items.push({ action: 'builtin-terminal', label: lt('menuBuiltinTerminal'), icon: 'builtin-terminal', run: function () { openNodeBuiltinTerminal(node); } });
				}
				if (canSystemTerminal()) {
					if (windowsPlatform()) {
						items.push({ action: 'system-terminal-cmd', label: lt('termCmd'), icon: 'terminal', run: function () { openNodeSystemTerminal(node, 'windows-cmd'); } });
						items.push({ action: 'system-terminal-powershell', label: lt('termPowerShell'), icon: 'terminal', run: function () { openNodeSystemTerminal(node, 'windows-powershell'); } });
						items.push({ action: 'system-terminal-cmd-admin', label: lt('termCmdAdmin'), icon: 'terminal', run: function () { openNodeSystemTerminal(node, 'windows-cmd-admin'); } });
						items.push({ action: 'system-terminal-powershell-admin', label: lt('termPowerShellAdmin'), icon: 'terminal', run: function () { openNodeSystemTerminal(node, 'windows-powershell-admin'); } });
					} else {
						items.push({ action: 'system-terminal', label: lt('termLinux'), icon: 'terminal', run: function () { openNodeSystemTerminal(node, 'linux-terminal'); } });
					}
				}
				items.push({ action: 'new-group', label: lt('newGroup'), icon: 'layers', separatorBefore: true, run: function () { openNewGroupDialog(node.id); } });
				items.push({ action: 'add-folder', label: lt('addFolder'), icon: 'folder-plus', run: function () { openAddFolderDialog(node.id); } });
			} else {
				items.push({ action: 'new-group', label: lt('newGroup'), icon: 'layers', run: function () { openNewGroupDialog(node.id); } });
				items.push({ action: 'add-folder', label: lt('addFolder'), icon: 'folder-plus', run: function () { openAddFolderDialog(node.id); } });
			}
			items.push({ action: 'rename', label: lt('rename'), icon: 'pencil', separatorBefore: true, run: function () { openRenameDialog(node); } });
			items.push({ action: 'move', label: lt('moveTo'), icon: 'move', run: function () { openMoveDialog(node); } });
			items.push({
				action: 'move-up',
				label: lt('moveUp'),
				icon: 'arrow-up',
				run: function () {
					if (info && info.index <= 0) {
						showNotice(lt('alreadyTop'), 'info');
						return;
					}
					moveSibling(node, -1);
				},
			});
			items.push({
				action: 'move-down',
				label: lt('moveDown'),
				icon: 'arrow-down',
				run: function () {
					if (info && info.index >= info.siblings.length - 1) {
						showNotice(lt('alreadyBottom'), 'info');
						return;
					}
					moveSibling(node, 1);
				},
			});
			items.push({ action: 'delete', label: lt('remove'), icon: 'trash', danger: true, separatorBefore: true, run: function () { openDeleteDialog(node); } });
			return items;
		}

		function toggleMoreMenu(node, position) {
			if (state.menu && state.menu.nodeId === node.id) {
				closeMenu(true);
				return;
			}
			openMenu(node, position, 'more:' + node.id);
		}

		function openMenu(node, position, returnFocus) {
			if (!node || state.destroyed) {
				return;
			}
			closeMenu(false);
			state.selectedId = node.id;
			renderRoot();
			var items = menuItemsFor(node);
			var menuEl = h('div', {
				class: 'rm-menu',
				role: 'menu',
				tabIndex: -1,
				dataset: { rmMenuNode: node.id },
				attrs: { 'aria-label': lt('menuAria') },
				style: { left: '0px', top: '0px' },
			}, items.map(function (item) {
				var parts = [];
				if (item.separatorBefore) {
					parts.push(h('div', { class: 'rm-menu-sep', attrs: { role: 'separator' } }));
				}
				parts.push(h('button', {
					type: 'button',
					role: 'menuitem',
					tabIndex: -1,
					class: 'rm-menu-item' + (item.danger ? ' is-danger' : ''),
					dataset: { rmMenuAction: item.action },
					title: item.label,
					on: {
						click: function (event) {
							event.preventDefault();
							event.stopPropagation();
							closeMenu(false);
							try {
								item.run();
							} finally {
								if (!state.dialog && !state.menu) {
									if (!focusByKey('row:' + node.id, container)) {
										focusByKey('tab:' + state.tab, container);
									}
								}
							}
						},
					},
				}, icon(item.icon, 15), h('span', { class: 'rm-menu-label', text: item.label })));
				return parts;
			}));
			portal.appendChild(menuEl);

			var rect = menuEl.getBoundingClientRect();
			var pad = 8;
			var vw = window.innerWidth || document.documentElement.clientWidth || 0;
			var vh = window.innerHeight || document.documentElement.clientHeight || 0;
			var x = typeof position.x === 'number' ? position.x : 0;
			var y = typeof position.y === 'number' ? position.y : 0;
			if (x + rect.width > vw - pad) {
				x = vw - rect.width - pad;
			}
			if (y + rect.height > vh - pad) {
				y = y - rect.height - 8;
				if (y < pad) {
					y = Math.max(pad, vh - rect.height - pad);
				}
			}
			if (x < pad) {
				x = pad;
			}
			if (y < pad) {
				y = pad;
			}
			menuEl.style.left = Math.round(x) + 'px';
			menuEl.style.top = Math.round(y) + 'px';

			var menuState = {
				nodeId: node.id,
				el: menuEl,
				returnFocus: returnFocus || (state.selectedId ? 'row:' + state.selectedId : ''),
				listeners: [],
			};
			state.menu = menuState;

			var addListener = function (target, type, handler) {
				target.addEventListener(type, handler, true);
				menuState.listeners.push({ target: target, type: type, handler: handler, capture: true });
			};
			addListener(document, 'mousedown', function (event) {
				if (!state.menu) {
					return;
				}
				var target = event.target;
				if (state.menu.el.contains(target)) {
					return;
				}
				if (target && target.closest && target.closest('.rm-node-more')) {
					// 点击「⋯」由按钮自身切换开/关，先不关闭，避免关掉又立刻重开。
					return;
				}
				closeMenu(false);
			});
			addListener(document, 'touchstart', function (event) {
				if (!state.menu) {
					return;
				}
				var target = event.target;
				if (state.menu.el.contains(target)) {
					return;
				}
				if (target && target.closest && target.closest('.rm-node-more')) {
					return;
				}
				closeMenu(false);
			});
			// 注意：window 的捕获阶段也会收到子元素（旧焦点按钮）的 blur；只有窗口本身失焦才关闭菜单，
			// 否则打开菜单后聚焦首个菜单项会把菜单立刻关掉。也不监听 scroll（聚焦可能触发同步 scroll）。
			addListener(window, 'blur', function (event) {
				if (event.target === window) {
					closeMenu(false);
				}
			});
			addListener(window, 'resize', function () { closeMenu(false); });

			menuEl.addEventListener('keydown', function (event) {
				var itemsEls = Array.prototype.slice.call(menuEl.querySelectorAll('.rm-menu-item'));
				if (!itemsEls.length) {
					return;
				}
				var idx = itemsEls.indexOf(document.activeElement);
				if (event.key === 'ArrowDown') {
					event.preventDefault();
					itemsEls[(idx + 1 + itemsEls.length) % itemsEls.length].focus();
				} else if (event.key === 'ArrowUp') {
					event.preventDefault();
					itemsEls[(idx - 1 + itemsEls.length) % itemsEls.length].focus();
				} else if (event.key === 'Home') {
					event.preventDefault();
					itemsEls[0].focus();
				} else if (event.key === 'End') {
					event.preventDefault();
					itemsEls[itemsEls.length - 1].focus();
				} else if (event.key === 'Tab') {
					event.preventDefault();
					closeMenu(true);
				}
			});

			var firstItem = menuEl.querySelector('.rm-menu-item');
			if (firstItem) {
				try {
					firstItem.focus({ preventScroll: true });
				} catch (focusError) {
					/* 忽略 */
				}
			}
		}

		function closeMenu(restoreFocus) {
			var menuState = state.menu;
			if (!menuState) {
				return;
			}
			state.menu = null;
			for (var i = 0; i < menuState.listeners.length; i += 1) {
				var entry = menuState.listeners[i];
				try {
					entry.target.removeEventListener(entry.type, entry.handler, entry.capture);
				} catch (error) {
					/* 忽略 */
				}
			}
			if (menuState.el && menuState.el.parentNode) {
				menuState.el.parentNode.removeChild(menuState.el);
			}
			if (restoreFocus && menuState.returnFocus) {
				focusByKey(menuState.returnFocus, container);
			}
		}

		/* ──────────────────────────────────────────────────── 对话框 / modal */

		function defaultModalFocus(dialog) {
			if (!dialog) {
				return '';
			}
			if (dialog.type === 'new' || dialog.type === 'rename') {
				return 'name';
			}
			if (dialog.type === 'import') {
				return 'text';
			}
			return 'submit';
		}

		function modalTitleFor(dialog) {
			if (dialog.type === 'rename') {
				return lt('dlgRename');
			}
			if (dialog.type === 'move') {
				return lt('dlgMove');
			}
			if (dialog.type === 'delete') {
				return lt('dlgDelete');
			}
			if (dialog.type === 'import') {
				return lt('dlgImport');
			}
			return dialog.isFolder ? lt('dlgAddFolder') : lt('dlgNewGroup');
		}

		function modalIconFor(dialog) {
			if (dialog.type === 'rename') {
				return 'pencil';
			}
			if (dialog.type === 'move') {
				return 'move';
			}
			if (dialog.type === 'delete') {
				return 'trash';
			}
			if (dialog.type === 'import') {
				return 'import';
			}
			return dialog.isFolder ? 'folder-plus' : 'layers';
		}

		function modalSubmitLabelFor(dialog) {
			if (dialog.type === 'delete') {
				return lt('deleteSubmit');
			}
			if (dialog.type === 'move') {
				return lt('moveSubmit');
			}
			if (dialog.type === 'import') {
				return lt('importSubmit');
			}
			return lt('confirm');
		}

		function openDialog(dialog) {
			if (state.destroyed) {
				return;
			}
			closeMenu(false);
			state.dialogReturnFocus = captureFocusKey();
			state.dialog = dialog;
			state.picker = null;
			state.modalError = '';
			renderModal('');
		}

		function closeDialog(restoreFocus) {
			var returnKey = state.dialogReturnFocus || '';
			var hadModal = !!(state.dialog || state.picker);
			state.dialog = null;
			state.picker = null;
			state.modalError = '';
			state.dialogReturnFocus = '';
			removeModalDom();
			if (!hadModal || restoreFocus === false) {
				return;
			}
			var key = returnKey || (state.selectedId ? 'row:' + state.selectedId : 'tab:' + state.tab);
			if (!focusByKey(key, container)) {
				focusByKey('tab:' + state.tab, container);
			}
		}

		function openNewGroupDialog(parentId) {
			openDialog({ type: 'new', isFolder: false, parentId: parentId || '', name: '', path: '' });
		}

		function openAddFolderDialog(parentId) {
			openDialog({ type: 'new', isFolder: true, parentId: parentId || '', name: '', path: state.root || '' });
		}

		function openRenameDialog(node) {
			if (!node) {
				return;
			}
			openDialog({ type: 'rename', nodeId: node.id, name: node.name });
		}

		function openMoveDialog(node) {
			if (!node) {
				return;
			}
			openDialog({ type: 'move', nodeId: node.id, targetId: '' });
		}

		function openDeleteDialog(node) {
			if (!node) {
				return;
			}
			openDialog({ type: 'delete', nodeId: node.id });
		}

		function openImportDialog() {
			openDialog({ type: 'import', text: '', mode: 'replace', fileName: '' });
		}

		function removeModalDom() {
			var overlays = portal.querySelectorAll('.rm-modal-overlay');
			for (var i = 0; i < overlays.length; i += 1) {
				if (overlays[i].parentNode) {
					overlays[i].parentNode.removeChild(overlays[i]);
				}
			}
		}

		function captureModalFocusKey() {
			var active = document.activeElement;
			if (!active || !portal.contains(active)) {
				return '';
			}
			var holder = active.closest ? active.closest('[data-rm-modal-focus]') : null;
			return holder ? holder.getAttribute('data-rm-modal-focus') || '' : '';
		}

		function trapModalTab(event) {
			if (event.key !== 'Tab') {
				return;
			}
			var overlay = event.currentTarget;
			var raw = overlay.querySelectorAll('input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])');
			var list = [];
			for (var i = 0; i < raw.length; i += 1) {
				var node = raw[i];
				if (node.type === 'hidden') {
					continue;
				}
				if (node.getClientRects && node.getClientRects().length === 0 && node !== document.activeElement) {
					continue;
				}
				list.push(node);
			}
			if (!list.length) {
				event.preventDefault();
				return;
			}
			var first = list[0];
			var last = list[list.length - 1];
			if (event.shiftKey) {
				if (document.activeElement === first || !overlay.contains(document.activeElement)) {
					event.preventDefault();
					last.focus();
				}
			} else if (document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}

		function modalField(labelText, control) {
			return h('label', { class: 'rm-field' },
				h('span', { class: 'rm-label', text: labelText }),
				control);
		}

		function buildMoveBody(dialog) {
			var info = findNodeInfo(state.store.roots, dialog.nodeId);
			var excluded = info ? collectIds([info.node], {}) : {};
			var containers = collectContainers(state.store.roots, 0, []).filter(function (entry) {
				return !excluded[entry.node.id];
			});
			var targetValid = dialog.targetId === '' || containers.some(function (entry) { return entry.node.id === dialog.targetId; });
			if (!targetValid) {
				dialog.targetId = '';
			}
			var options = [];
			options.push(h('label', {
				class: 'rm-move-option' + (dialog.targetId === '' ? ' is-checked' : ''),
				dataset: { rmMoveTarget: '', rmModalFocus: 'move-root' },
			},
			h('input', {
				type: 'radio',
				name: 'move-target',
				value: '',
				checked: dialog.targetId === '',
				on: {
					change: function (event) {
						dialog.targetId = event.target.checked ? '' : dialog.targetId;
					},
				},
			}),
			h('span', { class: 'rm-move-icon', attrs: { 'aria-hidden': 'true' } }, icon('folder-open', 16)),
			h('span', { class: 'rm-move-name', text: lt('moveRoot') })));
			for (var i = 0; i < containers.length; i += 1) {
				var entry = containers[i];
				var node = entry.node;
				options.push(h('label', {
					class: 'rm-move-option' + (dialog.targetId === node.id ? ' is-checked' : ''),
					style: { 'padding-left': String(10 + entry.depth * 16) + 'px' },
					dataset: { rmMoveTarget: node.id, rmModalFocus: 'move-target:' + node.id },
				},
				h('input', {
					type: 'radio',
					name: 'move-target',
					value: node.id,
					checked: dialog.targetId === node.id,
					on: {
						change: function (event) {
							dialog.targetId = event.target.checked ? node.id : dialog.targetId;
						},
					},
				}),
				h('span', { class: 'rm-move-icon', attrs: { 'aria-hidden': 'true' } }, icon(node.type === 'folder' ? 'folder' : 'folder-library', 16)),
				h('span', { class: 'rm-move-name', text: node.name })));
			}
			return h('div', { class: 'rm-field' },
				h('p', { class: 'rm-help rm-move-hint', text: lt('moveHint') }),
				h('div', { class: 'rm-move-list', role: 'radiogroup', attrs: { 'aria-label': lt('moveTo') } }, options));
		}

		function importModeOption(dialog, value, label) {
			return h('label', { class: 'rm-radio' + (dialog.mode === value ? ' is-checked' : '') },
				h('input', {
					type: 'radio',
					name: 'import-mode',
					value: value,
					checked: dialog.mode === value,
					on: {
						change: function (event) {
							if (event.target.checked) {
								dialog.mode = value;
							}
						},
					},
				}),
				h('span', { text: label }));
		}

		function readFileText(file) {
			if (file && typeof file.text === 'function') {
				return file.text();
			}
			return new Promise(function (resolve, reject) {
				try {
					var reader = new FileReader();
					reader.onload = function () {
						resolve(String(reader.result == null ? '' : reader.result));
					};
					reader.onerror = function () {
						reject(reader.error || new Error('Unable to read file'));
					};
					reader.readAsText(file);
				} catch (error) {
					reject(error);
				}
			});
		}

		function onImportFileChange(event, dialog) {
			var file = event.target && event.target.files && event.target.files[0];
			if (!file) {
				return;
			}
			readFileText(file).then(function (text) {
				if (state.destroyed || state.dialog !== dialog) {
					return;
				}
				dialog.text = text;
				dialog.fileName = file.name || '';
				state.modalError = '';
				renderModal('text');
			}).catch(function (error) {
				if (state.destroyed || state.dialog !== dialog) {
					return;
				}
				state.modalError = lt('operationFailed', { detail: errorText(error) });
				renderModal('text');
			});
		}

		function buildImportBody(dialog) {
			return [
				h('div', { class: 'rm-field' },
					h('span', { class: 'rm-label', text: lt('importFile') }),
					h('div', { class: 'rm-file-row' },
						h('label', { class: 'rm-btn rm-file-pick' },
							icon('file', 15),
							h('span', { text: lt('importFile') }),
							h('input', {
								type: 'file',
								name: 'file',
								accept: '.json,application/json',
								class: 'rm-file-input',
								dataset: { rmImportFile: '1' },
								on: {
									change: function (event) {
										onImportFileChange(event, dialog);
									},
								},
							})),
						h('span', { class: 'rm-help rm-file-hint', text: dialog.fileName ? lt('importFileChosen', { name: dialog.fileName }) : lt('importFileHint') }))),
				modalField(lt('importPaste'), h('textarea', {
					class: 'rm-textarea',
					name: 'text',
					rows: 7,
					value: dialog.text,
					placeholder: lt('importPastePlaceholder'),
					dataset: { rmModalFocus: 'text' },
					on: {
						input: function (event) {
							dialog.text = event.target.value;
						},
					},
				})),
				h('div', { class: 'rm-field' },
					h('span', { class: 'rm-label', text: lt('importMode') }),
					h('div', { class: 'rm-radio-row', role: 'radiogroup', attrs: { 'aria-label': lt('importMode') } },
						importModeOption(dialog, 'replace', lt('importReplace')),
						importModeOption(dialog, 'merge', lt('importMerge')))),
			];
		}

		function buildPicker() {
			var picker = state.picker;
			if (!picker) {
				return null;
			}
			var entries = picker.entries || [];
			var head = h('div', { class: 'rm-picker-head' },
				h('span', { class: 'rm-picker-icon', attrs: { 'aria-hidden': 'true' } }, icon('folder-open', 15)),
				h('span', { class: 'rm-picker-path', title: picker.path || '', text: picker.path || '—' }));
			var list;
			if (picker.loading) {
				list = h('div', { class: 'rm-picker-status', role: 'status' },
					h('span', { class: 'rm-spinner rm-spinner-sm', attrs: { 'aria-hidden': 'true' } }),
					h('span', { text: lt('pickerLoading') }));
			} else if (picker.error) {
				list = h('div', { class: 'rm-picker-status is-error', role: 'alert' },
					icon('alert-circle', 15),
					h('span', { text: lt('pickerError', { detail: picker.error }) }));
			} else if (entries.length === 0) {
				list = h('div', { class: 'rm-picker-status', text: lt('pickerEmpty') });
			} else {
				list = h('div', { class: 'rm-picker-list', role: 'group', attrs: { 'aria-label': lt('pickerTitle') } },
					entries.map(function (entry, index) {
						return h('button', {
							type: 'button',
							class: 'rm-picker-item',
							title: entry.path,
							dataset: { rmPickerEntry: index, rmPickerPath: entry.path, rmModalFocus: 'picker-entry:' + index },
							on: {
								click: function () {
									browsePicker(entry.path, 'picker-entry:' + index);
								},
							},
						}, icon('folder', 16), h('span', { class: 'rm-picker-item-name', text: entry.name }), icon('chevron', 13));
					}));
			}
			var parent = picker.parent;
			var foot = h('div', { class: 'rm-picker-foot' },
				h('button', {
					type: 'button',
					class: 'rm-btn rm-btn-sm rm-picker-up',
					disabled: !parent || picker.loading === true,
					title: lt('pickerUp'),
					'aria-label': lt('pickerUp'),
					dataset: { rmPickerUp: '1' },
					on: {
						click: function () {
							if (parent) {
								browsePicker(parent, 'use');
							}
						},
					},
				}, icon('arrow-up', 14), h('span', { text: lt('pickerUp') })),
				h('button', {
					type: 'button',
					class: 'rm-btn rm-btn-primary rm-btn-sm rm-picker-use',
					disabled: picker.loading === true || !picker.path,
					dataset: { rmPickerUse: '1', rmModalFocus: 'use' },
					on: {
						click: function () {
							if (!state.dialog || state.dialog.type !== 'new') {
								return;
							}
							state.dialog.path = picker.path || '';
							state.picker = null;
							renderModal('path');
						},
					},
				}, icon('check-circle', 14), h('span', { text: lt('pickerUse') })));
			return h('div', { class: 'rm-picker', dataset: { rmPicker: '1' } }, head, list, foot);
		}

		function modalBodyFor(dialog) {
			var nodes = [];
			if (dialog.type === 'new' && !dialog.isFolder) {
				nodes.push(modalField(lt('newGroupName'), h('input', {
					class: 'rm-input',
					type: 'text',
					name: 'name',
					value: dialog.name,
					placeholder: lt('namePlaceholder'),
					maxlength: 120,
					autocomplete: 'off',
					dataset: { rmModalFocus: 'name' },
					on: {
						input: function (event) {
							dialog.name = event.target.value;
						},
					},
				})));
			} else if (dialog.type === 'new' && dialog.isFolder) {
				nodes.push(modalField(lt('folderDisplayName'), h('input', {
					class: 'rm-input',
					type: 'text',
					name: 'name',
					value: dialog.name,
					placeholder: lt('folderNamePlaceholder'),
					maxlength: 120,
					autocomplete: 'off',
					dataset: { rmModalFocus: 'name' },
					on: {
						input: function (event) {
							dialog.name = event.target.value;
						},
					},
				})));
				nodes.push(h('div', { class: 'rm-field' },
					h('label', { class: 'rm-label', attrs: { for: 'rm-path-input' }, text: lt('folderPath') }),
					h('div', { class: 'rm-field-row' },
						h('input', {
							id: 'rm-path-input',
							class: 'rm-input rm-path-input',
							type: 'text',
							name: 'path',
							value: dialog.path,
							placeholder: lt('folderPathPlaceholder'),
							autocomplete: 'off',
							spellcheck: 'false',
							dataset: { rmModalFocus: 'path' },
							on: {
								input: function (event) {
									dialog.path = event.target.value;
								},
							},
						}),
						h('button', {
							type: 'button',
							class: 'rm-btn rm-browse-btn',
							title: lt('pickerTitle'),
							dataset: { rmBrowse: '1' },
							on: {
								click: function () {
									openPicker();
								},
							},
						}, icon('folder-open', 15), h('span', { text: lt('browseDir') }))),
						buildPicker()));
			} else if (dialog.type === 'rename') {
				nodes.push(modalField(lt('renameLabel'), h('input', {
					class: 'rm-input',
					type: 'text',
					name: 'name',
					value: dialog.name,
					placeholder: lt('namePlaceholder'),
					maxlength: 120,
					autocomplete: 'off',
					dataset: { rmModalFocus: 'name' },
					on: {
						input: function (event) {
							dialog.name = event.target.value;
						},
					},
				})));
			} else if (dialog.type === 'move') {
				nodes.push(buildMoveBody(dialog));
			} else if (dialog.type === 'delete') {
				var info = findNodeInfo(state.store.roots, dialog.nodeId);
				var nodeName = info ? info.node.name : '';
				nodes.push(h('p', { class: 'rm-modal-message', text: lt('deleteConfirm', { name: nodeName }) }));
				nodes.push(h('div', { class: 'rm-modal-note' }, icon('info', 15), h('span', { text: lt('deleteNote') })));
			} else if (dialog.type === 'import') {
				nodes = nodes.concat(buildImportBody(dialog));
			}
			return nodes;
		}

		function renderModal(focusKey) {
			if (!state.dialog) {
				removeModalDom();
				return;
			}
			var dialog = state.dialog;
			var previous = typeof focusKey === 'string' && focusKey ? focusKey : captureModalFocusKey();
			var title = modalTitleFor(dialog);
			var isDanger = dialog.type === 'delete';
			var form = h('form', {
				class: 'rm-modal-form',
				novalidate: true,
				on: {
					submit: function (event) {
						event.preventDefault();
						submitDialog();
					},
					keydown: function (event) {
						if (event.key !== 'Enter') {
							return;
						}
						var tag = event.target && event.target.tagName ? event.target.tagName : '';
						if (tag === 'TEXTAREA' || tag === 'BUTTON') {
							return;
						}
						if (event.target && event.target.type === 'file') {
							return;
						}
						event.preventDefault();
						submitDialog();
					},
				},
			},
			h('div', { class: 'rm-modal-body' },
				state.modalError ? h('div', { class: 'rm-modal-error', role: 'alert', dataset: { rmModalError: '1' } }, icon('alert-circle', 15), h('span', { text: state.modalError })) : null,
				modalBodyFor(dialog)),
			h('div', { class: 'rm-modal-foot' },
				h('button', {
					type: 'button',
					class: 'rm-btn rm-modal-cancel',
					dataset: { rmModalCancel: 'cancel' },
					on: { click: function () { closeDialog(); } },
				}, h('span', { text: lt('cancel') })),
				h('button', {
					type: 'submit',
					class: 'rm-btn ' + (isDanger ? 'rm-btn-danger' : 'rm-btn-primary') + ' rm-modal-submit',
					dataset: { rmModalSubmit: dialog.type, rmModalFocus: 'submit' },
				}, icon(isDanger ? 'trash' : 'check-circle', 15), h('span', { text: modalSubmitLabelFor(dialog) }))));

			var overlay = h('div', {
				class: 'rm-modal-overlay',
				dataset: { rmModalOverlay: '1' },
				on: {
					mousedown: function (event) {
						if (event.target === overlay) {
							closeDialog();
						}
					},
					keydown: trapModalTab,
				},
			},
			h('div', {
				class: 'rm-modal',
				role: 'dialog',
				attrs: { 'aria-modal': 'true', 'aria-labelledby': 'rm-modal-title' },
				tabIndex: -1,
				dataset: { rmModal: dialog.type },
			},
			h('div', { class: 'rm-modal-head' },
				h('span', { class: 'rm-modal-icon', attrs: { 'aria-hidden': 'true' } }, icon(modalIconFor(dialog), 18)),
				h('h2', { class: 'rm-modal-title', id: 'rm-modal-title', text: title }),
				h('button', {
					type: 'button',
					class: 'rm-modal-close',
					title: lt('close'),
					'aria-label': lt('close'),
					dataset: { rmModalClose: '1' },
					on: { click: function () { closeDialog(); } },
				}, icon('close', 16))),
			form));

			removeModalDom();
			portal.appendChild(overlay);

			var candidates = [];
			if (previous) {
				candidates.push(previous);
			}
			var fallback = defaultModalFocus(dialog);
			if (fallback) {
				candidates.push(fallback);
			}
			candidates.push('name', 'text', 'submit');
			for (var i = 0; i < candidates.length; i += 1) {
				if (focusByKey(candidates[i], overlay, 'data-rm-modal-focus')) {
					return;
				}
			}
			var modal = overlay.querySelector('.rm-modal');
			if (modal) {
				try {
					modal.focus({ preventScroll: true });
				} catch (error) {
					/* 忽略 */
				}
			}
		}

		/* ────────────────────────────────────────────────── API / 加载 */

		function rtUrl(root) {
			return '/api/resource-tree?root=' + encodeURIComponent(String(root == null ? '' : root));
		}

		function parseApiText(text, status) {
			var data;
			if (!text) {
				data = {};
			} else {
				try {
					data = JSON.parse(text);
				} catch (error) {
					data = { error: text };
				}
			}
			if (!data || typeof data !== 'object') {
				data = { error: String(data) };
			}
			if (status && (status < 200 || status >= 300)) {
				var message = typeof data.error === 'string' && data.error
					? data.error
					: typeof data.message === 'string' && data.message
						? data.message
						: 'HTTP ' + status;
				throw new Error(message);
			}
			return data;
		}

		async function apiRequest(url, options) {
			var init = Object.assign({ credentials: 'same-origin', headers: { Accept: 'application/json' } }, options || {});
			var response;
			try {
				response = await fetch(url, init);
			} catch (error) {
				// 网络错误：保留原始信息，交给上层展示。
				throw new Error(errorText(error) || 'Network error');
			}
			var text = '';
			try {
				text = await response.text();
			} catch (error) {
				text = '';
			}
			return parseApiText(text, response.status);
		}

		function apiPost(url, payload) {
			return apiRequest(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
				body: JSON.stringify(payload || {}),
			});
		}

		function normalizeDevices(raw) {
			if (!Array.isArray(raw)) {
				return [];
			}
			var out = [];
			for (var i = 0; i < raw.length; i += 1) {
				if (raw[i] && typeof raw[i] === 'object') {
					out.push(raw[i]);
				}
			}
			return out;
		}

		function loadResources() {
			if (state.destroyed) {
				return Promise.resolve();
			}
			var root = state.root;
			var token = ++state.resourceToken;
			if (!root) {
				state.resourceLoading = false;
				state.resourceError = '';
				state.resourceLoaded = false;
				state.store = { version: 1, roots: [] };
				state.file = '';
				renderRoot();
				return Promise.resolve();
			}
			state.resourceLoading = true;
			state.resourceError = '';
			renderRoot();
			return apiRequest(rtUrl(root)).then(function (data) {
				if (state.destroyed || token !== state.resourceToken || state.root !== root) {
					return;
				}
				state.store = sanitizeStore(data && data.store);
				state.file = data && typeof data.file === 'string' ? data.file : '';
				state.resourceError = '';
				state.resourceLoaded = true;
				state.resourceLoading = false;
				if (state.selectedId && !findNodeInfo(state.store.roots, state.selectedId)) {
					state.selectedId = '';
				}
				var existing = collectIds(state.store.roots, {});
				Object.keys(state.collapsed).forEach(function (id) {
					if (!existing[id]) {
						delete state.collapsed[id];
					}
				});
				renderRoot();
			}).catch(function (error) {
				if (state.destroyed || token !== state.resourceToken || state.root !== root) {
					return;
				}
				state.resourceLoading = false;
				state.resourceError = errorText(error) || 'Error';
				renderRoot();
			});
		}

		function loadStorage(opts) {
			if (state.destroyed) {
				return Promise.resolve();
			}
			var announce = !!(opts && opts.announce === true);
			var token = ++state.storageToken;
			state.storageLoading = true;
			state.storageError = '';
			renderRoot();
			return apiRequest('/api/storage').then(function (data) {
				if (state.destroyed || token !== state.storageToken) {
					return;
				}
				state.devices = normalizeDevices(data && data.devices);
				state.storageLoaded = true;
				state.storageLoading = false;
				state.storageError = '';
				renderRoot();
				if (announce) {
					showNotice(lt('storageRefreshed', { count: state.devices.length }), 'ok');
				}
			}).catch(function (error) {
				if (state.destroyed || token !== state.storageToken) {
					return;
				}
				state.storageLoading = false;
				state.storageLoaded = true;
				state.devices = [];
				state.storageError = errorText(error) || 'Error';
				renderRoot();
				if (announce) {
					showNotice(lt('storageRefreshFailed', { detail: state.storageError }), 'error');
				}
			});
		}

		/** 写操作：POST /api/resource-tree，成功后更新 store；失败抛出（由调用方显示）。 */
		async function rtPost(action, extra) {
			var root = state.root;
			if (!root) {
				throw new Error(lt('noWorkspace'));
			}
			var payload = Object.assign({ action: action }, extra || {});
			var data = await apiPost(rtUrl(root), payload);
			if (data && data.error) {
				throw new Error(String(data.error));
			}
			if (state.destroyed) {
				return data || {};
			}
			if (state.root !== root) {
				throw new Error('Workspace changed');
			}
			if (data && data.store) {
				state.store = sanitizeStore(data.store);
				state.resourceLoaded = true;
			}
			if (data && typeof data.file === 'string') {
				state.file = data.file;
			}
			state.resourceError = '';
			return data || {};
		}

		/* ───────────────────────────────────────────────── 视图切换 / 生命周期 */

		function setTab(tab, focusTab) {
			if (state.destroyed) {
				return;
			}
			var next = tab === 'storage' ? 'storage' : 'resources';
			if (next === state.tab) {
				if (focusTab === true) {
					focusByKey('tab:' + next, container);
				}
				return;
			}
			closeMenu(false);
			if (state.dialog || state.picker) {
				closeDialog(false);
			}
			state.tab = next;
			state.notice = null;
			clearNoticeTimer();
			renderRoot();
			if (next === 'storage') {
				loadStorage({ announce: false });
			} else if (state.root && !state.resourceLoaded) {
				loadResources();
			}
			if (focusTab === true) {
				focusByKey('tab:' + next, container);
			}
		}

		function setRoot(root) {
			if (state.destroyed) {
				return;
			}
			var next = root == null ? '' : String(root);
			if (next === state.root) {
				return;
			}
			closeMenu(false);
			if (state.dialog || state.picker) {
				closeDialog(false);
			}
			state.root = next;
			state.selectedId = '';
			state.collapsed = {};
			state.store = { version: 1, roots: [] };
			state.file = '';
			state.resourceError = '';
			state.resourceLoading = false;
			state.resourceLoaded = false;
			state.notice = null;
			clearNoticeTimer();
			state.resourceToken += 1;
			renderRoot();
			if (next) {
				loadResources();
			}
		}

		function setAllowedRoots(roots) {
			if (state.destroyed) {
				return;
			}
			state.allowedRoots = normalizeRoots(roots);
			renderRoot();
		}

		function setLang(lang) {
			if (state.destroyed) {
				return;
			}
			var next = normalizeLang(lang);
			if (next === state.lang) {
				return;
			}
			closeMenu(false);
			state.lang = next;
			state.modalError = '';
			state.notice = null;
			clearNoticeTimer();
			renderRoot();
			if (state.dialog) {
				renderModal('');
			}
		}

		function activate() {
			if (state.destroyed) {
				return Promise.resolve();
			}
			if (state.tab === 'storage') {
				return loadStorage({ announce: false });
			}
			if (!state.root) {
				renderRoot();
				return Promise.resolve();
			}
			return loadResources();
		}

		function refresh() {
			return activate();
		}

		/* ───────────────────────────────────────────────────── 节点动作 */

		function callCallback(name, args, errorTemplate) {
			var fn = state.callbacks && state.callbacks[name];
			if (typeof fn !== 'function') {
				showNotice(lt(errorTemplate || 'operationFailed', { detail: lt('callbackMissing') }), 'error');
				return Promise.resolve({ ok: false, missing: true });
			}
			try {
				return Promise.resolve(fn.apply(state.callbacks, args)).then(function (value) {
					return { ok: true, value: value };
				}, function (error) {
					if (!state.destroyed) {
						showNotice(lt(errorTemplate || 'operationFailed', { detail: errorText(error) }), 'error');
					}
					return { ok: false, error: error };
				});
			} catch (error) {
				if (!state.destroyed) {
					showNotice(lt(errorTemplate || 'operationFailed', { detail: errorText(error) }), 'error');
				}
				return Promise.resolve({ ok: false, error: error });
			}
		}

		function resolvedFolderTarget(node) {
			if (!node || node.type !== 'folder') {
				return '';
			}
			var target = resolveStoredPath(node.path, state.root, state.platform);
			if (!target) {
				showNotice(lt('unresolvedPath', { path: node.path || '' }), 'error');
				return '';
			}
			return target;
		}

		function activateNode(node) {
			if (!node || state.destroyed) {
				return;
			}
			state.selectedId = node.id;
			if (node.type === 'folder') {
				var target = resolvedFolderTarget(node);
				if (!target) {
					return;
				}
				renderRoot();
				callCallback('openFolder', [target], 'openFailed');
				return;
			}
			renderRoot();
			showNotice(lt('groupNotBrowsable'), 'info');
		}

		function toggleCollapsed(id) {
			if (state.destroyed) {
				return;
			}
			if (state.collapsed[id] === true) {
				delete state.collapsed[id];
			} else {
				state.collapsed[id] = true;
			}
			renderRoot();
		}

		function browseFolderNode(node) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			callCallback('openFolder', [target], 'openFailed');
		}

		function openNodeCompare(node) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			callCallback('openCompare', [target], 'openFailed');
		}

		function openCompareRoot() {
			if (!state.root) {
				return;
			}
			callCallback('openCompare', [state.root], 'openFailed');
		}

		function openNodeExplorer(node) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			callCallback('openSystemExplorer', [target], 'openFailed');
		}

		function openNodeBuiltinTerminal(node) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			callCallback('openBuiltinTerminal', [target], 'openFailed');
		}

		function openNodeSystemTerminal(node, kind) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			callCallback('openSystemTerminal', [target, kind], 'openFailed');
		}

		function copyPathValue(target) {
			var value = String(target == null ? '' : target);
			if (!value) {
				showNotice(lt('copyFailed'), 'error');
				return;
			}
			var fn = state.callbacks && state.callbacks.copyPath;
			if (typeof fn !== 'function') {
				try {
					if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
						navigator.clipboard.writeText(value).then(function () {
							showNotice(lt('copied'), 'ok');
						}, function (error) {
							showNotice(lt('copyFailedDetail', { detail: errorText(error) }), 'error');
						});
						return;
					}
				} catch (error) {
					/* 继续走失败提示 */
				}
				showNotice(lt('copyFailed'), 'error');
				return;
			}
			try {
				Promise.resolve(fn.call(state.callbacks, value)).then(function (result) {
					if (state.destroyed) {
						return;
					}
					if (result === false) {
						showNotice(lt('copyFailed'), 'error');
					} else {
						showNotice(lt('copied'), 'ok');
					}
				}, function (error) {
					if (!state.destroyed) {
						showNotice(lt('copyFailedDetail', { detail: errorText(error) }), 'error');
					}
				});
			} catch (error) {
				showNotice(lt('copyFailedDetail', { detail: errorText(error) }), 'error');
			}
		}

		function copyNodePath(node) {
			var target = resolvedFolderTarget(node);
			if (!target) {
				return;
			}
			copyPathValue(target);
		}

		/* ──────────────────────────────────────────────── 存储器挂载点动作 */

		function openMountFolder(path) {
			if (!path) {
				return;
			}
			callCallback('openFolder', [path], 'openFailed');
		}

		function openMountExplorer(path) {
			if (!path) {
				return;
			}
			callCallback('openSystemExplorer', [path], 'openFailed');
		}

		function openMountBuiltinTerminal(path) {
			if (!path) {
				return;
			}
			callCallback('openBuiltinTerminal', [path], 'openFailed');
		}

		function openMountTerminal(path) {
			if (!path) {
				return;
			}
			callCallback('openSystemTerminal', [path, windowsPlatform() ? 'windows-powershell' : 'linux-terminal'], 'openFailed');
		}

		/* ───────────────────────────────────────────────────── 目录选择器 */

		function openPicker() {
			var dialog = state.dialog;
			if (!dialog || dialog.type !== 'new' || !dialog.isFolder) {
				return;
			}
			var typed = String(dialog.path == null ? '' : dialog.path).trim();
			var resolved = typed ? resolveStoredPath(typed, state.root, state.platform) : '';
			var start = resolved || state.root || '';
			if (!start) {
				state.picker = { path: '', entries: [], loading: false, error: lt('invalidPath'), parent: null };
				renderModal('use');
				return;
			}
			browsePicker(start, 'use');
		}

		function browsePicker(path, focusKey) {
			var dialog = state.dialog;
			if (!dialog || dialog.type !== 'new' || !dialog.isFolder) {
				return;
			}
			var target = String(path == null ? '' : path);
			if (!target) {
				state.picker = { path: '', entries: [], loading: false, error: lt('invalidPath'), parent: null };
				renderModal('use');
				return;
			}
			var picker = {
				path: target,
				entries: [],
				loading: true,
				error: '',
				parent: parentDirectory(target, windowsPlatform()),
			};
			state.picker = picker;
			renderModal(focusKey || 'use');
			apiRequest('/api/tree?path=' + encodeURIComponent(target)).then(function (data) {
				if (state.destroyed || state.picker !== picker) {
					return;
				}
				var rows = Array.isArray(data && data.entries) ? data.entries : [];
				var entries = [];
				for (var i = 0; i < rows.length; i += 1) {
					var row = rows[i];
					if (!row || row.isDirectory !== true) {
						continue;
					}
					var rowPath = typeof row.path === 'string' ? row.path : '';
					if (!rowPath) {
						continue;
					}
					entries.push({
						name: typeof row.name === 'string' && row.name ? row.name : rowPath,
						path: rowPath,
					});
				}
				picker.path = typeof data.path === 'string' && data.path ? data.path : target;
				picker.entries = entries;
				picker.loading = false;
				picker.error = '';
				picker.parent = parentDirectory(picker.path, windowsPlatform());
				renderModal(entries.length > 0 ? 'picker-entry:0' : 'use');
			}).catch(function (error) {
				if (state.destroyed || state.picker !== picker) {
					return;
				}
				picker.loading = false;
				picker.entries = [];
				picker.error = errorText(error) || 'Error';
				picker.parent = parentDirectory(picker.path, windowsPlatform());
				renderModal('use');
			});
		}

		/* ───────────────────────────────────────────────────────── 对话框提交 */

		function errorFocusFor(dialog) {
			if (dialog.type === 'new' || dialog.type === 'rename') {
				return dialog.isFolder && dialog.path ? 'name' : 'name';
			}
			if (dialog.type === 'import') {
				return 'text';
			}
			return 'submit';
		}

		async function runWrite(dialog, request, successMessage, focusNodeId) {
			if (state.submitting) {
				return;
			}
			state.submitting = true;
			var beforeIds = collectIds(state.store.roots, {});
			try {
				await request();
			} catch (error) {
				state.submitting = false;
				if (!state.destroyed && state.dialog === dialog) {
					state.modalError = errorText(error) || 'Error';
					renderModal(errorFocusFor(dialog));
				}
				return;
			}
			state.submitting = false;
			if (state.destroyed) {
				return;
			}
			var newId = findNewNodeId(beforeIds, state.store);
			var targetFocus = focusNodeId || newId || '';
			if (targetFocus) {
				state.selectedId = targetFocus;
				var chain = ancestorIds(state.store, targetFocus);
				for (var i = 0; i < chain.length; i += 1) {
					delete state.collapsed[chain[i]];
				}
			}
			if (state.selectedId && !findNodeInfo(state.store.roots, state.selectedId)) {
				state.selectedId = '';
			}
			if (state.dialog === dialog) {
				closeDialog();
			}
			showNotice(successMessage, 'ok');
			if (targetFocus) {
				focusByKey('row:' + targetFocus, container);
			}
		}

		async function submitDialog() {
			var dialog = state.dialog;
			if (!dialog || state.destroyed || state.submitting) {
				return;
			}
			state.modalError = '';
			if (dialog.type === 'new') {
				var name = String(dialog.name == null ? '' : dialog.name).trim();
				if (!name) {
					state.modalError = lt('invalidName');
					renderModal('name');
					return;
				}
				var parentId = typeof dialog.parentId === 'string' ? dialog.parentId : '';
				if (dialog.isFolder) {
					var rawPath = String(dialog.path == null ? '' : dialog.path).trim();
					if (!rawPath) {
						state.modalError = lt('invalidPath');
						renderModal('path');
						return;
					}
					var stored = toStoredFolderPath(rawPath, state.root, state.platform);
					await runWrite(dialog, function () {
						return rtPost('addFolder', { parentId: parentId || undefined, name: name, path: stored });
					}, lt('addFolderSuccess', { name: name }), '');
				} else {
					await runWrite(dialog, function () {
						return rtPost('addGroup', { parentId: parentId || undefined, name: name });
					}, lt('addGroupSuccess', { name: name }), '');
				}
				return;
			}
			if (dialog.type === 'rename') {
				var info = findNodeInfo(state.store.roots, dialog.nodeId);
				if (!info) {
					state.modalError = lt('nodeMissing');
					renderModal('name');
					return;
				}
				var newName = String(dialog.name == null ? '' : dialog.name).trim();
				if (!newName) {
					state.modalError = lt('invalidName');
					renderModal('name');
					return;
				}
				await runWrite(dialog, function () {
					return rtPost('rename', { id: dialog.nodeId, name: newName });
				}, lt('renameSuccess', { name: newName }), dialog.nodeId);
				return;
			}
			if (dialog.type === 'move') {
				var moveInfo = findNodeInfo(state.store.roots, dialog.nodeId);
				if (!moveInfo) {
					state.modalError = lt('nodeMissing');
					renderModal('submit');
					return;
				}
				var targetId = typeof dialog.targetId === 'string' ? dialog.targetId : '';
				await runWrite(dialog, function () {
					return rtPost('move', { id: dialog.nodeId, parentId: targetId || undefined, index: -1 });
				}, lt('moved', { name: moveInfo.node.name }), dialog.nodeId);
				return;
			}
			if (dialog.type === 'delete') {
				var deleteInfo = findNodeInfo(state.store.roots, dialog.nodeId);
				var deleteName = deleteInfo ? deleteInfo.node.name : '';
				await runWrite(dialog, function () {
					return rtPost('remove', { id: dialog.nodeId });
				}, lt('removeSuccess', { name: deleteName }), '');
				return;
			}
			if (dialog.type === 'import') {
				var text = String(dialog.text == null ? '' : dialog.text);
				if (!text.trim()) {
					state.modalError = lt('importRequired');
					renderModal('text');
					return;
				}
				var mode = dialog.mode === 'merge' ? 'merge' : 'replace';
				state.submitting = true;
				var data;
				try {
					data = await rtPost('import', { text: text, mode: mode });
				} catch (error) {
					state.submitting = false;
					if (!state.destroyed && state.dialog === dialog) {
						state.modalError = errorText(error) || 'Error';
						renderModal('text');
					}
					return;
				}
				state.submitting = false;
				if (state.destroyed) {
					return;
				}
				var count = countNodes(state.store.roots);
				if (mode === 'replace') {
					state.selectedId = '';
					state.collapsed = {};
				}
				if (state.dialog === dialog) {
					closeDialog();
				}
				var warnings = Array.isArray(data && data.warnings) ? data.warnings.filter(function (item) { return typeof item === 'string' && item; }) : [];
				if (warnings.length > 0) {
					showNotice(lt('importSuccessWarnings', { count: count, detail: warnings.join('; ') }), 'info');
				} else {
					showNotice(lt('importSuccess', { count: count }), 'ok');
				}
				return;
			}
		}

		/* ─────────────────────────────────────────────────────── 导出 / 打开 JSON */

		function triggerDownload(text, filename) {
			var blob = new Blob([text], { type: 'application/json' });
			var url = URL.createObjectURL(blob);
			var anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = filename;
			anchor.style.display = 'none';
			document.body.appendChild(anchor);
			try {
				anchor.click();
			} finally {
				if (anchor.parentNode) {
					anchor.parentNode.removeChild(anchor);
				}
				setTimeout(function () {
					try {
						URL.revokeObjectURL(url);
					} catch (error) {
						/* 忽略 */
					}
				}, 2000);
			}
		}

		async function exportTree() {
			if (!state.root || state.destroyed) {
				return;
			}
			try {
				var data = await rtPost('export', {});
				if (!data || typeof data.text !== 'string') {
					throw new Error('Missing export text');
				}
				state.lastExportText = data.text;
				triggerDownload(data.text, DOWNLOAD_NAME);
				showNotice(lt('exportSuccess'), 'ok');
			} catch (error) {
				if (!state.destroyed) {
					showNotice(lt('exportFailed', { detail: errorText(error) }), 'error');
				}
			}
		}

		async function openJsonFile() {
			if (!state.root || state.destroyed) {
				return;
			}
			var data;
			try {
				data = await rtPost('ensure', {});
			} catch (error) {
				if (!state.destroyed) {
					showNotice(lt('openJsonFailed', { detail: errorText(error) }), 'error');
				}
				return;
			}
			if (state.destroyed) {
				return;
			}
			var file = data && typeof data.file === 'string' && data.file ? data.file : state.file;
			if (!file) {
				showNotice(lt('openJsonFailed', { detail: lt('callbackMissing') }), 'error');
				return;
			}
			var fn = state.callbacks && state.callbacks.openFile;
			if (typeof fn !== 'function') {
				showNotice(lt('openJsonFallback', { file: file }), 'info');
				return;
			}
			try {
				await fn.call(state.callbacks, file);
			} catch (error) {
				showNotice(lt('openJsonFailed', { detail: errorText(error) }), 'error');
				return;
			}
			showNotice(lt('openJsonSuccess'), 'ok');
		}

		/* ───────────────────────────────────────────────────── 上移 / 下移 / 移动 */

		async function moveSibling(node, delta) {
			if (!node || state.destroyed) {
				return;
			}
			var action = delta < 0 ? 'moveUp' : 'moveDown';
			try {
				await rtPost(action, { id: node.id });
			} catch (error) {
				if (!state.destroyed) {
					showNotice(lt('operationFailed', { detail: errorText(error) }), 'error');
				}
				return;
			}
			if (state.destroyed) {
				return;
			}
			state.selectedId = node.id;
			showNotice(delta < 0 ? lt('movedUp', { name: node.name }) : lt('movedDown', { name: node.name }), 'ok');
			focusByKey('row:' + node.id, container);
		}

		async function moveNodeTo(id, targetId) {
			if (!id || state.destroyed) {
				return;
			}
			var info = findNodeInfo(state.store.roots, id);
			if (!info) {
				return;
			}
			var node = info.node;
			if (targetId && (targetId === id || collectIds([node], {})[targetId])) {
				return;
			}
			try {
				await rtPost('move', { id: id, parentId: targetId || undefined, index: -1 });
			} catch (error) {
				if (!state.destroyed) {
					showNotice(lt('operationFailed', { detail: errorText(error) }), 'error');
				}
				return;
			}
			if (state.destroyed) {
				return;
			}
			state.selectedId = id;
			var chain = ancestorIds(state.store, id);
			for (var i = 0; i < chain.length; i += 1) {
				delete state.collapsed[chain[i]];
			}
			if (targetId) {
				var targetChain = ancestorIds(state.store, targetId);
				for (var j = 0; j < targetChain.length; j += 1) {
					delete state.collapsed[targetChain[j]];
				}
			}
			showNotice(lt('moved', { name: node.name }), 'ok');
			focusByKey('row:' + id, container);
		}

		/* ───────────────────────────────────────────────────────── 拖拽 */

		function dragNodeIdFromEvent(event) {
			if (state.draggingId && findNodeInfo(state.store.roots, state.draggingId)) {
				return state.draggingId;
			}
			try {
				var dt = event && event.dataTransfer;
				if (!dt) {
					return '';
				}
				var raw = dt.getData('application/x-wispkit-node') || dt.getData('text/plain') || '';
				if (raw && findNodeInfo(state.store.roots, raw)) {
					return raw;
				}
			} catch (error) {
				/* 忽略 */
			}
			return '';
		}

		function canDropInto(draggedId, targetId) {
			if (!draggedId) {
				return false;
			}
			var info = findNodeInfo(state.store.roots, draggedId);
			if (!info) {
				return false;
			}
			if (!targetId) {
				return true;
			}
			if (targetId === draggedId) {
				return false;
			}
			return !collectIds([info.node], {})[targetId];
		}

		function clearDropHighlights() {
			var marked = container.querySelectorAll('.is-drop-target, .is-drop-over, .is-dragover, .is-dragging');
			for (var i = 0; i < marked.length; i += 1) {
				marked[i].classList.remove('is-drop-target');
				marked[i].classList.remove('is-drop-over');
				marked[i].classList.remove('is-dragover');
				marked[i].classList.remove('is-dragging');
			}
			var zone = container.querySelector('.rm-root-drop');
			if (zone) {
				var label = zone.querySelector('.rm-root-drop-label');
				if (label) {
					label.textContent = lt('rootDrop');
				}
			}
		}

		function onRowDragStart(event, node, row) {
			state.draggingId = node.id;
			try {
				if (event.dataTransfer) {
					event.dataTransfer.effectAllowed = 'move';
					event.dataTransfer.setData('application/x-wispkit-node', node.id);
					event.dataTransfer.setData('text/plain', node.id);
				}
			} catch (error) {
				/* 忽略 */
			}
			row.classList.add('is-dragging');
			event.stopPropagation();
		}

		function onRowDragEnd(event, row) {
			state.draggingId = null;
			row.classList.remove('is-dragging');
			clearDropHighlights();
		}

		function onRowDragOver(event, node, row) {
			var draggedId = dragNodeIdFromEvent(event);
			if (!draggedId || !canDropInto(draggedId, node.id)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			try {
				if (event.dataTransfer) {
					event.dataTransfer.dropEffect = 'move';
				}
			} catch (error) {
				/* 忽略 */
			}
			var others = container.querySelectorAll('.is-drop-target');
			for (var i = 0; i < others.length; i += 1) {
				if (others[i] !== row) {
					others[i].classList.remove('is-drop-target');
				}
			}
			row.classList.add('is-drop-target');
		}

		function onRowDragLeave(event, row) {
			if (event.relatedTarget && row.contains(event.relatedTarget)) {
				return;
			}
			row.classList.remove('is-drop-target');
		}

		function onRowDrop(event, node, row) {
			event.preventDefault();
			event.stopPropagation();
			var draggedId = dragNodeIdFromEvent(event);
			var valid = draggedId && canDropInto(draggedId, node.id);
			row.classList.remove('is-drop-target');
			clearDropHighlights();
			state.draggingId = null;
			if (valid) {
				moveNodeTo(draggedId, node.id);
			}
		}

		function onTreeDragOver(event) {
			if (event.target !== event.currentTarget) {
				return;
			}
			var draggedId = dragNodeIdFromEvent(event);
			if (!draggedId) {
				return;
			}
			event.preventDefault();
			try {
				if (event.dataTransfer) {
					event.dataTransfer.dropEffect = 'move';
				}
			} catch (error) {
				/* 忽略 */
			}
			event.currentTarget.classList.add('is-drop-over');
		}

		function onTreeDragLeave(event) {
			if (event.target !== event.currentTarget) {
				return;
			}
			if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) {
				return;
			}
			event.currentTarget.classList.remove('is-drop-over');
		}

		function onTreeDrop(event) {
			if (event.target !== event.currentTarget) {
				return;
			}
			event.preventDefault();
			var draggedId = dragNodeIdFromEvent(event);
			event.currentTarget.classList.remove('is-drop-over');
			state.draggingId = null;
			if (draggedId) {
				moveNodeTo(draggedId, '');
			}
		}

		function onRootDropDragOver(event) {
			var draggedId = dragNodeIdFromEvent(event);
			if (!draggedId) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			try {
				if (event.dataTransfer) {
					event.dataTransfer.dropEffect = 'move';
				}
			} catch (error) {
				/* 忽略 */
			}
			var zone = event.currentTarget;
			zone.classList.add('is-dragover');
			var label = zone.querySelector('.rm-root-drop-label');
			if (label) {
				label.textContent = lt('rootDropActive');
			}
		}

		function onRootDropDragLeave(event) {
			var zone = event.currentTarget;
			if (event.relatedTarget && zone.contains(event.relatedTarget)) {
				return;
			}
			zone.classList.remove('is-dragover');
			var label = zone.querySelector('.rm-root-drop-label');
			if (label) {
				label.textContent = lt('rootDrop');
			}
		}

		function onRootDropDrop(event) {
			event.preventDefault();
			event.stopPropagation();
			var draggedId = dragNodeIdFromEvent(event);
			clearDropHighlights();
			state.draggingId = null;
			if (draggedId) {
				moveNodeTo(draggedId, '');
			}
		}

		/* ───────────────────────────────────────────────────── 键盘导航 */

		function visibleRows() {
			var host = container.querySelector('[data-rm-tree]');
			if (!host) {
				return [];
			}
			return Array.prototype.slice.call(host.querySelectorAll('.rm-node-row'));
		}

		function focusRow(id) {
			var rows = visibleRows();
			for (var i = 0; i < rows.length; i += 1) {
				if (rows[i].getAttribute('data-rm-node-id') === id) {
					try {
						rows[i].focus();
					} catch (error) {
						/* 忽略 */
					}
					try {
						rows[i].scrollIntoView({ block: 'nearest' });
					} catch (scrollError) {
						/* 忽略 */
					}
					return true;
				}
			}
			return false;
		}

		function onTreeKeydown(event) {
			if (event.target !== event.currentTarget) {
				return;
			}
			if (event.key === 'ArrowDown' || event.key === 'Home') {
				var rows = visibleRows();
				if (rows.length > 0) {
					event.preventDefault();
					rows[0].focus();
				}
			}
		}

		function onRowKeydown(event, node) {
			if (event.target !== event.currentTarget) {
				return;
			}
			var key = event.key;
			if (key === 'Enter' || key === ' ') {
				event.preventDefault();
				activateNode(node);
				return;
			}
			if (key === 'ContextMenu' || (event.shiftKey && key === 'F10')) {
				event.preventDefault();
				var rect = event.currentTarget.getBoundingClientRect();
				openMenu(node, { x: rect.left + 24, y: rect.bottom + 4 }, 'row:' + node.id);
				return;
			}
			var rows = visibleRows();
			var index = -1;
			for (var i = 0; i < rows.length; i += 1) {
				if (rows[i].getAttribute('data-rm-node-id') === node.id) {
					index = i;
					break;
				}
			}
			var focusAt = function (position) {
				if (position >= 0 && position < rows.length) {
					try {
						rows[position].focus();
					} catch (error) {
						/* 忽略 */
					}
				}
			};
			var hasChildren = !!(node.children && node.children.length > 0);
			if (key === 'ArrowDown') {
				event.preventDefault();
				focusAt(index + 1);
			} else if (key === 'ArrowUp') {
				event.preventDefault();
				focusAt(index - 1);
			} else if (key === 'Home') {
				event.preventDefault();
				focusAt(0);
			} else if (key === 'End') {
				event.preventDefault();
				focusAt(rows.length - 1);
			} else if (key === 'ArrowRight') {
				event.preventDefault();
				if (!hasChildren) {
					return;
				}
				if (state.collapsed[node.id] === true) {
					delete state.collapsed[node.id];
					renderRoot();
					focusRow(node.id);
				} else {
					focusRow(node.children[0].id);
				}
			} else if (key === 'ArrowLeft') {
				event.preventDefault();
				if (hasChildren && state.collapsed[node.id] !== true) {
					state.collapsed[node.id] = true;
					renderRoot();
					focusRow(node.id);
					return;
				}
				var info = findNodeInfo(state.store.roots, node.id);
				if (info && info.parent) {
					focusRow(info.parent.id);
				}
			}
		}

		/* ───────────────────────────────────────────────────── 全局键盘 */

		function onDocumentKeydown(event) {
			if (state.destroyed) {
				return;
			}
			if (event.key !== 'Escape' && event.key !== 'Esc') {
				return;
			}
			if (state.menu) {
				event.preventDefault();
				event.stopPropagation();
				closeMenu(true);
				return;
			}
			if (state.dialog || state.picker) {
				event.preventDefault();
				event.stopPropagation();
				closeDialog();
			}
			// 没有任何弹层时不拦截，Escape 交还给 shell（例如关闭抽屉 / 面板）。
		}

		/* ───────────────────────────────────────────────────── 实例 API */

		function getState() {
			return {
				root: state.root,
				tab: state.tab,
				store: cloneJson(state.store),
				file: state.file,
				devices: cloneJson(state.devices),
				loading: state.tab === 'resources' ? state.resourceLoading : state.storageLoading,
				error: state.tab === 'resources' ? state.resourceError : state.storageError,
				selectedId: state.selectedId,
				dialog: state.dialog ? state.dialog.type : '',
				menuOpen: !!state.menu,
				resourceLoading: state.resourceLoading,
				storageLoading: state.storageLoading,
				lastExportText: state.lastExportText || '',
			};
		}

		function destroy() {
			if (state.destroyed) {
				return;
			}
			state.destroyed = true;
			state.resourceToken += 1;
			state.storageToken += 1;
			clearNoticeTimer();
			closeMenu(false);
			removeModalDom();
			try {
				if (portal && portal.parentNode) {
					portal.parentNode.removeChild(portal);
				}
			} catch (error) {
				/* 忽略 */
			}
			document.removeEventListener('keydown', onDocumentKeydown, true);
			clearNode(container);
			container.classList.remove('rm-root');
			if (container.__wispkitResourceManager === instance) {
				try {
					delete container.__wispkitResourceManager;
				} catch (error) {
					container.__wispkitResourceManager = null;
				}
			}
		}

		document.addEventListener('keydown', onDocumentKeydown, true);
		renderRoot();
		if (state.root) {
			loadResources();
		}

		var instance = {
			setRoot: setRoot,
			setAllowedRoots: setAllowedRoots,
			setLang: setLang,
			activate: activate,
			refresh: refresh,
			setTab: setTab,
			getState: getState,
			destroy: destroy,
		};
		container.__wispkitResourceManager = instance;
		return instance;
	}

	window.WispkitResourceManager = {
		mount: mount,
		version: '1.0.0',
	};
})();
