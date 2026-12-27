export { ParseShellLink } from './use-cases.js';
export type {
	LnkDetails,
	LnkFlags,
	LnkHeader,
	LnkParseFailure,
	LnkParseResult,
	LnkParseSuccess,
} from './model/lnk.js';
export { isExecutablePath, isShellLinkPath, planExecutableOpen, planShellLinkOpen } from './policy.js';
export type {
	ExecutableOpenBehavior,
	ExecutablePlan,
	FolderTargetAction,
	LinkPlan,
	ResolvedLinkTarget,
	ShellLinkOpenBehavior,
} from './policy.js';
export { buildShortcutRewriteScript, diffShortcutEdits, hasShortcutEdits, psLiteral } from './rewrite.js';
export type { ShortcutEditForm, ShortcutEdits } from './rewrite.js';
export type {
	BinaryFileGateway,
	BinaryFileStat,
	BinaryPathProbe,
	ShellLinkSettings,
	ShortcutWriter,
	SystemOpenOptions,
	SystemOpener,
} from './ports.js';
