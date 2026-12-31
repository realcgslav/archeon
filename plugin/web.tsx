// On Pi's page: the question's form, yes or no, under the waiting call and in the Inbox, and the guard's Settings.
import { defineFacet, type Static, Translations } from "@earendil-works/pi-roam/v1";
import { PolicyIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { GuardKind, Question } from "./contract.ts";
import { GuardSettings, SETTINGS_READ } from "./guard-settings.tsx";
import { messages } from "./messages.ts";

/** What a yes would let run, as it is; the headline stands under it as the reason. */
function What({ input: { what, why } }: { readonly input: Static<typeof Question.input> }) {
	return <code style={{ fontSize: "0.85em", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{what || why}</code>;
}

export default defineFacet((_host, self) => {
	thingPage(self, GuardKind, {
		title: messages.message("guard"),
		icon: PolicyIcon,
		views: [],
		configuration: true,
		settings: { component: GuardSettings, read: SETTINGS_READ },
	});
	requestForm(self, Question, undefined, { description: What });
	self.contribute(Translations, messages.translations);
});
