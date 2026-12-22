import { Document, Page } from "@react-pdf/renderer";
import { expect, it } from "vitest";
import { BookText } from "@/modules/production/infrastructure/pdf/book-text";
import { ensureFonts, face, layoutPdf } from "@/modules/production/infrastructure/pdf/fonts";

type LayoutText = { lines: { string: string }[] };

it("shapes Turkish uppercase in PDF before layout without changing ordinary text or other locales", async () => {
  ensureFonts();
  const phrase = "İzmir’de ışık";
  const style = { ...face("montserrat"), fontSize: 14 };
  const upper = { ...style, textTransform: "uppercase" as const };
  const document = (
    <Document language="en">
      <Page>
        <BookText language="tr" style={upper}>{phrase}</BookText>
        <BookText language="tr" style={[style, { textTransform: "uppercase" }]} render={() => phrase} />
        <BookText language="tr" style={style}>{phrase}</BookText>
        <BookText language="en" style={upper}>{phrase}</BookText>
      </Page>
    </Document>
  );
  const layout = await layoutPdf(document) as { children: { children: LayoutText[] }[] };
  const firstPage = layout.children[0];
  const shaped = firstPage.children.map((part) => part.lines.map((line) => line.string.trim()).join(" "));
  expect(shaped).toEqual(["İZMİR’DE IŞIK", "İZMİR’DE IŞIK", phrase, "İZMIR’DE IŞIK"]);
});
