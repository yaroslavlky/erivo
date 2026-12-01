import { apiBaseUrl } from "@/shared/api/client";
import { getToken } from "@/shared/api/token";

export type StreamEvent = { event: string; data: string };

export type EventStreamHandlers = {
	onOpen?: () => void;
	onEvent: (event: StreamEvent) => void;
};

export async function openEventStream(
	path: string,
	{ onOpen, onEvent }: EventStreamHandlers,
	signal: AbortSignal
) {
	const token = getToken();
	const response = await fetch(`${apiBaseUrl}${path}`, {
		headers: {
			Accept: "text/event-stream",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		signal,
	});
	if (!response.ok || !response.body) {
		throw new Error(`Stream failed with status ${response.status}`);
	}
	onOpen?.();

	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	let buffer = "";
	let event = "message";
	let data: string[] = [];

	while (true) {
		const { value, done } = await reader.read();
		if (done) {
			return;
		}
		buffer += value;
		const lines = buffer.split("\n");
		buffer = lines.pop() ?? "";
		for (const raw of lines) {
			const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
			if (line === "") {
				if (data.length > 0) {
					onEvent({ event, data: data.join("\n") });
				}
				event = "message";
				data = [];
			} else if (line.startsWith("event:")) {
				event = line.slice(6).trim();
			} else if (line.startsWith("data:")) {
				data.push(line.slice(5).trimStart());
			}
		}
	}
}
