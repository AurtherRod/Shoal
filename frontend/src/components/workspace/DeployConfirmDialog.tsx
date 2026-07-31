import { ConfirmDialog } from "../dialogs/ConfirmDialog";
import { DeploymentProgress, type DeployStage } from "./DeploymentProgress";

export interface DeployConfirmDialogProps {
  open: boolean;
  appName: string;
  memoryMb: number;
  onConfirm: () => void;
  onCancel: () => void;
  isDeploying: boolean;
  /** Live stage while deploying; omit to show the pre-deploy confirmation. */
  stage?: DeployStage;
  elapsedMs?: number;
  url?: string | null;
  errorMessage?: string | null;
}

export function DeployConfirmDialog({
  open,
  appName,
  memoryMb,
  onConfirm,
  onCancel,
  isDeploying,
  stage,
  elapsedMs = 0,
  url,
  errorMessage,
}: DeployConfirmDialogProps) {
  const inProgress = isDeploying || (stage !== undefined && stage !== "ready");
  const finished = stage === "ready";

  const message =
    stage !== undefined ? (
      <DeploymentProgress
        appName={appName}
        stage={stage}
        elapsedMs={elapsedMs}
        url={url}
        errorMessage={errorMessage}
      />
    ) : (
      <p>
        This will deploy{" "}
        <span className="font-medium text-content-primary">{appName}</span> to
        your workspace. It requires{" "}
        <span className="font-medium text-content-primary">{memoryMb} MB</span>{" "}
        of memory. Setup takes 2–3 minutes.
      </p>
    );

  return (
    <ConfirmDialog
      open={open}
      title={finished ? `${appName} is ready` : `Deploy ${appName}`}
      message={message}
      // Once deploying, the primary action becomes a no-op until it finishes,
      // so the user can't double-submit or close into a half-built state.
      confirmLabel={finished ? "Done" : inProgress ? "Deploying…" : "Deploy"}
      variant="info"
      loading={inProgress}
      onConfirm={finished ? onCancel : onConfirm}
      onCancel={onCancel}
    />
  );
}
