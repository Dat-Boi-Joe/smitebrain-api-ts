/**
 * Runtime checks for API responses.
 *
 * Each response interface is written by hand, and its decoder is an
 * {@link object} call typed by that interface. The two cannot drift apart: a
 * field that is missing, extra, or checked as a different type (a decoder for
 * `string` where the interface says `string | null`) does not compile.
 *
 * Decoders build new objects from the fields they know, so fields the API
 * adds later are dropped, and known fields always have the declared type.
 */

/** Checks an unknown value and returns it as a `T`, or throws {@link DecodeFailure}. */
export interface Decoder<T> {
  readonly decode: (value: unknown) => T;
  /** The value of a field the API left out. Without it the field is required. */
  readonly absent?: () => T;
  /**
   * Never set. It makes `Decoder` invariant in `T`, so that a decoder which
   * is stricter than the declared type is a compile error, not only one that
   * is looser.
   */
  readonly invariant?: (value: T) => T;
}

/** A decoder for one object field, which may have another name in the JSON. */
export type Field<T> = Decoder<T> & { readonly wire?: string };

/** One decoder per property of `T`. */
export type Fields<T> = { readonly [K in keyof T]-?: Field<T[K]> };

/** A value did not have the expected shape. The client turns it into a `DecodeError`. */
export class DecodeFailure extends Error {
  /** Where the value is, innermost segment first. */
  readonly #path: (string | number)[] = [];

  constructor(expected: string, value: unknown) {
    super(`expected ${expected}, got ${describe(value)}`);
  }

  within(segment: string | number): this {
    this.#path.push(segment);
    return this;
  }

  /** The place in the body, such as `data[3].name`. */
  get path(): string {
    return this.#path.reduceRight<string>((path, segment) => {
      if (typeof segment === "number") return `${path}[${segment}]`;
      return path === "" ? segment : `${path}.${segment}`;
    }, "");
  }
}

function describe(value: unknown): string {
  if (value === undefined) return "nothing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (typeof value === "number") return `the number ${value}`;
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

function within(segment: string | number, error: unknown): unknown {
  return error instanceof DecodeFailure ? error.within(segment) : error;
}

export const string: Decoder<string> = {
  decode(value) {
    if (typeof value !== "string") throw new DecodeFailure("a string", value);
    return value;
  },
};

export const boolean: Decoder<boolean> = {
  decode(value) {
    if (typeof value !== "boolean") throw new DecodeFailure("a boolean", value);
    return value;
  },
};

export const number: Decoder<number> = {
  decode(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new DecodeFailure("a number", value);
    }
    return value;
  },
};

function wholeNumber(max: number): Decoder<number> {
  return {
    decode(value) {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
        throw new DecodeFailure("a whole number of 0 or more", value);
      }
      return value;
    },
  };
}

/** A count that can be large, such as games or XP. */
export const uint: Decoder<number> = wholeNumber(Number.MAX_VALUE);
/** A small whole number, such as a tier, a level or an SR. */
export const uint32: Decoder<number> = wholeNumber(0xffff_ffff);

/** Any string, and nothing narrower. */
export type AnyString = string & Record<never, never>;

/**
 * A string enum the API may extend. The type must admit any string (see
 * `OpenEnum`), because values this version does not know are passed through.
 */
export function openEnum<T extends string>(
  ..._mustAdmitAnyString: AnyString extends T ? [] : [never]
): Decoder<T> {
  return string as unknown as Decoder<T>;
}

export function array<T>(item: Decoder<T>): Decoder<T[]> {
  return {
    decode(value) {
      if (!Array.isArray(value)) throw new DecodeFailure("an array", value);
      let index = 0;
      try {
        const items: T[] = [];
        for (; index < value.length; index++) items.push(item.decode(value[index]));
        return items;
      } catch (error) {
        throw within(index, error);
      }
    },
  };
}

function entriesOf(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new DecodeFailure("an object", value);
  }
  return value as Record<string, unknown>;
}

export function record<T>(item: Decoder<T>): Decoder<Record<string, T>> {
  return {
    decode(value) {
      // `fromEntries` defines own properties, so a key such as `__proto__` is only data.
      return Object.fromEntries(
        Object.entries(entriesOf(value)).map(([key, entry]) => {
          try {
            return [key, item.decode(entry)];
          } catch (error) {
            throw within(key, error);
          }
        }),
      );
    },
  };
}

export function object<T extends object>(fields: Fields<T>): Decoder<T> {
  const plan = Object.entries<Omit<Field<unknown>, "invariant">>(fields).map(([key, field]) => ({
    key,
    wire: field.wire ?? key,
    field,
  }));
  return {
    decode(value) {
      const source = entriesOf(value);
      const result: Record<string, unknown> = {};
      for (const { key, wire, field } of plan) {
        const entry = Object.hasOwn(source, wire) ? source[wire] : undefined;
        try {
          result[key] =
            entry === undefined && field.absent !== undefined
              ? field.absent()
              : field.decode(entry);
        } catch (error) {
          throw within(wire, error);
        }
      }
      return result as T;
    },
  };
}

/** A pair the API sends as a two-element array. */
export function pair<A, B, T>(
  first: Decoder<A>,
  second: Decoder<B>,
  combine: (first: A, second: B) => T,
): Decoder<T> {
  return {
    decode(value) {
      if (!Array.isArray(value) || value.length !== 2) {
        throw new DecodeFailure("an array of two values", value);
      }
      return combine(at(0, first, value[0]), at(1, second, value[1]));
    },
  };
}

function at<T>(segment: string | number, decoder: Decoder<T>, value: unknown): T {
  try {
    return decoder.decode(value);
  } catch (error) {
    throw within(segment, error);
  }
}

/** A field that may be `null` or left out. Both become `null`. */
export function nullable<T>(decoder: Decoder<T>): Decoder<T | null> {
  return {
    decode: (value) => (value === null ? null : decoder.decode(value)),
    absent: () => null,
  };
}

/** A field that may be left out, but may not be `null`. */
export function withDefault<T>(decoder: Decoder<T>, absent: () => T): Decoder<T> {
  return { decode: decoder.decode, absent };
}

/** An array that is empty when left out. */
export function list<T>(item: Decoder<T>): Decoder<T[]> {
  return withDefault(array(item), () => []);
}

/** A map that is empty when left out. */
export function map<T>(item: Decoder<T>): Decoder<Record<string, T>> {
  return withDefault(record(item), () => ({}));
}

/** Read a field from another name in the JSON. */
export function from<T>(wire: string, decoder: Decoder<T>): Field<T> {
  return { ...decoder, wire };
}

/** A decoded success body: the data and the release it was computed from. */
export interface Envelope<T> {
  readonly data: T;
  readonly release: string;
}

const releaseOnly = object<{ release: string }>({ release: string });

/**
 * The API's `{ data, meta }` success body. `combine` merges the `meta` fields
 * an endpoint adds besides the release into its result.
 */
export function envelope<D, M, T>(
  data: Decoder<D>,
  meta: Decoder<M>,
  combine: (data: D, meta: M) => T,
): Decoder<Envelope<T>> {
  return {
    decode(value) {
      const source = entriesOf(value);
      const decodedData = at("data", data, source.data);
      const { release } = at("meta", releaseOnly, source.meta);
      return { data: combine(decodedData, at("meta", meta, source.meta)), release };
    },
  };
}

/** The `{ data, meta }` body of an endpoint whose `meta` adds nothing this package reads. */
export function plainEnvelope<T>(data: Decoder<T>): Decoder<Envelope<T>> {
  return envelope(data, object<Record<never, never>>({}), (decoded) => decoded);
}
