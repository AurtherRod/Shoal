import { useState, useCallback, useRef } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { validateWorkspaceSlug } from "@/lib/validators";
import { ApiClientError } from "@/lib/apiClient";
import { ERROR_MESSAGES } from "@/lib/errorMessages";
import { CONFIG } from "@/lib/constants";

export function CreateWorkspaceForm() {
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const createWorkspace = useWorkspaceStore((s) => s.createWorkspace);
  const addToast = useNotificationStore((s) => s.addToast);

  const validateSlug = useCallback((value: string) => {
    if (!value) {
      setError(undefined);
      return;
    }
    const result = validateWorkspaceSlug(value);
    setError(result.valid ? undefined : result.error);
  }, []);

  const handleBlur = useCallback(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = setTimeout(() => {
      validateSlug(slug);
    }, CONFIG.VALIDATION_DEBOUNCE_MS);
  }, [slug, validateSlug]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setSlug(value);
      // Clear error when user starts typing again
      if (error) {
        setError(undefined);
      }
    },
    [error],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      // Validate before submitting
      const result = validateWorkspaceSlug(slug);
      if (!result.valid) {
        setError(result.error);
        return;
      }

      setIsSubmitting(true);
      setError(undefined);

      try {
        await createWorkspace(slug);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 409) {
          setError(ERROR_MESSAGES.CONFLICT_SLUG);
        } else {
          addToast({
            type: "error",
            message:
              err instanceof Error ? err.message : ERROR_MESSAGES.GENERIC,
          });
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [slug, createWorkspace, addToast],
  );

  return (
    <Card className="max-w-md mx-auto">
      <h2 className="text-heading-2 text-content-primary mb-2">
        Create Workspace
      </h2>
      <p className="text-sm text-content-secondary mb-6">
        Set up your workspace to start deploying apps.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <Input
          label="Workspace Slug"
          value={slug}
          onChange={handleChange}
          onBlur={handleBlur}
          error={error}
          placeholder="my-workspace"
          disabled={isSubmitting}
          autoComplete="off"
          aria-describedby="slug-help"
        />
        <p id="slug-help" className="text-xs text-content-muted mt-1.5 mb-4">
          3-63 characters, lowercase letters, numbers, and hyphens
        </p>
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={isSubmitting}
          disabled={isSubmitting || !slug}
          className="w-full"
        >
          Create Workspace
        </Button>
      </form>
    </Card>
  );
}
