import { PillButton } from "@/components/ui/PillButton";

export interface CategoryFilterProps {
  categories: string[];
  activeCategory: string;
  onChange: (category: string) => void;
}

export function CategoryFilter({
  categories,
  activeCategory,
  onChange,
}: CategoryFilterProps) {
  const allCategories = categories.includes("All")
    ? categories
    : ["All", ...categories];

  return (
    <div
      className="flex overflow-x-auto gap-2 snap-x snap-mandatory pb-1 scrollbar-hide"
      role="tablist"
      aria-label="Category filter"
    >
      {allCategories.map((category) => (
        <div key={category} className="snap-start flex-shrink-0">
          <PillButton
            active={activeCategory === category}
            onClick={() => onChange(category)}
          >
            {category}
          </PillButton>
        </div>
      ))}
    </div>
  );
}
