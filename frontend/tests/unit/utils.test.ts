import { describe, it, expect } from 'vitest';
import {
  deriveBreadcrumbs,
  getAvatarInitial,
  formatMemoryGauge,
  formatTimeRemaining,
  filterAppsByName,
  groupByCategory,
  computeFilterCounts,
  isAppInstalled,
  shouldShowWhatsNew,
} from '@/lib/utils';

describe('deriveBreadcrumbs', () => {
  it('returns only Home for root path', () => {
    const result = deriveBreadcrumbs('/');
    expect(result).toEqual([{ label: 'Home', path: '/' }]);
  });

  it('returns Home + page for single-level route', () => {
    const result = deriveBreadcrumbs('/new');
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ label: 'Home', path: '/' });
    expect(result[1]).toEqual({ label: 'New Chat', path: undefined });
  });

  it('returns Home + parent + page for nested route', () => {
    const result = deriveBreadcrumbs('/installed/explore');
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ label: 'Home', path: '/' });
    expect(result[1]).toEqual({ label: 'Installed Apps', path: '/installed' });
    expect(result[2]).toEqual({ label: 'Lite Apps', path: undefined });
  });

  it('handles admin nested routes', () => {
    const result = deriveBreadcrumbs('/admin/users');
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ label: 'Home', path: '/' });
    expect(result[1]).toEqual({ label: 'Admin', path: '/admin' });
    expect(result[2]).toEqual({ label: 'Users', path: undefined });
  });

  it('first element is always Home', () => {
    const paths = ['/new', '/installed', '/settings', '/admin/audit'];
    for (const p of paths) {
      const result = deriveBreadcrumbs(p);
      expect(result[0]).toEqual({ label: 'Home', path: '/' });
    }
  });
});

describe('getAvatarInitial', () => {
  it('returns first character of name uppercased', () => {
    expect(getAvatarInitial({ name: 'John', email: 'john@example.com' })).toBe('J');
  });

  it('returns first character of email if name is empty', () => {
    expect(getAvatarInitial({ name: '', email: 'alice@example.com' })).toBe('A');
  });

  it('returns first character of email if name is undefined', () => {
    expect(getAvatarInitial({ email: 'bob@example.com' })).toBe('B');
  });

  it('uppercases lowercase names', () => {
    expect(getAvatarInitial({ name: 'jane', email: 'x@x.com' })).toBe('J');
  });

  it('trims whitespace-only names and falls back to email', () => {
    expect(getAvatarInitial({ name: '   ', email: 'test@x.com' })).toBe('T');
  });
});

describe('formatMemoryGauge', () => {
  it('formats correctly for typical values', () => {
    expect(formatMemoryGauge(8192, 16384)).toBe('8.0 GB / 16.0 GB RAM Used');
  });

  it('rounds to one decimal place', () => {
    expect(formatMemoryGauge(1500, 16384)).toBe('1.5 GB / 16.0 GB RAM Used');
  });

  it('handles zero usage', () => {
    expect(formatMemoryGauge(0, 16384)).toBe('0.0 GB / 16.0 GB RAM Used');
  });

  it('handles small values', () => {
    expect(formatMemoryGauge(512, 1024)).toBe('0.5 GB / 1.0 GB RAM Used');
  });
});

describe('formatTimeRemaining', () => {
  it('formats hours and minutes correctly', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const reset = new Date('2024-01-01T12:30:00Z');
    expect(formatTimeRemaining(reset, now)).toBe('2h 30m');
  });

  it('returns 0h 0m when resetTime is in the past', () => {
    const now = new Date('2024-01-01T12:00:00Z');
    const reset = new Date('2024-01-01T10:00:00Z');
    expect(formatTimeRemaining(reset, now)).toBe('0h 0m');
  });

  it('returns 0h 0m when resetTime equals now', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    expect(formatTimeRemaining(now, now)).toBe('0h 0m');
  });

  it('handles exact hours', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const reset = new Date('2024-01-01T13:00:00Z');
    expect(formatTimeRemaining(reset, now)).toBe('3h 0m');
  });

  it('handles minutes only', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const reset = new Date('2024-01-01T10:45:00Z');
    expect(formatTimeRemaining(reset, now)).toBe('0h 45m');
  });
});

describe('filterAppsByName', () => {
  const apps = [
    { name: 'Slack', category: 'Communication' },
    { name: 'Salesforce', category: 'Sales' },
    { name: 'Analytics Pro', category: 'Analytics' },
  ];

  it('returns all apps for empty query', () => {
    expect(filterAppsByName(apps, '')).toEqual(apps);
  });

  it('filters case-insensitively', () => {
    const result = filterAppsByName(apps, 'sal');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Salesforce');
  });

  it('returns empty array when no match', () => {
    expect(filterAppsByName(apps, 'xyz')).toHaveLength(0);
  });

  it('matches partial names', () => {
    const result = filterAppsByName(apps, 'pro');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Analytics Pro');
  });
});

describe('groupByCategory', () => {
  const apps = [
    { name: 'App1', category: 'Sales' },
    { name: 'App2', category: 'Marketing' },
    { name: 'App3', category: 'Sales' },
  ];

  it('groups apps correctly', () => {
    const result = groupByCategory(apps);
    expect(Object.keys(result)).toHaveLength(2);
    expect(result['Sales']).toHaveLength(2);
    expect(result['Marketing']).toHaveLength(1);
  });

  it('returns empty object for empty array', () => {
    expect(groupByCategory([])).toEqual({});
  });

  it('preserves all apps (sum of groups equals input length)', () => {
    const result = groupByCategory(apps);
    const total = Object.values(result).reduce((sum, arr) => sum + arr.length, 0);
    expect(total).toBe(apps.length);
  });
});

describe('computeFilterCounts', () => {
  it('counts tiers correctly', () => {
    const apps = [
      { tier: 'lite' as const },
      { tier: 'lite' as const },
      { tier: 'medium' as const },
      { tier: 'ai-studio' as const },
    ];
    const result = computeFilterCounts(apps);
    expect(result).toEqual({ all: 4, lite: 2, medium: 1, aiStudio: 1 });
  });

  it('returns all zeros for empty array', () => {
    expect(computeFilterCounts([])).toEqual({ all: 0, lite: 0, medium: 0, aiStudio: 0 });
  });

  it('all equals sum of tiers', () => {
    const apps = [
      { tier: 'lite' as const },
      { tier: 'medium' as const },
      { tier: 'medium' as const },
      { tier: 'ai-studio' as const },
      { tier: 'ai-studio' as const },
    ];
    const result = computeFilterCounts(apps);
    expect(result.all).toBe(result.lite + result.medium + result.aiStudio);
  });
});

describe('isAppInstalled', () => {
  const installed = new Set(['Slack', 'Notion', 'Linear']);

  it('returns true for installed app', () => {
    expect(isAppInstalled('Slack', installed)).toBe(true);
  });

  it('returns false for non-installed app', () => {
    expect(isAppInstalled('Trello', installed)).toBe(false);
  });

  it('is case-sensitive', () => {
    expect(isAppInstalled('slack', installed)).toBe(false);
  });
});

describe('shouldShowWhatsNew', () => {
  it('returns true when version not in dismissed list', () => {
    expect(shouldShowWhatsNew('1.2.0', ['1.0.0', '1.1.0'])).toBe(true);
  });

  it('returns false when version is in dismissed list', () => {
    expect(shouldShowWhatsNew('1.1.0', ['1.0.0', '1.1.0'])).toBe(false);
  });

  it('returns true for empty dismissed list', () => {
    expect(shouldShowWhatsNew('1.0.0', [])).toBe(true);
  });
});
