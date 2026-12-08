import { describe, expect, it } from "vite-plus/test";

import {
  collectComposerInlineTokens as collectWithoutMath,
  type CollectComposerInlineTokensOptions,
  composerFileLinksToPlainText,
  restoreTrailingTokenSpace,
  serializePowerhouseReference,
  type PowerhouseReferenceFields,
} from "./composerInlineTokens.ts";
import { markdownMathRanges } from "./markdownMath.ts";
import { serializeComposerFileLink } from "./composerTrigger.ts";

const collectComposerInlineTokens = (
  text: string,
  options: CollectComposerInlineTokensOptions = {},
) => collectWithoutMath(text, { findMath: markdownMathRanges, ...options });

describe("collectComposerInlineTokens", () => {
  it("collects file links, mentions, and skills with source ranges", () => {
    const text = "Use $ui and inspect [Chat.tsx](src/Chat.tsx) with @AGENTS.md please";

    expect(collectComposerInlineTokens(text)).toEqual([
      {
        type: "skill",
        value: "ui",
        source: "$ui",
        start: 4,
        end: 7,
      },
      {
        type: "mention",
        value: "src/Chat.tsx",
        source: "[Chat.tsx](src/Chat.tsx)",
        start: 20,
        end: 44,
      },
      {
        type: "mention",
        value: "AGENTS.md",
        source: "@AGENTS.md",
        start: 50,
        end: 60,
      },
    ]);
  });

  it("leaves digits-only dollar amounts and compact monetary expressions as text", () => {
    expect(collectComposerInlineTokens("I'll pay $20 tomorrow")).toEqual([]);
    expect(collectComposerInlineTokens("Budget is $1_000 total")).toEqual([]);
    expect(collectComposerInlineTokens("Budget is $20k tomorrow")).toEqual([]);
    expect(collectComposerInlineTokens("Cost is $100M total")).toEqual([]);
    expect(collectComposerInlineTokens("Limit is $1e6 here")).toEqual([]);
  });

  it("does not convert incomplete trailing tokens", () => {
    expect(collectComposerInlineTokens("Use $ui")).toEqual([]);
    expect(collectComposerInlineTokens("Inspect @AGENTS.md")).toEqual([]);
  });

  it("preserves a confirmed pill when only its trailing delimiter is removed", () => {
    const withDelimiter = "[package.json](package.json) ";
    const confirmed = collectComposerInlineTokens(withDelimiter);

    expect(
      collectComposerInlineTokens(withDelimiter.trimEnd(), { preserveTrailingFrom: confirmed }),
    ).toEqual([
      {
        type: "mention",
        value: "package.json",
        source: "[package.json](package.json)",
        start: 0,
        end: 28,
      },
    ]);
  });

  it.each(["@expo/ui"])("keeps scoped package reference %s as plain text", (reference) => {
    expect(collectComposerInlineTokens(`Install ${reference} next`)).toEqual([]);
  });

  it.each(["@namespace.foo(bar)"])("keeps decorator call %s as plain text", (reference) => {
    expect(collectComposerInlineTokens(`${reference}\nclass Example {}`)).toEqual([]);
  });

  it.each([[String.raw`@"C:\My Files\notes.md"`, String.raw`C:\My Files\notes.md`]])(
    "decodes quoted file mention %s without losing path characters",
    (source, value) => {
      expect(collectComposerInlineTokens(`${source} `)).toEqual([
        {
          type: "mention",
          value,
          source,
          start: 0,
          end: source.length,
        },
      ]);
    },
  );

  it("drops trailing sentence punctuation from unquoted file mentions", () => {
    expect(collectComposerInlineTokens("Read @AGENTS.md. Thanks")).toEqual([
      {
        type: "mention",
        value: "AGENTS.md",
        source: "@AGENTS.md",
        start: 5,
        end: 15,
      },
    ]);
    expect(collectComposerInlineTokens("see @AGENTS.md, please")).toEqual([
      {
        type: "mention",
        value: "AGENTS.md",
        source: "@AGENTS.md",
        start: 4,
        end: 14,
      },
    ]);
    expect(collectComposerInlineTokens("(see @AGENTS.md). Next")).toEqual([
      {
        type: "mention",
        value: "AGENTS.md",
        source: "@AGENTS.md",
        start: 5,
        end: 15,
      },
    ]);
    expect(collectComposerInlineTokens("Check @dir/file(1). Next")).toEqual([
      {
        type: "mention",
        value: "dir/file(1)",
        source: "@dir/file(1)",
        start: 6,
        end: 18,
      },
    ]);
    expect(collectComposerInlineTokens('Read @"AGENTS.md." Thanks')).toEqual([
      {
        type: "mention",
        value: "AGENTS.md.",
        source: '@"AGENTS.md."',
        start: 5,
        end: 18,
      },
    ]);
    expect(collectComposerInlineTokens("Ignore @... and @expo/ui, next")).toEqual([]);
  });

  it("keeps a file link chip when sentence punctuation follows it", () => {
    expect(collectComposerInlineTokens("Check [a.md](a.md). Thanks")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 6, end: 18 },
    ]);
    expect(collectComposerInlineTokens("(see [a.md](a.md)), next")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 5, end: 17 },
    ]);
    expect(collectComposerInlineTokens("Check [a.md](a.md).x next")).toEqual([]);
    expect(collectComposerInlineTokens("看 [a.md](a.md)。谢谢")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 2, end: 14 },
    ]);
  });

  it("keeps a file link chip inside bold, italic or strikethrough markers", () => {
    expect(collectComposerInlineTokens("Look **at [a.md](a.md)** now")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 10, end: 22 },
    ]);
    expect(collectComposerInlineTokens("*[a.md](a.md) is new* now")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 1, end: 13 },
    ]);
    expect(collectComposerInlineTokens("~~[a.md](a.md)~~ now")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 2, end: 14 },
    ]);
  });

  it("keeps a file link chip wrapped in parentheses", () => {
    expect(collectComposerInlineTokens("See ([a.md](a.md)) ")).toEqual([
      { type: "mention", value: "a.md", source: "[a.md](a.md)", start: 5, end: 17 },
    ]);
    expect(composerFileLinksToPlainText("See ([a.md](a.md))")).toBe("See (a.md)");
  });

  it("leaves a context reference link alone", () => {
    expect(
      collectComposerInlineTokens("see [checkout.png](t3-context://v1/image/ctx_abc) ok"),
    ).toEqual([]);
    expect(collectComposerInlineTokens("see ![ctx_abc](t3-context://v1/image/ctx_abc) ok")).toEqual(
      [],
    );
  });

  it.each(["app/routes/posts.$postId.tsx", "pages/posts/[id].tsx"])(
    "keeps a file link whose name looks like TeX as one mention: %s",
    (path) => {
      const link = serializeComposerFileLink(path);
      expect(collectComposerInlineTokens(`fix ${link} please`)).toMatchObject([
        { type: "mention", value: path, source: link },
      ]);
    },
  );

  // regression: #41223 the composer's `./` is not part of the mention's path
  it.each(["C#/Program.cs", "icon@2x.png"])(
    "reads a link to the punctuated file %s as that file's path",
    (path) => {
      const link = serializeComposerFileLink(path);
      expect(collectComposerInlineTokens(`fix ${link} please`)).toMatchObject([
        { type: "mention", value: path, source: link },
      ]);
    },
  );

  it("keeps external links out of file chips even with matching labels", () => {
    for (const link of [
      "[docs](https://example.com/docs)",
      "[reports:final.md](reports:final.md)",
      "[guide.md](//example.com/docs/guide.md)",
    ]) {
      expect(collectComposerInlineTokens(`${link} `)).toEqual([]);
      expect(composerFileLinksToPlainText(`${link} `)).toBe(`${link} `);
    }
  });
});

