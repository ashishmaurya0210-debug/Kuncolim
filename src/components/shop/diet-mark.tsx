const labels = { veg: "Vegetarian", non_veg: "Non-vegetarian", egg: "Contains egg" } as const;
const colours = {
  veg: "border-success text-success",
  non_veg: "border-danger text-danger",
  egg: "border-warning text-warning",
} as const;

/** Indian food mark: green square = veg, red = non-veg. */
export function DietMark({ diet }: { diet: keyof typeof labels }) {
  return (
    <span
      role="img"
      aria-label={labels[diet]}
      title={labels[diet]}
      className={`mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${colours[diet]}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
    </span>
  );
}
