import "server-only";
import { Text } from "@react-pdf/renderer";
import type { ComponentProps, ReactNode } from "react";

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
export function BookText({ language, style, render, children, ...props }: ComponentProps<typeof Text> & { language: string }) {
  if (language !== "tr" || !style) return <Text {...props} style={style} {...(render ? { render } : {})}>{children}</Text>;
  const styles = Array.isArray(style) ? style : [style];
  const transform = styles.reduce<string | undefined>((value, item) => item?.textTransform ?? value, undefined);
  if (transform !== "uppercase") return <Text {...props} style={style} {...(render ? { render } : {})}>{children}</Text>;
  return (
    <Text {...props} style={[...styles, { textTransform: "none" }]} {...(render ? { render: (page: Parameters<typeof render>[0]) => turkishCaps(render(page)) } : {})}>
      {turkishCaps(children)}
    </Text>
  );
}