describe("composerFileLinksToPlainText", () => {
  it("shows file mentions by name and leaves other links as written", () => {
    const mentions = [
      "src/foo.ts",
      ".gitignore",
      "pkg/__init__.py",
      "docs/My File (draft).md",
      "notes/[TODO].md",
      "notes/~~draft~~.md",
      "notes/&#91;TODO&#93;.md",
    ]
      .map(serializeComposerFileLink)
      .join(" ");
    expect(composerFileLinksToPlainText(`Review ${mentions}`)).toBe(
      "Review foo.ts .gitignore __init__.py My File (draft).md [TODO].md ~~draft~~.md &#91;TODO&#93;.md",
    );
    const links = "See [docs](https://example.com) and [the config](src/config.ts)";
    expect(composerFileLinksToPlainText(links)).toBe(links);
    expect(composerFileLinksToPlainText("See [WIP and [app.ts](src/app.ts) please")).toBe(
      "See [WIP and app.ts please",
    );
  });
});

const reference = (
  overrides: Partial<PowerhouseReferenceFields> = {},
): PowerhouseReferenceFields => ({
  kind: "doc",
  id: "c4cb1cab-fb9e-4c12-a76c-d865b36f48c6",
  name: "nordwind-p1.pdf",
  documentType: "pfnur/toll-statement",
  slug: "",
  path: "powerhouse/Invoices",
  reactorUrl: "http://127.0.0.1:4001",
  ...overrides,
});

describe("serializePowerhouseReference", () => {
  it("writes the addressable token followed by the facts in a fixed order", () => {
    expect(serializePowerhouseReference(reference())).toBe(
      "`powerhouse:doc/c4cb1cab-fb9e-4c12-a76c-d865b36f48c6` (nordwind-p1.pdf \u00b7 pfnur/toll-statement \u00b7 in powerhouse/Invoices \u00b7 http://127.0.0.1:4001)",
    );
  });

  it("leaves out the facts a caller had nothing for", () => {
    expect(
      serializePowerhouseReference(
        reference({ kind: "drive", id: "powerhouse", name: "", documentType: "", path: "" }),
      ),
    ).toBe("`powerhouse:drive/powerhouse` (http://127.0.0.1:4001)");
  });
});

