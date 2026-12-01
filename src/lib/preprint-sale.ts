// A paper batch is one atomic operation; each financial order keeps its limits.
export function preprintOrderSize(
  maximum: number | null | undefined,
  price: number,
) {
  return Math.max(
    1,
    Math.min(
      100,
      maximum ?? 100,
      price > 0 ? Math.floor(2147483647 / price) : 100,
    ),
  );
}
