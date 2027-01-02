// Group the pinned upstream's CSS and Canvas literals by their light-mode
// equivalents. Keep every original color for dark mode, including alpha.
const colors = new Map();
function pair(light, dark) {
	for (const value of dark.split(' ')) colors.set(`#${value}`, `#${light}`);
}

// Surfaces, borders and text.
pair('f3f6f8', '0b141c 0c1821 0d1b24');
pair('f8fafc', '081118 0a161e 0a161f 0b1720 0c1922 0c1a23 0d1a23 071118 071219');
pair('ffffff', '0f1c26 0e1c26 0b1821 0a1720 0c1720 0b1a23 0f1d27 06251f');
pair('edf3f7', '122532 122632 122631 10222d 102330 10212c 0d1d26 13232d 10212b');
pair('dfeaf1', '17303e 152b38 16303d 19313e 142b37 172b38 0f2835');
pair('d9f5ed', '102c2a 0e2b2a');
pair('d4dfe6', '213743 1d3442 1a2f3b 203744 1b313e 1e3441 203845 1a2d39');
pair('b5c8d4', '2b4858 2d4958 2d4959 284352 254251 2a4656 284654 294553 234656 243f4d 2c4656 244253');
pair('94aebe', '335160 2c4d5c 33505f 345568 3c5a6b 365465');
pair('658394', '476d80 466a7d 4a7084 426679 4b758a 466a7c 315061');
pair('182d3b', 'edf6fa fff d9f2f7 d5eaf0');
pair('304d5e', 'c9dce5 a9c2d0');
pair('506b79', '9cb5c4 7f9cab 708d9d 8098a6');

// Semantic status colors and distinct series colors on a white plot.
pair('007562', '63ebc3');
pair('005d50', '91f6db dffcf3');
pair('008879', '3bc6a9 2d8d86');
pair('005da0', 'd7fff4 7cc7f2 c5e4f4 b8e8ff a8ddff 9fe9ff b9e8ff');
pair('9c4700', 'ffbf84 ffd7b2 ffd3a8 ffd596 ffd4ae ffd8b5');
pair('aa2834', 'ff9b9b ffd0d0 ffb3b3 ffb1b1');
pair('ffeded', '82343c');
pair('ffd9d9', '9a3e47');
pair('9c2576', 'f28bd8 f2c1ff');
pair('4d7112', 'b6e36b c7e4b5');
pair('876000', 'f2d06b');
pair('6640b4', 'b49cff');
pair('bf273f', 'ff8f8f');

const channels = {
	'0, 0, 0': '19, 47, 68', '48, 126, 135': '165, 201, 205',
	'9, 19, 27': '255, 255, 255', '10, 21, 29': '255, 255, 255',
	'11, 22, 31': '245, 248, 250', '9, 19, 26': '255, 255, 255',
	'7, 17, 24': '255, 255, 255', '19, 54, 53': '213, 243, 234',
	'3, 9, 14': '47, 67, 80', '4, 10, 15': '47, 67, 80',
	'255, 255, 255': '0, 60, 94', '66, 102, 117': '113, 143, 159',
	'99, 235, 195': '0, 117, 98', '77, 201, 181': '0, 134, 117',
	'46, 125, 136': '0, 114, 130', '242, 250, 252': '0, 75, 91',
	'169, 194, 208': '40, 66, 83', '124, 199, 242': '0, 96, 167',
	'255, 191, 132': '170, 86, 0', '255, 155, 155': '190, 47, 64', '255, 110, 110': '190, 47, 64',
};

function daylight(color) {
	if (colors.has(color)) return colors.get(color);
	const match = /^rgba\((\d+, \d+, \d+), ([.\d]+)\)$/.exec(color);
	if (!match || !channels[match[1]]) throw new Error(`Missing light palette for ${color}`);
	const alpha = match[1] === '0, 0, 0' ? Number(match[2]) * 0.45 : match[2];
	return `rgba(${channels[match[1]]}, ${alpha})`;
}

export function themedStyles(css) {
	const tokens = new Map();
	const styles = css.replace(/#[a-f\d]{3,8}\b|rgba\([\d., ]+\)/gi, dark => {
		if (!tokens.has(dark)) tokens.set(dark, `--flow-${tokens.size}`);
		return `var(${tokens.get(dark)}, ${dark})`;
	});
	const light = Array.from(tokens, ([dark, token]) => `${token}:${daylight(dark)};`).join('\n');
	return `${styles}\n:root[data-theme="light"] { color-scheme:light; ${light} }`;
}

const themeImport = 'import { light } from "virtual:wispkit-theme";\n';
export function themedRenderer(source) {
	// Vue computed values keep the canvas, legend and PNG export in sync.
	const code = source.replace(/"(#[a-f\d]{6}|rgba\([\d., ]+\))"/gi,
		(_, dark) => `(light.value ? "${daylight(dark)}" : "${dark}")`)
		.replace(/export const (PLOT_COLORS|SERIES_COLORS) = ([^]*?) as const;/g,
			'export const $1 = computed(() => ($2 as const));');
	return themeImport + 'import { computed } from "vue";\n' + paletteRefs(code);
}

export function paletteRefs(source) {
	return source.replace(/\b(PLOT_COLORS|SERIES_COLORS)(?=[.\[])/g, '$1.value');
}

export function themedHeatmap(source) {
	return themeImport + source.replace('const HEAT_STOPS:', 'const DARK_HEAT_STOPS:')
		.replace('const value = clamp(ratio, 0, 1);', `const HEAT_STOPS = light.value ? LIGHT_HEAT_STOPS : DARK_HEAT_STOPS;
  const value = clamp(ratio, 0, 1);`) + `
const LIGHT_HEAT_STOPS = [
  { at: 0, rgb: [237, 243, 247] }, { at: 0.16, rgb: [169, 223, 215] },
  { at: 0.45, rgb: [63, 176, 163] }, { at: 0.74, rgb: [0, 117, 98] },
  { at: 1, rgb: [13, 58, 91] },
];`;
}
