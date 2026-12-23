import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { FieldDescription } from "@/shared/ui/field";

type Device = { url: string; code: string };

export function ChatGPTLogin({ org, project, version, replace, connected }: {
	org: string;
	project: string;
	version: number;
	replace: boolean;
	connected: () => void;
}) {
	const { t } = useTranslation();
	const request = useRef<AbortController | null>(null);
	const [device, setDevice] = useState<Device | null>(null);
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	useEffect(() => () => request.current?.abort(), []);

	async function login() {
		const controller = new AbortController();
		request.current = controller;
		setPending(true);
		setFailed(false);
		try {
			const { response } = await apiClient.POST("/api/0/projects/{org}/{project}/agent/chatgpt/", {
				params: { path: { org, project }, query: { version } },
				parseAs: "stream",
				signal: controller.signal,
			});
			if (!response.ok || !response.body) throw new Error();
			const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
			let buffer = "";
			for (;;) {
				const { value, done } = await reader.read();
				if (done) throw new Error();
				const lines = (buffer + value).split("\n");
				buffer = lines.pop() ?? "";
				for (const line of lines) {
					if (!line) continue;
					const event = JSON.parse(line);
					if (event.connected) return connected();
					if (!event.code || !event.url) throw new Error();
					setDevice({ url: event.url, code: event.code });
				}
			}
		} catch {
			if (!controller.signal.aborted) setFailed(true);
		} finally {
			setPending(false);
			setDevice(null);
		}
	}

	return (
		<div className="space-y-2 border-b pb-5">
			<div className="flex flex-wrap items-center gap-3" aria-live="polite">
				{device ? <>
					<code className="select-all rounded-md bg-muted px-3 py-2 text-base">{device.code}</code>
					<Button asChild><a href={device.url} target="_blank" rel="noopener noreferrer">{t("agentSetup.verify")}</a></Button>
				</> : <Button type="button" onClick={login} disabled={pending}>
					<img src="/brand/integrations/openai.svg" alt="" className="size-4 invert dark:invert-0" />
					{t(pending ? "common.loading" : "agentSetup.signIn")}
				</Button>}
				{pending && <Button variant="ghost" type="button" onClick={() => request.current?.abort()}>{t("common.cancel")}</Button>}
			</div>
			<FieldDescription>{t("agentSetup.personal")}</FieldDescription>
			{replace && <FieldDescription>{t("agentSetup.replace")}</FieldDescription>}
			{failed && <FieldDescription role="alert">{t("agentSetup.loginFailed")}</FieldDescription>}
		</div>
	);
}
