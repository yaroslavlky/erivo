import GeneratedAvatar from "boring-avatars";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";

export function UserAvatar({ email, size }: { email?: string | null; size?: "sm" | "default" }) {
	const seed = email?.trim().toLowerCase();
	return (
		<Avatar size={size} aria-hidden="true">
			<AvatarFallback className="overflow-hidden">
				{seed ? <GeneratedAvatar name={seed} variant="beam" size="100%" aria-hidden="true" focusable="false" /> : "?"}
			</AvatarFallback>
		</Avatar>
	);
}
