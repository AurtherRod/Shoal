/**
 * Client-side validation utilities.
 * Plain TypeScript functions — no external validation library required.
 */

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates an email address.
 * Accepts iff exactly one `@` with non-empty local and domain parts.
 */
export function validateEmail(email: string): ValidationResult {
  const atIndex = email.indexOf('@');
  if (atIndex === -1) {
    return { valid: false, error: 'Invalid email format' };
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (local.length === 0 || domain.length === 0) {
    return { valid: false, error: 'Invalid email format' };
  }
  // Ensure there is exactly one '@' symbol
  if (domain.indexOf('@') !== -1) {
    return { valid: false, error: 'Invalid email format' };
  }
  return { valid: true };
}

/**
 * Validates a password.
 * Accepts iff 8–128 characters inclusive.
 */
export function validatePassword(password: string): ValidationResult {
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be at most 128 characters' };
  }
  return { valid: true };
}

/**
 * Validates a workspace slug.
 * Accepts iff 3–63 chars, lowercase alphanumeric + hyphens, no leading/trailing hyphen.
 */
export function validateWorkspaceSlug(slug: string): ValidationResult {
  if (slug.length < 3) {
    return { valid: false, error: 'Slug must be at least 3 characters' };
  }
  if (slug.length > 63) {
    return { valid: false, error: 'Slug must be at most 63 characters' };
  }
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(slug)) {
    return {
      valid: false,
      error: 'Slug must be lowercase alphanumeric with hyphens, cannot start or end with a hyphen',
    };
  }
  return { valid: true };
}

/**
 * Validates an agent prompt message.
 * Accepts iff non-empty after trim and at most 2000 characters.
 */
export function validateAgentPrompt(prompt: string): ValidationResult {
  const trimmed = prompt.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Message cannot be empty' };
  }
  if (trimmed.length > 2000) {
    return { valid: false, error: 'Message must be at most 2000 characters' };
  }
  return { valid: true };
}

/**
 * Input shape for catalog entry validation.
 */
export interface CatalogEntryInput {
  app_name: string;
  description: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
}

export interface CatalogValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

/**
 * Validates a catalog entry form input.
 * - app_name: 1–100 characters
 * - description: 1–200 characters
 * - memory_mb: positive integer
 * - docker_image: 1–255 characters
 * - image_tag: 1–100 characters
 */
export function validateCatalogEntry(entry: CatalogEntryInput): CatalogValidationResult {
  const errors: Record<string, string> = {};

  if (!entry.app_name || entry.app_name.length < 1 || entry.app_name.length > 100) {
    errors.app_name = 'App name must be 1-100 characters';
  }
  if (!entry.description || entry.description.length < 1 || entry.description.length > 200) {
    errors.description = 'Description must be 1-200 characters';
  }
  if (!Number.isInteger(entry.memory_mb) || entry.memory_mb <= 0) {
    errors.memory_mb = 'Memory must be a positive integer';
  }
  if (!entry.docker_image || entry.docker_image.length < 1 || entry.docker_image.length > 255) {
    errors.docker_image = 'Docker image must be 1-255 characters';
  }
  if (!entry.image_tag || entry.image_tag.length < 1 || entry.image_tag.length > 100) {
    errors.image_tag = 'Image tag must be 1-100 characters';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
