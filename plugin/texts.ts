// What the creature says himself, in the languages his desktop part speaks.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { Lang as LangSchema } from "./contract.ts";

export type Lang = Static<typeof LangSchema>;

const EN = {
	desk: {
		close: (what: string) => (what === "" ? "Close this window?" : `Close the window “${what}”?`),
		sleep: "Put the computer to sleep?",
		wifi: "Turn Wi-Fi off? Without internet I can't turn it back on when you ask me.",
	},
	app: {
		press: (what: string, app: string) => `Press “${what}” in ${app}?`,
		menu: (what: string, app: string) => `Choose ${what} in ${app}?`,
		type: (app: string, field?: string) => `Type this ${field === undefined ? "in" : `into “${field}” in`} ${app}?`,
		replace: (app: string, field?: string) =>
			`Replace the text ${field === undefined ? "" : `of “${field}” `}in ${app}?`,
		set: (what: string, value: string, app: string) => `Set “${what}” to ${value} in ${app}?`,
		key: (keys: string, app: string) => `Press ${keys} in ${app}?`,
		click: (what: string, app: string) => `Click ${what} in ${app}?`,
		disturbs: "It will come to the front for a moment.",
	},
	addEvent: "Add this to the calendar?",
	removeEvent: "Remove this event from the calendar?",
	eventUnknown: (id: string) => `I couldn't look this event up, so I can't tell you which one it is. Its id: ${id}`,
	repeats: "It repeats: all its dates go.",
	noTitle: "(no title)",
	calendar: "Calendar",
	defaultCalendar: "the default one",
	place: "Place",
	notes: "Notes",
	local: "This talks to a service on this computer or in your network.",
	online: "There are other people's words in this conversation, so I ask before I go online.",
	onlineTo: (hosts: string) => `Go online to ${hosts}? There are other people's words in this conversation.`,
	readFile: "Read this file? It may hold passwords or keys.",
	writeFile: "Save this file?",
	editFile: "Change this file?",
	connector: (name: string, action: string) => `${name}: ${action}?`,
	watch: (connector: string) => `Watch ${connector} for news and tell you what matters?`,
	connectorAdd: (name: string) => `Add “${name}”, a connector I wrote?`,
	connectorAddMore:
		"From then on it runs as you, with the internet and your files, whenever I use it. This is all of it:",
	connectorAlone:
		"Run `archeon connector add NAME FILE` alone and without # CHANGE: the bubble shows the program and asks.",
	connectorRemove: (name: string) => `Remove the connector “${name}”?`,
	mailSetup: "Connect the mail of your GNOME Online Accounts?",
	mailSetupMore: "I can read it then, and tell you about new mail. Sending always asks.",
	unsaidTo: "Careful: this doesn't say who gets it. The connector decides.",
	unsaidText: "Careful: this doesn't say what will be sent, so I can't show it to you.",
	forGood: "This can't be undone.",
	pi: (action: string) => `In Pi: ${action}?`,
	command: "Run this command?",
	noModel: "I have no brain yet. Sign in to a model provider in Pi and try again.",
	noHome: "I can't find the folder I'm installed in. Run install.sh again.",
	broke: "I broke off mid-sentence. Pi has the details.",
	lost: "I lost the thread. Have a look in Pi.",
	talk: "Talk",
};
type Texts = typeof EN;

const PL: Texts = {
	desk: {
		close: (what) => (what === "" ? "Zamknąć to okno?" : `Zamknąć okno „${what}”?`),
		sleep: "Uśpić komputer?",
		wifi: "Wyłączyć Wi-Fi? Bez internetu nie włączę go z powrotem na Twoją prośbę.",
	},
	app: {
		press: (what, app) => `Nacisnąć „${what}” w ${app}?`,
		menu: (what, app) => `Wybrać ${what} w ${app}?`,
		type: (app, field) => `Wpisać to ${field === undefined ? "w" : `w pole „${field}” w`} ${app}?`,
		replace: (app, field) => `Zastąpić tekst ${field === undefined ? "" : `pola „${field}” `}w ${app}?`,
		set: (what, value, app) => `Ustawić „${what}” na ${value} w ${app}?`,
		key: (keys, app) => `Nacisnąć ${keys} w ${app}?`,
		click: (what, app) => `Kliknąć ${what} w ${app}?`,
		disturbs: "Okno wyjdzie na chwilę na wierzch.",
	},
	addEvent: "Dodać do kalendarza?",
	removeEvent: "Usunąć ten wpis z kalendarza?",
	eventUnknown: (id) => `Nie mogłem znaleźć tego wpisu, więc nie powiem, który to. Jego id: ${id}`,
	repeats: "Powtarza się: znikną wszystkie terminy.",
	noTitle: "(bez tytułu)",
	calendar: "Kalendarz",
	defaultCalendar: "domyślny",
	place: "Miejsce",
	notes: "Opis",
	local: "To rozmawia z usługą na tym komputerze albo w Twojej sieci.",
	online: "W tej rozmowie są słowa innych ludzi, więc pytam, zanim połączę się z internetem.",
	onlineTo: (hosts) => `Połączyć się z ${hosts}? W tej rozmowie są słowa innych ludzi.`,
	readFile: "Przeczytać ten plik? Mogą w nim być hasła albo klucze.",
	writeFile: "Zapisać ten plik?",
	editFile: "Zmienić ten plik?",
	connector: (name, action) => `${name}: ${action}?`,
	watch: (connector) => `Pilnować nowości w ${connector} i mówić, co ważne?`,
	connectorAdd: (name) => `Dodać „${name}”, złącze, które sam napisałem?`,
	connectorAddMore:
		"Od tej pory działa jako Ty, z internetem i Twoimi plikami, zawsze gdy go używam. To cała jego treść:",
	connectorAlone:
		"Run `archeon connector add NAME FILE` alone and without # CHANGE: the bubble shows the program and asks.",
	connectorRemove: (name) => `Usunąć złącze „${name}”?`,
	mailSetup: "Podłączyć pocztę z kont online GNOME?",
	mailSetupMore: "Będę mógł ją czytać i mówić o nowych listach. Przed wysłaniem zawsze pytam.",
	unsaidTo: "Uwaga: nie jest napisane, kto to dostanie. Decyduje złącze.",
	unsaidText: "Uwaga: nie jest napisane, co zostanie wysłane, więc nie mogę Ci tego pokazać.",
	forGood: "Nie da się tego cofnąć.",
	pi: (action) => `W Pi: ${action}?`,
	command: "Uruchomić to polecenie?",
	noModel: "Nie mam jeszcze mózgu. Zaloguj się w Pi do dostawcy modeli i spróbuj znowu.",
	noHome: "Nie wiem, gdzie jestem zainstalowany. Uruchom jeszcze raz install.sh.",
	broke: "Coś mi się urwało w pół zdania. Szczegóły są w Pi.",
	lost: "Straciłem wątek. Zajrzyj do Pi.",
	talk: "Rozmowa",
};

export const textsOf = (lang: Lang): Texts => (lang === "pl" ? PL : EN);
