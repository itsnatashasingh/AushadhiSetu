import { createHash } from "node:crypto";

function serialize(value: unknown, ancestors: Set<object>): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON does not support non-finite numbers.");
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value !== "object") {
    throw new TypeError(`Canonical JSON does not support ${typeof value} values.`);
  }
  if (ancestors.has(value)) {
    throw new TypeError("Canonical JSON does not support cyclic values.");
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const propertyNames = Object.getOwnPropertyNames(value);
      if (
        Object.getOwnPropertySymbols(value).length > 0 ||
        propertyNames.length !== value.length + 1 ||
        propertyNames.some(
          (name) =>
            name !== "length" &&
            (!/^(0|[1-9]\d*)$/.test(name) || Number(name) >= value.length),
        )
      ) {
        throw new TypeError("Canonical JSON arrays cannot have extra properties.");
      }

      const entries: string[] = [];
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.hasOwn(value, index)) {
          throw new TypeError("Canonical JSON does not support sparse arrays.");
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) {
          throw new TypeError("Canonical JSON supports only data properties.");
        }
        entries.push(serialize(descriptor.value, ancestors));
      }
      return `[${entries.join(",")}]`;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Canonical JSON supports only plain objects.");
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new TypeError("Canonical JSON does not support symbol keys.");
    }

    const keys = Object.keys(value).sort();
    if (Object.getOwnPropertyNames(value).length !== keys.length) {
      throw new TypeError("Canonical JSON does not support non-enumerable properties.");
    }
    const properties = keys.map((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) {
        throw new TypeError("Canonical JSON supports only data properties.");
      }
      return `${JSON.stringify(key)}:${serialize(descriptor.value, ancestors)}`;
    });
    return `{${properties.join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Canonical JSON uses UTF-8 JSON text with recursively lexicographically
 * sorted object keys, preserved array order, no insignificant whitespace,
 * and ECMAScript JSON number/string encoding. Undefined values, sparse arrays,
 * non-finite numbers, symbols, accessors, cycles, and non-plain objects fail.
 */
export function canonicalSerialize(value: unknown): string {
  return serialize(value, new Set());
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256")
    .update(canonicalSerialize(value), "utf8")
    .digest("hex");
}

export function sha256RecordSet<T>(
  records: readonly T[],
  identity: (record: T) => string,
): string {
  // Identity and canonical record text break ties without locale-dependent ordering.
  const sorted = records
    .map((record) => ({ record, canonical: canonicalSerialize(record) }))
    .sort((left, right) => {
      const identityOrder = compareStrings(identity(left.record), identity(right.record));
      return identityOrder || compareStrings(left.canonical, right.canonical);
    })
    .map(({ record }) => record);

  return sha256Canonical(sorted);
}
