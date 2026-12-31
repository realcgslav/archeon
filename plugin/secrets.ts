// Where passwords, keys and sign-ins lie: what leads there is asked about even to read, and never shown by a free command.
import { absolute, followed, HOME } from "./paths.ts";

/** Folders of keys, sign-ins, browsers and agents, right in the home folder. */
const SIGN_INS = [
	String.raw`\.ssh`,
	String.raw`\.gnupg`,
	String.raw`\.aws`,
	String.raw`\.azure`,
	String.raw`\.kube`,
	String.raw`\.docker`,
	String.raw`\.password-store`,
	String.raw`\.pki`,
	"keyrings",
	String.raw`\.zen`,
	String.raw`\.mozilla`,
	String.raw`\.thunderbird`,
	String.raw`\.claude[^/]*`,
	String.raw`\.codex`,
	String.raw`\.gemini`,
	String.raw`\.copilot`,
	String.raw`\.pi`,
	String.raw`\.electrum`,
	String.raw`\.bitcoin`,
];

/** The same in `~/.config`. */
const SETTINGS = [
	"zen",
	"mozilla",
	"chromium",
	"google-chrome[^/]*",
	"BraveSoftware",
	"microsoft-edge[^/]*",
	"vivaldi",
	"opera",
	"epiphany",
	"archeon",
	String.raw`goa-1\.0`,
	"evolution",
	"gh",
	"glab-cli",
	"hub",
	"gcloud",
	"rclone",
	"op",
	"sops",
	"age",
	"pi",
	"discord",
	"Slack",
	"Signal",
	"Element",
	"spotify",
	"1Password",
	"Bitwarden",
	"keepassxc",
	"Claude[^/]*",
];

/** And in `~/.local/share` and `~/.local/state`. */
const DATA = ["pi", "evolution", "epiphany", "kwalletd", "TelegramDesktop"];

/** And in `~/.cache`. */
const CACHES = ["pi", "evolution", "zen", "mozilla", "chromium", "google-chrome"];

/** Files that hold them, wherever they lie. */
const FILES = [
	String.raw`\.var/app`,
	String.raw`\.git-credentials`,
	String.raw`\.netrc`,
	String.raw`\.npmrc`,
	String.raw`\.pypirc`,
	String.raw`\.pgpass`,
	String.raw`\.my\.cnf`,
	String.raw`\.?[a-z_]*history`,
	"shadow",
	"gshadow",
	String.raw`\.env[^/]*`,
	"environ",
	"id_[a-z0-9]+",
	String.raw`[^/]*\.(pem|key|kdbx|p12|pfx|jks|keystore|asc|gpg)`,
];

/** A name that says so itself. */
const WORDS = ["token", "secret", "passw", "credential", "cookies"];

/** Paths whose content is asked about even to read; whatever `tools/sandbox` hides is here too. */
export const SECRET = new RegExp(
	[
		`(^|/)(${[
			...SIGN_INS,
			String.raw`\.config/(${SETTINGS.join("|")})`,
			String.raw`\.local/(share|state)/(${DATA.join("|")})`,
			String.raw`\.cache/(${CACHES.join("|")})`,
			...FILES,
		].join("|")})(/|$)`,
		"^/snap(/|$)",
		...WORDS,
	].join("|"),
	"i",
);

/** Whether `text`, a command's word or a path, leads to a secret, however it is spelled and through links too. */
export function secret(text: string, home = ""): boolean {
	const known = (path: string) => SECRET.test(path.startsWith(`${HOME}/`) ? path.slice(HOME.length) : path);
	if (known(text)) return true;
	const at = text.startsWith("-") ? text.indexOf("=") + 1 : 0;
	if (text.startsWith("-") && at === 0) return false;
	const full = absolute(text.slice(at), home === "" ? HOME : `${home}/agent`);
	return known(full) || known(followed(full));
}
