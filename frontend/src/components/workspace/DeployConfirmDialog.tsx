import { ConfirmDialog } from "../dialogs/ConfirmDialog";

export interface DeployConfirmDialogProps {
  open: boolean;
  appName: string;
  memoryMb: number;
  onConfirm: () => void;
  onCancel: () => void;
  isDeploying: boolean;
}

export function DeployConfirmDialog({
  open,
  appName,
  memoryMb,
  onConfirm,
  onCancel,
  isDeploying,
}: DeployConfirmDialogProps) {
  const message = isDeploying ? (
    <div className="space-y-3">
      <p>
        Deploying{" "}
        <span className="font-medium text-content-primary">{appName}</span> to
        your workspace...
      </p>
      <div className="flex items-center gap-2 text-content-muted">
        <svg
          className="animate-spin h-4 w-4"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
        <span className="text-sm">This may take up to 2 minutes</span>
      </div>
    </div>
  ) : (
    <p>
      This will deploy{" "}
      <span className="font-medium text-content-primary">{appName}</span> to
      your workspace. It requires{" "}
      <span className="font-medium text-content-primary">{memoryMb} MB</span> of
      memory.
    </p>
  );

  return (
    <ConfirmDialog
      open={open}
      title={`Deploy ${appName}`}
      message={message}
      confirmLabel={isDeploying ? "Deploying..." : "Deploy"}
      variant="info"
      loading={isDeploying}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
