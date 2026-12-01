import { useEffect, useRef, useState } from "react";
import Player from "rrweb-player";
import "rrweb-player/dist/style.css";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/empty-state";

export type RecordingEvent = ConstructorParameters<typeof Player>[0]["props"]["events"][number];

export default function ReplayPlayer({ events }: { events: RecordingEvent[] }) {
	const host = useRef<HTMLDivElement>(null);
	const { t } = useTranslation();
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const element = host.current;
		if (!element) return;
		let player: Player;
		try {
			const width = Math.min(element.clientWidth, 1056);
			player = new Player({ target: element, props: {
				events, width, height: Math.round(width * 9 / 16), autoPlay: false, skipInactive: true,
			} });
			const snapshot = events.find((event) => event.type === 2);
			if (snapshot) player.goto(snapshot.timestamp - events[0].timestamp, false);
		} catch {
			setFailed(true);
			return;
		}
		return () => (player as Player & { $destroy: () => void }).$destroy();
	}, [events]);

	return failed ? <EmptyState title={t("replays.playbackError")} /> : (
		<div className="overflow-x-auto rounded-xl border bg-card">
			<div ref={host} className="mx-auto w-full max-w-[1056px] [&_.rr-player]:bg-card! [&_.rr-controller]:bg-card! [&_.rr-controller]:text-foreground [&_.rr-controller__btns_button.active]:bg-primary! [&_.rr-controller__btns_button.active]:text-primary-foreground! [&_.rr-controller__btns_svg]:fill-current" />
		</div>
	);
}
