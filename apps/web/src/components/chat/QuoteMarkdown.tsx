import { createMarkdownRenderer } from "./markdownRenderer";

// The card is one link, so nothing inside it may link, load or act.
const renderer = createMarkdownRenderer({
  markdown: { math: true, breaks: true, escapeHtml: true, insights: false, extensions: {} },
  components: {
    a: ({ children }) => <span>{children}</span>,
    img: ({ alt }) => <span>{alt}</span>,
  },
  urlTransform: (url) => url,
});

export function QuoteMarkdown({
  markdown,
  dir,
}: {
  markdown: string;
  dir: "ltr" | "rtl" | undefined;
}) {
  const entry = renderer.parse(markdown);
  renderer.remember(entry);
  return (
    <div className="chat-markdown citation-markdown mt-0.5 line-clamp-3 max-h-16" dir={dir}>
      {renderer.element(entry)}
    </div>
  );
}
