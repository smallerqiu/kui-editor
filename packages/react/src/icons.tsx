import type { CSSProperties } from "react";
import type { SVGPathItem } from "kui-icons";
import {
  Bold,
  Code,
  CodeXml,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link,
  List,
  ListOrdered,
  Maximize,
  Minimize,
  Quote,
  Redo,
  RemoveFormatting,
  Strikethrough,
  Table,
  Underline,
  Undo,
  Unlink,
} from "kui-icons";
import type { ToolbarIconName } from "@kui-editor/core";

const iconMap: Record<ToolbarIconName, SVGPathItem[]> = {
  Undo,
  Redo,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  CodeXml,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Link,
  Unlink,
  Image: ImageIcon,
  Table,
  Maximize,
  Minimize,
  RemoveFormatting,
};

const parseIconStyle = (value: string): CSSProperties => {
  const result: Record<string, string> = {};
  if (!value) return result as CSSProperties;
  for (const rule of value.split(";")) {
    const separator = rule.indexOf(":");
    if (separator === -1) continue;
    const property = rule.slice(0, separator).trim();
    const propertyValue = rule.slice(separator + 1).trim();
    if (!property || !propertyValue) continue;
    const name = property.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
    result[name] = propertyValue;
  }
  return result as CSSProperties;
};

export function ToolbarIcon(props: { name: ToolbarIconName }) {
  const paths = iconMap[props.name] ?? [];
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      {paths.map((item, index) => (
        <path key={index} d={item.d} style={parseIconStyle(item.s ?? "")} />
      ))}
    </svg>
  );
}

export { iconMap, parseIconStyle };
