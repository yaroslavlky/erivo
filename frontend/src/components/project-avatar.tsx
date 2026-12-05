import type { ComponentProps } from "react";
import {
	siAndroid,
	siCplusplus,
	siDart,
	siDotnet,
	siElixir,
	siFlutter,
	siGo,
	siIos,
	siJavascript,
	siKotlin,
	siNodedotjs,
	siOpenjdk,
	siPhp,
	siPython,
	siReact,
	siRuby,
	siRust,
	siSwift,
	siTypescript,
	type SimpleIcon,
} from "simple-icons";
import { EntityAvatar } from "@/components/entity-avatar";

// Platform marks come from https://simpleicons.org/.
const icons = new Map<string, SimpleIcon>([
	["android", siAndroid],
	["c++", siCplusplus],
	["dart", siDart],
	["dotnet", siDotnet],
	["elixir", siElixir],
	["flutter", siFlutter],
	["go", siGo],
	["ios", siIos],
	["java", siOpenjdk],
	["javascript", siJavascript],
	["kotlin", siKotlin],
	["node", siNodedotjs],
	["nodejs", siNodedotjs],
	["php", siPhp],
	["python", siPython],
	["react", siReact],
	["react-native", siReact],
	["ruby", siRuby],
	["rust", siRust],
	["swift", siSwift],
	["typescript", siTypescript],
]);

export function ProjectAvatar({ name, slug, platform, size }: {
	name: string;
	slug: string;
	platform?: string | null;
	size?: ComponentProps<typeof EntityAvatar>["size"];
}) {
	const key = platform?.trim().toLowerCase() ?? "";
	const icon = icons.get(key) ?? icons.get(key.split("-")[0]);

	return (
		<EntityAvatar name={name} seed={slug} size={size}>
			{icon && (
				<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
					<path d={icon.path} />
				</svg>
			)}
		</EntityAvatar>
	);
}
