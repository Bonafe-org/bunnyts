/** Renders text that marks code with backticks, as the curriculum's short strings do. */
export function Inline({ text }: { readonly text: string }) {
  return text
    .split("`")
    .map((part, index) => (index % 2 === 1 ? <code key={`${index}:${part}`}>{part}</code> : part))
}
