// The guard's Settings in Pi: each tool allowed for good, with a button to be asked about it again.
import { Button } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { GuardKind } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["allowed"] as const;

export function GuardSettings({ held, readOnly }: ThingSettingsProps<typeof GuardKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	const allowed = held.data.allowed ?? [];
	return (
		<div data-archeon-allowed>
			<RowHeading>{t("allowed")}</RowHeading>
			<RowList>
				{allowed.length === 0 ? <RowNote>{t("none")}</RowNote> : null}
				{allowed.map((tool) => (
					<ValueRow
						key={`${tool.server} ${tool.tool}`}
						label={tool.name === "" ? tool.tool : `${tool.name}: ${tool.tool}`}
						control={
							edit === undefined ? undefined : (
								<Button
									pending={action.pending}
									hierarchy="secondary"
									onClick={() => void action.run((ctx) => edit.revoke(tool, ctx))}
								>
									{t("revoke")}
								</Button>
							)
						}
					/>
				))}
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}
