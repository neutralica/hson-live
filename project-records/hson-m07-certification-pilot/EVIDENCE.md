# M07 pilot evidence

## Structural-JSON admission finding

The audit cites the input `{"_hson_elem":["x"],"ordinary":1,"$_meta":{"note":"ignored"}}`. The documented contract admits a single `_hson_elem` member in that envelope. The ordinary sibling has no role there, and ELEM has no metadata registry entry. The value `"x"` is independently the correct projection of a valid complete primitive carrier. [JSON representation](../../docs/hson-json.md)

On the integrated base, the built public `fromJson` rejects the malformed input both as JSON text and as an object. The built public `fromJsonValue` also rejects the native object. All report `'_hson_elem' object may not have siblings` from `parse_json`. A metadata-only malformed sibling behaves the same. Git shows the check was already introduced in `c6f52dfd4e7ca40abddc54321e5a2e7e9e31f141`, an ancestor of both the integrated base and the M07 audit checkpoint. Its parent retained the deficient projection path. Keep the historical finding and its rejection fixture. The guide's present-tense claim needs a focused documentation correction. The pilot leaves the parser unchanged.
