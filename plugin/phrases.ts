// What a person says to begin anew, in the languages his voice and bubble understand.

/** What may come before it. */
const CALLS = [
	"hej",
	"ej",
	"ok",
	"okej",
	"dobra",
	"dobrze",
	"no",
	"archeon",
	"to",
	"słuchaj",
	"proszę",
	"hey",
	"okay",
	"please",
];

/** Ways to ask for a new conversation, as patterns. */
const ANEW_WORDS = [
	String.raw`(?:zacznij|zacznijmy|zaczynamy|zaczynam|zaczynaj|zaczniemy|lecimy|jedziemy)\s+(?:wszystko\s+|rozmowę\s+)?(?:od\s+(?:zera|nowa|początku)|nową\s+rozmowę)`,
	String.raw`(?:od\s+(?:zera|nowa))`,
	String.raw`nowa\s+rozmowa`,
	String.raw`nowy\s+(?:temat|wątek|czat)`,
	String.raw`czysta\s+(?:karta|kartka)`,
	String.raw`(?:zresetuj|wyczyść)\s+(?:tę\s+)?rozmowę`,
	String.raw`(?:let'?s\s+)?start\s+(?:over|fresh|from\s+scratch|a\s+new\s+(?:chat|conversation))`,
	String.raw`new\s+(?:chat|conversation|topic)`,
	String.raw`clean\s+slate`,
];

/** It must be all of a sentence: "start over with this letter" is about the letter. */
const ANEW = new RegExp(
	[
		String.raw`^(?:(?:${CALLS.join("|")})[\s,.!]+)*`,
		`(?:${ANEW_WORDS.join("|")})`,
		String.raw`(?=\s*(?:$|[.,!:;–—-]|proszę\s*$|please\s*$))(?:\s*[.,!:;–—-]+)?\s*`,
	].join(""),
	"iu",
);

/** What is left of a message that asks for a new conversation (`""`: nothing more), or `undefined` when it doesn't. */
export function asksAnew(text: string): string | undefined {
	const found = ANEW.exec(text.trim());
	if (found === null) return undefined;
	const rest = text.trim().slice(found[0].length).trim();
	return /^(?:proszę|dobrze|ok|okej|please)?[\s.!?]*$/iu.test(rest) ? "" : rest;
}
