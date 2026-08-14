import { describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import { render, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SuggestionCard } from "@/components/ui/SuggestionCard";

/**
 * Feature: shoal-ui-overhaul, Property 4: Suggestion card populates input
 *
 * **Validates: Requirements 4.6**
 *
 * For any non-empty suggestion text string, clicking the suggestion card
 * SHALL set the input field's value to exactly that string with no mutation.
 */
describe("Feature: shoal-ui-overhaul, Property 4: Suggestion card populates input", () => {
  it("clicking the suggestion card calls onClick with exactly the text prop value (no mutation)", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 200 }),
        async (text) => {
          const onClick = vi.fn();
          const user = userEvent.setup();

          const { container } = render(
            <SuggestionCard text={text} onClick={onClick} />,
          );

          const button = container.querySelector('[role="button"]');
          expect(button).not.toBeNull();

          await user.click(button!);

          expect(onClick).toHaveBeenCalledTimes(1);
          expect(onClick).toHaveBeenCalledWith(text);

          // Verify the received argument is exactly the same string (no mutation)
          const receivedValue = onClick.mock.calls[0][0];
          expect(receivedValue).toBe(text);
          expect(receivedValue.length).toBe(text.length);

          cleanup();
        },
      ),
      { numRuns: 100 },
    );
  });

  it("the text displayed in the card matches the text prop exactly", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 200 }), (text) => {
        const { container } = render(
          <SuggestionCard text={text} onClick={() => {}} />,
        );

        const paragraph = container.querySelector("p");
        expect(paragraph).not.toBeNull();
        expect(paragraph!.textContent).toBe(text);

        cleanup();
      }),
      { numRuns: 100 },
    );
  });
});
