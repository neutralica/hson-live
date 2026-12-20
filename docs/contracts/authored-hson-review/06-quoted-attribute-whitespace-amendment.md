# Quoted attribute whitespace

LANG00-A admits physical tab, LF, CR and CRLF inside double-quoted attribute values. Physical CR and CRLF decode to LF. JSON escapes keep their decoded characters. Leading and trailing spaces, indentation and blank lines remain part of the value.

The three historical quoted-string cases with physical U+0009, U+000A and U+000D in an attribute are now accepted in the active corpus. Their original worksheet verdicts remain historical evidence. Other raw C0 controls and physical line continuations after a backslash still reject. Raw controls still reject in single-quoted names.
