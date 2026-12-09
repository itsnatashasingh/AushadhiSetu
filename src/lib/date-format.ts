export function formatDateOnly(
  value: string,
  locale?: Intl.LocalesArgument,
): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: "UTC",
  });
}
