import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { projectsQuery } from "@/entities/project";
import { OptionPicker } from "@/components/option-picker";
import { ProjectAvatar } from "@/components/project-avatar";

export function ProjectSelect({ org, value, onValueChange, allowAll = false, id }: {
	org: string;
	value: string | undefined;
	onValueChange: (slug: string | undefined) => void;
	allowAll?: boolean;
	id?: string;
}) {
	const { t } = useTranslation();
	const { data = [], isPending } = useQuery(projectsQuery(org));
	return (
		<OptionPicker
			id={id}
			label={t("projects.select")}
			placeholder={t(allowAll ? "projects.all" : "projects.select")}
			items={data.map((project) => ({
				value: project.slug,
				label: project.name,
				icon: <ProjectAvatar name={project.name} slug={project.slug} platform={project.platform} size="xs" />,
			}))}
			values={value ? [value] : []}
			onChange={(values) => onValueChange(values[0])}
			disabled={isPending}
			allowClear={allowAll}
		/>
	);
}
