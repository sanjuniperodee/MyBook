import "server-only";
import { Text } from "@react-pdf/renderer";
import type { ComponentProps, ReactNode } from "react";

// React-PDF overloads Text for both document text and SVG labels. This wrapper is only
// for document text; SVG labels have no page callback or text layout styles.
type DocumentTextProps<P> = P extends unknown ? ("render" extends keyof P ? P : never) : never;
type BookTextProps = DocumentTextProps<ComponentProps<typeof Text>> & { language: string };

function casing(style: unknown): string | undefined {
  if (Array.isArray(style)) return style.reduce<string | undefined>((prev, entry) => casing(entry) ?? prev, undefined);
  if (style && typeof style === "object" && "textTransform" in style && typeof style.textTransform === "string") return style.textTransform;
  return undefined;
}

function turkishCaps(node: ReactNode): ReactNode {
  if (typeof node === "string") return node.toLocaleUpperCase("tr");
  if (Array.isArray(node)) return node.map(turkishCaps);
  return node;
}

/**
 * react-pdf uses locale-neutral CSS text transforms even when Document has a language.
 * Shape Turkish capitals before PDF layout so both dotted and dotless I match the HTML proof.
 * For all other languages and styles, preserve the renderer's existing behavior.
 */
export function BookText({ language, style, render, children, ...props }: BookTextProps) {
  if (language !== "tr" || !style) return <Text {...props} style={style} {...(render ? { render } : {})}>{children}</Text>;
  if (casing(style) !== "uppercase") return <Text {...props} style={style} {...(render ? { render } : {})}>{children}</Text>;
  return (
    <Text {...props} style={[style, { textTransform: "none" }]} {...(render ? { render: (page: Parameters<typeof render>[0]) => turkishCaps(render(page)) } : {})}>
      {turkishCaps(children)}
    </Text>
  );
}
