// Pinned, local markdown-it; raw HTML and remote images are intentionally disabled.
const markdownRenderer=markdownit({html:false,linkify:true,typographer:false,breaks:true});
markdownRenderer.disable('image');

// Treat Chinese sentence punctuation as a boundary for bare links.
// Explicit Markdown links can still contain these characters in their targets.
markdownRenderer.core.ruler.after('linkify', 'separate_link_punctuation', state => {
 for (const {children} of state.tokens) {
  if (!children) continue;
  for (let index = 0; index < children.length; index++) {
   const link = children[index];
   if (link.type !== 'link_open' || link.markup !== 'linkify') continue;
   const label = children[index + 1];
   const end = label.content.search(/[。！，、；？）】》」』]/u);
   if (end < 0) continue;
   const url = label.content.slice(0, end);
   const match = state.md.linkify.match(url)?.[0];
   if (!match || match.index !== 0 || match.lastIndex !== url.length) continue;
   const remainder = new state.Token('text', '', 0);
   remainder.content = label.content.slice(end);
   label.content = url;
   link.attrSet('href', state.md.normalizeLink(match.url));
   children.splice(index + 3, 0, remainder);
  }
 }
});
function renderMarkdown(text){return markdownRenderer.render(String(text??''))}
