/** Check attribute text before the escaping required by HTML and XML output. */
export function xml_attribute_value_issue(value: string): string | undefined {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const illegal =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0B ||
      code === 0x0C ||
      (code >= 0x0E && code <= 0x1F);
    if (illegal) {
      return `Illegal XML control char U+${code.toString(16).padStart(4, "0")} in attribute value`;
    }
  }
}
