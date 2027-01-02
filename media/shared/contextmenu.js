/**
 * 页面内的右键菜单：图片 / 图表 / 子树浏览 / 对比浏览共用。
 * 做成自绘浮层而不是请求宿主的原生菜单 —— VS Code 没有"从 webview 弹原生上下文菜单"的 API，
 * 而自绘能精确知道右键点在哪个元素上。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * 指针离开带子项的条目后，子菜单延迟这么久才关闭。
 *
 * 不能立即关：子菜单是 `body` 上的兄弟节点，不是条目的子节点，所以指针从条目
 * 滑向子菜单时**必然**先触发条目的 `pointerleave`。立即删除的话，指针落下时
 * 子菜单已经不在了，用户永远点不到子项 —— 这就是「鼠标一进入子菜单就消失」。
 */
const SUBMENU_CLOSE_DELAY = 220;

function makeIcon(doc, name) {
	const svg = doc.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('class', 'wispkit-menu-icon-svg');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('focusable', 'false');
	const use = doc.createElementNS(SVG_NS, 'use');
	use.setAttribute('href', `#wispkit-icon-${name}`);
	svg.appendChild(use);
	return svg;
}

export function createContextMenu(options = {}) {
	const doc = options.document ?? (typeof document !== 'undefined' ? document : null);
	/** 菜单关闭回调（子树浏览用它把「操作」按钮的 aria-expanded 同步回 false）。 */
	const onClose = typeof options.onClose === 'function' ? options.onClose : null;
	let menu = null;
	let submenu = null;
	/** 当前子菜单属于哪个条目 —— 同一个条目重复 hover 时只取消待关闭，不重建 DOM。 */
	let submenuOwner = null;
	let submenuTimer = null;

	const cancelSubmenuClose = () => {
		if (submenuTimer !== null) {
			clearTimeout(submenuTimer);
			submenuTimer = null;
		}
	};

	const closeSubmenu = () => {
		cancelSubmenuClose();
		submenuOwner = null;
		if (submenu) {
			submenu.remove();
			submenu = null;
		}
	};

	/** 延迟关闭：指针正从条目滑向子菜单时，这段时间里 `pointerenter` 会把它取消掉。 */
	const scheduleSubmenuClose = () => {
		cancelSubmenuClose();
		submenuTimer = setTimeout(() => {
			submenuTimer = null;
			closeSubmenu();
		}, SUBMENU_CLOSE_DELAY);
	};

	const close = () => {
		closeSubmenu();
		if (menu) {
			menu.remove();
			menu = null;
			onClose?.();
			return true;
		}
		return false;
	};

	const place = (x, y) => {
		// jsdom / 未布局时 clientWidth 是 0，退回视口宽度，否则坐标会被夹成 0
		const viewportWidth = doc.documentElement?.clientWidth || doc.defaultView?.innerWidth || 0;
		const viewportHeight = doc.documentElement?.clientHeight || doc.defaultView?.innerHeight || 0;
		const rect = menu.getBoundingClientRect();
		const left = Math.max(0, Math.min(x, viewportWidth - rect.width - 4));
		const top = Math.max(0, Math.min(y, viewportHeight - rect.height - 4));
		menu.style.left = `${left}px`;
		menu.style.top = `${top}px`;
	};

	/**
	 * 把一组菜单项渲染成浮层元素。主菜单与二级菜单共用同一套渲染，
	 * 差别只在定位位置（`openSubmenu` 会额外加 `.wispkit-submenu`）。
	 */
	const renderItems = items => {
		const el = doc.createElement('div');
		el.className = 'wispkit-menu';
		el.setAttribute('role', 'menu');

		for (const item of items) {
			if (item.separator) {
				const separator = doc.createElement('div');
				separator.className = 'wispkit-menu-separator';
				el.appendChild(separator);
				continue;
			}
			const children = Array.isArray(item.children) && item.children.length > 0 ? item.children : null;
			const button = doc.createElement('button');
			button.type = 'button';
			button.className = 'wispkit-menu-item';
			button.setAttribute('role', 'menuitem');
			if (item.title) {
				button.title = String(item.title);
			}
			if (item.icon) {
				button.appendChild(makeIcon(doc, item.icon));
			}
			const label = doc.createElement('span');
			label.className = 'wispkit-menu-label';
			label.textContent = item.label;
			button.appendChild(label);
			if (item.badge) {
				const badge = doc.createElement('span');
				badge.className = 'wispkit-menu-badge';
				badge.textContent = String(item.badge);
				button.appendChild(badge);
			}
			if (children) {
				button.classList.add('has-submenu');
				button.setAttribute('aria-haspopup', 'menu');
				const arrow = doc.createElement('span');
				arrow.className = 'wispkit-menu-arrow';
				arrow.setAttribute('aria-hidden', 'true');
				arrow.textContent = '▸';
				button.appendChild(arrow);
			}
			/*
			 * 不可用项两种形态：
			 * - 普通 disabled：原生 disabled（不可聚焦、不可点），保持旧行为；
			 * - 带 explain 的 disabled：视觉仍淡（is-disabled）+ aria-disabled，但不加原生
			 *   disabled —— 要让它可点/可键盘触发，点击时解释「为什么不能用」而不是执行命令。
			 */
			const disabled = item.disabled === true;
			const explain = typeof item.explain === 'function' ? item.explain : null;
			if (disabled && !explain) {
				button.disabled = true;
				button.classList.add('is-disabled');
			} else if (disabled) {
				button.setAttribute('aria-disabled', 'true');
				button.classList.add('is-disabled');
			}
			button.addEventListener('click', event => {
				if (disabled) {
					event.preventDefault();
					event.stopPropagation();
					if (explain) {
						close();
						explain();
					}
					return;
				}
				if (children) {
					// 有子项的条目不执行自身动作，只展开二级菜单
					event.stopPropagation();
					openSubmenu(button, children);
					return;
				}
				close();
				item.run?.();
			});
			if (children && !disabled) {
				button.addEventListener('pointerenter', () => {
					// 指针可能是从子菜单滑回来的：先取消待关闭，再确保子菜单在位
					cancelSubmenuClose();
					openSubmenu(button, children);
				});
				button.addEventListener('pointerleave', scheduleSubmenuClose);
			}
			el.appendChild(button);
		}

		return el;
	};

	/**
	 * 二级菜单：定位在主菜单右边缘，右边放不下就翻到左侧。
	 * 坐标与主菜单同样按视口算（主菜单也是拿指针的 clientX / clientY 当 left / top）。
	 */
	const openSubmenu = (button, items) => {
		if (!doc || !items || items.length === 0) {
			return;
		}
		// 同一个条目重复 hover：子菜单已经在位，只把待关闭取消掉，不重建 DOM（重建会闪）
		if (submenu && submenuOwner === button) {
			cancelSubmenuClose();
			return;
		}
		closeSubmenu();
		submenu = renderItems(items);
		submenu.classList.add('wispkit-submenu');
		submenuOwner = button;
		// 子菜单自己是 body 上的兄弟节点：进入时取消待关闭，离开时重新计时，
		// 否则指针刚滑进来子菜单就没了。
		submenu.addEventListener('pointerenter', cancelSubmenuClose);
		submenu.addEventListener('pointerleave', scheduleSubmenuClose);
		doc.body.appendChild(submenu);

		const anchor = (menu ?? button).getBoundingClientRect();
		const rect = button.getBoundingClientRect();
		const viewportWidth = doc.documentElement?.clientWidth || doc.defaultView?.innerWidth || 0;
		const viewportHeight = doc.documentElement?.clientHeight || doc.defaultView?.innerHeight || 0;
		const width = submenu.offsetWidth;
		const height = submenu.offsetHeight;

		let left = (anchor.width > 0 ? anchor.right : rect.right) - 4;
		if (width > 0 && viewportWidth > 0 && left + width > viewportWidth) {
			left = Math.max(0, (anchor.width > 0 ? anchor.left : rect.left) - width + 4);
		}
		const top = Math.max(0, Math.min(rect.top, viewportHeight - height - 4));
		submenu.style.left = `${left}px`;
		submenu.style.top = `${top}px`;
	};

	const open = (items, x, y) => {
		close();
		if (!doc || !items || items.length === 0) {
			return false;
		}

		menu = renderItems(items);
		doc.body.appendChild(menu);
		// 先定位再测量：appendChild 之后才有尺寸
		place(x, y);
		return true;
	};

	/**
	 * 事件是否落在菜单上。
	 *
	 * 原生滚动条不是 DOM 节点，个别浏览器/拖动场景里按下滚动条时 `event.target`
	 * 会变成 document 或 body；这时用菜单矩形兜底，避免点滚动条被当成"点了外面"。
	 * jsdom 没有布局（矩形恒为 0），只在有真实尺寸时启用坐标判断。
	 */
	const isInsideMenu = event => {
		if (!menu) {
			return false;
		}
		if (menu.contains(event.target) || submenu?.contains(event.target)) {
			return true;
		}
		const rect = menu.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return false;
		}
		const { clientX, clientY } = event;
		return typeof clientX === 'number' && typeof clientY === 'number'
			&& clientX >= rect.left && clientX <= rect.right
			&& clientY >= rect.top && clientY <= rect.bottom;
	};

	const onDocumentPointerDown = event => {
		if (menu && !isInsideMenu(event)) {
			close();
		}
	};

	/**
	 * 只关闭"菜单外面的滚动"。`scroll` 不冒泡，但 document 上的捕获监听器
	 * 仍会收到菜单内部的滚动事件 —— 之前一律 close()，导致滚轮滚菜单、
	 * 点/拖菜单自己的滚动条都会把菜单关掉。
	 */
	const onDocumentScroll = event => {
		if (!menu) {
			return;
		}
		const target = event.target;
		// 子菜单也是菜单的一部分：在它里面滚动不该把整个菜单关掉
		if (target && typeof target.nodeType === 'number'
			&& (menu.contains(target) || submenu?.contains(target))) {
			return;
		}
		close();
	};
	const onDocumentKeyDown = event => {
		if (menu && event.key === 'Escape') {
			event.preventDefault();
			close();
		}
	};

	doc?.addEventListener('pointerdown', onDocumentPointerDown, true);
	doc?.addEventListener('keydown', onDocumentKeyDown, true);
	doc?.addEventListener('scroll', onDocumentScroll, true);

	return {
		open,
		close,
		get isOpen() {
			return menu !== null;
		},
		get labels() {
			return menu
				? Array.from(menu.querySelectorAll('.wispkit-menu-item'))
					.map(item => item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent)
				: [];
		},
		/** 菜单项图标（sprite 引用）；没有图标的项为空字符串。 */
		get icons() {
			return menu
				? Array.from(menu.querySelectorAll('.wispkit-menu-item'))
					.map(item => item.querySelector('use')?.getAttribute('href') ?? '')
				: [];
		},
		get disabledLabels() {
			return menu
				? Array.from(menu.querySelectorAll('.wispkit-menu-item:disabled, .wispkit-menu-item[aria-disabled="true"]'))
					.map(item => item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent)
				: [];
		},
		/** 供自动化验证：按文字点菜单项 */
		click(label) {
			const target = menu
				? Array.from(menu.querySelectorAll('.wispkit-menu-item'))
					.find(item => (item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent) === label)
				: null;
			target?.click();
			return Boolean(target);
		},
		/** 二级菜单里当前显示的条目文字；没展开时为空数组。 */
		get submenuLabels() {
			return submenu
				? Array.from(submenu.querySelectorAll('.wispkit-menu-item'))
					.map(item => item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent)
				: [];
		},
		/** 供自动化验证：展开某个带子项的菜单条并返回子项文字。 */
		openSubmenu(label) {
			const target = menu
				? Array.from(menu.querySelectorAll('.wispkit-menu-item'))
					.find(item => (item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent) === label)
				: null;
			target?.click();
			return target ? Array.from(submenu?.querySelectorAll('.wispkit-menu-item') ?? [])
				.map(item => item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent) : [];
		},
		/** 供自动化验证：点二级菜单里的条目 */
		clickInSubmenu(label) {
			const target = submenu
				? Array.from(submenu.querySelectorAll('.wispkit-menu-item'))
					.find(item => (item.querySelector('.wispkit-menu-label')?.textContent ?? item.textContent) === label)
				: null;
			target?.click();
			return Boolean(target);
		},
		dispose() {
			close();
			doc?.removeEventListener('pointerdown', onDocumentPointerDown, true);
			doc?.removeEventListener('keydown', onDocumentKeyDown, true);
			doc?.removeEventListener('scroll', onDocumentScroll, true);
		},
	};
}
