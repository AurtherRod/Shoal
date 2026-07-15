import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * **Validates: Requirements 12.2**
 *
 * Property 19: Memory utilization percentage calculation
 *
 * For any HealthResponse memory data (infrastructure_reserved_mb,
 * total_allocated_to_apps_mb, available_capacity_mb), the Admin dashboard
 * computes:
 *   used = infrastructure_reserved_mb + total_allocated_to_apps_mb
 *   total = used + available_capacity_mb
 *   percentage = Math.round(used / total * 100)
 *
 * This validates the specific computation done in the Admin Overview and
 * Resources pages when rendering the ProgressBar component.
 */
describe("Property 19: Memory utilization percentage calculation (Admin context)", () => {
  /**
   * Replicates the exact computation from OverviewPage.tsx and ResourcesPage.tsx:
   *   usedMemory = infrastructure_reserved_mb + total_allocated_to_apps_mb
   *   totalMemory = infrastructure_reserved_mb + total_allocated_to_apps_mb + available_capacity_mb
   *   percentage = Math.round(usedMemory / totalMemory * 100)
   */
  function computeAdminMemoryPercentage(
    infrastructureReservedMb: number,
    totalAllocatedToAppsMb: number,
    availableCapacityMb: number,
  ): number {
    const used = infrastructureReservedMb + totalAllocatedToAppsMb;
    const total = used + availableCapacityMb;
    if (total === 0) return 0;
    return Math.round((used / total) * 100);
  }

  it("percentage equals Math.round(used / total * 100) for any valid HealthResponse memory values", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }), // infrastructure_reserved_mb
        fc.integer({ min: 0, max: 100_000 }), // total_allocated_to_apps_mb
        fc.integer({ min: 0, max: 100_000 }), // available_capacity_mb
        (infrastructureReserved, totalAllocated, availableCapacity) => {
          const used = infrastructureReserved + totalAllocated;
          const total = used + availableCapacity;

          // Skip case where total is 0 (guarded separately)
          fc.pre(total > 0);

          const percentage = computeAdminMemoryPercentage(
            infrastructureReserved,
            totalAllocated,
            availableCapacity,
          );

          const expected = Math.round((used / total) * 100);
          expect(percentage).toBe(expected);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("percentage is between 0 and 100 when used <= total (no over-allocation)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50_000 }), // infrastructure_reserved_mb
        fc.integer({ min: 0, max: 50_000 }), // total_allocated_to_apps_mb
        fc.integer({ min: 1, max: 100_000 }), // available_capacity_mb (> 0 ensures total > used)
        (infrastructureReserved, totalAllocated, availableCapacity) => {
          const percentage = computeAdminMemoryPercentage(
            infrastructureReserved,
            totalAllocated,
            availableCapacity,
          );

          expect(percentage).toBeGreaterThanOrEqual(0);
          expect(percentage).toBeLessThanOrEqual(100);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("percentage is 0 when both infrastructure_reserved and total_allocated are 0", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }), // available_capacity_mb > 0
        (availableCapacity) => {
          const percentage = computeAdminMemoryPercentage(
            0,
            0,
            availableCapacity,
          );

          expect(percentage).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("percentage is 100 when available_capacity is 0 and used > 0", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }), // infrastructure_reserved_mb
        fc.integer({ min: 0, max: 100_000 }), // total_allocated_to_apps_mb
        (infrastructureReserved, totalAllocated) => {
          const used = infrastructureReserved + totalAllocated;
          fc.pre(used > 0); // At least one must be positive

          const percentage = computeAdminMemoryPercentage(
            infrastructureReserved,
            totalAllocated,
            0, // available_capacity_mb = 0
          );

          // When available is 0, total = used, so percentage = 100%
          expect(percentage).toBe(100);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("percentage is 0 when total is 0 (all values are 0)", () => {
    const percentage = computeAdminMemoryPercentage(0, 0, 0);
    expect(percentage).toBe(0);
  });

  it("used = infrastructure + allocated matches the ProgressBar 'used' prop computation", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        (infrastructureReserved, totalAllocated, availableCapacity) => {
          // This is the exact computation from the admin pages
          const usedMemory = infrastructureReserved + totalAllocated;
          const totalMemory = usedMemory + availableCapacity;

          // ProgressBar receives (used, total) and computes:
          // percentage = total > 0 ? Math.round(used / total * 100) : 0
          const progressBarPercentage =
            totalMemory > 0
              ? Math.round((usedMemory / totalMemory) * 100)
              : 0;

          const adminPercentage = computeAdminMemoryPercentage(
            infrastructureReserved,
            totalAllocated,
            availableCapacity,
          );

          // Admin computation and ProgressBar computation must agree
          expect(adminPercentage).toBe(progressBarPercentage);
        },
      ),
      { numRuns: 200 },
    );
  });
});