describe("collectComposerInlineTokens with Powerhouse references", () => {
  it("names the item for every combination of present and absent facts", () => {
    const cases: ReadonlyArray<readonly [PowerhouseReferenceFields, string]> = [
      [reference(), "nordwind-p1.pdf"],
      [reference({ path: "" }), "nordwind-p1.pdf"],
      [reference({ slug: "toll" }), "nordwind-p1.pdf"],
      [reference({ kind: "folder", documentType: "", name: "Invoices" }), "Invoices"],
      [
        reference({ kind: "drive", documentType: "", path: "", slug: "powerhouse" }),
        "nordwind-p1.pdf",
      ],
      // A name carrying the separator must survive, since the reactor picks it.
      [reference({ name: "a \u00b7 b" }), "a \u00b7 b"],
      // No name: the chip falls back to the id the reference addresses.
      [reference({ name: "" }), "c4cb1cab-fb9e-4c12-a76c-d865b36f48c6"],
      [
        reference({ kind: "drive", documentType: "", name: "", path: "", id: "drive-1" }),
        "drive-1",
      ],
    ];
    for (const [fields, expected] of cases) {
      const source = serializePowerhouseReference(fields);
      const token = collectComposerInlineTokens(`${source} `)[0];
      if (token?.type !== "powerhouse") throw new Error(`not a reference: ${source}`);
      expect(token.label).toBe(expected);
      expect(token.source).toBe(source);
    }
  });

  it("collects a reference with its label, detail, and source range", () => {
    const source = serializePowerhouseReference(reference());
    const tokens = collectComposerInlineTokens(`look at ${source} now`);

    expect(tokens).toHaveLength(1);
    const token = tokens[0];
    expect(token?.type).toBe("powerhouse");
    if (token?.type !== "powerhouse") return;
    expect(token.value).toBe("doc/c4cb1cab-fb9e-4c12-a76c-d865b36f48c6");
    expect(token.kind).toBe("doc");
    expect(token.label).toBe("nordwind-p1.pdf");
    expect(token.detail).toBe(
      "nordwind-p1.pdf \u00b7 pfnur/toll-statement \u00b7 in powerhouse/Invoices \u00b7 http://127.0.0.1:4001",
    );
    expect(token.source).toBe(source);
    expect(`look at ${source} now`.slice(token.start, token.end)).toBe(source);
  });

  it("keeps two adjacent references apart", () => {
    const first = serializePowerhouseReference(reference({ id: "a" }));
    const second = serializePowerhouseReference(reference({ id: "b" }));
    const tokens = collectComposerInlineTokens(`${first} ${second} end`);

    expect(tokens.map((token) => token.source)).toEqual([first, second]);
  });

  it("matches a reference whose name carries parentheses", () => {
    const source = serializePowerhouseReference(reference({ name: "report (final).pdf" }));
    const tokens = collectComposerInlineTokens(`${source} end`);

    const token = tokens[0];
    if (token?.type !== "powerhouse") throw new Error("expected a powerhouse token");
    expect(token.label).toBe("report (final).pdf");
    expect(token.source).toBe(source);
  });

  it("collects references alongside mentions and skills, in source order", () => {
    const source = serializePowerhouseReference(reference());
    const tokens = collectComposerInlineTokens(`$ui [a.ts](src/a.ts) ${source} @AGENTS.md done`);

    expect(tokens.map((token) => token.type)).toEqual([
      "skill",
      "mention",
      "powerhouse",
      "mention",
    ]);
  });

  it("ignores unterminated reference runs", () => {
    expect(collectComposerInlineTokens(" `powerhouse:doc/a` (".repeat(20_000))).toEqual([]);
  });
});

describe("restoreTrailingTokenSpace", () => {
  const collect = (text: string) => collectComposerInlineTokens(text);

  it("gives a sent prompt's trailing skill or mention back the space that makes it a chip", () => {
    expect(restoreTrailingTokenSpace("use $ui-taste $ui-ux-pro-max", collect)).toBe(
      "use $ui-taste $ui-ux-pro-max ",
    );
    expect(restoreTrailingTokenSpace("look at @AGENTS.md", collect)).toBe("look at @AGENTS.md ");
    expect(restoreTrailingTokenSpace("Review [package.json](package.json).", collect)).toBe(
      "Review [package.json](package.json). ",
    );
    expect(restoreTrailingTokenSpace("Check **[a.md](a.md)**", collect)).toBe(
      "Check **[a.md](a.md)** ",
    );
    expect(restoreTrailingTokenSpace("Check *[a.md](a.md)*", collect)).toBe(
      "Check *[a.md](a.md)* ",
    );
    expect(restoreTrailingTokenSpace("Check ~~[a.md](a.md)~~", collect)).toBe(
      "Check ~~[a.md](a.md)~~ ",
    );
  });
});
