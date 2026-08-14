// Pure utility functions for Shoal UI
// All functions are side-effect free and easily testable with property-based tests.

import { ROUTES } from './constants';

// --- Interfaces ---

export interface Breadcrumb {
  label: string;
  path?: string;
}

export interface App {
  name: string;
  category: string;
  [key: string]: any;
}

export interface AppInstance {
  tier: 'lite' | 'medium' | 'ai-studio';
  [key: string]: any;
}

// --- Route-to-label mapping for breadcrumbs ---

const ROUTE_LABELS: Record<string, string> = {
  [ROUTES.NEW]: 'New Chat',
  [ROUTES.INSTALLED]: 'Installed Apps',
  [ROUTES.LITE_CATALOG]: 'Lite Apps',
  [ROUTES.MEDIUM_CATALOG]: 'Medium Apps',
  [ROUTES.AI_STUDIO]: 'AI Studio',
  [ROUTES.SHOAL_APPS]: 'Shoal Apps',
  [ROUTES.INDUSTRY_PACKS]: 'Industry Packs',
  [ROUTES.SETTINGS]: 'Settings',
  [ROUTES.ADMIN]: 'Admin',
  [ROUTES.ADMIN_USERS]: 'Users',
  [ROUTES.ADMIN_CATALOG]: 'Catalog',
  [ROUTES.ADMIN_RESOURCES]: 'Resources',
  [ROUTES.ADMIN_AUDIT]: 'Audit',
};

// --- Utility Functions ---

/**
 * Derives breadcrumb array from a route path.
 * First element is always "Home", last element matches the page name.
 * Array length = route depth + 1.
 */
export function deriveBreadcrumbs(path: string): Breadcrumb[] {
  const breadcrumbs: Breadcrumb[] = [{ label: 'Home', path: '/' }];

  if (!path || path === '/') {
    return breadcrumbs;
  }

  // Normalize path: remove trailing slash
  const normalized = path.endsWith('/') ? path.slice(0, -1) : path;

  // Build intermediate paths from segments
  const segments = normalized.split('/').filter(Boolean);
  let currentPath = '';

  for (let i = 0; i < segments.length; i++) {
    currentPath += '/' + segments[i];
    const label = ROUTE_LABELS[currentPath];

    if (label) {
      const isLast = i === segments.length - 1;
      breadcrumbs.push({
        label,
        path: isLast ? undefined : currentPath,
      });
    }
  }

  return breadcrumbs;
}

/**
 * Returns a single uppercase initial from the user's name (or email if name is absent).
 */
export function getAvatarInitial(user: { name?: string; email: string }): string {
  const source = user.name && user.name.trim().length > 0 ? user.name.trim() : user.email;
  return source.charAt(0).toUpperCase();
}

/**
 * Returns formatted string "X.X GB / Y.X GB RAM Used" where values are MB converted to GB,
 * rounded to one decimal place.
 */
export function formatMemoryGauge(usedMb: number, totalMb: number): string {
  const usedGb = (usedMb / 1024).toFixed(1);
  const totalGb = (totalMb / 1024).toFixed(1);
  return `${usedGb} GB / ${totalGb} GB RAM Used`;
}

/**
 * Returns time remaining in "Xh Ym" format where 0 ≤ Y < 60 and X ≥ 0.
 * If resetTime is in the past or equal to now, returns "0h 0m".
 */
export function formatTimeRemaining(resetTime: Date, now: Date): string {
  const diffMs = resetTime.getTime() - now.getTime();

  if (diffMs <= 0) {
    return '0h 0m';
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${hours}h ${minutes}m`;
}

/**
 * Filters apps by name using case-insensitive matching.
 * Returns only apps whose name includes the query string (no false negatives).
 */
export function filterAppsByName(apps: App[], query: string): App[] {
  if (!query) {
    return apps;
  }
  const lowerQuery = query.toLowerCase();
  return apps.filter((app) => app.name.toLowerCase().includes(lowerQuery));
}

/**
 * Groups apps by their category field.
 * Returns a Record where keys are category names and values are arrays of apps in that category.
 */
export function groupByCategory(apps: App[]): Record<string, App[]> {
  const groups: Record<string, App[]> = {};

  for (const app of apps) {
    const category = app.category;
    if (!groups[category]) {
      groups[category] = [];
    }
    groups[category].push(app);
  }

  return groups;
}

/**
 * Computes filter counts for installed app instances by tier.
 * Returns { all, lite, medium, aiStudio } where all === lite + medium + aiStudio.
 */
export function computeFilterCounts(apps: AppInstance[]): {
  all: number;
  lite: number;
  medium: number;
  aiStudio: number;
} {
  let lite = 0;
  let medium = 0;
  let aiStudio = 0;

  for (const app of apps) {
    switch (app.tier) {
      case 'lite':
        lite++;
        break;
      case 'medium':
        medium++;
        break;
      case 'ai-studio':
        aiStudio++;
        break;
    }
  }

  return {
    all: lite + medium + aiStudio,
    lite,
    medium,
    aiStudio,
  };
}

/**
 * Returns true if the given app name exists in the installed set.
 */
export function isAppInstalled(appName: string, installedSet: Set<string>): boolean {
  return installedSet.has(appName);
}

/**
 * Returns true if the given version should trigger the What's New modal
 * (i.e., the version has NOT been dismissed previously).
 */
export function shouldShowWhatsNew(version: string, dismissedVersions: string[]): boolean {
  return !dismissedVersions.includes(version);
}
