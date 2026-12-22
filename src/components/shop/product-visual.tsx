type Props = {
  name: string;
  illustration: string | null;
  imageUrl: string | null;
  size?: "sm" | "md" | "lg" | "card";
};

const sizes = {
  sm: "size-14 text-3xl rounded-xl",
  md: "aspect-square w-full text-5xl rounded-xl",
  lg: "aspect-[4/3] w-full text-7xl rounded-2xl",
  card: "aspect-[5/4] w-full text-6xl md:text-7xl rounded-xl",
};

/** Product photo, or the seller's chosen illustration when there is no photo yet. */
export function ProductVisual({ name, illustration, imageUrl, size = "md" }: Props) {
  if (imageUrl) {
    // Supabase Storage URLs; image optimisation is off on Cloudflare.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={name}
        className={`${sizes[size]} bg-white object-contain`}
        loading="lazy"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={name}
      className={`${sizes[size]} grid place-items-center bg-surface select-none`}
    >
      <span aria-hidden="true">{illustration ?? "🛍️"}</span>
    </div>
  );
}
