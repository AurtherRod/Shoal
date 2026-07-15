import { describe, it, expect } from 'vitest';
import {
  validateEmail,
  validatePassword,
  validateWorkspaceSlug,
  validateAgentPrompt,
  validateCatalogEntry,
} from '../../src/lib/validators';

describe('validateEmail', () => {
  it('accepts a valid email', () => {
    expect(validateEmail('user@example.com')).toEqual({ valid: true });
  });

  it('rejects an email without @', () => {
    const result = validateEmail('userexample.com');
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('rejects an email with empty local part', () => {
    const result = validateEmail('@example.com');
    expect(result.valid).toBe(false);
  });

  it('rejects an email with empty domain part', () => {
    const result = validateEmail('user@');
    expect(result.valid).toBe(false);
  });

  it('rejects an email with multiple @ symbols', () => {
    const result = validateEmail('user@foo@bar.com');
    expect(result.valid).toBe(false);
  });
});

describe('validatePassword', () => {
  it('accepts a password of exactly 8 characters', () => {
    expect(validatePassword('abcdefgh')).toEqual({ valid: true });
  });

  it('accepts a password of exactly 128 characters', () => {
    expect(validatePassword('a'.repeat(128))).toEqual({ valid: true });
  });

  it('rejects a password shorter than 8 characters', () => {
    const result = validatePassword('short');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at least 8');
  });

  it('rejects a password longer than 128 characters', () => {
    const result = validatePassword('a'.repeat(129));
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at most 128');
  });
});

describe('validateWorkspaceSlug', () => {
  it('accepts a valid slug', () => {
    expect(validateWorkspaceSlug('my-workspace')).toEqual({ valid: true });
  });

  it('accepts a slug of exactly 3 characters', () => {
    expect(validateWorkspaceSlug('abc')).toEqual({ valid: true });
  });

  it('accepts a slug of exactly 63 characters', () => {
    expect(validateWorkspaceSlug('a'.repeat(63))).toEqual({ valid: true });
  });

  it('rejects a slug shorter than 3 characters', () => {
    const result = validateWorkspaceSlug('ab');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at least 3');
  });

  it('rejects a slug longer than 63 characters', () => {
    const result = validateWorkspaceSlug('a'.repeat(64));
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at most 63');
  });

  it('rejects a slug starting with a hyphen', () => {
    const result = validateWorkspaceSlug('-workspace');
    expect(result.valid).toBe(false);
  });

  it('rejects a slug ending with a hyphen', () => {
    const result = validateWorkspaceSlug('workspace-');
    expect(result.valid).toBe(false);
  });

  it('rejects a slug with uppercase letters', () => {
    const result = validateWorkspaceSlug('MyWorkspace');
    expect(result.valid).toBe(false);
  });

  it('rejects a slug with special characters', () => {
    const result = validateWorkspaceSlug('my_workspace');
    expect(result.valid).toBe(false);
  });
});

describe('validateAgentPrompt', () => {
  it('accepts a valid prompt', () => {
    expect(validateAgentPrompt('Hello agent')).toEqual({ valid: true });
  });

  it('rejects an empty string', () => {
    const result = validateAgentPrompt('');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('empty');
  });

  it('rejects a whitespace-only string', () => {
    const result = validateAgentPrompt('   \t\n  ');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('empty');
  });

  it('accepts a string at exactly 2000 characters (after trim)', () => {
    expect(validateAgentPrompt('a'.repeat(2000))).toEqual({ valid: true });
  });

  it('rejects a string over 2000 characters (after trim)', () => {
    const result = validateAgentPrompt('a'.repeat(2001));
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at most 2000');
  });
});

describe('validateCatalogEntry', () => {
  const validEntry = {
    app_name: 'My App',
    description: 'A description',
    memory_mb: 512,
    docker_image: 'registry/image',
    image_tag: 'latest',
  };

  it('accepts a fully valid entry', () => {
    const result = validateCatalogEntry(validEntry);
    expect(result.valid).toBe(true);
    expect(Object.keys(result.errors)).toHaveLength(0);
  });

  it('rejects an empty app_name', () => {
    const result = validateCatalogEntry({ ...validEntry, app_name: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.app_name).toBeDefined();
  });

  it('rejects app_name over 100 characters', () => {
    const result = validateCatalogEntry({ ...validEntry, app_name: 'a'.repeat(101) });
    expect(result.valid).toBe(false);
    expect(result.errors.app_name).toBeDefined();
  });

  it('rejects an empty description', () => {
    const result = validateCatalogEntry({ ...validEntry, description: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.description).toBeDefined();
  });

  it('rejects description over 200 characters', () => {
    const result = validateCatalogEntry({ ...validEntry, description: 'a'.repeat(201) });
    expect(result.valid).toBe(false);
    expect(result.errors.description).toBeDefined();
  });

  it('rejects zero memory_mb', () => {
    const result = validateCatalogEntry({ ...validEntry, memory_mb: 0 });
    expect(result.valid).toBe(false);
    expect(result.errors.memory_mb).toBeDefined();
  });

  it('rejects negative memory_mb', () => {
    const result = validateCatalogEntry({ ...validEntry, memory_mb: -1 });
    expect(result.valid).toBe(false);
    expect(result.errors.memory_mb).toBeDefined();
  });

  it('rejects non-integer memory_mb', () => {
    const result = validateCatalogEntry({ ...validEntry, memory_mb: 1.5 });
    expect(result.valid).toBe(false);
    expect(result.errors.memory_mb).toBeDefined();
  });

  it('rejects an empty docker_image', () => {
    const result = validateCatalogEntry({ ...validEntry, docker_image: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.docker_image).toBeDefined();
  });

  it('rejects docker_image over 255 characters', () => {
    const result = validateCatalogEntry({ ...validEntry, docker_image: 'a'.repeat(256) });
    expect(result.valid).toBe(false);
    expect(result.errors.docker_image).toBeDefined();
  });

  it('rejects an empty image_tag', () => {
    const result = validateCatalogEntry({ ...validEntry, image_tag: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.image_tag).toBeDefined();
  });

  it('rejects image_tag over 100 characters', () => {
    const result = validateCatalogEntry({ ...validEntry, image_tag: 'a'.repeat(101) });
    expect(result.valid).toBe(false);
    expect(result.errors.image_tag).toBeDefined();
  });

  it('collects multiple errors at once', () => {
    const result = validateCatalogEntry({
      app_name: '',
      description: '',
      memory_mb: -1,
      docker_image: '',
      image_tag: '',
    });
    expect(result.valid).toBe(false);
    expect(Object.keys(result.errors).length).toBe(5);
  });
});
