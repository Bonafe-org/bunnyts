/** Root layout of the English site, which is served without a locale prefix. */
import { RootDocument, rootMetadata } from "@/components/root-document"

export const metadata = rootMetadata

export default function EnglishLayout({ children }: { readonly children: React.ReactNode }) {
  return <RootDocument lang="en">{children}</RootDocument>
}
