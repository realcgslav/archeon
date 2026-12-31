import { archeonPlugin } from "./plugin.ts";

/** The texts people read in Pi. */
export const messages = archeonPlugin.messages({
	en: {
		tickRead: "Guards the sessions here",
		tickEdit: "Takes back what was allowed for good",
		question: "Archeon asks",
		guard: "Archeon's guard",
		allowed: "Allowed without asking",
		none: "Nothing. Archeon asks before anything is changed, sent or deleted.",
		revoke: "Ask again",
	},
	pl: {
		tickRead: "Pilnuje rozmów tutaj",
		tickEdit: "Cofa stałe zgody",
		question: "Archeon pyta",
		guard: "Strażnik Archeona",
		allowed: "Dozwolone bez pytania",
		none: "Nic. Archeon pyta, zanim coś zmieni, wyśle albo usunie.",
		revoke: "Pytaj znowu",
	},
});
