import {
  HSON_META_MARKUP_PREFIX,
  HSON_META_TRANSIT_PREFIX,
} from "../../../../core/constants.js";
import { hson_metadata_candidate_key } from "../../../../core/hson-metadata.js";
import { _throw_transform_err } from "../sys-utils/throw-transform-err.utils.js";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function encode_hex(value: string): string {
  return Array.from(textEncoder.encode(value), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function decode_hex(value: string): string | undefined {
  if (value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-f]+$/.test(value)) {
    return undefined;
  }
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < value.length; index += 2) {
    bytes[index / 2] = Number.parseInt(value.slice(index, index + 2), 16);
  }
  try {
    return textDecoder.decode(bytes);
  } catch {
    return undefined;
  }
}

export function hson_metadata_transit_name(markupName: string): string {
  const candidate = hson_metadata_candidate_key(markupName);
  if (candidate === undefined || candidate.length === 0) {
    _throw_transform_err(
      `invalid Hson metadata markup name "${markupName}"`,
      "hson-metadata-transit",
    );
  }
  return `${HSON_META_TRANSIT_PREFIX}${encode_hex(candidate)}`;
}

export function decode_hson_metadata_transit_name(
  transitName: string,
): string | undefined {
  if (!transitName.startsWith(HSON_META_TRANSIT_PREFIX)) return undefined;
  const key = decode_hex(transitName.slice(HSON_META_TRANSIT_PREFIX.length));
  return key === undefined ? undefined : `${HSON_META_MARKUP_PREFIX}${key}`;
}

export function is_hson_metadata_transit_name(name: string): boolean {
  return name.startsWith(HSON_META_TRANSIT_PREFIX);
}
