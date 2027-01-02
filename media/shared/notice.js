/**
 * 轻量底部提示条（toast）：解释「不可用项为什么点了没执行」之类的短反馈。
 *
 * 不依赖任何框架，单例：连续调用 showNotice 会替换同一条文案并重新计时，
 * 默认 4 秒后自动消失。样式在 subtree.css（compare 页也加载它）。
 * `role=status` + `aria-live=polite`，读屏器会在不打断当前焦点的情况下播报。
 */

let current = null;
let timer = null;

/** 移除当前提示条（通常自动调用；连续提示 / 页面切换时可显式调用）。 */
export function hideNotice() {
	if (timer !== null) {
		clearTimeout(timer);
		timer = null;
	}
	if (current) {
		current.remove();
		current = null;
	}
}

/**
 * 在屏幕底部显示一条提示；重复调用会替换文案并重新计时。
 * @param {string} text 提示文字（通常是命令的 title / disabledReason）。
 * @param {{ duration?: number }} [options] 毫秒；默认 4000。
 * @returns {HTMLElement | null} 提示条元素（无 DOM 环境 / 空文案时 null）。
 */
export function showNotice(text, options = {}) {
	if (typeof document === 'undefined' || !document.body) {
		return null;
	}
	const message = String(text ?? '').trim();
	if (!message) {
		return null;
	}
	if (!current || !current.isConnected) {
		current = document.createElement('div');
		current.className = 'wispkit-notice';
		current.setAttribute('role', 'status');
		current.setAttribute('aria-live', 'polite');
		current.setAttribute('aria-atomic', 'true');
		current.dataset.wispkitNotice = '1';
		document.body.appendChild(current);
	}
	current.textContent = message;

	if (timer !== null) {
		clearTimeout(timer);
	}
	const requested = Number(options.duration);
	const duration = Number.isFinite(requested) && requested > 0 ? requested : 4000;
	timer = setTimeout(() => {
		timer = null;
		if (current) {
			current.remove();
			current = null;
		}
	}, duration);
	return current;
}

/** 供自动化验证读取当前提示文案；没有提示时返回空字符串。 */
export function currentNotice() {
	return current?.textContent ?? '';
}
