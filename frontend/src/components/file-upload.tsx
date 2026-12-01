import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { UploadMinimalisticIcon } from "@solar-icons/react/linear/upload-minimalistic";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Field, FieldLabel } from "@/shared/ui/field";
import { useFormatters } from "@/shared/hooks/use-formatters";

export function FileUpload({ id, label, file, onFile, onUpload, pending, error, children }: {
	id: string;
	label: string;
	file: File | null;
	onFile: (file: File | null) => void;
	onUpload: () => void;
	pending: boolean;
	error: unknown;
	children?: ReactNode;
}) {
	const { t } = useTranslation();
	const format = useFormatters();
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => { if (!file && input.current) input.current.value = ""; }, [file]);
	return (
		<form className="space-y-2" onSubmit={(event) => {
			event.preventDefault();
			if (file && !pending) onUpload();
		}}>
			<div className="flex flex-wrap items-end gap-3">
				<Field className="min-w-48 flex-1">
					<FieldLabel htmlFor={id}>{label}</FieldLabel>
					<Input ref={input} id={id} type="file" disabled={pending} onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
				</Field>
				{children}
				<Button type="submit" disabled={!file || pending}><UploadMinimalisticIcon />{t(pending ? "files.uploading" : "files.upload")}</Button>
			</div>
			{file && <p className="text-xs text-muted-foreground" role="status">{t("files.selected", { name: file.name, size: `${format.number(Math.max(1, Math.ceil(file.size / 1024)))} KiB` })}</p>}
			<ErrorAlert error={error} />
		</form>
	);
}
