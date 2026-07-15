import { ConfirmDialog } from "../dialogs/ConfirmDialog";

export interface UninstallConfirmDialogProps {
  open: boolean;
  appName: string;
  onConfirm: () => void;
  onCancel: () => void;
  isUninstalling: boolean;
}

export function UninstallConfirmDialog({
  open,
  appName,
  onConfirm,
  onCancel,
  isUninstalling,
}: UninstallConfirmDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      title={`Uninstall ${appName}`}
      message={
        <p>
          All app data will be archived and{" "}
          <span className="font-medium text-content-primary">{appName}</span>{" "}
          will be permanently removed from your workspace. This action cannot be
          undone.
        </p>
      }
      confirmLabel={isUninstalling ? "Uninstalling..." : "Uninstall"}
      variant="danger"
      loading={isUninstalling}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
