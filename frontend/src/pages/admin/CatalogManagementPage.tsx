import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ConfirmDialog } from "@/components/dialogs/ConfirmDialog";
import { apiClient } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import { validateCatalogEntry } from "@/lib/validators";
import { useNotificationStore } from "@/stores/notificationStore";
import type { CatalogEntry, CatalogResponse } from "@/types/api";

interface AddFormState {
  app_name: string;
  description: string;
  memory_mb: string;
  docker_image: string;
  image_tag: string;
}

const EMPTY_FORM: AddFormState = {
  app_name: "",
  description: "",
  memory_mb: "",
  docker_image: "",
  image_tag: "",
};

interface EditState {
  description: string;
  memory_mb: string;
  docker_image: string;
  image_tag: string;
}

export default function CatalogManagementPage() {
  const addToast = useNotificationStore((s) => s.addToast);

  // Catalog entries state
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add form state
  const [addForm, setAddForm] = useState<AddFormState>(EMPTY_FORM);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [isAdding, setIsAdding] = useState(false);

  // Inline edit state
  const [editingApp, setEditingApp] = useState<string | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Delete state
  const [deleteTarget, setDeleteTarget] = useState<CatalogEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<CatalogResponse>(API.CATALOG);
      setEntries(data.apps);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load catalog entries",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // --- Add Form Handlers ---

  const handleAddInputChange = (field: keyof AddFormState, value: string) => {
    setAddForm((prev) => ({ ...prev, [field]: value }));
    // Clear error for the field being edited
    if (addErrors[field]) {
      setAddErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const memoryValue = parseInt(addForm.memory_mb, 10);
    const entry = {
      app_name: addForm.app_name,
      description: addForm.description,
      memory_mb: isNaN(memoryValue) ? 0 : memoryValue,
      docker_image: addForm.docker_image,
      image_tag: addForm.image_tag,
    };

    const validation = validateCatalogEntry(entry);
    if (!validation.valid) {
      setAddErrors(validation.errors);
      return;
    }

    setIsAdding(true);
    try {
      const created = await apiClient.post<CatalogEntry>(API.CATALOG, entry);
      setEntries((prev) => [...prev, created]);
      setAddForm(EMPTY_FORM);
      setAddErrors({});
      addToast({
        type: "success",
        message: `App "${entry.app_name}" added to catalog`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to add catalog entry";
      addToast({ type: "error", message: `Create failed: ${message}` });
    } finally {
      setIsAdding(false);
    }
  };

  // --- Edit Handlers ---

  const startEdit = (entry: CatalogEntry) => {
    setEditingApp(entry.app_name);
    setEditState({
      description: entry.description,
      memory_mb: String(entry.memory_mb),
      docker_image: entry.docker_image,
      image_tag: entry.image_tag,
    });
    setEditErrors({});
  };

  const cancelEdit = () => {
    setEditingApp(null);
    setEditState(null);
    setEditErrors({});
  };

  const handleEditChange = (field: keyof EditState, value: string) => {
    setEditState((prev) => (prev ? { ...prev, [field]: value } : prev));
    if (editErrors[field]) {
      setEditErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleEditSave = async () => {
    if (!editingApp || !editState) return;

    const memoryValue = parseInt(editState.memory_mb, 10);
    const entry = {
      app_name: editingApp,
      description: editState.description,
      memory_mb: isNaN(memoryValue) ? 0 : memoryValue,
      docker_image: editState.docker_image,
      image_tag: editState.image_tag,
    };

    const validation = validateCatalogEntry(entry);
    if (!validation.valid) {
      // Only show errors for editable fields
      const relevantErrors: Record<string, string> = {};
      if (validation.errors.description)
        relevantErrors.description = validation.errors.description;
      if (validation.errors.memory_mb)
        relevantErrors.memory_mb = validation.errors.memory_mb;
      if (validation.errors.docker_image)
        relevantErrors.docker_image = validation.errors.docker_image;
      if (validation.errors.image_tag)
        relevantErrors.image_tag = validation.errors.image_tag;
      setEditErrors(relevantErrors);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await apiClient.put<CatalogEntry>(
        `${API.CATALOG}/${encodeURIComponent(editingApp)}`,
        {
          description: editState.description,
          memory_mb: memoryValue,
          docker_image: editState.docker_image,
          image_tag: editState.image_tag,
        },
      );
      setEntries((prev) =>
        prev.map((e) => (e.app_name === editingApp ? updated : e)),
      );
      cancelEdit();
      addToast({ type: "success", message: `App "${editingApp}" updated` });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to update catalog entry";
      addToast({ type: "error", message: `Update failed: ${message}` });
    } finally {
      setIsSaving(false);
    }
  };

  // --- Delete Handlers ---

  const handleDeleteClick = (entry: CatalogEntry) => {
    setDeleteTarget(entry);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    try {
      await apiClient.delete(
        `${API.CATALOG}/${encodeURIComponent(deleteTarget.app_name)}`,
      );
      setEntries((prev) =>
        prev.filter((e) => e.app_name !== deleteTarget.app_name),
      );
      addToast({
        type: "success",
        message: `App "${deleteTarget.app_name}" removed from catalog`,
      });
      setDeleteTarget(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to delete catalog entry";
      addToast({ type: "error", message: `Delete failed: ${message}` });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">
        App Catalog Management
      </h1>

      {/* Add App Form */}
      <Card>
        <h2 className="text-lg font-semibold text-content-primary mb-4">
          Add New App
        </h2>
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Input
              label="App Name"
              placeholder="e.g. chatwoot"
              value={addForm.app_name}
              onChange={(e) => handleAddInputChange("app_name", e.target.value)}
              error={addErrors.app_name}
              aria-label="App name"
            />
            <Input
              label="Description"
              placeholder="e.g. Customer support platform"
              value={addForm.description}
              onChange={(e) =>
                handleAddInputChange("description", e.target.value)
              }
              error={addErrors.description}
              aria-label="Description"
            />
            <Input
              label="Memory (MB)"
              placeholder="e.g. 512"
              type="number"
              min="1"
              value={addForm.memory_mb}
              onChange={(e) =>
                handleAddInputChange("memory_mb", e.target.value)
              }
              error={addErrors.memory_mb}
              aria-label="Memory in megabytes"
            />
            <Input
              label="Docker Image"
              placeholder="e.g. chatwoot/chatwoot"
              value={addForm.docker_image}
              onChange={(e) =>
                handleAddInputChange("docker_image", e.target.value)
              }
              error={addErrors.docker_image}
              aria-label="Docker image"
            />
            <Input
              label="Image Tag"
              placeholder="e.g. v3.5.0"
              value={addForm.image_tag}
              onChange={(e) =>
                handleAddInputChange("image_tag", e.target.value)
              }
              error={addErrors.image_tag}
              aria-label="Image tag"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={isAdding} disabled={isAdding}>
              Add App
            </Button>
          </div>
        </form>
      </Card>

      {/* Loading */}
      {isLoading && <LoadingState variant="spinner" />}

      {/* Error */}
      {!isLoading && error && (
        <ErrorState message={error} onRetry={fetchCatalog} />
      )}

      {/* Empty state */}
      {!isLoading && !error && entries.length === 0 && (
        <EmptyState
          title="No catalog entries"
          description="Add your first app to the catalog using the form above."
        />
      )}

      {/* Catalog entries table */}
      {!isLoading && !error && entries.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="border-b border-border bg-surface-elevated/50">
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    App Name
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Description
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Memory (MB)
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Docker Image
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Image Tag
                  </th>
                  <th className="text-right px-6 py-3 font-medium text-content-secondary">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <CatalogRow
                    key={entry.app_name}
                    entry={entry}
                    isEditing={editingApp === entry.app_name}
                    editState={editingApp === entry.app_name ? editState : null}
                    editErrors={editingApp === entry.app_name ? editErrors : {}}
                    isSaving={isSaving}
                    onStartEdit={startEdit}
                    onCancelEdit={cancelEdit}
                    onEditChange={handleEditChange}
                    onEditSave={handleEditSave}
                    onDelete={handleDeleteClick}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove Catalog Entry"
        message={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.app_name}" from the catalog? This action cannot be undone.`
            : ""
        }
        confirmLabel="Remove"
        cancelLabel="Cancel"
        variant="danger"
        loading={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
      />
    </div>
  );
}

// --- CatalogRow sub-component ---

interface CatalogRowProps {
  entry: CatalogEntry;
  isEditing: boolean;
  editState: EditState | null;
  editErrors: Record<string, string>;
  isSaving: boolean;
  onStartEdit: (entry: CatalogEntry) => void;
  onCancelEdit: () => void;
  onEditChange: (field: keyof EditState, value: string) => void;
  onEditSave: () => void;
  onDelete: (entry: CatalogEntry) => void;
}

function CatalogRow({
  entry,
  isEditing,
  editState,
  editErrors,
  isSaving,
  onStartEdit,
  onCancelEdit,
  onEditChange,
  onEditSave,
  onDelete,
}: CatalogRowProps) {
  if (isEditing && editState) {
    return (
      <tr className="border-b border-border bg-surface-elevated/20" role="row">
        <td className="px-6 py-3 text-content-primary font-medium">
          {entry.app_name}
        </td>
        <td className="px-6 py-3">
          <Input
            value={editState.description}
            onChange={(e) => onEditChange("description", e.target.value)}
            error={editErrors.description}
            aria-label="Edit description"
          />
        </td>
        <td className="px-6 py-3">
          <Input
            type="number"
            min="1"
            value={editState.memory_mb}
            onChange={(e) => onEditChange("memory_mb", e.target.value)}
            error={editErrors.memory_mb}
            aria-label="Edit memory"
          />
        </td>
        <td className="px-6 py-3">
          <Input
            value={editState.docker_image}
            onChange={(e) => onEditChange("docker_image", e.target.value)}
            error={editErrors.docker_image}
            aria-label="Edit docker image"
          />
        </td>
        <td className="px-6 py-3">
          <Input
            value={editState.image_tag}
            onChange={(e) => onEditChange("image_tag", e.target.value)}
            error={editErrors.image_tag}
            aria-label="Edit image tag"
          />
        </td>
        <td className="px-6 py-3 text-right">
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={onEditSave}
              loading={isSaving}
              disabled={isSaving}
              aria-label={`Save changes for ${entry.app_name}`}
            >
              Save
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancelEdit}
              disabled={isSaving}
              aria-label="Cancel editing"
            >
              Cancel
            </Button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr
      className="border-b border-border hover:bg-surface-elevated/30 transition-colors"
      role="row"
    >
      <td className="px-6 py-4 text-content-primary font-medium">
        {entry.app_name}
      </td>
      <td className="px-6 py-4 text-content-secondary">{entry.description}</td>
      <td className="px-6 py-4 text-content-secondary">{entry.memory_mb}</td>
      <td className="px-6 py-4 text-content-secondary font-mono text-xs">
        {entry.docker_image}
      </td>
      <td className="px-6 py-4 text-content-secondary font-mono text-xs">
        {entry.image_tag}
      </td>
      <td className="px-6 py-4 text-right">
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onStartEdit(entry)}
            aria-label={`Edit ${entry.app_name}`}
          >
            Edit
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => onDelete(entry)}
            aria-label={`Remove ${entry.app_name}`}
          >
            Remove
          </Button>
        </div>
      </td>
    </tr>
  );
}
