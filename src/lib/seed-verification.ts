const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):?(\d{2}))$/i;

export function normalizeTimestampToUtc(value: string): string | null {
  const match = timestampPattern.exec(value);
  if (!match) {
    return null;
  }

  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    fractionText = "",
    timezone,
    offsetSign,
    offsetHourText,
    offsetMinuteText,
  ] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const localDate = new Date(0);
  localDate.setUTCFullYear(year, month - 1, day);
  localDate.setUTCHours(hour, minute, second, 0);

  if (
    localDate.getUTCFullYear() !== year ||
    localDate.getUTCMonth() !== month - 1 ||
    localDate.getUTCDate() !== day ||
    localDate.getUTCHours() !== hour ||
    localDate.getUTCMinutes() !== minute ||
    localDate.getUTCSeconds() !== second
  ) {
    return null;
  }

  let offsetMinutes = 0;
  if (timezone.toUpperCase() !== "Z") {
    const offsetHours = Number(offsetHourText);
    const offsetMinutePart = Number(offsetMinuteText);
    if (offsetHours > 23 || offsetMinutePart > 59) {
      return null;
    }

    const magnitude = offsetHours * 60 + offsetMinutePart;
    offsetMinutes = offsetSign === "+" ? magnitude : -magnitude;
  }

  const utcMilliseconds =
    localDate.getTime() - offsetMinutes * 60 * 1000;
  const utcDate = new Date(utcMilliseconds);
  if (Number.isNaN(utcDate.getTime())) {
    return null;
  }

  const utcWholeSeconds = utcDate.toISOString().split(".")[0];
  const microseconds = fractionText.padEnd(6, "0");

  return `${utcWholeSeconds}.${microseconds}Z`;
}

export function seedValuesEqual(
  field: string,
  actual: unknown,
  expected: unknown,
): boolean {
  if (field === "received_at") {
    if (typeof actual !== "string" || typeof expected !== "string") {
      return false;
    }

    const actualInstant = normalizeTimestampToUtc(actual);
    const expectedInstant = normalizeTimestampToUtc(expected);

    return actualInstant !== null && actualInstant === expectedInstant;
  }

  return (
    JSON.stringify(actual ?? null) === JSON.stringify(expected ?? null)
  );
}
